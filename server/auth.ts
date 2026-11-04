import {getServerRpc} from './rpc';
import { ipfsImageUri } from '../src/lib/ipfs';
import { stands } from '../src/lib/contracts';
import { readLaunch } from '../src/lib/stands-client';
import { normalizeProjectLink } from '../src/lib/project-links';
import { issueEndorsement, EndorsementError } from './endorsement';
import { xAvatarUrl } from './x-users';
import { isIP } from 'node:net';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import { createPublicClient, getAddress, http, isAddress, verifyMessage, type Hex } from 'viem';
import { createSiweMessage } from 'viem/siwe';
export type AuthConfig = { origin: string; chainId: number; rpcUrl: string; xClientId?: string; xClientSecret?: string; fetcher?: typeof fetch };
export class AuthError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export const authSchema = `
CREATE TABLE IF NOT EXISTS stands_auth_nonces (
 nonce_hash text PRIMARY KEY, address text NOT NULL, message text NOT NULL,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS stands_auth_sessions (
 token_hash text PRIMARY KEY, address text NOT NULL, chain_id bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL
);
ALTER TABLE stands_auth_sessions ADD COLUMN IF NOT EXISTS binding_version integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS stands_auth_rate_limits (bucket text PRIMARY KEY, requests integer NOT NULL, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS stands_auth_sessions_expiry ON stands_auth_sessions(expires_at);
CREATE TABLE IF NOT EXISTS stands_x_bindings (
 wallet_address text PRIMARY KEY, x_user_id text NOT NULL UNIQUE,
 handle text NOT NULL, name text NOT NULL, verified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stands_x_bindings ADD COLUMN IF NOT EXISTS avatar_url text;
CREATE TABLE IF NOT EXISTS stands_x_binding_events (
 id bigserial PRIMARY KEY, wallet_address text NOT NULL, x_user_id text NOT NULL,
 action text NOT NULL CHECK(action IN ('bind','unlink')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS stands_x_oauth_states (
 state_hash text PRIMARY KEY, session_hash text NOT NULL, wallet_address text NOT NULL,
 code_verifier text NOT NULL, expires_at timestamptz NOT NULL
);
ALTER TABLE stands_x_oauth_states ADD COLUMN IF NOT EXISTS binding_version integer NOT NULL DEFAULT 0;
ALTER TABLE stands_x_oauth_states ADD COLUMN IF NOT EXISTS popup boolean NOT NULL DEFAULT false;`;
export function loadAuthConfig(): AuthConfig | undefined {
  const raw = process.env.AUTH_APP_ORIGIN;
  if (!raw) return undefined;
  const origin = new URL(raw);
  const allowHttpIp = process.env.AUTH_ALLOW_HTTP_IP === 'true' && isIP(origin.hostname) !== 0;
  if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== raw || (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) && origin.protocol !== 'https:' && !allowHttpIp)) throw new Error('AUTH_APP_ORIGIN must be an HTTPS origin (HTTP is allowed on localhost, or IP with AUTH_ALLOW_HTTP_IP=true)');
  const chainId = Number(process.env.AUTH_CHAIN_ID || 99901), rpcUrl = process.env.AUTH_RPC_URL || 'https://rpc.thekleos.xyz/rpc';
  if (!Number.isSafeInteger(chainId) || chainId < 1 || !['http:', 'https:'].includes(new URL(rpcUrl).protocol)) throw new Error('Invalid auth chain configuration');
  return { origin: raw, chainId, rpcUrl, xClientId: process.env.X_CLIENT_ID || undefined, xClientSecret: process.env.X_CLIENT_SECRET || undefined };
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(32).toString('hex');
const csrf = (token: string) => hash('stands-csrf:' + token);
function equal(a: string, b: string) { const left = Buffer.from(a), right = Buffer.from(b); return left.length === right.length && timingSafeEqual(left, right); }
function cookie(req: IncomingMessage) { return req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('stands_session='))?.slice(15) || ''; }
function setCookie(res: ServerResponse, token: string, config: AuthConfig) {
  res.setHeader('Set-Cookie', `stands_session=${token}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${token ? 604800 : 0}${config.origin.startsWith('https:') ? '; Secure' : ''}`);
}
async function body(req: IncomingMessage, limit = 8192): Promise<Record<string, unknown>> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new AuthError(415, 'jsonRequired');
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > limit) throw new AuthError(413, 'bodyTooLarge'); }
  try { const parsed = JSON.parse(raw); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(); return parsed; }
  catch { throw new AuthError(400, 'invalidRequest'); }
}
function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify({ success: true, data }));
}
export function authHandler(pool: Pool, config?: AuthConfig) {
  async function session(req: IncomingMessage) {
    const token = cookie(req);
    if (!/^[a-f0-9]{64}$/.test(token)) return undefined;
    const { rows } = await pool.query('SELECT * FROM stands_auth_sessions WHERE token_hash=$1 AND expires_at>now()', [hash(token)]);
    return rows[0] ? { ...rows[0], token } as { token_hash: string; token: string; address: string; created_at: Date; chain_id: string; binding_version: number } : undefined;
  }
  async function requireSession(req: IncomingMessage) {
    const current = await session(req);
    if (!current) throw new AuthError(401, 'loginRequired');
    return current;
  }
  function checkCsrf(req: IncomingMessage, token: string) {
    const header = req.headers['x-csrf-token'];
    if (typeof header !== 'string' || !equal(header, csrf(token))) throw new AuthError(403, 'invalidCsrf');
  }
  async function sessionData(current: NonNullable<Awaited<ReturnType<typeof session>>>) {
    const { rows } = await pool.query('SELECT * FROM stands_x_bindings WHERE wallet_address=$1', [current.address]);
    const x = rows[0];
    return { authenticated: true, address: current.address, chainId: Number(current.chain_id), csrfToken: csrf(current.token),
      xConfigured: !!config?.xClientId, signedInAt: current.created_at,
      identity: x ? { id: x.x_user_id, handle: x.handle, name: x.name, avatarUrl: xAvatarUrl(x.avatar_url), art: 'brand', color: '#eee' } : undefined };
  }
  return async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    if (!url.pathname.startsWith('/api/auth/')) return false;
    if (!config) throw new AuthError(503, 'authNotConfigured');
    if (req.headers.origin && req.headers.origin !== config.origin) throw new AuthError(403, 'invalidOrigin');
    if (req.method !== 'GET' && (req.method !== 'POST' || req.headers.origin !== config.origin)) throw new AuthError(403, 'invalidOrigin');
    if (req.method === 'POST' && url.pathname === '/api/auth/nonce') {
      const bucket = hash((req.socket.remoteAddress || 'unknown') + ':' + Math.floor(Date.now() / 60000));
      await pool.query('DELETE FROM stands_auth_rate_limits WHERE expires_at<now()');
      const rate = await pool.query(`INSERT INTO stands_auth_rate_limits VALUES($1,1,now()+interval '2 minutes') ON CONFLICT(bucket) DO UPDATE SET requests=stands_auth_rate_limits.requests+1 RETURNING requests`, [bucket]);
      if (rate.rows[0].requests > 120) throw new AuthError(429, 'rateLimited');
      const input = await body(req);
      if (typeof input.address !== 'string' || !isAddress(input.address)) throw new AuthError(400, 'invalidAddress');
      const address = getAddress(input.address), nonce = random();
      // Bound pending challenges per address, with database locking across API workers.
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['stands-auth:' + address.toLowerCase()]);
        await db.query('DELETE FROM stands_auth_nonces WHERE expires_at<now()');
        const count = await db.query('SELECT count(*) FROM stands_auth_nonces WHERE address=$1 AND created_at>now()-interval \'1 minute\'', [address.toLowerCase()]);
        if (Number(count.rows[0].count) >= 5) throw new AuthError(429, 'rateLimited');
        const message = createSiweMessage({ domain: new URL(config.origin).host, address, statement: 'Sign in to Stands.social. This does not authorize a transaction.', uri: config.origin, version: '1', chainId: config.chainId, nonce, issuedAt: new Date(), expirationTime: new Date(Date.now() + 300000) });
        await db.query('INSERT INTO stands_auth_nonces VALUES($1,$2,$3,now()+interval \'5 minutes\',now())', [hash(message), address.toLowerCase(), message]);
        await db.query('COMMIT'); send(res, 200, { message });
      } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/verify') {
      const input = await body(req);
      if (typeof input.message !== 'string' || typeof input.signature !== 'string' || !/^0x[0-9a-fA-F]+$/.test(input.signature) || input.signature.length > 4096) throw new AuthError(400, 'invalidRequest');
      const { rows } = await pool.query('SELECT * FROM stands_auth_nonces WHERE nonce_hash=$1 AND expires_at>now()', [hash(input.message)]);
      const challenge = rows[0];
      if (!challenge || challenge.message !== input.message) throw new AuthError(401, 'invalidNonce');
      const args = { address: challenge.address as Hex, message: input.message, signature: input.signature as Hex };
      let valid = await verifyMessage(args).catch(() => false);
      if (!valid) {
        const client = config.chainId===99901 ? getServerRpc() : createPublicClient({ transport: http(config.rpcUrl, { timeout: 5000, retryCount: 0 }) });
        valid = await client.getChainId().then(id => id === config.chainId ? client.verifyMessage(args) : false).catch(() => false);
      }
      if (!valid) throw new AuthError(401, 'invalidSignature');
      const db = await pool.connect(), token = random();
      try {
        await db.query('BEGIN');
        const consumed = await db.query('DELETE FROM stands_auth_nonces WHERE nonce_hash=$1 AND expires_at>now() RETURNING nonce_hash', [hash(input.message)]);
        if (!consumed.rowCount) throw new AuthError(401, 'invalidNonce');
        const previous = cookie(req);
        if (previous) await db.query('DELETE FROM stands_auth_sessions WHERE token_hash=$1', [hash(previous)]);
        await db.query('DELETE FROM stands_auth_sessions WHERE expires_at<now()');
        await db.query('INSERT INTO stands_auth_sessions(token_hash,address,chain_id,expires_at) VALUES($1,$2,$3,now()+interval \'7 days\')', [hash(token), challenge.address, config.chainId]);
        await db.query('COMMIT');
      } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
      setCookie(res, token, config); send(res, 200, await sessionData((await session({ headers: { cookie: 'stands_session=' + token } } as IncomingMessage))!)); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/session') {
      const current = await session(req); send(res, 200, current ? await sessionData(current) : { authenticated: false, xConfigured: !!config.xClientId }); return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
      const current = await requireSession(req); checkCsrf(req, current.token);
      await pool.query('DELETE FROM stands_auth_sessions WHERE token_hash=$1', [current.token_hash]);
      setCookie(res, '', config); send(res, 200, null); return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/x/start') {
      const current = await requireSession(req); checkCsrf(req, current.token);
      if (Date.now() - current.created_at.getTime() > 15 * 60000) throw new AuthError(401, 'reauthRequired');
      if (!config.xClientId) throw new AuthError(503, 'xNotConfigured');
      const input = await body(req);
      const state = random(), verifier = random();
      await pool.query('DELETE FROM stands_x_oauth_states WHERE expires_at<now() OR session_hash=$1', [current.token_hash]);
      await pool.query('INSERT INTO stands_x_oauth_states(state_hash,session_hash,wallet_address,code_verifier,expires_at,binding_version,popup) VALUES($1,$2,$3,$4,now()+interval \'10 minutes\',$5,$6)', [hash(state), current.token_hash, current.address, verifier, current.binding_version, input.popup === true]);
      const params = new URLSearchParams({ response_type: 'code', client_id: config.xClientId, redirect_uri: config.origin + '/api/auth/x/callback', scope: 'tweet.read users.read', state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
      send(res, 200, { url: 'https://x.com/i/oauth2/authorize?' + params }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/x/callback') {
      let result = 'xLinkFailed';
      const callbackState = url.searchParams.get('state') || '';
      const popup = /^[a-f0-9]{64}$/.test(callbackState) && (await pool.query('SELECT popup FROM stands_x_oauth_states WHERE state_hash=$1 AND expires_at>now()', [hash(callbackState)])).rows[0]?.popup === true;
      try {
        const current = await requireSession(req), state = url.searchParams.get('state') || '';
        if (!/^[a-f0-9]{64}$/.test(state)) throw new AuthError(400, 'invalidOAuthState');
        const consumed = await pool.query('DELETE FROM stands_x_oauth_states WHERE state_hash=$1 AND session_hash=$2 AND wallet_address=$3 AND expires_at>now() RETURNING code_verifier,binding_version', [hash(state), current.token_hash, current.address]);
        if (!consumed.rowCount || url.searchParams.has('error')) throw new AuthError(400, 'invalidOAuthState');
        const code = url.searchParams.get('code');
        if (!code || code.length > 2048) throw new AuthError(400, 'invalidOAuthState');
        const fetcher = config.fetcher || fetch;
        const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
        if (config.xClientSecret) headers.Authorization = 'Basic ' + Buffer.from(`${encodeURIComponent(config.xClientId!)}:${encodeURIComponent(config.xClientSecret)}`).toString('base64');
        const tokenResponse = await fetcher('https://api.x.com/2/oauth2/token', { method: 'POST', headers, signal: AbortSignal.timeout(10000), body: new URLSearchParams({ grant_type: 'authorization_code', client_id: config.xClientId!, code, redirect_uri: config.origin + '/api/auth/x/callback', code_verifier: consumed.rows[0].code_verifier }) });
        if (!tokenResponse.ok) throw new AuthError(502, 'xLinkFailed');
        const token = await tokenResponse.json() as { access_token?: string };
        if (!token.access_token) throw new AuthError(502, 'xLinkFailed');
        const profileResponse = await fetcher('https://api.x.com/2/users/me?user.fields=profile_image_url', { headers: { Authorization: 'Bearer ' + token.access_token }, signal: AbortSignal.timeout(10000) });
        if (!profileResponse.ok) throw new AuthError(502, 'xLinkFailed');
        const profile = (await profileResponse.json() as { data?: { id: string; username: string; name: string; profile_image_url?: string } }).data;
        if (!profile || !/^\d{1,30}$/.test(profile.id) || !/^[A-Za-z0-9_]{1,15}$/.test(profile.username) || typeof profile.name !== 'string') throw new AuthError(502, 'xLinkFailed');
        const db = await pool.connect();
        try {
          await db.query('BEGIN');
          // Recheck the session under lock after network requests: logout invalidates an in-flight callback.
          await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['stands-wallet-binding:' + current.address]);
          const active = await db.query('SELECT token_hash,binding_version FROM stands_auth_sessions WHERE token_hash=$1 AND expires_at>now() FOR UPDATE', [current.token_hash]);
          if (!active.rowCount || active.rows[0].binding_version !== consumed.rows[0].binding_version) throw new AuthError(401, 'loginRequired');
          await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['stands-x:' + profile.id]);
          const existing = await db.query('SELECT * FROM stands_x_bindings WHERE wallet_address=$1 OR x_user_id=$2 FOR UPDATE', [current.address, profile.id]);
          if (existing.rows.some(row => row.wallet_address !== current.address)) throw new AuthError(409, 'xAlreadyBound');
          if (existing.rows.some(row => row.x_user_id !== profile.id)) throw new AuthError(409, 'walletAlreadyBound');
          await db.query('INSERT INTO stands_x_bindings(wallet_address,x_user_id,handle,name,avatar_url,verified_at) VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT(wallet_address) DO UPDATE SET handle=$3,name=$4,avatar_url=$5,verified_at=now()', [current.address, profile.id, profile.username, profile.name, xAvatarUrl(profile.profile_image_url) || null]);
          await db.query('INSERT INTO stands_x_binding_events(wallet_address,x_user_id,action) VALUES($1,$2,\'bind\')', [current.address, profile.id]);
          await db.query('COMMIT'); result = 'linked';
        } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
      } catch (error) { if (error instanceof AuthError) result = error.code; }
      if (popup) {
        const nonce = random();
        const payload = JSON.stringify({ type: 'stands-x-auth', state: callbackState, result });
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
        });
        res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>X 授权</title><body><p>授权处理完成，可以关闭此窗口。 / Authorization finished. You may close this window.</p><script nonce="${nonce}">
          const message=${payload};
          const channel=new BroadcastChannel('stands-x-auth:'+message.state);
          channel.postMessage(message);
          if(window.opener)window.opener.postMessage(message,${JSON.stringify(config.origin)});
          setTimeout(()=>{channel.close();window.close()},150);
        </script></body></html>`);
        return true;
      }
      res.writeHead(303, { Location: config.origin + '/profile?xResult=' + encodeURIComponent(result), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); res.end(); return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/launch-metadata') {
      const current = await requireSession(req); checkCsrf(req,current.token);
      const input = await body(req, 1024 * 1024);
      if (typeof input.launchId !== 'string' || !/^[1-9]\d{0,76}$/.test(input.launchId) || typeof input.description !== 'string' || input.description.length>280) throw new AuthError(400,'invalidRequest');
      const launch = await readLaunch(getServerRpc(), BigInt(input.launchId));
      if (launch.dev.toLowerCase() !== current.address) throw new AuthError(403,'invalidCreator');
      const image = ipfsImageUri(input.image) ?? null;
      if (input.image && !image) throw new AuthError(400,'invalidRequest');
      let links: (string|undefined)[];
      try { links = ['x','telegram','website'].map(kind => normalizeProjectLink(typeof input[kind] === 'string' ? input[kind] as string : '',kind as 'x'|'telegram'|'website')); }
      catch { throw new AuthError(400,'invalidRequest'); }
      await pool.query(`INSERT INTO stands_token_metadata(chain_id,token_address,creator,description,image,x_url,telegram_url,website_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT(chain_id,token_address) DO NOTHING`,[stands.chainId,launch.token.toLowerCase(),current.address,input.description,image,...links]);
      send(res,200,{saved:true});return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/endorsement') {
      const current = await requireSession(req); checkCsrf(req, current.token);
      if (Date.now() - current.created_at.getTime() > 15 * 60000) throw new AuthError(401, 'reauthRequired');
      const input = await body(req);
      if (typeof input.launchId !== 'string') throw new AuthError(400, 'invalidRequest');
      const { rows } = await pool.query('SELECT x_user_id FROM stands_x_bindings WHERE wallet_address=$1', [current.address]);
      if (!rows[0]) throw new AuthError(403, 'xBindingRequired');
      try {
        const credential = await issueEndorsement({ launchId: input.launchId, wallet: getAddress(current.address), verifiedXId: rows[0].x_user_id });
        send(res, 200, credential);
      } catch (error) {
        if (error instanceof EndorsementError) throw new AuthError(error.status, error.code);
        throw new AuthError(503, 'endorsementUnavailable');
      }
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/x/unlink') {
      const current = await requireSession(req); checkCsrf(req, current.token);
      if (Date.now() - current.created_at.getTime() > 15 * 60000) throw new AuthError(401, 'reauthRequired');
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['stands-wallet-binding:' + current.address]);
        await db.query('UPDATE stands_auth_sessions SET binding_version=binding_version+1 WHERE address=$1', [current.address]);
        await db.query('DELETE FROM stands_x_oauth_states WHERE wallet_address=$1', [current.address]);
        await db.query(`WITH removed AS (DELETE FROM stands_x_bindings WHERE wallet_address=$1 RETURNING *)
          INSERT INTO stands_x_binding_events(wallet_address,x_user_id,action) SELECT wallet_address,x_user_id,'unlink' FROM removed`, [current.address]);
        await db.query('COMMIT');
      } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
      send(res, 200, await sessionData(current)); return true;
    }
    throw new AuthError(404, 'notFound');
  };
}
