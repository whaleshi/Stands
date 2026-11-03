import {formatEther} from 'viem';
import type {Withdrawal} from '../src/lib/domain';
import type {MarketEvent} from './pool-market';
export async function claimHistory(events:MarketEvent[],revenue:string,wallet:string,blockTime:(event:MarketEvent)=>Promise<number>):Promise<Withdrawal[]>{
 const records:Withdrawal[]=[];
 for(const event of [...events].reverse()){
  if(event.event_name!=='FeesClaimed'||event.address.toLowerCase()!==revenue.toLowerCase()||String(event.args.wallet).toLowerCase()!==wallet.toLowerCase())continue;
  if(!event.transaction_hash||event.log_index===undefined)throw new Error('Missing claim event identity');
  const amounts=[['creator',event.args.creatorAmount],['recipient',event.args.endorserAmount]] as const;
  const at=await blockTime(event);
  for(const [role,raw] of amounts){
   if(typeof raw!=='string'||!/^\d+$/.test(raw))throw new Error('Invalid indexed claim amount');
   if(BigInt(raw)===0n)continue;
   records.push({id:event.transaction_hash+':'+event.log_index+':'+role,tokenId:String(event.args.launchId),role,amount:Number(formatEther(BigInt(raw))),wallet:String(event.args.wallet),at});
  }
 }
 return records;
}
