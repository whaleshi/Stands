import { useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { platformTotals, RULES_VERSION, short } from "../../lib/domain";
import { useExternalTrading } from "../../providers/ExternalTradingProvider";
import { addKnown, externalFeeTotals } from "../../lib/external-fees";
import { externalFeeCopy } from "../../lib/external-fee-copy";
import { useFeeAmount } from "../markets/ExternalExecution";
import { Fact } from "../ui/Fact";
import BrandState from "../ui/BrandState";
export function useFunding(period = "all") {
  const { t } = useI18n(), { store, now, online, storageError, live, serviceError } = useProduct(), { fees } = useExternalTrading();
  const native = platformTotals(store.tokens, now), from = period === "24h" ? now - 86400000 : period === "7d" ? now - 7 * 86400000 : 0;
  const external = externalFeeTotals(fees, from), allExternal = externalFeeTotals(fees), nativeRows = fees?.nativeFunding?.collections;
  const nativeValue = (source: "self" | "invite" | "expired") => nativeRows ? nativeRows.filter(row => row.source === source && row.at >= from).reduce((sum, row) => sum + row.hype, 0) : period === "all" ? native[source] : null;
  const legacy = store.tokens.some(row => row.mode === "self" && row.rulesVersion !== RULES_VERSION);
  const sources = [
    { key: "self", label: legacy ? t("自主发行 · 按发行规则", "Self-launch · Rules at launch") : t("自主发行 · 60%", "Self-launch · 60%"), value: nativeValue("self") },
    { key: "invite", label: t("邀请模式基础份额 · 20%", "Invite base share · 20%"), value: nativeValue("invite") },
    { key: "expired", label: t("超时站台份额 · 45%", "Expired endorser share · 45%"), value: nativeValue("expired") },
    { key: "external", label: t("外部交易服务费 · 回购份额 20%", "External service fees · 20% buyback share"), value: external?.buybackHype ?? null },
  ];
  const allNativeCollected = nativeRows ? nativeRows.reduce((sum, row) => sum + row.hype, 0) : native.collected;
  const collected = addKnown(allNativeCollected, allExternal?.buybackHype), spent = allExternal?.spentHype ?? null;
  const recentNative = nativeRows ? nativeRows.filter(row => row.at >= now - 7 * 86400000).reduce((sum, row) => sum + row.hype, 0) : null;
  const recent = addKnown(recentNative, externalFeeTotals(fees, now - 7 * 86400000)?.buybackHype);
  const nativeRevenue = fees?.nativeFunding?.platformIncomeHype ?? native.platform;
  return { known: online && !storageError && (!live || !serviceError), sources, external, allExternal, native, fees, collected, spent, recent,
    pending: collected !== null && spent !== null ? Math.max(0, collected - spent) : null,
    burned: allExternal?.burned ?? null, nativeRevenue, platformRevenue: addKnown(nativeRevenue, allExternal?.platformIncomeHype),
    protocolFees: fees?.nativeFunding?.protocolFeesHype ?? store.tokens.reduce((sum, row) => sum + row.ledger.creator + row.ledger.recipient + row.ledger.pending + row.ledger.platform + row.ledger.buyback, 0) };
}
export default function PlatformFunding() {
  const { t } = useI18n(), [period, setPeriod] = useState("all"), data = useFunding(period), amount = useFeeAmount();
  const show = (value: number | null | undefined) => data.known ? amount(value) : "—";
  const periodCollected = addKnown(...data.sources.map(source => source.value));
  return <section className="panel platform-funding"><div className="platform-section-top"><h2>{t("手续费如何形成回购", "From fees to buybacks")}</h2><div className="range" aria-label={t("资金统计周期", "Funding period")}>{[["24h", "24h"], ["7d", t("7天", "7d")], ["all", t("累计", "All")]].map(([key, label]) => <button key={key} className={period === key ? "active" : ""} aria-pressed={period === key} onClick={() => setPeriod(key)}>{label}</button>)}</div></div>
    <ol className="platform-funding-path"><li><div className="platform-funding-inputs"><span>{t("本站发行费 · 按发行规则", "Stands issuance fees · Launch rules")}</span><span>{t("外部交易服务费 · 20%", "External service fees · 20%")}</span></div><ArrowRight size={14}/></li>{[t("HYPE 回购池", "HYPE buyback fund"), t("买入平台币", "Market purchase"), t("销毁", "Burn")].map((label,i) => <li key={label}><span>{label}</span>{i < 2 && <ArrowRight size={14}/>}</li>)}</ol>
    <p className="platform-mechanism-copy">{t(...externalFeeCopy.funding)}</p>
    <dl className="platform-funding-totals"><div><dt>{t("本站发行实际手续费", "Stands issuance fees collected")}</dt><dd>{show(period === "all" ? data.protocolFees : null)} HYPE</dd></div><div><dt>{period === "all" ? t("累计归集", "Total funds collected") : t("区间归集", "Period funds collected")}</dt><dd>{show(periodCollected)} HYPE</dd></div><div><dt>{t("实际回购花费", "Executed buyback spend")}</dt><dd>{show(period === "all" ? data.spent : data.external?.spentHype)} HYPE</dd></div></dl>
    <div className="platform-source-bars" role="img" aria-label={t("按实际 HYPE 金额计算的来源占比", "Source shares based on actual HYPE amounts")}>{data.sources.map((source,index) => <span key={source.key} className={"source-" + index} style={{ width: (data.known && periodCollected && source.value != null ? source.value / periodCollected * 100 : 0) + "%" }}/>)}</div>
    <dl className="facts platform-source-facts">{data.sources.map(source => <Fact key={source.key} label={source.label}>{show(source.value)} HYPE</Fact>)}</dl>
    <div className="platform-external-source-note"><p>{t(...externalFeeCopy.source)}</p><p>{t(...externalFeeCopy.denominator)}</p></div>
    <details className="platform-source-note"><summary>{t("归集与执行的区别", "Collection and execution")}<ChevronDown size={15}/></summary><p>{t("来源占比按实际归集的 HYPE 金额计算。本站发行费的 60%／20%／45% 与外部服务费的 20% 分母不同，不直接相加。未知金额显示 —。", "Source shares use HYPE actually collected. The 60% / 20% / 45% issuance-fee rules and the 20% external-service-fee rule have different denominators. Unknown amounts show —.")}</p><p>{t("归集、已提交、已买入、已销毁分别核对。未执行资金保留为 HYPE；销毁本身不产生成交量。", "Collection, submission, purchases and burns are checked separately. Unspent funds stay in HYPE. Burning alone creates no trading volume.")}</p></details>
    <section className="platform-revenue"><h3>{t("平台收入 · 按来源核算", "Platform revenue · By source")}</h3><dl className="facts"><Fact label={t("本站发行费收入 · 30%", "Stands issuance-fee revenue · 30%")}>{show(data.nativeRevenue)} HYPE</Fact><Fact label={t("外部交易服务费收入 · 80%", "External-service-fee revenue · 80%")}>{show(data.allExternal?.platformIncomeHype)} HYPE</Fact><Fact label={t("累计平台收入", "Total platform revenue")}>{show(data.platformRevenue)} HYPE</Fact></dl><p>{t(...externalFeeCopy.revenue)}</p></section>
  </section>;
}
export function CollectionRecords() {
  const { t, date } = useI18n(), amount = useFeeAmount(), data = useFunding(), [source, setSource] = useState("all");
  const nativeRows = data.fees?.nativeFunding?.collections;
  const externalRows = data.allExternal?.records.map(record => ({ id: record.id, source: "external", at: record.actual!.collectedAt!, hype: record.actual!.buybackHype, txHash: record.txHash, explorerUrl: record.explorerUrl }));
  const rows = [...(nativeRows || []), ...(externalRows || [])].filter(row => source === "all" || row.source === source).sort((a,b) => b.at - a.at);
  const queried = source === "external" ? externalRows != null : source === "all" ? nativeRows != null && externalRows != null : nativeRows != null;
  return <div className="collection-records"><div className="platform-source-filter" aria-label={t("归集来源筛选", "Collection source filter")}>{[{key:"all",label:t("全部", "All")},...data.sources].map(option => <button key={option.key} aria-pressed={source === option.key} className={source === option.key ? "active" : ""} onClick={() => setSource(option.key)}>{option.label}</button>)}</div><dl className="facts">{data.sources.filter(row => source === "all" || row.key === source).map(row => <Fact key={row.key} label={row.label}>{data.known ? amount(row.value) : "—"} HYPE</Fact>)}</dl>
    {rows.map(row => <div className="collection-record" key={row.source + row.id}><span>{data.sources.find(source => source.key === row.source)?.label}<small>{date(row.at)} · {t("已归集", "Collected")}</small></span><b>{amount(row.hype)} HYPE</b>{row.explorerUrl ? <a href={row.explorerUrl} target="_blank" rel="noopener noreferrer" title={row.txHash}>{short(row.txHash)}<ArrowUpRight size={12}/></a> : <span title={row.txHash}>{short(row.txHash)}</span>}</div>)}
    {!rows.length && <BrandState compact title={queried ? t("暂无已归集记录", "No collected funds yet") : t("归集记录待同步", "Collection records awaiting sync")}/>}
    {!queried && !!rows.length && <p className="section-note">{t("部分来源明细待同步，保留已有归集凭证。", "Some source details await sync. Existing collection receipts are retained.")}</p>}
  </div>;
}
export function BuybackRecords({ burns = false }: { burns?: boolean }) {
  const { t, date } = useI18n(), amount = useFeeAmount(), { fees } = useExternalTrading();
  const rows = fees?.buybacks?.filter(record => !burns || record.tokensBurned > 0);
  return rows?.length ? <div className="collection-records">{rows.map(row => <div className="collection-record" key={row.id}><span>{burns ? t("实际销毁", "Actual burn") : t("实际回购", "Executed buyback")}<small>{date(row.at)}</small></span><b>{amount(burns ? row.tokensBurned : row.hypeSpent)} {burns ? t("枚", "tokens") : "HYPE"}</b><span title={row.txHash}>{short(row.txHash)}</span></div>)}</div> : <BrandState compact title={rows == null ? t("执行记录待同步", "Execution records awaiting sync") : burns ? t("暂无销毁记录", "No burn records") : t("暂无已执行回购", "No executed buybacks")} description={t("归集不等于买入或销毁，实际执行后分别记录。", "Collection is separate from purchases and burns. Each is recorded after execution.")}/>;
}
