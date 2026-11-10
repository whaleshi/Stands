import type {PoolClient} from 'pg';
import {stands} from '../src/lib/contracts';
import type {PlatformFunding,FundingSource} from '../src/lib/platform-funding';
import type {TimedEvent} from './processor';
type FundingContracts={vault:string;buyback:string;custom?:boolean};
const coreFunding:FundingContracts={vault:stands.addresses.revenue,buyback:stands.addresses.buyback};
export function fundingFromEvents(events:TimedEvent[],updatedAt:number,contracts=coreFunding):PlatformFunding{
 const result:PlatformFunding={updatedAt,collectedWei:'0',releasedWei:'0',pendingWei:'0',spentWei:'0',burnedWei:'0',externalFeeWei:'0',externalPlatformWei:'0',collections:[],buybacks:[],protocolFees:[]};
 let collected=0n,released=0n,spent=0n,burned=0n,externalFee=0n,externalPlatform=0n;
 for(const event of events){
  const a=event.args,at=Number(event.block_timestamp)*1000,id=event.transaction_hash+':'+event.log_index,txHash=event.transaction_hash;
  if(!txHash)throw Error('Indexed funding event missing transaction hash');
  if(event.address.toLowerCase()===contracts.vault.toLowerCase()){
   if(contracts.custom&&event.event_name==='TradeFees'){
    const amount=BigInt(a.buybackFee as string);
    if(amount>0n){collected+=amount;result.collections.push({id,source:'hook',amountWei:String(amount),at,txHash});}
    result.protocolFees.push({amountWei:String(a.fee),at});
   }
   if(!contracts.custom&&event.event_name==='BuybackRouted'&&a.toBudget===true){
    const source=(['self','invite','expired','external','platform'] as FundingSource[])[Number(a.source)];
    if(!source)throw Error('Unknown buyback funding source');
    collected+=BigInt(a.amount as string);result.collections.push({id,source,amountWei:String(a.amount),at,txHash});
   }
   if(event.event_name==='BuybackReleased')released+=BigInt(a.amount as string);
   if(!contracts.custom&&event.event_name==='ExternalFeeCredited'){externalFee+=BigInt(a.fee as string);externalPlatform+=BigInt(a.platform as string);}
   if(!contracts.custom&&event.event_name==='FeeCredited')result.protocolFees.push({amountWei:String(a.fee),at});
  }
  if(event.address.toLowerCase()===contracts.buyback.toLowerCase()&&event.event_name==='BuybackBurned'){
   spent+=BigInt(a.hypeSpent as string);burned+=BigInt(a.tokensBurned as string);
   result.buybacks.push({id,spentWei:String(a.hypeSpent),burnedWei:String(a.tokensBurned),at,txHash});
  }
 }
 if(released>collected||spent!==released)throw Error('Incomplete indexed buyback history');
 return {...result,collectedWei:String(collected),releasedWei:String(released),pendingWei:String(collected-released),spentWei:String(spent),burnedWei:String(burned),externalFeeWei:String(externalFee),externalPlatformWei:String(externalPlatform)};
}
export async function processFunding(db:PoolClient,deployment:string,through:bigint,at:bigint,contracts=coreFunding){
 const eventsToRead=contracts.custom?['TradeFees','BuybackReleased','BuybackBurned']:['BuybackRouted','BuybackReleased','ExternalFeeCredited','FeeCredited','BuybackBurned'];
 const events=(await db.query(`SELECT * FROM stands_events WHERE deployment_id=$1 AND block_number<=$2 AND address=ANY($3::text[]) AND event_name=ANY($4::text[]) ORDER BY block_number,log_index`,[deployment,String(through),[contracts.vault.toLowerCase(),contracts.buyback.toLowerCase()],eventsToRead])).rows as TimedEvent[];
 await db.query('INSERT INTO stands_platform_funding VALUES($1,$2) ON CONFLICT(deployment_id) DO UPDATE SET data=$2',[deployment,JSON.stringify(fundingFromEvents(events,Number(at)*1000,contracts))]);
}
