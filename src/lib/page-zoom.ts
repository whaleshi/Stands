/** Keep the app viewport steady without blocking scrolling or chart dragging. */
export function installPageZoomLock() {
  const cancel = (event: Event) => {
    if (event.cancelable) event.preventDefault();
  };
  const wheel = (event: WheelEvent) => {
    // Trackpad pinch is also delivered as Ctrl + wheel in Chromium.
    if (event.ctrlKey || event.metaKey) cancel(event);
  };
  const keydown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey
      && (['+', '=', '-', '_'].includes(event.key)
        || ['NumpadAdd', 'NumpadSubtract'].includes(event.code))) cancel(event);
  };
  const multitouch = (event: TouchEvent) => {
    if (event.touches.length > 1) cancel(event);
  };
  const active = { capture: true, passive: false };
  window.addEventListener('wheel', wheel, active);
  window.addEventListener('keydown', keydown, true);
  // WebKit exposes native pinch gestures separately from wheel events.
  window.addEventListener('gesturestart', cancel, active);
  window.addEventListener('gesturechange', cancel, active);
  window.addEventListener('touchstart', multitouch, active);
  window.addEventListener('touchmove', multitouch, active);
  return () => {
    window.removeEventListener('wheel', wheel, true);
    window.removeEventListener('keydown', keydown, true);
    window.removeEventListener('gesturestart', cancel, true);
    window.removeEventListener('gesturechange', cancel, true);
    window.removeEventListener('touchstart', multitouch, true);
    window.removeEventListener('touchmove', multitouch, true);
  };
}
