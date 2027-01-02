/** Detached proposal. Never enables a host by itself, never authenticates actors,
 * never changes the canonical scope or writes data. Wire only after exact protected
 * E2E PASS + owner/Tech review of the exact guest snapshot and outer exception. */
import {createHash} from 'node:crypto';
const ORIGIN='https://br-spring-snow-bi727x8j-gsujjaincheckout.compute.c-5.ap-southeast-1.aws.neon.tech';
const GEN='gs-ujjain-checkout-20261224-v1';
const MARKET='/gramsetu/marketplace/';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const PUB_FILES=new Set(['index.html','city-commercial-entry.js','city-commercial-easy.js','local-hindi-speech.js','city-commercial-app.js','city-commercial-build.js','city-commercial-transport.js','city-commercial-enrollment.js','city-commercial-buyer.js','city-commercial-operations.js','city-commercial-aftercare.js','city-commercial-stock.js','city-commercial-catalogue.js','city-commercial-delivery.js','city-commercial-finance.js','city-commercial-bag.js','city-commercial-home.js','city-commercial-support.js','city-commercial-membership-documents.js','city-commercial-pos-review.js','city-commercial-home-returns.js','city-commercial-evidence-intake.js','city-commercial-center-cash.js','city-commercial-ops-health.js','city-commercial-catalogue-import.js','city-commercial-public-disclosure.js','city-commercial-customer-receipts.js','city-commercial-fiscal-qa.js','city-commercial-external-fiscal.js','city-commercial-enrollment-review.js','city-commercial.css','styles.css','experience.css','icon.svg']);
const DISABLED=['payment','passwordReset','pickupReauth','privateEvidence','batchBag','publicMedia','homeTest','support','membershipDocuments','posTestReview','homeAftercareTest','privateEvidenceIntake','centerCashTest','opsHealth','catalogueImport','enrollmentReview','customerReceipts','fiscalQa','externalFiscal'].map(k=>k+'Enabled');
const CONFIG_KEYS=new Set(['enabled','sourceSha','mode','origin','authMode','authUrl','rpcMode','enrollment','approvedArtifactHashes','offerArtifacts','enrollmentArtifacts','supplyArtifacts',...DISABLED]);
const GUEST=new Map([['/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers','HOME'],['/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers','COLLECTION']]);
const COLLECTIONS=new Set(['ALL','VILLAGE_ORIGIN','MP_LOCAL_FOOD','MP_ART_HANDLOOM']);
const OFFER_KEYS=['id','revision','mode','sale_model','category_class','unit_price_minor','tax_per_unit_minor','pickup_fee_minor','max_quantity','product_name','sku_code','net_quantity','quantity_unit','public_name','district','village','activity_claim','location_name'];
const sha=x=>createHash('sha256').update(x).digest('hex');
const obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exact=(v,keys)=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const compact=v=>JSON.stringify(v,Array.isArray(v)?undefined:Object.keys(v).sort());
const noStore={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Type':'application/json; charset=utf-8'};
const json=(status,value)=>new Response(JSON.stringify(value),{status,headers:noStore});
const deny=(status=404,code='NOT_AVAILABLE')=>json(status,{code});
const empty=kind=>json(200,{value:kind==='HOME'?[]:{offers:[],limited:false}});
const safeLabel=v=>typeof v==='string'&&v.length>=3&&v.length<=120&&!/[\u0000-\u001f<>&@]/.test(v)&&(/^(?:QA[ -]|परीक्षण |काल्पनिक )/.test(v));
function fixtureOnly(o,plan){
 return exact(o,OFFER_KEYS)&&UUID.test(o.id||'')&&o.id===plan.offerId&&Number.isSafeInteger(o.revision)&&o.revision>0&&o.revision===plan.offerRevision&&o.mode==='test'&&o.sale_model==='INDEPENDENT_SELLER_ONLINE'&&o.category_class==='MP_ART_HANDLOOM'&&o.unit_price_minor===2500&&o.tax_per_unit_minor===0&&o.pickup_fee_minor===500&&o.max_quantity===1&&o.net_quantity===1&&o.quantity_unit==='piece'&&o.activity_claim==='MADE'&&['Ujjain','उज्जैन'].includes(o.district)&&[o.product_name,o.public_name,o.village,o.location_name].every(safeLabel)&&typeof o.sku_code==='string'&&/^QA-[A-Za-z0-9-]{1,72}$/.test(o.sku_code);
}
function staticType(n){return n.endsWith('.html')?'text/html':n.endsWith('.js')?'text/javascript':n.endsWith('.css')?'text/css':n.endsWith('.svg')?'image/svg+xml':'';}
async function bodyBytes(stream,limit,ms){
 if(!stream)throw Error('body');const reader=stream.getReader();let total=0,timer,expired=false;const out=[];
 try{await Promise.race([(async()=>{for(;;){const {done,value}=await reader.read();if(expired)throw Error('timeout');if(done)break;if(!(value instanceof Uint8Array)||((total+=value.byteLength)>limit))throw Error('size');out.push(Buffer.from(value));}})(),new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;void reader.cancel().catch(()=>{});reject(Error('timeout'));},ms);})]);}catch(e){void reader.cancel().catch(()=>{});throw e;}finally{clearTimeout(timer);try{reader.releaseLock();}catch{}}
 if(!total)throw Error('empty');return Buffer.concat(out,total);
}
async function boundedJson(request,limit,ms){
 const len=request.headers.get('content-length');
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)<1||Number(len)>limit)||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||'')||request.headers.get('content-encoding')&&request.headers.get('content-encoding')!=='identity')throw Error('body');
 const bytes=await bodyBytes(request.body,limit,ms);if(len!==null&&Number(len)!==bytes.byteLength)throw Error('length');
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
function reviewed({env,pins,guestPins,manifest,cfg,plan,offer,now}){
 if(env.GS_CHECKOUT_PUBLIC_GUEST_REVIEW!=='1'||env.GS_CHECKOUT_EXPECTED_ORIGIN!==ORIGIN||env.GS_CHECKOUT_GENERATION!==GEN||env.NEON_BRANCH_ID!=='br-spring-snow-bi727x8j')return false;
 if(!guestPins||guestPins.origin!==ORIGIN||guestPins.generation!==GEN||guestPins.sourceSha!==pins.sourceSha||!COMMIT.test(pins.sourceSha||'')||['packetSha','scopePlanSha','reviewSha','ciSha'].some(k=>!SHA.test(pins[k]||'')||guestPins[k]!==pins[k]))return false;
 // Separate exact reviewed evidence pins; not an environment toggle alone.
 if(['protectedE2ESha','guestApprovalSha','guestOfferSha'].some(k=>!SHA.test(guestPins[k]||''))||env.GS_CHECKOUT_PUBLIC_E2E_SHA!==guestPins.protectedE2ESha||env.GS_CHECKOUT_PUBLIC_APPROVAL_SHA!==guestPins.guestApprovalSha||env.GS_CHECKOUT_PUBLIC_OFFER_SHA!==guestPins.guestOfferSha)return false;
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(guestPins.approvedAtMs)||!Number.isSafeInteger(guestPins.expiresAtMs)||guestPins.approvedAtMs>now||now>=guestPins.expiresAtMs||guestPins.expiresAtMs-guestPins.approvedAtMs>86400000||env.GS_CHECKOUT_PUBLIC_EXPIRY_MS!==String(guestPins.expiresAtMs))return false;
 if(!manifest||manifest.mode!=='PROTECTED_TEST'||manifest.origin!==ORIGIN||manifest.source_sha!==pins.sourceSha||manifest.production_ready!==false||manifest.rpc_mode!=='same_origin_server'||manifest.server_runtime_included!==false||manifest.review_sha!==pins.reviewSha||manifest.scope_sha!==pins.scopePlanSha||manifest.ci_sha!==pins.ciSha||!obj(manifest.files)||!Array.from(PUB_FILES,n=>SHA.test(manifest.files[n]||'')).every(Boolean))return false;
 if(!obj(cfg)||!Object.keys(cfg).every(k=>CONFIG_KEYS.has(k))||cfg.enabled!==true||cfg.mode!=='test'||cfg.rpcMode!=='same_origin_server'||cfg.authMode!=='same_origin'||cfg.authUrl!==ORIGIN+'/api/gramsetu/auth'||cfg.origin!==ORIGIN||cfg.sourceSha!==pins.sourceSha||cfg.enrollment!=='managed'||DISABLED.some(k=>cfg[k]!==false))return false;
 if(!plan||plan.mode!=='test'||plan.pin!=='456001'||plan.reviewSha!==pins.reviewSha||!UUID.test(plan.offerId||'')||!SHA.test(plan.termsSha||'')||!fixtureOnly(offer,plan)||sha(compact(offer))!==guestPins.guestOfferSha)return false;
 const selected=cfg.offerArtifacts?.[plan.offerId];
 if(!Array.isArray(cfg.approvedArtifactHashes)||cfg.approvedArtifactHashes.length!==1||cfg.approvedArtifactHashes[0]!==plan.termsSha||!exact(cfg.offerArtifacts,[plan.offerId])||!exact(selected,['revision','sha256'])||selected.revision!==plan.offerRevision||selected.sha256!==plan.termsSha||Object.keys(cfg.enrollmentArtifacts||{}).length||Object.keys(cfg.supplyArtifacts||{}).length)return false;
 return true;
}
/** input must be validated package state supplied by existing exact checkout
 * preview constructor, not an untrusted manifest/request. No guest route if
 * any bind is absent; operator still needs separately authorized release. */
export function createPublicGuestReviewPolicy({env={},pins={},guestPins,manifest,cfg,plan,publicOffer,handler,clock=Date.now}={}){
 let enabled=false;try{enabled=typeof handler==='function'&&reviewed({env,pins,guestPins,manifest,cfg,plan,offer:publicOffer,now:clock()});}catch{}
 if(!enabled)return Object.freeze({enabled:false,handle:async()=>null});
 const approved=Object.freeze({...publicOffer}),allowedHashes=Object.freeze({...manifest.files}),scope=Object.freeze({offerId:plan.offerId,offerRevision:plan.offerRevision}),expires=guestPins.expiresAtMs;
 // The inner host retains its committed global limiter. This additional low
 // per-instance cap + concurrency bound is not a distributed quota guarantee;
 // the review must close if shared capacity is exhausted or load increases.
 let active=0,windowStart=0,windowCount=0;
 const reserve=()=>{const now=clock();if(!Number.isFinite(now))return false;if(now<windowStart||now-windowStart>=60000){windowStart=now;windowCount=0;}if(active>=2||windowCount>=12)return false;active++;windowCount++;return true;};
 async function handle(request){
  try{
   if(!Number.isFinite(clock())||clock()>=expires)return deny(404,'REVIEW_EXPIRED');
   const u=new URL(request.url);if(u.origin!==ORIGIN||u.username||u.password||u.search||u.hash||request.headers.has('authorization'))return deny(403,'DENIED');
   if((request.method==='GET'||request.method==='HEAD')&&u.pathname.startsWith(MARKET)){
    const n=u.pathname.slice(MARKET.length)||'index.html';
    if(!PUB_FILES.has(n)||!SHA.test(allowedHashes[n]||''))return deny();
    // Do not forward cookies, arbitrary headers or credentials even to static routes.
    const r=await handler(new Request(u.href,{method:request.method}));
    if(!(r instanceof Response)||r.status!==200||r.headers.has('set-cookie')||r.headers.has('www-authenticate')||r.headers.has('location')||!r.headers.get('content-type')?.toLowerCase().startsWith(staticType(n)))return deny(503,'ASSET_UNAVAILABLE');
    if(request.method==='HEAD')return new Response(null,{status:200,headers:staticHeaders(r)});
    const bytes=await bodyBytes(r.body,5*1024*1024,3000);
    if(sha(bytes)!==allowedHashes[n])return deny(503,'ASSET_UNAVAILABLE');
    return new Response(bytes,{status:200,headers:staticHeaders(r)});
   }
   if(u.pathname.startsWith('/api/gramsetu/auth/')||u.pathname.startsWith('/api/gramsetu/rpc/private/'))return deny(401,'CONTROLLED_TEST_ACCOUNT_REQUIRED'); // no WWW-Authenticate, no body/auth/provider access
   const kind=GUEST.get(u.pathname);
   if(!kind||request.method!=='POST'||request.headers.get('origin')!==ORIGIN||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.has('x-gramsetu-expected-actor'))return deny(403,'DENIED');
   let args;try{args=await boundedJson(request,1024,1500);}catch{return deny(400,'INVALID_REQUEST');}
   const keys=kind==='HOME'?['p_pin','p_limit']:['p_pin','p_collection','p_mode','p_limit'];
   if(!exact(args,keys)||typeof args.p_pin!=='string'||!/^[1-9][0-9]{5}$/.test(args.p_pin)||!Number.isSafeInteger(args.p_limit)||args.p_limit<1||args.p_limit>12||kind==='COLLECTION'&&(!COLLECTIONS.has(args.p_collection)||args.p_mode!=='test'))return deny(400,'INVALID_REQUEST');
   // Canonical review scope explicitly has no availability outside 456001.
   if(args.p_pin!=='456001')return empty(kind);
   if(!reserve())return deny(429,'REVIEW_BUSY');
   try{
    const headers={'Content-Type':'application/json','Origin':ORIGIN};
    const r=await handler(new Request(u.href,{method:'POST',headers,body:JSON.stringify(args)}));
    if(!(r instanceof Response)||r.headers.has('set-cookie')||r.headers.has('www-authenticate')||r.headers.has('location'))return deny(503,'CATALOGUE_UNAVAILABLE');
    if(r.status===429)return deny(429,'REVIEW_BUSY');if(r.status!==200)return deny(503,'CATALOGUE_UNAVAILABLE');
    const envelope=await boundedJson(r,16384,2500);
    if(!exact(envelope,['value']))return deny(503,'CATALOGUE_UNAVAILABLE');
    const value=envelope.value,rows=kind==='HOME'?value:exact(value,['offers','limited'])&&value.limited===false?value.offers:null;
    if(!Array.isArray(rows)||rows.length>1)return deny(503,'CATALOGUE_UNAVAILABLE');
    if(rows.length===0)return empty(kind); // actual stock gate may now hide offer
    if(!fixtureOnly(rows[0],scope)||compact(rows[0])!==compact(approved)||kind==='COLLECTION'&&!['ALL','MP_ART_HANDLOOM'].includes(args.p_collection))return deny(503,'CATALOGUE_UNAVAILABLE');
    // Respond from current verified data, never replay the approved snapshot.
    return json(200,{value:kind==='HOME'?rows:{offers:rows,limited:false}});
   }finally{active--;}
  }catch{return deny(503,'REVIEW_UNAVAILABLE');}
 }
 return Object.freeze({enabled:true,handle});
}
function staticHeaders(r){const h=new Headers();for(const k of ['content-type','content-security-policy','permissions-policy'])if(r.headers.has(k))h.set(k,r.headers.get(k));for(const [k,v] of Object.entries(noStore))if(k!=='Content-Type')h.set(k,v);
 // Public HTML self-only connections: no Data API or third-party auth/payment.
 h.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; frame-src 'none'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
 return h;}

