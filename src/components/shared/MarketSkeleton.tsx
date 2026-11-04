import {useI18n} from '../../hooks/useI18n';
import './market-skeleton.css';
export function ChartSkeleton(){
 const {t}=useI18n();
 return <div className="market-skeleton chart-skeleton" role="status" aria-label={t('正在加载图表','Loading chart')} aria-busy="true">
  <div className="chart-skeleton-plot" aria-hidden="true"><div className="chart-skeleton-grid"><i/><i/><i/><i/></div><div className="chart-skeleton-axis">{[0,1,2,3].map(i=><span className="market-skeleton-block" key={i}/>)}</div></div>
  <div className="chart-skeleton-times" aria-hidden="true">{[0,1,2,3].map(i=><span className="market-skeleton-block" key={i}/>)}</div>
 </div>;
}
export function TradesSkeleton(){
 const {t}=useI18n();
 return <div className="market-skeleton trade-records trades-skeleton" role="status" aria-label={t('正在加载交易记录','Loading trades')} aria-busy="true">
  <div className="trade-record header" aria-hidden="true">{[0,1,2,3].map(i=><span key={i}><i className="market-skeleton-block"/></span>)}</div>
  {Array.from({length:10},(_,index)=><div className="trade-record" key={index} aria-hidden="true">{[0,1,2,3].map(i=><span key={i}><i className="market-skeleton-block"/>{i===2&&<i className="market-skeleton-block"/>}</span>)}</div>)}
 </div>;
}
