import type {FundingSource} from '../../lib/platform-funding';
import {useQuery} from '@tanstack/react-query';
import {api} from '../../lib/api';
import {runtime} from '../../config/runtime';
import { bn, sum } from "../../lib/number";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { platformTotals, RULES_VERSION, short } from "../../lib/domain";
import { useExternalTrading } from "../../providers/ExternalTradingProvider";
import { addKnown, externalFeeTotals } from "../../lib/external-fees";
import FeeAllocation from "./FeeAllocation";
import { useFeeAmount } from "../markets/ExternalExecution";
import { Fact } from "../ui/Fact";
import BrandState from "../ui/BrandState";
export function useFunding(period = "all") {
  const { t } = useI18n(), { store, now, online, storageError, live } = useProduct(), { fees } = useExternalTrading();
  const stats=useQuery({queryKey:['platform',runtime.chainId],queryFn:({signal})=>api.platform(signal),enabled:live&&online});
  const native = live?(stats.data?.native??platformTotals([])):platformTotals(store.tokens, now), from = period === "24h" ? now - 86400000 : period === "7d" ? now - 7 * 86400000 : 0;
  const external = externalFeeTotals(fees, from), allExternal = externalFeeTotals(fees), nativeRows = fees?.nativeFunding?.collections;
  const nativeValue = (source: "self" | "invite" | "expired") => nativeRows ? sum(nativeRows.filter(row => row.source === source && row.at >= from).map(row => row.hype)).toNumber() : period === "all" ? native[source] : null;
  const legacy = store.tokens.some(row => row.mode === "self" && !row.onchain?.platformToken && row.rulesVersion !== RULES_VERSION);
  const sources = [
    { key: "self", label: legacy ? t("自主发行 · 按发行规则", "Self-launch · Rules at launch") : t("自主发行 · 60%", "Self-launch · 60%"), value: nativeValue("self") },
    { key: "invite", label: t("邀请模式基础份额 · 20%", "Invite base share · 20%"), value: nativeValue("invite") },
    { key: "expired", label: t("超时站台份额 · 45%", "Expired endorser share · 45%"), value: nativeValue("expired") },
    { key: "external", label: t("外部交易服务费 · 回购份额 20%", "External service fees · 20% buyback share"), value: external?.buybackHype ?? null },
    ...(live?[{key:'platform',label:t('平台币交易费 · 回购份额 20%','Platform-token fees · 20% buyback share'),value:null as number|null}]:[]),
  ];
  const allNativeCollected = nativeRows ? sum(nativeRows.map(row => row.hype)).toNumber() : native.collected;
  const collected = addKnown(allNativeCollected, allExternal?.buybackHype), spent = allExternal?.spentHype ?? null;
  const recentNative = nativeRows ? sum(nativeRows.filter(row => row.at >= now - 7 * 86400000).map(row => row.hype)).toNumber() : null;
  const recent = addKnown(recentNative, externalFeeTotals(fees, now - 7 * 86400000)?.buybackHype);
  const nativeRevenue = fees?.nativeFunding?.platformIncomeHype ?? native.platform;
  const legacyResult={ known: online && !storageError && (!live || (!stats.isError && !!stats.data?.ready)), sources, external, allExternal, native, fees, collected, spent, recent,
    pending: collected !== null && spent !== null ? Math.max(0, bn(collected).minus(spent).toNumber()) : null,
    burned: allExternal?.burned ?? null, nativeRevenue, platformRevenue: addKnown(nativeRevenue, allExternal?.platformIncomeHype),
    protocolFees: fees?.nativeFunding?.protocolFeesHype ?? (live?stats.data?.protocolFees??NaN:store.tokens.reduce((sum, row) => sum + row.ledger.creator + row.ledger.recipient + row.ledger.pending + row.ledger.platform + row.ledger.buyback, 0)) };
  const funding=live?stats.data?.funding:undefined;
  const collectionRows=funding?.collections.map(row=>({...row,explorerUrl:undefined as string|undefined,hype:bn(row.amountWei).shiftedBy(-18).toNumber()}));
  const buybackRows=funding?.buybacks.map(row=>({...row,hypeSpent:bn(row.spentWei).shiftedBy(-18).toNumber(),tokensBought:bn(row.burnedWei).shiftedBy(-18).toNumber(),tokensBurned:bn(row.burnedWei).shiftedBy(-18).toNumber()}));
  const platformTradeRevenue=live?stats.data?.platformTradeRevenue??null:0;
  const extra={platformRevenue:addKnown(nativeRevenue,allExternal?.platformIncomeHype,platformTradeRevenue),platformTradeRevenue,collectionRows,buybackRows,updatedAt:funding?.updatedAt??fees?.updatedAt,externalRevenue:allExternal?.platformIncomeHype??null,periodSpent:period==='all'?spent:external?.spentHype??null,periodProtocolFees:period==='all'?legacyResult.protocolFees:null};
  if(!live||!funding)return {...legacyResult,...extra};
  const bySource=(source:FundingSource,since=from)=>sum(funding.collections.filter(row=>row.source===source&&row.at>=since).map(row=>row.amountWei)).shiftedBy(-18).toNumber();
  const externalRevenue=bn(funding.externalPlatformWei).shiftedBy(-18).toNumber();
  const spentValue=bn(funding.spentWei).shiftedBy(-18).toNumber(),burnedValue=bn(funding.burnedWei).shiftedBy(-18).toNumber();
  return {...legacyResult,...extra,known:online&&!storageError&&!stats.isError&&!!stats.data?.ready,
    sources:[...legacyResult.sources.map(row=>({...row,value:bySource(row.key as FundingSource)})),
      {key:'hook',label:t('V4 Hook 发行 · 回购份额','V4 Hook launches · Buyback share'),value:bySource('hook')}],
    native:{...native,self:bySource('self',0),invite:bySource('invite',0),expired:bySource('expired',0),collected:sum(funding.collections.filter(row=>row.source!=='external').map(row=>row.amountWei)).shiftedBy(-18).toNumber(),spent:spentValue,burned:burnedValue,repurchased:burnedValue},
    collected:bn(funding.collectedWei).shiftedBy(-18).toNumber(),spent:spentValue,burned:burnedValue,pending:bn(funding.pendingWei).shiftedBy(-18).toNumber(),
    recent:sum(funding.collections.filter(row=>row.at>=now-7*86400000).map(row=>row.amountWei)).shiftedBy(-18).toNumber(),
    nativeRevenue,externalRevenue,platformRevenue:addKnown(addKnown(nativeRevenue,externalRevenue),platformTradeRevenue),
    periodSpent:sum(funding.buybacks.filter(row=>row.at>=from).map(row=>row.spentWei)).shiftedBy(-18).toNumber(),
    periodProtocolFees:sum(funding.protocolFees.filter(row=>row.at>=from).map(row=>row.amountWei)).shiftedBy(-18).toNumber(),
    protocolFees:sum(funding.protocolFees.map(row=>row.amountWei)).shiftedBy(-18).toNumber(),
  };

}
export default function PlatformFunding() {
  const { t } = useI18n(), [period, setPeriod] = useState("all"), data = useFunding(period), amount = useFeeAmount();
  const show = (value: number | null | undefined) => data.known ? amount(value) : "—";
  const periodCollected = addKnown(...data.sources.map(source => source.value));
  return <section className="panel platform-funding"><div className="platform-section-top"><h2>{t("手续费分给谁", "How fees are shared")}</h2></div>
    <FeeAllocation/>
    <div className="allocation-flow"><span>{t("回购份额", "Buyback share")}</span><ArrowRight size={13}/><span>{t("HYPE 资金池", "HYPE fund")}</span><ArrowRight size={13}/><span>{t("买入平台币", "Buy platform tokens")}</span><ArrowRight size={13}/><span>{t("销毁", "Burn")}</span></div>
    <details className="allocation-ledger"><summary>{t("实际资金明细", "Actual funding details")}<ChevronDown size={15}/></summary>
      <div className="platform-section-top"><h3>{t("回购资金来源", "Buyback funding sources")}</h3><div className="range" aria-label={t("资金统计周期", "Funding period")}>{[["24h", "24h"], ["7d", t("7天", "7d")], ["all", t("累计", "All")]].map(([key, label]) => <button key={key} className={period === key ? "active" : ""} aria-pressed={period === key} onClick={() => setPeriod(key)}>{label}</button>)}</div></div>
      <dl className="platform-funding-totals"><div><dt>{t("本站发行实际手续费", "Stands issuance fees collected")}</dt><dd>{show(data.periodProtocolFees)} HYPE</dd></div><div><dt>{period === "all" ? t("累计归集", "Total funds collected") : t("区间归集", "Period funds collected")}</dt><dd>{show(periodCollected)} HYPE</dd></div><div><dt>{t("实际回购花费", "Executed buyback spend")}</dt><dd>{show(data.periodSpent)} HYPE</dd></div></dl>
      <dl className="facts platform-source-facts">{data.sources.map(source => <Fact key={source.key} label={source.label}>{show(source.value)} HYPE</Fact>)}</dl>
      <p className="allocation-ledger-note">{t("按实际 HYPE 金额统计。归集、买入和销毁分别记录；未知金额显示 —。", "Based on actual HYPE amounts. Collection, purchases and burns are recorded separately; unknown amounts show —.")}</p>
      <section className="platform-revenue"><h3>{t("平台收入", "Platform revenue")}</h3><dl className="facts"><Fact label={t("本站发行费收入 · 30%", "Stands issuance-fee revenue · 30%")}>{show(data.nativeRevenue)} HYPE</Fact><Fact label={t("外部服务费收入 · 80%", "External-service-fee revenue · 80%")}>{show(data.externalRevenue)} HYPE</Fact><Fact label={t("平台币交易费收入 · 配置回购后 80%", "Platform-token fee revenue · 80% after configuration")}>{show(data.platformTradeRevenue)} HYPE</Fact><Fact label={t("累计平台收入", "Total platform revenue")}>{show(data.platformRevenue)} HYPE</Fact></dl></section>
    </details>
  </section>;
}

export function CollectionRecords() {
  const { t, date } = useI18n(), amount = useFeeAmount(), data = useFunding(), [source, setSource] = useState("all");
  const nativeRows = data.collectionRows?.filter(row=>row.source!=="external")??data.fees?.nativeFunding?.collections;
  const externalRows = data.collectionRows?.filter(row=>row.source==="external")??data.allExternal?.records.map(record => ({ id: record.id, source: "external", at: record.actual!.collectedAt!, hype: record.actual!.buybackHype, txHash: record.txHash, explorerUrl: record.explorerUrl }));
  const rows = [...(nativeRows || []), ...(externalRows || [])].filter(row => source === "all" || row.source === source).sort((a,b) => b.at - a.at);
  const queried = source === "external" ? externalRows != null : source === "all" ? nativeRows != null && externalRows != null : nativeRows != null;
  return <div className="collection-records"><div className="platform-source-filter" aria-label={t("归集来源筛选", "Collection source filter")}>{[{key:"all",label:t("全部", "All")},...data.sources].map(option => <button key={option.key} aria-pressed={source === option.key} className={source === option.key ? "active" : ""} onClick={() => setSource(option.key)}>{option.label}</button>)}</div><dl className="facts">{data.sources.filter(row => source === "all" || row.key === source).map(row => <Fact key={row.key} label={row.label}>{data.known ? amount(row.value) : "—"} HYPE</Fact>)}</dl>
    {rows.map(row => <div className="collection-record" key={row.source + row.id}><span>{data.sources.find(source => source.key === row.source)?.label}<small>{date(row.at)} · {t("已归集", "Collected")}</small></span><b>{amount(row.hype)} HYPE</b>{row.explorerUrl ? <a href={row.explorerUrl} target="_blank" rel="noopener noreferrer" title={row.txHash}>{short(row.txHash)}<ArrowUpRight size={12}/></a> : <span title={row.txHash}>{short(row.txHash)}</span>}</div>)}
    {!rows.length && <BrandState compact title={queried ? t("暂无已归集记录", "No collected funds yet") : t("归集记录待同步", "Collection records awaiting sync")}/>}
    {!queried && !!rows.length && <p className="section-note">{t("部分来源明细待同步，保留已有归集凭证。", "Some source details await sync. Existing collection receipts are retained.")}</p>}
  </div>;
}
export function BuybackRecords({ burns = false }: { burns?: boolean }) {
  const { t, date } = useI18n(), amount = useFeeAmount(), data=useFunding();
  const rows = (data.buybackRows??data.fees?.buybacks)?.filter(record => !burns || record.tokensBurned > 0).sort((a,b) => b.at - a.at);
  return rows?.length ? <div className="collection-records">{rows.map(row => <div className="collection-record" key={row.id}><span>{burns ? t("实际销毁", "Actual burn") : t("实际回购", "Executed buyback")}<small>{date(row.at)}</small></span><b>{amount(burns ? row.tokensBurned : row.hypeSpent)} {burns ? t("枚", "tokens") : "HYPE"}</b><span title={row.txHash}>{short(row.txHash)}</span></div>)}</div> : <BrandState compact title={rows == null ? t("执行记录待同步", "Execution records awaiting sync") : burns ? t("暂无销毁记录", "No burn records") : t("暂无已执行回购", "No executed buybacks")} description={t("归集不等于买入或销毁，实际执行后分别记录。", "Collection is separate from purchases and burns. Each is recorded after execution.")}/>;
}
