import { bn, formatCompactNumber } from '../../lib/number';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parseEther, type Address } from 'viem';
import { useProduct } from '../../hooks/useProduct';
import { useI18n } from '../../hooks/useI18n';
import { quoteStands, slippageMinimum, standsClient, type StandsQuote } from '../../lib/stands-client';
import type { Token } from '../../lib/domain';
import type { OpenSheet } from '../../types/actions';
import {hypePerToken} from '../../lib/token-market';
import { contractError } from '../../lib/contract-errors';
import { hookLaunchClient, readHookTradingOpenedAt } from '../../lib/custom-launch-client';
import { OpenHookTrading } from './OpenHookTrading';
export default function OnchainTradePanel({token,open}:{token:Token;open:OpenSheet}) {
  const opening = useQuery({
    queryKey: ['hook-trading-opened', token.address, token.onchain?.launchId],
    queryFn: () => readHookTradingOpenedAt(hookLaunchClient, BigInt(token.onchain!.launchId)),
    enabled: token.hookLaunch?.tradingOpenedAt === 0 && !!token.onchain,
    refetchInterval: query => query.state.data ? false : 5000,
  });
  if (token.hookLaunch?.tradingOpenedAt === 0 && !opening.data) {
    return <OpenHookTrading token={token} onOpened={() => void opening.refetch()}/>;
  }
  return <ActiveTradePanel token={token} open={open}/>;
}

function ActiveTradePanel({token,open}:{token:Token;open:OpenSheet}) {
  const {address,wallet,connect,online,wrongChain,store,balanceExact,balanceReady}=useProduct(),{t,n,error}=useI18n();
  const [buy,setBuy]=useState(true),[amount,setAmount]=useState(''),[slippage,setSlippage]=useState('1'),[quote,setQuote]=useState<StandsQuote>(),[busy,setBusy]=useState(false),[issue,setIssue]=useState('');
  useEffect(()=>{
    let stale=false;setQuote(undefined);setIssue('');setBusy(false);
    if(!wallet||!amount)return;
    const timer=setTimeout(async()=>{
      setBusy(true);
      try {const q=await quoteStands(standsClient,address as Address,BigInt(token.onchain!.launchId),buy,parseEther(amount),undefined,token.hookLaunch);if(q.key.currency1.toLowerCase()!==token.address.toLowerCase())throw new Error('contractCodeMismatch');if(!stale)setQuote(q);}
      catch(e){if(!stale)setIssue(contractError(e));}finally{if(!stale)setBusy(false);}
    },500);
    return()=>{stale=true;clearTimeout(timer)};
  },[token.id,token.onchain?.launchId,token.hookLaunch,address,wallet,buy,amount]);
  const holding=token.onchain?.walletBalance;
  const balance=buy?(balanceExact??String(store.balance)):(holding===undefined?'NaN':bn(holding).shiftedBy(-18).toFixed());
  const known=wallet&&online&&!wrongChain&&(buy?balanceReady:holding!==undefined);
  const tax=buy?token.buyTax:token.sellTax;
  const fee=quote?(buy?bn(quote.input).times(tax).div(100).integerValue():bn(quote.output).times(tax).div(bn(100).minus(tax))):bn(NaN);
  const spot=token.onchain?.market?hypePerToken(token.onchain.market.sqrtPriceX96):bn(NaN);
  const execution=quote?(buy?bn(quote.input).minus(fee).div(bn(quote.output)):bn(quote.output).plus(fee).div(bn(quote.input))):bn(NaN);
  const impact=execution.div(spot).minus(1).abs().times(100);
  let minimum=0n;
  try{if(quote)minimum=slippageMinimum(quote.output,bn(slippage).times(100).toNumber());}catch{}
  return <section className="panel trade-panel"><div className="segmented trade-switch">{[true,false].map(side=><button key={String(side)} className={buy===side?'active':''} onClick={()=>{setBuy(side);setAmount('')}}>{side?t('买入','Buy'):t('卖出','Sell')}</button>)}</div>
    <div className="amount-label"><span>{t('支付数量','You pay')}</span><span>{t('余额','Balance')} {known?n(balance,6):'—'} {buy?'HYPE':token.symbol}</span></div>
    <label className="amount-input"><input aria-label={t('交易数量','Trade amount')} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0"/><b>{buy?'HYPE':token.symbol}</b></label>
    <div className="quick-amounts">{(buy?[0.1,0.5,1]:[25,50,100]).map(value=><button type="button" key={value} disabled={!buy&&(!known||!bn(balance).gt(0))} onClick={()=>setAmount(buy?String(value):bn(balance).times(value).div(100).toFixed())}>{value}{buy?' HYPE':'%'}</button>)}</div>
    <dl className="facts"><div className="fact"><dt>{t('预计收到','Estimated receive')}</dt><dd>{quote?formatCompactNumber(quote.output.toString(), {decimals:18}):'—'} {buy?token.symbol:'HYPE'}</dd></div><div className="fact"><dt>{t('最低收到','Minimum receive')}</dt><dd>{minimum>0n?formatCompactNumber(minimum.toString(), {decimals:18}):'—'}</dd></div><div className="fact"><dt>{t('预计交易费','Estimated fee')} · {tax}%</dt><dd>{n(fee.shiftedBy(-18),6)} HYPE</dd></div><div className="fact"><dt>{t('预计价格影响','Estimated price impact')}</dt><dd>{n(impact)}%</dd></div></dl>
    <label className="slippage">{t('滑点容忍度','Slippage tolerance')}<span><input aria-label={t('滑点百分比','Slippage percentage')} value={slippage} onChange={e=>setSlippage(e.target.value)} type="number" min="0.1" max="50" step="0.1"/>%</span></label>
    {issue&&<p className="field-error" role="alert">{issue==='openingCap'&&token.hookLaunch?t('开盘前 60 秒，普通钱包累计买入上限为初始供应量的 1%。','During the first 60 seconds, ordinary wallets can buy up to 1% of the initial supply.'):error(issue)}</p>}
    <button className="primary wide" disabled={!online||(wallet&&!wrongChain&&(busy||!quote||minimum<=0n))} onClick={()=>{if(!wallet||wrongChain){connect();return;}if(quote&&minimum>0n)open({type:'onchain-trade',tokenId:token.id,quote,minimumOut:minimum})}}>{!wallet?t('连接钱包','Connect wallet'):wrongChain?t('切换网络','Switch network'):busy?t('报价中…','Quoting…'):t('预览交易','Review trade')}</button>
    <p className="micro">{t('报价来自链上 Router；卖出时可能需要先授权代币。','Quotes come from the on-chain Router. Selling may require token approval first.')}</p>
  </section>;
}
