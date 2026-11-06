import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import { maxIpfsImageBytes, validateIpfsImageFile } from '../src/lib/image-file';
import { isIpfsCid, pinataGatewayUrl } from '../src/lib/ipfs';
import {ipfsImageUri} from '../src/lib/ipfs';
import {normalizeProjectLink} from '../src/lib/project-links';
import {findLaunchIdea} from '../src/lib/launch-ideas';
export class IpfsError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export async function pinMetadata(input:Record<string,unknown>,fetcher:typeof fetch=fetch){
  for(const [key,max] of [['name',96],['symbol',24],['description',1120]] as const){if(typeof input[key]!=='string'||Buffer.byteLength(input[key] as string)>max||(key!=='description'&&!(input[key] as string).trim()))throw new IpfsError(400,'invalidRequest');}
  if((input.description as string).length>280)throw new IpfsError(400,'invalidRequest');
  const image=ipfsImageUri(input.image);if(input.image&&!image)throw new IpfsError(400,'invalidImage');
  const launchIdeaId = findLaunchIdea(input.launchIdeaId)?.id;
  if (input.launchIdeaId !== undefined && !launchIdeaId) throw new IpfsError(400, 'invalidRequest');
  let links:Record<string,string|undefined>;
  try{links=Object.fromEntries(['x','telegram','website'].map(key=>[key,normalizeProjectLink(typeof input[key]==='string'?input[key] as string:'',key as 'x'|'telegram'|'website')]));}catch{throw new IpfsError(400,'invalidRequest');}
  const jwt=process.env.PINATA_JWT,key=process.env.PINATA_API_KEY,secret=process.env.PINATA_API_SECRET;
  if(!jwt&&(!key||!secret))throw new IpfsError(503,'ipfsNotConfigured');
  const headers:Record<string,string>=jwt?{Authorization:'Bearer '+jwt,'Content-Type':'application/json'}:{pinata_api_key:key!,pinata_secret_api_key:secret!,'Content-Type':'application/json'};
  let response:Response;try{response=await fetcher('https://api.pinata.cloud/pinning/pinJSONToIPFS',{method:'POST',headers,body:JSON.stringify({pinataMetadata:{name:'stands-token-metadata'},pinataOptions:{cidVersion:1},pinataContent:{name:input.name,symbol:input.symbol,description:input.description,image,external_url:links.website,...links,launchIdeaId}}),signal:AbortSignal.timeout(25000)});}catch{throw new IpfsError(502,'ipfsUploadFailed');}
  if(response.status===401||response.status===403)throw new IpfsError(503,'ipfsCredentials');
  if(!response.ok)throw new IpfsError(response.status===429?429:502,'ipfsUploadFailed');
  const payload=await response.json().catch(()=>null) as {IpfsHash?:unknown}|null;
  if(!isIpfsCid(payload?.IpfsHash))throw new IpfsError(502,'ipfsUploadFailed');
  return {cid:payload.IpfsHash,uri:'ipfs://'+payload.IpfsHash,url:pinataGatewayUrl+'/ipfs/'+payload.IpfsHash};
}
export async function pinImage(file: File, fetcher: typeof fetch = fetch) {
  const invalid = await validateIpfsImageFile(file);
  if (invalid) throw new IpfsError(file.size > maxIpfsImageBytes ? 413 : 400, 'invalidImage');
  const jwt = process.env.PINATA_JWT;
  const key = process.env.PINATA_API_KEY, secret = process.env.PINATA_API_SECRET;
  if (!jwt && (!key || !secret)) throw new IpfsError(503, 'ipfsNotConfigured');
  const headers: Record<string, string> = jwt ? {Authorization: 'Bearer ' + jwt} : {pinata_api_key: key!, pinata_secret_api_key: secret!};
  const body = new FormData();
  body.append('file', file);
  body.append('pinataMetadata', JSON.stringify({name:'stands-token-image'}));
  body.append('pinataOptions', JSON.stringify({cidVersion:1}));
  let response: Response;
  try { response = await fetcher('https://api.pinata.cloud/pinning/pinFileToIPFS', {method:'POST',headers,body,signal:AbortSignal.timeout(25000)}); }
  catch { throw new IpfsError(502, 'ipfsUploadFailed'); }
  if (response.status === 401 || response.status === 403) throw new IpfsError(503,'ipfsCredentials');
  if (!response.ok) throw new IpfsError(response.status === 429 ? 429 : 502, response.status === 429 ? 'rateLimited' : 'ipfsUploadFailed');
  const payload = await response.json().catch(() => null) as {IpfsHash?:unknown} | null;
  if (!isIpfsCid(payload?.IpfsHash)) throw new IpfsError(502,'ipfsUploadFailed');
  const cid = payload.IpfsHash;
  return {cid,uri:'ipfs://' + cid,url:pinataGatewayUrl + '/ipfs/' + cid};
}
export function createIpfsHandler(pool: Pool, origin?: string, fetcher: typeof fetch = fetch) {
  return async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    if (!['/api/ipfs/pin-file','/api/ipfs/pin-metadata'].includes(url.pathname)) return false;
    if (req.method !== 'POST') {res.setHeader('Allow','POST'); throw new IpfsError(405,'methodNotAllowed');}
    if (!origin || req.headers.origin !== origin) throw new IpfsError(403,'invalidOrigin');
    // Same public upload policy as ayoo: 10 images per source IP per minute.
    // Do not trust arbitrary forwarded IP headers from clients.
    const bucket = createHash('sha256').update('ipfs:' + req.socket.remoteAddress + ':' + Math.floor(Date.now()/60000)).digest('hex');
    await pool.query('DELETE FROM stands_auth_rate_limits WHERE expires_at<now()');
    const rate = await pool.query(`INSERT INTO stands_auth_rate_limits VALUES($1,1,now()+interval '2 minutes') ON CONFLICT(bucket) DO UPDATE SET requests=stands_auth_rate_limits.requests+1 RETURNING requests`,[bucket]);
    if (rate.rows[0].requests > 10) throw new IpfsError(429,'rateLimited');
    if(url.pathname==='/api/ipfs/pin-metadata'){
      if(!req.headers['content-type']?.startsWith('application/json'))throw new IpfsError(415,'invalidRequest');
      const chunks:Buffer[]=[];let length=0;for await(const chunk of req.iterator({destroyOnReturn:false})){length+=chunk.length;if(length>8192){req.resume();throw new IpfsError(413,'invalidRequest');}chunks.push(Buffer.from(chunk));}
      let input:Record<string,unknown>;try{input=JSON.parse(Buffer.concat(chunks).toString());if(!input||typeof input!=='object'||Array.isArray(input))throw Error();}catch{throw new IpfsError(400,'invalidRequest');}
      const result=await pinMetadata(input,fetcher);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({success:true,data:result}));return true;
    }
    const contentType = req.headers['content-type'];
    if (!contentType?.startsWith('multipart/form-data;')) throw new IpfsError(415,'multipartRequired');
    const limit = maxIpfsImageBytes + 64 * 1024;
    if (Number(req.headers['content-length']) > limit) {req.resume();throw new IpfsError(413,'invalidImage');}
    const chunks: Buffer[] = [];let size = 0;
    for await (const chunk of req.iterator({destroyOnReturn:false})) {
      size += chunk.length;
      if (size > limit) {req.resume();throw new IpfsError(413,'invalidImage');}
      chunks.push(Buffer.from(chunk));
    }
    let form: FormData;
    try {form = await new Request('http://localhost/upload',{method:'POST',headers:{'Content-Type':contentType},body:Buffer.concat(chunks)}).formData();}
    catch {throw new IpfsError(400,'invalidImage');}
    const file = form.get('file');
    if (!(file instanceof File)) throw new IpfsError(400,'invalidImage');
    const result = await pinImage(file,fetcher);
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify({success:true,data:result}));return true;
  };
}
