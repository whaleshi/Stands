import type {SKRSContext2D, Image, Path2D} from '@napi-rs/canvas';
import {shareChange, shareReward, shareValue, type ShareContent} from './share-content';
export type PosterImages = {logo:Image;brand:Image|null;image:Image;avatar:Image};
/** One painter for browser downloads and server-rendered social previews. */
export function paintSharePoster(ctx:SKRSContext2D, assets:PosterImages, content:ShareContent, language:'zh'|'en', makePath:(value:string)=>Path2D) {
  const {logo,brand,image,avatar}=assets;
  const t=(zh:string,en:string)=>language==='zh'?zh:en;
  ctx.clearRect(0, 0, 1200, 630); ctx.save();
  ctx.fillStyle = '#080808'; ctx.fillRect(0, 0, 1200, 630);
  if (brand) {
    ctx.save(); ctx.globalAlpha = .16; ctx.globalCompositeOperation = 'screen';
    const scale = 526 / brand.naturalHeight;
    ctx.drawImage(brand, 0, 0, brand.naturalWidth * scale, 526); ctx.restore();
    const fade = ctx.createLinearGradient(0, 0, 1200, 0);
    fade.addColorStop(0, '#080808'); fade.addColorStop(.38, '#080808'); fade.addColorStop(.72, 'rgba(8,8,8,.35)'); fade.addColorStop(1, 'rgba(8,8,8,0)');
    ctx.fillStyle = fade; ctx.fillRect(0, 0, 1200, 526);
  }
  const font = (size: number, weight = 500) => { ctx.font = `${weight} ${size}px "Manrope Variable", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`; };
  const text = (value: string, x: number, y: number, max: number) => {
    let shown = value; while (ctx.measureText(shown).width > max && shown.length > 1) shown = shown.slice(0, -1);
    if (shown !== value) shown = shown.slice(0, -1) + '…'; ctx.fillText(shown, x, y); return ctx.measureText(shown).width;
  };
  const number = (value: string, x: number, y: number, max: number, size: number, min = 40) => {
    let fitted = size; font(fitted, 750); while (ctx.measureText(value).width > max && fitted > min) font(--fitted, 750);
    return text(value, x, y, max);
  };
  const crop = (img: Image, x: number, y: number, size: number, radius: number) => {
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, size, size, radius); ctx.clip();
    const side = Math.min(img.naturalWidth, img.naturalHeight); ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, x, y, size, size); ctx.restore();
  };
  const verified = (x: number, y: number, size = 34) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(size / 24, size / 24); ctx.fillStyle = '#1d9bf0';
    ctx.fill(makePath('M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z'));
    ctx.beginPath(); ctx.moveTo(7, 12); ctx.lineTo(10.5, 15.5); ctx.lineTo(17, 8.5); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
  };
  const rightValue = (value: string, y: number, max: number, size: number, min = 36) => {
    let fitted = size; font(fitted, 650);
    while (ctx.measureText(value).width > max && fitted > min) font(--fitted, 650);
    ctx.textAlign = 'right'; ctx.fillText(value, 1136, y); ctx.textAlign = 'left';
  };
  if (content.kind === 'market') {
    crop(image, 64, 54, 180, 90);
    if (content.source !== 'Stands') { ctx.fillStyle = '#929299'; font(26); ctx.textAlign = 'right'; ctx.fillText(content.source, 1136, 89); ctx.textAlign = 'left'; }
    if (content.verified) verified(200, 190, 42);
    const symbol = '$' + content.symbol;
    const valuation = shareValue(content.valuationUsd) + ' ' + content.valuation;
    let primarySize = 64; font(primarySize, 650);
    while ((ctx.measureText(symbol).width > 540 || ctx.measureText(valuation).width > 520) && primarySize > 40) font(--primarySize, 650);
    ctx.fillStyle = '#fff'; text(symbol, 64, 420, 540);
    rightValue(valuation, 420, 520, primarySize, primarySize);
    ctx.fillStyle = '#a7a7ad'; font(32); text(content.name, 64, 474, 520);
    const change = shareChange(content.change24h); font(32);
    const changeWidth = ctx.measureText(change).width; const periodWidth = ctx.measureText('24h').width;
    const start = 1136 - changeWidth - 18 - periodWidth;
    ctx.fillStyle = content.change24h === null || content.change24h === 0 ? '#d8d8dc' : content.change24h > 0 ? '#55d59b' : '#ff737c';
    ctx.fillText(change, start, 474); ctx.fillStyle = '#77777f'; ctx.fillText('24h', 1136 - periodWidth, 474);
  } else {
    crop(avatar, 64, 54, 132, 66);
    ctx.fillStyle = '#fff'; font(40, 650); const handleWidth = text('@' + content.target!.handle, 224, 109, 840);
    if (content.verified) verified(224 + handleWidth + 14, 80, 31);
    ctx.fillStyle = '#a7a7ad'; font(30);
    text(content.state === 'endorsed' ? t('已确认站台', 'Endorsement confirmed') : content.state === 'expired' ? t('站台邀请仍然有效', 'Your invitation is still open') : t('你的站台邀请到了', 'Your Stands invitation is here'), 224, 165, 900);
    crop(image, 64, 347, 104, 28);
    const symbol = '$' + content.symbol;
    const reward = content.state === 'expired' ? '45%' : shareReward(content.reward, language) + ' HYPE';
    let primarySize = 54; font(primarySize, 650);
    while ((ctx.measureText(symbol).width > 420 || ctx.measureText(reward).width > 470) && primarySize > 36) font(--primarySize, 650);
    ctx.fillStyle = '#fff'; text(symbol, 192, 398, 420);
    ctx.fillStyle = '#a7a7ad'; font(28); text(content.name, 192, 445, 420);
    ctx.fillStyle = '#fff'; rightValue(reward, 398, 470, primarySize, primarySize);
    ctx.fillStyle = '#a7a7ad'; ctx.textAlign = 'right'; font(28); ctx.fillText(content.state === 'expired' ? t('未来交易手续费份额', 'Future trading-fee share') : content.state === 'endorsed' ? t('累计奖励', 'Cumulative rewards') : t('待认领奖励', 'Unclaimed rewards'), 1136, 445); ctx.textAlign = 'left';
    if (content.state === 'expired') {
      ctx.fillStyle = '#8c8c94'; font(24);
      text(t('确认站台后，开始获得未来份额', 'Confirm your endorsement to earn future rewards'), 64, 512, 1072);
    }
  }
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 526, 1200, 104);
  crop(logo, 56, 548, 60, 14);
  ctx.fillStyle = '#080808'; font(34, 650); ctx.textAlign = 'right'; ctx.fillText('stands.social', 1136, 591); ctx.textAlign = 'left';
  ctx.restore();
}
