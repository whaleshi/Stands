import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timer = setTimeout(() => setStatus("idle"), 1800);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  const hint = status === "copied" ? t("已复制", "Copied") :
    status === "failed" ? t("复制失败，请重试", "Copy failed. Try again.") :
    label ?? t("复制", "Copy");

  return <button type="button" aria-label={hint} title={hint} onClick={() => void copy()}>
    {status === "copied" ? <Check size={14}/> : <Copy size={14}/>}
  </button>;
}
