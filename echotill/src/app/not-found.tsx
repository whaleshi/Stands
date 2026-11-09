"use client";

import Link from "next/link";
import { useApp } from "@/components/providers";
import { Empty } from "@/components/ui";
import { Icon } from "@/components/icons";

export default function NotFound() {
  const { t } = useApp();
  return <main id="main" className="page-width app-page">
    <h1>{t("Page unavailable", "页面不可用")}</h1>
    <div className="panel"><Empty title={t("Find your way back", "返回 Echotill")} detail={t("Open the market to find a till, or return to the homepage.", "打开市场查找机器，或返回首页。")}><Link className="button primary" href="/">{t("Go home", "返回首页")}<Icon name="arrow" /></Link></Empty></div>
  </main>;
}
