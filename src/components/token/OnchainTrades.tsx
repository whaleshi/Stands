import { CopyButton } from '../ui/CopyButton';
import {TradesSkeleton} from '../shared/MarketSkeleton';
import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api} from '../../lib/api';
import {runtime} from '../../config/runtime';
import {useI18n} from '../../hooks/useI18n';
import {bn} from '../../lib/number';
import {short,type Token} from '../../lib/domain';
import BrandState,{EmptyState} from '../ui/BrandState';
export default function OnchainTrades({ token, showAddressNote = true }: { token: Token; showAddressNote?: boolean }) {
 const {t,n,date,relative}=useI18n();
 const [pagination,setPagination]=useState({page:1,anchor:null as string|null});
 const query=useQuery({queryKey:['trades',runtime.chainId,token.address.toLowerCase(),pagination.page,pagination.anchor],queryFn:({signal})=>api.trades(token.address,pagination.page,pagination.anchor,signal)});
 const rows=query.data?.items??[];
 if(!query.data)return query.isError?<BrandState compact kind="error" title={t('加载失败','Unable to load')} actionLabel={t('重试','Retry')} onAction={()=>void query.refetch()}/>:<TradesSkeleton/>;
 return <>
 {showAddressNote && <p className="section-note">{t('买入显示收币地址，卖出显示支付地址。','Buys show the receiving address; sells show the paying address.')}</p>}
 {rows.length?<div className="trade-records"><div className="trade-record header"><span>{t('交易地址','Trading address')}</span><span>{t('方向','Side')}</span><span>{t('金额 / 数量','HYPE / tokens')}</span><span>{t('时间','Time')}</span></div>{rows.map((row,index)=>{
 const buy=bn(row.amount0).lt(0);
 return <div className="trade-record" key={row.txHash ? row.txHash + ':' + row.logIndex : index}>
   <span title={row.account}>{row.account ? short(row.account) : '—'}</span>
   <span className={buy ? 'positive' : 'negative'}>{buy ? t('买入','Buy') : t('卖出','Sell')}</span>
   <span>
     <b>{n(bn(row.amount0).abs().shiftedBy(-18), 6)} HYPE</b>
     <small>{row.amount1 ? n(bn(row.amount1).abs().shiftedBy(-18), 2) : '—'} {token.symbol}</small>
   </span>
   <span className="trade-time">
     <span title={date(row.at)}>{relative(row.at)}</span>
     {row.txHash && <span className="trade-hash">
       <small title={row.txHash}>{short(row.txHash)}</small>
       <CopyButton value={row.txHash} label={t('复制交易哈希', 'Copy transaction hash')}/>
     </span>}
   </span>
 </div>;
 })}</div>:<EmptyState compact/>}
 <div className="trade-pagination"><button className="secondary" disabled={pagination.page===1} onClick={()=>setPagination(p=>({page:p.page-1,anchor:p.page===2?null:p.anchor}))}>{t('上一页','Previous')}</button><span>{pagination.page} / {Math.max(1,query.data.pagination.totalPages)}</span><button className="secondary" disabled={pagination.page>=query.data.pagination.totalPages} onClick={()=>setPagination(p=>({page:p.page+1,anchor:p.anchor??query.data!.anchor}))}>{t('下一页','Next')}</button>{pagination.page>1&&<button className="text-button" onClick={()=>setPagination({page:1,anchor:null})}>{t('最新交易','Latest trades')}</button>}</div>
 {query.isError&&<p className="field-error">{t('更新失败，保留已加载记录','Update failed; showing previously loaded records')}</p>}</>;
}
