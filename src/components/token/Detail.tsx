import {ChartSkeleton} from "../shared/MarketSkeleton";
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from '../../lib/api';
import {runtime} from '../../config/runtime';
import OnchainTrades from './OnchainTrades';
import {lockedPoolAmounts,poolChart,hypePerToken} from '../../lib/token-market';
import { useHypePrice } from "../../hooks/useHypePrice";
import { bn } from "../../lib/number";
import OnchainTradePanel from './OnchainTradePanel';
import { lazy, Suspense, useState, useEffect, useRef, useMemo } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, Share2, Copy, Check, LockKeyhole } from "lucide-react";
import { useProduct } from "../../hooks/useProduct";
import { useI18n } from "../../hooks/useI18n";
import { available, deadline, fdv, feesCollected, GAS, OPENING_CAP, OPENING_WINDOW, poolHype, price, quote, short, split, status, SUPPLY, WALLET, type Token, type Quote } from "../../lib/domain";
import { ordinaryHolders, tokenMarketStats, tokenChange, usdCompact, usdPrice } from "../../lib/market";
import { Artwork } from "../ui/icons";
import { DeadlineNote } from "../shared/DeadlineNote";
import { Distribution } from "../shared/Distribution";
import { Fact } from "../ui/Fact";
import { Status } from "../shared/Status";
import BrandState, { EmptyState } from "../ui/BrandState";
import FeatureBoundary from "../ui/FeatureBoundary";
import TokenLinks from "./TokenLinks";
import type { OpenSheet } from "../../types/actions";
const PriceChart = lazy(() => import("../shared/PriceChart"));
function tradeDraft(id: string): { side: "buy" | "sell"; amount: string; slippage: string } {
  try {
    const saved = JSON.parse(sessionStorage.getItem("stands-trade-draft:" + id) || "null");
    if (saved && ["buy", "sell"].includes(saved.side) && typeof saved.amount === "string" && typeof saved.slippage === "string") return saved;
  } catch {}
  return { side: "buy", amount: "", slippage: "1" };
}
function TradePanel({ token, open }: { token: Token; open: OpenSheet }) {
  const { store, wallet, now, online, storageError } = useProduct(), { t, n, compact, error, remaining } = useI18n();
  const [side, setSide] = useState<"buy" | "sell">(() => tradeDraft(token.id).side), [amount, setAmount] = useState(() => tradeDraft(token.id).amount), [slippage, setSlippage] = useState(() => tradeDraft(token.id).slippage);
  useEffect(() => { try { sessionStorage.setItem("stands-trade-draft:" + token.id, JSON.stringify({ side, amount, slippage })); } catch {} }, [token.id, side, amount, slippage]);
  const [touched, setTouched] = useState(false);
  const holding = store.holdings[token.id] || 0;
  let q: Quote | undefined, code = "";
  try { if (amount) q = quote(token, side, Number(amount), Number(slippage)); } catch (reason) { code = (reason as Error).message; }
  if (q && wallet) {
    if (side === "buy" && Number(amount) + GAS > store.balance) code = "balance";
    if (side === "sell" && Number(amount) > holding) code = "holding";
    if (side === "sell" && store.balance < GAS) code = "gas";
  }
  const opening = now < token.createdAt + OPENING_WINDOW;
  const used = token.openingBought[WALLET.toLowerCase()] || 0;
  if (q && side === "buy" && opening && used + q.quantity > OPENING_CAP + 1e-6) code = "openingCap";
  return <section className="panel trade-panel">
    <div className="segmented trade-switch">{(["buy", "sell"] as const).map(key => <button key={key} className={side === key ? "active" : ""} aria-pressed={side === key} onClick={() => { setSide(key); setAmount(""); setTouched(false); }}>{key === "buy" ? t("买入", "Buy") : t("卖出", "Sell")}</button>)}</div>
    <div className="amount-label"><span>{t("支付", "You pay")}</span><span>{t("余额", "Balance")} {wallet && !storageError ? side === "buy" ? n(store.balance, 4) : compact(holding) : "—"}</span></div>
    <label className="amount-input"><input aria-label={side === "buy" ? t("买入 HYPE 金额", "HYPE to spend") : t("卖出代币数量", "Tokens to sell")} inputMode="decimal" type="number" min="0" step="any" value={amount} placeholder="0.00" onChange={e => { setAmount(e.target.value); setTouched(true); }}/><b>{side === "buy" ? "HYPE" : token.symbol}</b></label>
    <div className="quick-amounts">{(side === "buy" ? [0.1, 0.5, 1] : [25, 50, 100]).map(v => <button key={v} onClick={() => { setAmount(String(side === "buy" ? v : bn(holding).times(v).div(100).toFixed())); setTouched(true); }}>{v}{side === "buy" ? "" : "%"}</button>)}{side === "buy" && wallet && <button onClick={() => { setAmount(String(Math.max(0, bn(store.balance).minus(GAS).decimalPlaces(6).toNumber()))); setTouched(true); }}>MAX</button>}</div>
    <div className="estimate"><span>{t("预计收到", "Est. receive")}</span><b>{q ? side === "buy" ? compact(q.received) : n(q.received, 6) : "—"} <small>{side === "buy" ? token.symbol : "HYPE"}</small></b></div>
    <dl className="facts quote-facts">
      <Fact label={t("交易费", "Trading fee") + " · " + (side === "buy" ? token.buyTax : token.sellTax) + "%"}>{q ? n(q.fee, 6) : "—"} HYPE</Fact>
      <Fact label={t("最低收到", "Minimum received")}>{q ? side === "buy" ? compact(q.minReceived) : n(q.minReceived, 6) : "—"} {side === "buy" ? token.symbol : "HYPE"}</Fact>
      <Fact label={t("价格影响", "Price impact")}><span className={q && q.impact > 5 ? "negative" : ""}>{q ? n(q.impact) + "%" : "—"}</span></Fact>
      <Fact label={t("预计 Gas", "Est. gas")}>{n(GAS, 5)} HYPE</Fact>
    </dl>
    <label className="slippage">{t("滑点容忍度", "Slippage tolerance")}<span><input aria-label={t("滑点百分比", "Slippage percentage")} value={slippage} type="number" min=".1" max="50" step=".1" onChange={e => setSlippage(e.target.value)}/>%</span></label>
    {touched && code && <p className="field-error" role="alert">{error(code)}</p>}
    <button className="primary wide" disabled={!online || storageError || (wallet && (!q || !!code))} onClick={() => {
      setTouched(true);
      if (!wallet) { open({ type: "wallet" }); return; }
      if (q && !code) open({ type: "trade", tokenId: token.id, quote: q, quotedAt: Date.now() });
    }}>{!wallet ? t("连接钱包", "Connect wallet") : side === "buy" ? t("预览买入", "Review buy") : t("预览卖出", "Review sell")}</button>
    {opening && <div className="opening-cap"><b>{t("开盘限制", "Opening limit")} · {remaining(token.createdAt + OPENING_WINDOW, now)}</b><span>{t("剩余额度 ", "Remaining allowance ")}{compact(Math.max(0, OPENING_CAP - used))} {token.symbol}</span></div>}
  </section>;
}
function Holders({ token }: { token: Token }) {
  const { t, n } = useI18n(), { store, wallet, address } = useProduct();
  const list = ordinaryHolders(token, store.holdings[token.id] || 0).slice(0, 10);
  const supply = token.hookLaunch?.supply ?? SUPPLY;
  return <><p className="section-note">{t("前十大普通地址，不含官方池和销毁地址。", "Top 10 ordinary wallets. Pool and burn addresses are excluded.")}</p>
    {list.length ? <div className="holders-table">{list.map(h => <div className="holder-line" key={h.address}><span>{short(h.address)} {(h.creator || wallet && h.address.toLowerCase() === address.toLowerCase()) && <small>{h.creator ? t("创建者", "Creator") : t("你", "You")}</small>}</span><b>{n(bn(h.amount).div(supply).times(100).toNumber())}%</b><span className="holder-bar" style={{ width: Math.min(100, bn(h.amount).div(supply).times(100).toNumber()) + "%" }}/></div>)}</div> : <EmptyState compact/>}
    <dl className="facts pool-facts"><Fact label={t("锁定 LP 中的代币", "Tokens in locked LP")}>{n(token.onchain?lockedPoolAmounts(token.onchain.market).tokens:SUPPLY-token.sold,0)} {token.symbol}</Fact><Fact label={t("锁定 LP 中的 HYPE", "HYPE in locked LP")}>{n(poolHype(token), 4)} HYPE</Fact><Fact label={t("销毁地址", "Burn address")}>{token.onchain?n(token.onchain.burned??Number.NaN,0):0} {token.symbol}</Fact><Fact label="LP"><span className="with-icon"><LockKeyhole size={13}/>{t("已锁定", "Locked")}</span></Fact></dl>
  </>;
}
function FeeLedger({ token }: { token: Token }) {
  const { t, n } = useI18n(), { now } = useProduct(), l = token.ledger;
  if (token.hookLaunch) return <><Distribution token={token}/><dl className="facts ledger-facts">
    <Fact label={t("累计交易费", "Total trading fees")}>{n(feesCollected(token), 4)} HYPE</Fact>
    <Fact label={t("累计金库收入", "Treasury fees")}>{n(token.hookLaunch.projectFees, 4)} HYPE</Fact>
    <Fact label={t("已划入金库", "Paid to treasury")}>{n(token.hookLaunch.projectPaid, 4)} HYPE</Fact>
    <Fact label={t("回购资金", "Buyback allocation")}>{n(l.buyback, 4)} HYPE</Fact>
  </dl></>;
  return <><Distribution token={token} now={now}/><dl className="facts ledger-facts">
    <Fact label={t("累计交易费", "Total fees collected")}>{n(feesCollected(token), 4)} HYPE</Fact>
    <Fact label={t("累计创建者收入", "Creator income earned")}>{n(l.creator, 4)} HYPE</Fact>
    <Fact label={t("创建者已领取", "Creator withdrawn")}>{n(l.creatorWithdrawn,4)} HYPE</Fact>
    <Fact label={t("创建者可领取", "Creator available")}>{n(available(token,"creator"),4)} HYPE</Fact>
    {token.mode === "invite" && <><Fact label={t("待认领站台奖励", "Unclaimed endorser reward")}>{n(l.pending, 4)} HYPE</Fact>
      <Fact label={t("累计本人收入", "Endorser income earned")}>{n(l.recipient, 4)} HYPE</Fact><Fact label={t("本人已领取", "Endorser withdrawn")}>{n(l.recipientWithdrawn, 4)} HYPE</Fact><Fact label={t("本人可领取", "Endorser available")}>{n(available(token, "recipient"), 4)} HYPE</Fact></>}
    <Fact label={t("平台运营", "Platform operations")}>{token.onchain&&!token.onchain.historyReady?"—":n(l.platform,4)} HYPE</Fact><Fact label={t("回购资金", "Buyback allocation")}>{token.onchain&&!token.onchain.historyReady?"—":n(l.buyback,4)} HYPE</Fact>
    {l.expired > 0 && <Fact label={t("其中：超时转入", "Of which: expired rewards")}>{n(l.expired, 4)} HYPE</Fact>}
  </dl><p className="section-note">{t("按每笔实际手续费分账。已归属收入不因未领取而过期。", "Each fee is allocated when collected. Earned income does not expire.")}</p></>;
}
export default function Detail({ token, open, onBack, theme, notify, backLabel }: { token: Token; open: OpenSheet; onBack: () => void; theme: "light" | "dark"; notify: (s: string) => void; backLabel?: string }) {
  const { hypeUsd, stale:priceError } = useHypePrice();
  const queryClient=useQueryClient();
  const { t, n, date, relative, remaining, language } = useI18n(), { now, store, address } = useProduct();
  const openedAt = token.hookLaunch?.tradingOpenedAt ?? token.createdAt;
  const openingEnds = openedAt + OPENING_WINDOW;
  const [tab, setTab] = useState("trades"), [copied, setCopied] = useState(false);
  const sidebar = useRef<HTMLElement>(null), [pinned, setPinned] = useState(false);
  useEffect(() => {
    const element = sidebar.current;
    if (!element) return;
    const check = () => {
      const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height")) || 91;
      setPinned(window.innerWidth > 760 && element.getBoundingClientRect().height <= window.innerHeight - header - 36);
    };
    const observer = new ResizeObserver(check);
    observer.observe(element); window.addEventListener("resize", check); check();
    return () => { observer.disconnect(); window.removeEventListener("resize", check); };
  }, []);

  const chartQuery=useQuery({queryKey:['chart',runtime.chainId,token.address.toLowerCase()],queryFn:({signal})=>api.chart(token.address,signal),enabled:!!token.onchain});
  const chartError=!!token.onchain&&((!chartQuery.data&&chartQuery.isError)||(!bn(hypeUsd).isFinite()&&priceError));
  const chartLoading=!!token.onchain&&!chartError&&(chartQuery.isPending||!bn(hypeUsd).isFinite());
  const chart=useMemo(()=>poolChart(chartQuery.data?.market,token.createdAt,hypeUsd),[chartQuery.data,token.createdAt,hypeUsd]);
  const change=tokenChange(token);
  const state = status(token, now), metrics = tokenMarketStats(token, store.holdings[token.id] || 0, hypeUsd);
  const supply = token.hookLaunch?.supply ?? SUPPLY;
  async function copy() { try { await navigator.clipboard.writeText(token.address); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { notify(t("复制失败，请长按地址复制。", "Copy failed. Select the address to copy it.")); } }
  return <div className="detail-page"><button className="back" onClick={onBack}><ArrowLeft size={16}/>{backLabel || t("发现", "Discover")}</button>
    <div className="detail-heading"><div className="token-identity"><Artwork kind={token.art} color={token.color} image={token.image}/><div><h1>{token.name}<span>{"$" + token.symbol}</span></h1>
      <div className="detail-person">{token.target ? <a href={"https://x.com/" + token.target.handle} target="_blank" rel="noopener noreferrer">@{token.target.handle}<ArrowUpRight size={12}/></a> : <span>{t("创建者", "By")} {token.creatorName}</span>}<Status token={token} now={now}/></div></div></div>
      <button className="secondary" onClick={() => open({ type: "share", tokenId: token.id })} aria-label={t("分享代币", "Share token")}><Share2 size={16}/>{t("分享", "Share")}</button></div>
    {token.description && <p className="detail-description">{language === "en" ? token.descriptionEn || token.description : token.description}</p>}
    <TokenLinks token={token}/>
    <div className="detail-grid"><div className="detail-main">
      <section className="panel price-panel"><div className="price-head"><div><span className="muted">{t("价格", "Price")} · USD</span><div className="price">{usdPrice(bn(price(token)).times(hypeUsd))}</div><span className={change > 0 ? "positive" : change < 0 ? "negative" : "muted"}>{!Number.isFinite(change)?"—":(change > 0 ? "+" : "")+n(change)+"%"} <span className="muted">24h</span></span></div></div>
        <dl className="detail-market-stats">
          <div><dt>{t("市值", "Market cap")}</dt><dd>{usdCompact(metrics.marketCap)}</dd></div>
          <div><dt>{t("24h 成交额", "24h volume")}</dt><dd>{usdCompact(metrics.volume)}</dd></div>
          <div title={t("普通持币地址数量，不等同独立人数。", "Ordinary holding addresses, not a count of unique people.")}><dt>{t("持币地址", "Holders")}</dt><dd>{token.onchain&&!token.onchain.historyReady?"—":n(metrics.holders, 0)}</dd></div>
          <div title={t("前十大普通地址占初始供应量比例，不含官方池与销毁地址。", "Top 10 ordinary addresses as a share of initial supply, excluding the official pool and burn addresses.")}><dt>{t("前 10 持仓", "Top 10 hold")}</dt><dd>{token.onchain&&!token.onchain.historyReady?"—":n(metrics.top10)+"%"}</dd></div>
          <div title={t("官方锁定 LP 仓位中的 HYPE 和代币按现价折算的本金估值。", "Locked official LP principal valued at the current price.")}><dt>{t("流动性", "Liquidity")}</dt><dd>{usdCompact(metrics.liquidity)}</dd></div>
        </dl>
        <FeatureBoundary title={t("图表暂不可用", "Chart unavailable")}><Suspense fallback={<div className="chart-canvas"><ChartSkeleton/></div>}><PriceChart loading={chartLoading} loadError={chartError} onRetry={()=>{void chartQuery.refetch();if(!bn(hypeUsd).isFinite())void queryClient.invalidateQueries({queryKey:["hype-usd"]});}} key={token.id} base={bn(price(token)).times(hypeUsd).toNumber()} symbol={token.symbol} buyTax={token.buyTax} sellTax={token.sellTax} createdAt={token.createdAt} theme={theme} history={token.onchain?chart.points:undefined} candleHistory={token.onchain?chart.candles:undefined} volumeHistory={token.onchain?chart.volumes:undefined} frozen={!!token.onchain} contextLabel={token.onchain?t("链上成交 · 按当前 HYPE/USD 汇率折算","On-chain trades · Converted at current HYPE/USD"):undefined} empty={token.onchain?!chart.points.length:token.totalVolume===0}/></Suspense></FeatureBoundary>
      </section>
      <section className="panel activity-panel"><div className="inline-tabs" aria-label={t("代币资料", "Token information")}>{[["trades", t("成交", "Trades")], ["holders", t("持仓", "Holders")], ["fees", t("分账", "Fees")]].map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
        {tab === "trades" && (token.onchain?<OnchainTrades token={token}/>:token.trades.length ? <div className="trade-records"><div className="trade-record header"><span>{t("钱包", "Wallet")}</span><span>{t("方向", "Side")}</span><span>{t("金额 / 数量", "HYPE / tokens")}</span><span>{t("时间", "Time")}</span></div>{token.trades.map(row => <div className="trade-record" key={row.id}><span>{short(row.wallet)}</span><span className={row.side === "buy" ? "positive" : "negative"}>{row.side === "buy" ? t("买入", "Buy") : t("卖出", "Sell")}</span><span><b>{n(row.hype, 4)}</b><small>{n(row.quantity, 0)} {token.symbol}</small></span><span title={date(row.at)}>{relative(row.at, now)}</span></div>)}</div> : <EmptyState compact/>)}
        {tab === "holders" && <Holders token={token}/>}
        {tab === "fees" && <FeeLedger token={token}/>}

      </section>
      <details className="panel launch-info-panel"><summary><h2><span>{t("发行资料", "Launch details")}</span><ChevronDown size={16} aria-hidden="true"/></h2></summary><div className="launch-info-content"><dl className="facts"><Fact label={t("网络 / 交易池", "Network / pool")}>Elysium · V4</Fact><Fact label={t("合约地址", "Contract address")}><button className="copy-inline" onClick={copy} title={token.address}>{short(token.address)}{copied ? <Check size={13}/> : <Copy size={13}/>}</button></Fact><Fact label={t("创建者", "Creator")}><span title={token.creator}>{token.creatorName} · {short(token.creator)}</span></Fact><Fact label={t("发行模式", "Launch mode")}>{token.hookLaunch ? t("V4 Hook 发行 · 白名单", "V4 Hook launch · Allowlist") : token.mode === "self" ? t("自主发行", "Self-launch") : t("邀请本人站台", "Invite an endorser")}</Fact>{token.target && <Fact label={t("站台对象", "Endorser")}>@{token.target.handle}</Fact>}<Fact label={t("买入 / 卖出费率", "Buy / sell fee")}>{token.buyTax}% / {token.sellTax}%</Fact><Fact label={t("创建时间", "Created")}>{date(token.createdAt)}</Fact><Fact label={t("总供应量", "Total supply")}>{bn(supply).toFormat(0)}</Fact><Fact label={t("首买前初始 FDV", "Initial pre-buy FDV")}>{token.onchain?.market?n(hypePerToken(token.onchain.market.initialSqrtPriceX96).times(supply),6):60} HYPE</Fact><Fact label={t("开盘价", "Opening price")}>{token.onchain?.market?n(hypePerToken(token.onchain.market.initialSqrtPriceX96),12):"0.00000006"} HYPE</Fact><Fact label={t("初始 HYPE 储备", "Initial HYPE reserve")}>0 HYPE</Fact><Fact label={t("增发 / 团队预留", "Minting / team reserve")}>{t("无", "None")}</Fact><Fact label={t("官方 LP 本金", "Official LP principal")}>{t("锁定", "Locked")}</Fact>{token.endorsedAt !== undefined && <Fact label={t("本人确认时间", "Endorsed")}>{date(token.endorsedAt)}</Fact>}</dl><p className="section-note">{t("初始估值按池初始化价格计算，首买前 HYPE 储备为 0。LP 本金锁定，池内资产随正常买卖变化。", "Initial valuation uses the pool initialization price; the pre-buy HYPE reserve is 0. LP principal is locked while pool assets change through normal trading.")}</p><details className="launch-initial-buy"><summary><span>{t("首买与持仓", "Initial buy & holdings")}</span><ChevronDown size={16} aria-hidden="true"/></summary><dl className="facts"><Fact label={t("首买金额", "HYPE spent")}>{token.onchain&&!token.onchain.historyReady?"—":n(token.firstBuy.hype,4)} HYPE</Fact><Fact label={t("获得数量", "Tokens received")}>{token.onchain&&!token.onchain.historyReady?"—":n(token.firstBuy.quantity,0)} {token.symbol}</Fact><Fact label={t("收币地址", "Receiving address")}><span title={token.creator}>{short(token.creator)}</span></Fact><Fact label={t("占总供应量", "Share of total supply")}>{token.onchain&&!token.onchain.historyReady?"—":n(bn(token.firstBuy.quantity).div(supply).times(100).toNumber())+"%"}</Fact><Fact label={t("创建者当前持仓", "Creator’s current holdings")}>{n(token.creatorHolding, 0)} · {n(bn(token.creatorHolding).div(supply).times(100).toNumber())}%</Fact><Fact label={t("开盘买入限制", "Opening buy limit")}>{openedAt === 0 ? t("待开盘", "Awaiting opening") : now < openingEnds ? remaining(openingEnds, now) : t("已结束", "Ended")}</Fact></dl></details></div></details>
    </div><aside className="detail-side" ref={sidebar} data-sticky={pinned || undefined}>
      <>{token.onchain?<OnchainTradePanel key={token.id} token={token} open={open}/>:<TradePanel key={token.id} token={token} open={open}/>}</>
      <section className={`panel endorsement${token.hookLaunch ? " hook-distribution-panel" : ""}`}><h2>{token.hookLaunch ? "V4 Hook" : state === "self" ? t("自主发行", "Self-launch") : state === "endorsed" ? t("本人已站台", "Endorsed") : t("社区邀请", "Community invitation")}</h2>
        {token.hookLaunch ? <>
          <dl className="hook-treasury"><Fact label={t("金库地址", "Treasury address")}><span title={token.hookLaunch.treasury}>{short(token.hookLaunch.treasury)}</span></Fact></dl>
          <Distribution token={token}/>
        </> : state === "self" ? <><p className="section-note">{t("无指定站台对象，创建者获得手续费的 ", "No designated endorser. The creator earns ") + split(token, now)[0] + t("%。", "% of trading fees.")}</p><Distribution token={token}/><button className="secondary wide" onClick={() => open({ type: "share", tokenId: token.id })}>{t("分享项目", "Share project")}<ArrowUpRight size={15}/></button></> : <>
          <div className="endorser-person"><Artwork kind={token.target!.art} color={token.target!.color} image={token.target!.avatarUrl}/><span><b>{token.target!.name}</b><small>@{token.target!.handle}</small></span></div>
          {state !== "endorsed" && <p className="section-note">{t("社区发起，尚未获得本人认可。", "Community-created. Not yet endorsed by the invitee.")}</p>}
          <div className="endorsement-value">
            <span>{state === "pending" ? t("待认领奖励", "Unclaimed reward") : state === "expired" ? t("超时转入回购", "Routed to buyback") : t("累计本人收入", "Endorser income")}</span>
            <strong>{n(state === "pending" ? token.ledger.pending : state === "expired" ? token.ledger.expired : token.ledger.recipient, 4)} <small>HYPE</small></strong>
          </div>
          <DeadlineNote token={token} now={now}/>
          {state !== "endorsed" ? <><button className="primary wide" onClick={() => open({ type: "claim", tokenId: token.id })}>{t("我是本人，确认站台", "I’m the invitee · Endorse")}</button><button className="text-button wide" onClick={() => open({ type: "share", tokenId: token.id, intent: "endorsement" })}>{t("邀请本人站台", "Invite the endorser")}<ArrowUpRight size={14}/></button></> :
            <><p className="section-note">{date(token.endorsedAt!)}</p>{(token.onchain ? token.recipientWallet?.toLowerCase() === address.toLowerCase() : store.identity?.id === token.target?.id) && <button className="primary wide" disabled={available(token, "recipient") <= 0} onClick={() => open({ type: "withdraw", tokenId: token.id, role: "recipient" })}>{t("领取收入", "Withdraw income")} · {n(available(token, "recipient"), 4)} HYPE</button>}<button className="secondary wide" onClick={() => open({ type: "share", tokenId: token.id, sourceRole: "endorser", intent: "endorsement" })}>{t("分享站台", "Share endorsement")}<ArrowUpRight size={14}/></button></>}
        </>}
      </section>
    </aside></div>
  </div>;
}
