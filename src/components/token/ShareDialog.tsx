import { useHypePrice } from "../../hooks/useHypePrice";
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useI18n } from '../../hooks/useI18n';
import { useProduct } from '../../hooks/useProduct';
import { isPlatformToken, status, type Token } from '../../lib/domain';
import { assetShareContent, shareCopy, tokenShareContent, type ShareIntent } from '../../lib/share-content';
import type { MarketAsset } from '../../lib/market-catalog';
import { routePath } from '../../app/routes';
import { Tray } from '../ui/Tray';
import { XMark } from '../ui/XMark';
import SharePoster from './SharePoster';
import './share.css';
import {SHARE_PREVIEW_VERSION} from '../../../shared/share-preview';
type Props = { close: () => void; sourceRole?: 'creator' | 'endorser' | 'community'; intent?: ShareIntent } & ({ token: Token; asset?: never } | { asset: MarketAsset; token?: never });
export default function ShareDialog({ token, asset, close, sourceRole, intent = 'market' }: Props) {
  const { hypeUsd } = useHypePrice();
  const { t, language } = useI18n(), { store, now, update, address, live, serviceError, storageError } = useProduct();
  const state = token ? status(token, now) : 'external', known = !storageError && (!live || !serviceError);
  const content = useMemo(() => token ? tokenShareContent(token, now, intent, known, known && (!live || !!token.onchain?.market), hypeUsd) : assetShareContent(asset!, known), [token, asset, state, intent, known, live, hypeUsd]);
  const role = sourceRole || (token?.creator.toLowerCase() === address.toLowerCase() ? 'creator' : store.identity?.id === token?.target?.id && state === 'endorsed' ? 'endorser' : 'community');
  const [previewId]=useState(()=>SHARE_PREVIEW_VERSION+'-'+Date.now());
  const source = token ? role === 'endorser' && store.identity?.id === token.target?.id ? `endorser-${store.identity!.id}-${token.id}` : `${role}-${token.id}` : undefined;
  const params = new URLSearchParams();
  if (source) params.set('ref', source);
  params.set('share',content.kind);
  if (asset) params.set('from', 'markets');
  if (asset) params.set('source', asset.source.toLowerCase());
  params.set('lang', language);
  params.set('preview',previewId);
  const link = 'https://stands.social' + (token && isPlatformToken(token)
    ? routePath('platform', null, params)
    : routePath('detail', token?.address || asset!.address, params));
  const generatedDraft = shareCopy(content, link, language);
  const [draft, setDraft] = useState(generatedDraft), [copied, setCopied] = useState(false), [copyFailed, setCopyFailed] = useState(false);
  // Preserve edits between renders, but refresh when the token, language, or shared facts change.
  useEffect(() => { setDraft(generatedDraft); }, [generatedDraft]);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(timer); }, [copied]);
  function record() {
    if (live || !token) return;
    try { update(s => ({ ...s, events: [...s.events, { id: crypto.randomUUID(), name: 'share' as const, tokenId: token.id, source, at: Date.now() }].slice(-500) })); } catch {}
  }
  const title = content.kind === 'market' ? t('分享代币行情', 'Share token market') : state === 'endorsed' ? t('分享站台公告', 'Share endorsement') : t('分享站台邀请', 'Share invitation');
  return <Tray title={title} onClose={close} className="share-dialog">
    <SharePoster content={content}/>
    <label className="dialog-label share-editor">{t('分享文案', 'Post draft')}<textarea rows={5} value={draft} onChange={e => setDraft(e.target.value)}/></label>
    <div className="share-actions"><button type="button" className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setCopyFailed(false); record(); } catch { setCopied(false); setCopyFailed(true); } }}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? t('已复制', 'Copied') : t('复制链接', 'Copy link')}</button><a className="primary" href={'https://x.com/intent/tweet?text=' + encodeURIComponent(draft)} target="_blank" rel="noopener noreferrer" onClick={record}><XMark size={16}/>{t('发布到 X', 'Post on X')}</a></div>
    {copyFailed && <p className="field-error" role="alert">{t('请长按下方链接复制。', 'Select the link below to copy it.')}</p>}<input className="share-url" aria-label={t('分享链接', 'Share link')} readOnly value={link} onFocus={e => e.currentTarget.select()}/>
  </Tray>;
}
