import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createCanvas,GlobalFonts,loadImage,Path2D,type Image} from '@napi-rs/canvas';
import {paintSharePoster} from '../src/lib/share-poster';
import type {ShareContent} from '../src/lib/share-content';
import {resolveIpfsUri} from '../src/lib/ipfs';

const fonts=fileURLToPath(new URL('./assets/fonts/',import.meta.url));
let assets:Promise<{logo:Image;brand:Image}>|undefined;
const remote=new Map<string,Promise<Image|null>>();
const hosts=new Set(['stands.mypinata.cloud','pbs.twimg.com','abs.twimg.com','i.imgur.com','ipfs.io','cdn.boxa.club','boxa.club','www.thekleos.pro','app.ascendlaunch.xyz']);

/** Inspect raster headers before decoding untrusted images into native memory. */
export function rasterDimensions(b:Buffer):[number,number]|undefined {
  if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return[b.readUInt32BE(16),b.readUInt32BE(20)];
  if(b.length>=30&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
    const kind=b.toString('ascii',12,16);
    if(kind==='VP8X')return[1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
    if(kind==='VP8L'&&b[20]===0x2f){const n=b.readUInt32LE(21);return[(n&0x3fff)+1,((n>>>14)&0x3fff)+1];}
    if(kind==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a)return[b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
  }
  if(b.length>4&&b[0]===0xff&&b[1]===0xd8){
    let i=2;
    while(i+4<b.length){
      if(b[i++]!==0xff)return;
      while(b[i]===0xff)i++;
      const marker=b[i++];if(marker===0xd9||marker===0xda)return;
      if(marker===1||(marker>=0xd0&&marker<=0xd7))continue;
      if(i+2>b.length)return;const size=b.readUInt16BE(i);
      if(size<2||i+size>b.length)return;
      if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)&&size>=7)return[b.readUInt16BE(i+5),b.readUInt16BE(i+3)];
      i+=size;
    }
  }
}
export function allowedShareImage(value:string){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&(hosts.has(u.hostname)||u.hostname.endsWith('.mypinata.cloud')||u.hostname.endsWith('.supabase.co'));}catch{return false;}
}
async function readRemote(value:string):Promise<Image|null>{
  if(!allowedShareImage(value))return null;
  try{
    const response=await fetch(value,{redirect:'error',signal:AbortSignal.timeout(4500)});
    if(!response.ok||!response.body||Number(response.headers.get('content-length'))>4*1024*1024)return null;
    const chunks:Uint8Array[]=[];let bytes=0;
    const reader=response.body.getReader();
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4*1024*1024){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
    const buffer=Buffer.concat(chunks),dimensions=rasterDimensions(buffer);
    if(!dimensions||dimensions.some(n=>n<1||n>4096)||dimensions[0]*dimensions[1]>8_000_000)return null;
    const decoded=await loadImage(buffer),scale=Math.min(1,256/decoded.width,256/decoded.height);
    const thumbnail=createCanvas(Math.max(1,Math.round(decoded.width*scale)),Math.max(1,Math.round(decoded.height*scale)));
    thumbnail.getContext('2d').drawImage(decoded,0,0,thumbnail.width,thumbnail.height);
    return await loadImage(await thumbnail.encode('png'));
  }catch{return null;}
}
async function image(value:string|undefined,root:string):Promise<Image|null>{
  const uri=resolveIpfsUri(value);if(!uri)return null;
  if(/^\/assets\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/.test(uri))return readFile(resolve(root,'public'+uri)).then(b=>loadImage(b)).catch(()=>null);
  if(!allowedShareImage(uri))return null;
  let pending=remote.get(uri);
  if(!pending){if(remote.size>=64)remote.delete(remote.keys().next().value!);pending=readRemote(uri);remote.set(uri,pending);void pending.then(value=>{if(!value)remote.delete(uri)});}
  return pending;
}
let active=0;
const queue:Array<()=>void>=[];
export async function renderShareImage(content:ShareContent,language:'zh'|'en',root=process.env.STANDS_APP_ROOT||process.cwd()){
  if(active>=2){if(queue.length>=16)throw Error('shareRendererBusy');await new Promise<void>(r=>queue.push(r));}
  else active++;
  try{
    if(!assets){
      GlobalFonts.registerFromPath(resolve(fonts,'Manrope.ttf'),'Manrope Variable');
      GlobalFonts.registerFromPath(resolve(fonts,'NotoSansSC.ttf'),'Noto Sans SC');
      assets=Promise.all(['logo.png','banner.png'].map(name=>readFile(resolve(root,'public/assets',name)).then(b=>loadImage(b)))).then(([logo,brand])=>({logo,brand}));
    }
    const {logo,brand}=await assets;
    const [art,avatar]=await Promise.all([image(content.image,root),content.kind==='endorsement'?image(content.target?.avatarUrl,root):null]);
    const canvas=createCanvas(1200,630);
    paintSharePoster(canvas.getContext('2d'),{logo,brand,image:art||logo,avatar:avatar||logo},content,language,value=>new Path2D(value));
    return await canvas.encode('png');
  }finally{const next=queue.shift();if(next)next();else active--;}
}
