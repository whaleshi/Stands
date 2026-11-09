import type {PoolMarket} from '../src/lib/token-market';
import {bn} from '../src/lib/number';
import type {HistoryEvent} from './launch-history';
export type MarketEvent = HistoryEvent & {block_number:string;block_hash:string;transaction_hash?:string;log_index?:number};
// Return raw indexed values only. Prices, USD values and rolling windows are
// calculated in the browser, using the shared Binance quote and BigNumber.
export async function poolMarket(events:MarketEvent[],manager:string,poolId:string,asOf:number,createdAt:number,blockTime:(event:MarketEvent)=>Promise<number>,settlement?:{token:string;hook:string;launchId:string;custom?:boolean}):Promise<PoolMarket|undefined>{
 const matches=events.filter(event=>event.address.toLowerCase()===manager.toLowerCase()&&String(event.args.id).toLowerCase()===poolId.toLowerCase());
 const initial=matches.find(event=>event.event_name==='Initialize');
 if(!initial||typeof initial.args.sqrtPriceX96!=='string')return undefined;
 const swaps=matches.filter(event=>event.event_name==='Swap');
 const result:PoolMarket['swaps']=[];
 for(let start=0;start<swaps.length;start+=8){
  const batch=await Promise.all(swaps.slice(start,start+8).map(async event=>{
   if(typeof event.args.amount0!=='string'||typeof event.args.sqrtPriceX96!=='string')throw new Error('Invalid indexed swap');
   const at=event.block_number===initial.block_number?createdAt:await blockTime(event);
   const buy=bn(event.args.amount0).lt(0);
   const next=swaps.find(other=>other.transaction_hash===event.transaction_hash&&(other.log_index??0)>(event.log_index??0));
   const transfer=settlement&&event.transaction_hash?events.find(other=>other.event_name==='Transfer'&&other.address.toLowerCase()===settlement.token.toLowerCase()&&other.transaction_hash===event.transaction_hash&&bn(String(other.args.value)).eq(bn(String(event.args.amount1)).abs())&&String(buy?other.args.from:other.args.to).toLowerCase()===manager.toLowerCase()&&(other.log_index??0)>(event.log_index??0)&&(!next||(other.log_index??0)<(next.log_index??0))):undefined;
   const fees=settlement&&event.transaction_hash?events.filter(other=>other.event_name==='FeeCharged'&&other.address.toLowerCase()===settlement.hook.toLowerCase()&&other.transaction_hash===event.transaction_hash&&other.args.launchId===settlement.launchId&&other.args.buy===buy):[];
   const customFee=settlement?.custom&&events.find(other=>other.event_name==='TradeFees'&&other.address.toLowerCase()===settlement.hook.toLowerCase()&&other.transaction_hash===event.transaction_hash&&other.args.launchId===settlement.launchId&&other.args.buy===buy&&(other.log_index??0)>(event.log_index??0)&&(!next||(other.log_index??0)<(next.log_index??0)));
   const trader=customFee&&/^0x[0-9a-f]{40}$/i.test(String(customFee.args.trader))&&!/^0x0{40}$/i.test(String(customFee.args.trader))?String(customFee.args.trader):undefined;
   return {amount0:event.args.amount0,amount1:typeof event.args.amount1==='string'?event.args.amount1:undefined,sqrtPriceX96:event.args.sqrtPriceX96,at,
    account:trader??(transfer?String(buy?transfer.args.to:transfer.args.from):undefined),txHash:event.transaction_hash,logIndex:event.log_index,fee:customFee?String(customFee.args.fee):fees.length===1?String(fees[0].args.amount):undefined};
  }));result.push(...batch);
 }
 return {initialSqrtPriceX96:initial.args.sqrtPriceX96,sqrtPriceX96:result.at(-1)?.sqrtPriceX96??initial.args.sqrtPriceX96,asOf,swaps:result};
}
