import type { Locale } from "./locale";
import { BUYER_CASHBACK_BPS, DAY, TERM, raw, tillNumber } from "./market";
import { COLLECTION_SIZE, editionOf } from "./rarity";

export const tillShareSize = { width: 1200, height: 630 };
const shareLanguageQuery = (locale: Locale) => locale === "zh" ? "?lang=zh" : "";
export const tillSharePath = (id: number, locale: Locale) => `/m/${id}${shareLanguageQuery(locale)}`;
export function tillShareImagePath(id: number, locale: Locale, referralMinimum?: bigint) {
  const params = new URLSearchParams(shareLanguageQuery(locale));
  if (referralMinimum !== undefined) params.set("v", raw(referralMinimum));
  const query = params.toString();
  return `/m/${id}/share-card${query ? "?" + query : ""}`;
}

export const cashbackPercent = `${Number(BUYER_CASHBACK_BPS) / 100}%`;
export const attributionDays = TERM / DAY;

const receiptCopy = {
  en: {
    title: "Till",
    cashback: `${cashbackPercent} cashback`,
    cashbackNote: "In HYPE on attributed ECHO buys",
    window: `${attributionDays} days`,
    windowLabel: "Attribution window",
    minimumLabel: "Minimum first buy",
  },
  zh: {
    title: "机器",
    cashback: `${cashbackPercent} 返现`,
    cashbackNote: "归属买入 ECHO 可获 HYPE 返现",
    window: `${attributionDays} 天`,
    windowLabel: "归属有效期",
    minimumLabel: "首单门槛",
  },
};

export function tillShareLocale(value: string | string[] | null | undefined): Locale {
  return (Array.isArray(value) ? value[0] : value) === "zh" ? "zh" : "en";
}

export function tillShareContent(id: number, locale: Locale, referralMinimum?: bigint) {
  const edition = editionOf(id);
  const index = locale === "zh" ? 1 : 0;
  const copy = receiptCopy[locale];
  const title = `${copy.title} ${tillNumber(id)}`;
  const editionName = edition.name[index];
  const rarityName = edition.rarity[index];
  const separator = locale === "zh" ? "。" : ". ";
  const minimumFirstBuy = referralMinimum === undefined ? undefined : `${raw(referralMinimum)} HYPE`;
  const description = locale === "zh"
    ? `归属首单和复购都有 ${cashbackPercent} HYPE 返现。首笔符合条件的买入${minimumFirstBuy ? `满 ${minimumFirstBuy}（扣费前），` : ""}开启 ${attributionDays} 天归属。`
    : `Buyers get ${cashbackPercent} HYPE cashback on attributed first and repeat buys. A qualifying first buy${minimumFirstBuy ? ` of at least ${minimumFirstBuy} before fees` : ""} starts the ${attributionDays}-day window.`;

  return {
    ...copy,
    title,
    description,
    minimumFirstBuy,
    editionName,
    rarityName,
    photo: edition.image,
    alt: `Echotill · ${title} · ${editionName} · ${rarityName}${separator}${description}`,
  };
}

export function parseTillId(segment: string) {
  const id = /^\d{1,4}$/.test(segment) ? Number(segment) : 0;
  return id >= 1 && id <= COLLECTION_SIZE ? id : 0;
}
