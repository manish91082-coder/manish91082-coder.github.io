/** Review-only 0225 TEST native transport. Never mounts or provisions a host.
 * Independent host review, actual managed session and restricted role connectors
 * must be supplied by a reviewed composition. Missing or stale inputs deny.
 */
import {createHash,createHmac} from 'node:crypto';
import {canonicalArgsDigest,digest,sqlAllowlist,roleAllowlistFingerprint,CHALLENGE,BIND,CONFIRM} from '../live-rpc-contract.mjs';
import {LIMITS,within,txSettings} from '../bounds.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/;
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype, exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const need=x=>{if(!x)throw Error('CLOSED')},uuid=x=>typeof x==='string'&&UUID.test(x),sha=x=>typeof x==='string'&&SHA.test(x),hash=x=>createHash('sha256').update(x).digest('hex');
const lanes={customer:'gs_live_customer_rpc',seller:'gs_live_seller_rpc'};
const routes=Object.freeze({
 read_my_city_commercial_pickup_quote:['customer','offer','p_scope',['p_scope','p_slot','p_quantity'],['uuid','uuid','integer']],
 submit_my_city_commercial_pickup:['customer','offer','p_scope',['p_request_id','p_scope','p_slot','p_quantity','p_reviewed_quote','p_proof_sha256','p_confirmed'],['uuid','uuid','uuid','integer','jsonb','text','boolean']],
 list_my_city_commercial_orders:['customer','scoped_list',null,['p_limit'],['integer']],
 read_my_city_commercial_cancel:['customer','order','p_order',['p_order'],['uuid']],
 request_my_city_commercial_cancel:['customer','order','p_order',['p_order','p_request','p_reason','p_confirmed'],['uuid','uuid','text','boolean']],
 accept_city_commercial_pickup_order:['seller','order','p_order_id',['p_order_id','p_request_id','p_confirmed'],['uuid','uuid','boolean']]
});
export const admittedCore=Object.freeze(Object.keys(routes));
export const blockedIndependent=Object.freeze(['guest collection','pickup slots','seller ACCEPT worklist','staff packing/handover','batch/receipt','return intent and grant issuer','payment and refund status','stock role/site/lot']);
const reply=(status,code,value)=>new Response(JSON.stringify(value===undefined?{code}:{value}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
function validateProfile(p,pin,clock){
 need(plain(p)&&sha(pin)&&digest(p)===pin&&p.mode==='test'&&uuid(p.profile_id)&&COMMIT.test(p.source_sha||'')&&sha(p.archive_sha256)&&sha(p.backend_binding_sha256)&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(p.database)&&/^dpl_[A-Za-z0-9]+$/.test(p.deployment_id)&&new URL(p.origin).origin===p.origin&&p.origin.startsWith('https://')&&uuid(p.offer_scope_id)&&uuid(p.pickup_slot_id)&&p.max_quantity===1&&Number.isSafeInteger(p.valid_from)&&Number.isSafeInteger(p.valid_until)&&p.valid_until-p.valid_from<=86400&&p.valid_from*1000<=clock()&&p.valid_until*1000>clock());
 for(const [k,l] of Object.entries(lanes)){const r=p.lanes?.[l];need(exact(r,['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','key_sha256','actors'])&&typeof r.key_id==='string'&&r.key_id.length>=8&&sha(r.transport_review_sha256)&&sha(r.role_review_sha256)&&sha(r.key_sha256)&&r.allowlist_sha256===roleAllowlistFingerprint(k)&&Array.isArray(r.actors)&&r.actors.length>0&&r.actors.every(uuid)&&new Set(r.actors).size===r.actors.length)}
}
function op(name,args,p){
 const [lane,kind,key,fields,types]=routes[name];need(exact(args,fields));const argsSha=canonicalArgsDigest(args);
 const values=fields.map((k,i)=>{const a=args[k],t=types[i];need(t==='uuid'?uuid(a):t==='integer'?Number.isSafeInteger(a)&&a>0&&a<=(k==='p_limit'?50:1):t==='boolean'?a===true:t==='jsonb'?plain(a)&&Buffer.byteLength(JSON.stringify(a))<=8192:t==='text'?(k==='p_reason'?['CHANGED_MIND','DUPLICATE_ORDER','OTHER'].includes(a):sha(a)):false);return t==='jsonb'?JSON.stringify(a):a});
 if(kind==='offer'){need(args.p_scope===p.offer_scope_id&&args.p_slot===p.pickup_slot_id&&args.p_quantity===1);if(args.p_reviewed_quote)checkQuote(args.p_reviewed_quote,p);}
 const sql='SELECT gramsetu_actor_runtime.'+name+'('+types.map((t,i)=>'$'+(i+1)+'::'+t).join(',')+') AS value';need(sqlAllowlist(lane).get(sql)===values.length);
 return {lane,kind,rid:key?args[key]:null,argsSha,sql,values};
}
const quoteFields=['offer_scope_id','revision','mode','terms_sha256','listing_id','sku_id','sku_code','product_name','seller_name','seller_id','sale_model','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id','pickup_approval_id','pickup_location_id','pickup_site_name','pickup_slot_id','pickup_partner_id','pin','opens_at','closes_at','quantity','currency','unit_price_minor','subtotal_minor','tax_minor','pickup_fee_minor','total_minor'];
const orderFields=['order_id','order_number','order_status','created_at','currency','amount_minor','quantity','product_name','seller_name','pickup_site_name','opens_at','closes_at','eligible_until','seller_of_record_id','sale_model','mode','payment_status','proof_reissue_possible'];
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999999;
function checkQuote(v,p){need(exact(v,quoteFields)&&v.mode==='test'&&v.currency==='INR'&&v.offer_scope_id===p.offer_scope_id&&v.pickup_slot_id===p.pickup_slot_id&&v.quantity===1&&sha(v.terms_sha256)&&v.sale_model==='INDEPENDENT_SELLER_ONLINE'&&['listing_id','sku_id','seller_id','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id','pickup_approval_id','pickup_location_id','pickup_partner_id'].every(k=>uuid(v[k]))&&['unit_price_minor','subtotal_minor','tax_minor','pickup_fee_minor','total_minor'].every(k=>amount(v[k]))&&v.subtotal_minor===v.unit_price_minor&&v.total_minor===v.subtotal_minor+v.tax_minor+v.pickup_fee_minor&&v.total_minor>=100)}
function output(name,v,args,p){
 need(v!==undefined&&Buffer.byteLength(JSON.stringify(v))<=65536);
 if(name==='read_my_city_commercial_pickup_quote')checkQuote(v,p);
 else if(name==='submit_my_city_commercial_pickup')need(uuid(v));
 else if(name==='accept_city_commercial_pickup_order')need(v===args.p_order_id);
 else if(name==='list_my_city_commercial_orders')need(Array.isArray(v)&&v.length<=args.p_limit&&v.every(o=>exact(o,orderFields)&&uuid(o.order_id)&&o.mode==='test'&&o.currency==='INR'&&o.quantity===1&&amount(o.amount_minor)));
 else if(name==='request_my_city_commercial_cancel')need(['CANCELLED','CANCEL_REQUESTED'].includes(v));
 else if(name==='read_my_city_commercial_cancel')need(v===null||exact(v,['orderId','status','reason','requestedAt','paymentDisposition'])&&v.orderId===args.p_order);
 return v;
}
async function body(req){need(req.body&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&!req.headers.has('content-encoding'));const cl=req.headers.get('content-length');need(cl===null||/^\d+$/.test(cl)&&+cl<=16384);const r=req.body.getReader(),parts=[];let n=0;try{await within((async()=>{for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;need(n<=16384);parts.push(Buffer.from(value))}})(),LIMITS.body,()=>void r.cancel().catch(()=>{}));}finally{try{r.releaseLock()}catch{}}need(n>0&&(cl===null||+cl===n));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,n)))}
export function createProtectedTestCore({enabled=false,profile,profileSha,proofKeys,connect,hostAdmission,hostScope,currentSession,limitGlobal,limitActor,clock=Date.now}={}){
 try{
  need(enabled===true&&[connect,currentSession,limitGlobal,limitActor].every(f=>typeof f==='function')&&hostAdmission?.enabled===true&&typeof hostAdmission.admit==='function'&&typeof hostAdmission.verify==='function');validateProfile(profile,profileSha,clock);need(exact(hostScope,['sourceSha','origin','deploymentId','archiveSha256','profileSha'])&&hostScope.sourceSha===profile.source_sha&&hostScope.origin===profile.origin&&hostScope.deploymentId===profile.deployment_id&&hostScope.archiveSha256===profile.archive_sha256&&hostScope.profileSha===profileSha);profile=structuredClone(profile);hostScope=Object.freeze({...hostScope});
  need(exact(proofKeys,['customer','seller'])&&Object.entries(proofKeys).every(([k,x])=>Buffer.isBuffer(x)&&x.length===32&&hash(x)===profile.lanes[lanes[k]].key_sha256)&&!proofKeys.customer.equals(proofKeys.seller));proofKeys=Object.fromEntries(Object.entries(proofKeys).map(([k,b])=>[k,Buffer.from(b)]));
 }catch{return async()=>reply(503,'TEST_CORE_CLOSED')}
 return async req=>{let c,committing=false,aborted=false,disposed=false;const deadline=performance.now()+30000;const dispose=async(v=c)=>{if(!v||v===c&&disposed)return;if(v===c)disposed=true;try{await within(Promise.resolve().then(()=>v.dispose()),1000)}catch{}};const step=async(fn,ms,onTimeout=()=>{})=>{if(aborted||deadline<=performance.now()){aborted=true;throw Error('deadline')}return within(Promise.resolve().then(fn),Math.min(ms,Math.max(1,deadline-performance.now())),()=>{aborted=true;onTimeout()})};try{
  const u=new URL(req.url),name=u.pathname.match(/^\/api\/gramsetu\/rpc\/private\/([a-z_]+)$/)?.[1];
  if(u.origin!==profile.origin||u.username||u.password||req.method!=='POST'||req.headers.get('origin')!==profile.origin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')!=='same-origin'||u.search||u.hash||!Object.hasOwn(routes,name))return reply(403,'TEST_ROUTE_UNADMITTED');
  if(await step(()=>hostAdmission.admit(req,hostScope),LIMITS.statement)!==true||await step(()=>limitGlobal(),LIMITS.statement)!==true)return reply(503,'TEST_HOST_CLOSED');
  validateProfile(profile,profileSha,clock);let args,o;try{args=await step(()=>body(req),LIMITS.body+100);o=op(name,args,profile)}catch{return reply(400,'INVALID_ARGUMENTS')}
  const s=await step(()=>currentSession(req),LIMITS.auth),actor=s?.userId,role=profile.lanes[lanes[o.lane]];
  if(!uuid(actor)||!role.actors.includes(actor)||actor!==req.headers.get('x-gramsetu-expected-actor')||typeof s.sessionId!=='string'||!s.sessionId||s.expiresAtMs<=clock()+3000)return reply(401,'AUTH_REQUIRED');
  if(await step(()=>limitActor(actor),LIMITS.statement)!==true)return reply(429,'RATE_DENIED');
  c=await step(()=>{const pending=Promise.resolve().then(()=>connect(o.lane));pending.then(v=>{if(aborted)void dispose(v)},()=>{});return pending},LIMITS.acquire);const q=(sql,params=[])=>step(()=>c.query(sql,params),LIMITS.statement,()=>void dispose());
  await q('BEGIN');for(const st of txSettings)await q(st);
  const x=one(await q(CHALLENGE));
  need(x.test_profile_sha256===profileSha&&x.project===profile.project&&x.branch===profile.branch&&x.database===profile.database&&x.deployment_id===profile.deployment_id&&x.release_id===profile.profile_id&&x.lane===lanes[o.lane]&&['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256'].every(k=>x[k]===role[k])&&/^[1-9][0-9]{0,19}$/.test(x.xid)&&Number.isSafeInteger(x.pid)&&x.pid>0);
  const expiry=Math.min(Math.floor(s.expiresAtMs/1000),Math.floor(clock()/1000)+20),sid=hash(s.sessionId);
  const mac=createHmac('sha256',proofKeys[o.lane]).update(['GS-TEST-CORE-ACTOR-v1',profileSha,x.deployment_id,x.project,x.branch,x.database,x.release_id,x.lane,x.key_id,x.transport_review_sha256,x.role_review_sha256,x.allowlist_sha256,x.xid,x.pid,sid,actor,name,o.kind,o.rid??'-',o.argsSha,expiry].join('|')).digest('hex');
  need(one(await q(BIND,[actor,sid,name,o.kind,o.rid,o.argsSha,expiry,mac]))===actor);
  const value=output(name,one(await q(o.sql,o.values)),args,profile),ready=reply(200,null,value);
  const again=await step(()=>currentSession(req),LIMITS.auth);need(again?.userId===actor&&again.sessionId===s.sessionId&&again.expiresAtMs>clock()&&await step(()=>hostAdmission.verify(hostScope),LIMITS.statement)===true);
  need(one(await q(CONFIRM))===actor&&s.expiresAtMs>clock());committing=true;await q('COMMIT');return ready;
 }catch(e){return reply(committing?503:e?.code==='42501'?403:503,committing?'OUTCOME_UNKNOWN_READBACK_REQUIRED':'TEST_CORE_DENIED_OR_UNAVAILABLE')}finally{await dispose()}};
}
