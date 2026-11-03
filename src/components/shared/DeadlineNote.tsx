import { useI18n } from "../../hooks/useI18n";
import type { Token } from "../../lib/domain";
import { deadline, status } from "../../lib/domain";
export function DeadlineNote({ token, now }: { token: Token; now: number }) {
  const { t, date, remaining } = useI18n(), state = status(token, now);
  if (state === "self" || state === "endorsed") return null;
  return <div className={"deadline-note " + (state === "expired" ? "expired" : "")}>
    <b>{state === "expired" ? t("历史奖励已转入回购", "Past rewards routed to buyback") : t("奖励窗口剩余 ", "Reward window · ") + remaining(deadline(token), now)}</b>
    <p>{state === "expired" ? t("现在确认，仅获得未来交易手续费的 45%。", "Endorse now to earn 45% of future trading fees.") :
      date(deadline(token)) + t(" 截止；超时未确认，暂存及之后的站台份额转入回购。", " deadline. Unclaimed and subsequent endorser shares go to buyback after expiry.")}</p>
  </div>;
}
