import {isIpfsCid,ipfsImageUri,pinataGatewayUrl} from '../src/lib/ipfs';
import {normalizeProjectLink} from '../src/lib/project-links';
import {findLaunchIdea} from '../src/lib/launch-ideas';
export type IpfsMetadata={description:string;image?:string;xUrl?:string;telegramUrl?:string;websiteUrl?:string;launchIdeaId?:string};
export async function readIpfsMetadata(uri:unknown,fetcher:typeof fetch=fetch):Promise<IpfsMetadata|undefined>{
 if(typeof uri!=='string'||!uri.startsWith('ipfs://')||!isIpfsCid(uri.slice(7)))return;
 try{
  const response=await fetcher(pinataGatewayUrl+'/ipfs/'+uri.slice(7),{signal:AbortSignal.timeout(6000),redirect:'error'});
  if(!response.ok||!response.body)return;
  const reader=response.body.getReader(),parts:Uint8Array[]=[];let bytes=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>65536){await reader.cancel();return;}parts.push(value);}}finally{reader.releaseLock();}
  const data=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))return;
  const link=(value:unknown,kind:'x'|'telegram'|'website')=>{try{return normalizeProjectLink(typeof value==='string'?value:'',kind);}catch{return undefined;}};
  return {description:typeof data.description==='string'?data.description.slice(0,280):'',image:ipfsImageUri(data.image),xUrl:link(data.x,'x'),telegramUrl:link(data.telegram,'telegram'),websiteUrl:link(data.website??data.external_url,'website'),launchIdeaId:findLaunchIdea(data.launchIdeaId)?.id};
 }catch{return undefined;}
}
export const metadataSchema = `CREATE TABLE IF NOT EXISTS stands_token_metadata (
 chain_id bigint NOT NULL, token_address text NOT NULL, creator text NOT NULL,
 description text NOT NULL DEFAULT '', image text, x_url text, telegram_url text, website_url text,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(chain_id,token_address)
);`;
