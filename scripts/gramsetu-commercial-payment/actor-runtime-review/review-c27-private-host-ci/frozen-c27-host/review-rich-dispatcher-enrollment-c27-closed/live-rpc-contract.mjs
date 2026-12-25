/** REVIEW ONLY. Live transport contract, not an active production service.
 * Independent signed release verifier + native role adapter + DB authorization
 * wrappers required. No TEST constants/pins promoted. No payment provider logic.
 */
import {createHash,createHmac} from 'node:crypto';
import {LIMITS,within,txSettings} from './bounds.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;const SHA=/^[a-f0-9]{64}$/;const COMMIT=/^[a-f0-9]{40}$/;
const assert=x=>{if(!x)throw Error('LIVE_BOUNDARY_DENIED');};const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;const keys=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const normalized=x=>Array.isArray(x)?x.map(normalized):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,normalized(x[k])])):x;
export const digest=x=>createHash('sha256').update(JSON.stringify(normalized(x))).digest('hex');
// Canonical SQL counterpart must enforce same bound and ASCII key ordering;
// no JS prototype keys, integer-like keys, floats, NUL or invalid UTF-16.
function clean(v,depth=0){
 assert(depth<=8);
 if(v===null||typeof v==='boolean')return;
 if(typeof v==='number'){assert(Number.isSafeInteger(v));return;}
 if(typeof v==='string'){assert(Buffer.byteLength(v)<=8192&&!v.includes('\0')&&Buffer.from(v).toString('utf8')===v);return;}
 if(Array.isArray(v)){assert(v.length<=100);for(const x of v)clean(x,depth+1);return;}
 assert(plain(v)&&Object.keys(v).length<=80);for(const k of Object.keys(v)){assert(/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k));clean(v[k],depth+1);}
}
export function canonicalArgsDigest(v){assert(plain(v));clean(v);const text=JSON.stringify(normalized(v));assert(Buffer.byteLength(text)<=16384);return createHash('sha256').update(text).digest('hex');}

const uuid=x=>typeof x==='string'&&UUID.test(x),sha=x=>typeof x==='string'&&SHA.test(x),positive=(x,max)=>Number.isSafeInteger(x)&&x>0&&x<=max;
const route=(lane,params,kind,resource,mut=false,check=()=>true,scopeOutput=false)=>({lane,params,kind,resource,mut,check,scopeOutput});
const R={
 read_my_city_commercial_pickup_quote:route('customer',[['p_scope','uuid'],['p_slot','uuid'],['p_quantity','integer']],'offer','p_scope',false),
 submit_my_city_commercial_pickup:route('customer',[['p_request_id','uuid'],['p_scope','uuid'],['p_slot','uuid'],['p_quantity','integer'],['p_reviewed_quote','jsonb'],['p_proof_sha256','text'],['p_confirmed','boolean']],'offer','p_scope',true),
 list_my_city_commercial_orders:route('customer',[['p_limit','integer']],'scoped_list',null,false,a=>a.p_limit<=50,true),
 read_my_city_commercial_cancel:route('customer',[['p_order','uuid']],'order','p_order'),
 request_my_city_commercial_cancel:route('customer',[['p_order','uuid'],['p_request','uuid'],['p_reason','text'],['p_confirmed','boolean']],'order','p_order',true,a=>['CHANGED_MIND','DUPLICATE_ORDER','OTHER'].includes(a.p_reason)),
 accept_city_commercial_pickup_order:route('seller',[['p_order_id','uuid'],['p_request_id','uuid'],['p_confirmed','boolean']],'order','p_order_id',true)
};
export const CORE_ROUTES=Object.freeze(Object.keys(R));
const QUOTE=['offer_scope_id','revision','mode','terms_sha256','listing_id','sku_id','sku_code','product_name','seller_name','seller_id','sale_model','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id','pickup_approval_id','pickup_location_id','pickup_site_name','pickup_slot_id','pickup_partner_id','pin','opens_at','closes_at','quantity','currency','unit_price_minor','subtotal_minor','tax_minor','pickup_fee_minor','total_minor'];
const ORDER=['order_id','order_number','order_status','created_at','currency','amount_minor','quantity','product_name','seller_name','pickup_site_name','opens_at','closes_at','eligible_until','seller_of_record_id','sale_model','mode','payment_status','proof_reissue_possible'];
const CANCEL=['orderId','status','reason','requestedAt','paymentDisposition'];
const text=v=>typeof v==='string'&&v.length>0&&v.length<=512&&!v.includes('\0');
function orderOutput(v){return keys(v,ORDER)&&uuid(v.order_id)&&uuid(v.seller_of_record_id)&&v.mode==='live'&&v.currency==='INR'&&v.sale_model==='INDEPENDENT_SELLER_ONLINE'&&amount(v.amount_minor)&&positive(v.quantity,100)&&typeof v.proof_reissue_possible==='boolean'&&['order_number','order_status','created_at','product_name','seller_name','pickup_site_name','opens_at','closes_at','eligible_until','payment_status'].every(k=>text(v[k]));}
function cancelOutput(v,id){return v===null||keys(v,CANCEL)&&v.orderId===id&&['CANCELLED','CANCEL_REQUESTED'].includes(v.status)&&['CHANGED_MIND','DUPLICATE_ORDER','OTHER'].includes(v.reason)&&text(v.requestedAt)&&['NO_PROVIDER_INTENT','FULL_REFUND_VERIFIED','REVIEW_REQUIRED'].includes(v.paymentDisposition);}
const amount=x=>Number.isSafeInteger(x)&&x>=0&&x<=999999999999;
function quote(q,args,offer){return keys(q,QUOTE)&&q.mode==='live'&&q.currency==='INR'&&q.offer_scope_id===offer.offerScopeId&&q.pickup_slot_id===args.p_slot&&q.quantity===args.p_quantity&&q.pin===offer.pin&&q.sale_model==='INDEPENDENT_SELLER_ONLINE'&&q.quantity<=offer.maxQuantity&&positive(q.revision,2147483647)&&sha(q.terms_sha256)&&['seller_id','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id'].every(k=>q[k]===offer.sellerOrganisationId)&&['listing_id','sku_id','pickup_approval_id','pickup_location_id','pickup_partner_id'].every(k=>uuid(q[k]))&&q.pickup_approval_id===offer.pickupApprovalId&&['sku_code','product_name','seller_name','pickup_site_name','opens_at','closes_at'].every(k=>typeof q[k]==='string'&&q[k].length>=1&&q[k].length<=256)&&['unit_price_minor','subtotal_minor','tax_minor','pickup_fee_minor','total_minor'].every(k=>amount(q[k]))&&q.subtotal_minor===q.unit_price_minor*q.quantity&&q.total_minor===q.subtotal_minor+q.tax_minor+q.pickup_fee_minor&&q.total_minor>=100&&q.total_minor<=offer.maxOrderAmountMinor;}
export function validateLivePin(pin,reviewPin){
 assert(sha(reviewPin)&&digest(pin)===reviewPin&&pin.transport==='same_origin_live_core_v1'&&pin.mode==='live'&&pin.service==='PICKUP'&&pin.paymentMethod==='ONLINE'&&pin.defaultOff===true&&pin.provider==='RAZORPAY'&&COMMIT.test(pin.sourceSha||'')&&/^(?:dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$/.test(pin.deploymentId||'')&&uuid(pin.releaseId)&&sha(pin.exactLaunchRecord)&&sha(pin.releasePacketSha256)&&sha(pin.roleReviewSha256)&&sha(pin.backendBindingSha256)&&sha(pin.transportReviewSha256));
 assert(new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://')&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(pin.hostname)&&!pin.hostname.includes('-pooler')&&/^[a-z][a-z0-9_-]{2,62}$/.test(pin.database)&&!/test|synthetic|qa|sandbox|disposable/i.test(pin.database)&&/^br-[a-z0-9-]{6,100}$/.test(pin.branch)&&/^[a-z0-9-]{5,100}$/.test(pin.project));
 const a=new URL(pin.authBase);assert(a.protocol==='https:'&&a.hostname===pin.hostname.replace(/^(ep-[a-z0-9-]+)\./,'$1.neonauth.')&&a.pathname==='/'+pin.database+'/auth'&&!a.username&&!a.password&&!a.port&&!a.search&&!a.hash&&a.href===pin.authBase&&pin.authIssuer===a.origin&&pin.authAudience===a.origin);
 const roles=pin.roles;assert(keys(roles,['customer','seller'])&&Object.entries(roles).every(([lane,r])=>keys(r,['login','keyId','transportReviewSha256','roleReviewSha256','allowlistSha256'])&&r.login==='gs_live_'+lane+'_rpc'&&/^[A-Za-z0-9_-]{8,64}$/.test(r.keyId)&&sha(r.transportReviewSha256)&&sha(r.roleReviewSha256)&&r.allowlistSha256===roleAllowlistFingerprint(lane))&&new Set(Object.values(roles).map(r=>r.keyId)).size===2);
}
export const CHALLENGE='SELECT gramsetu_actor_runtime.challenge() AS value', BIND='SELECT gramsetu_actor_runtime.bind_actor($1::uuid,$2::text,$3::text,$4::text,$5::uuid,$6::text,$7::bigint,$8::text) AS value', CONFIRM='SELECT gramsetu_actor_runtime.confirm_actor() AS value';
// Exact typed wrapper names only. Live runtime roles NEVER receive direct
// marketplace EXECUTE: each private wrapper independently verifies operation,
// role, actor, release, argument digest and canonical business ownership.
const sqlFor=(name,op)=>`SELECT gramsetu_actor_runtime.${name}(${op.params.map(([_,t],i)=>`$${i+1}::${t}`).join(',')}) AS value`;
export function sqlAllowlist(lane){return new Map([['BEGIN',0],['COMMIT',0],...txSettings.map(x=>[x,0]),[CHALLENGE,0],[BIND,8],[CONFIRM,0],...Object.entries(R).filter(([_,v])=>v.lane===lane).map(([n,v])=>[sqlFor(n,v),v.params.length])]);}
// Same exact compact signature representation as 0205 registry: no spaces
// between argument types, sorted ASCII function signatures, compact JSON array.
export function expectedRoleSignatures(lane){assert(['customer','seller'].includes(lane));return [...sqlAllowlist(lane).keys()].filter(s=>s.startsWith('SELECT gramsetu_actor_runtime.')).map(s=>{const m=s.match(/^SELECT (gramsetu_actor_runtime\.[a-z_]+)\((.*)\) AS value$/);assert(m);return m[1]+'('+(m[2]?m[2].split(',').map(t=>t.replace(/^\$[0-9]+::/,'')).join(','):'')+')';}).sort();}
export function roleAllowlistFingerprint(lane){return digest(expectedRoleSignatures(lane));}
function admit(name,args,release){
 assert(Object.hasOwn(R,name));canonicalArgsDigest(args);const op=R[name];assert(keys(args,op.params.map(x=>x[0]))&&op.check(args));
 const params=op.params.map(([k,t])=>{const v=args[k];if(t==='uuid')assert(uuid(v));else if(t==='integer')assert(positive(v,100));else if(t==='boolean')assert(v===true);else if(t==='text'){assert(typeof v==='string'&&v.length<=256);if(k.endsWith('_sha256')||k==='p_raw_proof')assert(sha(v));}else if(t==='jsonb')assert(plain(v)&&Buffer.byteLength(JSON.stringify(v))<=8192);else assert(false);return t==='jsonb'?JSON.stringify(v):v;});
 const lane=op.lane;const rid=op.resource?args[op.resource]:null;let offer;
 if(op.kind==='offer'){offer=release.offers.find(x=>x.offerScopeId===rid);assert(offer&&(!args.p_quantity||args.p_quantity<=offer.maxQuantity));if(name==='submit_my_city_commercial_pickup')assert(quote(args.p_reviewed_quote,args,offer));}
 return {name,lane,kind:op.kind,rid,sql:sqlFor(name,op),params,argsDigest:canonicalArgsDigest(args),mut:op.mut,validate(v){assert(v!==undefined&&JSON.stringify(v)!==undefined&&Buffer.byteLength(JSON.stringify(v))<=98304);if(name==='read_my_city_commercial_pickup_quote')assert(quote(v,args,offer));if(name==='submit_my_city_commercial_pickup')assert(uuid(v));if(name==='accept_city_commercial_pickup_order')assert(v===args.p_order_id);if(name==='request_my_city_commercial_cancel')assert(['CANCELLED','CANCEL_REQUESTED'].includes(v));if(name==='list_my_city_commercial_orders')assert(Array.isArray(v)&&v.length<=args.p_limit&&v.every(orderOutput));if(name==='read_my_city_commercial_cancel')assert(cancelOutput(v,args.p_order));return v;}};
}
function currentRelease(v,pin,clock){
 return plain(v)&&v.verified===true&&v.current===true&&v.mode==='live'&&v.releaseId===pin.releaseId&&v.exactLaunchRecord===pin.exactLaunchRecord&&v.releasePacketSha256===pin.releasePacketSha256&&v.backendBindingSha256===pin.backendBindingSha256&&v.transportReviewSha256===pin.transportReviewSha256&&v.sourceSha===pin.sourceSha&&v.deploymentId===pin.deploymentId&&v.origin===pin.origin&&v.project===pin.project&&v.branch===pin.branch&&v.database===pin.database&&v.service==='PICKUP'&&v.paymentMethod==='ONLINE'&&v.provider==='RAZORPAY'&&Number.isFinite(v.validUntilMs)&&v.validUntilMs>clock()&&Array.isArray(v.offers)&&v.offers.length>0&&v.offers.length<=100&&new Set(v.offers.map(o=>o.offerScopeId)).size===v.offers.length&&v.offers.every(o=>keys(o,['offerScopeId','sellerOrganisationId','pickupApprovalId','pin','category','maxQuantity','maxOrderAmountMinor'])&&[o.offerScopeId,o.sellerOrganisationId,o.pickupApprovalId].every(uuid)&&/^[1-9][0-9]{5}$/.test(o.pin)&&['VILLAGE_NONFOOD','MP_ART_HANDLOOM'].includes(o.category)&&positive(o.maxQuantity,100)&&positive(o.maxOrderAmountMinor,999999999999));
}
const http=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'"}});
async function body(req){const max=16384,cl=req.headers.get('content-length');assert(/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&(!req.headers.get('content-encoding')||req.headers.get('content-encoding')==='identity')&&req.body&&(cl===null||/^\d+$/.test(cl)&&Number(cl)<=max));let bytes=0;const blocks=[],r=req.body.getReader();try{await within((async()=>{for(;;){const {done,value}=await r.read();if(done)break;bytes+=value.byteLength;assert(bytes<=max);blocks.push(Buffer.from(value));}})(),LIMITS.body,()=>{void r.cancel().catch(()=>{});});}finally{try{r.releaseLock();}catch{}}assert(bytes>0&&(cl===null||bytes===Number(cl)));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(blocks,bytes)));}
/** Runtime does not activate via flags alone: injected verifyRelease must be the
 * separately reviewed host release verifier plus exact DB launch readback. It
 * must produce the current signed release scope each time; no cached approval.
 * Inject connect from verified native role-specific factory only. No owner, no
 * browser bearer, no fallback to Data API, no raw SQL or service-side provider.
 */
export function createLivePrivateRpc({mode,pin,reviewPin,proofKeys,connect,currentSession,verifyRelease,limitGlobal,limitActor,clock=Date.now}={}){
 try{assert(mode==='LIVE_CORE_PRIVATE_REVIEWED_SERVER_V1');validateLivePin(pin,reviewPin);pin=structuredClone(pin);assert(keys(proofKeys,['customer','seller'])&&Object.values(proofKeys).every(k=>Buffer.isBuffer(k)&&k.length===32)&&new Set(Object.values(proofKeys).map(k=>k.toString('hex'))).size===2&&[connect,currentSession,verifyRelease,limitGlobal,limitActor].every(f=>typeof f==='function'));proofKeys=Object.fromEntries(Object.entries(proofKeys).map(([k,b])=>[k,Buffer.from(b)]));
 return async req=>{
  let c,committing=false;try{
   const u=new URL(req.url),name=u.pathname.match(/^\/api\/gramsetu\/rpc\/private\/([a-z_]+)$/)?.[1];
   if(u.origin!==pin.origin||u.search||u.hash||req.method!=='POST'||req.headers.get('origin')!==pin.origin||req.headers.get('sec-fetch-site')==='cross-site'||req.headers.has('authorization')||!name||!Object.hasOwn(R,name))return http(403,{code:'DENIED'});
   if(await within(limitGlobal('live_core_rpc_global'),LIMITS.statement)!==true)return http(429,{code:'RATE_DENIED'});
   const release=await within(verifyRelease(),LIMITS.statement);if(!currentRelease(release,pin,clock))return http(503,{code:'RELEASE_UNAVAILABLE'});
   let args,op;try{args=await body(req);op=admit(name,args,release);}catch{return http(400,{code:'INVALID_ARGUMENTS'});}
   const identity=await within(currentSession(req),LIMITS.auth),actor=identity?.userId;
   if(!uuid(actor)||req.headers.get('x-gramsetu-expected-actor')!==actor||typeof identity.sessionId!=='string'||!identity.sessionId||identity.expiresAtMs<=clock()+3000)return http(401,{code:'AUTH_REQUIRED'});
   if(await within(limitActor('live_core_rpc_actor',actor),LIMITS.statement)!==true)return http(429,{code:'RATE_DENIED'});
   const sessionHash=createHash('sha256').update(identity.sessionId).digest('hex');c=await connect(op.lane);const q=(s,p=[])=>c.query(s,p),one=r=>{assert(r.rows?.length===1&&Object.hasOwn(r.rows[0],'value'));return r.rows[0].value;};
   await q('BEGIN');for(const z of txSettings)await q(z);
   const x=one(await q(CHALLENGE)),role=pin.roles[op.lane];assert(x.project===pin.project&&x.branch===pin.branch&&x.database===pin.database&&x.deployment_id===pin.deploymentId&&x.release_id===pin.releaseId&&x.lane===role.login&&x.key_id===role.keyId&&x.transport_review_sha256===role.transportReviewSha256&&x.role_review_sha256===role.roleReviewSha256&&x.allowlist_sha256===role.allowlistSha256&&/^[1-9][0-9]{0,19}$/.test(x.xid)&&Number.isSafeInteger(x.pid)&&x.pid>0);
   const expiry=Math.min(Math.floor(identity.expiresAtMs/1000),Math.floor(clock()/1000)+20);assert(expiry>Math.floor(clock()/1000));
   const mac=createHmac('sha256',proofKeys[op.lane]).update(['GS-LIVE-ACTOR-v2',pin.deploymentId,pin.project,pin.branch,pin.database,pin.releaseId,role.login,role.keyId,role.transportReviewSha256,role.roleReviewSha256,role.allowlistSha256,x.xid,x.pid,sessionHash,actor,op.name,op.kind,op.rid??'-',op.argsDigest,expiry].join('|')).digest('hex');
   assert(one(await q(BIND,[actor,sessionHash,op.name,op.kind,op.rid,op.argsDigest,expiry,mac]))===actor);
   // Wrapper recomputes exact args digest, rechecks release and actor/lane scope
   // inside same SQL function and invokes canonical business function. No direct
   // canonical function EXECUTE granted to runtime. List wrappers select only
   // exact scope-authorized rows by SQL; no broad client-side filtering.
   const result=op.validate(one(await q(op.sql,op.params))),ready=http(200,{value:result});
   const again=await within(currentSession(req),LIMITS.auth);assert(again?.userId===actor&&again.sessionId===identity.sessionId&&again.expiresAtMs>clock());
   assert(one(await q(CONFIRM))===actor&&identity.expiresAtMs>clock());committing=true;await q('COMMIT');return ready;
  }catch(e){return http(committing?503:e?.code==='42501'?403:503,{code:committing?'OUTCOME_UNKNOWN_READBACK_REQUIRED':'RPC_DENIED_OR_UNAVAILABLE'});}finally{try{await c?.dispose();}catch{}}
 };
 }catch{return async()=>http(503,{code:'LIVE_BINDING_CLOSED'});}
}
