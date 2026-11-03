import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { MorphIcon } from "../ui/icons";
import { useI18n } from "../../hooks/useI18n";
type Option = { value: string; label: string };
export default function SortMenu({ value, onChange, options }: { value: string; onChange: (value: string) => void; options: Option[] }) {
  const { t } = useI18n(), [open, setOpen] = useState(false), id = useId();
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const selected = root.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]');
    selected?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function close() { setOpen(false); trigger.current?.focus(); }
  function key(event: KeyboardEvent) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
    const choices = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') || [])];
    const selected = choices.indexOf(document.activeElement as HTMLButtonElement);
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      const next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : (selected + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
      choices[next]?.focus();
    }
  }
  return <div className="sort-control" ref={root} onKeyDown={key} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
  }}>
    <button ref={trigger} type="button" className="sort-select sort-trigger" aria-label={t("排序方式", "Sort tokens")} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
      <SlidersHorizontal size={16}/><span>{options.find(option => option.value === value)?.label}</span><motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: .16 }}><ChevronDown size={13}/></motion.span>
    </button>
    <AnimatePresence>{open && <motion.div className="sort-menu" id={id} role="menu" aria-label={t("排序方式", "Sort tokens")} initial={{ opacity: 0, y: -4, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -3, scale: .98 }} transition={{ duration: .14 }}>
      {options.map(option => <button type="button" key={option.value} role="menuitemradio" aria-checked={option.value === value} onClick={() => { onChange(option.value); close(); }}><span>{option.label}</span>{option.value === value && <MorphIcon shape="check" size={16}/>}</button>)}
    </motion.div>}</AnimatePresence>
  </div>;
}
