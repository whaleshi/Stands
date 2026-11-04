import '../server/config';
import { hashTypedData } from 'viem';
import { abis, stands, endorsementTypedData } from '../src/lib/contracts';
import { standsClient, verifyStandsDeployment } from '../src/lib/stands-client';
await verifyStandsDeployment(standsClient);
const block = await standsClient.getBlock();
const read=(address:`0x${string}`,abi:typeof abis.factory,functionName:string,args:readonly unknown[]=[])=>standsClient.readContract({address,abi,functionName,args,blockNumber:block.number!});
await Promise.all(['factory','hook','revenue','buyback','router'].map(async key=>{
 const actual=await read(stands.addresses.access,abis.access,key);
 if(String(actual).toLowerCase()!==stands.addresses[key as keyof typeof stands.addresses].toLowerCase())throw new Error('Core binding mismatch: '+key);
}));
const [count,signer,epoch,signingEnabled,paused,sourceCount]=await Promise.all([
 read(stands.addresses.factory,abis.factory,'launchCount'),read(stands.addresses.access,abis.access,'identitySigner'),read(stands.addresses.access,abis.access,'signerEpoch'),read(stands.addresses.access,abis.access,'identitySigningEnabled'),read(stands.addresses.access,abis.access,'newLaunchPaused'),read(stands.addresses.revenue,abis.revenue,'BUYBACK_SOURCE_COUNT'),
]);
if(sourceCount!==5n)throw new Error('Universal V4 requires five buyback sources');
const bindings=[
 ['factory','manager','manager'],['factory','router','router'],['factory','quoter','quoter'],
 ['buyback','manager','manager'],['buyback','router','router'],['buyback','quoter','quoter'],
] as const;
for(const [contract,method,target] of bindings){
 const abi=abis[contract];
 if(!abi.some(item=>item.type==='function'&&item.name===method))continue;
 const actual=await read(stands.addresses[contract],abi,method);
 if(String(actual).toLowerCase()!==stands.addresses[target].toLowerCase())throw new Error('Universal V4 binding mismatch: '+contract+'.'+method);
}
const routerManager=await read(stands.addresses.router,[{type:'function',name:'poolManager',stateMutability:'view',inputs:[],outputs:[{type:'address'}]}],'poolManager');
if(String(routerManager).toLowerCase()!==stands.addresses.manager.toLowerCase())throw new Error('Universal Router Manager mismatch');
const typed=endorsementTypedData({launchId:1n,targetXId:1n,recipientWallet:stands.addresses.factory,nonce:0n,deadline:block.timestamp+300n,signerEpoch:epoch as bigint});
const digest=await read(stands.addresses.revenue,abis.revenue,'endorsementDigest',[typed.message]);
if(digest!==hashTypedData(typed))throw new Error('Endorsement digest mismatch');
console.log(JSON.stringify({readOnly:true,chainId:stands.chainId,genesisMatched:true,codeHashesMatched:Object.keys(stands.addresses).length,coreBindingsMatched:true,endorsementDigestMatched:true,block:String(block.number),launchCount:String(count),buybackSourceCount:Number(sourceCount),identitySigner:signer,signingEnabled,newLaunchPaused:paused}));
