export type Page = 'markets' | 'rules' | 'discover' | 'bridge' | 'create' | 'profile' | 'platform' | 'detail';
const pages = ['markets', 'rules', 'bridge', 'create', 'profile', 'platform'];
export function readRoute(pathname: string): { page: Page; id: string | null } {
  const path = pathname.replace(/\/+$/, '') || '/';
  const page = path.slice(1);
  if (pages.includes(page)) return { page: page as Page, id: null };
  if (path.startsWith('/token/')) {
    try { const address=decodeURIComponent(path.slice(7)); return { page: 'detail', id: /^0x[0-9a-fA-F]{40}$/.test(address)?address.toLowerCase():null }; }
    catch { return { page: 'detail', id: null }; }
  }
  return { page: 'discover', id: null };
}
export function routePath(page: Page, id?: string | null, params = new URLSearchParams()) {
  if (page === 'detail' && !/^0x[0-9a-fA-F]{40}$/.test(id || '')) throw new Error('Invalid token address');
  const path = page === 'discover' ? '/' : page === 'detail' ? '/token/' + id!.toLowerCase() : '/' + page;
  return path + (params.size ? '?' + params.toString() : '');
}
