import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Play, Search } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { launchIdeaMedia, type LaunchIdea } from "../../lib/launch-ideas";
import "./launch-ideas.css";

type SelectIdea = (idea: LaunchIdea) => void;

function IdeaIdentity({ idea }: { idea: LaunchIdea }) {
  const { t } = useI18n();
  const media = launchIdeaMedia(idea);
  const [failed, setFailed] = useState(false);
  const showMedia = media && !failed;

  return <div className="launch-idea-top">
    {showMedia && <div className="launch-idea-media">
      <img src={media.path} alt={t(
        media.kind === "video" ? "X 原帖视频封面" : "X 原帖配图",
        media.kind === "video" ? "Video cover from the X post" : "Image from the X post",
      )} width="64" height="64" loading="lazy" onError={() => setFailed(true)}/>
      {media.kind === "video" && <span className="launch-idea-media-badge" aria-hidden="true"><Play size={10}/></span>}
    </div>}
    <div className="launch-idea-identity">
      <h3 className="launch-idea-name">{idea.name}</h3>
      <div className="launch-idea-meta">
        <span className="launch-idea-symbol">${idea.symbol}</span>
        <span className="launch-idea-handle">@{idea.handle}</span>
      </div>
      {!showMedia && <p className="launch-idea-summary">{t(idea.context[0], idea.context[1])}</p>}
    </div>
  </div>;
}

function IdeaCards({ ideas, onCreate }: { ideas: readonly LaunchIdea[]; onCreate: SelectIdea }) {
  const { t } = useI18n();

  return <ul className="launch-ideas-list">
    {ideas.map(idea => <li className="launch-idea" key={idea.id}>
      <IdeaIdentity idea={idea}/>
      <div className="launch-idea-actions">
        <a className="launch-idea-source" href={idea.post} target="_blank" rel="noopener noreferrer"
          aria-label={t(`查看 @${idea.handle} 的 X 原帖`, `View @${idea.handle}’s original X post`)}>
          {t("原帖", "Original post")} <ArrowUpRight size={13} aria-hidden="true"/>
        </a>
        <button className="launch-idea-action" type="button" onClick={() => onCreate(idea)}
          aria-label={t(`发币：${idea.name}`, `Launch: ${idea.name}`)}>
          {t("发币", "Launch")} <ArrowRight size={14} aria-hidden="true"/>
        </button>
      </div>
    </li>)}
  </ul>;
}

export default function LaunchIdeas({ ideas, onCreate, onViewAll }: { ideas: readonly LaunchIdea[]; onCreate: SelectIdea; onViewAll: () => void }) {
  const { t } = useI18n();

  if (!ideas.length) return null;

  return <section className="launch-ideas" aria-labelledby="launch-ideas-title">
    <header className="launch-ideas-heading">
      <h2 id="launch-ideas-title">{t("发行灵感", "Launch Ideas")}</h2>
      <button className="launch-ideas-view-all" type="button" onClick={onViewAll}
        aria-label={t("查看全部灵感", "View all ideas")}>
        <ArrowRight size={16} aria-hidden="true"/>
      </button>
    </header>
    <IdeaCards ideas={ideas.slice(0, 3)} onCreate={onCreate}/>
  </section>;
}

export function LaunchIdeaLibrary({ ideas, onCreate, onBack }: { ideas: readonly LaunchIdea[]; onCreate: SelectIdea; onBack: () => void }) {
  const { t, n } = useI18n();
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase().replace(/^[@$]/, "");
  const results = ideas.filter(idea =>
    [idea.name, idea.symbol, idea.handle, idea.previousName].some(value => value?.toLowerCase().includes(term)),
  );
  const searchLabel = t("搜索点子名称、符号或 X 账号", "Search ideas by name, symbol, or X account");

  return <section className="launch-idea-library" aria-labelledby="launch-idea-library-title">
    <button className="back" type="button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true"/>{t("发现", "Discover")}</button>
    <div className="page-heading">
      <h1 id="launch-idea-library-title">{t("灵感库", "Idea Library")}</h1>
      <span className="launch-idea-count" role="status">{t(`${n(results.length, 0)} 个点子`, `${n(results.length, 0)} ${results.length === 1 ? "idea" : "ideas"}`)}</span>
    </div>
    <label className="search launch-idea-search">
      <Search size={18} aria-hidden="true"/>
      <input type="search" aria-label={searchLabel} placeholder={searchLabel} value={search} onChange={event => setSearch(event.target.value)}/>
    </label>
    {results.length
      ? <IdeaCards ideas={results} onCreate={onCreate}/>
      : <p className="launch-idea-empty">{ideas.length ? t("没有找到匹配的点子", "No matching ideas") : t("暂无待发币的点子", "No ideas available to launch")}</p>}
  </section>;
}
