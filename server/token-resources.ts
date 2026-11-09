import {bn,sum} from '../src/lib/number';
import {platformTotals,SUPPLY,type Store,type Token} from '../src/lib/domain';
import type {PoolMarket} from '../src/lib/token-market';
import type {TokenSummary} from '../src/lib/token-api-types';
export function compactMarket(market:PoolMarket|undefined,extended=true):PoolMarket|undefined{
 if(!market)return undefined;
 const windows:NonNullable<PoolMarket['windows']>={};
 for(const hours of extended?[1,6,24]:[24]){
  if(market.windows?.[hours]){windows[hours]=market.windows[hours];continue;}
  const cutoff=market.asOf-hours*3600000;
  const swaps=market.swaps.filter(s=>s.at>cutoff&&s.at<=market.asOf);
  windows[hours]={volumeWei:sum(swaps.map(s=>bn(s.amount0).abs())).toFixed(0),referenceSqrtPriceX96:market.swaps.filter(s=>s.at<=cutoff).at(-1)?.sqrtPriceX96??market.initialSqrtPriceX96,buys:swaps.filter(s=>bn(s.amount0).lt(0)).length,sells:swaps.filter(s=>bn(s.amount0).gt(0)).length};
 }
 return {initialSqrtPriceX96:market.initialSqrtPriceX96,sqrtPriceX96:market.sqrtPriceX96,asOf:market.asOf,windows,swaps:[],...(extended?{position:market.position}:{})};
}
export function tokenSummary(token:Token,extended=false):TokenSummary{
 const {id,address,name,symbol,image,art,color,mode,createdAt,endorsedAt,target,creator,creatorName,buyTax,sellTax,launchIdeaId,hookLaunch}=token;
 const {creator:earned,recipient,pending,expired}=token.ledger;
 return {id,address,name,symbol,image,art,color,mode,createdAt,endorsedAt,target,creator,creatorName,buyTax,sellTax,launchIdeaId,hookLaunch,platformToken:token.onchain?.platformToken,ledger:{creator:earned,recipient,pending,expired},market:compactMarket(token.onchain?.market,extended),...(extended?{holderCount:token.onchain?.holderCount??token.onchain?.holders?.length,top10:sum((token.onchain?.holders||[]).slice(0,10).map(h=>h.amount)).div(hookLaunch?.supply??SUPPLY).times(100).toFixed()}:{})};
}
export function tokenDetail(token:Token):Token{
 return {...token,trades:[],onchain:token.onchain?{...token.onchain,market:compactMarket(token.onchain.market),holders:token.onchain.holders?.slice(0,10),holderCount:token.onchain.holderCount??token.onchain.holders?.length}:undefined} as Token;
}
export function platformStats(store:Store){
 return {platformTradeRevenue:sum(store.tokens.filter(t=>t.onchain?.platformToken).map(t=>t.ledger.platform)).toNumber(),funding:store.platformFunding,ready:store.tokens.every(t=>t.onchain?.historyReady),native:platformTotals(store.tokens.filter(t=>!t.onchain?.platformToken)),token:store.tokens.find(t=>t.onchain?.platformToken)?tokenDetail(store.tokens.find(t=>t.onchain?.platformToken)!):null,revision:store.revision,protocolFees:sum(store.tokens.map(t=>t.onchain?.totalFees??NaN)).toNumber()};
}
