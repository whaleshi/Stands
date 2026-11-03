import {claimHistory} from './claim-history';
import {poolMarket,type MarketEvent} from './pool-market';
import { launchHistory,indexedTokenBalance } from './launch-history';
import { formatEther, zeroAddress, type Address, type PublicClient } from 'viem';
import type { Pool } from 'pg';
import type { Store, Token, Identity } from '../src/lib/domain';
import { abis, stands } from '../src/lib/contracts';
import { readLaunch, standsClient, verifyStandsDeployment } from '../src/lib/stands-client';
import { xAvatarUrl } from './x-users';
export const metadataSchema = `CREATE TABLE IF NOT EXISTS stands_token_metadata (
 chain_id bigint NOT NULL, token_address text NOT NULL, creator text NOT NULL,
 description text NOT NULL DEFAULT '', image text, x_url text, telegram_url text, website_url text,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(chain_id,token_address)
);`;
const display = (value: bigint) => Number(formatEther(value));
export function projectionBlock(tip:bigint, confirmations:number, indexed:bigint, minimumBlock?:bigint) {
  const depth=BigInt(confirmations), chainSafe=tip>depth?tip-depth:0n;
  const indexedReady=indexed>=290756n;
  const confirmed=indexedReady&&indexed<chainSafe?indexed:chainSafe;
  if(minimumBlock!==undefined&&(minimumBlock<0n||minimumBlock>tip))throw new Error('Receipt block is not yet available');
  const safe=minimumBlock!==undefined&&minimumBlock>confirmed?minimumBlock:confirmed;
  return {safe,indexedReady,historyReady:indexedReady&&indexed>=safe};
}
export function createOnchainProjection(client: PublicClient = standsClient, confirmations=2) {
  let verified: Promise<void> | undefined;
  const positions=new Map<string,Promise<{liquidity:string;lowerTick:number}>>();
  const timestamps=new Map<string,Promise<number>>();
  const blockTime=(event:MarketEvent)=>{
    const key=event.block_hash;
    if(!timestamps.has(key)){
      if(timestamps.size>=2048)timestamps.delete(timestamps.keys().next().value!);
      timestamps.set(key,client.getBlock({blockNumber:BigInt(event.block_number)}).then(block=>{
        if(block.hash?.toLowerCase()!==key.toLowerCase())throw new Error('Indexed swap is not canonical');
        return Number(block.timestamp)*1000;
      }).catch(error=>{timestamps.delete(key);throw error}));
    }
    return timestamps.get(key)!;
  };
  return { snapshot: async ({ pool, address, minimumBlock, tokenAddress, purpose }: { pool: Pool; address?: string; minimumBlock?: bigint; tokenAddress?: string; purpose?:string }): Promise<Store> => {
    verified ??= verifyStandsDeployment(client).catch(error => { verified = undefined; throw error; });
    await verified;
    const tip = await client.getBlockNumber({ cacheTime: 0 });
    const cursor=(await pool.query('SELECT block_number,block_hash FROM stands_cursors WHERE deployment_id=$1',['stands-elysium-v1'])).rows[0];
    const indexed=cursor ? BigInt(cursor.block_number) : 0n;
    const {safe,indexedReady,historyReady}=projectionBlock(tip,confirmations,indexed,minimumBlock);
    const block = await client.getBlock({ blockNumber: safe });
    if(indexedReady){const checkpoint=safe===indexed?block:await client.getBlock({blockNumber:indexed});if(checkpoint.hash!==cursor.block_hash)throw new Error('Indexer checkpoint is not canonical');}
    const selectedId=tokenAddress?await client.readContract({address:stands.addresses.factory,abi:abis.factory,functionName:'launchIdOfToken',args:[tokenAddress],blockNumber:safe}) as bigint:undefined;
    if(selectedId===0n)return {version:2,revision:Number(block.number),tokens:[],balance:0,holdings:{},withdrawals:[],events:[]};
    const selectedLaunch=selectedId?await readLaunch(client,selectedId,safe):undefined;
    const events=historyReady?(await pool.query(`SELECT address,event_name,args,block_number,block_hash,transaction_hash,log_index FROM stands_events WHERE deployment_id=$1 AND block_number<=$2 AND event_name IN ('Transfer','FeeCredited','BuybackRouted','CreationBuy','Initialize','Swap','FeeCharged','FeesClaimed') AND ($3::text IS NULL OR address=$3 OR lower(args->>'id')=$4 OR args->>'launchId'=$5) ORDER BY block_number,log_index`,['stands-elysium-v1',safe.toString(),selectedLaunch?.token.toLowerCase()??null,selectedLaunch?.poolId.toLowerCase()??null,selectedId?.toString()??null])).rows as MarketEvent[]:[];
    const count = selectedId??await client.readContract({ address: stands.addresses.factory, abi: abis.factory, functionName: 'launchCount', blockNumber: safe }) as bigint;
    if (selectedId===undefined&&count > 5000n) throw new Error('Launch pagination required');
    const holdings: Record<string,number> = {}, tokens: Token[] = [];
    const binding=purpose==='portfolio'&&address?(await pool.query('SELECT x_user_id FROM stands_x_bindings WHERE wallet_address=$1',[address.toLowerCase()])).rows[0]:undefined;
    for (let start = selectedId??1n; start <= count; start += 8n) {
      const ids = Array.from({ length: Number(count - start + 1n < 8n ? count - start + 1n : 8n) }, (_, i) => start + BigInt(i));
      const batch = await Promise.all(ids.map(async id => {
        const launch = selectedLaunch??await readLaunch(client, id, safe);
        if (launch.mode === 2) return undefined; // Platform token is queried separately, never treated as a regular launch.
        if(tokenAddress&&launch.token.toLowerCase()!==tokenAddress.toLowerCase())return undefined;
        const history=launchHistory(events,launch.token,launch.dev,launch.vault,stands.addresses.manager,id.toString());
        if(purpose==='portfolio'&&address){
          if(launch.dev.toLowerCase()!==address.toLowerCase()&&launch.targetXId.toString()!==binding?.x_user_id){
            const recipient=await client.readContract({address:stands.addresses.revenue,abi:abis.revenue,functionName:'launchState',args:[id],blockNumber:safe}) as readonly unknown[];
            if(String(recipient[2]).toLowerCase()!==address.toLowerCase()){
              const held=indexedTokenBalance(events,launch.token,address);
              if(held===0n)return undefined;
            }
          }
        }
        const readToken = (functionName: string, args: readonly unknown[] = []) => client.readContract({ address: launch.token, abi: abis.token, functionName, args, blockNumber: safe });
        const [name, symbol, income, state, metadata, x] = await Promise.all([
          readToken('name'), readToken('symbol'),
          client.readContract({ address: stands.addresses.revenue, abi: abis.revenue, functionName: 'incomeState', args: [id], blockNumber: safe }) as Promise<readonly bigint[]>,
          client.readContract({ address: stands.addresses.revenue, abi: abis.revenue, functionName: 'launchState', args: [id], blockNumber: safe }) as Promise<readonly [Address,bigint,Address,bigint,bigint,bigint,boolean]>,
          pool.query('SELECT * FROM stands_token_metadata WHERE chain_id=$1 AND token_address=$2',[stands.chainId,launch.token.toLowerCase()]),
          launch.targetXId ? pool.query('SELECT * FROM stands_x_users WHERE x_user_id=$1',[launch.targetXId.toString()]) : { rows: [] },
        ]);
        if(!positions.has(launch.vault))positions.set(launch.vault,Promise.all([
          client.readContract({address:launch.vault,abi:abis.vault,functionName:'initialLiquidity',blockNumber:safe}),
          client.readContract({address:launch.vault,abi:abis.vault,functionName:'LOWER',blockNumber:safe}),
        ]).then(([liquidity,lower])=>({liquidity:String(liquidity),lowerTick:Number(lower)})).catch(error=>{positions.delete(launch.vault);throw error}));
        const market=historyReady?await poolMarket(events,stands.addresses.manager,launch.poolId,Number(block.timestamp)*1000,Number(launch.createdAt)*1000,blockTime,{token:launch.token,hook:stands.addresses.hook,launchId:id.toString()}):undefined;
        if(market)market.position=await positions.get(launch.vault)!;
        const m = metadata.rows[0], identity = x.rows[0];
        const target: Identity | undefined = launch.targetXId ? { id: launch.targetXId.toString(), handle: identity?.username || launch.targetXId.toString(), name: identity?.name || 'X #' + launch.targetXId, art: 'brand', color: '#eee', avatarUrl: xAvatarUrl(identity?.avatar_url) } : undefined;
        return { id: id.toString(), name: String(name), symbol: String(symbol), description: m?.description || '', image: m?.image || undefined,
          color: '#eee', art: 'brand', mode: launch.mode === 0 ? 'self' : 'invite', target, rulesVersion: '2026-11-03',
          creator: launch.dev, creatorName: launch.dev.slice(0,6)+'…'+launch.dev.slice(-4), address: launch.token,
          createdAt: Number(launch.createdAt) * 1000, endorsedAt: state[4] ? Number(state[4])*1000 : undefined,
          recipientWallet: state[2] !== zeroAddress ? state[2] : undefined, buyTax: launch.buyBps/100, sellTax: launch.sellBps/100,
          xUrl:m?.x_url || undefined, telegramUrl:m?.telegram_url || undefined, websiteUrl:m?.website_url || undefined,
          // Legacy presentation fields are never used as a live price, quote, holder index or execution receipt.
          sold:0, volume:0, totalVolume:0, change:0, firstBuy:history.firstBuy, creatorHolding:historyReady?display(indexedTokenBalance(events,launch.token,launch.dev)):0,
          ledger:{creator:display(income[0]),creatorWithdrawn:display(income[1]),recipient:display(income[2]),recipientWithdrawn:display(income[3]),expired:display(income[4]),pending:display(state[5]),platform:history.platform,buyback:history.buyback},
          trades:[], openingBought:{}, onchain:{market,launchId:id.toString(),blockNumber:safe.toString(),metadataReady:!!m,historyReady,holders:historyReady?history.holders:undefined,totalFees:historyReady?history.fees:undefined,poolTokens:historyReady?display(indexedTokenBalance(events,launch.token,stands.addresses.manager)):undefined,burned:historyReady?display(indexedTokenBalance(events,launch.token,'0x000000000000000000000000000000000000dEaD')):undefined},
        } as Token;
      }));
      tokens.push(...batch.filter((v): v is Token => !!v));
    }
    const withdrawals=purpose==='portfolio'&&address&&historyReady?await claimHistory(events,stands.addresses.revenue,address,blockTime):[];
    return {version:2,revision:Number(block.number),tokens,balance:0,holdings,withdrawals,events:[]};
  } };
}
