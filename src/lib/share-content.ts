import { formatCompactNumber, formatBigNumberDown, type BigNumber } from "./number";
import { deadline, isPlatformToken, status, type Identity, type Token } from './domain';
import { HYPE_USD, marketCapUsd, tokenChange, usdCompact } from './market';
import { assetValuation, type MarketAsset } from './market-catalog';
export type ShareIntent = 'market' | 'endorsement';
export type ShareContent = {
  id: string; name: string; symbol: string; source: string; art: string; color: string; image?: string;
  kind: ShareIntent; verified: boolean; state: 'self' | 'pending' | 'endorsed' | 'expired' | 'external';
  valuation: 'MC' | 'FDV'; valuationUsd: number | null; change24h: number | null;
  target?: Identity; reward: number | null; deadline: number | null;
};
const nonnegative = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export function tokenShareContent(token: Token, now: number, intent: ShareIntent = 'market', known = true, marketKnown = true, hypeUsd: BigNumber.Value = HYPE_USD): ShareContent {
  const state = status(token, now);
  const platform = isPlatformToken(token);
  const kind = intent === 'endorsement' && token.mode === 'invite' && token.target ? 'endorsement' : 'market';
  return { id: token.id, name: token.name, symbol: token.symbol, source: 'Stands', art: token.art, color: token.color, image: token.image || (platform ? '/assets/logo.png' : undefined),
    kind, state, verified: token.mode === 'invite' && state === 'endorsed', target: token.target,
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
  if (content.kind === 'market') return project + ' · ' + content.source + '\n' + (content.valuation === 'FDV' ? 'FDV' : zh ? '市值' : 'Market cap') + ' ' + shareValue(content.valuationUsd) + ' · 24h ' + shareChange(content.change24h) + '\n' + link;
  if (content.state === 'endorsed') return tag + (zh ? ' 已为 ' + project + ' 确认站台。' : ' has endorsed ' + project + '.') + '\n' + (zh ? '累计奖励 ' : 'Cumulative rewards ') + shareReward(content.reward, language) + (zh ? ' HYPE，未来交易手续费份额 45%。' : ' HYPE. Future trading-fee share: 45%.') + '\n' + link;
  if (content.state === 'expired') return tag + (zh ? '，' + project + ' 的站台邀请仍然有效。' : ', your invitation to endorse ' + project + ' is still open.') + '\n' + (zh ? '确认后获得未来交易手续费份额 45%。' : 'Confirm to earn 45% of future trading fees.') + '\n' + link;
  return tag + (zh ? '，你的站台邀请到了。' : ', your Stands invitation is here.') + '\n' + project + (zh ? ' 当前有 ' : ' currently has ') + shareReward(content.reward, language) + (zh ? ' HYPE 待认领奖励。' : ' HYPE in unclaimed rewards.') + '\n' + (zh ? '请在 ' : 'Confirm your endorsement and claim by ') + shareDeadline(content.deadline, language) + (zh ? ' 前确认站台并认领。' : '.') + '\n' + link;
}
