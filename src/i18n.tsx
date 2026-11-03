import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
export type Language = "zh" | "en";
function initialLanguage(): Language {
  try { return localStorage.getItem("stands-language") === "en" ? "en" : "zh"; } catch { return "zh"; }
}
const Context = createContext<{
  language: Language; setLanguage: (lang: Language) => void; t: (zh: string, en: string) => string;
}>({ language: "zh", setLanguage: () => {}, t: zh => zh });
export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    document.title = language === "zh" ? "Stands — 为你相信的人站台" : "Stands — Stand for something";
    try { localStorage.setItem("stands-language", language); } catch {}
  }, [language]);
  return <Context.Provider value={{ language, setLanguage, t: (zh, en) => language === "zh" ? zh : en }}>{children}</Context.Provider>;
}
export function useI18n() {
  const ctx = useContext(Context);
  const locale = ctx.language === "zh" ? "zh-CN" : "en-US";
  return { ...ctx,
    n: (value: number, decimals = 2) => value.toLocaleString(locale, { maximumFractionDigits: decimals, minimumFractionDigits: decimals }),
    compact: (value: number) => Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 }).format(value),
    date: (at: number) => new Date(at).toLocaleString(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }),
    relative: (at: number, now = Date.now()) => {
      const mins = Math.max(0, Math.floor((now - at) / 60000));
      return mins < 1 ? ctx.t("刚刚", "Just now") : mins < 60 ? ctx.t(mins + " 分钟前", mins + "m ago") :
        mins < 1440 ? ctx.t(Math.floor(mins / 60) + " 小时前", Math.floor(mins / 60) + "h ago") :
        ctx.t(Math.floor(mins / 1440) + " 天前", Math.floor(mins / 1440) + "d ago");
    },
    remaining: (end: number, now = Date.now()) => {
      const sec = Math.max(0, Math.ceil((end - now) / 1000));
      return sec < 60 ? sec + "s" : sec < 3600 ? Math.floor(sec / 60) + "m " + sec % 60 + "s" :
        sec < 86400 ? Math.floor(sec / 3600) + "h " + Math.floor(sec % 3600 / 60) + "m" :
        Math.floor(sec / 86400) + "d " + Math.floor(sec % 86400 / 3600) + "h";
    },
    error: (code: string) => {
      const messages: Record<string, [string, string]> = {
        amount: ["请输入有效金额。", "Enter a valid amount."],
        slippage: ["滑点范围为 0.1%–50%。", "Slippage must be between 0.1% and 50%."],
        balance: ["HYPE 余额不足，请预留 Gas。", "Insufficient HYPE. Leave enough for gas."],
        holding: ["代币余额不足。", "Insufficient token balance."],
        gas: ["HYPE 不足以支付 Gas。", "Not enough HYPE for gas."],
        liquidity: ["流动性不足，请减少金额。", "Insufficient liquidity. Try a smaller amount."],
        quoteChanged: ["报价已变化，请检查后重新确认。", "The quote changed. Review it and try again."],
        openingCap: ["开盘前 60 秒累计买入上限为 10,000,000 枚。", "Buys are capped at 10,000,000 tokens per wallet during the first 60 seconds."],
        identity: ["X 账号与指定对象不匹配。", "This X account does not match the invitee."],
        walletAddress: ["请输入有效的 EVM 钱包地址。", "Enter a valid EVM wallet address."],
        consent: ["请先确认站台规则。", "Accept the endorsement terms first."],
        alreadyEndorsed: ["这个代币已完成站台。", "This token has already been endorsed."],
        nothing: ["没有可领取的收入。", "There is no income to withdraw."],
        fields: ["请填写名称和 1–12 位字母或数字简称。", "Enter a name and a 1–12 character alphanumeric symbol."],
        tax: ["买卖费率需为 1%–10% 的整数。", "Buy and sell fees must be whole percentages from 1% to 10%."],
        resolveX: ["无法解析此 X 账号，请检查后重试。", "We could not resolve this X account. Check it and try again."],
        missing: ["未找到代币，请返回列表。", "Token not found. Return to Discover."],
        offline: ["网络已断开，恢复连接后重试。", "You are offline. Reconnect and try again."],
        storage: ["无法保存本次操作，请检查浏览器存储后重试。", "Could not save this action. Check browser storage and retry."],
        conflict: ["账户数据已更新，请重新确认。", "Account data changed. Review and confirm again."],
        canceled: ["操作已取消。", "Action canceled."],
        projectX: ["请输入有效的项目 X 链接。", "Enter a valid project X link."],
        projectTelegram: ["请输入有效的 Telegram 链接。", "Enter a valid Telegram link."],
        projectWebsite: ["请输入有效的网站链接。", "Enter a valid website link."],
        unexpected: ["操作未完成，请重试。", "The action did not complete. Try again."],
      };
      return ctx.t(...(messages[code] || messages.unexpected));
    },
  };
}
