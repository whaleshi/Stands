export type Page = 'markets' | 'rules' | 'discover' | 'bridge' | 'create' | 'profile' | 'platform' | 'detail';
const pages = ['markets', 'rules', 'bridge', 'create', 'profile', 'platform'];
export function readRoute(pathname: string): { page: Page; id: string | null } {
  const params = new URLSearchParams(location.search);
  if (pathname === '/' && (params.has('asset') || params.has('token'))) return { page: 'detail', id: params.get('asset') || params.get('token') };
  if (pathname === '/' && pages.includes(params.get('page') || '')) return { page: params.get('page') as Page, id: null };
  const path = pathname.replace(/\/+$/, '') || '/';
  const page = path.slice(1);
  if (pages.includes(page)) return { page: page as Page, id: null };
  if (path.startsWith('/token/')) {
    try { return { page: 'detail', id: decodeURIComponent(path.slice(7)) }; }
    catch { return { page: 'detail', id: null }; }
  }
  return { page: 'discover', id: null };
}
export function routePath(page: Page, id?: string | null, params = new URLSearchParams()) {
  const path = page === 'discover' ? '/' : page === 'detail' ? '/token/' + encodeURIComponent(id || '') : '/' + page;
  return path + (params.size ? '?' + params.toString() : '');
}
