import { Fragment, lazy, Suspense } from "react";
import { ChevronDown } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { ruleSections, rulesIntro, rulesUpdated, type RuleBlock } from "./content";
const RuleStory = lazy(() => import("./scenes/RuleStory"));
function Inline({ text }: { text: string }) {
  return <>{text.split(/(\*\*.+?\*\*)/g).map((part, i) => part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>)}</>;
}
function Blocks({ blocks, locale, label, page = false }: { blocks: RuleBlock[]; locale: 0 | 1; label: string; page?: boolean }) {
  return <>{blocks.map((block, i) => {
    if (block.type === "paragraph") return <p key={i}><Inline text={block.text[locale]}/></p>;
    if (block.type === "subheading") { const Tag = page ? "h3" : "h4"; return <Tag key={i}>{block.text[locale]}</Tag>; }
    if (block.type === "list") { const Tag = block.ordered ? "ol" : "ul"; return <Tag key={i}>{block.items[locale].map((item, j) => <li key={j}><Inline text={item}/></li>)}</Tag>; }
    if (block.type === "table") return <div key={i} className="rules-table-scroll" role="region" tabIndex={0} aria-label={label}><table className={block.headers[locale].length > 3 ? "rules-wide-table rules-numeric-table" : block.headers[locale].length > 2 ? "rules-wide-table" : ""}><thead><tr>{block.headers[locale].map((heading, j) => <th key={j} scope="col">{heading}</th>)}</tr></thead><tbody>{block.rows[locale].map((row, j) => <tr key={j}>{row.map((cell, k) => k === 0 ? <th key={k} scope="row"><Inline text={cell}/></th> : <td key={k}><Inline text={cell}/></td>)}</tr>)}</tbody></table></div>;
    return null;
  })}</>;
}
export default function Rules({ page = false, theme = "light" }: { page?: boolean; theme?: "light" | "dark" }) {
  const { t, language } = useI18n(), locale = language === "zh" ? 0 : 1;
  return <article className="public-rules" lang={language === "zh" ? "zh-CN" : "en"}>
    {!page && <p className="rules-updated">{t("更新日期：", "Updated: ")}<time dateTime={rulesUpdated}>{t("2026 年 11 月 3 日", "November 3, 2026")}</time></p>}
    <div className="rules-introduction"><Blocks blocks={rulesIntro} locale={locale} label={t("关键规则", "Key rules")}/></div>
    {!page && <details className="rules-index"><summary>{t("目录", "Contents")}<ChevronDown size={16}/></summary><nav aria-label={t("规则目录", "Rules contents")}>{ruleSections.map((section, i) => <button key={i} type="button" onClick={event => event.currentTarget.closest(".public-rules")?.querySelector(`#rule-section-${i + 1}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>{i + 1}. {section.title[locale]}</button>)}</nav></details>}
    {ruleSections.map((section, i) => { const Heading = page ? "h2" : "h3"; const kind = i === 0 ? "confirm" : i === 3 ? "external-fees" : i === 5 ? "fees" : i === 6 ? "deadline" : undefined; return <section id={`rule-section-${i + 1}`} key={i} aria-labelledby={`rule-title-${i + 1}`}><Heading id={`rule-title-${i + 1}`}>{i + 1} {section.title[locale]}</Heading><Blocks blocks={section.blocks} locale={locale} label={section.title[locale]} page={page}/>{page && kind && <Suspense fallback={<div className="rule-story-placeholder"/>}><RuleStory kind={kind} theme={theme}/></Suspense>}</section>; })}
  </article>;
}
