import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { ruleSections, rulesUpdated } from "./content";
import Rules from "./Rules";
import "./rules-page.css";
export default function RulesPage({ theme, onBack }: { theme: "light" | "dark"; onBack: () => void }) {
  const { t, language } = useI18n(), locale = language === "zh" ? 0 : 1;
  const [active, setActive] = useState(1), menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { for (const entry of entries) if (entry.isIntersecting) setActive(Number(entry.target.id.replace("rule-section-", ""))); }, { rootMargin: "-175px 0px -60% 0px" });
    document.querySelectorAll(".rules-page .public-rules>section").forEach(element => observer.observe(element));
    const outside = (event: PointerEvent) => { if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && menu.current?.open) { menu.current.open = false; menu.current.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { observer.disconnect(); document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, []);
  function jump(section: number) {
    setActive(section); if (menu.current) menu.current.open = false;
    document.getElementById("rule-section-" + section)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  }
  const contents = <nav aria-label={t("规则目录", "Rules contents")}>{ruleSections.map((section, i) => <button type="button" key={i} aria-current={active === i + 1 ? "location" : undefined} onClick={() => jump(i + 1)}><span>{i + 1}</span>{section.title[locale]}</button>)}</nav>;
  return <div className="rules-page">
    <header className="rules-page-header"><button className="icon-button rules-back" type="button" onClick={onBack} aria-label={t("返回上一页", "Back to previous page")}><ArrowLeft size={18}/></button><div><h1>{t("玩法规则", "How it works")}</h1><p className="rules-updated">{t("更新日期：", "Updated: ")}<time dateTime={rulesUpdated}>{t("2026 年 11 月 3 日", "November 3, 2026")}</time></p></div><details ref={menu} className="rules-mobile-contents"><summary>{t("目录", "Contents")}<ChevronDown size={15}/></summary>{contents}</details></header>
    <div className="rules-reading-layout"><aside className="rules-toc"><span>{t("本页内容", "On this page")}</span>{contents}</aside><Rules page theme={theme}/></div>
  </div>;
}
