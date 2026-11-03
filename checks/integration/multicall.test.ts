import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {decodeFunctionData,encodeFunctionResult,multicall3Abi,type Hex} from 'viem';
import {createStandsClient} from '../../src/lib/stands-client';
import {abis,stands} from '../../src/lib/contracts';
import {MULTICALL3_ADDRESS} from '../../src/config/multicall';
import {indexedTokenBalance} from '../../server/launch-history';
test('concurrent contract reads use one Multicall3 eth_call; account-based simulation remains direct',async t=>{
 const requests:{to:string;from?:string}[]=[];
 const server=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  const input=JSON.parse(body),call=input.params[0];requests.push(call);
  let result:Hex;
  if(call.to.toLowerCase()===MULTICALL3_ADDRESS.toLowerCase()){
   const decoded=decodeFunctionData({abi:multicall3Abi,data:call.data});
   assert.equal(decoded.functionName,'aggregate3');
   const calls=(decoded.args as unknown as [{target:string}[]])[0];assert.equal(calls.length,2);
   result=encodeFunctionResult({abi:multicall3Abi,functionName:'aggregate3',result:calls.map(c=>({success:true,returnData:c.target.toLowerCase()===stands.addresses.factory.toLowerCase()?encodeFunctionResult({abi:abis.factory,functionName:'launchCount',result:2n}):encodeFunctionResult({abi:abis.access,functionName:'identitySigningEnabled',result:true})}))});
  }else result=encodeFunctionResult({abi:abis.access,functionName:'identitySigningEnabled',result:true});
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({jsonrpc:'2.0',id:input.id,result}));
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const client=createStandsClient([`http://127.0.0.1:${(server.address() as AddressInfo).port}`]);
 const values=await Promise.all([
  client.readContract({address:stands.addresses.factory,abi:abis.factory,functionName:'launchCount'}),
  client.readContract({address:stands.addresses.access,abi:abis.access,functionName:'identitySigningEnabled'}),
 ]);
 assert.deepEqual(values,[2n,true]);assert.equal(requests.length,1);assert.equal(requests[0].to.toLowerCase(),MULTICALL3_ADDRESS.toLowerCase());
 const result=await client.simulateContract({address:stands.addresses.access,abi:abis.access,functionName:'identitySigningEnabled',account:'0x1111111111111111111111111111111111111111'});
 assert.equal(result.result,true);assert.equal(requests.length,2);assert.equal(requests[1].to.toLowerCase(),stands.addresses.access.toLowerCase());assert.equal(requests[1].from,'0x1111111111111111111111111111111111111111');
});
test('portfolio token discovery derives holdings from indexed Transfers without balanceOf RPC reads',()=>{
 const events=[
 {address:'0xToken',event_name:'Transfer',args:{from:'0xZero',to:'0xWallet',value:'100'}},
 {address:'0xToken',event_name:'Transfer',args:{from:'0xWallet',to:'0xOther',value:'30'}},
 {address:'0xOtherToken',event_name:'Transfer',args:{from:'0xOther',to:'0xWallet',value:'1000'}},
 ];
 assert.equal(indexedTokenBalance(events,'0xtoken','0xwallet'),70n);
 assert.equal(indexedTokenBalance(events,'0xtoken','0xNobody'),0n);
});
