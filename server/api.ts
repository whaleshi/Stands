import { createXLookup, XLookupError } from './x-users';
import { existsSync } from 'node:fs';
import { authHandler, AuthError, loadAuthConfig, type AuthConfig } from './auth';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { isAddress } from 'viem';
import type { Pool } from 'pg';
import { loadDeployment, integer, type Deployment } from './config';
import { createPool } from './db';
export type Projection = {
  snapshot: (input: { pool: Pool; deployment: Deployment; address?: string }) => Promise<unknown>;
};
const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
};
export function createApi(pool: Pool, deployment?: Deployment, projection?: Projection, authConfig = loadAuthConfig(), lookupX = createXLookup(pool)) {
  const handleAuth = authHandler(pool, authConfig);
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (await handleAuth(req, res, url)) return;
      if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); send(res, 405, { success: false, error: { code: 'methodNotAllowed' } }); return; }
      if (url.pathname === '/api/x/users') {
        const data = await lookupX(url.searchParams.get('username') || '');
        send(res, 200, { success: true, data }); return;
      }
      if (!deployment) {
        if (url.pathname === '/api/health') { send(res, 200, { success: true, data: { chainId: authConfig?.chainId ?? null, deploymentId: null, indexedBlock: null, updatedAt: null, projectionReady: false } }); return; }
        send(res, 503, { success: false, error: { code: 'protocolNotConfigured' } }); return;
      }
      const address = url.searchParams.get('address') || undefined;
      if (address && !isAddress(address)) { send(res, 400, { success: false, error: { code: 'invalidAddress' } }); return; }
      if (url.pathname === '/api/health') {
        const { rows } = await pool.query('SELECT block_number,updated_at FROM stands_cursors WHERE deployment_id=$1', [deployment.deploymentId]);
        send(res, 200, { success: true, data: { chainId: deployment.chainId, deploymentId: deployment.deploymentId,
          indexedBlock: rows[0]?.block_number ?? null, updatedAt: rows[0]?.updated_at ?? null, projectionReady: !!projection } }); return;
      }
      if (url.pathname === '/api/events') {
        const rawLimit = url.searchParams.get('limit');
        const limit = rawLimit === null ? 50 : Number(rawLimit);
        const cursor = url.searchParams.get('before');
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || (cursor !== null && !/^\d+:\d+$/.test(cursor))) {
          send(res, 400, { success: false, error: { code: 'invalidPagination' } }); return;
        }
        const [block, index] = cursor?.split(':') || [];
        const { rows } = await pool.query(`SELECT block_number AS "blockNumber",transaction_hash AS "transactionHash",
          log_index AS "logIndex",address,event_name AS "eventName",args FROM stands_events
          WHERE deployment_id=$1 AND ($2::text IS NULL OR address=$2)
          AND ($3::numeric IS NULL OR (block_number,log_index)<($3::numeric,$4::integer))
          ORDER BY block_number DESC,log_index DESC LIMIT $5`, [deployment.deploymentId, address?.toLowerCase() ?? null, block ?? null, index ?? null, limit + 1]);
        const items = rows.slice(0, limit), last = items.at(-1);
        send(res, 200, { success: true, data: { items, nextCursor: rows.length > limit && last ? `${last.blockNumber}:${last.logIndex}` : null } }); return;
      }
      // A protocol-specific projection is needed before exposing accounting, holdings or synthetic history.
      const launchRoute = url.pathname.match(/^\/api\/launches\/(\d+)(?:\/(0x[a-fA-F0-9]{40})(?:\/(events|holders))?)?$/);
      const walletRoute = url.pathname.match(/^\/api\/wallets\/(\d+)\/(0x[a-fA-F0-9]{40})\/(launches|fees|positions)$/);
      if (url.pathname === '/api/snapshot' || launchRoute || walletRoute) {
        const routeChain = launchRoute?.[1] ?? walletRoute?.[1];
        if (routeChain && Number(routeChain) !== deployment.chainId) { send(res, 404, { success: false, error: { code: 'unsupportedChain' } }); return; }
        if (!projection) { send(res, 503, { success: false, error: { code: 'protocolNotConfigured' } }); return; }
        const snapshot = await projection.snapshot({ pool, deployment, address: walletRoute?.[2] ?? address }) as { tokens: Array<{ address: string; creator: string; trades: unknown[] }>; withdrawals: unknown[]; holdings: unknown };
        if (url.pathname === '/api/snapshot') { send(res, 200, { success: true, data: snapshot }); return; }
        if (walletRoute) {
          const type = walletRoute[3];
          const data = type === 'launches' ? { items: snapshot.tokens.filter(t => t.creator.toLowerCase() === walletRoute[2].toLowerCase()) }
            : type === 'fees' ? { claims: snapshot.withdrawals } : { holdings: snapshot.holdings };
          send(res, 200, { success: true, data }); return;
        }
        if (launchRoute?.[2]) {
          const token = snapshot.tokens.find(t => t.address.toLowerCase() === launchRoute[2].toLowerCase());
          if (!token) { send(res, 404, { success: false, error: { code: 'tokenNotFound' } }); return; }
          if (launchRoute[3] === 'holders') { send(res, 503, { success: false, error: { code: 'holdersNotConfigured' } }); return; }
          send(res, 200, { success: true, data: launchRoute[3] === 'events' ? { events: token.trades, nextCursor: null } : token }); return;
        }
        const page = Number(url.searchParams.get('page') || 1), limit = Number(url.searchParams.get('limit') || 20);
        if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
          send(res, 400, { success: false, error: { code: 'invalidPagination' } }); return;
        }
        const query = (url.searchParams.get('query') || '').toLowerCase();
        const tokens = snapshot.tokens.filter(t => JSON.stringify(t).toLowerCase().includes(query));
        send(res, 200, { success: true, data: { items: tokens.slice((page - 1) * limit, page * limit), nextCursor: null,
          pagination: { page, pageSize: limit, total: tokens.length, totalPages: Math.ceil(tokens.length / limit) } } }); return;
      }
      send(res, 404, { success: false, error: { code: 'notFound' } });
    } catch (error) {
      if (error instanceof AuthError || error instanceof XLookupError) { send(res, error.status, { success: false, error: { code: error.code } }); return; }
      // Do not expose connection strings, RPC credentials or internal SQL to browsers.
      send(res, 503, { success: false, error: { code: 'serviceUnavailable' } });
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const path = process.env.STANDS_DEPLOYMENT_PATH || 'contracts/deployment.json';
  const deployment = existsSync(path) ? loadDeployment(path) : undefined, pool = createPool();
  if (!deployment && !loadAuthConfig()) throw new Error('Configure authentication or a contract deployment before starting the API');
  let projection: Projection | undefined;
  if (process.env.STANDS_PROJECTION_MODULE) {
    projection = await import(pathToFileURL(resolve(process.env.STANDS_PROJECTION_MODULE)).href);
    if (typeof projection?.snapshot !== 'function') throw new Error('Projection module must export snapshot');
  }
  const server = createApi(pool, deployment, projection);
  server.listen(integer(process.env.API_PORT, 3001, 1), process.env.API_HOST || '127.0.0.1', () => console.log('Stands API listening'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(() => { void pool.end(); }); });
}
