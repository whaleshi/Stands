"use client";

import Link from "next/link";
import { timeLabel } from "@/lib/locale";
import { deployment } from "@/lib/contracts";
import { zeroAddress } from "viem";
import { tillNumber, shortWallet, type Trade } from "@/lib/market";
import { useApp } from "./providers";
import { Balance } from "./ui";
import { Icon, MorphIcon } from "./icons";

export function TradeLedger({ items, till }: { items: Trade[]; till?: number }) {
  const { t, locale } = useApp();
  return (
    <section className="panel trades-panel" data-ui>
      <div className="panel-heading">
        <h2>{till ? t("Till receipts", "机器小票") : t("Recent trades", "最近成交")}</h2>
      </div>
      {items.length ? (
        <table className="trade-table">
          <caption className="sr-only">{t("Trades, newest first", "成交记录，按时间倒序")}</caption>
          <thead><tr><th scope="col">{t("Order", "订单")}</th><th scope="col">{t("Wallet", "钱包")}</th><th scope="col">{deployment.tokenSymbol}</th><th scope="col">HYPE</th><th scope="col">{t("Till", "机器")}</th><th scope="col">{t("Time (UTC)", "时间（UTC）")}</th></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <th scope="row"><span className={item.side === "buy" ? "positive" : "negative"}>{item.side === "buy" ? t("Buy", "买入") : t("Sell", "卖出")}</span>{item.repeat && <small>{t("Return", "复购")}</small>}</th>
                <td title={item.account === zeroAddress ? undefined : item.account}>{item.account === zeroAddress ? "–" : shortWallet(item.account)}</td>
                <td><Balance amount={item.echo} unit={deployment.tokenSymbol} digits={2} /></td>
                <td><Balance amount={item.hype} digits={3} /></td>
                <td>{item.till ? <Link href={"/m/" + item.till}>{tillNumber(item.till)}</Link> : "–"}</td>
                <td><time dateTime={new Date(item.time * 1000).toISOString()}>{timeLabel(item.time, locale)}</time></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="panel-empty">{till ? t("This till has yet to record a buy.", "这台机器暂时没有买单。") : t("No trades recorded yet.", "暂无成交记录。")}</p>}
    </section>
  );
}

export function LatestReceipt({ item }: { item: Trade }) {
  const { t } = useApp();
  return (
    <section className="panel latest-receipt" data-ui key={item.id} aria-label={t("Trade receipt", "成交小票")}>
      <div className="receipt-heading"><MorphIcon name="check" /><div><h2>{t("Trade receipt", "成交小票")}</h2><p>{item.side === "buy" ? t("Buy settled", "买入已结算") : t("Sell settled", "卖出已结算")}</p></div><Icon name="receipt" size={22} /></div>
      <dl className="quote-summary">
        <div><dt>{t("ECHO", "ECHO")}</dt><dd><Balance amount={item.echo} unit="ECHO" digits={6} /></dd></div>
        <div><dt>{t("HYPE", "HYPE")}</dt><dd><Balance amount={item.hype} digits={6} /></dd></div>
        {item.till > 0 && <><div><dt>{t("Till commission", "机器佣金")}</dt><dd><Balance amount={item.commission} digits={6} /></dd></div><div><dt>{t("Buyer cashback", "买家返现")}</dt><dd><Balance amount={item.cashback} digits={6} /></dd></div></>}
      </dl>
      {item.till > 0 && <Link href={"/m/" + item.till} className="text-link">{t("Receipt for till ", "查看机器 ")}{tillNumber(item.till)} <Icon name="arrow" size={17} /></Link>}
    </section>
  );
}
