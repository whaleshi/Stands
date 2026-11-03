import { useHypePrice } from "../../hooks/useHypePrice";
import { bn, sum } from "../../lib/number";
import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Search, Coins } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { usdCompact, usdPrice } from "../../lib/market";
import { catalog, externalWalletPositions, type MarketAsset } from "../../lib/market-catalog";
import { Artwork } from "../ui/icons";
import BrandState from "../ui/BrandState";
import type { OpenSheet } from "../../types/actions";
import "../../styles/markets.css";
export default function Assets({ onAsset, onBridge, open }: { onAsset: (asset: MarketAsset, sell?: boolean) => void; onBridge: (direction: "deposit" | "withdraw") => void; open: OpenSheet }) {
  const { hypeUsd } = useHypePrice();
  const { t, n } = useI18n(), { store, wallet, online, storageError, live, balanceReady, balanceExact } = useProduct(), [filter, setFilter] = useState("all"), [search, setSearch] = useState("");
  const assets = useMemo(() => catalog(store.tokens, hypeUsd), [store.tokens, hypeUsd]);
  if (!wallet) return <BrandState title={t("连接钱包查看资产", "Connect to view assets")} actionLabel={t("连接钱包", "Connect wallet")} onAction={() => open({ type: "wallet" })}/>;
  const positions = assets.map(asset => ({ asset, quantity: asset.tokenId ? store.holdings[asset.tokenId] || 0 : live ? 0 : externalWalletPositions[asset.id] || 0 })).filter(position => position.quantity > 0);
  const rows = positions.filter(row => (filter === "all" || (filter === "stands" ? row.asset.source === "Stands" : row.asset.source !== "Stands")) && [row.asset.name, row.asset.symbol, row.asset.address].some(value => value.toLowerCase().includes(search.toLowerCase().trim())));
  const total = sum([bn(balanceExact ?? store.balance).times(hypeUsd), ...positions.map(row => bn(row.quantity).times(row.asset.priceUsd))]), known = online && !storageError && (!live || balanceReady);
  return <div className="assets-content"><div className="assets-summary"><div><span>{t("钱包资产估值", "Wallet asset value")}</span><strong>{known ? usdCompact(total) : "—"}</strong><small>{t("Elysium 钱包资产 · 不含金库收入", "Elysium wallet assets · Excludes vault income")}</small></div><div className="assets-tools"><button className="secondary" type="button" onClick={() => onBridge("deposit")}><ArrowDownLeft size={15}/>{t("充值", "Deposit")}</button><button className="secondary" type="button" onClick={() => onBridge("withdraw")}><ArrowUpRight size={15}/>{t("提现", "Withdraw")}</button></div></div>
    <div className="assets-native-row"><span className="asset-hype-mark"><Coins size={22}/></span><span><b>HYPE</b><small>Elysium</small></span><div><b>{known ? n(balanceExact ?? store.balance, 4) : "—"}</b><small>{known ? usdCompact(bn(balanceExact ?? store.balance).times(hypeUsd)) : "—"}</small></div></div>
    <div className="assets-filters"><div className="range">{[["all", t("全部", "All")], ["stands", "Stands"], ["external", t("外部币", "External")]].map(([key, label]) => <button key={key} className={filter === key ? "active" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div><label className="search"><Search size={15}/><input aria-label={t("搜索钱包资产", "Search wallet assets")} placeholder={t("搜索资产", "Search assets")} value={search} onChange={e => setSearch(e.target.value)}/></label></div>
    {rows.length ? rows.map(({ asset, quantity }) => <div className="asset-position" data-position={asset.id} key={asset.id}><button type="button" className="profile-token" onClick={() => onAsset(asset)}><Artwork kind={asset.art} color={asset.color} image={asset.image}/><div><h3>{asset.name}</h3><span>{asset.symbol} · {asset.source}</span><small>{usdPrice(asset.priceUsd)}</small></div></button><div className="asset-position-value"><b>{n(quantity, 2)}</b><small>{known ? usdCompact(bn(quantity).times(asset.priceUsd)) : "—"}</small></div><button type="button" className="secondary asset-sell" onClick={() => onAsset(asset, true)}>{t("卖出", "Sell")}<ArrowUpRight size={13}/></button></div>) : <BrandState compact kind="search" title={t("没有找到资产", "No assets found")}/>}
  </div>;
}
