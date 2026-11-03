import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { ChevronDown } from "lucide-react";
import { MorphIcon } from "../ui/icons";
function Options({ id, above, height, children }: { id: string; above: boolean; height: number; children: ReactNode }) {
  const present = useIsPresent();
  return <motion.div className={"field-options " + (above ? "opens-above" : "")} id={id + "-options"} role="listbox" aria-labelledby={id + "-label"} aria-hidden={!present} style={{ maxHeight: height, pointerEvents: present ? "auto" : "none" }} initial={{ opacity: 0, scale: .98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .98 }} transition={{ duration: .12 }}>{children}</motion.div>;
}
export default function FeeSelect({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const id = useId(), root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false), [above, setAbove] = useState(false), [height, setHeight] = useState(280);
  useEffect(() => {
    if (!open) return;
    const selected = root.current?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]');
    selected?.focus({ preventScroll: true }); selected?.scrollIntoView({ block: "nearest" });
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const resize = () => setOpen(false);
    document.addEventListener("pointerdown", outside); window.addEventListener("resize", resize);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("resize", resize); };
  }, [open]);
  function show() {
    const box = trigger.current!.getBoundingClientRect(), header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height")) || 80;
    const rail = document.querySelector(".rail")?.getBoundingClientRect();
    const bottomEdge = innerWidth <= 760 && rail ? rail.top : innerHeight;
    const top = box.top - header - 14, bottom = bottomEdge - box.bottom - 14;
    const up = bottom < 260 && top > bottom;
    setAbove(up); setHeight(Math.max(100, Math.min(280, up ? top : bottom))); setOpen(true);
  }
  function close() { setOpen(false); trigger.current?.focus({ preventScroll: true }); }
  function key(event: KeyboardEvent) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!open) { show(); return; }
    const options = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') || [])];
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? 9 : (index + (event.key === "ArrowDown" ? 1 : -1) + 10) % 10;
    options[next]?.focus({ preventScroll: true }); options[next]?.scrollIntoView({ block: "nearest" });
  }
  return <div className="fee-field">
    <span id={id + "-label"} className="field-caption field-select-label">{label}</span>
    <div className="field-select" ref={root} onKeyDown={key} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false); }}>
      <button type="button" id={id} ref={trigger} className="field-select-trigger" aria-labelledby={id + "-label"} aria-describedby={id + "-value"} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id + "-options" : undefined} onClick={() => open ? close() : show()}>
        <span id={id + "-value"}>{value}%</span><motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: .15 }}><ChevronDown size={16}/></motion.span>
      </button>
      <AnimatePresence>{open && <Options id={id} above={above} height={height}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map(option => <button type="button" role="option" tabIndex={-1} aria-selected={option === value} key={option} onClick={() => { onChange(option); close(); }}><span>{option}%</span>{option === value && <MorphIcon shape="check" size={15}/>}</button>)}
      </Options>}</AnimatePresence>
    </div>
  </div>;
}
