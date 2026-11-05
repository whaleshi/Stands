import { useInfiniteQuery } from '@tanstack/react-query';
import { useHypePrice } from "../../hooks/useHypePrice";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, Search, X } from "lucide-react";
import { useProduct } from "../../hooks/useProduct";
import { useI18n } from "../../hooks/useI18n";
import { short } from "../../lib/domain";
import { usdCompact, usdPrice } from "../../lib/market";
import { assetValuation, catalog, filterMarketSearch, marketTotals, selectMarkets, type MarketAsset, type MarketWindow, type TradingState } from "../../lib/market-catalog";
import { boxaDirectory, boxaMarketAsset } from "../../lib/boxa-directory";
import { stands } from "../../lib/contracts";
import { runtime } from "../../config/runtime";
import type { ExternalMarketSource } from "../../../shared/boxa-directory";
import { Artwork } from "../ui/icons";
import { PlatformCardBorder } from "../ui/PlatformCardBorder";
import SortMenu from "../discover/SortMenu";
import BrandState from "../ui/BrandState";
import "../../styles/markets.css";
const launchpads = [{ source: "Stands", logo: "stands.png" },
  ...(runtime.mode === "live" && stands.ascendAdapter ? [{ source: "Ascend", logo: "source-ascend.jpg" }] as const : []),
  { source: "Boxa", logo: "source-b.png" },
  ...(runtime.mode === "live" && stands.ronspadAdapter ? [{ source: "Ronspad", logo: "source-r.png" }] as const : []),
  ...(runtime.mode === "live" && stands.kleosAdapter ? [{ source: "Kleos", logo: "source-helmet.png" }] as const : []),
] as const;
const sourceFilters = ["all", ...launchpads.map(({ source }) => source)] as const;
export function TradeState({ state }: { state: TradingState }) {
  const { t } = useI18n();
  const label = state === "available" ? t("可交易", "Tradable") : state === "restricted" ? t("受限 · 待核验", "Restricted · Unverified") : state === "paused" ? t("路径暂停", "Route paused") : t("交易待接入", "Trading pending");
  return <span className={"market-trade-state " + state}><i/>{label}</span>;
}
type Filters = { source: typeof sourceFilters[number]; search: string; window: MarketWindow; sort: string };
const defaultFilters: Filters = { source: "all", search: "", window: "24", sort: "valuation" };
function loadFilters(): Filters {
  try {
    const saved = JSON.parse(sessionStorage.getItem("stands-market-filters") || "null");
    if (!saved || !["1", "6", "24"].includes(saved.window)) return defaultFilters;
    return {
      source: sourceFilters.includes(saved.source) ? saved.source : "all",
      search: typeof saved.search === "string" ? saved.search : "",
      window: saved.window, sort: saved.version === 2 && ["volume", "change", "liquidity", "new", "valuation"].includes(saved.sort) ? saved.sort : defaultFilters.sort,
    };
  } catch { return defaultFilters; }
}
function useDirectory(source: ExternalMarketSource, search: string, sort: string, window: MarketWindow, enabled: boolean, selected: boolean) {
  return useInfiniteQuery({
    queryKey: ['market-directory', source, search, sort, window],
    queryFn: ({ pageParam, signal }) => boxaDirectory(search, sort, window, pageParam, signal, source),
    initialPageParam: 0,
    getNextPageParam: page => page.nextOffset ?? undefined,
    enabled: enabled && selected,
    staleTime: 30_000,
    refetchInterval: query => query.state.data?.pages[0]?.total === null || query.state.data?.pages[0]?.metricsPending ? 3_000 : selected ? (source === 'boxa' ? 30_000 : 45_000) : false,
  });
}
export default function Markets({ onAsset, notify }: { onAsset: (asset: MarketAsset) => void; notify: (message: string) => void }) {
  const { hypeUsd } = useHypePrice();
  const { store, online, summaries, live } = useProduct(), { t, n, relative } = useI18n();
  const [filters, setFilters] = useState(loadFilters);
  const search = useDeferredValue(filters.search.trim());
  const includesBoxa = filters.source === 'all' || filters.source === 'Boxa';
  const ronsEnabled = live && !!stands.ronspadAdapter;
  const includesRons = ronsEnabled && (filters.source === 'all' || filters.source === 'Ronspad');
  const kleosEnabled = live && !!stands.kleosAdapter;
  const includesKleos = kleosEnabled && (filters.source === 'all' || filters.source === 'Kleos');
  const ascendEnabled = live && !!stands.ascendAdapter;
  const includesAscend = ascendEnabled && (filters.source === 'all' || filters.source === 'Ascend');
  const boxa = useDirectory('boxa', search, filters.sort, filters.window, live && online, includesBoxa);
  const rons = useDirectory('ronspad', search, filters.sort, filters.window, ronsEnabled && online, includesRons);
  const kleos = useDirectory('kleos', search, filters.sort, filters.window, kleosEnabled && online, includesKleos);
  const ascend = useDirectory('ascend', search, filters.sort, filters.window, ascendEnabled && online, includesAscend);
  const boxaPages = online ? boxa.data?.pages : undefined;
  const ronsPages = ronsEnabled && online ? rons.data?.pages : undefined;
  const kleosPages = kleosEnabled && online ? kleos.data?.pages : undefined;
  const ascendPages = ascendEnabled && online ? ascend.data?.pages : undefined;
  const assets = useMemo(() => {
    const byAddress = new Map(catalog(live ? summaries ?? [] : store.tokens, hypeUsd)
      .filter(asset => launchpads.some(({ source }) => source === asset.source))
      .map(asset => [asset.id, asset]));
    for (const [source, pages] of [['boxa', boxaPages], ['ronspad', ronsPages], ['kleos', kleosPages], ['ascend', ascendPages]] as const) {
      for (const page of pages ?? []) for (const token of page.items) {
        const asset = boxaMarketAsset(token, hypeUsd, source);
        if (!byAddress.has(asset.id)) byAddress.set(asset.id, asset);
      }
    }
    return [...byAddress.values()];
  }, [store.tokens, summaries, live, hypeUsd, boxaPages, ronsPages, kleosPages, ascendPages]);
  useEffect(() => { try { sessionStorage.setItem("stands-market-filters", JSON.stringify({ ...filters, version: 2 })); } catch {} }, [filters]);
  const set = (value: Partial<typeof filters>) => setFilters((current: typeof filters) => ({ ...current, ...value }));
  const matches = filterMarketSearch(assets, filters.search);
  const list = selectMarkets(matches, '', filters.source, filters.window, filters.sort), totals = marketTotals(list, filters.window);
  const period = filters.window + "h";
  const currentSearch = search === filters.search.trim();
  const boxaCount = currentSearch ? boxaPages?.[0]?.total ?? undefined : undefined;
  const ronsCount = !ronsEnabled ? 0 : currentSearch ? ronsPages?.[0]?.total ?? undefined : undefined;
  const kleosCount = !kleosEnabled ? 0 : currentSearch ? kleosPages?.[0]?.total ?? undefined : undefined;
  const ascendCount = !ascendEnabled ? 0 : currentSearch ? ascendPages?.[0]?.total ?? undefined : undefined;
  const sourceCount = (source: string): number | undefined => {
    if (live && source === 'Boxa') return boxaCount;
    if (live && source === 'Ronspad') return ronsCount;
    if (live && source === 'Kleos') return kleosCount;
    if (live && source === 'Ascend') return ascendCount;
    if (live && source === 'all') {
      return boxaCount === undefined || ronsCount === undefined || kleosCount === undefined || ascendCount === undefined || summaries === undefined
        ? undefined
        : matches.filter(asset => asset.source === 'Stands').length + boxaCount + ronsCount + kleosCount + ascendCount;
    }
    return source === 'all' ? matches.length : matches.filter(asset => asset.source === source).length;
  };
  const countLabel = (source: string) => {
    const count = sourceCount(source);
    return count === undefined ? '—' : n(count, 0);
  };
  const checkingBoxa = boxa.isPending || boxa.data?.pages[0]?.total === null;
  const externalFeeds = [
    { label: 'Boxa', query: boxa, checking: checkingBoxa, visible: live && includesBoxa },
    { label: 'Ronspad', query: rons, checking: rons.isPending, visible: includesRons },
    { label: 'Kleos', query: kleos, checking: kleos.isPending || kleos.data?.pages[0]?.total === null, visible: includesKleos },
    { label: 'Ascend', query: ascend, checking: ascend.isPending, visible: includesAscend },
  ].filter(feed => feed.visible);
  const loading = online && externalFeeds.some(({query, checking}) => checking && !query.isError);
  const incomplete = externalFeeds.some(({query, checking}) => checking || query.isError || query.hasNextPage);
  const changeLabel = (value: number) => Number.isFinite(value) ? (value > 0 ? "+" : "") + n(value, 2) + "%" : "—";
  const [copiedId, setCopiedId] = useState("");
  useEffect(() => { if (!copiedId) return; const timer = setTimeout(() => setCopiedId(""), 1800); return () => clearTimeout(timer); }, [copiedId]);
  async function copyContract(asset: MarketAsset) {
    try { await navigator.clipboard.writeText(asset.address); setCopiedId(asset.id); }
    catch { notify(t("复制失败，请重试。", "Copy failed. Please try again.")); }
  }
  return <div className="markets-page">
    <div className="page-heading market-heading"><h1>{t("行情", "Markets")}</h1></div>
    <dl className="market-overview"><div><dt>{search ? t("匹配代币", "Matching tokens") : t("已收录代币", "Listed tokens")}</dt><dd>{countLabel(filters.source)}</dd></div><div><dt>{period} {incomplete ? t("已加载成交额", "loaded volume") : t("成交额", "volume")}</dt><dd>{loading && !list.length ? "—" : usdCompact(totals.volumeUsd)}</dd></div><div><dt>{period} {incomplete ? t("已加载成交笔数", "loaded transactions") : t("成交笔数", "transactions")}</dt><dd>{loading && !list.length ? "—" : n(totals.trades, 0)}</dd></div><div><dt>{t("市场范围", "Coverage")}</dt><dd className="market-scope launchpad-logos">{launchpads.map(({ source, logo }) => <img key={source} src={`/assets/launchpads/${logo}`} alt={source} title={source} width="32" height="32"/>)}</dd></div></dl>
    <div className="market-controls"><div className="market-source-tabs" aria-label={t("发行来源", "Launch source")}>{sourceFilters.map(source => <button key={source} aria-pressed={filters.source === source} className={filters.source === source ? "active" : ""} onClick={() => set({ source })}>{source === "all" ? t("全部", "All") : source}<small>{countLabel(source)}</small></button>)}</div>
      <div className="market-tools"><label className="search market-search"><Search size={17}/><input aria-label={t("搜索名称、简称或合约地址", "Search name, symbol or contract")} placeholder={t("名称 / 简称 / 合约地址", "Name / symbol / contract")} value={filters.search} onChange={e => set({ search: e.target.value })}/>{filters.search && <button type="button" aria-label={t("清空搜索", "Clear search")} onClick={() => set({ search: "" })}><X size={14}/></button>}</label><div className="range market-period" aria-label={t("行情时间范围", "Market time range")}>{(["1", "6", "24"] as MarketWindow[]).map(window => <button key={window} className={window === filters.window ? "active" : ""} aria-pressed={window === filters.window} onClick={() => set({ window })}>{window}h</button>)}</div><SortMenu value={filters.sort} onChange={sort => set({ sort })} options={[{ value: "volume", label: t("成交额", "Volume") }, { value: "change", label: t("涨跌幅", "Change") }, { value: "liquidity", label: t("流动性", "Liquidity") }, { value: "new", label: t("上线时间", "Listed time") }, { value: "valuation", label: t("市值", "Market cap") }]}/></div>
    </div>
    <section className="market-table panel" aria-label={t("代币行情列表", "Token markets")}><div className="market-table-head" aria-hidden="true"><span>{t("代币 / 来源", "Token / source")}</span><span>{t("价格 / 市值", "Price / market cap")}</span><span>{period} {t("涨跌", "change")}</span><span>{period} {t("成交额", "volume")}</span><span>{t("双侧流动性", "Total liquidity")}</span><span>{t("买入 / 卖出", "Buys / sells")}</span><span>{t("持有者 / 上线", "Holders / listed")}</span><span>{t("交易状态", "Trading status")}</span></div>
      {list.length ? list.map(asset => <div className="market-row" data-market={asset.id} data-platform={asset.platformToken || undefined} key={asset.id}>
        {asset.platformToken && <div className="market-platform-outline"><PlatformCardBorder/></div>}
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
      </div>) : loading ? <BrandState kind="loading" title={t("正在加载代币", "Loading tokens")}/> :
        externalFeeds.some(({query}) => query.isError) ? null : <BrandState kind={online ? "search" : "offline"} title={t("没有找到代币", "No tokens found")} description={filters.source !== "all" && filters.source !== "Stands" && !search && online ? t("这里只收录可在站内买卖的 HYPE 报价池。", "Only HYPE pools available for trading on Stands are listed here.") : t("试试完整合约地址，或更换来源。", "Try the full contract or another source.")} actionLabel={t("清除筛选", "Clear filters")} onAction={() => setFilters(defaultFilters)}/>}
    </section>
    {externalFeeds.map(({label, query}) => query.isError
      ? <BrandState key={label} kind="error" compact title={t(`${label} 目录暂不可用`, `${label} directory unavailable`)} actionLabel={t("重试", "Retry")} onAction={() => { void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()); }}/>
      : query.hasNextPage && <div key={label} className="trade-pagination">
        <button type="button" className="secondary" disabled={query.isFetchingNextPage || !online} onClick={() => { void query.fetchNextPage(); }}>
          {query.isFetchingNextPage ? t("正在加载", "Loading") : t(`加载更多 ${label} 代币`, `Load more ${label} tokens`)}
        </button>
      </div>)}
  </div>;
}
