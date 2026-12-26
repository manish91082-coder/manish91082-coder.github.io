/** Existing 0223 typed TEST aftercare grant consumer. Does not issue grants,
 * expose grant IDs, enable text/support/payment or unbound raw handover. */
import {createHash,createHmac} from 'node:crypto';
import {digest,canonicalArgsDigest} from '../live-rpc-contract.mjs';
import {LIMITS,within,txSettings} from '../bounds.mjs';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/,need=x=>{if(!x)throw Error('CLOSED')},plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y)),hash=x=>createHash('sha256').update(x).digest('hex');
const BUY='gs_ops_aftercare_buyer_rpc',SELL='gs_ops_aftercare_seller_rpc',CTR='gs_ops_aftercare_counter_rpc';
const routes={
 list_my_city_commercial_customer_receipt_orders:[BUY,'self_list',null,[['p_limit','integer']]],
 read_my_city_commercial_customer_receipt:[BUY,'aftercare_order','p_order',[['p_order','uuid']]],
 list_my_city_commercial_return_work:[null,'self_list',null,[['p_operation','text'],['p_limit','integer']]],
 read_my_city_commercial_return:[BUY,'aftercare_return','p_return_id',[['p_return_id','uuid']]],
 approve_city_commercial_return:[SELL,'aftercare_return','p_return_id',[['p_order_id','uuid'],['p_return_id','uuid'],['p_request_id','uuid'],['p_quantity','integer'],['p_confirmed','boolean']]],
 receive_city_commercial_return:[CTR,'aftercare_return','p_return_id',[['p_order_id','uuid'],['p_return_id','uuid'],['p_request_id','uuid'],['p_quantity','integer'],['p_condition','text'],['p_confirmed','boolean']]],
 list_my_city_commercial_operations_work:[null,'self_list',null,[['p_operation','text'],['p_limit','integer']]],
 pack_city_commercial_pickup:[SELL,'aftercare_order','p_order_id',[['p_order_id','uuid'],['p_request_id','uuid'],['p_confirmed','boolean']]],
 handover_city_commercial_pickup:[CTR,'aftercare_order','p_order_id',[['p_order_id','uuid'],['p_handover_id','uuid'],['p_raw_proof','text'],['p_confirmed','boolean']]]
};
export const AFTERCARE_LANES=Object.freeze([BUY,SELL,CTR]),AFTERCARE_ROUTES=Object.freeze(Object.keys(routes));
export const CHALLENGE='SELECT gramsetu_ops_runtime.challenge($1::uuid) AS value',BIND='SELECT gramsetu_ops_runtime.bind_actor($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::uuid,$7::text,$8::bigint,$9::text) AS value',CONFIRM='SELECT gramsetu_ops_runtime.confirm_actor() AS value';
export function aftercareSQLAllowlist(lane){need(AFTERCARE_LANES.includes(lane));const m=new Map([['BEGIN',0],['COMMIT',0],...txSettings.map(s=>[s,0]),[CHALLENGE,1],[BIND,9],[CONFIRM,0]]);for(const [name,[fixed,,,fields]] of Object.entries(routes)){if(fixed===null||fixed===lane)m.set('SELECT gramsetu_ops_runtime.'+name+'('+fields.map((x,i)=>'$'+(i+1)+'::'+x[1]).join(',')+') AS value',fields.length)}return m}
const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
const response=(status,code,value)=>new Response(JSON.stringify(value===undefined?{code}:{value}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
function parsed(name,a){
 const [fixed,kind,key,fields]=routes[name];need(exact(a,fields.map(x=>x[0])));const argsSha=canonicalArgsDigest(a);
 const values=fields.map(([k,t])=>{const v=a[k];need(t==='uuid'?typeof v==='string'&&U.test(v):t==='boolean'?v===true:t==='integer'?Number.isSafeInteger(v)&&v>0&&v<=(k==='p_quantity'?1:20):t==='text'?(k==='p_operation'?(name==='list_my_city_commercial_operations_work'?['PACK','HANDOVER'].includes(v):['BUYER','REVIEW','RECEIVE'].includes(v)):k==='p_raw_proof'?typeof v==='string'&&H.test(v):['INTACT','DAMAGED','WRONG_ITEM','SAFETY_HOLD'].includes(v)):false);return v});
 const lane=fixed||({BUYER:BUY,REVIEW:SELL,RECEIVE:CTR,PACK:SELL,HANDOVER:CTR})[a.p_operation];need(lane);return {lane,kind,resourceId:key?a[key]:null,argsSha,values,sql:'SELECT gramsetu_ops_runtime.'+name+'('+fields.map((x,i)=>'$'+(i+1)+'::'+x[1]).join(',')+') AS value'};
}
const amount=x=>Number.isSafeInteger(x)&&x>=0&&x<=999999999999;
const receiptKeys=['id','orderId','documentNumber','orderNumber','mode','journey','productName','sku','sellerName','quantity','unitMinor','subtotalMinor','taxMinor','fulfilmentMinor','captureMinor','currency','capturedAt','issuedAt','method','taxInvoice','testOnly'];
const caseKeys=['return_id','status','requested_quantity','reason_code','approved_quantity','received_quantity','refund_state'];
const buyerRow=['order_id','order_number','product_name_snapshot','location_name','delivered_quantity','remaining_quantity','delivered_at','general_until','wrong_damaged_until','can_request_general','can_request_wrong_damaged','returns'];
const staffRow=['order_id','order_number','return_id','status','product_name_snapshot','requested_quantity','reason_code','location_name'];
function out(name,v,a,actor){
 need(v!==undefined&&Buffer.byteLength(JSON.stringify(v))<=65536);
 if(name==='list_my_city_commercial_customer_receipt_orders')need(Array.isArray(v)&&v.length<=a.p_limit&&v.every(x=>exact(x,['orderId','orderNumber','productName','createdAt','mode'])&&U.test(x.orderId)&&x.mode==='test'));
 else if(name==='read_my_city_commercial_customer_receipt')need(v===null||exact(v,receiptKeys)&&v.orderId===a.p_order&&U.test(v.id)&&v.mode==='test'&&v.journey==='PICKUP'&&v.quantity===1&&v.currency==='INR'&&v.method==='ONLINE'&&v.taxInvoice===false&&v.testOnly===true&&['unitMinor','subtotalMinor','taxMinor','fulfilmentMinor','captureMinor'].every(k=>amount(v[k]))&&v.captureMinor===v.subtotalMinor+v.taxMinor+v.fulfilmentMinor);
 else if(name==='read_my_city_commercial_return')need(v===null||exact(v,['order_id',...caseKeys])&&v.return_id===a.p_return_id&&U.test(v.order_id));
 else if(name==='list_my_city_commercial_return_work'){need(exact(v,['actor_id','mode','operation','rows'])&&v.actor_id===actor&&v.mode==='test'&&v.operation===a.p_operation&&Array.isArray(v.rows)&&v.rows.length<=a.p_limit);for(const x of v.rows){need(U.test(x.order_id)&&exact(x,a.p_operation==='BUYER'?buyerRow:staffRow));if(a.p_operation==='BUYER')need(Array.isArray(x.returns)&&x.returns.length<=20&&x.returns.every(c=>exact(c,caseKeys)&&U.test(c.return_id)));else need(U.test(x.return_id))}}
 else if(name==='list_my_city_commercial_operations_work'){need(exact(v,['actor_id','mode','operation','rows'])&&v.actor_id===actor&&v.mode==='test'&&v.operation===a.p_operation&&Array.isArray(v.rows)&&v.rows.length<=a.p_limit&&v.rows.every(x=>exact(x,['order_id','order_number','order_status','product_name_snapshot','quantity','location_name','opens_at','closes_at','verification_status'])&&U.test(x.order_id)&&x.order_status===(a.p_operation==='PACK'?'PAYMENT_PENDING':'PACKED')&&x.quantity===1&&['PAYMENT_AND_SCOPE_VERIFIED','PAYMENT_OR_SCOPE_REVIEW_REQUIRED'].includes(x.verification_status)))}
 else if(name==='pack_city_commercial_pickup')need(exact(v,['order_id','pack_recorded','request_id'])&&v.order_id===a.p_order_id&&v.pack_recorded===true&&v.request_id===a.p_request_id);
 else if(name==='handover_city_commercial_pickup')need(exact(v,['order_id','handover_recorded','handover_id'])&&v.order_id===a.p_order_id&&v.handover_recorded===true&&v.handover_id===a.p_handover_id);
 else need(v===a.p_return_id);
 return v;
}
async function body(req){need(req.body&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&!req.headers.has('content-encoding'));const cl=req.headers.get('content-length');need(cl===null||/^\d+$/.test(cl)&&+cl<=4096);const r=req.body.getReader(),p=[];let n=0;try{await within((async()=>{for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;need(n<=4096);p.push(Buffer.from(value))}})(),LIMITS.body,()=>void r.cancel().catch(()=>{}));}finally{try{r.releaseLock()}catch{}}need(n>0&&(cl===null||+cl===n));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(p,n)))}
export function createScopedAftercareGrantHttp({enabled=false,profile,profileSha,scope,proofKeys,connect,hostAdmission,currentSession,limitGlobal,limitActor,resolveGrant,clock=Date.now}={}){
 try{
  need(enabled===true&&plain(profile)&&H.test(profileSha||'')&&digest(profile)===profileSha&&profile.mode==='test'&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&U.test(profile.profile_id)&&U.test(profile.offer_scope_id)&&/^[a-f0-9]{40}$/.test(profile.source_sha)&&H.test(profile.archive_sha256)&&new URL(profile.origin).origin===profile.origin&&profile.origin.startsWith('https://')&&/^dpl_[A-Za-z0-9]+$/.test(profile.deployment_id)&&Number.isSafeInteger(profile.valid_until)&&Number.isSafeInteger(profile.valid_from)&&profile.valid_until-profile.valid_from<=86400&&profile.valid_from*1000<=clock()&&profile.valid_until*1000>clock()&&profile.max_quantity===1);
  need(exact(scope,['profileSha','sourceSha','origin','deploymentId','archiveSha256'])&&scope.profileSha===profileSha&&scope.sourceSha===profile.source_sha&&scope.origin===profile.origin&&scope.deploymentId===profile.deployment_id&&scope.archiveSha256===profile.archive_sha256);
  need(exact(proofKeys,AFTERCARE_LANES)&&[connect,currentSession,limitGlobal,limitActor,resolveGrant].every(x=>typeof x==='function')&&hostAdmission?.enabled===true&&typeof hostAdmission.admit==='function'&&typeof hostAdmission.verify==='function');
  for(const lane of AFTERCARE_LANES){const l=profile.lanes?.[lane],k=proofKeys[lane];need(exact(l,['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','key_sha256','actors'])&&H.test(l.allowlist_sha256)&&H.test(l.transport_review_sha256)&&H.test(l.role_review_sha256)&&typeof l.key_id==='string'&&l.key_id.length>=8&&Array.isArray(l.actors)&&l.actors.length>0&&l.actors.every(a=>U.test(a))&&Buffer.isBuffer(k)&&k.length===32&&hash(k)===l.key_sha256)}
  need(new Set(Object.values(proofKeys).map(hash)).size===3);profile=structuredClone(profile);scope=Object.freeze({...scope});proofKeys=Object.fromEntries(Object.entries(proofKeys).map(([k,v])=>[k,Buffer.from(v)]));
 }catch{return async()=>response(503,'AFTERCARE_GRANT_CLOSED')}
 return async req=>{let c,committing=false,aborted=false,disposed=false;const end=performance.now()+30000;
 const dispose=async(v=c)=>{if(!v||v===c&&disposed)return;if(v===c)disposed=true;try{await within(Promise.resolve().then(()=>v.dispose()),1000)}catch{}};
 const step=(f,ms,onTimeout=()=>{})=>{if(aborted||performance.now()>=end){aborted=true;throw Error('deadline')}return within(Promise.resolve().then(f),Math.min(ms,Math.max(1,end-performance.now())),()=>{aborted=true;onTimeout()})};
 try{
  const u=new URL(req.url),name=u.pathname.match(/^\/api\/gramsetu\/aftercare\/private\/([a-z_]+)$/)?.[1];
  if(!Object.hasOwn(routes,name)||u.origin!==profile.origin||u.username||u.password||u.search||u.hash||req.method!=='POST'||req.headers.get('origin')!==profile.origin||req.headers.get('sec-fetch-site')!=='same-origin'||req.headers.has('authorization'))return response(403,'AFTERCARE_ROUTE_UNADMITTED');
  if(await step(()=>hostAdmission.admit(req,scope),LIMITS.statement)!==true||await step(()=>limitGlobal(name),LIMITS.statement)!==true||profile.valid_until*1000<=clock())return response(503,'AFTERCARE_HOST_CLOSED');
  let a,o;try{a=await step(()=>body(req),LIMITS.body+100);o=parsed(name,a)}catch{return response(400,'INVALID_ARGUMENTS')}
  const s=await step(()=>currentSession(req),LIMITS.auth),actor=s?.userId,role=profile.lanes[o.lane];
  if(!U.test(actor||'')||actor!==req.headers.get('x-gramsetu-expected-actor')||!role.actors.includes(actor)||typeof s.sessionId!=='string'||!s.sessionId||s.expiresAtMs<=clock()+3000)return response(401,'AUTH_REQUIRED');
  if(await step(()=>limitActor(name,actor),LIMITS.statement)!==true)return response(429,'RATE_DENIED');
  const sid=hash(s.sessionId),intent=Object.freeze({profileSha,actor,sessionSha:sid,lane:o.lane,operation:name,resourceKind:o.kind,resourceId:o.resourceId,argsSha:o.argsSha,offerScopeId:profile.offer_scope_id});
  // Only a separately reviewed pre-existing grant resolver. Neither browser
  // nor this executor can create or pick a grant, supply evidence, or choose lane.
  const g=await step(()=>resolveGrant(intent),LIMITS.statement);
  need(exact(g,[...Object.keys(intent),'grantId','scopeSha256','validUntilMs'])&&Object.entries(intent).every(([k,v])=>g[k]===v)&&U.test(g.grantId||'')&&H.test(g.scopeSha256||'')&&Number.isSafeInteger(g.validUntilMs)&&g.validUntilMs>clock()+1000&&g.validUntilMs<=profile.valid_until*1000);
  c=await step(()=>{const pending=Promise.resolve().then(()=>connect(o.lane));pending.then(v=>{if(aborted)void dispose(v)},()=>{});return pending},LIMITS.acquire);
  const allowed=aftercareSQLAllowlist(o.lane);const q=(sql,params=[])=>{need(allowed.get(sql)===params.length);return step(()=>c.query(sql,params),LIMITS.statement,()=>void dispose())};
  await q('BEGIN');for(const sql of txSettings)await q(sql);const x=one(await q(CHALLENGE,[g.grantId]));
  need(x.test_profile_sha256===profileSha&&x.deployment_id===profile.deployment_id&&x.project===profile.project&&x.branch===profile.branch&&x.database===profile.database&&x.lane===o.lane&&x.scope_sha256===g.scopeSha256&&['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256'].every(k=>x[k]===role[k])&&/^[1-9][0-9]{0,19}$/.test(x.xid)&&Number.isSafeInteger(x.pid)&&x.pid>0);
  const exp=Math.min(Math.floor(s.expiresAtMs/1000),Math.floor(clock()/1000)+18,Math.floor(g.validUntilMs/1000));
  const mac=createHmac('sha256',proofKeys[o.lane]).update(['GS-OPS-TEST-ACTOR-v1',profileSha,x.deployment_id,x.project,x.branch,x.database,g.grantId,x.lane,x.key_id,x.transport_review_sha256,x.role_review_sha256,x.allowlist_sha256,x.scope_sha256,x.xid,x.pid,sid,actor,name,o.kind,o.resourceId??'-',o.argsSha,exp].join('|')).digest('hex');
  need(one(await q(BIND,[g.grantId,actor,sid,name,o.kind,o.resourceId,o.argsSha,exp,mac]))===actor);
  const value=out(name,one(await q(o.sql,o.values)),a,actor),ready=response(200,null,value);
  const fresh=await step(()=>currentSession(req),LIMITS.auth);need(fresh?.userId===actor&&fresh.sessionId===s.sessionId&&fresh.expiresAtMs>clock()&&await step(()=>hostAdmission.verify(scope),LIMITS.statement)===true&&g.validUntilMs>clock());
  need(one(await q(CONFIRM))===actor&&s.expiresAtMs>clock());committing=true;await q('COMMIT');return ready;
 }catch(e){return response(committing?503:e?.code==='42501'?403:503,committing?'OUTCOME_UNKNOWN_READBACK_REQUIRED':'AFTERCARE_GRANT_DENIED_OR_UNAVAILABLE')}finally{await dispose()}};
}
