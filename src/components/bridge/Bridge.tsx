import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ChevronDown, Wallet } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { WALLET } from "../../lib/domain";
import { Fact } from "../ui/Fact";
import BrandState, { EmptyState } from "../ui/BrandState";
import type { OpenSheet } from "../../types/actions";

type Direction = "deposit" | "withdraw";
type BridgeDraft = { direction: Direction; deposit: string; withdraw: string };
function loadDraft(): BridgeDraft {
  try {
    const value = JSON.parse(sessionStorage.getItem("stands-bridge-draft") || "null");
    if (value && ["deposit", "withdraw"].includes(value.direction) && typeof value.deposit === "string" && typeof value.withdraw === "string") return value;
  } catch {}
  return { direction: "deposit", deposit: "", withdraw: "" };
}

// No bridge provider or chain-query adapter is configured. Never substitute the
// product fixture balance for a queried source-chain balance or invent receipts.
export default function Bridge({ open, onReturn, returnLabel, initialDirection }: { open: OpenSheet; onReturn: () => void; returnLabel?: string; initialDirection?: Direction }) {
  const { t } = useI18n(), { wallet, online } = useProduct();
  const [draft, setDraft] = useState(() => ({ ...loadDraft(), ...(initialDirection ? { direction: initialDirection } : {}) }));
  useEffect(() => { if (initialDirection) setDraft(d => ({ ...d, direction: initialDirection })); }, [initialDirection]);
  useEffect(() => { try { sessionStorage.setItem("stands-bridge-draft", JSON.stringify(draft)); } catch {} }, [draft]);
  const deposit = draft.direction === "deposit", source = deposit ? "HyperEVM" : "Elysium", destination = deposit ? "Elysium" : "HyperEVM";
  const [helpOpen, setHelpOpen] = useState(false);
  const unavailable = t("跨链服务尚未开放，开放后可在 HyperEVM 与 Elysium 之间转移 HYPE。", "Bridge service is not available yet. Once open, you can transfer HYPE between HyperEVM and Elysium.");
  return <div className="bridge-page">
    <div className="bridge-heading"><h1>{t("跨链", "Bridge")}</h1>{returnLabel && <button type="button" className="back" onClick={onReturn}><ArrowLeft size={14}/>{returnLabel}</button>}</div>
    <section className="panel bridge-transfer" aria-label={t("HYPE 跨链", "HYPE bridge")}>
      <div className="segmented bridge-switch" aria-label={t("跨链方向", "Transfer direction")}>{(["deposit", "withdraw"] as const).map(direction => <button type="button" key={direction} className={draft.direction === direction ? "active" : ""} aria-pressed={draft.direction === direction} onClick={() => { setDraft(value => ({ ...value, direction })); const params = new URLSearchParams(location.search); params.set("direction", direction); history.replaceState(history.state, "", location.pathname + "?" + params.toString()); }}>{direction === "deposit" ? t("充值", "Deposit") : t("提现", "Withdraw")}</button>)}</div>
      <p className="bridge-availability" id="bridge-availability"><i aria-hidden="true"/>{unavailable}</p>
      <div className="bridge-network-block">
        <div className="bridge-network-top"><span>{t("转出", "From")}</span><b>{source}</b></div>
        <label className="bridge-amount"><input aria-label={t("跨链 HYPE 金额", "HYPE amount to bridge")} inputMode="decimal" type="number" min="0" step="any" placeholder="0.00" value={draft[draft.direction]} onChange={event => { const amount = event.target.value; setDraft(value => ({ ...value, [value.direction]: amount })); }}/><span>HYPE</span></label>
        <div className="bridge-balance"><span>{t("可用", "Available")} — HYPE</span><button type="button" disabled title={t("余额及 Gas 可查询后开放，MAX 将预留 Gas。", "Available once balance and gas can be queried. MAX will reserve gas.")}>MAX</button></div>
      </div>
      <div className="bridge-direction" aria-hidden="true"><ArrowDown size={17}/></div>
      <div className="bridge-network-block bridge-destination">
        <div className="bridge-network-top"><span>{t("转入", "To")}</span><b>{destination}</b></div>
        <div className="bridge-receive"><strong>—</strong><span>HYPE</span></div>
        <span className="bridge-estimate-label">{t("预计到账", "Estimated arrival amount")}</span>
        <div className="bridge-recipient"><span>{t("接收钱包", "Recipient")}</span>{wallet ? <span title={WALLET} className="bridge-address">{WALLET}</span> : <button type="button" onClick={() => open({ type: "wallet" })}><Wallet size={13}/>{t("连接钱包", "Connect wallet")}</button>}</div>
        <p className="bridge-address-note">{t("使用连接钱包的同一地址接收。", "Received at the same connected wallet address.")}</p>
      </div>
      <dl className="facts bridge-fees">
        <Fact label={t("Stands 服务费", "Stands service fee")}>0 HYPE</Fact>
        <Fact label={t("桥服务费", "Bridge fee")}>—</Fact>
        <Fact label={source + " Gas"}>—</Fact>
        <Fact label={t("预计到账时间", "Estimated arrival time")}>—</Fact>
      </dl>
      {!deposit && <p className="bridge-withdraw-note">{t("提现需等待桥确认。如需手动领取，满足条件后会显示「在 HyperEVM 领取」；领取可能需要 HyperEVM Gas。", "Withdrawals wait for bridge confirmation. If a manual claim is required, “Claim on HyperEVM” appears when eligible. Claiming may require HyperEVM gas.")}</p>}
      <button type="button" className="primary wide bridge-submit" disabled aria-describedby="bridge-availability">{deposit ? t("确认充值", "Confirm deposit") : t("发起提现", "Start withdrawal")}</button>
      <div className="bridge-form-foot"><span>{t("仅支持 HYPE · 无需关联 X", "HYPE only · No X login required")}</span><a href="#bridge-help" onClick={() => setHelpOpen(true)}>{t("问题处理", "Get help")}</a></div>
    </section>
    <section className="panel bridge-records" aria-labelledby="bridge-records-title"><h2 id="bridge-records-title">{t("我的跨链记录", "My bridge history")}</h2>
      <div className="bridge-record-head" aria-hidden="true">{[t("金额", "Amount"), t("方向", "Direction"), t("时间", "Time"), t("进度", "Progress"), t("交易", "Transaction"), t("领取", "Claim")].map(label => <span key={label}>{label}</span>)}</div>
      {online ? <EmptyState compact/> : <BrandState compact kind="offline" title={t("网络已断开", "You’re offline")}/>}
    </section>
    <section className="bridge-guide" aria-labelledby="bridge-guide-title"><h2 id="bridge-guide-title">{t("使用说明", "How to bridge")}</h2>
      <details><summary>{t("充值到 Elysium", "Deposit to Elysium")}<ChevronDown size={16}/></summary><p>{t("从 HyperEVM 转入 HYPE，用于 Stands 发币和交易。以 Elysium 实际到账为准；返回买币或创建后，需要重新确认操作。", "Transfer HYPE from HyperEVM to launch and trade on Stands. A deposit completes when HYPE arrives on Elysium. Review any trade or launch again after returning.")}</p></details>
      <details><summary>{t("提现到 HyperEVM", "Withdraw to HyperEVM")}<ChevronDown size={16}/></summary><p>{t("仅提现钱包中可用的 HYPE。金库收入请先领取到钱包；持有代币时，请自行卖出获得 HYPE。等待期及领取资格按接入桥的规则确认，不以倒计时结束作为领取依据。", "Withdraw available HYPE in your wallet. Claim vault income first, or sell tokens yourself to obtain HYPE. The connected bridge determines waiting periods and claim eligibility; a countdown alone does not unlock a claim.")}</p></details>
      <details><summary>{t("费用与到账", "Fees and arrival")}<ChevronDown size={16}/></summary><p>{t("Stands 跨链服务费为 0，桥费与网络 Gas 单独展示。MAX 会预留操作所需 Gas。跨链不计入代币成交额，也不收取代币买卖费或参与站台、回购分账。", "Stands charges no bridge service fee. Bridge fees and network gas are separate; MAX reserves gas. Bridging does not count toward token volume, trading fees, endorsement rewards or buyback allocations.")}</p></details>
      <details id="bridge-help" open={helpOpen} onToggle={event => setHelpOpen(event.currentTarget.open)}><summary>{t("问题处理", "Troubleshooting")}<ChevronDown size={16}/></summary><p>{t("来源链确认与目标链到账分别核对，目标链到账后才算完成。查询异常时保留原交易链接，避免重复提交；取消钱包确认不清空输入。领取失败应保留原提现记录，按桥规则重试。", "Source confirmation and destination arrival are checked separately. Completion requires arrival on the destination chain. If a query fails, retain the original transaction link and avoid resubmitting. Cancelling wallet confirmation keeps your input. A failed claim keeps its withdrawal record for retry under the bridge’s rules.")}</p></details>
    </section>
  </div>;
}
