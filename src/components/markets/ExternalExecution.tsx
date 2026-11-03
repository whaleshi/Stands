import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { Artwork } from "../ui/icons";
import { Fact } from "../ui/Fact";
import { Tray } from "../ui/Tray";
import BrandState from "../ui/BrandState";
import { short } from "../../lib/domain";
import { externalFeeCopy } from "../../lib/external-fee-copy";
import type { ExternalExecution, ExternalQuote } from "../../lib/external-fees";
import { useExternalTrading } from "../../providers/ExternalTradingProvider";
import type { MarketAsset } from "../../lib/market-catalog";
export function useFeeAmount() {
  const { language } = useI18n();
  return (value: number | null | undefined) => value == null ? "—" : value.toLocaleString(language === "zh" ? "zh-CN" : "en-US", { maximumSignificantDigits: 12 });
}
export function ExternalReceipt({ record, symbol }: { record: ExternalExecution; symbol: string }) {
  const { t, date } = useI18n(), money = useFeeAmount(), { recover, adapter } = useExternalTrading();
  const [checking, setChecking] = useState(false), [error, setError] = useState(false);
  const actual = record.actual, failed = record.status === "failed";
  return <div className="external-receipt"><dl className="facts">
    <Fact label={t("交易状态", "Trade status")}>{record.status === "confirmed" ? t("已完成", "Completed") : failed ? t("执行失败", "Failed") : record.status === "unknown" ? t("状态待核对", "Status unverified") : t("链上确认中", "Confirming")}</Fact>
    <Fact label={t("交易场所", "Venue")}>{record.venue}</Fact>
    <Fact label={t("Stands 服务费", "Stands service fee")}>{money(actual?.serviceFeeHype ?? (failed ? 0 : null))} HYPE</Fact>
    <Fact label={t("回购资金份额 · 20%", "Buyback fund share · 20%")}>{money(actual?.buybackHype ?? (failed ? 0 : null))} HYPE</Fact>
    <Fact label={t("平台收入份额 · 80%", "Platform revenue share · 80%")}>{money(actual?.platformIncomeHype ?? (failed ? 0 : null))} HYPE</Fact>
    <Fact label={t("净到账", "Net received")}>{money(actual?.netReceived)} {record.side === "buy" ? symbol : "HYPE"}</Fact>
    <Fact label={t("归集状态", "Collection status")}>{actual?.collectedAt != null ? t("已归集", "Collected") : actual ? t("待归集", "Awaiting collection") : "—"}</Fact>
    <Fact label={t("提交时间", "Submitted")}>{date(record.submittedAt)}</Fact>
    <Fact label={t("交易凭证", "Transaction receipt")}>{record.explorerUrl ? <a className="text-button" href={record.explorerUrl} target="_blank" rel="noopener noreferrer">{short(record.txHash)}<ArrowUpRight size={12}/></a> : <span title={record.txHash}>{short(record.txHash)}</span>}</Fact>
  </dl>
    <p className="external-trade-note">{failed ? t(...externalFeeCopy.failed) : t(...externalFeeCopy.collected)}</p>
    {["submitted", "unknown"].includes(record.status) && adapter && <button className="secondary wide" disabled={checking} onClick={async () => { setChecking(true); setError(false); try { await recover(record); } catch { setError(true); } finally { setChecking(false); } }}>{checking ? t("正在核对…", "Checking…") : t("重新查询状态", "Check status again")}</button>}
    {error && <p className="field-error" role="alert">{t("暂未查到最终结果，请保留原交易凭证。", "The final result is unavailable. Keep the original transaction receipt.")}</p>}
  </div>;
}
export function ExternalHistory({ asset }: { asset: MarketAsset }) {
  const { t, date } = useI18n(), { records } = useExternalTrading(), money = useFeeAmount();
  if (records === null) return <BrandState compact kind="loading" title={t("交易记录待同步", "Trade history awaiting sync")} description={t("确认结果与服务费以原交易凭证为准。", "Trade results and service fees follow the original receipts.")}/>;
  const rows = records.filter(record => record.assetId === asset.id);
  if (!rows.length) return <BrandState compact title={t("暂无通过 Stands 完成的交易", "No trades via Stands yet")}/>;
  return <div className="external-history">{rows.map(record => <details key={record.id}><summary><span>{record.side === "buy" ? t("买入", "Buy") : t("卖出", "Sell")} {asset.symbol}<small>{date(record.submittedAt)}</small></span><span>{money(record.input)} {record.side === "buy" ? "HYPE" : asset.symbol}<small>{record.status === "confirmed" ? t("已完成", "Completed") : record.status === "failed" ? t("执行失败", "Failed") : t("待确认", "Pending")}</small></span><ChevronDown size={14}/></summary><ExternalReceipt record={record} symbol={asset.symbol}/></details>)}</div>;
}
export default function ExternalTradeDialog({ quote, asset, close }: { quote: ExternalQuote; asset: MarketAsset; close: () => void }) {
  const { t, n } = useI18n(), money = useFeeAmount(), { now, online, wallet } = useProduct(), { execute, records } = useExternalTrading();
  const [busy, setBusy] = useState(false), [record, setRecord] = useState<ExternalExecution | null>(null), [issue, setIssue] = useState("");
  const active = useRef(true); useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const current = records?.find(row => row.id === record?.id) || record;
  const stale = quote.expiresAt <= now;
  async function confirm() {
    if (busy) return; setBusy(true); setIssue("");
    try { const result = await execute(quote, sent => { if (active.current) setRecord(sent); }); if (active.current) setRecord(result); }
    catch (error) { if (active.current) setIssue(error instanceof Error && error.message === "already-submitted" ? t("交易已提交，请查看原记录。", "Already submitted. Check the original record.") : t("操作未提交，请重新核对报价。输入已保留。", "Not submitted. Review a fresh quote. Your input is preserved.")); }
    finally { if (active.current) setBusy(false); }
  }
  return <Tray title={current ? t("交易进度", "Trade progress") : quote.side === "buy" ? t("确认买入", "Confirm buy") : t("确认卖出", "Confirm sell")} onClose={close}>
    <div className="claim-object"><Artwork kind={asset.art} color={asset.color} image={asset.image}/><div><h3>{asset.name}</h3><span>{asset.symbol} · {quote.venue}</span></div></div>
    {current ? <><p className="external-result-note" role="status">{current.status === "failed" ? t(...externalFeeCopy.failed) : current.status === "confirmed" ? current.actual?.collectedAt != null ? t(...externalFeeCopy.completed) : t("交易已完成，服务费归集待确认。", "Trade completed. Fee collection awaits confirmation.") : current.status === "unknown" ? t("状态待核对，请从原记录继续查询，避免重复提交。", "Status is unverified. Continue from the original record; avoid submitting again.") : t(...externalFeeCopy.submitted)}</p><ExternalReceipt record={current} symbol={asset.symbol}/><button className="primary wide" onClick={close}>{t("完成", "Done")}</button></> : <>
      <dl className="facts external-confirm-facts"><Fact label={t("支付", "Pay")}>{money(quote.input)} {quote.side === "buy" ? "HYPE" : asset.symbol}</Fact><Fact label={t("交易池", "Pool")}><span title={quote.poolAddress}>{short(quote.poolAddress)}</span></Fact>
        {quote.protocolFees.map((fee, i) => <Fact key={i} label={t("原协议费用", "Protocol fee") + (quote.protocolFees.length > 1 ? " · " + fee.label : "")}>{money(fee.amount)} {fee.symbol}</Fact>)}
        <Fact label={t("Stands 服务费 · 1%", "Stands service fee · 1%")}>{money(quote.serviceFeeHype)} HYPE</Fact><Fact label={t("预计收到 · 净额", "Expected net received")}>{money(quote.expectedReceived)} {quote.side === "buy" ? asset.symbol : "HYPE"}</Fact><Fact label={t("最低收到 · 净额", "Minimum net received")}>{money(quote.minReceived)} {quote.side === "buy" ? asset.symbol : "HYPE"}</Fact><Fact label={t("价格影响", "Price impact")}>{n(quote.priceImpact)}%</Fact><Fact label={t("预计 Gas", "Est. gas")}>{money(quote.gasHype)} HYPE</Fact></dl>
      <section className="external-fee-allocation"><h3>{t("服务费分配", "Service fee allocation")}</h3><p>{t("本次 Stands 服务费为 ", "This Stands service fee is ")}{money(quote.serviceFeeHype)} HYPE{t("，其中 ", ": ")}{money(quote.buybackHype)} HYPE {t("进入平台币回购资金池，", "goes to the platform-token buyback fund and ")}{money(quote.platformIncomeHype)} HYPE {t("进入平台收入钱包。", "goes to the platform revenue wallet.")}</p><small>{t(...externalFeeCopy.collected)}</small></section>
      {stale && <p className="field-error" role="alert">{t("报价已过期，请返回重新获取。", "Quote expired. Go back for a fresh quote.")}</p>}
      {issue && <p className="field-error" role="alert">{issue}</p>}
      <button className="primary wide" disabled={busy || stale || !online || !wallet} onClick={confirm}>{busy ? t("请在钱包确认", "Confirm in your wallet") : quote.side === "buy" ? t("确认买入", "Confirm buy") : t("确认卖出", "Confirm sell")}</button>
    </>}
  </Tray>;
}
