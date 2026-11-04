import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { useI18n } from '../../hooks/useI18n';
import { boxaTrades } from '../../lib/boxa-directory';
import { short } from '../../lib/domain';
import { TradesSkeleton } from '../shared/MarketSkeleton';
import BrandState, { EmptyState } from '../ui/BrandState';
import type { ExternalMarketSource } from '../../../shared/boxa-directory';

export default function BoxaTrades({ address, symbol, source }: { address: string; symbol?: string; source: ExternalMarketSource }) {
  const { t, n, date, relative } = useI18n();
  const query = useQuery({
    queryKey: ['boxa-trades', address.toLowerCase(), source],
    queryFn: ({ signal }) => boxaTrades(address, signal, source),
    staleTime: 15_000,
    refetchInterval: source === 'ronspad' ? 35_000 : 20_000,
  });
  const rows = query.data?.items ?? [];
  const hasTrader = rows.some(row => !!row.trader);
  return <section className="panel activity-panel boxa-trades" data-has-trader={hasTrader}>
    <div className="inline-tabs"><span className="boxa-trades-title">{t('成交', 'Trades')}</span></div>
    {!query.data ? query.isError
      ? <BrandState compact kind="error" title={t('成交记录加载失败', 'Unable to load trades')} actionLabel={t('重试', 'Retry')} onAction={() => void query.refetch()}/>
      : <TradesSkeleton/>
      : !rows.length ? <EmptyState compact/> : <div className="trade-records">
        <div className="trade-record header">
          {hasTrader && <span>{t('交易地址', 'Trading address')}</span>}
          <span>{t('方向', 'Side')}</span>
          <span>{t('金额 / 数量', 'HYPE / tokens')}</span>
          <span>{t('时间', 'Time')}</span>
        </div>
        {rows.map(row => <div className="trade-record" key={row.hash + ':' + row.logIndex}>
          {hasTrader && <span title={row.trader}>{row.trader ? short(row.trader) : null}</span>}
          <span className={row.side === 'buy' ? 'positive' : 'negative'}>
            {row.side === 'buy' ? t('买入', 'Buy') : t('卖出', 'Sell')}
          </span>
          <span><b>{n(row.hype, 6)} HYPE</b><small>{n(row.tokens, 2)} {symbol}</small></span>
          <span className="trade-time">
            <span title={date(row.at)}>{relative(row.at)}</span>
            <a className="boxa-trade-hash" href={`https://elyscan.fun/tx/${row.hash}`} title={row.hash}
              target="_blank" rel="noopener noreferrer" aria-label={t('查看交易 ', 'View transaction ') + short(row.hash)}>
              {short(row.hash)} <ArrowUpRight size={11} aria-hidden="true"/>
            </a>
          </span>
        </div>)}
      </div>}
  </section>;
}
