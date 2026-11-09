import TokenGridSkeleton from "./TokenGridSkeleton";
import type {TokenSummary} from '../../lib/token-api-types';
import {marketCapUsd} from '../../lib/market';
import {bn,sum} from '../../lib/number';
import { useState } from "react";
import { Search } from "lucide-react";
import { useProduct } from "../../hooks/useProduct";
import { useI18n } from "../../hooks/useI18n";
import { status, isPlatformToken, type Token } from "../../lib/domain";
import { TokenCard } from "./TokenCard";
import BrandState from "../ui/BrandState";
import SortMenu from "./SortMenu";
import LaunchIdeas from "./LaunchIdeas";
import StanLauncher from "./StanLauncher";
import type { LaunchIdea } from "../../lib/launch-ideas";
const defaultSort = "fdv";
export default function Discover({ onToken, ideas, onCreate, onIdeas, onRules }: {
  onToken: (token: Pick<Token, "address">) => void;
  ideas: readonly LaunchIdea[];
  onCreate: (idea?: LaunchIdea) => void;
  onIdeas: () => void;
  onRules: () => void;
}) {
  const { store, now, summaries, live, serviceError } = useProduct(), { t } = useI18n();
  const [filter, setFilter] = useState("all"), [search, setSearch] = useState(""), [sort, setSort] = useState(defaultSort);
  const filters = [["all", t("全部", "All")], ["self", t("自主发行", "Self-launch")], ["pending", t("待站台", "Pending")], ["endorsed", t("已站台", "Endorsed")], ...(live?[["hook","V4 Hook"]]:[])];
  const loading=live&&summaries===undefined&&serviceError==="loading";
  const unavailable=live&&summaries===undefined&&!loading;
  const tokens:(Token|TokenSummary)[]=live?summaries??[]:store.tokens;
  const isInFilter = (p: Token|TokenSummary, kind: string) => kind === "all" || (p.hookLaunch ? kind === "hook" :
    !isPlatformToken(p) && (kind === "pending" ? ["pending", "expired"].includes(status(p, now)) : status(p, now) === kind));
  const list = tokens.filter(p => isInFilter(p, filter)).filter(p =>
    [p.name, p.symbol, p.target?.name || "", p.target?.handle || "", p.creatorName, p.address].join(" ").toLowerCase().includes(search.toLowerCase().trim()))
    .sort((a, b) => sort === "fees" ?
      sum([b.ledger.pending,b.ledger.recipient,b.ledger.expired,b.mode==='self'?b.ledger.creator:0]).comparedTo(sum([a.ledger.pending,a.ledger.recipient,a.ledger.expired,a.mode==='self'?a.ledger.creator:0]))! :
      sort === "fdv" ? bn(marketCapUsd(b,1)).comparedTo(marketCapUsd(a,1))||0 : filter === "endorsed" ? (b.endorsedAt || 0) - (a.endorsedAt || 0) : b.createdAt - a.createdAt);
  return <div className="discover-page">
    <h1 className="sr-only">{t("发现站台", "Discover Stands")}</h1>
    <section className="brand-banner" aria-label="Stand for something">
      <img src="/assets/banner.png" alt="" fetchPriority="high"/>
      <div className="banner-copy"><h2>Stand for something.</h2>
        <div className="banner-actions"><button onClick={() => onCreate()}>{t("创建代币", "Create a token")}</button><button className="rules-entry" onClick={onRules}>{t("玩法规则", "How it works")}</button></div>
      </div>
    </section>
    <LaunchIdeas ideas={ideas} onCreate={onCreate} onViewAll={onIdeas}/>
    <div className="discovery-tools">
      <div className="segmented discovery-filters" aria-label={t("代币分类", "Token categories")}>
        {filters.map(([key, label]) => <button key={key} aria-pressed={filter === key} className={filter === key ? "active" : ""} onClick={() => { setFilter(key); setSort(defaultSort); }}>{label}<span>{loading ? "—" : tokens.filter(p => isInFilter(p, key)).length}</span></button>)}
      </div>
      <div className="search-sort"><label className="search"><Search size={18}/><input aria-label={t("搜索代币或 X 账号", "Search tokens or X accounts")} placeholder={t("搜索代币 / X 账号", "Search tokens / X accounts")} value={search} onChange={e => setSearch(e.target.value)}/>{search && <button aria-label={t("清空搜索", "Clear search")} onClick={() => setSearch("")}>×</button>}</label>
        <SortMenu value={sort} onChange={setSort} options={[
          { value: "new", label: filter === "endorsed" ? t("最新站台", "Latest endorsed") : t("最新发起", "Newest") },
          { value: "fees", label: t("累计费用", "Total fees") },
          { value: "fdv", label: t("市值最高", "Highest MC") },
        ]}/></div>
    </div>
    {loading ? <TokenGridSkeleton/> : unavailable ? <section className="panel"><BrandState kind="error" title={t("代币加载失败", "Unable to load tokens")} description={t("请检查网络后重试。", "Check your connection and try again.")} actionLabel={t("重新加载", "Reload")} onAction={()=>location.reload()}/></section> : list.length ? <div className="token-grid">{list.map(p => <TokenCard token={p} key={p.id} now={now} onClick={() => onToken(p)}/>)}</div> :
      <section className="panel"><BrandState kind="search" title={t("没有找到代币", "No tokens found")} description={t("换个关键词，或创建一个。", "Try another search or create a token.")} actionLabel={t("清除筛选", "Clear filters")} onAction={() => { setFilter("all"); setSearch(""); }}/></section>}
    <StanLauncher/>
  </div>;
}
