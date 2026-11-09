import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync, openSync, closeSync } from 'node:fs';
import { dirname } from 'node:path';

export const encode = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? { $bigint: v.toString() } : v);
export const decode = value => value == null ? null : JSON.parse(value, (_, v) => v && typeof v === 'object' && Object.keys(v).length === 1 && typeof v.$bigint === 'string' ? BigInt(v.$bigint) : v);
const ACTIVE = "('signed','broadcast','orphaned')";

/** Durable single-wallet state. All amounts retain integer precision. */
export class KeeperStore {
  constructor(path = ':memory:') {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true });
      closeSync(openSync(path,'a',0o600));
      // Set before SQLite creates WAL/SHM files, which inherit the database permissions.
      chmodSync(path,0o600);
    }
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS blocks(number INTEGER PRIMARY KEY, hash TEXT NOT NULL, parent_hash TEXT, timestamp INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS launches(id TEXT PRIMARY KEY, block_number INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS income_events(id TEXT PRIMARY KEY, block_number INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, kind TEXT NOT NULL, launch_id TEXT, status TEXT NOT NULL,
        plan TEXT NOT NULL, nonce INTEGER, tx_hash TEXT UNIQUE, raw TEXT, created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL, receipt_block INTEGER, receipt_hash TEXT, receipt TEXT,
        error TEXT, retry_at INTEGER NOT NULL DEFAULT 0,broadcast_attempts INTEGER NOT NULL DEFAULT 0);
      CREATE UNIQUE INDEX IF NOT EXISTS one_signed_job ON jobs((1)) WHERE status IN ('signed','broadcast');
      CREATE TABLE IF NOT EXISTS leases(name TEXT PRIMARY KEY, owner TEXT NOT NULL, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, event TEXT NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS task_cooldowns(task_key TEXT PRIMARY KEY,next_retry_at INTEGER NOT NULL,failures INTEGER NOT NULL,error TEXT NOT NULL);
    `);
    if (path !== ':memory:') chmodSync(path, 0o600);
  }
  close() { this.db.close(); }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const v = fn(); this.db.exec('COMMIT'); return v; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  get(key) { return decode(this.db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.value); }
  set(key, value) { this.db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, encode(value)); }
  remove(key) { this.db.prepare('DELETE FROM meta WHERE key=?').run(key); }
  audit(event, data, now = Date.now()) { this.db.prepare('INSERT INTO audit(at,event,data) VALUES(?,?,?)').run(now, event, encode(data)); }
  acquireLease(owner, now, ttl = 30000) {
    return this.transaction(() => {
      const row = this.db.prepare("SELECT * FROM leases WHERE name='execution'").get();
      if (row && row.owner !== owner && row.expires_at > now) return false;
      this.db.prepare("INSERT INTO leases VALUES('execution',?,?) ON CONFLICT(name) DO UPDATE SET owner=excluded.owner,expires_at=excluded.expires_at").run(owner, now + ttl);
      return true;
    });
  }
  renewLease(owner, now, ttl = 30000) { return this.db.prepare("UPDATE leases SET expires_at=? WHERE name='execution' AND owner=?").run(now + ttl, owner).changes === 1; }
  ownsLease(owner,now) { const r=this.db.prepare("SELECT owner,expires_at FROM leases WHERE name='execution'").get();return r?.owner===owner&&r.expires_at>now; }
  releaseLease(owner) { this.db.prepare("DELETE FROM leases WHERE name='execution' AND owner=?").run(owner); }
  block(number) { return this.db.prepare('SELECT number,hash,parent_hash AS parentHash,timestamp FROM blocks WHERE number=?').get(Number(number)) ?? null; }
  blocksDescending() { return this.db.prepare('SELECT number,hash,parent_hash AS parentHash,timestamp FROM blocks ORDER BY number DESC').all(); }
  putBlock(b) { this.db.prepare('INSERT OR REPLACE INTO blocks VALUES(?,?,?,?)').run(Number(b.number), b.hash, b.parentHash ?? '', Number(b.timestamp)); }
  putLaunch(launch) { this.db.prepare('INSERT OR IGNORE INTO launches VALUES(?,?,?)').run(String(launch.id), Number(launch.blockNumber), encode(launch)); }
  launches() { return this.db.prepare('SELECT data FROM launches ORDER BY block_number,id').all().map(r => decode(r.data)); }
  putIncome(event) { this.db.prepare('INSERT OR IGNORE INTO income_events VALUES(?,?,?)').run(event.id,Number(event.blockNumber),encode(event)); }
  incomeEvents() { return this.db.prepare('SELECT data FROM income_events ORDER BY block_number,id').all().map(row=>decode(row.data)); }
  /** Reorg canonical records; signed bytes are deliberately retained for reconciliation. */
  rollback(ancestor) {
    this.transaction(() => {
      this.db.prepare('DELETE FROM blocks WHERE number>?').run(Number(ancestor));
      this.db.prepare('DELETE FROM launches WHERE block_number>?').run(Number(ancestor));
      this.db.prepare('DELETE FROM income_events WHERE block_number>?').run(Number(ancestor));
      this.db.prepare("UPDATE jobs SET status='orphaned',receipt=NULL,receipt_block=NULL,receipt_hash=NULL,error='canonical receipt reorganized' WHERE status IN ('confirmed','reverted') AND receipt_block>?").run(Number(ancestor));
      this.set('cursor', Number(ancestor)); this.remove('schedule');
      this.db.prepare("DELETE FROM meta WHERE key='customSchedule' OR key LIKE 'customSchedule:%'").run();
      const last=this.db.prepare("SELECT MAX(nonce) AS nonce FROM jobs WHERE status IN ('confirmed','reverted')").get()?.nonce;
      const expected=last==null?this.get('initialNonce'):last+1;
      if(expected!=null)this.set('expectedNonce',expected);
      this.audit('chain.reorg', { ancestor });
    });
  }
  job(id) { return this.#job(this.db.prepare('SELECT * FROM jobs WHERE id=?').get(id)); }
  #job(row) { return row ? { ...row, plan: decode(row.plan), receipt: decode(row.receipt) } : null; }
  activeJob() { return this.#job(this.db.prepare(`SELECT * FROM jobs WHERE status IN ${ACTIVE} ORDER BY nonce,created_at,id LIMIT 1`).get()); }
  jobs() { return this.db.prepare('SELECT * FROM jobs ORDER BY created_at,id').all().map(r => this.#job(r)); }
  createSignedJob(plan, signed, now) {
    this.transaction(() => {
      this.db.prepare('INSERT INTO jobs(id,kind,launch_id,status,plan,nonce,tx_hash,raw,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(plan.id, plan.kind, plan.launchId ?? null, 'signed', encode(plan), signed.nonce, signed.hash, signed.raw, now, now);
      this.audit('tx.signed', { id: plan.id, hash: signed.hash, nonce: signed.nonce }, now);
    });
  }
  updateJob(id, values, now) {
    const allowed = new Set(['status','receipt_block','receipt_hash','receipt','error','retry_at']);
    for (const k of Object.keys(values)) if (!allowed.has(k)) throw new Error(`Invalid job field: ${k}`);
    const fields = Object.keys(values);
    this.db.prepare(`UPDATE jobs SET ${fields.map(k => `${k}=?`).join(',')},updated_at=? WHERE id=?`)
      .run(...fields.map(k => k === 'receipt' ? encode(values[k]) : values[k]), now, id);
  }
  broadcastAttempt(id,now) { this.db.prepare('UPDATE jobs SET broadcast_attempts=broadcast_attempts+1,updated_at=? WHERE id=?').run(now,id); }
  retryAfter(launchId, now) {
    return Boolean(this.db.prepare("SELECT 1 FROM jobs WHERE launch_id=? AND status='reverted' AND retry_at>? LIMIT 1").get(String(launchId), now));
  }
  autoRetryAfter(now) { return Boolean(this.db.prepare("SELECT 1 FROM jobs WHERE kind='autoBuyAndBurn' AND status='reverted' AND retry_at>? LIMIT 1").get(now)); }
  cooling(key,now) { return Boolean(this.db.prepare('SELECT 1 FROM task_cooldowns WHERE task_key=? AND next_retry_at>?').get(key,now)); }
  deferTask(key,error,now) {
    const failures=(this.db.prepare('SELECT failures FROM task_cooldowns WHERE task_key=?').get(key)?.failures??0)+1;
    const next=now+Math.min(3600000,30000*2**Math.min(failures-1,7));
    this.db.prepare('INSERT INTO task_cooldowns VALUES(?,?,?,?) ON CONFLICT(task_key) DO UPDATE SET next_retry_at=excluded.next_retry_at,failures=excluded.failures,error=excluded.error').run(key,next,failures,error);
    this.audit('task.deferred',{key,error,next,failures},now);return next;
  }
  clearCooldown(key) { this.db.prepare('DELETE FROM task_cooldowns WHERE task_key=?').run(key); }
  status() {
    const active=this.activeJob(),head=this.get('chainHead'),cursor=this.get('cursor');
    return {cursor,head,indexLag:head&&cursor!=null?Math.max(0,Number(head.number)-Number(cursor)):null,indexedLaunches:this.db.prepare('SELECT COUNT(*) AS n FROM launches').get().n,
      service:this.get('service'),accounting:this.get('lastAccounting'),platformPayees:this.get('platformPayees'),cooldowns:this.db.prepare('SELECT * FROM task_cooldowns ORDER BY task_key').all(),platformPayments:this.incomeEvents().filter(event=>event.eventName==='PlatformPaid'),auto:this.get('autoSnapshot'),schedule:this.get('schedule'),halt:this.get('halt'),
      customAuto:this.get('customAutoSnapshot'),customSchedule:this.get('customSchedule'),
      active:active?(({raw,...j})=>j)(active):null,jobs:this.jobs().map(({raw,...j})=>j)};
  }
}
