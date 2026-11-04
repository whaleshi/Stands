import { useInfiniteQuery } from '@tanstack/react-query';
import { useHypePrice } from "../../hooks/useHypePrice";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, MoreHorizontal, Search, X } from "lucide-react";
import { useProduct } from "../../hooks/useProduct";
import { useI18n } from "../../hooks/useI18n";
import { short } from "../../lib/domain";
import { usdCompact, usdPrice } from "../../lib/market";
import { assetValuation, catalog, filterMarketSearch, MARKET_SOURCES, marketTotals, selectMarkets, type MarketAsset, type MarketWindow, type TradingState } from "../../lib/market-catalog";
import { boxaDirectory, boxaMarketAsset } from "../../lib/boxa-directory";
import { Artwork } from "../ui/icons";
import { PlatformCardBorder } from "../ui/PlatformCardBorder";
import SortMenu from "../discover/SortMenu";
import BrandState from "../ui/BrandState";
import "../../styles/markets.css";
const launchpadLogos = ["stands", "source-b", "source-r", "source-helmet", "source-trend"];
function LaunchpadLogos() {
  const { t } = useI18n(), [expanded, setExpanded] = useState(false), id = useId();
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setExpanded(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [expanded]);
  const logo = (name: string) => <img key={name} src={"/assets/launchpads/" + name + ".png"} alt="" width="32" height="32" loading="lazy" decoding="async"/>;
  return <div className="launchpad-group" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setExpanded(false); }} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setExpanded(false); trigger.current?.focus(); } }}>
    <div className="launchpad-stack" role="group" aria-label={t("发射台 Logo", "Launchpad logos")}>{launchpadLogos.slice(0, 4).map(logo)}<button ref={trigger} type="button" className="launchpad-more" aria-label={t("更多发射台", "More launchpads")} aria-expanded={expanded} aria-controls={expanded ? id : undefined} onClick={() => setExpanded(value => !value)}><MoreHorizontal size={16}/></button></div>
    {expanded && <div className="launchpad-popover" id={id} role="region" aria-label={t("全部发射台", "All launchpads")}><h3>{t("全部发射台", "All launchpads")}</h3><div role="img" aria-label={t("5 个发射台 Logo", "5 launchpad logos")}>{launchpadLogos.map(logo)}</div></div>}
  </div>;
}
export function TradeState({ state }: { state: TradingState }) {
  const { t } = useI18n();
  const label = state === "available" ? t("可交易", "Tradable") : state === "restricted" ? t("受限 · 待核验", "Restricted · Unverified") : state === "paused" ? t("路径暂停", "Route paused") : t("交易待接入", "Trading pending");
  return <span className={"market-trade-state " + state}><i/>{label}</span>;
}
type Filters = { source: string; search: string; window: MarketWindow; sort: string };
function loadFilters(): Filters {
  const blank = { source: "all", search: "", window: "24" as MarketWindow, sort: "volume" };
  try { const saved = JSON.parse(sessionStorage.getItem("stands-market-filters") || "null"); return saved && ["1", "6", "24"].includes(saved.window) && ["all", ...MARKET_SOURCES].includes(saved.source) && ["volume", "change", "liquidity", "new", "valuation"].includes(saved.sort) ? { ...blank, ...saved } : blank; } catch { return blank; }
}
export default function Markets({ onAsset, notify }: { onAsset: (asset: MarketAsset) => void; notify: (message: string) => void }) {
  const { hypeUsd } = useHypePrice();
  const { store, online, summaries, live } = useProduct(), { t, n, relative } = useI18n();
  const [filters, setFilters] = useState(loadFilters);
  const search = useDeferredValue(filters.search.trim());
  const includesBoxa = filters.source === 'all' || filters.source === 'Boxa';
  const boxa = useInfiniteQuery({
    queryKey: ['boxa-directory', search, filters.sort, filters.window],
    queryFn: ({ pageParam, signal }) => boxaDirectory(search, filters.sort, filters.window, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: page => page.nextOffset ?? undefined,
    enabled: live && online,
    staleTime: 30_000,
    refetchInterval: includesBoxa ? 30_000 : false,
  });
  const assets = useMemo(() => {
    const byAddress = new Map(catalog(live ? summaries ?? [] : store.tokens, hypeUsd).map(asset => [asset.id, asset]));
    for (const page of (online && !boxa.isError ? boxa.data?.pages ?? [] : [])) {
      for (const token of page.items) {
        const asset = boxaMarketAsset(token, hypeUsd);
        if (!byAddress.has(asset.id)) byAddress.set(asset.id, asset);
      }
    }
    return [...byAddress.values()];
  }, [store.tokens, summaries, live, online, hypeUsd, boxa.data, boxa.isError]);
  useEffect(() => { try { sessionStorage.setItem("stands-market-filters", JSON.stringify(filters)); } catch {} }, [filters]);
  const set = (value: Partial<typeof filters>) => setFilters((current: typeof filters) => ({ ...current, ...value }));
  const matches = filterMarketSearch(assets, filters.search);
  const list = selectMarkets(matches, '', filters.source, filters.window, filters.sort), totals = marketTotals(list, filters.window);
  const period = filters.window + "h";
  const boxaCount = online && !boxa.isError && search === filters.search.trim() ? boxa.data?.pages[0]?.total : undefined;
  const sourceCount = (source: string): number | undefined => {
    if (live && source === 'Boxa') return boxaCount;
    if (live && source === 'all') {
      return boxaCount === undefined || summaries === undefined
        ? undefined
        : matches.filter(asset => asset.source !== 'Boxa').length + boxaCount;
    }
    return source === 'all' ? matches.length : matches.filter(asset => asset.source === source).length;
  };
  const countLabel = (source: string) => {
    const count = sourceCount(source);
    return count === undefined ? '—' : n(count, 0);
  };
  const loadingBoxa = live && includesBoxa && online && boxa.isPending;
  const incomplete = live && includesBoxa && (boxa.isPending || boxa.isError || boxa.hasNextPage);
  const changeLabel = (value: number) => Number.isFinite(value) ? (value > 0 ? "+" : "") + n(value, 2) + "%" : "—";
  const [copiedId, setCopiedId] = useState("");
  useEffect(() => { if (!copiedId) return; const timer = setTimeout(() => setCopiedId(""), 1800); return () => clearTimeout(timer); }, [copiedId]);
  async function copyContract(asset: MarketAsset) {
    try { await navigator.clipboard.writeText(asset.address); setCopiedId(asset.id); }
    catch { notify(t("复制失败，请重试。", "Copy failed. Please try again.")); }
  }
  return <div className="markets-page">
    <div className="page-heading market-heading"><h1>{t("行情", "Markets")}</h1></div>
    <dl className="market-overview"><div><dt>{search ? t("匹配代币", "Matching tokens") : t("已收录代币", "Listed tokens")}</dt><dd>{countLabel(filters.source)}</dd></div><div><dt>{period} {incomplete ? t("已加载成交额", "loaded volume") : t("成交额", "volume")}</dt><dd>{usdCompact(totals.volumeUsd)}</dd></div><div><dt>{period} {incomplete ? t("已加载成交笔数", "loaded transactions") : t("成交笔数", "transactions")}</dt><dd>{n(totals.trades, 0)}</dd></div><div><dt>{t("市场范围", "Coverage")}</dt><dd className="market-scope launchpad-logos"><LaunchpadLogos/></dd></div></dl>
    <div className="market-controls"><div className="market-source-tabs" aria-label={t("发行来源", "Launch source")}>{["all", ...MARKET_SOURCES].map(source => <button key={source} aria-pressed={filters.source === source} className={filters.source === source ? "active" : ""} onClick={() => set({ source })}>{source === "all" ? t("全部", "All") : source}<small>{countLabel(source)}</small></button>)}</div>
      <div className="market-tools"><label className="search market-search"><Search size={17}/><input aria-label={t("搜索名称、简称或合约地址", "Search name, symbol or contract")} placeholder={t("名称 / 简称 / 合约地址", "Name / symbol / contract")} value={filters.search} onChange={e => set({ search: e.target.value })}/>{filters.search && <button type="button" aria-label={t("清空搜索", "Clear search")} onClick={() => set({ search: "" })}><X size={14}/></button>}</label><div className="range market-period" aria-label={t("行情时间范围", "Market time range")}>{(["1", "6", "24"] as MarketWindow[]).map(window => <button key={window} className={window === filters.window ? "active" : ""} aria-pressed={window === filters.window} onClick={() => set({ window })}>{window}h</button>)}</div><SortMenu value={filters.sort} onChange={sort => set({ sort })} options={[{ value: "volume", label: t("成交额", "Volume") }, { value: "change", label: t("涨跌幅", "Change") }, { value: "liquidity", label: t("流动性", "Liquidity") }, { value: "new", label: t("上线时间", "Listed time") }, { value: "valuation", label: t("市值", "Market cap") }]}/></div>
    </div>
    <section className="market-table panel" aria-label={t("代币行情列表", "Token markets")}><div className="market-table-head" aria-hidden="true"><span>{t("代币 / 来源", "Token / source")}</span><span>{t("价格 / 市值", "Price / market cap")}</span><span>{period} {t("涨跌", "change")}</span><span>{period} {t("成交额", "volume")}</span><span>{t("双侧流动性", "Total liquidity")}</span><span>{t("买入 / 卖出", "Buys / sells")}</span><span>{t("持有者 / 上线", "Holders / listed")}</span><span>{t("交易状态", "Trading status")}</span></div>
      {list.length ? list.map(asset => <div className="market-row" data-market={asset.id} data-platform={asset.platformToken || undefined} key={asset.id}>
        {asset.platformToken && <PlatformCardBorder/>}
        <button type="button" className="market-row-open" aria-label={t("查看 ", "View ") + asset.name + " · " + asset.source} onClick={() => onAsset(asset)}/>
        <span className="market-mobile-card">
          <span className="market-mobile-identity"><Artwork kind={asset.art} color={asset.color} image={asset.image}/><span><b title={asset.name}>{asset.symbol}</b><small className="market-launch-badge">{asset.platformToken?t("平台币","Platform token"):asset.source}</small></span></span>
          <span className="market-mobile-quote"><b>{usdPrice(asset.priceUsd)}</b><span className={asset.windows[filters.window].change >= 0 ? "positive" : "negative"}><small>{period}</small>{changeLabel(asset.windows[filters.window].change)}</span></span>
          <span className="market-mobile-metrics"><span><small>{asset.valuation === "MC" ? t("市值", "MC") : "FDV"}</small><b>{usdCompact(assetValuation(asset))}</b></span><span><small>{period} {t("成交额", "volume")}</small><b>{usdCompact(asset.windows[filters.window].volumeUsd)}</b></span></span>
        </span>
        <span className="market-row-token"><Artwork kind={asset.art} color={asset.color} image={asset.image}/><span><b>{asset.name}<small>{asset.symbol}</small></b><span className="market-source-line">{asset.platformToken?t("平台币","Platform token"):asset.source}<i>·</i><span title={asset.address}>{short(asset.address)}</span><button type="button" className="market-contract-copy" aria-label={t("复制合约地址 ", "Copy contract address ") + asset.symbol} title={copiedId === asset.id ? t("已复制", "Copied") : t("复制合约地址", "Copy contract address")} onClick={() => copyContract(asset)}>{copiedId === asset.id ? <Check size={12}/> : <Copy size={12}/>}</button>{asset.venues.length > 1 && <em>{asset.venues.length} {t("池", "pools")}</em>}</span></span></span>
        <span className="market-price"><b>{usdPrice(asset.priceUsd)}</b><small title={asset.valuation === "MC" ? t("按流通供应量计算", "Based on circulating supply") : t("按总供应量计算", "Based on total supply")}>{asset.valuation} {usdCompact(assetValuation(asset))}</small></span>
        <span className={"market-change " + (asset.windows[filters.window].change >= 0 ? "positive" : "negative")}><small className="mobile-metric-label">{period}</small>{changeLabel(asset.windows[filters.window].change)}</span>
        <span className="market-volume"><small className="mobile-metric-label">{period} {t("成交额", "volume")}</small><b>{usdCompact(asset.windows[filters.window].volumeUsd)}</b></span>
        <span className="market-liquidity"><small className="mobile-metric-label">{t("双侧流动性", "Liquidity")}</small><b>{usdCompact(asset.liquidityUsd)}</b><small>{n(asset.hypeReserve, 2)} HYPE</small></span>
        <span className="market-counts"><b><i className="positive">{n(asset.windows[filters.window].buys, 0)}</i><small>/</small><i className="negative">{n(asset.windows[filters.window].sells, 0)}</i></b><small>{t("买入 / 卖出", "Buys / sells")}</small></span>
        <span className="market-holders"><b>{n(asset.holders, 0)}</b><small>{Number.isFinite(asset.createdAt) ? relative(asset.createdAt) : '—'}</small></span>
        <span className="market-row-status"><TradeState state={asset.state}/><ArrowUpRight size={13}/></span>
      </div>) : loadingBoxa ? <BrandState kind="loading" title={t("正在加载 Boxa 代币", "Loading Boxa tokens")}/> :
        live && includesBoxa && boxa.isError ? null : <BrandState kind={online ? "search" : "offline"} title={filters.source === "Boxa" && !search && online ? t("暂无可交易的 Boxa 代币", "No tradable Boxa tokens yet") : t("没有找到代币", "No tokens found")} description={filters.source === "Boxa" && !search && online ? t("这里只收录可在站内买卖的 HYPE 报价池。", "Only HYPE pools available for trading on Stands are listed here.") : t("试试完整合约地址，或更换来源。", "Try the full contract or another source.")} actionLabel={t("清除筛选", "Clear filters")} onAction={() => setFilters({ source: "all", search: "", window: "24", sort: "volume" })}/>}
    </section>
    {live && includesBoxa && boxa.isError && <BrandState kind="error" compact title={t("Boxa 目录暂不可用", "Boxa directory unavailable")} actionLabel={t("重试", "Retry")} onAction={() => { void (boxa.isFetchNextPageError ? boxa.fetchNextPage() : boxa.refetch()); }}/>}
    {live && includesBoxa && boxa.hasNextPage && !boxa.isError && <div className="trade-pagination">
      <button type="button" className="secondary" disabled={boxa.isFetchingNextPage || !online} onClick={() => { void boxa.fetchNextPage(); }}>
        {boxa.isFetchingNextPage ? t("正在加载", "Loading") : t("加载更多 Boxa 代币", "Load more Boxa tokens")}
      </button>
    </div>}
  </div>;
}
