/** Event-range scan anchored before/after RPC reads. Empty blocks are not fetched individually. */
export async function scanCanonicalRange({from,to,previous,readBlock,readLogs,concurrency=4}) {
  from=BigInt(from);to=BigInt(to);
  if(from<0n||to<from)throw Error('Invalid indexing range');
  const cache=new Map();
  const load=async number=>{
    const b=await readBlock(number);
    if(!b||b.number==null||BigInt(b.number)!==number||!b.hash)throw Error('Chain changed during indexing; missing checkpoint');
    cache.set(String(number),b);return b;
  };
  const anchor=await load(to),anchorHash=anchor.hash;
  const boundary=from>0n?await load(from-1n):null;
  if(previous&&boundary?.hash!==previous.hash)throw Error('Chain changed before indexing');
  const logs=await readLogs();
  const wanted=new Set([String(from),String(to)]);
  if(to>from)wanted.add(String(to-1n));
  for(const e of logs){
    if(e.blockNumber==null||e.blockHash==null||e.removed||BigInt(e.blockNumber)<from||BigInt(e.blockNumber)>to)throw Error('Incomplete mined log or log outside indexing range');
    wanted.add(String(e.blockNumber));
  }
  const missing=[...wanted].filter(n=>!cache.has(n));
  for(let i=0;i<missing.length;i+=concurrency)await Promise.all(missing.slice(i,i+concurrency).map(n=>load(BigInt(n))));
  const blocks=[...cache.values()].sort((a,b)=>BigInt(a.number)<BigInt(b.number)?-1:1);
  for(let i=1;i<blocks.length;i++){
    if(BigInt(blocks[i].number)===BigInt(blocks[i-1].number)+1n&&blocks[i].parentHash!==blocks[i-1].hash)throw Error('Chain changed during indexing; checkpoint parent mismatch');
  }
  for(const e of logs)if(cache.get(String(e.blockNumber))?.hash!==e.blockHash)throw Error('Logs do not match pinned block chain');
  const again=await readBlock(to);
  if(again?.hash!==anchorHash)throw Error('Chain changed before index commit');
  return {blocks,logs,endBlock:cache.get(String(to))};
}
