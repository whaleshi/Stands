import { formatUnits } from "viem";
import type { Activity, ErrorCode } from "./market";

export type Locale = "en" | "zh";
export type Translate = (english: string, chinese: string) => string;
export const localeTag = (locale: Locale) => locale === "zh" ? "zh-CN" : "en-US";
export const parseLocale = (value: unknown): Locale | undefined => value === "zh" || value === "en" ? value : undefined;
export const homePath = (locale: Locale) => locale === "zh" ? "/?lang=zh" : "/";

export function formatMoney(amount: bigint, locale: Locale, maximum = 4) {
  const value = Number(formatUnits(amount, 18));
  if (value > 0 && value < 10 ** -maximum) return "<" + (10 ** -maximum).toFixed(maximum);
  return new Intl.NumberFormat(localeTag(locale), { maximumFractionDigits: maximum }).format(value);
}

export function formatCount(value: number, locale: Locale) {
  return new Intl.NumberFormat(localeTag(locale)).format(value);
}

export function dateLabel(seconds: number, locale: Locale, includeTime = false) {
  if (!seconds) return "–";
  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "UTC", month: "short", day: "numeric", ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(seconds * 1000);
}

export function timeLabel(seconds: number, locale: Locale) {
  return new Intl.DateTimeFormat(localeTag(locale), { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(seconds * 1000);
}

export function marketError(code: ErrorCode, t: Translate) {
  const labels: Record<ErrorCode, [string, string]> = {
    amount: ["Enter a valid positive amount.", "请输入有效的正数金额。"],
    depth: ["This amount exceeds the pool’s available depth.", "此金额超出交易池可用深度。"],
    funds: ["The wallet has insufficient balance.", "钱包余额不足。"],
    changed: ["Price or attribution changed. Review the refreshed quote.", "价格或归属已变化，请查看刷新后的报价。"],
    expired: ["The quote expired. Review a fresh quote.", "报价已过期，请重新确认。"],
    owner: ["The wallet no longer owns this till.", "当前钱包已不再持有这台机器。"],
    listing: ["This listing changed or is no longer available.", "挂单已变更或失效。"],
    nothing: ["There is no HYPE available to claim.", "暂时没有可领取的 HYPE。"],
    supply: ["All tills have been lit.", "所有机器均已点亮。"],
    replaced: ["The wallet cancelled or replaced this transaction with a different action.", "钱包取消了这笔交易，或替换成了另一项操作。"],
    unconfirmed: ["The transaction could not be verified. Check its status in your wallet before trying again.", "暂未核实交易结果，请先在钱包里查看状态，再决定是否重试。"],
  };
  return t(...labels[code]);
}

export function activityLabel(kind: Activity["kind"], t: Translate) {
  const labels: Record<Activity["kind"], [string, string]> = {
    light: ["Till lit", "点亮机器"],
    claim: ["HYPE claimed", "领取 HYPE"],
    list: ["Till listed", "挂单出售"],
    cancel: ["Listing cancelled", "取消挂单"],
    purchase: ["Till purchased", "买入机器"],
    sale: ["Till sold", "售出机器"],
  };
  return t(...labels[kind]);
}
