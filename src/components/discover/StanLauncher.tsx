import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { X } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import "./stan-launcher.css";

type Point = { x: number; y: number };

export default function StanLauncher() {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState<Point>();
  const launcher = useRef<HTMLDivElement>(null);
  const eyeLayer = useRef<SVGGElement>(null);
  const gesture = useRef<{ id: number; start: Point; origin: Point } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    const eyes = eyeLayer.current;
    const svg = eyes?.ownerSVGElement;
    if (!eyes || !svg) return;

    let previous: Point | undefined;
    let look: { point: Point; direction?: Point } | undefined;
    let frame: number | undefined;
    const listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal };

    const draw = () => {
      frame = undefined;
      let x = 0, y = 0;
      if (look) {
        const box = svg.getBoundingClientRect();
        // The original eye pair sits at (354, 444) in the Studio viewBox.
        const dx = look.direction?.x ?? look.point.x - (box.left + box.width * 454 / 840);
        const dy = look.direction?.y ?? look.point.y - (box.top + box.height * 384 / 840);
        const distance = Math.max(look.direction ? 5 : 38, Math.hypot(dx, dy));
        x = 34 * dx / distance;
        y = 24 * dy / distance;
      }
      eyes.style.setProperty("--stan-look-x", `${x}px`);
      eyes.style.setProperty("--stan-look-y", `${y}px`);
    };

    function track(event: globalThis.PointerEvent) {
      if (!event.isPrimary) return;
      const point = { x: event.clientX, y: event.clientY };
      const pulling = dragged.current && gesture.current?.id === event.pointerId;
      const direction = pulling && previous ? { x: point.x - previous.x, y: point.y - previous.y } : undefined;
      if (direction && !direction.x && !direction.y) return;
      previous = point;
      look = { point, direction };
      frame ??= requestAnimationFrame(draw);
    }

    function reset() {
      previous = look = undefined;
      frame ??= requestAnimationFrame(draw);
    }

    window.addEventListener("pointerdown", track, options);
    window.addEventListener("pointermove", track, options);
    window.addEventListener("pointerup", event => {
      if (event.isPrimary && (event.pointerType !== "mouse" || look?.direction)) reset();
    }, options);
    window.addEventListener("pointercancel", event => { if (event.isPrimary) reset(); }, options);
    window.addEventListener("pointerout", event => { if (!event.relatedTarget) reset(); }, options);
    window.addEventListener("blur", reset, options);
    return () => {
      listeners.abort();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [dismissed]);

  function startDrag(event: PointerEvent<HTMLAnchorElement>) {
    const element = launcher.current;
    if (!element || !event.isPrimary || event.button !== 0) return;
    gesture.current = {
      id: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: { x: element.offsetLeft, y: element.offsetTop },
    };
    dragged.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLAnchorElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    const x = event.clientX - active.start.x;
    const y = event.clientY - active.start.y;
    if (!dragged.current && Math.max(Math.abs(x), Math.abs(y)) < 6) return;
    dragged.current = true;
    setPosition({ x: active.origin.x + x, y: active.origin.y + y });
  }

  function endDrag(event: PointerEvent<HTMLAnchorElement>) {
    if (gesture.current?.id === event.pointerId) gesture.current = null;
  }

  if (dismissed) return null;

  return <div className="stan-launcher-area">
    <div className="stan-launcher" ref={launcher}
      style={position && { "--stan-x": `${position.x}px`, "--stan-y": `${position.y}px` } as CSSProperties}>
      <a className="stan-launcher-link" href="/stan" target="_blank" rel="noopener noreferrer" draggable={false}
        aria-label={t("在新标签页打开吉祥物工作台", "Open Stan Studio in a new tab")}
        onPointerDown={startDrag} onPointerMove={moveDrag}
        onPointerUp={event => { moveDrag(event); endDrag(event); }}
        onPointerCancel={endDrag} onLostPointerCapture={endDrag}
        onClick={event => { if (dragged.current && event.detail > 0) event.preventDefault(); }}>
        <svg className="stan-launcher-eyes" viewBox="-100 60 840 840" aria-hidden="true" focusable="false">
          <g ref={eyeLayer}>
            <rect x="308.5" y="412" width="27" height="64" rx="13.5" transform="rotate(13 322 444)"/>
            <rect x="372.5" y="412" width="27" height="64" rx="13.5" transform="rotate(13 386 444)"/>
          </g>
        </svg>
      </a>
      <button className="stan-launcher-close" type="button"
        aria-label={t("关闭吉祥物入口", "Dismiss Stan Studio shortcut")} onClick={() => setDismissed(true)}>
        <X size={16} aria-hidden="true"/>
      </button>
    </div>
  </div>;
}
