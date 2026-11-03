import { useEffect, useState, type ReactNode } from "react";
import { I18nContext as Context, type Language } from "../stores/i18n-context";
function initialLanguage(): Language {
  try { return localStorage.getItem("stands-language") === "en" ? "en" : "zh"; } catch { return "zh"; }
}
export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    document.title = language === "zh" ? "Stands — 为你相信的人站台" : "Stands — Stand for something";
    try { localStorage.setItem("stands-language", language); } catch {}
  }, [language]);
  return <Context.Provider value={{ language, setLanguage, t: (zh, en) => language === "zh" ? zh : en }}>{children}</Context.Provider>;
}
