// Open synchronously from the user's click, before wallet signatures or API awaits.
export function openXPopup() {
  const width = 560, height = 720;
  const popup = window.open('about:blank', '_blank', `popup=yes,width=${width},height=${height},left=${Math.max(0, window.screenX + (window.outerWidth - width) / 2)},top=${Math.max(0, window.screenY + (window.outerHeight - height) / 2)}`);
  if (!popup) throw new Error('popupBlocked');
  popup.document.title = 'X';
  popup.document.body.textContent = '正在打开 X 授权… / Opening X authorization…';
  return popup;
}
export function authorizeXPopup(popup: Window, url: string, signal: AbortSignal): Promise<void> {
  const target = new URL(url), state = target.searchParams.get('state');
  if (target.origin !== 'https://x.com' || target.pathname !== '/i/oauth2/authorize' || !state || !/^[a-f0-9]{64}$/.test(state)) throw new Error('invalidResponse');
  return new Promise((resolve, reject) => {
    const channel = new BroadcastChannel('stands-x-auth:' + state);
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return; settled = true;
      clearTimeout(timeout); clearInterval(poll); channel.close();
      window.removeEventListener('message', onMessage); signal.removeEventListener('abort', onAbort);
      try { popup.close(); } catch {}
      if (error) reject(error); else resolve();
    };
    const accept = (data: unknown) => {
      if (!data || typeof data !== 'object') return;
      const message = data as { type?: string; state?: string; result?: string };
      if (message.type !== 'stands-x-auth' || message.state !== state || typeof message.result !== 'string') return;
      finish(message.result === 'linked' ? undefined : new Error(/^[a-zA-Z]+$/.test(message.result) ? message.result : 'xLinkFailed'));
    };
    const onMessage = (event: MessageEvent) => { if (event.origin === window.location.origin && event.source === popup) accept(event.data); };
    const onAbort = () => finish(new Error('canceled'));
    channel.onmessage = event => accept(event.data);
    window.addEventListener('message', onMessage); signal.addEventListener('abort', onAbort, { once: true });
    const timeout = window.setTimeout(() => finish(new Error('invalidOAuthState')), 10 * 60_000);
    let closedAt = 0;
    const poll = window.setInterval(() => {
      // Allow the completion message to arrive before treating a closed window as cancellation.
      if (popup.closed && document.hasFocus()) { closedAt ||= Date.now(); if (Date.now() - closedAt > 1500) finish(new Error('canceled')); } else { closedAt = 0; }
    }, 400);
    if (signal.aborted) { onAbort(); return; }
    if (popup.closed) { finish(new Error('canceled')); return; }
    try { popup.location.href = target.href; } catch { finish(new Error('xLinkFailed')); }
  });
}
