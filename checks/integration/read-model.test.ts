import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import pg from 'pg';
import {encodeEventTopics,encodeAbiParameters,getAbiItem,numberToHex,zeroAddress,type PublicClient,type Abi,type Hash} from 'viem';
import {schema} from '../../server/db';
import {indexOnce} from '../../indexer/engine';
import {revenueState} from '../../indexer/processor';
import {createDatabaseProjection} from '../../server/database-projection';
import {abis,hookLaunch,stands} from '../../src/lib/contracts';
import {customLaunchDeployment,type Deployment} from '../../server/config';
import {marketCapUsd} from '../../src/lib/market';
const hasPg=spawnSync('initdb',['--version']).status===0;
test('materialized index is atomic, idempotent, reorg-safe and serves SQL-only paginated APIs',{skip:!hasPg},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'stands-readmodel-'));
 const probe=createServer().listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;await new Promise<void>(r=>probe.close(()=>r()));
 const run=(cmd:string,args:string[])=>{const p=spawnSync(cmd,args,{encoding:'utf8'});assert.equal(p.status,0,p.stderr||p.stdout);};
 run('initdb',['-D',dir,'-A','trust','-U','stands_test','--no-locale','-E','UTF8']);
 run('pg_ctl',['-D',dir,'-l',join(dir,'postgres.log'),'-o',`-h 127.0.0.1 -p ${port} -k ${dir}`,'-w','start']);
 const pool=new pg.Pool({connectionString:`postgresql://stands_test@127.0.0.1:${port}/postgres`});
 t.after(async()=>{await pool.end();spawnSync('pg_ctl',['-D',dir,'-m','immediate','-w','stop']);await rm(dir,{recursive:true,force:true});});
 await pool.query(schema);
 const hash=(n:number)=>('0x'+n.toString(16).padStart(64,'0')) as Hash;
 let fork=false;
 const blockHash=(n:number)=>hash(n+(fork&&n>=2?100:0));
 const token='0x1111111111111111111111111111111111111111',vault='0x2222222222222222222222222222222222222222',dev='0x3333333333333333333333333333333333333333',wallet='0x4444444444444444444444444444444444444444',poolId=hash(999);
 const logs:any[]=[];
 const event=(abi:Abi,name:string,address:string,args:Record<string,unknown>,block:number,index:number)=>{
  const item=getAbiItem({abi,name}) as any;
  const complete:Record<string,unknown>={};for(const input of item.inputs)complete[input.name]=input.type==='string'?'ipfs://fixture-invalid-cid':input.type==='address'?zeroAddress:input.type==='bool'?false:input.type==='bytes32'?poolId:0n;
  Object.assign(complete,args);
  logs.push({address,blockNumber:BigInt(block),blockHash:blockHash(block),transactionHash:hash(1000+block),logIndex:index,data:encodeAbiParameters(item.inputs.filter((i:any)=>!i.indexed),item.inputs.filter((i:any)=>!i.indexed).map((i:any)=>complete[i.name])),topics:encodeEventTopics({abi,eventName:name,args:complete}),removed:false});
 };
 event(abis.manager,'Initialize',stands.addresses.manager,{id:poolId,sqrtPriceX96:1n<<96n},1,0);
 event(abis.token,'Transfer',token,{from:zeroAddress,to:vault,value:10n**27n},1,1);
 event(abis.revenue,'BuybackRouted',stands.addresses.revenue,{launchId:1n,source:1,amount:20n,toBudget:false,effectiveAt:1000n},1,2);
 event(abis.revenue,'FeeCredited',stands.addresses.revenue,{launchId:1n,fee:100n,creator:5n,reward:45n,platform:50n,buyback:0n,rewardPending:true},1,3);
 event(abis.hook,'FeeCharged',stands.addresses.hook,{launchId:1n,buy:true,amount:100n},1,4);
 event(abis.manager,'Swap',stands.addresses.manager,{id:poolId,amount0:-9900n,amount1:10000n,sqrtPriceX96:1n<<96n},1,5);
 event(abis.token,'Transfer',token,{from:vault,to:stands.addresses.manager,value:10000n},1,6);
 event(abis.token,'Transfer',token,{from:stands.addresses.manager,to:wallet,value:10000n},1,7);
 event(abis.factory,'LaunchCreated',stands.addresses.factory,{launchId:1n,token,dev,vault,poolId,targetXId:1n,mode:1,buyBps:100,sellBps:100,createdAt:1000n},1,8);
 event(abis.revenue,'EndorsementConfirmed',stands.addresses.revenue,{launchId:1n,targetXId:1n,recipientWallet:wallet,vested:45n,endorsedAt:1002n},2,0);
 event(abis.revenue,'FeesClaimed',stands.addresses.revenue,{launchId:1n,wallet,creatorAmount:0n,endorserAmount:45n},2,1);
 const platformToken='0x5555555555555555555555555555555555555555',platformPool=hash(888);
 event(abis.manager,'Initialize',stands.addresses.manager,{id:platformPool,sqrtPriceX96:1n<<96n},3,0);
 event(abis.token,'Transfer',platformToken,{from:zeroAddress,to:vault,value:10n**27n},3,1);
 event(abis.factory,'LaunchCreated',stands.addresses.factory,{launchId:2n,token:platformToken,dev,vault,poolId:platformPool,mode:2,createdAt:1003n},3,2);
 event(abis.manager,'Swap',stands.addresses.manager,{id:platformPool,amount0:-100n,amount1:100n,sqrtPriceX96:1n<<96n},3,3);
 event(abis.token,'Transfer',platformToken,{from:vault,to:stands.addresses.manager,value:100n},3,4);
 event(abis.token,'Transfer',platformToken,{from:stands.addresses.manager,to:wallet,value:100n},3,5);
 event(abis.buyback,'PlatformConfigured',stands.addresses.buyback,{launchId:2n,token:platformToken,poolId:platformPool,configuredAt:1003n},3,6);
 event(abis.manager,'Swap',stands.addresses.manager,{id:hash(777),amount0:-100n,amount1:100n,sqrtPriceX96:1n<<96n},3,7);
 let reads=0,fail=false;
 const manager=stands.addresses.manager.toLowerCase();
 const inRange=(from:bigint,to:bigint)=>logs.filter(log=>log.blockNumber>=from&&log.blockNumber<=to&&(!fork||log.blockNumber<2n));
 const rpc={getChainId:async()=>99901,getBlockNumber:async()=>4n,getBlock:async({blockNumber}:{blockNumber:bigint})=>({number:blockNumber,hash:blockHash(Number(blockNumber)),parentHash:blockHash(Number(blockNumber)-1),timestamp:1000n+blockNumber}),
 getLogs:async({address,fromBlock,toBlock}:{address:string[];fromBlock:bigint;toBlock:bigint})=>{
   if(fail)throw new Error('RPC unavailable');
   const addresses=address.map(value=>value.toLowerCase());
   assert.ok(!addresses.includes(manager),'the shared Manager must be filtered on the RPC');
   return inRange(fromBlock,toBlock).filter(log=>addresses.includes(log.address.toLowerCase()));
 },
 request:async({method,params:[filter]}:{method:string;params:[{address:string;fromBlock:Hash;toBlock:Hash;topics:[null,Hash[]]}]})=>{
   assert.equal(method,'eth_getLogs');
   assert.equal(filter.address.toLowerCase(),manager);
   assert.equal(filter.topics[0],null);
   return inRange(BigInt(filter.fromBlock),BigInt(filter.toBlock))
     .filter(log=>log.address.toLowerCase()===manager&&filter.topics[1].includes(log.topics[1]))
     .map(log=>({...log,blockNumber:numberToHex(log.blockNumber),logIndex:numberToHex(log.logIndex)}));
 },
 readContract:async({functionName,blockNumber,blockTag}:{functionName:string;blockNumber?:bigint;blockTag?:string})=>{assert.equal(blockNumber,undefined,'static metadata must not require pruned historical state');assert.equal(blockTag,'latest');reads++;return {name:'Test',symbol:'TEST',initialLiquidity:1000n,LOWER:-120}[functionName];}} as unknown as PublicClient;
 const d:Deployment={deploymentId:'stands-elysium-universal-v4',chainId:99901,startBlock:'1',rpcUrls:['http://unused.invalid'],addresses:[stands.addresses.factory,stands.addresses.revenue,stands.addresses.manager,stands.addresses.hook,stands.addresses.buyback],factoryAddress:stands.addresses.factory,abi:[...abis.factory,...abis.revenue,...abis.manager,...abis.hook,...abis.token,...abis.buyback]};
 await indexOnce(pool,d,1,100,rpc);
 assert.equal(reads,8,'static metadata is read only once');
 assert.equal((await pool.query("SELECT count(*) FROM stands_events WHERE address=$1 AND event_name='Swap'",[stands.addresses.manager.toLowerCase()])).rows[0].count,'2','shared Manager swaps from unrelated pools are excluded while same-batch launch swaps remain');
 assert.equal((await pool.query('SELECT amount::text FROM stands_holders WHERE wallet=$1',[wallet])).rows[0].amount,'10000');
 const projection=createDatabaseProjection(),input={pool,deployment:d,address:wallet,purpose:'portfolio',tokenAddress:token};
 const snapshot=await projection.snapshot(input);
 assert.equal(snapshot.tokens[0].name,'Test');assert.equal(snapshot.tokens[0].ledger.pending,0);assert.equal(snapshot.tokens[0].ledger.platform,5e-17,'redirected fee is not double-counted');assert.equal(snapshot.withdrawals.length,1);
 const trades=await projection.trades({...input,page:1});assert.equal(trades.items.length,1);assert.equal(trades.items[0].account?.toLowerCase(),wallet);assert.equal(trades.pagination.pageSize,10);
 assert.equal((await projection.chart(input)).market?.swaps.length,1);
 const initialReads=reads;fail=true;await projection.snapshot(input);assert.equal(reads,initialReads,'API reads are independent of RPC');fail=false;
 await indexOnce(pool,d,1,100,rpc);assert.equal(reads,initialReads);assert.equal((await pool.query('SELECT count(*) AS count FROM stands_swaps')).rows[0].count,'2');
 const platform=(await projection.snapshot({pool,deployment:d,purpose:'platform'})).tokens.find(t=>t.onchain?.platformToken);
 assert.equal(platform?.address,platformToken);assert.equal(platform?.onchain?.platformConfiguredAt,1003000);
 assert.equal(platform?.buyTax,0);assert.equal(platform?.ledger.creator,0);
 assert.equal((await projection.snapshot({pool,deployment:d,purpose:'list'})).tokens.some(t=>t.onchain?.platformToken),true);
 assert.equal((await projection.trades({pool,deployment:d,tokenAddress:platformToken,page:1})).pagination.total,1);
 // Reorg removes the endorsement and claim, including their materialized records.
 fork=true;await indexOnce(pool,d,1,100,rpc);
 const after=await projection.snapshot(input);assert.equal(after.withdrawals.length,0);assert.equal(after.tokens[0].endorsedAt,undefined);assert.equal(after.tokens[0].ledger.pending,4.5e-17);assert.equal(reads,initialReads);
 assert.equal((await projection.snapshot({pool,deployment:d,purpose:'platform'})).tokens.some(t=>t.onchain?.platformToken),false);
 assert.equal((await pool.query('SELECT count(*) AS count FROM stands_claims')).rows[0].count,'0');
 // Lost derived state bootstraps from raw stored logs without rescanning old ranges.
 await pool.query('DELETE FROM stands_read_model_state');await indexOnce(pool,d,1,100,rpc);assert.equal((await projection.snapshot(input)).tokens.length,1);assert.equal(reads,initialReads);
 await t.test('V4 issuance indexes new launches and excludes only the known test tokens',async()=>{
  const hookDeployment={...customLaunchDeployment(d)!,startBlock:'3'};
  const previousCount=logs.length;
  const hidden='0x337810241af1bb594c0e9c12d30ca392f57b945e',testTill='0xdc023cccf385ed2bbe5cb8e44c7616e9b7c612bc';
  const next='0x8888888888888888888888888888888888888888';
  const previousPool=hash(1701),testTillPool=hash(1702),nextPool=hash(1703),unit=10n**18n;
  for(const [id,address,poolId,block] of [[1n,hidden,previousPool,3],[2n,testTill,testTillPool,4],[3n,next,nextPool,5]] as const){
   event(abis.manager,'Initialize',stands.addresses.manager,{id:poolId,sqrtPriceX96:1n<<96n},block,0);
   event(abis.hookLaunchFactory,'LaunchCreated',hookLaunch.addresses.factory,{launchId:id,token:address,creator:dev,vault,treasury:wallet,poolId,supply:4096n*unit,projectBps:8000,buyBps:300,sellBps:400},block,1);
   event(abis.manager,'Swap',stands.addresses.manager,{id:poolId,amount0:-unit,amount1:unit,sqrtPriceX96:1n<<96n},block,2);
   event(abis.hookLaunchHook,'TradeFees',hookLaunch.addresses.hook,{launchId:id,poolId,trader:wallet,buy:true,fee:100n,projectFee:80n,buybackFee:20n},block,3);
  }
  const burnAbi=abis.buyback;
  event(abis.hookLaunchHook,'BuybackReleased',hookLaunch.addresses.hook,{amount:32n},5,4);
  event(burnAbi,'BuybackBurned',hookLaunch.addresses.buyback,{hypeSpent:32n,tokensBurned:70n},5,5);
  let tip=6n,legacyBackfillReads=0;
  const hookRpc={...rpc,getBlockNumber:async()=>tip,getBlock:async({blockNumber}:{blockNumber:bigint})=>blockNumber===0n?{hash:hookLaunch.genesisHash}:rpc.getBlock({blockNumber}),
   getLogs:async({address,fromBlock,toBlock,event,args}:any)=>{
    const addresses=(Array.isArray(address)?address:[address]).map((a:string)=>a.toLowerCase());
    const topic=event?encodeEventTopics({abi:[event],eventName:event.name})[0]:undefined;
    return logs.slice(previousCount).filter(log=>addresses.includes(log.address.toLowerCase())&&log.blockNumber>=fromBlock&&log.blockNumber<=toBlock&&(!topic||log.topics[0]===topic&&(!args?.id||args.id.includes(log.topics[1]))));
   },
   getTransactionReceipt:async({hash:txHash}:{hash:Hash})=>{
    legacyBackfillReads++;
    assert.equal(txHash,hash(1005),'backfill reads only the transaction with the indexed release');
    return {status:'success',blockHash:blockHash(5),blockNumber:5n,logs:logs.filter(log=>log.transactionHash===txHash)};
   },
   readContract:async({functionName}:{functionName:string})=>({name:'V4 Token',symbol:'HOOK',initialLiquidity:1000n,lowerTick:-120})[functionName as 'name'],
  } as unknown as PublicClient;
  await indexOnce(pool,hookDeployment,1,100,hookRpc);
  assert.equal((await pool.query('SELECT count(*) FROM stands_tokens WHERE deployment_id=$1',[hookDeployment.deploymentId])).rows[0].count,'3');
  const list=await projection.snapshot({pool,deployment:d,purpose:'list'});
  assert.deepEqual(list.tokens.filter(t=>t.hookLaunch).map(t=>t.address),[next]);
  const detail=(await projection.snapshot({pool,deployment:d,tokenAddress:next})).tokens[0];
  assert.equal(detail.id,'hook:3');
  assert.equal(detail.hookLaunch?.supply,'4096');
  assert.equal(marketCapUsd(detail,1),4096);
  assert.equal((await projection.chart({pool,deployment:d,tokenAddress:next})).market?.swaps.length,1);
  assert.equal((await projection.trades({pool,deployment:d,tokenAddress:next,page:1})).items[0].fee,'100');
  await assert.rejects(projection.snapshot({pool,deployment:d,tokenAddress:hidden}),/tokenNotFound/);
  await assert.rejects(projection.snapshot({pool,deployment:d,tokenAddress:testTill}),/tokenNotFound/);
  const getFunding=async()=>(await projection.snapshot({pool,deployment:d,purpose:'platform'})).platformFunding!;
  const indexed=await getFunding();
  assert.equal(indexed.collectedWei,'60');assert.equal(indexed.pendingWei,'28');
  assert.equal(indexed.spentWei,'32');assert.equal(indexed.burnedWei,'70');
  assert.equal(indexed.buybacks[0].txHash,hash(1005));
  assert.equal(indexed.collections.filter(row=>row.source==='hook').length,3);
  // Simulate a deployment upgraded in place from the old indexer, which saved
  // the Hook's release but skipped the buyback contract's execution log.
  await pool.query("DELETE FROM stands_events WHERE deployment_id=$1 AND event_name='BuybackBurned'",[hookDeployment.deploymentId]);
  await pool.query('DELETE FROM stands_platform_funding WHERE deployment_id=$1',[hookDeployment.deploymentId]);
  assert.equal((await getFunding()).buybacks.length,0);
  await indexOnce(pool,hookDeployment,1,100,hookRpc);
  assert.deepEqual(await getFunding(),indexed);
  assert.equal(legacyBackfillReads,1,'backfill reads one historical receipt');
  await indexOnce(pool,hookDeployment,1,100,hookRpc);
  assert.equal(legacyBackfillReads,1,'completed history is never scanned again');
  event(abis.hookLaunchHook,'BuybackReleased',hookLaunch.addresses.hook,{amount:8n},6,0);
  event(burnAbi,'BuybackBurned',hookLaunch.addresses.buyback,{hypeSpent:8n,tokensBurned:16n},6,1);
  tip=7n;await indexOnce(pool,hookDeployment,1,100,hookRpc);
  const latest=await getFunding();
  assert.equal(latest.pendingWei,'20');assert.equal(latest.spentWei,'40');assert.equal(latest.burnedWei,'86');
  assert.deepEqual(latest.buybacks.map(row=>row.txHash),[hash(1005),hash(1006)]);
 });
});
test('expired pending rewards are counted once when redirected to the platform',()=>{
 const event=(event_name:string,args:Record<string,string|boolean>)=>({address:stands.addresses.revenue,event_name,args:{launchId:'1',...args},block_number:'1',block_hash:'0xa',transaction_hash:'0xabc'});
 const result=revenueState([
 event('FeeCredited',{fee:'100',creator:'5',reward:'45',platform:'50',rewardPending:true}),
 event('BuybackRouted',{amount:'45',source:'2',toBudget:false,effectiveAt:'500'}),
 event('ExpiredSettled',{amount:'45'}),
 ],'1');
 assert.equal(result.ledger.platform,9.5e-17);assert.equal(result.ledger.expired,4.5e-17);assert.equal(result.ledger.pending,0);
});
