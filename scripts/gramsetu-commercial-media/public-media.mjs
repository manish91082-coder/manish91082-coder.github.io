/** Approved public derivative only. No arbitrary locator or private evidence API. */
import {createHash,timingSafeEqual} from 'node:crypto';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const mime=new Set(['image/webp','image/png','image/jpeg']);
const denied=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const unavailable=()=>new Response(null,{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function valid(d,id){return d&&d.assetId===id&&SHA.test(d.sha256)&&mime.has(d.mimeType)&&Number.isInteger(d.byteCount)&&d.byteCount>0&&d.byteCount<=2000000&&d.width===800&&d.height===600&&d.logicalKey==='commercial-public/'+id+'/'+d.sha256+({'image/webp':'.webp','image/png':'.png','image/jpeg':'.jpg'}[d.mimeType]);}
function signature(b,m){return m==='image/png'?b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):m==='image/webp'?b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP':b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255}
export function createCommercialPublicMediaHandler({enabled=false,origin,mode,runCommitted,storage,limitRequest}={}){
 if(!enabled)return async()=>unavailable();
 const u=new URL(origin);if(u.origin!==origin||u.protocol!=='https:'||!['test','live'].includes(mode)||typeof runCommitted!=='function'||typeof storage?.getBytes!=='function'||typeof limitRequest!=='function')throw Error('commercial_public_media_host_unconfigured');
 const authorize=async id=>(await runCommitted('SELECT gramsetu_public_media_runtime.authorize_asset($1::uuid,$2::text) AS value',[id,mode]))?.rows?.[0]?.value;
 return async req=>{try{
 const u=new URL(req.url),prefix='/api/gramsetu/media/';if(u.origin!==origin||u.search||!u.pathname.startsWith(prefix)||!['GET','HEAD'].includes(req.method))return denied();
 const id=u.pathname.slice(prefix.length);if(!UUID.test(id))return denied();
 if((await limitRequest({scope:'public_media_global',subject:'shared'}))?.allowed!==true)return unavailable();
 const a=await authorize(id);if(!valid(a,id))return denied();
 const raw=await storage.getBytes(a.logicalKey,a.byteCount);if(!(raw instanceof Uint8Array)||raw.byteLength!==a.byteCount)return denied();
 const bytes=Buffer.from(raw);if(!signature(bytes,a.mimeType)||!timingSafeEqual(createHash('sha256').update(bytes).digest(),Buffer.from(a.sha256,'hex')))return denied();
 const b=await authorize(id);if(!valid(b,id)||JSON.stringify(b)!==JSON.stringify(a))return denied(); // revocation while storage read
 return new Response(req.method==='HEAD'?null:bytes,{status:200,headers:{'Content-Type':a.mimeType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'}});
 }catch{return denied()}};
}
