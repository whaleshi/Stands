import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {shareCopy,type ShareContent} from '../src/lib/share-content';
import {renderShareImage} from './share-image';
import {SHARE_PREVIEW_VERSION} from '../shared/share-preview';

export type PreviewRequest={address?:string;platform:boolean;intent:'market'|'endorsement';source?:string;language:'zh'|'en'};
type Options={load:(request:PreviewRequest)=>Promise<ShareContent|undefined>;root?:string;render?:typeof renderShareImage;now?:()=>number};
const ORIGIN='https://stands.social';
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const removeSocialTags=(html:string)=>html.replace(/<meta\b[^>]*(?:name|property)\s*=\s*["'](?:og:[^"']*|twitter:[^"']*)["'][^>]*>/gi,'');
export function previewHtml(template:string,content:ShareContent,url:string,imageUrl:string,language:'zh'|'en'){
  const copy=shareCopy(content,'',language).trim(),title=copy.split('\n')[0],description=copy.split('\n').slice(1).filter(Boolean).join(' ');
  const tags=[['property','og:type','website'],['property','og:site_name','Stands'],['property','og:url',url],['property','og:title',title],['property','og:description',description],['property','og:image',imageUrl],['property','og:image:secure_url',imageUrl],['property','og:image:type','image/png'],['property','og:image:width','1200'],['property','og:image:height','630'],['property','og:image:alt',content.name+' $'+content.symbol],['name','description',description],['name','twitter:card','summary_large_image'],['name','twitter:site','@standssocial'],['name','twitter:title',title],['name','twitter:description',description],['name','twitter:image',imageUrl],['name','twitter:image:alt',content.name+' $'+content.symbol]];
  return template.replace(/<title>[\s\S]*?<\/title>/i,'').replace(/<meta\b[^>]*(?:name|property)\s*=\s*["'](?:og:[^"']*|twitter:[^"']*|description)["'][^>]*>/gi,'')
    .replace(/<\/head>/i,`<title>${escape(title)} · Stands</title>\n`+tags.map(([kind,name,value])=>`<meta ${kind}="${name}" content="${escape(value)}"/>`).join('\n')+'\n</head>');
}
export function createSharePreview({load,root=process.env.STANDS_APP_ROOT||process.cwd(),render=renderShareImage,now=Date.now}:Options){
  const contentCache=new Map<string,{until:number;value:Promise<ShareContent|undefined>}>();
  const snapshots=new Map<string,{at:number;content:ShareContent;request:PreviewRequest;png?:Promise<Buffer>}>();
  const getContent=(request:PreviewRequest)=>{
    const key=JSON.stringify(request),cached=contentCache.get(key);if(cached&&cached.until>now())return cached.value;
    if(contentCache.size>=64)contentCache.delete(contentCache.keys().next().value!);
    const entry={until:now()+30_000,value:load(request)};
    entry.value=entry.value.then(c=>{if(c?.state==='pending'&&c.deadline!==null)entry.until=Math.min(entry.until,c.deadline);return c;}).catch(e=>{contentCache.delete(key);throw e;});contentCache.set(key,entry);return entry.value;
  };
  return async(req:IncomingMessage,res:ServerResponse,url:URL)=>{
    const token=url.pathname.match(/^\/(?:api\/share\/page\/)?token\/(0x[\da-f]{40})\/?$/i);
    const picture=url.pathname.match(/^\/api\/share\/image\/(0x[\da-f]{40}|platform)\.png$/i);
    const platform=url.pathname==='/platform'||url.pathname==='/api/share/page/platform';
    if(!token&&!picture&&!platform)return false;
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return true;}
    const source=url.searchParams.get('source')?.toLowerCase();
    if(source&&!['boxa','ronspad','kleos','ascend'].includes(source)){res.writeHead(400);res.end('Invalid source');return true;}
    const request:PreviewRequest={address:(token?.[1]||(picture?.[1]!=='platform'?picture?.[1]:undefined))?.toLowerCase(),platform:platform||picture?.[1]==='platform',intent:url.searchParams.get('share')==='endorsement'?'endorsement':'market',source,language:url.searchParams.get('lang')==='en'?'en':'zh'};
    let template='';
    if(!picture){
      template=await readFile(resolve(root,'dist/index.html'),'utf8').catch(()=>readFile(resolve(root,'index.html'),'utf8'));
      if(!template.includes('</head>'))template=await readFile(resolve(root,'index.html'),'utf8');
    }
    try{
      const version=url.searchParams.get('v');
      const pinned=picture&&version?snapshots.get(version):undefined;
      let content=pinned&&now()-pinned.at<30*60_000&&JSON.stringify(pinned.request)===JSON.stringify(request)?pinned.content:await getContent(request);
      if(!content){res.writeHead(404,{'Content-Type':picture?'text/plain':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:picture?'Not found':removeSocialTags(template));return true;}
      const v=createHash('sha256').update(JSON.stringify([SHARE_PREVIEW_VERSION,request,content])).digest('hex').slice(0,20);
      let snapshot=snapshots.get(v);
      if(!snapshot){if(snapshots.size>=64)snapshots.delete(snapshots.keys().next().value!);snapshot={at:now(),content,request};snapshots.set(v,snapshot);}
      const params=new URLSearchParams({share:request.intent,lang:request.language});if(source)params.set('source',source);
      const path=request.platform?'/platform':'/token/'+request.address;
      if(picture){
        snapshot.png??=render(content,request.language,root).catch(e=>{snapshot!.png=undefined;throw e;});
        const png=await snapshot.png,etag='"'+createHash('sha256').update(png).digest('hex')+'"';
        const headers={'Content-Type':'image/png','Content-Length':String(png.length),'Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff',ETag:etag};
        if(req.headers['if-none-match']===etag){res.writeHead(304,{'Cache-Control':headers['Cache-Control'],ETag:etag});res.end();return true;}
        res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:png);return true;
      }
      const pageParams=new URLSearchParams(params),ref=url.searchParams.get('ref');
      const preview=url.searchParams.get('preview');
      pageParams.set('preview',preview&&new RegExp('^'+SHARE_PREVIEW_VERSION+'-\\d{10,16}$').test(preview)?preview:SHARE_PREVIEW_VERSION);
      if(ref&&/^[a-zA-Z0-9_-]{1,160}$/.test(ref))pageParams.set('ref',ref);
      if(url.searchParams.get('from')==='markets')pageParams.set('from','markets');
      const canonical=ORIGIN+path+'?'+pageParams;params.set('v',v);
      const imageUrl=ORIGIN+'/api/share/image/'+(request.platform?'platform':request.address)+'.png?'+params;
      const html=previewHtml(template,content,canonical,imageUrl,request.language);
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=30','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:html);return true;
    }catch{
      // Keep the app bootstrap, but never cache the site's generic artwork as a token card.
      res.writeHead(503,{'Content-Type':picture?'text/plain':'text/html; charset=utf-8','Cache-Control':'no-store','Retry-After':'5'});
      res.end(req.method==='HEAD'?undefined:picture?'Preview temporarily unavailable':removeSocialTags(template));return true;
    }
  };
}
