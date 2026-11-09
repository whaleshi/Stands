import { useI18n } from "../../hooks/useI18n";
import type { Token } from "../../lib/domain";
import { status,isPlatformToken } from "../../lib/domain";
import VerifiedMark from "../ui/VerifiedMark";
export function Status({ token, now, compact = false }: { token: Pick<Token,"createdAt"|"mode"|"endorsedAt"|"onchain"|"hookLaunch">&{platformToken?:boolean}; now?: number; compact?: boolean }) {
  const { t } = useI18n(), state = status(token, now);
  if(isPlatformToken(token))return <span className="status self">{t('平台币','Platform token')}</span>;
  if(token.hookLaunch)return <span className="status self">V4 Hook</span>;
  const label = { self: t("自主发行", "Self-launch"), pending: t("待本人站台", "Awaiting endorsement"), expired: t("奖励窗口已结束", "Window closed"), endorsed: t("本人已站台", "Endorsed") }[state];
  if (state === "endorsed") return <VerifiedMark label={label} size={compact ? 18 : 20}/>;
  return <span className={"status " + state} title={label}>
    {state === "pending" ? <span className="status-ring"/> : null}{state === "pending" && compact ? t("待站台", "Pending") : label}
  </span>;
}
