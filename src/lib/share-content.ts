import { formatCompactNumber, formatBigNumberDown, type BigNumber } from "./number";
import { deadline, isPlatformToken, status, type Identity, type Token } from './domain';
import { HYPE_USD, marketCapUsd, tokenChange, usdCompact } from './market';
import {assetValuation} from './asset-valuation';
import type {MarketAsset} from './market-catalog';
export type ShareIntent = 'market' | 'endorsement';
export type ShareContent = {
  id: string; name: string; symbol: string; source: string; art: string; color: string; image?: string;
  kind: ShareIntent; verified: boolean; platformToken?:boolean; state: 'self' | 'pending' | 'endorsed' | 'expired' | 'external';
  valuation: 'MC' | 'FDV'; valuationUsd: number | null; change24h: number | null;
  target?: Identity; reward: number | null; deadline: number | null;
};
const nonnegative = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export function tokenShareContent(token: Token, now: number, intent: ShareIntent = 'market', known = true, marketKnown = true, hypeUsd: BigNumber.Value = HYPE_USD): ShareContent {
  const state = status(token, now);
  const platform = isPlatformToken(token);
  const kind = intent === 'endorsement' && token.mode === 'invite' && token.target ? 'endorsement' : 'market';
  return { id: token.id, name: token.name, symbol: platform ? token.symbol.toUpperCase() : token.symbol, source: 'Stands', art: token.art, color: token.color, image: token.image || (platform ? '/assets/logo.png' : undefined),
    kind, state, platformToken:platform, verified: token.mode === 'invite' && state === 'endorsed', target: token.target,
    valuation: platform ? 'FDV' : 'MC', valuationUsd: marketKnown ? nonnegative(marketCapUsd(token, hypeUsd)) : null,
    change24h: marketKnown && Number.isFinite(tokenChange(token)) ? tokenChange(token) : null,
    // recipient is cumulative earned income; withdrawals do NOT reduce it.
    reward: !known ? null : state === 'endorsed' ? nonnegative(token.ledger.recipient) : state === 'pending' ? nonnegative(token.ledger.pending) : null,
    deadline: Number.isFinite(deadline(token)) ? deadline(token) : null };
}
export function assetShareContent(asset: MarketAsset, known = true): ShareContent {
  return { id: asset.id, name: asset.name, symbol: asset.symbol, source: asset.source, art: asset.art, color: asset.color, image: asset.image,
    kind: 'market', state: 'external', verified: false, valuation: asset.valuation,
    valuationUsd: known && nonnegative(asset.priceUsd) !== null ? nonnegative(assetValuation(asset)) : null,
    change24h: known && Number.isFinite(asset.windows['24'].change) ? asset.windows['24'].change : null,
    reward: null, deadline: null };
}
export const shareValue = (value: number | null) => value === null ? '—' : usdCompact(value);
export const shareChange = (value: number | null) => value === null ? '—' : (value > 0 ? '+' : '') + formatBigNumberDown(value, 2) + '%';
export const shareReward = (value: number | null, language: 'zh' | 'en') => value === null ? '—' : formatCompactNumber(value);
export const shareDeadline = (value: number | null, language: 'zh' | 'en') => value === null ? '—' : new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-US', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(value) + ' UTC+8';
export function shareCopy(content: ShareContent, link: string, language: 'zh' | 'en') {
  const zh = language === 'zh', project = content.name + ' $' + content.symbol, tag = '@' + content.target?.handle;
  if (content.kind === 'market' && content.platformToken) return zh
    ? '👀 谁值得你发一个币，为他站台？\n\n在 Stands，把支持做成代币，让被支持的人亲自回应。\n平台手续费的一部分，用于回购并销毁 $STANDS。\n\n来看看，大家正在为谁站台。\n' + link
    : '👀 Who would you create a token for?\n\nOn Stands, turn support into a token and invite them to endorse it.\nPart of the platform’s trading fees buys back and burns $STANDS.\n\nSee who people are standing behind.\n' + link;
  if (content.kind === 'market') return zh
    ? project + '，你会为它站台吗？\n看走势，看最新成交，也看看谁在参与。\n' + link
    : project + ' — would you stand behind it?\nExplore the chart, the latest trades, and who’s taking part.\n' + link;
  if (content.state === 'endorsed') return zh
    ? '$' + content.symbol + '，等到本人了。\n' + tag + ' 已确认站台，回应了这份支持。\n' + link
    : '$' + content.symbol + ' — the wait is over.\n' + tag + ' has officially endorsed it, showing up for the people who backed them.\n' + link;
  if (content.state === 'expired') return tag + (zh ? '，' + project + ' 的站台邀请仍然有效。' : ', your invitation to endorse ' + project + ' is still open.') + '\n' + (zh ? '确认后获得未来交易手续费份额 45%。' : 'Confirm to earn 45% of future trading fees.') + '\n' + link;
  return zh
    ? '👋 ' + tag + '，有人把对你的支持，做成了 $' + content.symbol + '。\n\n现在，邀请你亲自站台，认领已累积的手续费奖励。\n' + link
    : '👋 ' + tag + ', someone turned their support for you into $' + content.symbol + '.\n\nYou’re invited to endorse it and claim your accumulated trading fee rewards.\n' + link;
}
