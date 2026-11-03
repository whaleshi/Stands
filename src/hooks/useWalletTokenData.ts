import {useQuery,useQueryClient} from '@tanstack/react-query';
import {formatEther,type Address} from 'viem';
import {standsClient} from '../lib/stands-client';
import {runtime} from '../config/runtime';
import {readWalletBalances,WALLET_BALANCE_INTERVAL,type WalletBalances} from '../lib/wallet-balances';
import type {Store} from '../lib/domain';
// Retain successful balances across page/token-list changes, scoped to this wallet.
export function useWalletTokenData(store:Store,address:Address|undefined,enabled:boolean){
 const client=useQueryClient();
 const cacheKey=['wallet-balance-cache',runtime.chainId,address?.toLowerCase()];
 const tokenKey=store.tokens.map(t=>t.address.toLowerCase()).sort().join(',');
 const cached=useQuery<WalletBalances>({queryKey:cacheKey,enabled:false,staleTime:Infinity});
 useQuery({
  queryKey:['wallet-token',runtime.chainId,address?.toLowerCase(),tokenKey],
  enabled:enabled&&!!address,
  staleTime:WALLET_BALANCE_INTERVAL,
  refetchInterval:WALLET_BALANCE_INTERVAL,
  refetchOnWindowFocus:false,
  refetchOnReconnect:false,
  retry:false,
  queryFn:async({signal})=>{
   const next=await readWalletBalances(standsClient,address!,store.tokens,client.getQueryData<WalletBalances>(cacheKey));
   signal.throwIfAborted();
   client.setQueryData(cacheKey,next);
   return next;
  },
 });
 // A new page changes the batch contents, but must not clear the native balance.
 const data=enabled?cached.data:undefined;
 const holdings:Store['holdings']={};
 const tokens=store.tokens.map(token=>{
  const value=data?.tokens[token.address.toLowerCase()];
  if(value?.balance!==undefined)holdings[token.id]=Number(formatEther(BigInt(value.balance)));
  return {...token,onchain:token.onchain?{...token.onchain,walletBalance:value?.balance,claimable:value?.claimable}:undefined};
 });
 const native=data?.native;
 return {store:{...store,tokens,holdings,balance:native===undefined?0:Number(formatEther(BigInt(native)))},balanceExact:native===undefined?undefined:formatEther(BigInt(native)),balanceReady:native!==undefined};
}
