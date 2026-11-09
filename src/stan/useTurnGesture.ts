import { useEffect, useRef, useState } from "react";
import type { PointerEvent, MouseEvent, KeyboardEvent } from "react";
import { normalizeTurn } from "./turn";
type Props = {
  angle: number;
  onChange: (angle: number) => void;
  onTap: () => void;
};
export default function useTurnGesture({ angle, onChange, onTap }: Props) {
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    angle: number;
    sensitivity: number;
    moved: boolean;
    cancelled: boolean;
  } | null>(null);
  const callbacks = useRef({ onChange, onTap });
  callbacks.current = { onChange, onTap };
  const frame = useRef(0),
    pending = useRef<number | null>(null),
    suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const flush = () => {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (pending.current !== null) {
      const value = pending.current;
      pending.current = null;
      callbacks.current.onChange(value);
    }
  };
  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    },
    [],
  );
  const end = (event: PointerEvent<HTMLButtonElement>, cancel = false) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    flush();
    suppressClick.current = g.moved || g.cancelled || cancel;
    gesture.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return {
    dragging,
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || !event.isPrimary) return;
      suppressClick.current = false;
      gesture.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        angle,
        sensitivity:
          360 / (event.currentTarget.getBoundingClientRect().width * 0.9),
        moved: false,
        cancelled: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const g = gesture.current;
      if (!g || event.pointerId !== g.id || g.cancelled) return;
      const dx = event.clientX - g.x,
        dy = event.clientY - g.y;
      if (!g.moved) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.2) {
          g.cancelled = true;
          return;
        }
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        g.moved = true;
        setDragging(true);
      }
      event.preventDefault();
      event.stopPropagation();
      pending.current = normalizeTurn(g.angle - dx * g.sensitivity);
      if (!frame.current)
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          flush();
        });
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => end(event),
    onPointerCancel: (event: PointerEvent<HTMLButtonElement>) =>
      end(event, true),
    onLostPointerCapture: () => {
      flush();
      gesture.current = null;
      setDragging(false);
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (event.detail > 0 && suppressClick.current) {
        suppressClick.current = false;
        return;
      }
      callbacks.current.onTap();
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        callbacks.current.onChange(
          normalizeTurn(
            angle +
              (event.key === "ArrowLeft" ? 1 : -1) * (event.shiftKey ? 45 : 15),
          ),
        );
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        callbacks.current.onChange(event.key === "Home" ? 0 : 180);
      }
    },
  };
}
