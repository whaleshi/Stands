import { bn } from "../../lib/number";
import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, Copy } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { SUPPLY } from "../../lib/domain";
import PlatformFunding, { BuybackRecords, CollectionRecords, useFunding } from "./PlatformFunding";
import { Fact } from "../ui/Fact";
import BrandState, { EmptyState } from "../ui/BrandState";
import type { OpenSheet } from "../../types/actions";
import "./platform.css";
const PriceChart = lazy(() => import("../shared/PriceChart"));
type Tab = "trades" | "buybacks" | "holders" | "issuance";
type TradeDraft = { side: "buy" | "sell"; buy: string; sell: string; slippage: string };
function loadTrade(): TradeDraft {
  const blank: TradeDraft = { side: "buy", buy: "", sell: "", slippage: "1" };
  try { const data = JSON.parse(sessionStorage.getItem("stands-platform-trade") || "null"); return data && ["buy", "sell"].includes(data.side) ? { ...blank, ...data } : blank; } catch { return blank; }
}
// The platform token has not been issued. Market values, holdings and execution
// receipts stay unavailable until a public contract, official pool and adapters exist.
export default function Platform({ open, theme, onBridge }: { open: OpenSheet; theme: "light" | "dark"; onBridge: () => void }) {
  const { t, n } = useI18n(), { store, wallet, now, online, storageError, live, serviceError } = useProduct();
  const funding = useFunding(), data = { ...funding.native, collected: funding.collected, spent: funding.spent, burned: funding.burned }, known = online && !storageError && (!live || !serviceError);
  const [tab, setTab] = useState<Tab>("trades"), [markers, setMarkers] = useState(true), [recordKind, setRecordKind] = useState("buybacks");
  const [draft, setDraft] = useState(loadTrade);
  useEffect(() => { try { sessionStorage.setItem("stands-platform-trade", JSON.stringify(draft)); } catch {} }, [draft]);
  const amount = (value: number | null, digits = 4) => known && value !== null ? n(value, digits) : "—";
  function details(next: Tab) { setTab(next); requestAnimationFrame(() => document.getElementById("platform-records")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })); }
  const issuance = <>
    <dl className="facts">
      <Fact label={t("代币名称 / 简称", "Name / symbol")}>{t("待公布", "To be announced")}</Fact>
      <Fact label={t("网络 / 官方池", "Network / official pool")}>Elysium / —</Fact>
      <Fact label={t("合约地址", "Contract address")}>—</Fact>
      <Fact label={t("初始总量", "Initial supply")}>1,000,000,000</Fact>
      <Fact label={t("初始分配", "Initial allocation")}>{t("100% 官方池单边代币流动性", "100% token-only official-pool liquidity")}</Fact>
      <Fact label={t("首买前 HYPE 储备", "Pre-buy HYPE reserve")}>0 HYPE</Fact>
      <Fact label={t("团队等预留", "Team and other reserves")}>0</Fact>
      <Fact label={t("增发 / 解锁", "Minting / vesting")}>{t("无", "None")}</Fact>
      <Fact label={t("首买前初始化 FDV", "Pre-buy initial FDV")}>60 HYPE</Fact>
      <Fact label={t("初始化单价", "Initial unit price")}>0.00000006 HYPE</Fact>
      <Fact label={t("买入 / 卖出费率", "Buy / sell fee")}>0% / 0%</Fact>
      <Fact label={t("官方 LP 本金", "Official LP principal")}>{t("锁定", "Locked")}</Fact>
      <Fact label={t("启动买入 / 当前持仓", "Opening buys / holdings")}>—</Fact>
      <Fact label={t("剩余供应", "Remaining supply")}>{amount(data.burned == null ? null : SUPPLY - data.burned, 0)}</Fact>
    </dl>
    <p className="section-note">{t("FDV = 官方池现价 × 初始 10 亿枚；销毁量与剩余供应单列。初始化估值不代表池内预存资金。", "FDV = official-pool price × the initial 1 billion tokens. Burned and remaining supply are reported separately. Initial valuation is not a pre-funded pool balance.")}</p>
    <p className="section-note">{t("团队、投资人、社区、生态及金库预留均为 0，无预留解锁。启动买入按最终公开安排披露。", "No team, investor, community, ecosystem or treasury reserves, and no reserve vesting. Opening purchases will be disclosed with the final launch information.")}</p>
    <button className="text-button" onClick={() => open({ type: "rules" })}>{t("完整玩法规则", "Read the full rules")}<ArrowRight size={15}/></button>
  </>;
  return <div className="platform-page platform-market-page">
    <div className="page-heading"><h1>{t("平台币", "Platform token")}</h1><button className="text-button" onClick={() => open({ type: "rules" })}>{t("玩法规则", "How it works")}<ArrowUpRight size={15}/></button></div>
    <header className="platform-token-header"><img src="/assets/logo.png" alt=""/><div><h2>{t("Stands 平台币", "Stands platform token")}</h2><div className="platform-token-meta"><span>Elysium</span><span>{t("尚未发行", "Not issued")}</span><button disabled aria-label={t("复制平台币合约", "Copy platform contract")}><Copy size={13}/>{t("合约待公布", "Contract pending")}</button></div></div></header>
    <div className="platform-market-grid">
      <section className="panel platform-price-panel"><div className="platform-price-head"><span>{t("价格 · USD", "Price · USD")}</span><strong>—</strong><small>— 24h</small></div>
        <dl className="platform-market-facts"><div><dt>FDV</dt><dd>—</dd></div><div><dt>{t("24h 成交额", "24h volume")}</dt><dd>—</dd></div><div><dt>{t("实际 HYPE 储备", "Actual HYPE reserve")}</dt><dd>—</dd></div></dl>
        <Suspense fallback={<BrandState kind="loading" compact title={t("加载图表", "Loading chart")}/>}><PriceChart base={0} symbol={t("平台币", "Platform token")} buyTax={0} sellTax={0} theme={theme} createdAt={now} empty defaultLine={false}/></Suspense>
        <div className="platform-chart-foot"><span>{t("成交量", "Volume")} <b>—</b></span><label><input type="checkbox" checked={markers} onChange={e => setMarkers(e.target.checked)}/>{t("显示回购标记", "Show buyback markers")}</label></div>
      </section>
      <aside className="platform-trade-wrap"><section className="panel platform-trade-panel" aria-label={t("平台币交易", "Platform token trade")}>
        <div className="segmented trade-switch">{(["buy", "sell"] as const).map(side => <button key={side} type="button" className={draft.side === side ? "active" : ""} aria-pressed={draft.side === side} onClick={() => setDraft(d => ({ ...d, side }))}>{side === "buy" ? t("买入", "Buy") : t("卖出", "Sell")}</button>)}</div>
        <div className="platform-balance"><span>{t("支付", "Pay")}</span><span>{t("余额", "Balance")} {draft.side === "buy" && wallet && known ? n(store.balance, 4) : "—"}</span></div>
        <label className="amount-input"><input aria-label={t("平台币交易金额", "Platform trade amount")} inputMode="decimal" type="number" min="0" step="any" placeholder="0.00" value={draft[draft.side]} onChange={e => setDraft(d => ({ ...d, [d.side]: e.target.value }))}/><b>{draft.side === "buy" ? "HYPE" : t("平台币", "Token")}</b></label>
        <div className="quick-amounts">{(draft.side === "buy" ? ["0.1", "0.5", "1"] : ["25%", "50%", "MAX"]).map(value => <button key={value} type="button" disabled={draft.side === "sell"} onClick={() => setDraft(d => ({ ...d, buy: value }))}>{value}</button>)}</div>
        <dl className="facts trade-quote"><Fact label={t("预计收到", "Est. receive")}>—</Fact><Fact label={t("交易费 · 0%", "Trading fee · 0%")}>0 HYPE</Fact><Fact label={t("最低收到", "Minimum received")}>—</Fact><Fact label={t("价格影响", "Price impact")}>—</Fact><Fact label={t("预计 Gas", "Est. gas")}>—</Fact></dl>
        <label className="slippage"><span>{t("滑点容忍度", "Slippage tolerance")}</span><span><input aria-label={t("平台币滑点百分比", "Platform slippage percent")} inputMode="decimal" type="number" min="0.1" max="50" step="0.1" value={draft.slippage} onChange={e => setDraft(d => ({ ...d, slippage: e.target.value }))}/> %</span></label>
        <p className="platform-zero-fee">{t("买入费 0% · 卖出费 0% · Gas 另计", "0% buy · 0% sell · Gas separate")}</p>
        <button className="primary wide" disabled>{t("交易待开放", "Trading not open")}</button><div className="platform-wallet-actions">{!wallet && <button className="text-button" onClick={() => open({ type: "wallet" })}>{t("连接钱包", "Connect wallet")}</button>}<button className="bridge-entry" onClick={onBridge}>{t("充值 HYPE", "Deposit HYPE")}<ArrowRight size={14}/></button></div>
      </section></aside>
    </div>
    <section className="panel platform-summary" aria-label={t("回购与销毁摘要", "Buyback and burn summary")}>{[
      [t("当前待回购", "Pending buyback"), amount(funding.pending), "HYPE"],
      [t("累计实际回购", "HYPE spent on buybacks"), amount(data.spent), "HYPE"],
      [t("累计实际销毁", "Tokens burned"), amount(data.burned, 0), known && data.burned !== null ? n(bn(data.burned).div(SUPPLY).times(100).toNumber(), 2) + "%" : "—"],
      [t("近 7 天新增资金", "New funds · 7d"), amount(funding.recent), "HYPE"],
    ].map(([label, value, unit]) => <button key={label} onClick={() => details("buybacks")}><span>{label}</span><strong>{value}<small>{unit}</small></strong></button>)}<div className="platform-summary-foot"><span>{t("更新时间", "Updated")} —</span><button className="text-button" onClick={() => details("buybacks")}>{t("查看明细", "View details")}<ArrowRight size={13}/></button></div></section>
    <PlatformFunding/>
    <section id="platform-records" className="panel platform-records"><div className="inline-tabs">{([["trades", t("成交", "Trades")], ["buybacks", t("回购与销毁", "Buybacks & burns")], ["holders", t("持仓", "Holders")], ["issuance", t("机制与发行资料", "Mechanism & issuance")]] as [Tab, string][]).map(([key, label]) => <button key={key} aria-pressed={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
      {tab === "trades" && <BrandState compact title={t("等待首笔成交", "Waiting for the first trade")} description={t("官方池开放后展示逐笔成交与回购买入。", "Official-pool trades and confirmed buyback purchases will appear here.")}/>}
      {tab === "buybacks" && <><div className="platform-record-filter">{[["buybacks", t("回购", "Buybacks")], ["burns", t("销毁", "Burns")], ["sources", t("归集来源", "Sources")]].map(([key, label]) => <button key={key} aria-pressed={recordKind === key} className={recordKind === key ? "active" : ""} onClick={() => setRecordKind(key)}>{label}</button>)}</div>{recordKind === "sources" ? <CollectionRecords/> : <BuybackRecords burns={recordKind === "burns"}/>}</>}
      {tab === "holders" && <><dl className="facts"><Fact label={t("普通钱包持仓", "Ordinary-wallet holdings")}>—</Fact><Fact label={t("官方池库存", "Official-pool inventory")}>—</Fact><Fact label={t("实际销毁", "Confirmed burned supply")}>{amount(data.burned, 0)}</Fact><Fact label={t("启动买入及相关持仓", "Opening buys and related holdings")}>—</Fact></dl><p className="section-note">{t("初始 100% 入池是供应分配，不代表公众持有比例。", "100% initial pool allocation describes supply allocation, not public ownership.")}</p></>}
      {tab === "issuance" && issuance}
    </section>
  </div>;
}
