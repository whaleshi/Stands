import {hypePerToken} from '../../lib/token-market';
import {usdPrice} from '../../lib/market';
import type {TokenSummary} from '../../lib/token-api-types';
import { useHypePrice } from "../../hooks/useHypePrice";
import { bn, formatCompactNumber, type BigNumber } from "../../lib/number";
import { useI18n } from "../../hooks/useI18n";
import type { Token } from "../../lib/domain";
import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { status,isPlatformToken } from "../../lib/domain";
import { marketCapUsd, tokenVolumeHype, tokenChange, usdCompact } from "../../lib/market";
import { Artwork } from "../ui/icons";
import { PlatformCardBorder } from "../ui/PlatformCardBorder";
import { Status } from "../shared/Status";
export function TokenCard({ token: p, now, onClick }: { token: Token|TokenSummary; now: number; onClick?: () => void }) {
  const { price: hypeUsd } = useHypePrice();
  const { t, n, relative } = useI18n(), state = status(p, now), change=tokenChange(p);
  const platform=isPlatformToken(p),market="sold" in p?p.onchain?.market:p.market;
  const handle=p.target?.handle?.replace(/^@/,'');
  const xUrl=p.target&&/^\d+$/.test(p.target.id)?`https://x.com/i/user/${p.target.id}`:handle&&/^[A-Za-z0-9_]{1,15}$/.test(handle)?`https://x.com/${handle}`:undefined;
  const accountLabel=p.target?.name||handle||`X #${p.target?.id??''}`;
  const label = platform?t("价格", "Price"):p.hookLaunch?t("累计金库收入", "Treasury fees"):state === "self" ? t("创建者收入", "Creator income") : state === "pending" ? t("待认领奖励", "Unclaimed reward") : state === "expired" ? t("超时转入回购", "Routed to buyback") : t("累计本人收入", "Endorser income");
  const value = p.hookLaunch?.projectFees ?? (state === "self" ? p.ledger.creator : state === "pending" ? p.ledger.pending : state === "expired" ? p.ledger.expired : p.ledger.recipient);
  const display = (amount: BigNumber.Value, unitPrice = false) => {
    const hype = bn(amount);
    if (!hype.isFinite()) return '—';
    if (!hypeUsd) return formatCompactNumber(hype, unitPrice || hype.abs().lt(0.01) ? undefined : {maximumFractionDigits: 2}) + ' HYPE';
    return unitPrice ? usdPrice(hype.times(hypeUsd)) : usdCompact(hype.times(hypeUsd), 2);
  };
  const cap = marketCapUsd(p, 1), volume = tokenVolumeHype(p);
  return <motion.article className="token-card" data-token={p.id} data-platform={platform||undefined}
    whileHover={onClick ? { y: -2 } : {}} whileTap={onClick ? { scale: .99 } : {}}>
    {platform && <PlatformCardBorder/>}
    {onClick&&<button type="button" className="token-card-open" aria-label={t('查看代币 ','View token ')+p.name} onClick={onClick}/>}
    <div className="card-top">
      <Artwork kind={p.art} color={p.color} image={p.image}/>
      <div className="card-identity">
        <div className="card-name"><h3 title={p.name}>{p.name}</h3><span>{"$" + p.symbol}</span></div>
        <div className="card-meta">{p.target?<p className="card-person">{t('邀请','For')} {xUrl?<a className="card-x-account" href={xUrl} target="_blank" rel="noopener noreferrer" title={accountLabel} onClick={e=>e.stopPropagation()}><b>{accountLabel}</b><Status token={p} now={now} compact/></a>:<><b>{accountLabel}</b><Status token={p} now={now} compact/></>}</p>:<><p className="card-person">{t('创建者','By')} <b>{p.creatorName}</b></p><Status token={p} now={now} compact/></>}</div>
      </div>
    </div>
    <div className="card-market">
      {platform ? <span>MC <b>{display(cap)}</b></span> :
        <span>{label} <b title={n(value, 4) + " HYPE"}>{display(value)}</b></span>}
      <span>{t("买", "Buy")} {p.buyTax}% <i>·</i> {t("卖", "Sell")} {p.sellTax}%</span>
    </div>
    <div className="card-metrics">
      <div><span>{platform ? label : "MC"}</span><strong>{platform ? display(market ? hypePerToken(market.sqrtPriceX96) : NaN, true) : display(cap)}</strong></div>
      <div><span>{t("24h 成交额", "24h volume")}</span><b title={n(volume, 4) + " HYPE"}>{display(volume)}</b></div></div>
    <div className="card-footer"><span>{relative(p.createdAt, now)}</span><span className={change > 0 ? "positive" : change < 0 ? "negative" : "muted"}>{!Number.isFinite(change)?"—":(change>0?"+":"")+n(change)+"%"} <ArrowUpRight size={12}/></span></div>
  </motion.article>;
}
