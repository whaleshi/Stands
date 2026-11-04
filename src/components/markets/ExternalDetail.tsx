import { bn } from "../../lib/number";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Copy, ChevronDown, Share2 } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { Artwork } from "../ui/icons";
import { Fact } from "../ui/Fact";
import TokenLinks from "../token/TokenLinks";
import BrandState from "../ui/BrandState";
import FeatureBoundary from "../ui/FeatureBoundary";
import { short } from "../../lib/domain";
import { externalFeeCopy } from "../../lib/external-fee-copy";
import { useExternalBalances, useExternalQuote, useExternalTrading } from "../../providers/ExternalTradingProvider";
import { ExternalHistory, useFeeAmount } from "./ExternalExecution";
import { usdCompact, usdPrice } from "../../lib/market";
import { assetValuation, externalHolders, externalWalletPositions, referenceHistory, referenceVolumes, type MarketAsset } from "../../lib/market-catalog";
import type { OpenSheet } from "../../types/actions";
import "../../styles/markets.css";
const PriceChart = lazy(() => import("../shared/PriceChart"));
type Draft = { side: "buy" | "sell"; amount: string; slippage: string; route: string };
function loadDraft(id: string): Draft {
  const blank: Draft = { side: new URLSearchParams(location.search).get("side") === "sell" ? "sell" : "buy", amount: "", slippage: "1", route: "auto" };
  try { const saved = JSON.parse(sessionStorage.getItem("stands-external-trade:" + id) || "null"); return saved && ["buy", "sell"].includes(saved.side) ? { ...blank, ...saved, ...(new URLSearchParams(location.search).get("side") === "sell" && saved.side !== "sell" ? { side: "sell", amount: "" } : {}) } : blank; } catch { return blank; }
}
function ExternalTrade({ asset, open, onHistory }: { asset: MarketAsset; open: OpenSheet; onHistory: () => void }) {
  const { t, n, compact } = useI18n(), { store, wallet, online, storageError, now, address: WALLET } = useProduct();
  const { adapter, records } = useExternalTrading(), money = useFeeAmount(), [refresh, setRefresh] = useState(0);
  const [draft, setDraft] = useState(() => loadDraft(asset.id));
  useEffect(() => { try { sessionStorage.setItem("stands-external-trade:" + asset.id, JSON.stringify(draft)); } catch {} }, [draft, asset.id]);
  const balance = useExternalBalances(asset.id), holding = adapter ? balance?.tokens ?? 0 : externalWalletPositions[asset.id] || 0;
  const supported = !!adapter?.supports(asset.id, draft.route) && !["paused", "restricted"].includes(asset.state);
  const input = Number(draft.amount), slippage = Number(draft.slippage);
  const request = input > 0 && Number.isFinite(input) && slippage >= .1 && slippage <= 50 ? { assetId: asset.id, wallet: WALLET, side: draft.side, input, slippage, venueId: draft.route } : null;
  const quoted = useExternalQuote(request, supported && wallet && online && !storageError, refresh);
  const q = quoted.quote && quoted.quote.expiresAt > now && !records?.some(row => row.quoteId === quoted.quote!.id) ? quoted.quote : null;
  const pending = records?.some(row => row.assetId === asset.id && ["submitted", "unknown"].includes(row.status));
  const reason = !online ? t("网络已断开", "You’re offline") : asset.state === "paused" ? t("交易路径已暂停", "Trading route is paused") : asset.state === "restricted" ? t("原协议限制待核验", "Protocol restrictions await verification") : !supported ? t("交易待接入", "Trading integration pending") : pending ? t("已有待确认交易，请查询原记录", "A trade is pending. Check the original record") : !wallet ? t("请先连接钱包", "Connect your wallet first") : !request ? t("请输入有效金额", "Enter a valid amount") : quoted.loading ? t("正在获取报价", "Getting quote") : quoted.error ? t("报价暂不可用", "Quote unavailable") : !q ? t("请刷新报价", "Refresh the quote") : !balance ? t("余额待同步", "Balance awaiting sync") : (draft.side === "buy" ? input + q.gasHype > balance.hype : input > balance.tokens || q.gasHype > balance.hype) ? t("余额不足，请预留 Gas", "Insufficient balance. Leave enough for gas") : "";
  const protocolFee = q ? q.protocolFees.length ? q.protocolFees.map(f => money(f.amount) + " " + f.symbol).join(" + ") : "0 HYPE" : "—";
  return <section className="panel trade-panel external-trade-panel">
    <div className="segmented trade-switch">{(["buy", "sell"] as const).map(side => <button type="button" key={side} className={draft.side === side ? "active" : ""} aria-pressed={draft.side === side} onClick={() => setDraft(d => ({ ...d, side, amount: "" }))}>{side === "buy" ? t("买入", "Buy") : t("卖出", "Sell")}</button>)}</div>
    <div className="amount-label"><span>{t("支付", "You pay")}</span><span>{t("余额", "Balance")} {wallet && !storageError ? draft.side === "buy" ? adapter ? money(balance?.hype) : n(store.balance, 4) : adapter && !balance ? "—" : compact(holding) : "—"}</span></div>
    <label className="amount-input"><input aria-label={t("外部币交易金额", "External token trade amount")} type="number" inputMode="decimal" min="0" step="any" placeholder="0.00" value={draft.amount} onChange={e => setDraft(d => ({ ...d, amount: e.target.value }))}/><b>{draft.side === "buy" ? "HYPE" : asset.symbol}</b></label>
    <div className="quick-amounts">{(draft.side === "buy" ? [0.1, 0.5, 1] : [25, 50, 100]).map(value => <button type="button" key={value} disabled={draft.side === "sell" && (!wallet || !!adapter && !balance)} onClick={() => setDraft(d => ({ ...d, amount: String(d.side === "buy" ? value : bn(holding).times(value).div(100).toFixed()) }))}>{value}{draft.side === "sell" ? "%" : ""}</button>)}</div>
    <label className="external-route-label">{t("交易路径", "Trading route")}</label><div className="external-route-options"><button type="button" aria-pressed={draft.route === "auto"} className={draft.route === "auto" ? "selected" : ""} onClick={() => setDraft(d => ({ ...d, route: "auto" }))}>{t("自动择优", "Best net return")}</button>{asset.venues.map(venue => <button type="button" key={venue.id} aria-pressed={draft.route === venue.id} className={draft.route === venue.id ? "selected" : ""} onClick={() => setDraft(d => ({ ...d, route: venue.id }))}>{venue.name}</button>)}</div>
    <div className="estimate"><span>{t("预计收到", "Est. receive")}</span><b>{money(q?.expectedReceived)} <small>{draft.side === "buy" ? asset.symbol : "HYPE"}</small></b></div>
    <dl className="facts quote-facts"><Fact label={t("原协议费用", "Protocol fee")}>{protocolFee}</Fact><Fact label={t("Stands 服务费 · 1%", "Stands service fee · 1%")}>{q ? money(q.serviceFeeHype) + " HYPE" : "—"}</Fact><Fact label={t("最低收到", "Minimum received")}>{q ? money(q.minReceived) + " " + (draft.side === "buy" ? asset.symbol : "HYPE") : "—"}</Fact><Fact label={t("价格影响", "Price impact")}>{q ? n(q.priceImpact) + "%" : "—"}</Fact><Fact label={t("预计 Gas", "Est. gas")}>{q ? money(q.gasHype) + " HYPE" : "—"}</Fact></dl>
    <label className="slippage">{t("滑点容忍度", "Slippage tolerance")}<span><input aria-label={t("外部币滑点百分比", "External token slippage percent")} type="number" min=".1" max="50" step=".1" value={draft.slippage} onChange={e => setDraft(d => ({ ...d, slippage: e.target.value }))}/>%</span></label>
    <p className="external-trade-note">{t(...externalFeeCopy.split)}</p>{reason && <p className="external-trade-note">{reason}</p>}<button className="primary wide" type="button" disabled={!q || !!reason} onClick={() => q && open({ type: "external-trade", assetId: asset.id, quote: q })}>{reason || (draft.side === "buy" ? t("预览买入", "Preview buy") : t("预览卖出", "Preview sell"))}</button>{supported && wallet && <button type="button" className="text-button wide" disabled={quoted.loading} onClick={() => setRefresh(value => value + 1)}>{t("刷新报价", "Refresh quote")}</button>}
    {pending && <button type="button" className="secondary wide" onClick={onHistory}>{t("查看交易进度", "View trade progress")}</button>}
    {!wallet && <button className="text-button wide" type="button" onClick={() => open({ type: "wallet" })}>{t("连接钱包查看余额", "Connect to view balances")}</button>}
    <details className="external-route-review"><summary>{t("比较交易场所", "Compare venues")}<ChevronDown size={15}/></summary>{asset.venues.map(venue => <div key={venue.id}><span>{venue.name}<small>{t("净到账待报价", "Net received awaits quote")}</small></span><b>{q?.venue === venue.name ? money(q.expectedReceived) + " " + (draft.side === "buy" ? asset.symbol : "HYPE") : "—"}</b></div>)}</details>
  </section>;
}
export default function ExternalDetail({ asset, theme, open, onBack, backLabel, notify }: { asset: MarketAsset; theme: "light" | "dark"; open: OpenSheet; onBack: () => void; backLabel: string; notify: (text: string) => void }) {
  const { t, n, date, language } = useI18n(), [tab, setTab] = useState("trades"), [scope, setScope] = useState("market"), [venueId, setVenue] = useState(asset.venues[0]?.id ?? ""), [copied, setCopied] = useState(false);
  const venue = asset.venues.find(venue => venue.id === venueId), history = useMemo(() => referenceHistory(asset), [asset.id]), volumes = useMemo(() => referenceVolumes(asset), [asset.id]);
  const holders = externalHolders(asset), change = asset.windows["24"].change;
  const valuation = assetValuation(asset);
  const volume = asset.windows["24"].volumeUsd;
  const description = asset.description[language === "zh" ? 0 : 1];
  async function copy() { try { await navigator.clipboard.writeText(asset.address); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { notify(t("请长按地址复制。", "Select the address to copy it.")); } }
  return <div className="detail-page external-detail-page"><button type="button" className="back" onClick={onBack}><ArrowLeft size={16}/>{backLabel}</button>
    <div className="detail-heading"><div className="token-identity"><Artwork kind={asset.art} color={asset.color} image={asset.image}/><div><h1>{asset.name}<span>${asset.symbol}</span></h1><div className="external-identity-meta"><span>Elysium</span><span className="external-source-badge">{asset.source}</span><button type="button" className="copy-inline" title={asset.address} onClick={copy}>{short(asset.address)}{copied ? <Check size={13}/> : <Copy size={13}/>}</button></div></div></div><button type="button" className="secondary" aria-label={t("分享代币", "Share token")} onClick={() => open({ type: "external-share", assetId: asset.id })}><Share2 size={16}/>{t("分享", "Share")}</button></div>
    {description && <p className="detail-description">{description}</p>}
    {(asset.xUrl || asset.telegramUrl || asset.websiteUrl) && <TokenLinks token={asset}/>}
    <div className="detail-grid"><div className="detail-main">
      <section className="panel price-panel"><div className="price-head"><div>{Number.isFinite(asset.priceUsd) && <><span className="muted">{t("价格", "Price")} · USD</span><div className="price">{usdPrice(asset.priceUsd)}</div></>}{Number.isFinite(change) && <span className={change >= 0 ? "positive" : "negative"}>{change > 0 ? "+" : ""}{n(change)}% <span className="muted">24h</span></span>}</div></div>
        <dl className="detail-market-stats">
          {Number.isFinite(valuation) && <div><dt>{asset.valuation === "MC" ? t("市值", "Market cap") : "FDV"}</dt><dd>{usdCompact(valuation)}</dd></div>}
          {Number.isFinite(volume) && <div><dt>{t("24h 成交额", "24h volume")}</dt><dd>{usdCompact(volume)}</dd></div>}
          {Number.isFinite(asset.holders) && <div><dt>{t("持币地址", "Holders")}</dt><dd>{n(asset.holders, 0)}</dd></div>}
          {Number.isFinite(asset.top10) && <div><dt>{t("前 10 持仓", "Top 10 hold")}</dt><dd>{n(asset.top10)}%</dd></div>}
          {Number.isFinite(asset.liquidityUsd) && <div><dt>{t("流动性", "Liquidity")}</dt><dd>{usdCompact(asset.liquidityUsd)}</dd></div>}
        </dl>
        {asset.venues.filter(option => option.hasSnapshot).length > 1 && <div className="external-venue-top">
          <span>{t("K 线来源", "Chart venue")}</span>
          <div>{asset.venues.filter(option => option.hasSnapshot).map(option => <button type="button" key={option.id} aria-pressed={option.id === venueId} className={option.id === venueId ? "selected" : ""} onClick={() => setVenue(option.id)}>{option.name}</button>)}</div>
        </div>}
        {venue?.hasSnapshot && <FeatureBoundary title={t("图表暂不可用", "Chart unavailable")}><Suspense fallback={<BrandState compact kind="loading" title={t("加载图表", "Loading chart")}/>}><PriceChart key={venue.id} base={asset.priceUsd} symbol={asset.symbol} buyTax={0} sellTax={0} theme={theme} createdAt={asset.createdAt} defaultLine={false} history={history} volumeHistory={volumes} frozen contextLabel={`${asset.symbol} / HYPE · ${venue.name} · ${t("参考快照", "Reference snapshot")}`}/></Suspense></FeatureBoundary>}
      </section>
      <section className="panel activity-panel"><div className="inline-tabs" aria-label={t("外部币资料", "External token information")}>{[["trades", t("成交", "Trades")], ["holders", t("持仓", "Holders")], ["project", t("项目资料", "Project info")]].map(([key, label]) => <button key={key} aria-pressed={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
        {tab === "trades" && <><div className="external-record-scope">{[["market", t("市场快照", "Market snapshot")], ["stands", t("Stands 入口", "Via Stands")]].map(([key, label]) => <button type="button" key={key} aria-pressed={scope === key} className={scope === key ? "active" : ""} onClick={() => setScope(key)}>{label}</button>)}</div>{scope === "stands" ? <ExternalHistory asset={asset}/> : <div className="trade-records"><div className="trade-record header"><span>{t("钱包", "Wallet")}</span><span>{t("方向", "Side")}</span><span>{t("金额 / 数量", "Value / tokens")}</span><span>{t("时间", "Time")}</span></div>{[.18, .09, .12, .06].map((share, i) => <div className="trade-record" key={i}><span>{short(holders[i].address)}</span><span className={i === 2 ? "negative" : "positive"}>{i === 2 ? t("卖出", "Sell") : t("买入", "Buy")}</span><span><b>{usdCompact(bn(asset.windows["1"].volumeUsd).times(share).toNumber())}</b><small>{n(bn(asset.windows["1"].volumeUsd).times(share).div(asset.priceUsd).toNumber(), 2)} {asset.symbol}</small></span><span>{date(asset.updatedAt - (i + 1) * 120000)}</span></div>)}</div>}</>}
        {tab === "holders" && <><p className="section-note">{t("前十大普通持币地址，不含交易池。", "Top 10 ordinary holding addresses, excluding pools.")}</p><div className="holders-table">{holders.map(holder => <div className="holder-line" key={holder.address}><span>{short(holder.address)}</span><b>{n(holder.percent)}%</b><span className="holder-bar" style={{ width: holder.percent + "%" }}/></div>)}</div><dl className="facts pool-facts"><Fact label={t("HYPE 单侧储备", "HYPE-side reserve")}>{n(asset.hypeReserve, 2)} HYPE</Fact><Fact label={t("双侧总流动性", "Total two-sided liquidity")}>{usdCompact(asset.liquidityUsd)}</Fact></dl></>}
        {tab === "project" && <><dl className="facts external-project-facts"><Fact label={t("发行来源", "Launch source")}>{asset.source}</Fact>{venue && <><Fact label={t("当前交易场所", "Trading venue")}>{venue.name}</Fact><Fact label={t("协议", "Protocol")}>{venue.protocol}</Fact></>}{Number.isFinite(asset.totalSupply) && <Fact label={t("总供应量", "Total supply")}>{n(asset.totalSupply, 0)}</Fact>}{asset.circulatingSupply != null && Number.isFinite(asset.circulatingSupply) && <Fact label={t("流通供应量", "Circulating supply")}>{n(asset.circulatingSupply, 0)}</Fact>}<Fact label={t("估值口径", "Valuation basis")}>{asset.valuation === "MC" ? t("现价 × 流通供应量", "Price × circulating supply") : t("现价 × 总供应量", "Price × total supply")}</Fact>{Number.isFinite(asset.createdAt) && <Fact label={t("上线时间", "Listed")}>{date(asset.createdAt)}</Fact>}</dl><p className="section-note">{t(...externalFeeCopy.protocol)}</p></>}
      </section>
      <details className="panel launch-info-panel external-pool-details"><summary><h2><span>{t("合约与交易场所", "Contract & venues")}</span><ChevronDown size={16}/></h2></summary><div className="launch-info-content"><dl className="facts"><Fact label={t("网络", "Network")}>Elysium</Fact><Fact label={t("代币合约", "Token contract")}><button className="copy-inline" onClick={copy} title={asset.address}>{short(asset.address)}<Copy size={13}/></button></Fact>{asset.venues.map(pool => <Fact key={pool.id} label={pool.name}><span title={pool.pool}>{short(pool.pool)}</span></Fact>)}</dl></div></details>
    </div><aside className="detail-side external-detail-side"><ExternalTrade key={asset.id} asset={asset} open={open} onHistory={() => { setTab("trades"); setScope("stands"); requestAnimationFrame(() => document.querySelector(".activity-panel")?.scrollIntoView({block:"start",behavior:"smooth"})); }}/><section className="panel external-protocol-panel"><h2>{t("原协议规则", "Original protocol")}</h2><dl className="facts"><Fact label={t("发行来源", "Launch source")}>{asset.source}</Fact><Fact label={t("协议费归属", "Protocol fees go to")}>{t("原协议规定的对象", "Original beneficiaries")}</Fact><Fact label={t("Stands 服务费 · 买入 / 卖出", "Stands service fee · Buy / sell")}>1% / 1%</Fact><Fact label={t("服务费回购份额", "Service fee buyback share")}>20%</Fact><Fact label={t("服务费平台收入", "Service fee platform revenue")}>80%</Fact></dl><p className="section-note">{t(...externalFeeCopy.protocol)}</p></section></aside></div>
  </div>;
}
