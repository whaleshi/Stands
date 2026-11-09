"use client";

import { useState } from "react";
import { useApp } from "./providers";
import { Icon } from "./icons";
import { PageHeading } from "./ui";
import { MarketChart } from "./market-chart";
import { TradeForm } from "./trade-form";
import { TradeLedger } from "./trade-ledger";
import { deployment } from "@/lib/contracts";
import { EXPLORER, shortWallet } from "@/lib/market";
import type { Hash } from "viem";

function TokenContractCard() {
  const { t, notify } = useApp();
  const [manualCopy, setManualCopy] = useState(false);
  const address = deployment.token;
  const copyLabel = t("Copy contract address", "复制合约地址");

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      setManualCopy(false);
      notify(t("Contract address copied.", "已复制合约地址。"));
    } catch {
      setManualCopy(true);
      notify(t("Select the full address to copy it manually.", "请选择完整地址，手动复制。"), true);
    }
  }

  return (
    <section className="panel swap-contract" aria-labelledby="swap-contract-title" data-ui>
      <div className="swap-contract-row">
        <div>
          <h2 id="swap-contract-title">{t("Token contract", "代币合约地址")}</h2>
          <code title={address}>{shortWallet(address, 2)}</code>
        </div>
        <button className="icon-button" type="button" aria-label={copyLabel} title={copyLabel} onClick={copyAddress}>
          <Icon name="copy" size={17} />
        </button>
      </div>
      {manualCopy && <input className="field-input" aria-labelledby="swap-contract-title" value={address}
        readOnly autoFocus onFocus={(event) => event.currentTarget.select()} />}
      <a className="button secondary full" href={`https://stands.social/token/${address.toLowerCase()}`} target="_blank" rel="noopener noreferrer">
        {t("Trade on Stands.social", "去 Stands.social 交易")}<Icon name="external" size={16} />
      </a>
    </section>
  );
}

export function Swap({ candidate }: { candidate: number }) {
  const { t, state } = useApp();
  const [receipt, setReceipt] = useState<Hash>();
  return (
    <main id="main" className="page-width app-page page-swap">
      <PageHeading title={t("Swap", "交易")} />
      <div className="swap-grid">
        <MarketChart />
        <div className="swap-order">
          <TradeForm candidate={candidate} onTrade={setReceipt} />
          <TokenContractCard />
          {receipt && <div className="panel latest-receipt"><a className="text-link" href={EXPLORER + "/tx/" + receipt} target="_blank" rel="noreferrer">{t("View confirmed trade", "查看链上成交")}</a></div>}
        </div>
        <TradeLedger items={state.trades.slice(-8).reverse()} />
      </div>
    </main>
  );
}
