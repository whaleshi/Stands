import {multicall3Abi,type Address,type PublicClient} from 'viem';
import {abis,stands} from './contracts';
import {MULTICALL3_ADDRESS} from '../config/multicall';
export const WALLET_BALANCE_INTERVAL=5000;
export type WalletBalances={native?:string;tokens:Record<string,{balance?:string;claimable?:string}>};
export async function readWalletBalances(client:Pick<PublicClient,'multicall'>,address:Address,tokens:{id:string;address:string}[],previous?:WalletBalances):Promise<WalletBalances>{
 const rows=await client.multicall({multicallAddress:MULTICALL3_ADDRESS,allowFailure:true,contracts:[
  {address:MULTICALL3_ADDRESS,abi:multicall3Abi,functionName:'getEthBalance',args:[address]},
  ...tokens.flatMap(token=>[
   {address:token.address as Address,abi:abis.token,functionName:'balanceOf',args:[address]},
   {address:stands.addresses.revenue,abi:abis.revenue,functionName:'claimable',args:[BigInt(token.id),address]},
  ]),
 ]});
 const result=(index:number)=>{const row=rows[index];return row?.status==='success'&&typeof row.result==='bigint'?row.result.toString():undefined;};
 const balances={...previous?.tokens};
 tokens.forEach((token,index)=>{
  const key=token.address.toLowerCase(),old=balances[key];
  balances[key]={balance:result(1+index*2)??old?.balance,claimable:result(2+index*2)??old?.claimable};
 });
 return {native:result(0)??previous?.native,tokens:balances};
}
