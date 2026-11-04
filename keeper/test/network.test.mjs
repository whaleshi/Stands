import test from 'node:test';
import assert from 'node:assert/strict';
import {networkPolicy,assertRpcUrl,ELYSIUM_GENESIS} from '../network.mjs';
import {ViemKeeperAdapter} from '../viem-adapter.mjs';
import {privateKeyToAccount} from 'viem/accounts';
import {parseTransaction} from 'viem';

test('network opt-in keeps local default and pins public Elysium chain and genesis',()=>{
  assert.equal(networkPolicy().chainId,31337);
  assert.throws(()=>networkPolicy({chainId:99901}),/31337/);
  assert.throws(()=>networkPolicy({network:'elysium',chainId:999}),/99901/);
  assert.equal(networkPolicy({network:'elysium',chainId:99901}).genesisHash,ELYSIUM_GENESIS);
  assert.throws(()=>assertRpcUrl('https://rpc.example.com','local'),/loopback/);
  assert.doesNotThrow(()=>assertRpcUrl('https://rpc.example.com','elysium'));
  assert.throws(()=>assertRpcUrl('http://rpc.example.com','elysium'),/HTTPS/);
});
test('explicit Elysium signing binds the serialized transaction to 99901',async()=>{
  const account=privateKeyToAccount('0x'+'01'.padStart(64,'0'));
  const address='0x0000000000000000000000000000000000000009';
  const adapter=new ViemKeeperAdapter({network:'elysium',chainId:99901,rpcUrl:'https://rpc.example.com',account,addresses:{access:address,revenue:address}});
  adapter.public={getChainId:async()=>99901,getBlock:async()=>({hash:ELYSIUM_GENESIS}),readContract:async()=>account.address};
  adapter.wallet={prepareTransactionRequest:async request=>{assert.equal(request.chain.id,99901);return {to:request.to,data:request.data,value:0n,nonce:request.nonce,chainId:request.chain.id,type:'legacy',gas:100000n,gasPrice:1n};},signTransaction:request=>account.signTransaction(request)};
  const signed=await adapter.sign(await adapter.buildCall({kind:'realizeFees'}),3);
  assert.equal(parseTransaction(signed.raw).chainId,99901);assert.equal(parseTransaction(signed.raw).nonce,3);
});
test('public adapter selects 99901 and refuses wrong chain or genesis before broadcast',async()=>{
  const adapter=new ViemKeeperAdapter({network:'elysium',chainId:99901,rpcUrl:'https://rpc.example.com',addresses:{}});
  assert.equal(adapter.chain.id,99901);
  let sends=0;
  adapter.public={getChainId:async()=>999,getBlock:async()=>({hash:ELYSIUM_GENESIS}),sendRawTransaction:async()=>{sends++;}};
  await assert.rejects(adapter.broadcast('0x00'),/chain/);assert.equal(sends,0);
  adapter.public.getChainId=async()=>99901;adapter.public.getBlock=async()=>({hash:'0xwrong'});
  await assert.rejects(adapter.broadcast('0x00'),/genesis/);assert.equal(sends,0);
  adapter.public.getBlock=async()=>({hash:ELYSIUM_GENESIS});await adapter.broadcast('0x00');assert.equal(sends,1);
});
test('separate broadcaster receives the unchanged signed bytes after network verification',async()=>{
  const adapter=new ViemKeeperAdapter({network:'elysium',chainId:99901,rpcUrl:'https://read.example.com',broadcastRpcUrls:['https://write.example.com'],addresses:{}});
  let sends=0;
  adapter.public={sendRawTransaction:async()=>assert.fail('reader must not broadcast')};
  adapter.broadcastClient={getChainId:async()=>99901,getBlock:async()=>({hash:ELYSIUM_GENESIS}),sendRawTransaction:async({serializedTransaction})=>{sends++;assert.equal(serializedTransaction,'0x1234');return '0xhash';}};
  assert.equal(await adapter.broadcast('0x1234'),'0xhash');assert.equal(sends,1);
  adapter.broadcastClient.getChainId=async()=>999;
  await assert.rejects(adapter.broadcast('0x1234'),/chain/);assert.equal(sends,1);
});
test('pending nonce includes the broadcaster queue and propagates uncertainty',async()=>{
  const adapter=new ViemKeeperAdapter({network:'elysium',chainId:99901,rpcUrl:'https://read.example.com',addresses:{},account:{address:'0x0000000000000000000000000000000000000001'}});
  adapter.public={getTransactionCount:async()=>7};
  adapter.broadcastClient={getTransactionCount:async()=>9};
  assert.equal(await adapter.getPendingNonce(),9);
  adapter.broadcastClient.getTransactionCount=async()=>{throw Error('unavailable')};
  await assert.rejects(adapter.getPendingNonce(),/unavailable/);
});
