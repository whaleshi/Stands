"use client";

import { useState } from "react";
import Link from "next/link";
import { buyMachine, cancelMachine, listMachine } from "@/lib/chain-actions";
import { MarketError, parseAmount, shortWallet, tillNumber, type Listing } from "@/lib/market";
import { dateLabel, localeTag, type Locale } from "@/lib/locale";
import { editionOf } from "@/lib/rarity";
import { tillShareContent, tillShareImagePath, tillSharePath, tillShareSize } from "@/lib/till-share";
import { useApp } from "./providers";
import { Balance, ConfirmAction, Dialog, EditionBadge } from "./ui";
import { Icon, MorphIcon } from "./icons";

export function ShareTill({ id, onClose }: { id: number; onClose: () => void }) {
  const { t, locale, market } = useApp();
  const [selectedLanguage, setSelectedLanguage] = useState<Locale>();
  const [copyResult, setCopyResult] = useState<{ url: string; copied: boolean }>();
  const cardLocale = selectedLanguage ?? locale;
  const referralMinimum = market?.status.referralMinimum;
  const { alt } = tillShareContent(id, cardLocale, referralMinimum);
  const url = new URL(tillSharePath(id, cardLocale), window.location.origin).toString();
  const copied = copyResult?.url === url && copyResult.copied;
  const copyError = copyResult?.url === url && !copyResult.copied;

  const chooseLanguage = (next: Locale) => {
    setSelectedLanguage(next);
    if (next !== cardLocale) setCopyResult(undefined);
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopyResult({ url, copied: true }); }
    catch { setCopyResult({ url, copied: false }); }
  };

  return (
    <Dialog title={t("Share till ", "分享机器 ") + tillNumber(id)} onClose={onClose}>
      <div className="dialog-form">
        <div className="share-preview-heading">
          <span className="panel-meta">{t("X preview", "X 预览")}</span>
          <div className="segmented" role="group" aria-label={t("Share image language", "分享图语言")}>
            <button type="button" lang="en" aria-label="English" aria-pressed={cardLocale === "en"} onClick={() => chooseLanguage("en")}>EN</button>
            <button type="button" lang="zh-CN" aria-pressed={cardLocale === "zh"} onClick={() => chooseLanguage("zh")}>中文</button>
          </div>
        </div>
        <img
          className="share-card-preview"
          src={tillShareImagePath(id, cardLocale, referralMinimum)}
          {...tillShareSize}
          lang={localeTag(cardLocale)}
          alt={alt}
        />
        <p className="muted">{tillShareContent(id, locale, referralMinimum).description}</p>
        <label className="field-label">{t("Share link", "分享链接")}
          <input readOnly className="field-input share-input" value={url} onFocus={(event) => event.target.select()} />
        </label>
        <button type="button" className="button primary full" onClick={copy}>{copied ? t("Link copied", "链接已复制") : t("Copy link", "复制链接")}{copied ? <MorphIcon name="check" /> : <Icon name="copy" />}</button>
        {copyError && <p className="muted" role="status">{t("Select the link above to copy it manually.", "可选中上方链接并手动复制。")}</p>}
      </div>
    </Dialog>
  );
}

export function ListingEditor({ id, onClose }: { id: number; onClose: () => void }) {
  const { t, send, session, account, notify } = useApp();
  const [price, setPrice] = useState("");
  const [days, setDays] = useState(7);
  return (
    <ConfirmAction title={t("List till ", "挂单机器 ") + tillNumber(id)} label={t("Publish listing", "发布挂单")} onClose={onClose}
      confirm={async () => {
        if (!account || session.mode !== "wallet") throw new MarketError("changed");
        await listMachine(session.address, id, parseAmount(price), days, send);
        notify(t("Till listed.", "机器已挂单。"));
      }}>
      <p>{t("You keep the till until a buyer pays the listed price. The marketplace fee is 0%.", "买家支付挂单价格前，机器仍归你持有。市场手续费为 0%。")}</p>
      <label className="field-label">{t("Price in HYPE", "售价（HYPE）")}<input className="field-input" inputMode="decimal" required value={price} onChange={(event) => setPrice(event.target.value)} placeholder="0.00" /></label>
      <label className="field-label">{t("Listing duration", "挂单有效期")}
        <select className="field-input" value={days} onChange={(event) => setDays(Number(event.target.value))}>
          {[1, 7, 14, 30].map((value) => <option key={value} value={value}>{value} {value === 1 ? t("day", "天") : t("days", "天")}</option>)}
        </select>
      </label>
    </ConfirmAction>
  );
}

export function CancelListing({ id, onClose }: { id: number; onClose: () => void }) {
  const { t, send, session, account, notify } = useApp();
  return <ConfirmAction title={t("Cancel listing", "取消挂单")} label={t("Confirm cancellation", "确认取消")} onClose={onClose}
    confirm={async () => {
      if (!account || session.mode !== "wallet") throw new MarketError("changed");
      await cancelMachine(session.address, id, send);
      notify(t("Listing cancelled.", "挂单已取消。"));
    }}>
    <p>{t("Till ", "机器 ")}{tillNumber(id)}{t(" will be removed from the market.", " 将从市场下架。")}</p>
  </ConfirmAction>;
}

export function BuyTill({ listing, className = "button primary full" }: { listing: Listing; className?: string }) {
  const { t, locale, session, account, setWalletOpen, send, notify } = useApp();
  const [selected, setSelected] = useState<Listing>();
  if (listing.seller === account) {
    return <Link className={className} href="/desk">{t("Manage listing", "管理挂单")}<Icon name="arrow" size={17} /></Link>;
  }
  return (
    <>
      <button className={className} type="button" onClick={() => account ? setSelected(listing) : setWalletOpen(true)}>
        {t("Buy till", "买入机器")}<Icon name="arrow" size={17} />
      </button>
      {selected && (
        <ConfirmAction title={t("Take over till ", "接手机器 ") + tillNumber(selected.id)} label={t("Confirm purchase", "确认购买")}
          onClose={() => setSelected(undefined)} confirm={async () => {
            if (!account || session.mode !== "wallet") throw new MarketError("changed");
            await buyMachine(session.address, selected, send);
            notify(t("Till added to My Tills.", "机器已添加到我的机器。"));
          }}>
          <dl className="quote-summary">
            <div><dt>{t("Rarity", "稀有度")}</dt><dd><EditionBadge edition={editionOf(selected.id)} full /></dd></div>
            <div><dt>{t("Fixed price", "固定售价")}</dt><dd><Balance amount={selected.price} /></dd></div>
            <div><dt>{t("Seller", "卖家")}</dt><dd title={selected.seller}>{shortWallet(selected.seller)}</dd></div>
            <div><dt>{t("Listing expires", "挂单到期")}</dt><dd>{dateLabel(selected.expires, locale, true)}</dd></div>
            <div><dt>{t("Marketplace fee", "市场手续费")}</dt><dd>0 HYPE</dd></div>
          </dl>
          <p>{t("Active attribution stays with this till. The seller keeps all previously earned commissions.", "有效归属随机器转移，原机主保留已产生的佣金。")}</p>
        </ConfirmAction>
      )}
    </>
  );
}
