import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { motion, useInView } from "motion/react";
import { MorphIcon } from "./icons";
const reducedQuery = "(prefers-reduced-motion: reduce)";
function subscribeReduced(onChange: () => void) {
  const query = matchMedia(reducedQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
export default function VerifiedMark({ label, size = 18, animated = true }: { label: string; size?: number; animated?: boolean }) {
  const reduced = useSyncExternalStore(subscribeReduced, () => matchMedia(reducedQuery).matches, () => true), [spark, setSpark] = useState(false);
  const ref = useRef<HTMLSpanElement>(null), visible = useInView(ref, { amount: .7 }), id = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function settle() { if (timer.current) clearTimeout(timer.current); setSpark(false); }
  function replay() {
    if (reduced || !animated) return;
    if (timer.current) clearTimeout(timer.current);
    setSpark(true);
    timer.current = setTimeout(() => setSpark(false), 260);
  }
  useEffect(() => {
    if (reduced || !animated || !visible) { settle(); return; }
    let loop: ReturnType<typeof setTimeout>;
    const cycle = () => { replay(); loop = setTimeout(cycle, 4600); };
    const offset = [...id].reduce((sum, letter) => sum + letter.charCodeAt(0) * 19, 0) % 1100;
    loop = setTimeout(cycle, 1800 + offset);
    return () => { clearTimeout(loop); if (timer.current) clearTimeout(timer.current); };
  }, [reduced, visible, id, animated]);
  return <motion.span className="verified-mark" role="img" aria-label={label} title={label}
    ref={ref} style={{ width: size, height: size }} onPointerEnter={replay} onPointerLeave={settle}
    initial={reduced || !animated ? false : { scale: .94 }} animate={{ scale: spark ? 1.04 : 1 }}
    transition={{ type: "spring", stiffness: 420, damping: 28 }}>
    <svg className="verified-shape" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/></svg>
    <MorphIcon shape={spark ? "spark" : "check"} size={Math.round(size * .64)} strokeWidth={2.25} drawIn={animated}/>
  </motion.span>;
}
