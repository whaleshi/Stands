import {useWalletTokenData} from '../hooks/useWalletTokenData';
import {useWalletAuth} from '../hooks/useWalletAuth';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAccount,useDisconnect} from 'wagmi';
import {useChainModal,useConnectModal} from '@rainbow-me/rainbowkit';
import {ProductContext} from '../stores/product-context';
import {ProductError,type Store} from '../lib/domain';
import {api} from '../lib/api';
import {runtime} from '../config/runtime';
import {readRoute} from '../app/routes';
const blank=():Store=>({version:2,revision:0,tokens:[],balance:0,holdings:{},withdrawals:[],events:[]});
export default function LiveProduct({children}:{children:ReactNode}){
 const account=useAccount(),{disconnect}=useDisconnect(),{openConnectModal}=useConnectModal(),{openChainModal}=useChainModal();
 const auth=useWalletAuth(account.address),client=useQueryClient();
 const [route,setRoute]=useState(()=>readRoute(location.pathname)),[now,setNow]=useState(Date.now()),[online,setOnline]=useState(navigator.onLine);
 const currentAddress=useRef(account.address);currentAddress.current=account.address;
 const minimumBlock=useRef<bigint|undefined>(undefined);
 useEffect(()=>{minimumBlock.current=undefined;},[account.address]);
 useEffect(()=>{const navigate=()=>setRoute(readRoute(location.pathname)),connection=()=>setOnline(navigator.onLine),id=setInterval(()=>setNow(Date.now()),1000);window.addEventListener('popstate',navigate);window.addEventListener('stands:navigate',navigate);window.addEventListener('online',connection);window.addEventListener('offline',connection);return()=>{clearInterval(id);window.removeEventListener('popstate',navigate);window.removeEventListener('stands:navigate',navigate);window.removeEventListener('online',connection);window.removeEventListener('offline',connection);};},[]);
 const health=useQuery({queryKey:['health',runtime.chainId],queryFn:({signal})=>api.health(signal),enabled:online});
 const available=online&&health.data?.projectionReady&&health.data.chainId===runtime.chainId;
 const view=route.page==='markets'?'markets':'list';
 const needsList=route.page==='discover'||route.page==='markets'||route.page==='ideas'||(route.page==='create'&&new URLSearchParams(location.search).has('idea'));
 const list=useQuery({queryKey:['tokens',runtime.chainId,view],queryFn:({signal})=>api.tokens(view,signal),enabled:!!available&&needsList});
 const address=account.address?.toLowerCase();
 const tokenKey=['token',runtime.chainId,route.id,address];
 const detail=useQuery({queryKey:tokenKey,queryFn:({signal})=>api.token(route.id!,address,signal,minimumBlock.current),enabled:!!available&&route.page==='detail'&&!!route.id});
 const portfolio=useQuery({queryKey:['portfolio',runtime.chainId,address],queryFn:({signal})=>api.portfolio(address!,signal,minimumBlock.current),enabled:!!available&&route.page==='profile'&&!!address});
 const platform=useQuery({queryKey:['platform',runtime.chainId],queryFn:({signal})=>api.platform(signal),enabled:!!available&&route.page==='platform'});
 const active=route.page==='platform'?platform:route.page==='detail'?detail:route.page==='profile'&&address?portfolio:needsList?list:health;
 let store=route.page==='profile'&&address&&portfolio.data?portfolio.data:blank();
 if(route.page==='detail'&&detail.data)store={...blank(),revision:detail.data.revision,tokens:[detail.data.token]};
 if(route.page==='platform'&&platform.data?.token)store={...blank(),revision:platform.data.revision,tokens:[platform.data.token]};
 const walletData=useWalletTokenData(store,account.address,account.isConnected&&account.chainId===runtime.chainId&&online);
 store=walletData.store;
 const serviceError=health.isPending?'loading':health.isError?health.error.message:
  health.data?.chainId!==runtime.chainId?'chainMismatch':!health.data?.projectionReady?'protocolNotConfigured':
  active.isPending&&!(route.page==='detail'&&!route.id)?'loading':active.error?.message==='indexerCatchingUp'&&!active.data?'loading':active.error?.message??'';
 async function refreshStore(block?:bigint,target?:string){
  if(block!==undefined&&(minimumBlock.current===undefined||block>minimumBlock.current))minimumBlock.current=block;
  void client.invalidateQueries({queryKey:['wallet-token']});
  const selected=target??route.id;
  let next=blank();
  if(selected){
   const key=['token',runtime.chainId,selected.toLowerCase(),address];
   await client.cancelQueries({queryKey:key});
   const data=await client.fetchQuery({queryKey:key,queryFn:({signal})=>api.token(selected,address,signal,minimumBlock.current),staleTime:0});
   next={...next,revision:data.revision,tokens:[data.token]};
  }
  if(currentAddress.current!==account.address)throw new Error('accountChanged');
  for(const key of ['tokens','portfolio','platform','chart','trades'])void client.invalidateQueries({queryKey:[key]});
  return next;
 }
 const wrongChain=account.isConnected&&account.chainId!==runtime.chainId;
 return <ProductContext.Provider value={{store:{...store,identity:auth.identity,payoutWallet:auth.authenticated?account.address:undefined},summaries:list.data?.items,
 issueEndorsement:auth.endorsement,refresh:refreshStore,balanceExact:walletData.balanceExact,authenticated:auth.authenticated,authBusy:auth.busy,authError:auth.error,xConfigured:auth.xConfigured,login:auth.login,linkX:auth.linkX,unlinkX:auth.unlinkX,wallet:account.isConnected,address:account.address||'',live:true,balanceReady:walletData.balanceReady,walletError:false,serviceError,indexerBlock:health.data?.indexedBlock??null,wrongChain,now,online,storageError:false,connect:()=>{if(!account.isConnected)openConnectModal?.();else if(wrongChain)openChainModal?.();},disconnect:()=>{void auth.logout().catch(()=>{});disconnect();},update:()=>{throw new ProductError('protocolNotConfigured');}}}>{children}</ProductContext.Provider>;
}
