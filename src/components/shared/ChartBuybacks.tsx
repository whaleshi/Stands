import { Flame } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { runtime } from '../../config/runtime';
import { useI18n } from '../../hooks/useI18n';
import { CHART_PADDING, groupChartBuybacks, type ChartBuyback } from '../../lib/chart-buybacks';
import { bn } from '../../lib/number';
import './chart-buybacks.css';

export function ChartBuybacks({ records, now, dataEnd, window, candleWidth }: {
  records: readonly ChartBuyback[];
  now: number;
  dataEnd: number;
  window: number;
  candleWidth: number;
}) {
  const { t, n, date } = useI18n();
  const layer = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string>();
  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const groups = width ? groupChartBuybacks(records, now, dataEnd, window, candleWidth, width) : [];
  const active = groups.find(group => group.records.some(record => record.id === selected));
  return <div ref={layer} className="chart-buyback-layer" style={{
    inset: `${CHART_PADDING.top}px ${CHART_PADDING.right}px ${CHART_PADDING.bottom}px ${CHART_PADDING.left}px`,
  }}>
    {groups.map(group => {
      const first = group.records[0], count = group.records.length, open = active === group;
      const label = count === 1 ? `${t('回购并销毁', 'Buyback and burn')} · ${date(first.at)}`
        : t(`${count} 笔回购并销毁`, `${count} buybacks and burns`);
      return <button key={first.id} type="button" className="chart-buyback-marker" style={{ left: `${group.position * 100}%` }}
        aria-label={label} aria-expanded={open} title={label} data-count={count}
        onClick={() => setSelected(open ? undefined : first.id)}>
        {count === 1 ? <Flame aria-hidden="true" size={13}/> : count}
      </button>;
    })}
    {active && <div className="chart-buyback-details" role="region" aria-label={t('回购与销毁明细', 'Buyback and burn details')}
      onKeyDown={event => { if (event.key === 'Escape') setSelected(undefined); }}>
      {active.records.map(record => {
        const link = runtime.explorerUrl && /^0x[\da-f]{64}$/i.test(record.txHash)
          ? runtime.explorerUrl.replace(/\/+$/, '') + '/tx/' + record.txHash : '';
        const content = <><time dateTime={new Date(record.at).toISOString()}>{date(record.at)}</time>
          <b>{n(bn(record.spentWei).shiftedBy(-18), 4)} HYPE</b>
          <span>{t('销毁', 'Burned')} {n(bn(record.burnedWei).shiftedBy(-18), 0)}</span></>;
        return link ? <a key={record.id} href={link} target="_blank" rel="noopener noreferrer">{content}</a>
          : <div key={record.id}>{content}</div>;
      })}
    </div>}
  </div>;
}
