import type { Pool } from 'pg';
import type { Identity } from '../src/lib/domain';
export const xUsersSchema = `
CREATE TABLE IF NOT EXISTS stands_x_users (
 x_user_id text PRIMARY KEY, username text NOT NULL, name text NOT NULL,
 avatar_url text, fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS stands_x_users_username ON stands_x_users(lower(username));
`;
export class XLookupError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export function xAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && url.hostname === 'pbs.twimg.com') {
      // X returns a 48px thumbnail by default; use the 400px variant for retina UI.
      url.pathname = url.pathname.replace(/_normal(?=\.[^/.]+$)/, '_400x400');
      return url.href;
    }
  } catch {}
  return undefined;
}
export function normalizeXUsername(raw: string) {
  const username = raw.trim().replace(/^@/, '');
  if (!/^[a-zA-Z0-9_]{1,15}$/.test(username)) throw new XLookupError(400, 'invalidXUsername');
  return username.toLowerCase();
}
export function createXLookup(pool: Pool, bearer = process.env.X_BEARER_TOKEN || '', fetcher: typeof fetch = fetch) {
  const pending = new Map<string, Promise<Identity>>();
  let windowStart = 0, calls = 0;
  async function lookup(username: string): Promise<Identity> {
    const cached = await pool.query('SELECT x_user_id,username,name,avatar_url FROM stands_x_users WHERE lower(username)=$1', [username]);
    const identity = (row: Record<string, string>): Identity => ({ id: row.x_user_id, handle: row.username, name: row.name, avatarUrl: xAvatarUrl(row.avatar_url), art: 'brand', color: '#eee' });
    if (cached.rows[0]) return identity(cached.rows[0]);
    if (!bearer) throw new XLookupError(503, 'xLookupNotConfigured');
    // Bound paid upstream calls per API process. Concurrent requests for one name share a lookup.
    if (Date.now() - windowStart >= 60_000) { windowStart = Date.now(); calls = 0; }
    if (calls++ >= 30) throw new XLookupError(429, 'xLookupRateLimited');
    let response: Response;
    try {
      response = await fetcher(`https://api.x.com/2/users/by/username/${username}?user.fields=profile_image_url`, {
        headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(8000), redirect: 'error',
      });
    } catch { throw new XLookupError(502, 'xLookupNetworkError'); }
    if (response.status === 401) throw new XLookupError(502, 'xLookupCredentials');
    if (response.status === 403) throw new XLookupError(502, 'xLookupForbidden');
    if (response.status === 402) throw new XLookupError(502, 'xLookupCredits');
    if (response.status === 429) throw new XLookupError(429, 'xLookupRateLimited');
    if (response.status === 404) throw new XLookupError(404, 'xUserNotFound');
    if (!response.ok) throw new XLookupError(502, 'xLookupUnavailable');
    const body = await response.json().catch(() => null) as { data?: { id: string; name: string; username: string; profile_image_url?: string }; errors?: { type?: string }[] } | null, user = body?.data;
    if (!user && body?.errors?.some((e: { type?: string }) => e.type?.endsWith('/resource-not-found'))) throw new XLookupError(404, 'xUserNotFound');
    if (!user || typeof user.id !== 'string' || !/^\d+$/.test(user.id) || typeof user.name !== 'string' || typeof user.username !== 'string' || normalizeXUsername(user.username) !== username) throw new XLookupError(502, 'xLookupUnavailable');
    const avatar = xAvatarUrl(user.profile_image_url) || null;
    // X ID is the durable identity; handles can change. Never update fee ownership by handle.
    await pool.query(`INSERT INTO stands_x_users(x_user_id,username,name,avatar_url) VALUES($1,$2,$3,$4)
      ON CONFLICT(x_user_id) DO UPDATE SET username=excluded.username,name=excluded.name,avatar_url=excluded.avatar_url,fetched_at=now()`, [user.id, user.username, user.name, avatar]);
    return identity({ x_user_id: user.id, username: user.username, name: user.name, avatar_url: avatar || '' });
  }
  return (raw: string): Promise<Identity> => {
    const username = normalizeXUsername(raw);
    const existing = pending.get(username); if (existing) return existing;
    const promise = lookup(username).finally(() => pending.delete(username));
    pending.set(username, promise); return promise;
  };
}
