import { useHypePrice } from "../../hooks/useHypePrice";
import { bn, sum } from "../../lib/number";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { usdCompact } from "../../lib/market";
import { MorphIcon } from "../ui/icons";
import { useExternalTrading } from "../../providers/ExternalTradingProvider";
import { externalFeeTotals } from "../../lib/external-fees";
import { useFeeAmount } from "./ExternalExecution";
import { useFunding } from "../platform/PlatformFunding";
export default function MarketAccounting({ marketVolume }: { marketVolume: number }) {
  const { hypeUsd } = useHypePrice();
  const { t, n } = useI18n(), { store, address: WALLET } = useProduct(), [expanded, setExpanded] = useState(false), reduced = useReducedMotion();
  const funding = useFunding(), walletVolume = sum(store.tokens.flatMap(token => token.trades.filter(trade => trade.wallet.toLowerCase() === WALLET.toLowerCase()).map(trade => trade.hype))).toNumber();
  const { fees, records } = useExternalTrading(), external = externalFeeTotals(fees), amount = useFeeAmount();
  const show = (value: number | null | undefined) => (funding.known ? amount(value) : "—") + " HYPE";
  const userVolume = records === null ? null : sum([walletVolume, ...records.filter(row => row.status === "confirmed").map(row => row.actual?.feeBaseHype || 0)]).toNumber();
  const rows = [
    [t("当前筛选的市场成交额", "Market volume · Current filter"), usdCompact(marketVolume), t("已收录池的区间快照", "Selected-window snapshot of listed pools")],
    [t("当前钱包 · Stands 入口成交", "This wallet · Trades via Stands"), userVolume === null ? "—" : usdCompact(bn(userVolume).times(hypeUsd)), t("按用户成交记录统计，兑换步骤不重复计数", "User executions, without counting swap legs twice")],
    [t("Stands 发行协议手续费", "Stands issuance-protocol fees"), show(funding.protocolFees), t("Stands 业务币官方池，不含外部协议费", "Official Stands business-token pools only")],
    [t("外部交易服务费 · 1%", "External trading service fees · 1%"), show(external?.serviceFeeHype), t("仅统计通过 Stands 成功执行、实际收取的费用", "Only fees actually collected on successful Stands executions")],
    [t("外部服务费回购份额 · 20%", "External fee buyback share · 20%"), show(external?.buybackHype), t("以实际服务费为分母；归集与实际销毁分开", "20% of actual service fees; collection is separate from burns")],
    [t("外部服务费平台收入 · 80%", "External fee platform revenue · 80%"), show(external?.platformIncomeHype), t("进入平台收入钱包，不属于用户可领取收入", "Platform revenue wallet, separate from user-claimable income")],
    [t("平台币回购", "Platform-token buybacks"), show(funding.collected), t("归集资金；已执行 ", "Collected; executed ") + show(funding.spent)],
    [t("跨链金额", "Bridged value"), "—", t("独立统计，不计入成交、手续费或回购", "Separate from volume, fees and buybacks")],
  ];
  return <section className="market-accounting"><button type="button" aria-expanded={expanded} aria-controls="market-accounting-body" onClick={() => setExpanded(value => !value)}><span>{t("统计口径与费用归属", "Data scope & fee ownership")}</span><MorphIcon shape={expanded ? "minus" : "plus"} size={16}/></button><AnimatePresence initial={false}>{expanded && <motion.div id="market-accounting-body" initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}} transition={{duration:reduced?0:.18}}><dl>{rows.map(([label, value, scope]) => <div key={label}><dt>{label}<small>{scope}</small></dt><dd>{value}</dd></div>)}</dl></motion.div>}</AnimatePresence></section>;
}
