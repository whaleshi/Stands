import { launchHistory } from '../../server/launch-history';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeAbiParameters, encodeAbiParameters, encodeEventTopics, hashTypedData, parseEther, verifyTypedData, zeroAddress, type PublicClient, type WalletClient, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { abis, endorsementTypedData, stands } from '../../src/lib/contracts';
import { claimStandsFees, createStandsToken, quoteStands, slippageMinimum, swapStands, type Launch } from '../../src/lib/stands-client';
import { confirmHookLaunch, prepareHookLaunch } from '../../src/lib/custom-launch-client';
import { issueEndorsement } from '../../server/endorsement';
const walletAccount = privateKeyToAccount(generatePrivateKey());
const launch: Launch = {token:'0x1111111111111111111111111111111111111111',dev:walletAccount.address,vault:'0x2222222222222222222222222222222222222222',poolId:('0x'+'a'.repeat(64)) as Hex,createdAt:1n,targetXId:2107509187345575936n,buyBps:100,sellBps:200,mode:1};
const key={currency0:zeroAddress,currency1:launch.token,fee:0,tickSpacing:60,hooks:stands.addresses.hook};
const metadataURI='ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3ucene3bdvoyqgfc6q7kp27di';
const tx=('0x'+'b'.repeat(64)) as Hex;
const launchTopics=encodeEventTopics({abi:abis.factory,eventName:'LaunchCreated',args:{launchId:1n,token:launch.token,dev:launch.dev}});
const launchData=encodeAbiParameters([{type:'address'},{type:'bytes32'},{type:'uint256'},{type:'uint8'},{type:'uint16'},{type:'uint16'},{type:'uint64'},{type:'string'}],[launch.vault,launch.poolId,launch.targetXId,1,100,200,1n,metadataURI]);
function fixture() {
 const requests:Record<string,unknown>[]=[],writes:Record<string,unknown>[]=[],reads:string[]=[];
 const receipt={status:'success',transactionHash:tx,logs:[{address:stands.addresses.factory,data:launchData,topics:launchTopics}]};
 const client={getChainId:async()=>99901,getBlock:async()=>({hash:stands.genesisHash,number:20n,timestamp:BigInt(Math.floor(Date.now()/1000))}),readContract:async(p:{functionName:string})=>{reads.push(p.functionName);return p.functionName==='poolKey'?key:0n},
 simulateContract:async(p:Record<string,unknown>)=>{requests.push(p);return{request:p,result:p.functionName==='quoteExactInput'?[1000n,100n,123n]:p.functionName==='quoteExactInputSingle'?[1000n,50000n]:1n}},waitForTransactionReceipt:async(p:{confirmations:number;pollingInterval:number})=>{assert.equal(p.confirmations,1);assert.equal(p.pollingInterval,1000);return receipt}} as unknown as PublicClient;
 const wallet={account:walletAccount,chain:{id:99901},getChainId:async()=>99901,getAddresses:async()=>[walletAccount.address],writeContract:async(p:Record<string,unknown>)=>{writes.push(p);return tx}} as unknown as WalletClient;
 return{client,wallet,requests,writes,reads,receipt};
}
test('creation uses exact X ID and basis points; launch ID comes from a confirmed factory event',async()=>{
 const f=fixture();const result=await createStandsToken(f.client,f.wallet,{name:'Real launch',symbol:'REAL',metadataURI,targetXId:launch.targetXId.toString(),buyPercent:1,sellPercent:2,initialBuy:'0',firstBuyMinOut:0n});
 assert.equal(result.launchId,1n);assert.equal(result.token,launch.token);
 const p=f.requests[0];assert.equal(p.address,stands.addresses.factory);assert.deepEqual(p.args,['Real launch','REAL',metadataURI,launch.targetXId,100,200,0n,(p.args as unknown[])[7]]);assert.equal(p.value,0n);
 await createStandsToken(f.client,f.wallet,{name:'Initial buy',symbol:'BUY',metadataURI,targetXId:'0',buyPercent:1,sellPercent:1,initialBuy:'0.001'});
 assert.equal(f.requests[1].value,parseEther('0.001'));assert.equal((f.requests[1].args as unknown[])[6],1n);
 await assert.rejects(createStandsToken(f.client,f.wallet,{name:'x',symbol:'X',metadataURI,targetXId:'0',buyPercent:1,sellPercent:1,initialBuy:'0.001',firstBuyMinOut:0n}),/amount/);
});
test('V4 creation rejects a stale chain head before asking the wallet to sign',async()=>{
 const f=fixture();
 const latest=f.client.getBlock;
 f.client.getBlock=(async()=>({...await latest(),timestamp:BigInt(Math.floor(Date.now()/1000)-215)})) as typeof latest;
 await assert.rejects(prepareHookLaunch(f.client,walletAccount.address,{
   config:{name:'Real launch',symbol:'REAL',metadataURI,wholeSupply:4096n,treasury:launch.vault,buyBps:400,sellBps:400,projectBps:8000},
   value:0n,minimumOut:0n,manual:true,
 }),/launchNetworkDelayed/);
 assert.equal(f.requests.length,0);
});
test('V4 confirmation finds a mined failure even if another RPC cannot see the transaction',async()=>{
 const f=fixture();
 f.receipt.status='reverted';
 const live={waitForTransactionReceipt:async()=>f.receipt} as unknown as Pick<PublicClient,'waitForTransactionReceipt'>;
 const behind={waitForTransactionReceipt:async()=>{throw new Error('Transaction not found')}};
 assert.equal((await confirmHookLaunch({hash:tx,creator:walletAccount.address},[behind,live])).state,'failed');
});
test('router quotes are eth_call simulations; sell approvals use exact amount and Router spender',async()=>{
 const original=stands.uniswapV4;stands.uniswapV4=undefined;
 try {
 const f=fixture();const q=await quoteStands(f.client,walletAccount.address,1n,true,100n);
 assert.equal(f.writes.length,0);assert.equal(q.output,1000n);assert.equal(slippageMinimum(q.output,100),990n);
 await swapStands(f.client,f.wallet,1n,false,parseEther('1'),1n,BigInt(Math.floor(Date.now()/1000)+300));
 assert.equal(f.writes[0].address,launch.token);assert.equal(f.writes[0].functionName,'approve');assert.deepEqual(f.writes[0].args,[stands.addresses.router,parseEther('1')]);
 assert.equal(f.writes[1].address,stands.addresses.router);assert.equal(f.writes[1].value,0n);
 assert.throws(()=>slippageMinimum(1n,100),/amount/);
 } finally { stands.uniswapV4=original; }
});
test('Universal V4 deployment quotes with the user and sells with bounded Permit2 approvals',async()=>{
 const original=stands.uniswapV4;
 const permit2='0x000000000022D473030F116dDEE9F6B43aC78BA3',quoter='0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5';
 stands.uniswapV4={router:{address:stands.addresses.router},quoter:{address:quoter},permit2:{address:permit2}};
 try {
   const f=fixture();
   const read=async({functionName,address}:{functionName:string;address:string})=>
     functionName==='poolKey'?key:address===permit2?[0n,0,0]:0n;
   (f.client as unknown as {readContract:typeof read}).readContract=read;
   const deadline=BigInt(Math.floor(Date.now()/1000)+300);
   const q=await quoteStands(f.client,walletAccount.address,1n,false,100n,deadline);
   assert.equal(q.output,1000n);
   assert.equal(f.requests[0].address,quoter);
   assert.equal(f.requests[0].account,walletAccount.address);
   assert.equal(f.writes.length,0);
   await swapStands(f.client,f.wallet,1n,false,100n,990n,deadline);
   assert.deepEqual(f.writes.map(({address,functionName})=>[address,functionName]),[
     [launch.token,'approve'],[permit2,'approve'],[stands.addresses.router,'execute'],
   ]);
   assert.deepEqual(f.writes[0].args,[permit2,100n]);
   assert.deepEqual(f.writes[1].args,[launch.token,stands.addresses.router,100n,Number(deadline)]);
   const [command,[input]]=f.writes[2].args as [Hex,Hex[],bigint];
   const [actions,params]=decodeAbiParameters([{type:'bytes'},{type:'bytes[]'}],input);
   assert.equal(command,'0x10');
   assert.equal(actions,'0x060c0f');
   assert.deepEqual(decodeAbiParameters([{type:'address'},{type:'uint256'}],params[1]),[launch.token,100n]);
   assert.deepEqual(decodeAbiParameters([{type:'address'},{type:'uint256'}],params[2]),[zeroAddress,990n]);
   assert.equal(f.writes[2].value,0n);
 } finally { stands.uniswapV4=original; }
});
test('chain mismatch and reverted receipts cannot produce a successful claim',async()=>{
 const f=fixture();(f.wallet as unknown as {getChainId:()=>Promise<number>}).getChainId=async()=>1;
 await assert.rejects(claimStandsFees(f.client,f.wallet,1n),/chainMismatch/);assert.equal(f.writes.length,0);
 const g=fixture();g.receipt.status='reverted';await assert.rejects(claimStandsFees(g.client,g.wallet,1n),/transactionFailed/);
});
test('endorsement signing binds verified X identity, wallet, launch, chain, nonce and signer epoch',async()=>{
 const signerKey=generatePrivateKey(),signer=privateKeyToAccount(signerKey),f=fixture();
 const read=async({functionName}:{functionName:string})=>({getLaunch:launch,identitySigner:signer.address,identitySigningEnabled:true,signerEpoch:4n,launchState:[launch.dev,launch.targetXId,zeroAddress,1n,0n,0n,false]}[functionName]);
 (f.client as unknown as {readContract:typeof read}).readContract=read;
 const input={launchId:'1',wallet:walletAccount.address,verifiedXId:launch.targetXId.toString()};
 const a=await issueEndorsement(input,{client:f.client,key:signerKey}),b=await issueEndorsement(input,{client:f.client,key:signerKey});
 assert.notEqual(a.payload.nonce,b.payload.nonce);assert.equal(a.payload.targetXId,input.verifiedXId);assert.equal(a.payload.recipientWallet,walletAccount.address);
 const p=a.payload;const typed=endorsementTypedData({launchId:BigInt(p.launchId),targetXId:BigInt(p.targetXId),recipientWallet:p.recipientWallet as Hex,nonce:BigInt(p.nonce),deadline:BigInt(p.deadline),signerEpoch:BigInt(p.signerEpoch)});
 assert.equal(await verifyTypedData({...typed,address:signer.address,signature:a.signature}),true);
 assert.equal(typed.domain.verifyingContract,stands.addresses.revenue);assert.equal(typed.domain.chainId,99901);assert.ok(hashTypedData(typed));
 await assert.rejects(issueEndorsement({...input,verifiedXId:'99'},{client:f.client,key:signerKey}),{code:'identity'});
 await assert.rejects(issueEndorsement(input,{client:f.client,key:generatePrivateKey()}),{code:'endorsementSignerMismatch'});
 await assert.rejects(issueEndorsement(input,{client:f.client,key:''}),{code:'endorsementSignerNotConfigured'});
});

test('indexed token holders and buyback routing use real events without synthetic balances',()=>{
 const events=[
  {address:launch.token,event_name:'Transfer',args:{from:zeroAddress,to:launch.vault,value:parseEther('100').toString()}},
  {address:launch.token,event_name:'Transfer',args:{from:launch.vault,to:launch.dev,value:parseEther('2').toString()}},
  {address:stands.addresses.revenue,event_name:'FeeCredited',args:{launchId:'1',fee:parseEther('10').toString(),platform:parseEther('3').toString()}},
  {address:stands.addresses.revenue,event_name:'BuybackRouted',args:{launchId:'1',amount:parseEther('2').toString(),toBudget:false}},
  {address:stands.addresses.revenue,event_name:'BuybackRouted',args:{launchId:'1',amount:parseEther('4.5').toString(),toBudget:true}},
 ];
 const history=launchHistory(events,launch.token,launch.dev,launch.vault,stands.addresses.manager,'1');
 assert.equal(history.holders.length,1);assert.equal(history.holders[0].amount,2);assert.equal(history.holders[0].creator,true);
 assert.equal(history.fees,10);assert.equal(history.platform,5);assert.equal(history.buyback,4.5);
});

test('platform-fees handoff includes the seven-argument platform creation and five-source accounting ABI',()=>{
 const method=abis.factory.find(x=>x.type==='function'&&x.name==='createPlatformToken');
 assert.ok(method&&method.type==='function');
 assert.deepEqual(method.inputs.map(i=>i.type),['string','string','string','uint16','uint16','uint256','uint256']);
 assert.ok(abis.revenue.some(x=>x.type==='function'&&x.name==='BUYBACK_SOURCE_COUNT'));
});
