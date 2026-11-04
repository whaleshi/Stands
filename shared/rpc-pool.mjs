import {custom} from 'viem';
export const ELYSIUM_RPC_URLS = ['https://rpc.eleos.fun','https://rpc.thekleos.pro/rpc','https://rpc.styxn.fun'];
export const splitRpcUrls = value => [...new Set((Array.isArray(value)?value:String(value||'').split(/[\s,]+/)).filter(Boolean))];
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const transient = e => e.retryable || e.status===429 || e.status>=500 || e.code===-32005 || /rate.?limit|too many requests|timeout|timed out|fetch failed|network|busy|exceeds defined limit|header not found|block not found|missing trie node|historical state (?:is )?(?:unavailable|not available)/i.test(e.message);
export function createRpcPool(urls,{chainId,genesisHash,minIntervalMs=250,cooldownMs=30000,timeoutMs=10000,fetcher=fetch,now=Date.now,sleep=delay,onSwitch=()=>{}}={}) {
  const nodes=splitRpcUrls(urls).map(url=>{const u=new URL(url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Invalid RPC URL');return {url,until:0,verified:false,disabled:false,failures:0,lastError:null};});
  if(!nodes.length||!Number.isFinite(minIntervalMs)||minIntervalMs<0||!Number.isFinite(cooldownMs)||cooldownMs<1)throw Error('Invalid RPC pool configuration');
  let cursor=0,last= -Infinity,serial=Promise.resolve(),id=0,highest=0n;
  async function raw(node,method,params) {
    await sleep(Math.max(0,last+minIntervalMs-now()));last=now();
    let response;
    try {response=await fetcher(node.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params:params??[]}),signal:AbortSignal.timeout(timeoutMs)});}
    catch {throw Object.assign(Error('RPC network failure or timeout'),{retryable:true});}
    let body;try{body=await response.json();}catch{throw Object.assign(Error('Invalid RPC response'),{retryable:true});}
    if(!response.ok||body.error)throw Object.assign(Error(body.error?.message||`RPC HTTP ${response.status}`),{status:response.status,code:body.error?.code,data:body.error?.data,retryable:!response.ok});
    if(!Object.hasOwn(body,'result'))throw Object.assign(Error('Invalid RPC response'),{retryable:true});
    return body.result;
  }
  async function requestOne({method,params}) {
    for(let attempt=0;attempt<nodes.length;attempt++) {
      const index=(cursor+attempt)%nodes.length,node=nodes[index];
      if(node.disabled||node.until>now())continue;
      try {
        if(!node.verified) {
          const id=await raw(node,'eth_chainId',[]);
          const genesis=genesisHash?await raw(node,'eth_getBlockByNumber',['0x0',false]):null;
          if((chainId!=null&&BigInt(id)!==BigInt(chainId))||(genesisHash&&genesis?.hash?.toLowerCase()!==genesisHash.toLowerCase())) {node.disabled=true;onSwitch({host:new URL(node.url).host,reason:'chainMismatch'});continue;}
          node.verified=true;
        }
        const result=await raw(node,method,params);
        // A lagging fallback must not move the observed head backwards by a large range.
        if(method==='eth_getBlockByNumber'&&result===null)throw Object.assign(Error('RPC block not found'),{retryable:true});
        if(method==='eth_blockNumber'||(method==='eth_getBlockByNumber'&&params?.[0]==='latest'&&result?.number)) {const head=BigInt(method==='eth_blockNumber'?result:result.number);if(head<highest)throw Object.assign(Error('RPC node is behind the observed head'),{retryable:true});if(head>highest)highest=head;}
        node.failures=0;cursor=index;return result;
      }catch(error){
        if(!transient(error))throw error;
        node.lastError={host:new URL(node.url).host,code:error.code,status:error.status,message:String(error.message).replace(/https?:\/\/[^\s"'<>]+/g,'[RPC]').replace(/0x[a-fA-F0-9]{64,}/g,'[redacted]').slice(0,240)};
        node.failures++;node.until=now()+Math.min(300000,cooldownMs*2**Math.min(node.failures-1,3));
        onSwitch({host:new URL(node.url).host,reason:'unavailable',cooldownMs:node.until-now()});
      }
    }
    const ready=nodes.filter(n=>!n.disabled).map(n=>Math.max(0,n.until-now()));
    const failures=nodes.filter(n=>!n.disabled&&n.lastError).map(n=>n.lastError);
    throw Object.assign(Error('All RPC endpoints are cooling down or unavailable'),{name:'RpcUnavailableError',details:failures.map(e=>`${e.host}: ${e.status??''} ${e.code??''} ${e.message}`).join(' | '),failures,retryAfterMs:ready.length?Math.min(...ready):cooldownMs});
  }
  return {request(args){const pending=serial.then(()=>requestOne(args));serial=pending.catch(()=>{});return pending;}};
}
export function createRpcPoolTransport(urls,options) {return custom(createRpcPool(urls,options),{key:'stands-rpc-pool',name:'Stands RPC pool',retryCount:0});}
