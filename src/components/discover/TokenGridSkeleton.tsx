import {useI18n} from '../../hooks/useI18n';
import './token-skeleton.css';
export default function TokenGridSkeleton(){
 const {t}=useI18n();
 return <div className="token-grid token-grid-skeleton" role="status" aria-label={t('正在加载代币','Loading tokens')} aria-busy="true">
  {Array.from({length:6},(_,index)=><div className="token-card token-skeleton" key={index} aria-hidden="true">
   <div className="card-top"><span className="skeleton-block skeleton-avatar"/><div className="skeleton-identity"><span className="skeleton-block skeleton-name"/><span className="skeleton-block skeleton-person"/></div></div>
   <div className="skeleton-market"><span className="skeleton-block"/><span className="skeleton-block"/></div>
   <div className="card-metrics"><div><span className="skeleton-block skeleton-label"/><span className="skeleton-block skeleton-value"/></div><div><span className="skeleton-block skeleton-label"/><span className="skeleton-block skeleton-value"/></div></div>
   <div className="card-footer"><span className="skeleton-block skeleton-time"/><span className="skeleton-block skeleton-change"/></div>
  </div>)}
 </div>;
}
