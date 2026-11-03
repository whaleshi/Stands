import { formatEther, zeroAddress, type Address } from 'viem';
export type HistoryEvent = { address: string; event_name: string; args: Record<string,string|boolean> };
export function launchHistory(events: HistoryEvent[], token: Address, creator: Address, vault: Address, manager: Address, launchId: string) {
  const balances=new Map<string,bigint>();let fees=0n,platform=0n,buyback=0n;
  let firstBuy={hype:0,quantity:0};
  const amount=(v:string|boolean|undefined)=>{if(typeof v!=='string'||!/^\d+$/.test(v))throw new Error('Invalid indexed integer');return BigInt(v)};
  for(const event of events){
    const a=event.args;
    if(event.event_name==='Transfer'&&event.address.toLowerCase()===token.toLowerCase()){
      const from=String(a.from).toLowerCase(),to=String(a.to).toLowerCase(),value=amount(a.value);
      if(from!==zeroAddress)balances.set(from,(balances.get(from)||0n)-value);
      if(to!==zeroAddress)balances.set(to,(balances.get(to)||0n)+value);
    }
    if(a.launchId!==launchId)continue;
    if(event.event_name==='CreationBuy')firstBuy={hype:Number(formatEther(amount(a.hypeSpent))),quantity:Number(formatEther(amount(a.tokensReceived)))};
    if(event.event_name==='FeeCredited'){fees+=amount(a.fee);platform+=amount(a.platform);}
    if(event.event_name==='BuybackRouted'){if(a.toBudget===true)buyback+=amount(a.amount);else platform+=amount(a.amount);}
  }
  const excluded=new Set([zeroAddress,manager.toLowerCase(),vault.toLowerCase(),'0x000000000000000000000000000000000000dead']);
  const holders=[...balances].filter(([address,value])=>!excluded.has(address)&&value>0n).map(([address,value])=>({address,amount:Number(formatEther(value)),creator:address===creator.toLowerCase()})).sort((a,b)=>b.amount-a.amount);
  return{holders,fees:Number(formatEther(fees)),platform:Number(formatEther(platform)),buyback:Number(formatEther(buyback)),firstBuy};
}

export function indexedTokenBalance(events:HistoryEvent[],token:string,wallet:string):bigint{
 let balance=0n;
 for(const event of events){
  if(event.event_name!=='Transfer'||event.address.toLowerCase()!==token.toLowerCase())continue;
  const value=BigInt(String(event.args.value));
  if(String(event.args.to).toLowerCase()===wallet.toLowerCase())balance+=value;
  if(String(event.args.from).toLowerCase()===wallet.toLowerCase())balance-=value;
 }
 return balance;
}
