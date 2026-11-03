import { useI18n } from "../../hooks/useI18n";
import "./brand-state.css";
export type BrandStateKind =
  "empty" | "search" | "loading" | "offline" | "error";
export default function BrandState({
  kind = "empty",
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
  horizontal = false,
}: {
  kind?: BrandStateKind;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  horizontal?: boolean;
}) {
  return (
    <div
      className={`brand-state brand-state--${kind}${compact ? " brand-state--compact" : ""}${horizontal ? " brand-state--horizontal" : ""}`}
      role={
        kind === "error"
          ? "alert"
          : kind === "loading" || kind === "offline"
            ? "status"
            : undefined
      }
    >
      <div className="brand-state-art" aria-hidden="true">
        <span className="brand-state-plate" />
        <img src="/assets/logo.png" alt="" />
        {kind === "loading" ? (
          <span className="brand-state-dots">
            <i />
            <i />
            <i />
          </span>
        ) : kind === "error" ? (
          <span className="brand-state-badge">!</span>
        ) : kind === "offline" ? (
          <span className="brand-state-disconnected" />
        ) : null}
      </div>
      <div className="brand-state-copy">
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </div>
      {actionLabel && onAction && (
        <button type="button" className="secondary" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  return <BrandState title={t("暂无数据", "No data")} compact={compact}/>;
}
