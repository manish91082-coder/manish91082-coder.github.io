/** Narrow derivative of verified canonical host adapter: only exact protected
 * checkout mode. Deliberately excludes legacy/live/runtime/provider imports. */
import {createHash} from 'node:crypto';
import {createLocalQaServerHost} from './qa-server-host.mjs';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const approvedAssets=new Set(['index.html','city-commercial-entry.js','city-commercial-easy.js','local-hindi-speech.js','city-commercial-app.js','city-commercial-build.js','city-commercial-transport.js','city-commercial-enrollment.js','city-commercial-buyer.js','city-commercial-operations.js','city-commercial-aftercare.js','city-commercial-stock.js','city-commercial-catalogue.js','city-commercial-delivery.js','city-commercial-finance.js','city-commercial-bag.js','city-commercial-home.js','city-commercial-support.js','city-commercial-membership-documents.js','city-commercial-pos-review.js','city-commercial-home-returns.js','city-commercial-evidence-intake.js','city-commercial-center-cash.js','city-commercial-ops-health.js','city-commercial-catalogue-import.js','city-commercial-public-disclosure.js','city-commercial-customer-receipts.js','city-commercial-fiscal-qa.js','city-commercial-external-fiscal.js','city-commercial-enrollment-review.js','city-commercial.css','styles.css','experience.css','icon.svg','neon-browser-sdk-0.10.3.mjs','neon-browser-sdk-NOTICES.txt']);
function isAsset(name,hash){return approvedAssets.has(name)||(/^commercial-artifacts\/[a-f0-9]{64}\.txt$/.test(name)&&name.slice(21,-4)===hash);}
function safeOrigin(value){const u=new URL(value);if(u.protocol!=='https:'||u.origin!==value||u.username||u.password)throw Error('commercial_host_origin_invalid');return u.origin;}
function response(status,code){return new Response(JSON.stringify({error:code}),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});}
function contentType(n){return types[n.slice(n.lastIndexOf('.'))];}
function sha(bytes){return createHash('sha256').update(bytes).digest('hex');}
export function createCommercialHostHandler({manifest,origin,sourceSha,readAsset,privateConfig={},qaRpcHandler,qaRpcPaths,qaRateCommitted,qaAuthHandler}={}){
 const allowedOrigin=safeOrigin(origin);
 if(!manifest||!COMMIT.test(sourceSha)||manifest.source_sha!==sourceSha||typeof readAsset!=='function'||manifest.mode!=='PROTECTED_TEST'||manifest.origin!==allowedOrigin||manifest.server_runtime_included!==false||manifest.production_ready!==false||!manifest.files||!Object.keys(manifest.files).every(n=>isAsset(n,manifest.files[n])&&SHA.test(manifest.files[n]))||!Array.from(approvedAssets).every(n=>SHA.test(manifest.files[n]||''))||typeof qaAuthHandler!=='function')throw Error('commercial_host_packet_invalid');
 manifest=Object.freeze({...manifest,files:Object.freeze({...manifest.files})});
 const qaHost=createLocalQaServerHost({manifest,origin:allowedOrigin,sourceSha,privateConfig,qaRpcHandler,qaRpcPaths,qaRateCommitted,readAsset,sha});if(!qaHost)throw Error('qa_server_host_closed');
 return async req=>{
  try{
   const u=new URL(req.url);if(u.origin!==allowedOrigin)return response(403,'origin_denied');
   const qa=await qaHost.handle(req,qaAuthHandler);if(qa!==null)return qa;
   if(!['GET','HEAD'].includes(req.method))return response(405,'method_not_allowed');
   if(u.search&&!/^[?](?:v|rev)=[a-f0-9]{7,40}$/.test(u.search))return response(404,'not_found');
   const prefix='/gramsetu/marketplace/';if(!u.pathname.startsWith(prefix))return response(404,'not_found');
   const name=u.pathname.slice(prefix.length)||'index.html';if(!Object.hasOwn(manifest.files,name)||!isAsset(name,manifest.files[name]))return response(404,'not_found');
   const asset=await readAsset(name);if(!(asset instanceof Uint8Array)||asset.byteLength>5*1024*1024||sha(asset)!==manifest.files[name])return response(503,'asset_integrity_failed');
   const headers={'Content-Type':contentType(name),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy':"default-src 'self'; script-src 'self'; frame-src 'none'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"};
   return new Response(req.method==='HEAD'?null:asset,{status:200,headers});
  }catch{return response(503,'commercial_host_unavailable');}
 };
}
