/** Candidate same-origin TEST pickup reads. Separate slot/buyer and
 * acceptance/seller role handles. No route mounted by this module. */
import {createHash,createHmac} from 'node:crypto';
import {digest,canonicalArgsDigest} from '../live-rpc-contract.mjs';
import {LIMITS,within,txSettings} from '../bounds.mjs';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/,need=x=>{if(!x)throw Error('CLOSED')},plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(z=>Object.hasOwn(x,z)),hash=x=>createHash('sha256').update(x).digest('hex');
export const PICKUP_READ_LANES=Object.freeze({SLOTS:'gs_test_pickup_slot_read',ACCEPT:'gs_test_pickup_accept_read'});
export const CHALLENGE='SELECT gramsetu_pickup_read_runtime.challenge() AS value',READ='SELECT gramsetu_pickup_read_runtime.read_scoped($1::uuid,$2::text,$3::text,$4::uuid,$5::text,$6::uuid,$7::integer,$8::bigint,$9::text) AS value';
export const PICKUP_READ_SIGNATURES=Object.freeze(['gramsetu_pickup_read_runtime.challenge()','gramsetu_pickup_read_runtime.read_scoped(uuid,text,text,uuid,text,uuid,integer,bigint,text)']);
export const PICKUP_READ_ALLOWLIST_SHA=digest(PICKUP_READ_SIGNATURES);
export const readSQLAllowlist=()=>new Map([['BEGIN',0],['COMMIT',0],...txSettings.map(s=>[s,0]),[CHALLENGE,0],[READ,9]]);
const response=(status,code,value)=>new Response(JSON.stringify(value===undefined?{code}:{value}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
async function body(req){need(req.body&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&!req.headers.has('content-encoding'));const cl=req.headers.get('content-length');need(cl===null||/^\d+$/.test(cl)&&+cl<=4096);const r=req.body.getReader(),parts=[];let n=0;try{await within((async()=>{for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;need(n<=4096);parts.push(Buffer.from(value))}})(),LIMITS.body,()=>void r.cancel().catch(()=>{}));}finally{try{r.releaseLock()}catch{}}need(n>0&&(cl===null||+cl===n));const a=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,n)));canonicalArgsDigest(a);return a}
const goodDate=s=>typeof s==='string'&&Number.isFinite(Date.parse(s)),short=s=>typeof s==='string'&&s.length>0&&s.length<=512;
function validateOut(op,value,p,actor,limit){
 if(op==='SLOTS'){need(Array.isArray(value)&&value.length<=1&&value.every(x=>exact(x,['slot_id','opens_at','closes_at'])&&x.slot_id===p.pickup_slot_id&&goodDate(x.opens_at)&&goodDate(x.closes_at)&&Date.parse(x.opens_at)<Date.parse(x.closes_at)));return value}
 need(exact(value,['actor_id','mode','operation','rows'])&&value.actor_id===actor&&value.mode==='test'&&value.operation==='ACCEPT'&&Array.isArray(value.rows)&&value.rows.length<=limit);
 for(const x of value.rows){need(exact(x,['order_id','order_number','order_status','product_name_snapshot','quantity','location_name','opens_at','closes_at','verification_status'])&&U.test(x.order_id)&&x.order_status==='ORDER_CREATED'&&x.quantity===1&&short(x.order_number)&&short(x.product_name_snapshot)&&short(x.location_name)&&goodDate(x.opens_at)&&goodDate(x.closes_at)&&['CHECKOUT_VERIFIED','CHECKOUT_REVIEW_REQUIRED'].includes(x.verification_status))}
 need(new Set(value.rows.map(x=>x.order_id)).size===value.rows.length);return value;
}
export function createScopedPickupReads({enabled=false,profile,profileSha,scope,proofKeys,connect,hostAdmission,currentSession,limitGlobal,limitActor,clock=Date.now}={}){
 try{
  need(enabled===true&&plain(profile)&&H.test(profileSha||'')&&digest(profile)===profileSha&&profile.mode==='test'&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&U.test(profile.profile_id)&&U.test(profile.offer_scope_id)&&U.test(profile.pickup_slot_id)&&/^[a-f0-9]{40}$/.test(profile.source_sha)&&H.test(profile.archive_sha256)&&new URL(profile.origin).origin===profile.origin&&profile.origin.startsWith('https://')&&/^dpl_[A-Za-z0-9]+$/.test(profile.deployment_id)&&Number.isSafeInteger(profile.valid_until)&&Number.isSafeInteger(profile.valid_from)&&profile.valid_until-profile.valid_from<=86400&&profile.valid_from*1000<=clock()&&profile.valid_until*1000>clock()&&profile.max_quantity===1);
  need(exact(scope,['profileSha','sourceSha','origin','deploymentId','archiveSha256','pin'])&&scope.profileSha===profileSha&&scope.sourceSha===profile.source_sha&&scope.origin===profile.origin&&scope.deploymentId===profile.deployment_id&&scope.archiveSha256===profile.archive_sha256&&/^[1-9][0-9]{5}$/.test(scope.pin));
  need(exact(proofKeys,['SLOTS','ACCEPT'])&&[connect,currentSession,limitGlobal,limitActor].every(x=>typeof x==='function')&&hostAdmission?.enabled===true&&typeof hostAdmission.admit==='function'&&typeof hostAdmission.verify==='function');
  for(const [op,lane] of Object.entries(PICKUP_READ_LANES)){const l=profile.lanes?.[lane],k=proofKeys[op];need(exact(l,['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','key_sha256','actors'])&&l.allowlist_sha256===PICKUP_READ_ALLOWLIST_SHA&&H.test(l.transport_review_sha256)&&H.test(l.role_review_sha256)&&typeof l.key_id==='string'&&l.key_id.length>=8&&Array.isArray(l.actors)&&l.actors.length>0&&l.actors.every(a=>U.test(a))&&Buffer.isBuffer(k)&&k.length===32&&hash(k)===l.key_sha256)}
  need(!proofKeys.SLOTS.equals(proofKeys.ACCEPT)&&profile.lanes[PICKUP_READ_LANES.SLOTS].key_id!==profile.lanes[PICKUP_READ_LANES.ACCEPT].key_id);
  profile=structuredClone(profile);scope=Object.freeze({...scope});proofKeys=Object.fromEntries(Object.entries(proofKeys).map(([k,v])=>[k,Buffer.from(v)]));
 }catch{return async()=>response(503,'PICKUP_READS_CLOSED')}
 return async req=>{let c,committing=false,aborted=false,disposed=false;const end=performance.now()+30000;
 const dispose=async(v=c)=>{if(!v||v===c&&disposed)return;if(v===c)disposed=true;try{await within(Promise.resolve().then(()=>v.dispose()),1000)}catch{}};
 const step=(f,ms,onTimeout=()=>{})=>{if(aborted||performance.now()>=end){aborted=true;throw Error('deadline')}return within(Promise.resolve().then(f),Math.min(ms,Math.max(1,end-performance.now())),()=>{aborted=true;onTimeout()})};
 try{
  const u=new URL(req.url),op=u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_pickup_slots'?'SLOTS':u.pathname==='/api/gramsetu/aftercare/private/list_my_city_commercial_operations_work'?'ACCEPT':null;
  if(!op||u.origin!==profile.origin||u.username||u.password||u.search||u.hash||req.method!=='POST'||req.headers.get('origin')!==profile.origin||req.headers.get('sec-fetch-site')!=='same-origin'||req.headers.has('authorization'))return response(403,'PICKUP_READ_UNADMITTED');
  if(await step(()=>hostAdmission.admit(req,scope),LIMITS.statement)!==true||await step(()=>limitGlobal(op),LIMITS.statement)!==true||profile.valid_until*1000<=clock())return response(503,'PICKUP_READ_HOST_CLOSED');
  let args,limit;try{args=await step(()=>body(req),LIMITS.body+100);if(op==='SLOTS'){need(exact(args,['p_scope'])&&args.p_scope===profile.offer_scope_id);limit=1}else{need(exact(args,['p_operation','p_limit'])&&args.p_operation==='ACCEPT'&&Number.isSafeInteger(args.p_limit)&&args.p_limit>=1&&args.p_limit<=20);limit=args.p_limit}}catch{return response(400,'INVALID_ARGUMENTS')}
  const s=await step(()=>currentSession(req),LIMITS.auth),actor=s?.userId,lane=PICKUP_READ_LANES[op],role=profile.lanes[lane];
  if(!U.test(actor||'')||actor!==req.headers.get('x-gramsetu-expected-actor')||!role.actors.includes(actor)||typeof s.sessionId!=='string'||!s.sessionId||s.expiresAtMs<=clock()+3000)return response(401,'AUTH_REQUIRED');
  if(await step(()=>limitActor(op,actor),LIMITS.statement)!==true)return response(429,'RATE_DENIED');
  c=await step(()=>{const pending=Promise.resolve().then(()=>connect(op));pending.then(v=>{if(aborted)void dispose(v)},()=>{});return pending},LIMITS.acquire);const q=(sql,a=[])=>step(()=>c.query(sql,a),LIMITS.statement,()=>void dispose());
  await q('BEGIN');for(const sql of txSettings)await q(sql);const x=one(await q(CHALLENGE));
  need(x.profile_sha256===profileSha&&x.profile_id===profile.profile_id&&x.deployment_id===profile.deployment_id&&x.project===profile.project&&x.branch===profile.branch&&x.database===profile.database&&x.lane===lane&&['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256'].every(k=>x[k]===role[k])&&/^[1-9][0-9]{0,19}$/.test(x.xid)&&Number.isSafeInteger(x.pid)&&x.pid>0);
  const sid=hash(s.sessionId),exp=Math.min(Math.floor(s.expiresAtMs/1000),Math.floor(clock()/1000)+20),v=[actor,sid,op,profile.offer_scope_id,scope.pin,profile.pickup_slot_id,limit,exp];
  const mac=createHmac('sha256',proofKeys[op]).update(['GS-TEST-PICKUP-READ-v1',profileSha,x.deployment_id,x.project,x.branch,x.database,lane,x.key_id,x.transport_review_sha256,x.role_review_sha256,x.allowlist_sha256,x.xid,x.pid,sid,actor,op,profile.offer_scope_id,scope.pin,profile.pickup_slot_id,limit,exp].join('|')).digest('hex');
  const value=validateOut(op,one(await q(READ,[...v,mac])),profile,actor,limit),ready=response(200,null,value);
  const again=await step(()=>currentSession(req),LIMITS.auth);need(again?.userId===actor&&again.sessionId===s.sessionId&&again.expiresAtMs>clock()&&await step(()=>hostAdmission.verify(scope),LIMITS.statement)===true&&profile.valid_until*1000>clock());
  const confirmed=one(await q(CHALLENGE));need(confirmed.profile_sha256===profileSha&&confirmed.lane===lane&&confirmed.xid===x.xid&&confirmed.pid===x.pid&&s.expiresAtMs>clock());committing=true;await q('COMMIT');return ready;
 }catch(e){return response(committing?503:e?.code==='42501'?403:503,committing?'READBACK_REQUIRED':'PICKUP_READ_DENIED_OR_UNAVAILABLE')}finally{await dispose()}};
}
