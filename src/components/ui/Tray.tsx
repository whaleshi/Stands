import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { MorphIcon } from "./icons";
import { useI18n } from "../../hooks/useI18n";
export function Tray({ title, children, onClose, className = "" }: { title: string; children: ReactNode; onClose: () => void; className?: string }) {
  const { t } = useI18n(), ref = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement, old = document.body.style.overflow;
    document.body.style.overflow = "hidden"; ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab") return;
      const elements = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select,textarea,[tabindex="0"]') || [])].filter(el => el.getClientRects().length);
      const first = elements[0], last = elements.at(-1);
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.body.style.overflow = old; document.removeEventListener("keydown", key); previous?.focus(); };
  }, []);
  return <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
    <motion.div className={"tray " + className} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} ref={ref}
      initial={{ y: 28, scale: .98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 22, scale: .98 }}
      transition={{ type: "spring", stiffness: 400, damping: 36 }} onClick={e => e.stopPropagation()}>
      <div className="tray-head"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label={t("关闭弹窗", "Close dialog")}><MorphIcon shape="close"/></button></div><div className="tray-body" tabIndex={0} role="region" aria-label={t("弹窗内容", "Dialog content")}>{children}</div>
    </motion.div>
  </motion.div>;
}
