import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import type {Pool} from 'pg';
import {pinImage, createIpfsHandler, IpfsError} from '../../server/ipfs';
import {validateIpfsImageFile,maxIpfsImageBytes} from '../../src/lib/image-file';
import {ipfsImageUri,resolveIpfsUri} from '../../src/lib/ipfs';
const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3ucene3bdvoyqgfc6q7kp27di';
const png = () => new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'image.png',{type:'image/png'});

test('IPFS file validation rejects oversized, empty, spoofed and active SVG uploads',async()=>{
 assert.equal(await validateIpfsImageFile(png()),null);
 for(const file of [new File([],'empty.png',{type:'image/png'}),new File(['<script>bad</script>'],'bad.png',{type:'image/png'}),new File(['<svg/>'],'bad.svg',{type:'image/svg+xml'}),new File([new Uint8Array(maxIpfsImageBytes+1)],'big.png',{type:'image/png'})]) assert.ok(await validateIpfsImageFile(file));
 assert.equal(ipfsImageUri('https://evil.test/ipfs/'+cid),undefined);
 assert.equal(ipfsImageUri('ipfs://'+cid+'/../x'),undefined);
 assert.equal(ipfsImageUri('data:image/png;base64,abcd'),undefined);
 assert.equal(ipfsImageUri('https://stands.mypinata.cloud/ipfs/'+cid),'ipfs://'+cid);
 assert.equal(resolveIpfsUri('ipfs://'+cid),'https://stands.mypinata.cloud/ipfs/'+cid);
});

test('Pinata multipart upload uses server credentials and stores canonical CID URI',async t=>{
 const old=process.env.PINATA_JWT;process.env.PINATA_JWT='test-only-jwt';
 t.after(()=>{if(old===undefined)delete process.env.PINATA_JWT;else process.env.PINATA_JWT=old});
 let calls=0;
 const fetcher: typeof fetch = async (url,init)=>{
  calls++;assert.equal(url,'https://api.pinata.cloud/pinning/pinFileToIPFS');
  assert.deepEqual(init?.headers,{Authorization:'Bearer test-only-jwt'});
  const body=init?.body as FormData;assert.equal((body.get('file') as File).type,'image/png');
  assert.equal(JSON.parse(body.get('pinataOptions') as string).cidVersion,1);
  return new Response(JSON.stringify({IpfsHash:cid}));
 };
 assert.deepEqual(await pinImage(png(),fetcher),{cid,uri:'ipfs://'+cid,url:'https://stands.mypinata.cloud/ipfs/'+cid});
 assert.equal(calls,1);
 await assert.rejects(pinImage(new File(['bad'],'bad.png',{type:'image/png'}),fetcher),{code:'invalidImage'});
 assert.equal(calls,1);
 await assert.rejects(pinImage(png(),async()=>new Response('private upstream detail',{status:403})),{code:'ipfsCredentials'});
 await assert.rejects(pinImage(png(),async()=>new Response(JSON.stringify({IpfsHash:'https://evil.test'}))),{code:'ipfsUploadFailed'});
});

test('IPFS HTTP route enforces origin, multipart size/type, and shared database rate limit',async t=>{
 const old=process.env.PINATA_JWT;process.env.PINATA_JWT='test-only-jwt';
 t.after(()=>{if(old===undefined)delete process.env.PINATA_JWT;else process.env.PINATA_JWT=old});
 let calls=0,requests=0;
 const pool={query:async(sql:string)=>({rows:sql.startsWith('INSERT')?[{requests:++requests}]:[]})} as unknown as Pool;
 const handler=createIpfsHandler(pool,'http://localhost:5173',async()=>{calls++;return new Response(JSON.stringify({IpfsHash:cid}))});
 const server=createServer(async(req,res)=>{try{await handler(req,res,new URL(req.url!,'http://localhost'))}catch(e){const error=e as IpfsError;res.writeHead(error.status);res.end(JSON.stringify({code:error.code}))}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
 const base='http://127.0.0.1:'+(server.address() as {port:number}).port+'/api/ipfs/pin-file';
 const send=(origin='http://localhost:5173',file=png())=>{const body=new FormData();body.set('file',file);return fetch(base,{method:'POST',headers:{Origin:origin},body})};
 assert.equal((await send('https://evil.test')).status,403);assert.equal(calls,0);
 assert.equal((await send(undefined,new File(['bad'],'bad.png',{type:'image/png'}))).status,400);assert.equal(calls,0);
 const success=await send();assert.equal(success.status,200);assert.equal((await success.json()).data.uri,'ipfs://'+cid);
 assert.equal(calls,1);
 requests=10;assert.equal((await send()).status,429);assert.equal(calls,1);
});
