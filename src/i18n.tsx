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
        invalidXUsername: ["请输入有效的 X 账号（1–15 位字母、数字或下划线）。", "Enter a valid X username (1–15 letters, digits or underscores)."],
        xLookupNotConfigured: ["X 账号查询服务尚未配置。", "X user lookup is not configured."],
        xUserNotFound: ["未找到这个 X 账号。", "X account not found."],
        xLookupRateLimited: ["查询过于频繁，请稍后重试。", "Too many lookups. Try again later."],
        xLookupNetworkError: ["服务器无法连接 X，请检查后端网络或代理。", "The server cannot reach X. Check its network or proxy."],
        xLookupCredentials: ["X 查询凭证无效，请检查服务端 Bearer Token。", "X lookup credentials are invalid. Check the server Bearer Token."],
        xLookupForbidden: ["X API 拒绝访问，请检查应用接口权限。", "X API access denied. Check the app's API permissions."],
        xLookupCredits: ["X API 额度不足，请检查开发者账户余额。", "X API credits are insufficient. Check the developer account balance."],
        xLookupUnavailable: ["X 账号查询暂不可用，请稍后重试。", "X lookup is unavailable. Try again later."],
        resolveX: ["无法解析此 X 账号，请检查后重试。", "We could not resolve this X account. Check it and try again."],
        missing: ["未找到代币，请返回列表。", "Token not found. Return to Discover."],
        offline: ["网络已断开，恢复连接后重试。", "You are offline. Reconnect and try again."],
        storage: ["无法保存本次操作，请检查浏览器存储后重试。", "Could not save this action. Check browser storage and retry."],
        conflict: ["账户数据已更新，请重新确认。", "Account data changed. Review and confirm again."],
        canceled: ["操作已取消。", "Action canceled."],
        projectX: ["请输入有效的项目 X 链接。", "Enter a valid project X link."],
        projectTelegram: ["请输入有效的 Telegram 链接。", "Enter a valid Telegram link."],
        projectWebsite: ["请输入有效的网站链接。", "Enter a valid website link."],
        authNotConfigured: ["登录服务尚未配置。", "The login service is not configured."],
        authUnavailable: ["登录服务暂不可用，请稍后重试。", "The login service is unavailable. Try again."],
        apiUnavailable: ["账户服务暂不可用，请稍后重试。", "Account services are unavailable. Try again."],
        loginRequired: ["请先使用当前钱包签名登录。", "Sign in with the current wallet first."],
        reauthRequired: ["请重新签名验证钱包后操作。", "Verify your wallet again before continuing."],
        accountChanged: ["钱包已切换，请使用当前钱包重新登录。", "Your wallet changed. Sign in with the current wallet."],
        authBusy: ["正在验证钱包，请稍候。", "Wallet verification is in progress."],
        invalidNonce: ["登录请求已过期或已使用，请重新签名。", "The login request expired or was used. Sign again."],
        invalidSignature: ["钱包签名验证失败，请重试。", "Wallet signature verification failed. Try again."],
        loginFailed: ["签名登录未完成，请重试。", "Wallet sign-in did not complete. Try again."],
        xNotConfigured: ["X 授权尚未配置，请在服务端填写 X_CLIENT_ID 和 X_CLIENT_SECRET。", "X authorization is not configured on the server."],
        popupBlocked: ["授权小窗被浏览器拦截，请允许弹出窗口后重试。", "The authorization popup was blocked. Allow popups and try again."],
        xLinkFailed: ["X 授权绑定未完成，请重新尝试。", "X authorization did not complete. Try again."],
        invalidOAuthState: ["X 授权请求已失效，请重新绑定。", "The X authorization request expired. Start again."],
        xAlreadyBound: ["此 X 账号已绑定其他钱包，请先通过原绑定钱包管理账号。", "This X account is linked to another wallet. Manage it through that wallet first."],
        walletAlreadyBound: ["当前钱包已绑定另一个 X 账号，请先解除原关联。", "This wallet is linked to another X account. Unlink it first."],
        rateLimited: ["操作过于频繁，请稍后重试。", "Too many requests. Try again shortly."],
        unexpected: ["操作未完成，请重试。", "The action did not complete. Try again."],
      };
      return ctx.t(...(messages[code] || messages.unexpected));
    },
  };
}
