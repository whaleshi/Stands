import { useEffect, useRef, useState, type PointerEvent, type KeyboardEvent, type MouseEvent, type TouchEvent } from 'react';
import { CHART_PADDING } from '../lib/chart-buybacks';
import { clampChartEnd, panChartEnd } from '../lib/chart-viewport';

type Gesture = { id: number; x: number; y: number; end: number; width: number; active: boolean };

export function useChartPan(first: number, latest: number, window: number, enabled: boolean) {
  const [end, setEnd] = useState<number>();
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<Gesture | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const pending = useRef<number | undefined>(undefined);
  const anchor = end === undefined ? latest : clampChartEnd(end, first, latest, window);
  const canPan = enabled && Number.isFinite(first) && latest - first > window * 0.985;
  function update(value: number) {
    setEnd(latest - value < 1 ? undefined : value);
  }
  function flush() {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    if (pending.current !== undefined) update(pending.current);
    pending.current = undefined;
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    flush();
    gesture.current = undefined;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  useEffect(() => () => { if (frame.current !== undefined) cancelAnimationFrame(frame.current); }, []);
  return {
    anchor, browsing: end !== undefined, dragging, canPan,
    reset: () => { pending.current = undefined; setEnd(undefined); },
    handlers: {
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (!canPan || !event.isPrimary || event.button !== 0
          || (event.target as Element).closest('button,a,input,[role="region"]')) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left + CHART_PADDING.left || event.clientX > bounds.right - CHART_PADDING.right) return;
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, end: anchor,
          width: bounds.width - CHART_PADDING.left - CHART_PADDING.right, active: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const drag = gesture.current;
        if (!drag || drag.id !== event.pointerId) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!drag.active) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
          if (Math.abs(dy) > Math.abs(dx)) { finish(event); return; }
          drag.active = true;
          setDragging(true);
        }
        event.preventDefault();
        pending.current = panChartEnd(drag.end, dx, drag.width, first, latest, window);
        if (frame.current === undefined) frame.current = requestAnimationFrame(() => {
          frame.current = undefined;
          if (pending.current !== undefined) update(pending.current);
          pending.current = undefined;
        });
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
      // Liveline's native touchmove listener prevents vertical scrolling. Keep
      // gesture ownership here; touch-action: pan-y lets the browser scroll.
      onTouchMoveCapture(event: TouchEvent<HTMLDivElement>) { event.stopPropagation(); },
      onMouseMoveCapture(event: MouseEvent<HTMLDivElement>) { if (gesture.current?.active) event.stopPropagation(); },
      onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        if (event.target !== event.currentTarget || !canPan) return;
        if (event.key === 'End') { event.preventDefault(); setEnd(undefined); }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          update(clampChartEnd(anchor + (event.key === 'ArrowLeft' ? -1 : 1) * window * 0.2, first, latest, window));
        }
      },
    },
  };
}
