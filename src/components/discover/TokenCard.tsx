import type {TokenSummary} from '../../lib/token-api-types';
import { useHypePrice } from "../../hooks/useHypePrice";
import { bn } from "../../lib/number";
import { useI18n } from "../../hooks/useI18n";
import type { Token } from "../../lib/domain";
import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { status } from "../../lib/domain";
import { marketCapUsd, tokenVolumeHype, tokenChange, usdCompact } from "../../lib/market";
import { Artwork } from "../ui/icons";
import { Status } from "../shared/Status";
export function TokenCard({ token: p, now, onClick }: { token: Token|TokenSummary; now: number; onClick?: () => void }) {
  const { hypeUsd } = useHypePrice();
  const { t, n, relative } = useI18n(), state = status(p, now), change=tokenChange(p);
  const label = state === "self" ? t("创建者收入", "Creator income") : state === "pending" ? t("待认领奖励", "Unclaimed reward") : state === "expired" ? t("超时转入回购", "Routed to buyback") : t("累计本人收入", "Endorser income");
  const value = state === "self" ? p.ledger.creator : state === "pending" ? p.ledger.pending : state === "expired" ? p.ledger.expired : p.ledger.recipient;
  return <motion.button type="button" className="token-card" data-token={p.id} onClick={onClick}
    whileHover={onClick ? { y: -2 } : {}} whileTap={onClick ? { scale: .99 } : {}}>
    <div className="card-top">
      <Artwork kind={p.art} color={p.color} image={p.image}/>
      <div className="card-identity">
        <div className="card-name"><h3 title={p.name}>{p.name}</h3><span>{"$" + p.symbol}</span></div>
        <div className="card-meta"><p className="card-person">{p.target ? <>{t("邀请", "For")} <b>{p.target.name}</b></> : <>{t("创建者", "By")} <b>{p.creatorName}</b></>}</p><Status token={p} now={now} compact/></div>
      </div>
    </div>
    <div className="card-market"><span>MC <b>{usdCompact(marketCapUsd(p, hypeUsd))}</b></span><span>{t("买", "Buy")} {p.buyTax}% <i>·</i> {t("卖", "Sell")} {p.sellTax}%</span></div>
    <div className="card-metrics"><div><span>{label}</span><strong title={n(value, 4) + " HYPE"}>{usdCompact(bn(value).times(hypeUsd))}</strong></div>
      <div><span>{t("24h 成交额", "24h volume")}</span><b title={n(tokenVolumeHype(p), 4) + " HYPE"}>{usdCompact(tokenVolumeHype(p).times(hypeUsd))}</b></div></div>
    <div className="card-footer"><span>{relative(p.createdAt, now)}</span><span className={change > 0 ? "positive" : change < 0 ? "negative" : "muted"}>{!Number.isFinite(change)?"—":(change>0?"+":"")+n(change)+"%"} <ArrowUpRight size={12}/></span></div>
  </motion.button>;
}
