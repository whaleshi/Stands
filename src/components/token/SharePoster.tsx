import {paintSharePoster} from '../../lib/share-poster';
import { resolveIpfsUri } from '../../lib/ipfs';
import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Artwork } from '../ui/icons';
import { useI18n } from '../../hooks/useI18n';
import { shareChange, shareReward, shareValue, type ShareContent } from '../../lib/share-content';
function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image(); image.crossOrigin = 'anonymous';
    const timer = setTimeout(() => { image.src = ''; reject(new Error('Image timeout')); }, 8000);
    image.onload = () => { clearTimeout(timer); resolve(image); };
    image.onerror = () => { clearTimeout(timer); reject(new Error('Image unavailable')); };
    image.src = src;
  });
}
export default function SharePoster({ content }: { content: ShareContent }) {
  const { t, language } = useI18n(), canvas = useRef<HTMLCanvasElement>(null), art = useRef<HTMLDivElement>(null), person = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false; setReady(false); setFailed(false);
    async function paint() {
      await document.fonts.ready;
      const [logo, brand] = await Promise.all([loadImage('/assets/logo.png'), loadImage('/assets/banner.png').catch(() => null)]);
      async function artwork(src: string | undefined, ref: HTMLDivElement | null, kind = 'brand') {
        if (src) { try { return await loadImage(src); } catch {} }
        if (kind === 'brand') return logo;
        const svg = ref?.querySelector('svg')?.cloneNode(true) as SVGElement | undefined;
        if (svg) {
          svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          svg.setAttribute('width', '120'); svg.setAttribute('height', '120');
          try { return await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))); } catch {}
        }
        return logo;
      }
      const [image, avatar] = await Promise.all([artwork(resolveIpfsUri(content.image), art.current, content.art), content.kind === 'endorsement' ? artwork(content.target?.avatarUrl, person.current, content.target?.art) : Promise.resolve(logo)]);
      if (stopped || !canvas.current) return;
      const ctx = canvas.current.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
      paintSharePoster(ctx as unknown as Parameters<typeof paintSharePoster>[0],
        {logo,brand,image,avatar} as unknown as Parameters<typeof paintSharePoster>[1], content, language,
        value => new Path2D(value) as unknown as ReturnType<Parameters<typeof paintSharePoster>[4]>);
      // Fail before enabling export if a remote image has tainted the canvas.
      canvas.current.toDataURL('image/png'); setReady(true);
    }
    paint().catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; };
  }, [content, language]);
  async function save() {
    try {
      const blob = await new Promise<Blob>((resolve, reject) => canvas.current!.toBlob(value => value ? resolve(value) : reject(new Error('PNG export failed')), 'image/png'));
      const url = URL.createObjectURL(blob), a = document.createElement('a'); a.download = `stands-${content.symbol}-${content.kind}-1200x630.png`; a.href = url; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setFailed(true); }
  }
  const alt = content.kind === 'market' ? content.name + ' $' + content.symbol + ' · ' + (content.valuation === 'FDV' ? 'FDV' : t('市值', 'Market cap')) + ' ' + shareValue(content.valuationUsd) + ' · 24h ' + shareChange(content.change24h) : '@' + content.target!.handle + ' · ' + (content.state === 'expired' ? t('未来交易手续费份额 45%', 'Future trading-fee share: 45%') : (content.state === 'endorsed' ? t('累计奖励 ', 'Cumulative rewards ') : t('待认领奖励 ', 'Unclaimed rewards ')) + shareReward(content.reward, language) + ' HYPE');
  return <div className="share-poster" data-share-kind={content.kind} data-token-key={content.id} data-verified={content.verified} data-share-state={content.state}><div ref={art} hidden aria-hidden="true"><Artwork kind={content.art} color={content.color}/></div>{content.target && <div ref={person} hidden aria-hidden="true"><Artwork kind={content.target.art} color={content.target.color}/></div>}<canvas ref={canvas} width={1200} height={630} role="img" aria-label={alt}/><div className="share-poster-tools"><span>1200 × 630 · PNG</span><button type="button" className="text-button" disabled={!ready} onClick={() => { void save(); }}><Download size={14}/>{t('保存图片', 'Save image')}</button></div>{failed && <p className="field-error" role="alert">{t('图片未能生成或保存，请重试。', 'Could not create or save the image. Please try again.')}</p>}</div>;
}
