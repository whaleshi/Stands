import {useQuery} from '@tanstack/react-query';
import {api} from '../../lib/api';
import {runtime} from '../../config/runtime';
import {useHypePrice} from '../../hooks/useHypePrice';
import {hypePerToken,lockedPoolAmounts,poolChart,poolChange,poolVolumeHype} from '../../lib/token-market';
import {usdPrice,usdCompact} from '../../lib/market';
import {short} from '../../lib/domain';
import OnchainTradePanel from '../token/OnchainTradePanel';
import OnchainTrades from '../token/OnchainTrades';
import { bn } from "../../lib/number";
import { lazy, Suspense, useMemo, useState } from "react";
import { ArrowRight, Copy, Send, Share2 } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { SUPPLY } from "../../lib/domain";
import PlatformFunding, { BuybackRecords, CollectionRecords, useFunding } from "./PlatformFunding";
import { CopyButton } from "../ui/CopyButton";
import { XMark } from "../ui/XMark";
import { Fact } from "../ui/Fact";
import BrandState, { EmptyState } from "../ui/BrandState";
import type { OpenSheet } from "../../types/actions";
import "./platform.css";
const PriceChart = lazy(() => import("../shared/PriceChart"));
type Tab = "trades" | "buybacks" | "holders" | "issuance";
export default function Platform({ open, theme }: { open: OpenSheet; theme: "light" | "dark" }) {
  const { t, n, date } = useI18n(), { store, wallet, now, online, storageError, live, serviceError } = useProduct();
  const funding = useFunding(), data = { ...funding.native, collected: funding.collected, spent: funding.spent, burned: funding.burned }, known = online && !storageError && (!live || !serviceError);
  const [tab, setTab] = useState<Tab>("trades"), [markers, setMarkers] = useState(true), [recordKind, setRecordKind] = useState("buybacks");
  const token=store.tokens.find(row=>row.onchain?.platformToken);
  const {hypeUsd,stale:priceError}=useHypePrice();
  const chartQuery=useQuery({queryKey:['chart',runtime.chainId,token?.address.toLowerCase()],queryFn:({signal})=>api.chart(token!.address,signal),enabled:!!token});
  const chart=useMemo(()=>poolChart(chartQuery.data?.market,token?.createdAt??now,hypeUsd),[chartQuery.data,token?.createdAt,hypeUsd,now]);
  const market=token?.onchain?.market,unit=market?hypePerToken(market.sqrtPriceX96):bn(NaN),change=poolChange(market),pool=lockedPoolAmounts(market);
  const loading=serviceError==='loading';
  const amount = (value: number | null, digits = 4) => known && value !== null ? n(value, digits) : "—";
  function details(next: Tab) { setTab(next); requestAnimationFrame(() => document.getElementById("platform-records")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })); }
  const issuance = <>
    <dl className="facts">
      <Fact label={t("代币名称 / 简称", "Name / symbol")}>{token?`${token.name} / ${token.symbol}`:t("待公布", "To be announced")}</Fact>
      <Fact label={t("网络 / 官方池", "Network / official pool")}>Elysium / V4</Fact>
      <Fact label={t("合约地址", "Contract address")}>
        {token ? <span className="platform-copy-address">
          <span title={token.address}>{short(token.address)}</span>
          <CopyButton key={token.address} value={token.address} label={t("复制平台币合约地址", "Copy platform contract address")}/>
        </span> : "—"}
      </Fact>
      <Fact label={t("创建者", "Creator")}>
        {token?.creator ? <span className="platform-copy-address">
          <span title={token.creator}>{short(token.creator)}</span>
          <CopyButton key={token.creator} value={token.creator} label={t("复制创建者地址", "Copy creator address")}/>
        </span> : "—"}
      </Fact>
      <Fact label={t("初始总量", "Initial supply")}>1,000,000,000</Fact>
      <Fact label={t("初始分配", "Initial allocation")}>{t("100% 官方池单边代币流动性", "100% token-only official-pool liquidity")}</Fact>
      <Fact label={t("首买前 HYPE 储备", "Pre-buy HYPE reserve")}>0 HYPE</Fact>
      <Fact label={t("团队等预留", "Team and other reserves")}>0</Fact>
      <Fact label={t("增发 / 解锁", "Minting / vesting")}>{t("无", "None")}</Fact>
      <Fact label={t("首买前初始化 FDV", "Pre-buy initial FDV")}>{market?n(hypePerToken(market.initialSqrtPriceX96).times(SUPPLY),6):"—"} HYPE</Fact>
      <Fact label={t("初始化单价", "Initial unit price")}>{market?n(hypePerToken(market.initialSqrtPriceX96),12):"—"} HYPE</Fact>
      <Fact label={t("买入 / 卖出费率", "Buy / sell fee")}>0% / 0%</Fact>
      <Fact label={t("创建时间", "Created")}>{token?date(token.createdAt):"—"}</Fact>
      <Fact label={t("官方 LP 本金", "Official LP principal")}>{t("锁定", "Locked")}</Fact>
      <Fact label={t("创建者首买 / 当前持仓", "Creator initial buy / holdings")}>{token?`${n(token.firstBuy.quantity,0)} / ${n(token.creatorHolding,0)}`:"—"}</Fact>
      <Fact label={t("剩余供应", "Remaining supply")}>{amount(data.burned == null ? null : bn(SUPPLY).minus(data.burned).toNumber(), 0)}</Fact>
    </dl>
    <p className="section-note">{t("FDV = 官方池现价 × 初始 10 亿枚；销毁量与剩余供应单列。初始化估值不代表池内预存资金。", "FDV = official-pool price × the initial 1 billion tokens. Burned and remaining supply are reported separately. Initial valuation is not a pre-funded pool balance.")}</p>
    <p className="section-note">{t("团队、投资人、社区、生态及金库预留均为 0，无预留解锁。启动买入按最终公开安排披露。", "No team, investor, community, ecosystem or treasury reserves, and no reserve vesting. Opening purchases will be disclosed with the final launch information.")}</p>
    <button className="text-button" onClick={() => open({ type: "rules" })}>{t("完整玩法规则", "Read the full rules")}<ArrowRight size={15}/></button>
  </>;
  return <div className="platform-page platform-market-page">
    <header className="platform-token-header">
      <img src="/assets/logo.png" alt=""/>
      <div className="platform-token-identity">
        <div className="platform-token-title">
          <h1>{token ? `$${token.symbol.toUpperCase()}` : t("Stands 平台币", "Stands platform token")}</h1>
          <a href="https://x.com/standssocial" target="_blank" rel="noopener noreferrer" aria-label="X" title="X"><XMark size={15}/></a>
          <a href="https://t.me/standssocial" target="_blank" rel="noopener noreferrer" aria-label="Telegram" title="Telegram"><Send size={15} aria-hidden="true"/></a>
        </div>
        <div className="platform-token-meta">
          <span>{token?.name ?? (loading ? t("正在加载", "Loading") : t("尚未发行", "Not issued"))}</span>
          <button
            type="button"
            disabled={!token}
            title={token?.address}
            onClick={() => { if (token) void navigator.clipboard.writeText(token.address).catch(() => {}); }}
            aria-label={t("复制平台币合约", "Copy platform contract")}
          >
            <span>{token ? short(token.address) : t("合约待公布", "Contract pending")}</span>
            <Copy size={13} aria-hidden="true"/>
          </button>
        </div>
      </div>
      {token && <button type="button" className="icon-button platform-token-share" onClick={() => open({ type: "share", tokenId: token.id })} aria-label={t("分享代币", "Share token")} title={t("分享代币", "Share token")}><Share2 size={18} aria-hidden="true"/></button>}
    </header>
    <div className="platform-market-grid">
      <section className="panel platform-price-panel"><div className="platform-price-head"><span>{t("价格 · USD", "Price · USD")}</span><strong>{usdPrice(unit.times(hypeUsd))}</strong><small className={change>0?"positive":change<0?"negative":"muted"}>{Number.isFinite(change)?`${change>0?"+":""}${n(change,2)}%`:"—"} <span className="muted">24h</span></small></div>
        <dl className="platform-market-facts"><div><dt>FDV</dt><dd>{usdCompact(unit.times(SUPPLY).times(hypeUsd))}</dd></div><div><dt>{t("24h 成交额", "24h volume")}</dt><dd>{usdCompact(poolVolumeHype(market).times(hypeUsd))}</dd></div><div><dt>{t("实际 HYPE 储备", "Actual HYPE reserve")}</dt><dd>{market?n(pool.hype,2):"—"}</dd></div></dl>
        <Suspense fallback={<BrandState kind="loading" compact title={t("加载图表", "Loading chart")}/>}><PriceChart loading={loading||!!token&&(chartQuery.isPending||!bn(hypeUsd).isFinite()&&!priceError)} loadError={chartQuery.isError||!bn(hypeUsd).isFinite()&&priceError} onRetry={()=>{void chartQuery.refetch();}} base={unit.times(hypeUsd).toNumber()} symbol={token?.symbol??t("平台币", "Platform token")} buyTax={token?.buyTax??0} sellTax={token?.sellTax??0} theme={theme} createdAt={token?.createdAt??now} history={chart.points} candleHistory={chart.candles} volumeHistory={chart.volumes} buybacks={markers ? funding.buybackRows : undefined} frozen empty={!chart.points.length}/></Suspense>
        <div className="platform-chart-foot"><span>{t("成交量", "Volume")} <b>{usdCompact(poolVolumeHype(market).times(hypeUsd))}</b></span><label><input type="checkbox" checked={markers} onChange={e => setMarkers(e.target.checked)}/>{t("显示回购标记", "Show buyback markers")}</label></div>
      </section>
      <aside className="platform-trade-wrap">{token?<OnchainTradePanel key={token.id} token={token} open={open}/>:<section className="panel platform-trade-panel"><BrandState compact kind={loading?'loading':'empty'} title={loading?t('正在加载','Loading'):t('暂无数据','No data')}/></section>}</aside>
    </div>
    <section className="panel platform-summary" aria-label={t("回购与销毁摘要", "Buyback and burn summary")}>{[
      [t("当前待回购", "Pending buyback"), amount(funding.pending), "HYPE"],
      [t("累计实际回购", "HYPE spent on buybacks"), amount(data.spent), "HYPE"],
      [t("累计实际销毁", "Tokens burned"), amount(data.burned, 0), known && data.burned !== null ? n(bn(data.burned).div(SUPPLY).times(100).toNumber(), 2) + "%" : "—"],
      [t("近 7 天新增资金", "New funds · 7d"), amount(funding.recent), "HYPE"],
    ].map(([label, value, unit]) => <button key={label} onClick={() => details("buybacks")}><span>{label}</span><strong>{value}<small>{unit}</small></strong></button>)}<div className="platform-summary-foot"><span>{t("更新时间", "Updated")} {funding.updatedAt?date(funding.updatedAt):"—"}</span><button className="text-button" onClick={() => details("buybacks")}>{t("查看明细", "View details")}<ArrowRight size={13}/></button></div></section>
    <PlatformFunding/>
    <section id="platform-records" className="panel platform-records"><div className="inline-tabs">{([["trades", t("成交", "Trades")], ["buybacks", t("回购与销毁", "Buybacks & burns")], ["holders", t("持仓", "Holders")], ["issuance", t("机制与发行资料", "Mechanism & issuance")]] as [Tab, string][]).map(([key, label]) => <button key={key} aria-pressed={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
      {tab === "trades" && (token?<OnchainTrades key={token.id} token={token}/>:<EmptyState compact/>)}
      {tab === "buybacks" && <><div className="platform-record-filter">{[["buybacks", t("回购", "Buybacks")], ["burns", t("销毁", "Burns")], ["sources", t("归集来源", "Sources")]].map(([key, label]) => <button key={key} aria-pressed={recordKind === key} className={recordKind === key ? "active" : ""} onClick={() => setRecordKind(key)}>{label}</button>)}</div>{recordKind === "sources" ? <CollectionRecords/> : <BuybackRecords burns={recordKind === "burns"}/>}</>}
      {tab === "holders" && <><dl className="facts"><Fact label={t("普通持币地址", "Ordinary holders")}>{token?n(token.onchain?.holderCount??0,0):"—"}</Fact><Fact label={t("官方池库存", "Official-pool inventory")}>{market?n(pool.tokens,0):"—"}</Fact><Fact label={t("实际销毁", "Confirmed burned supply")}>{amount(data.burned, 0)}</Fact><Fact label={t("创建者当前持仓", "Creator holdings")}>{token?n(token.creatorHolding,0):"—"}</Fact></dl><p className="section-note">{t("初始 100% 入池是供应分配，不代表公众持有比例。", "100% initial pool allocation describes supply allocation, not public ownership.")}</p></>}
      {tab === "issuance" && issuance}
    </section>
  </div>;
}
