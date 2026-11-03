export type Page = 'rules' | 'discover' | 'bridge' | 'create' | 'profile' | 'platform' | 'detail';
const pages = ['rules', 'bridge', 'create', 'profile', 'platform'];
export function readRoute(pathname: string): { page: Page; id: string | null } {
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
