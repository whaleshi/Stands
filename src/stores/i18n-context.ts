import { createContext } from "react";
export type Language = "zh" | "en";
export const I18nContext = createContext<{
  language: Language; setLanguage: (lang: Language) => void; t: (zh: string, en: string) => string;
}>({ language: "zh", setLanguage: () => {}, t: zh => zh });
