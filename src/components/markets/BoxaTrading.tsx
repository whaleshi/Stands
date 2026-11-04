import {useEffect,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useWalletClient} from 'wagmi';
import {erc20Abi,isAddress,multicall3Abi,type Address,type Hex} from 'viem';
import {runtime} from '../../config/runtime';
import {MULTICALL3_ADDRESS} from '../../config/multicall';
import {useI18n} from '../../hooks/useI18n';
import {useProduct} from '../../hooks/useProduct';
import {standsClient} from '../../lib/stands-client';
import {bn,formatCompactNumber} from '../../lib/number';
import {boxaAdapter,approveBoxa,boxaTradeResult,inspectBoxaPool,parseBoxaAmount,quoteBoxa,submitBoxa,type BoxaPool,type BoxaQuote} from '../../lib/boxa';
import {boxaDirectory} from '../../lib/boxa-directory';
import BrandState from '../ui/BrandState';
import './boxa-trading.css';
const show=(raw:bigint|undefined,decimals=18)=>raw===undefined?'—':formatCompactNumber(String(raw),{decimals});
type BoxaTradingProps = {tokenAddress: string; onBack?: () => void};
export default function BoxaTrading(props: BoxaTradingProps){return runtime.mode==='live'?<LiveBoxaTrading {...props}/>:null;}
function LiveBoxaTrading({tokenAddress,onBack}: BoxaTradingProps){
 const {t}=useI18n();
 const token=isAddress(tokenAddress) ? tokenAddress : undefined;
 const directory=useQuery({queryKey:['boxa-directory-token',tokenAddress],enabled:!!tokenAddress,
  queryFn:async({signal})=>(await boxaDirectory(tokenAddress!,'volume','24',0,signal)).items.find(item=>item.address.toLowerCase()===tokenAddress!.toLowerCase()) ?? null,
  staleTime:30_000});
 const pool=useQuery({queryKey:['boxa-pool',boxaAdapter,token],enabled:!!token,queryFn:()=>inspectBoxaPool(standsClient,token!)});
 const unavailable=pool.isError || (pool.data && !(pool.data.ready && pool.data.enabled && pool.data.authorized));
 const official=token && `https://boxa.club/asset?address=${token}`;
 return <section className="panel boxa-trading">
  {onBack && <button type="button" className="secondary" onClick={onBack}>{t('返回行情','Back to markets')}</button>}
  <h2>{directory.data?.name || pool.data?.symbol || t('Boxa 交易','Boxa trading')}</h2>
  {tokenAddress && <p className="micro">{tokenAddress}</p>}
  {pool.isPending&&token&&<BrandState compact kind="loading" title={t('正在核验交易池','Verifying pool')}/>}
  {pool.isError&&<p role="alert">{t('暂未核验到已接入的 HYPE 交易池，请稍后重试或前往 Boxa 查看。','A supported HYPE pool could not be verified. Retry or check Boxa.')}</p>}
  {pool.data&&<BoxaTrade key={pool.data.token} pool={pool.data}/>}
  {unavailable && official && <a href={official} target="_blank" rel="noopener noreferrer">{t('在 Boxa 官方查看交易','View trading on Boxa')}</a>}
 </section>;
}
type Pending={hash:Hex;kind:'approve'|'trade';account:Address;quote?:Record<keyof BoxaQuote,string|boolean>};
function BoxaTrade({pool}:{pool:BoxaPool}){
 const {t}=useI18n(),{address,wallet,wrongChain,online,connect}=useProduct(),{data:walletClient}=useWalletClient(),cache=useQueryClient();
 const [buy,setBuy]=useState(true),[amount,setAmount]=useState(''),[slip,setSlip]=useState('1'),[requested,setRequested]=useState(0),[busy,setBusy]=useState(false),[issue,setIssue]=useState('');
 const storageKey=['stands-boxa',boxaAdapter,pool.token,address].join(':');
 const [pending,setPending]=useState<Pending|null>(null);
 useEffect(()=>{try{const value=JSON.parse(localStorage.getItem(storageKey)||'null');setPending(value&&/^0x[0-9a-f]{64}$/i.test(value.hash)&&value.account.toLowerCase()===address.toLowerCase()?value:null);}catch{setPending(null)}},[storageKey,address]);
 function save(value:Pending|null){setPending(value);try{if(value)localStorage.setItem(storageKey,JSON.stringify(value));else localStorage.removeItem(storageKey);}catch{}}
 const balance=useQuery({queryKey:['boxa-balance',pool.token,address],enabled:wallet&&online&&!wrongChain,refetchInterval:5000,staleTime:5000,queryFn:async()=>{
  const results=await standsClient.multicall({allowFailure:false,multicallAddress:MULTICALL3_ADDRESS,contracts:[{address:MULTICALL3_ADDRESS,abi:multicall3Abi,functionName:'getEthBalance',args:[address as Address]},{address:pool.token,abi:erc20Abi,functionName:'balanceOf',args:[address as Address]},{address:pool.token,abi:erc20Abi,functionName:'allowance',args:[address as Address,boxaAdapter]}]});
  return {hype:results[0] as bigint,tokens:results[1] as bigint,allowance:results[2] as bigint};
 }});
 let raw=0n,bps=0;try{raw=parseBoxaAmount(amount,buy?18:pool.decimals);bps=bn(slip).times(100).toNumber();}catch{}
 const ready=pool.enabled&&pool.authorized&&pool.ready;
 const needsApproval=!buy&&raw>0n&&balance.data!==undefined&&balance.data.allowance<raw;
 const quote=useQuery({queryKey:['boxa-quote',pool.token,address,buy,amount,slip,requested],enabled:requested>0&&ready&&wallet&&online&&!wrongChain&&raw>0n&&Number.isInteger(bps)&&bps>=10&&bps<=5000&&!needsApproval&&!pending,queryFn:()=>quoteBoxa(standsClient,pool,address as Address,buy,raw,bps)});
 const receipt=useQuery({queryKey:['boxa-receipt',pending?.hash],enabled:!!pending&&online,refetchInterval:query=>query.state.data?false:2000,queryFn:async()=>{try{return await standsClient.getTransactionReceipt({hash:pending!.hash});}catch(e){if((e as Error).name==='TransactionReceiptNotFoundError')return null;throw e;}}});
 useEffect(()=>{if(receipt.data){void cache.invalidateQueries({queryKey:['boxa-balance']});void cache.invalidateQueries({queryKey:['wallet-token']});void cache.invalidateQueries({queryKey:['platform']});}},[receipt.data,cache]);
 let confirmed=false;let actual:ReturnType<typeof boxaTradeResult>|undefined;
 if(receipt.data?.status==='success'&&pending){try{if(pending.kind==='trade'){const q=pending.quote!;actual=boxaTradeResult(receipt.data,{...q,token:q.token as Address,account:q.account as Address,poolId:q.poolId as Hex,buy:q.buy===true,input:BigInt(q.input),output:BigInt(q.output),minimum:BigInt(q.minimum),deadline:BigInt(q.deadline)});}confirmed=true;}catch{}}
 async function execute(approval=false){
  if(!walletClient||busy||pending||wrongChain||!online)return;
  setBusy(true);setIssue('');try{
   const q=quote.data;if(!approval&&(!q||quote.isError))throw Error('quote');
   const hash=approval?await approveBoxa(standsClient,walletClient,pool.token,address as Address,raw):await submitBoxa(standsClient,walletClient,q!);
   save({hash,kind:approval?'approve':'trade',account:address as Address,...(!approval?{quote:Object.fromEntries(Object.entries(q!).map(([k,v])=>[k,typeof v==='bigint'?String(v):v])) as Pending['quote']}: {})});
  }catch(e){setIssue((e as {shortMessage?:string}).shortMessage||t('操作未提交，请重新核对报价与钱包提示。','Not submitted. Review the quote and wallet.'));}finally{setBusy(false)}
 }
 const insufficient=balance.data&&(buy?raw>=balance.data.hype:raw>balance.data.tokens);
 return <div className="boxa-verified"><h3>{pool.symbol} · HYPE V{pool.version ?? 4}</h3>
  <p>{!pool.ready?t('池尚无可用流动性','Pool has no usable liquidity'):!pool.authorized?t('适配器尚未获得收费授权','Adapter fee collection is not authorized'):!pool.enabled?t('该币尚未开通 Stands 交易','This token is not enabled on Stands'):t('池与合约核验通过','Pool and contracts verified')}</p>
  <div className="segmented">{[true,false].map(value=><button type="button" key={String(value)} className={value===buy?'active':''} disabled={busy||!!pending} onClick={()=>{setBuy(value);setAmount('');setRequested(0)}}>{value?t('买入','Buy'):t('卖出','Sell')}</button>)}</div>
  <label className="amount-input"><input aria-label={t('Boxa 交易数量','Boxa trade amount')} inputMode="decimal" placeholder="0" value={amount} disabled={busy||!!pending} onChange={e=>setAmount(e.target.value)}/><b>{buy?'HYPE':pool.symbol}</b></label>
  <p className="muted">{t('余额','Balance')} {show(buy?balance.data?.hype:balance.data?.tokens,buy?18:pool.decimals)} {buy?'HYPE':pool.symbol}</p>
  <label className="slippage">{t('滑点 %','Slippage %')}<input type="number" min="0.1" max="50" step="0.1" value={slip} disabled={busy||!!pending} onChange={e=>setSlip(e.target.value)}/></label>
  <dl className="facts"><div className="fact"><dt>{t('预计净到账','Expected net receive')}</dt><dd>{show(quote.data?.output,buy?pool.decimals:18)} {buy?pool.symbol:'HYPE'}</dd></div><div className="fact"><dt>{t('最低净到账','Minimum net receive')}</dt><dd>{show(quote.data?.minimum,buy?pool.decimals:18)}</dd></div></dl>
  <p className="micro">{t('Stands 服务费 1%；Boxa 协议费已反映在净到账报价中。Gas 以钱包提示为准。','Stands service fee is 1%. Boxa fees are reflected in net quotes. Your wallet displays gas.')}{pool.buybackReady?t('服务费按 80% 收入、20% 回购分配。','Service fee: 80% revenue, 20% buybacks.'):t('回购目标配置前，服务费全部归平台收入。','Before buyback configuration, all service fees go to platform revenue.')}</p>
  {!wallet||wrongChain?<button className="primary" onClick={connect}>{t('连接 / 切换钱包','Connect / switch wallet')}</button>:<>
   {needsApproval?<button className="primary" disabled={!ready||busy||!!pending||!!insufficient} onClick={()=>void execute(true)}>{t('授权本次卖出数量','Approve this sell amount')}</button>:<button className="secondary" disabled={!ready||!!pending||raw<=0n||!online} onClick={()=>setRequested(x=>x+1)}>{t('获取净到账报价','Get net quote')}</button>}
   {quote.data&&!needsApproval&&<button className="primary" disabled={!ready||busy||!!pending||!!insufficient||!balance.data||quote.isError||!online} onClick={()=>{void execute();}}>{busy?t('请在钱包确认','Confirm in wallet'):t('确认交易','Confirm trade')}</button>}
  </>}
  {quote.isError&&<p role="alert">{t('报价失败，请检查数量、授权、余额和原协议限制。','Quote failed. Check amount, allowance, balance and protocol restrictions.')}</p>}{issue&&<p role="alert">{issue}</p>}
  {pending&&<div className="boxa-receipt"><code>{pending.hash}</code>{actual&&<dl className="facts"><div className="fact"><dt>{t('实际净到账','Actual net receive')}</dt><dd>{show(actual.buy?actual.tokenAmount:actual.netHype,actual.buy?pool.decimals:18)} {actual.buy?pool.symbol:'HYPE'}</dd></div><div className="fact"><dt>{t('实际 Stands 服务费','Actual Stands fee')}</dt><dd>{show(actual.serviceFee)} HYPE</dd></div></dl>}<p>{confirmed?t('已确认','Confirmed'):receipt.data?.status==='reverted'?t('链上执行失败','Transaction reverted'):t('结果待核对，请勿重复提交。','Awaiting verification. Do not resubmit.')}</p><button className="secondary" onClick={()=>void receipt.refetch()}>{t('查询原交易','Check original transaction')}</button>{(confirmed||receipt.data?.status==='reverted')&&<button className="secondary" onClick={()=>{save(null);setRequested(0)}}>{t('完成','Done')}</button>}</div>}
 </div>;
}
