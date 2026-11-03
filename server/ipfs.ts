import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import { maxIpfsImageBytes, validateIpfsImageFile } from '../src/lib/image-file';
import { isIpfsCid, pinataGatewayUrl } from '../src/lib/ipfs';
export class IpfsError extends Error {
  constructor(public status: number, public code: string) { super(code); }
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
    if (url.pathname !== '/api/ipfs/pin-file') return false;
    if (req.method !== 'POST') {res.setHeader('Allow','POST'); throw new IpfsError(405,'methodNotAllowed');}
    if (!origin || req.headers.origin !== origin) throw new IpfsError(403,'invalidOrigin');
    // Same public upload policy as ayoo: 10 images per source IP per minute.
    // Do not trust arbitrary forwarded IP headers from clients.
    const bucket = createHash('sha256').update('ipfs:' + req.socket.remoteAddress + ':' + Math.floor(Date.now()/60000)).digest('hex');
    await pool.query('DELETE FROM stands_auth_rate_limits WHERE expires_at<now()');
    const rate = await pool.query(`INSERT INTO stands_auth_rate_limits VALUES($1,1,now()+interval '2 minutes') ON CONFLICT(bucket) DO UPDATE SET requests=stands_auth_rate_limits.requests+1 RETURNING requests`,[bucket]);
    if (rate.rows[0].requests > 10) throw new IpfsError(429,'rateLimited');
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
