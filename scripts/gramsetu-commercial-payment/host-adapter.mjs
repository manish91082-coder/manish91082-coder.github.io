/** Portable private deployment adapter. No deployment, credentials or provider
 * calls at import; use an injected pinned Neon HTTP driver and static reader. */
import {createHash} from 'node:crypto';
import {createCommercialRuntime} from './composition.mjs';
import {createReviewedHostBinding, REVIEWED_CANDIDATE, CHECKOUT_SCRIPT_SOURCE, CHECKOUT_FRAME_ORIGIN} from './reviewed-host-binding.mjs';

const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/;
const INTAKE=new Set(["SELECT gramsetu_evidence_intake_runtime.authorize_upload($1::uuid,$2::uuid) AS result","SELECT gramsetu_evidence_intake_runtime.commit_upload($1::uuid,$2::uuid,$3::text,$4::text,$5::integer) AS result"]);
const MEDIA=new Set(['SELECT gramsetu_public_media_runtime.authorize_asset($1::uuid,$2::text) AS value']);
const EVIDENCE=new Set(['SELECT gramsetu_catalogue_evidence_runtime.authorize_review_artifacts($1::uuid,$2::uuid,$3::uuid) AS value']);
const REAUTH=new Set(['SELECT gramsetu_pickup_reauth_runtime.authorize_pickup_proof_reissue($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz) AS value']);
const RATE=new Set(['SELECT gramsetu_runtime_security.consume($1::text,$2::text) AS value']);
const PAYMENT=new Set([
 'SELECT gramsetu_payment_runtime.authorize($1::text,$2::text,$3::text) AS value',
 'SELECT gramsetu_payment_runtime.claim_intent($1::uuid,$2::uuid,$3::text,$4::text) AS value',
 'SELECT gramsetu_payment_runtime.complete_intent($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::text,$7::text) AS value',
 'SELECT gramsetu_payment_runtime.mark_ambiguous($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value',
 'SELECT gramsetu_payment_runtime.buyer_status($1::uuid,$2::uuid,$3::text,$4::text) AS value',
 'SELECT gramsetu_payment_runtime.find_buyer_intent($1::uuid,$2::uuid,$3::text,$4::text) AS value',
 'SELECT gramsetu_payment_runtime.find_provider_intent($1::text,$2::text,$3::text) AS value',
 'SELECT gramsetu_payment_runtime.find_refund_binding($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value',
 'SELECT gramsetu_payment_runtime.record_evidence($1::text,$2::text,$3::text,$4::text,$5::text,$6::uuid,$7::uuid,$8::jsonb) AS value',
 'SELECT gramsetu_payment_runtime.record_cancel_observation($1::uuid,$2::text,$3::text,$4::jsonb,$5::text) AS value'
]);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const approvedAssets=new Set(['index.html','city-commercial-entry.js','city-commercial-easy.js','local-hindi-speech.js','city-commercial-app.js','city-commercial-build.js','city-commercial-transport.js','city-commercial-enrollment.js','city-commercial-buyer.js','rich-pickup-request-recovery.mjs','ops-route-arg-shapes-0212.mjs','ops-route-arg-shapes-0227.mjs','city-commercial-operations.js','city-commercial-aftercare.js','city-commercial-stock.js','city-commercial-catalogue.js','city-commercial-delivery.js','city-commercial-finance.js','city-commercial-bag.js','city-commercial-home.js','city-commercial-support.js','city-commercial-membership-documents.js','city-commercial-pos-review.js','city-commercial-home-returns.js','city-commercial-evidence-intake.js','city-commercial-center-cash.js','city-commercial-ops-health.js','city-commercial-catalogue-import.js','city-commercial-public-disclosure.js','city-commercial-customer-receipts.js','city-commercial-fiscal-qa.js','city-commercial-external-fiscal.js','city-commercial-enrollment-review.js','city-commercial.css','styles.css','experience.css','icon.svg','neon-browser-sdk-0.10.3.mjs','neon-browser-sdk-NOTICES.txt']);
function endpoint(value,expected){
 const u=new URL(value);
 if(u.protocol!=='postgresql:'||!/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(u.hostname)||u.hostname!==expected.hostname||decodeURIComponent(u.username)!==expected.login||u.pathname!=='/'+expected.database||!u.password||u.hash||u.port&&u.port!=='5432'||!['require','verify-full'].includes(u.searchParams.get('sslmode'))||[...u.searchParams.keys()].some(k=>!['sslmode','channel_binding'].includes(k)))throw Error('commercial_db_endpoint_invalid');
 return u;
}
/**
 * The injected neon constructor is the reviewed @neondatabase/serverless HTTP
 * API. One parameterized statement per successful autocommit response. No
 * client input selects SQL or role; no arbitrary query endpoint or write retry.
 */
export function createRestrictedCommittedRunner({role,connectionString,expected,neon,roleVerified=false}={}){
 if(roleVerified!==true||!expected||typeof neon!=='function'||!['payment','rate','reauth','evidence','media','intake'].includes(role)||typeof expected.login!=='string'||!/^gs_[a-z0-9_]{6,48}$/.test(expected.login)||!/^[-a-zA-Z0-9_]{1,63}$/.test(expected.database||''))throw Error('commercial_db_role_unverified');
 endpoint(connectionString,expected);
 const query=neon(connectionString,{fullResults:true,arrayMode:false});
 if(typeof query?.query!=='function')throw Error('commercial_db_driver_invalid');
 const allowed=role==='payment'?PAYMENT:role==='reauth'?REAUTH:role==='evidence'?EVIDENCE:role==='media'?MEDIA:role==='intake'?INTAKE:RATE;
 return async(sql,args)=>{
  if(!allowed.has(sql)||!Array.isArray(args)||args.length!==Math.max(...Array.from(sql.matchAll(/\$(\d+)/g),x=>Number(x[1])))||args.some(v=>v===undefined||typeof v==='function'))throw Error('commercial_db_statement_denied');
  try{
   const result=await query.query(sql,args,{fullResults:true,arrayMode:false});
   if(!Array.isArray(result?.rows)||result.rows.length!==1||!Object.hasOwn(result.rows[0],role==='intake'?'result':'value'))throw Error('invalid response');
   return {rows:result.rows};
  }catch{throw Error('commercial_db_commit_unconfirmed');} // no retry, raw provider error never escapes
 };
}
function isAsset(name,hash){return approvedAssets.has(name)||(/^commercial-artifacts\/[a-f0-9]{64}\.txt$/.test(name)&&name.slice(21,-4)===hash);}
function safeOrigin(value){const u=new URL(value);if(u.protocol!=='https:'||u.origin!==value||u.username||u.password)throw Error('commercial_host_origin_invalid');return u.origin;}
function response(status,code){return new Response(JSON.stringify({error:code}),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});}
function contentType(n){return types[n.slice(n.lastIndexOf('.'))];}
function sha(bytes){return createHash('sha256').update(bytes).digest('hex');}
/**
 * Host framework supplies the observed request URL; no Host/X-forwarded-host
 * rewriting. The same Request is forwarded unchanged to preserve HMAC bytes.
 * Existing closed packet is safe to serve but cannot activate APIs.
 */
export function createCommercialHostHandler({manifest,origin,sourceSha,readAsset,privateConfig={},paymentRunCommitted,rateRunCommitted,reauthRunCommitted,evidenceRunCommitted,evidenceStorage,mediaRunCommitted,publicMediaStorage,intakeRunCommitted,intakeStorage,authFetch,providerFetch,reviewedGuard,clock=Date.now}={}){
 const allowedOrigin=safeOrigin(origin);
 if(!manifest||!COMMIT.test(sourceSha)||manifest.source_sha!==sourceSha||typeof readAsset!=='function'||manifest.server_runtime_included!==false||!['CLOSED','PROTECTED_TEST',REVIEWED_CANDIDATE].includes(manifest.mode)||!manifest.files||!Object.keys(manifest.files).every(n=>isAsset(n,manifest.files[n])&&SHA.test(manifest.files[n]))||!Array.from(approvedAssets).every(n=>SHA.test(manifest.files[n]||'')))throw Error('commercial_host_packet_invalid');
 // Bind a snapshot; callers cannot mutate reviewed hashes after initialization.
 manifest=Object.freeze({...manifest,files:Object.freeze({...manifest.files})});
 const reviewed=manifest.mode===REVIEWED_CANDIDATE;
 const enabled=manifest.mode==='PROTECTED_TEST'&&manifest.origin===allowedOrigin&&privateConfig.protectedTestAuthorized===true&&privateConfig.allowedOrigin===allowedOrigin&&privateConfig.paymentEnabled!==true;
 if(enabled){const data=new URL(privateConfig.dataApiUrl);if(data.protocol!=='https:'||!/^ep-[a-z0-9-]+\.apirest\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(data.hostname)||!/^\/[a-zA-Z0-9_-]+\/rest\/v1$/.test(data.pathname)||data.username||data.password||data.port||data.search||data.hash)throw Error('commercial_host_data_api_invalid');}
 if(manifest.mode==='PROTECTED_TEST'&&!enabled)throw Error('commercial_host_test_not_authorized');
 const binding=reviewed?createReviewedHostBinding({manifest,origin:allowedOrigin,sourceSha,privateConfig,guard:reviewedGuard,readAsset,clock}):null;
 const active=enabled||reviewed;
 const allowedConnect=active?[privateConfig.auth.baseUrl,privateConfig.dataApiUrl].map(x=>new URL(x).origin).join(' '):'';
 const api=active?createCommercialRuntime({config:{...privateConfig,paymentEnabled:reviewed},paymentRunCommitted,rateRunCommitted,reauthRunCommitted,evidenceRunCommitted,evidenceStorage,mediaRunCommitted,publicMediaStorage,intakeRunCommitted,intakeStorage,authFetch,providerFetch,clock}):createCommercialRuntime();
 return async req=>{
  try{
   const u=new URL(req.url);
   if(u.origin!==allowedOrigin)return response(403,'origin_denied');
   if(binding&&!await binding())return response(503,'commercial_host_review_unavailable');
   if(u.pathname.startsWith('/api/gramsetu/')){
    if(u.search)return response(404,'not_found');
    return api(req);
   }
   if(!['GET','HEAD'].includes(req.method))return response(405,'method_not_allowed');
   if(u.search&&!/^[?](?:v|rev)=[a-f0-9]{7,40}$/.test(u.search))return response(404,'not_found');
   const prefix='/gramsetu/marketplace/';if(!u.pathname.startsWith(prefix))return response(404,'not_found');
   const name=u.pathname.slice(prefix.length)||'index.html';
   if(!Object.hasOwn(manifest.files,name)||!isAsset(name,manifest.files[name]))return response(404,'not_found');
   const asset=await readAsset(name);if(!(asset instanceof Uint8Array)||asset.byteLength>5*1024*1024||sha(asset)!==manifest.files[name])return response(503,'asset_integrity_failed');
   const headers={'Content-Type':contentType(name),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy':"default-src 'self'; script-src 'self'"+(reviewed?' '+CHECKOUT_SCRIPT_SOURCE:'')+"; frame-src "+(reviewed?CHECKOUT_FRAME_ORIGIN:"'none'")+"; style-src 'self'; img-src 'self' data:; connect-src 'self' "+allowedConnect+"; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"};
   return new Response(req.method==='HEAD'?null:asset,{status:200,headers});
  }catch{return response(503,'commercial_host_unavailable');}
 };
}
