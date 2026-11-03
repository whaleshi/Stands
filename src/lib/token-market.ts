import {bn, sum, BigNumber} from './number';
export type PoolMarket = {
  initialSqrtPriceX96:string;
  sqrtPriceX96:string;
  asOf:number;
  position?:{liquidity:string;lowerTick:number};
  windows?:Record<string,{volumeWei:string;referenceSqrtPriceX96:string;buys:number;sells:number}>;
  swaps:{amount0:string;amount1?:string;sqrtPriceX96:string;at:number;account?:string;txHash?:string;logIndex?:number;fee?:string}[];
};
// Official Stands pools use HYPE as currency0 and an 18-decimal token as currency1.
// sqrtPriceX96 encodes token/HYPE, so the HYPE price of one token is its reciprocal.
export const hypePerToken = (sqrtPriceX96:string) => {
  const sqrt=bn(sqrtPriceX96);
  return sqrt.isFinite()&&sqrt.gt(0)?bn(2).pow(192).div(sqrt.pow(2)):bn(NaN);
};
export function poolVolumeHype(market:PoolMarket|undefined,hours=24){
  if(!market)return bn(NaN);
  if(market.windows?.[hours])return bn(market.windows[hours].volumeWei).shiftedBy(-18);
  const cutoff=market.asOf-hours*3600000;
  return sum(market.swaps.filter(swap=>swap.at>cutoff&&swap.at<=market.asOf).map(swap=>bn(swap.amount0).abs())).shiftedBy(-18);
}
export function poolChange(market:PoolMarket|undefined,hours=24){
  if(!market)return Number.NaN;
  const cutoff=market.asOf-hours*3600000;
  const previous=market.windows?.[hours]?.referenceSqrtPriceX96??market.swaps.filter(swap=>swap.at<=cutoff).at(-1)?.sqrtPriceX96??market.initialSqrtPriceX96;
  return hypePerToken(market.sqrtPriceX96).div(hypePerToken(previous)).minus(1).times(100).toNumber();
}

// Value the permanently locked official LP position, excluding third-party LPs.
const TickNumber=BigNumber.clone({DECIMAL_PLACES:100,POW_PRECISION:110,ROUNDING_MODE:BigNumber.ROUND_DOWN});
const tickRatios=new Map<number,string>();
function sqrtAtTick(tick:number){
  if(!tickRatios.has(tick))tickRatios.set(tick,new TickNumber('1.0001').pow(tick).sqrt().times(new TickNumber(2).pow(96)).integerValue(BigNumber.ROUND_CEIL).toFixed(0));
  return bn(tickRatios.get(tick)!);
}
export function lockedPoolAmounts(market:PoolMarket|undefined){
 if(!market?.position)return {hype:bn(NaN),tokens:bn(NaN)};
 const lower=sqrtAtTick(market.position.lowerTick),upper=bn(market.initialSqrtPriceX96);
 const current=BigNumber.maximum(lower,BigNumber.minimum(upper,bn(market.sqrtPriceX96)));
 const liquidity=bn(market.position.liquidity),q96=bn(2).pow(96);
 return {
  hype:liquidity.times(q96).times(upper.minus(current)).div(current.times(upper)).shiftedBy(-18),
  tokens:liquidity.times(current.minus(lower)).div(q96).shiftedBy(-18),
 };
}
export function poolChart(market:PoolMarket|undefined,createdAt:number,hypeUsd:BigNumber.Value){
 if(!market||!bn(hypeUsd).isFinite())return {points:[],volumes:[],candles:[]};
 const raw=[{at:createdAt,sqrt:market.initialSqrtPriceX96},...market.swaps.map(s=>({at:s.at,sqrt:s.sqrtPriceX96}))];
 const points:{time:number;value:number}[]=[];
 const candles=new Map<number,{time:number;open:number;high:number;low:number;close:number}>();
 const volumes=new Map<number,BigNumber>();
 // Keep initialization and every swap even when they share a block timestamp.
 // Fractional display positions preserve log order; event timestamps stay intact.
 for(let start=0;start<raw.length;){
  const second=Math.floor(raw[start].at/1000);
  let end=start+1;
  while(end<raw.length&&Math.floor(raw[end].at/1000)===second)end++;
  for(let index=start;index<end;index++){
   points.push({time:second+(index-start)/(end-start),value:hypePerToken(raw[index].sqrt).times(hypeUsd).toNumber()});
  }
  start=end;
 }
 for(const row of raw){
  const time=Math.floor(row.at/1000),value=hypePerToken(row.sqrt).times(hypeUsd).toNumber(),bucket=Math.floor(time/120)*120;
  const bar=candles.get(bucket);
  if(bar){bar.high=Math.max(bar.high,value);bar.low=Math.min(bar.low,value);bar.close=value;}
  else candles.set(bucket,{time:bucket,open:value,high:value,low:value,close:value});
 }
 // The last traded price remains unchanged between swaps; no synthetic ticks.
 const end=Math.max(Math.floor(market.asOf/1000),(points.at(-1)?.time??0)+0.001);points.push({time:end,value:hypePerToken(market.sqrtPriceX96).times(hypeUsd).toNumber()});
 for(const swap of market.swaps){const bucket=Math.floor(swap.at/120000)*120;volumes.set(bucket,(volumes.get(bucket)||bn(0)).plus(bn(swap.amount0).abs().shiftedBy(-18).times(hypeUsd)));}
 const first=Math.floor(Math.max(createdAt,market.asOf-86400000)/120000)*120;
 const last=Math.floor(market.asOf/120000)*120;
 const filledCandles:{time:number;open:number;high:number;low:number;close:number}[]=[];
 const filledVolumes:{time:number;value:number}[]=[];
 let close=hypePerToken(market.initialSqrtPriceX96).times(hypeUsd).toNumber();
 for(const bar of candles.values())if(bar.time<first)close=bar.close;
 for(let time=first;time<=last;time+=120){
  const bar=candles.get(time)||{time,open:close,high:close,low:close,close};
  close=bar.close;filledCandles.push(bar);filledVolumes.push({time,value:volumes.get(time)?.toNumber()||0});
 }
 return {points,candles:filledCandles,volumes:filledVolumes};
}
