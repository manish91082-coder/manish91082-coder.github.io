/** Existing 0223 typed TEST aftercare grant consumer. Does not issue grants,
 * expose grant IDs, enable text/support/payment or unbound raw handover. */
import {createHash,createHmac} from 'node:crypto';
import {digest,canonicalArgsDigest} from '../live-rpc-contract.mjs';
import {LIMITS,within,txSettings} from '../bounds.mjs';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/,need=x=>{if(!x)throw Error('CLOSED')},plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y)),hash=x=>createHash('sha256').update(x).digest('hex');
const BUY='gs_ops_aftercare_buyer_rpc',SUP='gs_ops_aftercare_support_rpc',OPS='gs_ops_aftercare_assign_rpc';
const routes={
 open_my_city_commercial_support:[[BUY],'aftercare_order','p_order_id',[['p_request_id','uuid'],['p_order_id','uuid'],['p_category','text'],['p_message','text'],['p_confirmed','boolean']]],
 list_my_city_commercial_support:[[BUY,SUP,OPS],'self_list',null,[['p_limit','integer']]],
 read_my_city_commercial_support_case:[[BUY,SUP],'aftercare_ticket','p_ticket_id',[['p_ticket_id','uuid']]],
 list_city_commercial_support_assignees:[[OPS],'aftercare_ticket','p_ticket_id',[['p_ticket_id','uuid']]],
 act_my_city_commercial_support:[[BUY,SUP,OPS],'aftercare_ticket','p_ticket_id',[['p_ticket_id','uuid'],['p_request_id','uuid'],['p_expected_revision','integer'],['p_action','text'],['p_message','text'],['p_assignee_id','uuid'],['p_confirmed','boolean']]]
};
export const AFTERCARE_LANES=Object.freeze([BUY,SUP,OPS]),AFTERCARE_ROUTES=Object.freeze(Object.keys(routes));
export const CHALLENGE='SELECT gramsetu_ops_runtime.challenge($1::uuid) AS value',BIND='SELECT gramsetu_ops_runtime.bind_actor($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::uuid,$7::text,$8::bigint,$9::text) AS value',CONFIRM='SELECT gramsetu_ops_runtime.confirm_actor() AS value';
export function aftercareSQLAllowlist(lane){need(AFTERCARE_LANES.includes(lane));const m=new Map([['BEGIN',0],['COMMIT',0],...txSettings.map(s=>[s,0]),[CHALLENGE,1],[BIND,9],[CONFIRM,0]]);for(const [name,[lanes,,,fields]] of Object.entries(routes)){if(lanes.includes(lane))m.set('SELECT gramsetu_ops_runtime.'+name+'('+fields.map((x,i)=>'$'+(i+1)+'::'+x[1]).join(',')+') AS value',fields.length)}return m}
const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
const response=(status,code,value)=>new Response(JSON.stringify(value===undefined?{code}:{value}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
const statuses=['OPEN','ASSIGNED','IN_PROGRESS','WAITING_CUSTOMER','RESOLVED','CLOSED'];
const actions={ASSIGN:OPS,START:SUP,WAIT_CUSTOMER:SUP,RESOLVE:SUP,CUSTOMER_REPLY:BUY,REOPEN:BUY,ESCALATE:BUY,CLOSE:BUY};
const categories=['PRODUCT','DELIVERY','PAYMENT','RETURN','ACCOUNT','OTHER'];
const msg=x=>typeof x==='string'&&x.trim().length>=1&&x.trim().length<=2000&&!x.includes('\0');
const uuid=x=>typeof x==='string'&&U.test(x),date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
function parsed(name,a,lane){
 const [lanes,kind,key,fields]=routes[name];need(lanes.includes(lane)&&exact(a,fields.map(x=>x[0])));const argsSha=canonicalArgsDigest(a);
 const values=fields.map(([k,t])=>{const v=a[k];need(t==='uuid'?(k==='p_assignee_id'?v===null||uuid(v):uuid(v)):t==='boolean'?v===true:t==='integer'?Number.isSafeInteger(v)&&(k==='p_expected_revision'?v>=0&&v<=2147483646:v>=1&&v<=20):t==='text'?(k==='p_action'?Object.hasOwn(actions,v):k==='p_category'?categories.includes(v):v===null||msg(v)):false);return v});
 if(name==='open_my_city_commercial_support')need(msg(a.p_message));
 if(name==='act_my_city_commercial_support')need(actions[a.p_action]===lane&&(a.p_assignee_id!==null)===(a.p_action==='ASSIGN')&&(!['WAIT_CUSTOMER','RESOLVE','CUSTOMER_REPLY','REOPEN','ESCALATE'].includes(a.p_action)||msg(a.p_message)));
 return {lane,kind,resourceId:key?a[key]:null,argsSha,values,sql:'SELECT gramsetu_ops_runtime.'+name+'('+fields.map((x,i)=>'$'+(i+1)+'::'+x[1]).join(',')+') AS value'};
}
function out(name,v,a,lane,actor){
 need(v!==undefined&&Buffer.byteLength(JSON.stringify(v))<=65536);
 const belongs=x=>exact(x,['ticket_id','category','mode','created_at','ticket_status','revision','assigned_to','is_owner','order_id','can_assign','is_assigned_support'])&&uuid(x.ticket_id)&&categories.includes(x.category)&&x.mode==='test'&&date(x.created_at)&&statuses.includes(x.ticket_status)&&Number.isSafeInteger(x.revision)&&x.revision>=0&&(x.assigned_to===null||uuid(x.assigned_to))&&(x.order_id===null||uuid(x.order_id))&&['is_owner','can_assign','is_assigned_support'].every(k=>typeof x[k]==='boolean')&&(lane===BUY?x.is_owner===true:lane===SUP?x.is_assigned_support===true&&x.assigned_to===actor:x.can_assign===true);
 if(name==='open_my_city_commercial_support')need(uuid(v));
 else if(name==='list_my_city_commercial_support')need(Array.isArray(v)&&v.length<=a.p_limit&&v.every(belongs));
 else if(name==='list_city_commercial_support_assignees')need(Array.isArray(v)&&v.length<=50&&v.every(x=>exact(x,['assignee_id'])&&uuid(x.assignee_id)&&x.assignee_id!==actor)&&new Set(v.map(x=>x.assignee_id)).size===v.length);
 else if(name==='act_my_city_commercial_support')need(exact(v,['ticket_id','revision','status'])&&v.ticket_id===a.p_ticket_id&&v.revision===a.p_expected_revision+1&&statuses.includes(v.status));
 else if(name==='read_my_city_commercial_support_case')need(v===null||exact(v,['ticket_id','category','order_id','ticket_status','revision','is_owner','history'])&&v.ticket_id===a.p_ticket_id&&categories.includes(v.category)&&uuid(v.order_id)&&statuses.includes(v.ticket_status)&&Number.isSafeInteger(v.revision)&&v.revision>=0&&v.is_owner===(lane===BUY)&&Array.isArray(v.history)&&v.history.length<=100&&v.history.every(e=>exact(e,['revision','action','message','actor_role','created_at','status'])&&Number.isSafeInteger(e.revision)&&e.revision>=0&&['OPEN',...Object.keys(actions)].includes(e.action)&&(e.message===null||msg(e.message))&&['CUSTOMER','OPERATIONS','SUPPORT'].includes(e.actor_role)&&date(e.created_at)&&statuses.includes(e.status)));
 else need(false);return v;
}
async function body(req){need(req.body&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&!req.headers.has('content-encoding'));const cl=req.headers.get('content-length');need(cl===null||/^\d+$/.test(cl)&&+cl<=4096);const r=req.body.getReader(),p=[];let n=0;try{await within((async()=>{for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;need(n<=4096);p.push(Buffer.from(value))}})(),LIMITS.body,()=>void r.cancel().catch(()=>{}));}finally{try{r.releaseLock()}catch{}}need(n>0&&(cl===null||+cl===n));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(p,n)))}
export function createScopedSupportGrantHttp({enabled=false,profile,profileSha,scope,proofKeys,connect,hostAdmission,currentSession,limitGlobal,limitActor,resolveGrant,supportActors,supportActorsSha256,clock=Date.now}={}){
 try{
  need(enabled===true&&plain(profile)&&H.test(profileSha||'')&&digest(profile)===profileSha&&profile.mode==='test'&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&U.test(profile.profile_id)&&U.test(profile.offer_scope_id)&&/^[a-f0-9]{40}$/.test(profile.source_sha)&&H.test(profile.archive_sha256)&&new URL(profile.origin).origin===profile.origin&&profile.origin.startsWith('https://')&&/^dpl_[A-Za-z0-9]+$/.test(profile.deployment_id)&&Number.isSafeInteger(profile.valid_until)&&Number.isSafeInteger(profile.valid_from)&&profile.valid_until-profile.valid_from<=86400&&profile.valid_from*1000<=clock()&&profile.valid_until*1000>clock()&&profile.max_quantity===1);
  need(exact(scope,['profileSha','sourceSha','origin','deploymentId','archiveSha256'])&&scope.profileSha===profileSha&&scope.sourceSha===profile.source_sha&&scope.origin===profile.origin&&scope.deploymentId===profile.deployment_id&&scope.archiveSha256===profile.archive_sha256);
  need(exact(proofKeys,AFTERCARE_LANES)&&[connect,currentSession,limitGlobal,limitActor,resolveGrant].every(x=>typeof x==='function')&&hostAdmission?.enabled===true&&typeof hostAdmission.admit==='function'&&typeof hostAdmission.verify==='function');
  for(const lane of AFTERCARE_LANES){const l=profile.lanes?.[lane],k=proofKeys[lane];need(exact(l,['key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','key_sha256','actors'])&&H.test(l.allowlist_sha256)&&H.test(l.transport_review_sha256)&&H.test(l.role_review_sha256)&&typeof l.key_id==='string'&&l.key_id.length>=8&&Array.isArray(l.actors)&&l.actors.length>0&&l.actors.every(a=>U.test(a))&&Buffer.isBuffer(k)&&k.length===32&&hash(k)===l.key_sha256)}
  need(new Set(Object.values(proofKeys).map(hash)).size===3&&exact(supportActors,['buyer','staff','operations'])&&Array.isArray(supportActors.staff)&&supportActors.staff.length===2&&[supportActors.buyer,...supportActors.staff,supportActors.operations].every(uuid)&&new Set([supportActors.buyer,...supportActors.staff,supportActors.operations]).size===4&&digest(supportActors)===supportActorsSha256&&profile.lanes[BUY].actors.includes(supportActors.buyer)&&supportActors.staff.every(x=>profile.lanes[SUP].actors.includes(x))&&profile.lanes[OPS].actors.includes(supportActors.operations));supportActors=structuredClone(supportActors);profile=structuredClone(profile);scope=Object.freeze({...scope});proofKeys=Object.fromEntries(Object.entries(proofKeys).map(([k,v])=>[k,Buffer.from(v)]));
 }catch{return async()=>response(503,'SUPPORT_GRANT_CLOSED')}
 return async req=>{let c,committing=false,aborted=false,disposed=false;const end=performance.now()+30000;
 const dispose=async(v=c)=>{if(!v||v===c&&disposed)return;if(v===c)disposed=true;try{await within(Promise.resolve().then(()=>v.dispose()),1000)}catch{}};
 const step=(f,ms,onTimeout=()=>{})=>{if(aborted||performance.now()>=end){aborted=true;throw Error('deadline')}return within(Promise.resolve().then(f),Math.min(ms,Math.max(1,end-performance.now())),()=>{aborted=true;onTimeout()})};
 try{
  const u=new URL(req.url),name=u.pathname.match(/^\/api\/gramsetu\/aftercare\/private\/([a-z_]+)$/)?.[1];
  if(!Object.hasOwn(routes,name)||u.origin!==profile.origin||u.username||u.password||u.search||u.hash||req.method!=='POST'||req.headers.get('origin')!==profile.origin||req.headers.get('sec-fetch-site')!=='same-origin'||req.headers.has('authorization'))return response(403,'SUPPORT_ROUTE_UNADMITTED');
  if(await step(()=>hostAdmission.admit(req,scope),LIMITS.statement)!==true||await step(()=>limitGlobal(name),LIMITS.statement)!==true||profile.valid_until*1000<=clock())return response(503,'SUPPORT_HOST_CLOSED');
  let a,o;try{a=await step(()=>body(req),LIMITS.body+100)}catch{return response(400,'INVALID_ARGUMENTS')}
  const s=await step(()=>currentSession(req),LIMITS.auth),actor=s?.userId,lane=actor===supportActors.buyer?BUY:supportActors.staff.includes(actor)?SUP:actor===supportActors.operations?OPS:null;if(!lane)return response(401,'AUTH_REQUIRED');try{o=parsed(name,a,lane)}catch{return response(400,'INVALID_ARGUMENTS')}const role=profile.lanes[o.lane];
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
  const value=out(name,one(await q(o.sql,o.values)),a,lane,actor),ready=response(200,null,value);
  const fresh=await step(()=>currentSession(req),LIMITS.auth);need(fresh?.userId===actor&&fresh.sessionId===s.sessionId&&fresh.expiresAtMs>clock()&&await step(()=>hostAdmission.verify(scope),LIMITS.statement)===true&&g.validUntilMs>clock());
  need(one(await q(CONFIRM))===actor&&s.expiresAtMs>clock());committing=true;await q('COMMIT');return ready;
 }catch(e){return response(committing?503:e?.code==='42501'?403:503,committing?'OUTCOME_UNKNOWN_READBACK_REQUIRED':'SUPPORT_GRANT_DENIED_OR_UNAVAILABLE')}finally{await dispose()}};
}
