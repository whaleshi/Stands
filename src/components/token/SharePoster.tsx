import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Artwork } from "../ui/icons";
import { useI18n } from "../../hooks/useI18n";
import { status, type Token } from "../../lib/domain";
import type { MarketAsset } from "../../lib/market-catalog";
function loadImage(src: string) { return new Promise<HTMLImageElement>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; }); }
export default function SharePoster({ token, now, asset }: { token: Token; now: number; asset?: never } | { asset: MarketAsset; token?: never; now?: never }) {
  const { t, n, language } = useI18n(), canvas = useRef<HTMLCanvasElement>(null), art = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  const object = asset || token;
  const state = asset ? "external" : status(token!, now!);
  useEffect(() => {
    let stopped = false; setReady(false); setFailed(false);
    async function paint() {
      await document.fonts.ready;
      const logo = await loadImage("/assets/logo.png");
      let tokenImage = logo;
      try {
        if (object.image) tokenImage = await loadImage(object.image);
        else if (object.art !== "brand") {
          const svg = art.current?.querySelector("svg")?.cloneNode(true) as SVGElement | undefined;
          if (svg) { svg.setAttribute("xmlns", "http://www.w3.org/2000/svg"); tokenImage = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg))); }
        }
      } catch { tokenImage = logo; }
      if (stopped || !canvas.current) return;
      const ctx = canvas.current.getContext("2d"); if (!ctx) throw new Error("canvas");
      ctx.clearRect(0, 0, 1200, 630); ctx.fillStyle = "#080808"; ctx.fillRect(0, 0, 1200, 630);
      const font = (size: number, weight = 500) => { ctx.font = `${weight} ${size}px "Manrope Variable", "PingFang SC", "Microsoft YaHei", sans-serif`; };
      const text = (value: string, x: number, y: number, max = 1072) => { let shown = value; while (ctx.measureText(shown).width > max && shown.length > 1) shown = shown.slice(0, -1); if (shown !== value) shown = shown.slice(0, -1) + "…"; ctx.fillText(shown, x, y); };
      ctx.drawImage(logo, 58, 44, 44, 44); ctx.fillStyle = "#fff"; font(29, 700); text("stands.social", 116, 76);
      ctx.fillStyle = "#b6b6b9"; font(22); ctx.textAlign = "right"; ctx.fillText("Elysium", 1136, 74); ctx.textAlign = "left";
      ctx.save(); ctx.beginPath(); ctx.roundRect(64, 148, 132, 132, 32); ctx.clip(); ctx.drawImage(tokenImage, 64, 148, 132, 132); ctx.restore();
      ctx.fillStyle = "#fff"; font(51, 750); text(object.name, 224, 209, 900);
      ctx.fillStyle = "#a6a6ab"; font(29, 450); text("$" + object.symbol, 224, 259, 900);
      const person = asset ? asset.source + " · Elysium" : token!.target ? "@" + token!.target.handle : token!.creatorName;
      ctx.fillStyle = "#fff"; font(29, 550); text(person, 64, 350, 1040);
      if (state === "endorsed") {
        const x = 64 + Math.min(ctx.measureText(person).width, 1040) + 24;
        ctx.save(); ctx.translate(x, 326); ctx.scale(1.25, 1.25); ctx.fillStyle = "#1d9bf0";
        ctx.fill(new Path2D("M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"));
        ctx.beginPath(); ctx.moveTo(7, 12); ctx.lineTo(10.5, 15.5); ctx.lineTo(17, 8.5); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = "#fff"; font(48, 750);
      text(asset ? t("在 Stands 查看行情", "Track on Stands") : state === "self" ? t("已在 Stands 发行", "Launched on Stands") : state === "endorsed" ? t("站台份额已认领", "Endorsement share claimed") : state === "expired" ? t("站台邀请仍然有效", "Your invitation is still open") : t("站台邀请，等你认领", "An invitation. A share to claim."), 64, 433);
      ctx.fillStyle = "#aaaab0"; font(27, 450);
      text(asset ? asset.address : state === "pending" ? n(token!.ledger.pending, 4) + " HYPE · " + t("待认领奖励", "Unclaimed reward") : state === "expired" ? t("确认后获得未来手续费的 45%", "Confirm to earn 45% of future fees") : state === "endorsed" ? t("已公开站台 · 支持由本人确认", "Publicly endorsed by the invitee") : t("自主发行 · 自由交易", "Self-launched · Open to trade"), 64, 488);
      ctx.fillStyle = "#75757b"; font(23, 450); text("Stand for something.", 64, 577);
      setReady(true);
    }
    paint().catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; };
  }, [token, asset, state, language]);
  return <div className="share-poster"><div ref={art} hidden aria-hidden="true"><Artwork kind={object.art} color={object.color} image={object.image}/></div><canvas ref={canvas} width={1200} height={630} role="img" aria-label={asset ? t("1200 × 630 行情分享卡", "1200 × 630 market share card") : t("1200 × 630 站台分享卡", "1200 × 630 Stands share card")}/><div className="share-poster-tools"><span>1200 × 630</span><button type="button" className="text-button" disabled={!ready} onClick={() => { const a = document.createElement("a"); a.download = "stands-" + object.symbol + "-1200x630.png"; a.href = canvas.current!.toDataURL("image/png"); a.click(); }}><Download size={14}/>{t("保存图片", "Save image")}</button></div>{failed && <p className="field-error" role="alert">{t("图片未能生成，请重试。", "Could not create the image. Please try again.")}</p>}</div>;
}
