"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import type { Hash } from "viem";
import { buyEnoughToLight, executeSwap, quoteLive } from "@/lib/chain-actions";
import { deployment } from "@/lib/contracts";
import { CHAIN_ID, MarketError, parseAmount, raw, tillNumber, type Quote, type Side } from "@/lib/market";
import { dateLabel } from "@/lib/locale";
import { useApp } from "./providers";
import { Balance, ConfirmAction, WalletAction, TokenIcon } from "./ui";
import { Icon, MorphIcon } from "./icons";

function QuoteSummary({ prepared, side, compact = false }: { prepared: Quote | null; side: Side; compact?: boolean }) {
  const { locale, t, market } = useApp();
  const unit = side === "sell" ? "HYPE" : deployment.tokenSymbol;
  const feeBps = side === "sell" ? market?.status.sellBps : market?.status.buyBps;
  return (
    <dl className={"quote-summary" + (compact ? " quote-summary-compact" : "")}>
      <div><dt>{t("Minimum received", "最低收到")}</dt><dd>{prepared ? <Balance amount={prepared.minimum} unit={unit} digits={6} /> : "–"}</dd></div>
      <div><dt>{t("Trading fee", "交易手续费")}</dt><dd>{prepared ? <><Balance amount={prepared.fee} /> {feeBps !== undefined && <small>({feeBps / 100}%)</small>}</> : "–"}</dd></div>
      <div><dt>{t("To shared rewards pool", "划入公共奖励池")}</dt><dd>{prepared ? <Balance amount={prepared.rewards} digits={6} /> : "–"}</dd></div>
      <div><dt>{t("Price impact", "价格影响")}</dt><dd className={prepared && prepared.impact > 5 ? "negative" : undefined}>{prepared ? prepared.impact.toFixed(2) + "%" : "–"}</dd></div>
      {side === "buy" && <div><dt>{t("Buyer cashback", "买家返现")}</dt><dd>{prepared ? <Balance amount={prepared.cashback} digits={6} /> : "–"}</dd></div>}
      {!compact && <div><dt>{t("Pool fee / Gas", "池费 / Gas")}</dt><dd>0% / –</dd></div>}
      {compact && prepared?.till ? <div><dt>{t("Attribution expires", "归属到期")}</dt><dd>{dateLabel(prepared.expires, locale, true)}</dd></div> : null}
    </dl>
  );
}

export function TradeForm({ candidate = 0, onTrade }: { candidate?: number; onTrade?: (hash: Hash) => void }) {
  const { t, state, session, market, marketError, walletData, describe, send, notify } = useApp();
  const [side, setSide] = useState<Side>("buy");
  const [inputOverride, setInput] = useState<string>();
  const [slippage, setSlippage] = useState(100);
  const [expected, setExpected] = useState<Quote>();
  const [result, setResult] = useState<{ key: string; quote?: Quote; failed?: boolean }>();
  const [gettingOne, setGettingOne] = useState(false);
  const amountId = useId();
  const isBuy = side === "buy";
  const unit = isBuy ? "HYPE" : deployment.tokenSymbol;
  const outputUnit = isBuy ? deployment.tokenSymbol : "HYPE";
  const owner = session.mode === "wallet" && session.chain === CHAIN_ID ? session.address : undefined;
  const status = market?.status;
  const referralMinimum = status?.referralMinimum;
  const minimumInput = referralMinimum === undefined ? undefined : raw(referralMinimum);
  const input = inputOverride ?? (candidate ? minimumInput ?? "" : "1");
  const amount = parseAmount(input);
  const quickAmounts = isBuy
    ? [...new Set([minimumInput, "1", "5"])].filter((value) => value !== undefined)
    : ["1", "5", "10"];
  const ready = Boolean(status?.bound && status.openedAt && !marketError);
  const balance = walletData ? (isBuy ? walletData.wallet.hype : walletData.wallet.echo) : undefined;
  const key = `${side}:${amount}:${slippage}:${candidate}:${owner ?? ""}`;
  const prepared = ready && result?.key === key ? result.quote ?? null : null;
  const insufficient = balance !== undefined && amount > balance;
  const badInput = !amount && input.trim() && !/^(?:0+(?:[.,]0*)?|[.,])$/.test(input.trim());
  const quoteError = badInput ? describe(new MarketError("amount"))
    : ready && result?.key === key && result.failed ? t("A quote is unavailable for this amount.", "当前金额暂无可用报价。") : "";
  const stateText = marketError ? t("Elysium data is unavailable.", "暂时无法读取 Elysium 数据。")
    : !status ? t("Reading Elysium…", "正在读取 Elysium…")
      : !status.bound ? t("Waiting for rewards vault binding.", "等待奖励金库绑定。")
        : !status.openedAt ? t("Trading has not opened.", "交易尚未开盘。") : "";

  useEffect(() => {
    if (!ready || !status || amount <= 0n) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void quoteLive(amount, side, candidate, slippage, owner, state.pool, status).then((quote) => {
        if (current) setResult({ key, quote });
      }).catch(() => { if (current) setResult({ key, failed: true }); });
    }, 220);
    return () => { current = false; window.clearTimeout(timer); };
  }, [ready, status, amount, side, candidate, slippage, owner, state.pool, key]);

  const changeSide = (next: Side) => {
    if (next === side) return;
    setInput(prepared ? raw(prepared.output) : next === "buy" ? "1" : "5");
    setSide(next);
  };

  const setOne = async () => {
    if (!ready) return;
    setGettingOne(true);
    try { setInput(raw(await buyEnoughToLight(walletData?.wallet.echo ?? 0n, slippage, owner))); }
    catch (reason) { notify(describe(reason), true); }
    finally { setGettingOne(false); }
  };

  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || !owner || !prepared || insufficient) return;
    setExpected(prepared);
  };

  const confirm = async (expectedQuote: Quote) => {
    if (!ready || !owner) throw new MarketError("changed");
    const receipt = await executeSwap(owner, expectedQuote, candidate, send);
    notify(t("Swap confirmed on Elysium.", "Elysium 已确认成交。"));
    onTrade?.(receipt.transactionHash);
  };

  const sourceText = prepared?.till
    ? (prepared.repeat ? t("Returning order · Till ", "复购订单 · 机器 ") : t("First order · Till ", "首单 · 机器 ")) + tillNumber(prepared.till)
    : candidate && owner && state.tills[candidate]?.owner === owner
      ? t("You own this till. The order settles as a direct buy.", "你持有这台机器，本单按直购结算。")
      : candidate && referralMinimum !== undefined && (!owner || amount < referralMinimum)
        ? t(`Buy at least ${minimumInput} HYPE to open attribution.`, `买入至少 ${minimumInput} HYPE 即可开启归属。`)
        : t("Direct buy", "官网直购");
  const heading = candidate && isBuy ? t("Buy through this till", "通过此机器买入") : t("Place an order", "下单交易");

  return (
    <section className="panel trade-panel" data-ui aria-label={t("Swap order", "交易订单")}>
      <header className="trade-heading"><h2>{heading}</h2></header>
      <form onSubmit={review} className="trade-form">
        <div className="segmented trade-tabs" role="group" aria-label={t("Order side", "交易方向")}>
          <button type="button" aria-pressed={isBuy} onClick={() => changeSide("buy")}>{t("Buy", "买入")}</button>
          <button type="button" aria-pressed={!isBuy} onClick={() => changeSide("sell")}>{t("Sell", "卖出")}</button>
        </div>
        <div className="amount-box">
          <div className="amount-label">
            <label htmlFor={amountId}>{t("You pay", "支付")}</label>
            {balance !== undefined && <span>{t("Balance ", "余额 ")}<Balance amount={balance} unit={unit} digits={3} /></span>}
          </div>
          <div className="amount-value">
            <input id={amountId} autoComplete="off" inputMode="decimal" value={input} maxLength={32}
              placeholder="0.00" onChange={(event) => setInput(event.target.value)}
              aria-invalid={Boolean(quoteError) || insufficient} aria-describedby={quoteError || insufficient ? amountId + "-error" : undefined} />
            <strong><TokenIcon symbol={isBuy ? "HYPE" : "ECHO"} />{unit}</strong>
          </div>
        </div>
        <div className="amount-between">
          <button className="icon-button direction-button" type="button" aria-label={isBuy ? t("Switch to sell", "切换为卖出") : t("Switch to buy", "切换为买入")} onClick={() => changeSide(isBuy ? "sell" : "buy")}>
            <MorphIcon name={isBuy ? "down" : "up"} size={19} />
          </button>
        </div>
        <div className="amount-box output-box">
          <span className="amount-label">{t("You receive", "预计收到")}</span>
          <div className="amount-value">
            <output htmlFor={amountId}>{prepared ? <Balance amount={prepared.output} unit="" digits={6} /> : "–"}</output>
            <strong><TokenIcon symbol={isBuy ? "ECHO" : "HYPE"} />{outputUnit}</strong>
          </div>
        </div>
        <div className="quick-amounts">
          {quickAmounts.map((value) => <button type="button" className="quick-amount" aria-pressed={input === value} key={value} onClick={() => setInput(value)}>{value}</button>)}
          {!isBuy && balance !== undefined && <button type="button" className="quick-amount" onClick={() => setInput(raw(balance))}>{t("Max", "最大")}</button>}
          {isBuy && <button className="quick-light" type="button" onClick={setOne} disabled={!ready || gettingOne}><Icon name="bolt" size={14} />{t("Buy enough to light", "买够点亮")}</button>}
        </div>
        {isBuy && <p className={"attribution-note" + (prepared?.till ? " attributed" : "")}><Icon name="receipt" size={16} />{sourceText}</p>}
        <QuoteSummary prepared={prepared} side={side} />
        <details className="trade-settings">
          <summary>{t("Slippage protection", "滑点保护")}<span>{(slippage / 100).toFixed(slippage % 100 ? 1 : 0)}% <Icon name="chevron" size={14} /></span></summary>
          <div className="segmented compact" role="group" aria-label={t("Slippage", "滑点设置")}>
            {[50, 100, 300, 500].map((value) => <button key={value} type="button" aria-pressed={slippage === value} onClick={() => setSlippage(value)}>{value / 100}%</button>)}
          </div>
        </details>
        {(quoteError || insufficient) && <p id={amountId + "-error"} role="status" className="error-text">{quoteError || t("Insufficient balance.", "余额不足。")}</p>}
        <div className="trade-action">
          {stateText ? <button type="button" className="button primary full" disabled>{stateText}</button> : owner ? (
            <button className="button primary full" type="submit" disabled={!prepared || insufficient}>{isBuy ? t("Review buy", "确认买入") : t("Review sell", "确认卖出")}<Icon name="arrow" /></button>
          ) : <WalletAction />}
        </div>
      </form>
      {expected && (
        <ConfirmAction
          title={expected.side === "buy" ? t("Review buy", "确认买入") : t("Review sell", "确认卖出")}
          label={expected.impact > 5 ? t("Confirm high-impact swap", "确认高价格影响交易") : t("Confirm swap", "确认交易")}
          confirm={() => confirm(expected)} onClose={() => setExpected(undefined)}
        >
          <div className="review-amounts"><div><span>{t("You pay", "支付")}</span><Balance amount={expected.input} unit={expected.side === "buy" ? "HYPE" : deployment.tokenSymbol} digits={6} /></div><div><span>{t("Estimated receipt", "预计收到")}</span><Balance amount={expected.output} unit={expected.side === "buy" ? deployment.tokenSymbol : "HYPE"} digits={6} /></div></div>
          {expected.till > 0 && <p className="attribution-note attributed"><Icon name="receipt" size={16} />{t("Attributed to till ", "本单归属机器 ")}{tillNumber(expected.till)}</p>}
          <QuoteSummary prepared={expected} side={expected.side} compact />
          {expected.impact > 5 && <p className="warning-text">{t("Price impact exceeds 5%. Review the estimated receipt before continuing.", "价格影响超过 5%，请核对预计到账金额后继续。")}</p>}
          <p className="muted">{t("Confirm the Elysium transaction in your wallet.", "请在钱包中确认 Elysium 链上交易。")}</p>
        </ConfirmAction>
      )}
    </section>
  );
}
