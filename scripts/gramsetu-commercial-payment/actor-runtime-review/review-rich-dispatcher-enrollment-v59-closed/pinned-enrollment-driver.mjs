/** Candidate restricted TLS driver consuming existing exact signed TEST roles.
 * Full effective native ACL matched to independently pinned role review; only
 * narrower enrollment SQL transported, no arbitrary role RPC. */
import tls from 'node:tls';
import {LIMITS,within,roleAuditSQL,checkRole} from './bounds.mjs';
import {ROLE_ACL_AUDIT_SQL} from './live-native-driver.mjs';
import {digest} from './live-rpc-contract.mjs';
import {ENROLLMENT_LANES,enrollmentSQLAllowlist} from './enrollment-http.mjs';
const need=x=>{if(!x)throw Error('ENROLLMENT_DRIVER_CLOSED')},H=/^[a-f0-9]{64}$/;
export const FULL_ACL=Object.freeze({"gs_ops_applicant_rpc":["gramsetu_ops_runtime.activate_my_city_commercial_buyer(uuid,uuid,boolean)","gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)","gramsetu_ops_runtime.challenge(uuid)","gramsetu_ops_runtime.confirm_actor()","gramsetu_ops_runtime.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean)","gramsetu_ops_runtime.list_my_city_commercial_membership_documents()","gramsetu_ops_runtime.read_city_commercial_enrollment_policy(text)","gramsetu_ops_runtime.read_my_city_commercial_actor_activations()","gramsetu_ops_runtime.read_my_city_commercial_delivery_status()","gramsetu_ops_runtime.read_my_city_commercial_enrollments()","gramsetu_ops_runtime.read_my_city_commercial_membership_document(uuid)","gramsetu_ops_runtime.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean)","gramsetu_ops_runtime.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean)"],"gs_ops_verifier_rpc":["gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)","gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)","gramsetu_ops_runtime.challenge(uuid)","gramsetu_ops_runtime.confirm_actor()","gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(integer)","gramsetu_ops_runtime.review_registration(uuid,text,text,uuid,jsonb)"],"gs_ops_activator_rpc":["gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)","gramsetu_ops_runtime.approve_my_city_commercial_delivery_assignment(uuid,uuid,boolean)","gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)","gramsetu_ops_runtime.challenge(uuid)","gramsetu_ops_runtime.confirm_actor()","gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(integer)"]});
const names=[...ENROLLMENT_LANES].sort().join(',');
export function createPinnedEnrollmentConnect({enabled=false,profile,profileSha,driverReviewSha256,approvedAclSha256,dsns,Client}={}){
 need(enabled===true&&H.test(profileSha||'')&&digest(profile)===profileSha&&profile.mode==='test'&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(profile.hostname)&&!profile.hostname.includes('-pooler')&&typeof Client==='function'&&[dsns,driverReviewSha256,approvedAclSha256].every(x=>Object.keys(x||{}).sort().join(',')===names));
 const configs={};
 for(const lane of ENROLLMENT_LANES){
  const r=profile.lanes?.[lane];need(r&&driverReviewSha256[lane]===r.transport_review_sha256&&H.test(approvedAclSha256[lane])&&approvedAclSha256[lane]===r.allowlist_sha256&&digest(FULL_ACL[lane])===r.allowlist_sha256);
  const u=new URL(dsns[lane]),user=decodeURIComponent(u.username),password=decodeURIComponent(u.password);
  need(u.protocol==='postgresql:'&&u.hostname===profile.hostname&&(!u.port||u.port==='5432')&&u.pathname==='/'+profile.database&&user===lane&&password.length>0&&password.length<=4096&&!u.hash&&[...u.searchParams].length===1&&u.searchParams.get('sslmode')==='verify-full');
  configs[lane]={host:profile.hostname,port:5432,database:profile.database,user:lane,password,ssl:{rejectUnauthorized:true,servername:profile.hostname,checkServerIdentity:(_,cert)=>tls.checkServerIdentity(profile.hostname,cert)},enableChannelBinding:true,connectionTimeoutMillis:LIMITS.acquire,query_timeout:LIMITS.statement,statement_timeout:LIMITS.serverStatement,lock_timeout:LIMITS.lock,idle_in_transaction_session_timeout:LIMITS.idleTransaction,options:'-c search_path=pg_catalog,pg_temp',application_name:'gramsetu-test-enrollment-grant'};
 }
 need(new Set(Object.values(configs).map(c=>c.password)).size===3);const pin=structuredClone(profile);
 return async lane=>{
  let c,dead=false;need(Object.hasOwn(configs,lane));const cfg=configs[lane],allowed=enrollmentSQLAllowlist(lane),dispose=()=>{if(dead)return;dead=true;try{c?.connection?.stream?.destroy()}catch{}try{Promise.resolve(c?.end()).catch(()=>{})}catch{}};
  try{
   need(Date.now()>=pin.valid_from*1000&&Date.now()<pin.valid_until*1000);c=new Client({...cfg,ssl:{...cfg.ssl}});need(typeof c.on==='function'&&typeof c.query==='function'&&typeof c.connect==='function'&&typeof c.connection?.stream?.destroy==='function');c.on('error',dispose);const pending=Promise.resolve(c.connect());pending.then(()=>{if(dead)try{c.connection.stream.destroy()}catch{}},()=>{});await within(pending,LIMITS.acquire,dispose);need(!dead&&c.connection.stream.authorized===true&&c.connection.stream.encrypted===true);
   const raw=(text,values=[])=>within(c.query({text,values,query_timeout:LIMITS.statement}),LIMITS.statement,dispose);checkRole((await raw(roleAuditSQL)).rows?.[0],pin.database,cfg.user);
   const a=(await raw(ROLE_ACL_AUDIT_SQL)).rows?.[0];need(a?.raw===0&&Array.isArray(a.funcs)&&JSON.stringify(a.funcs.map(x=>x.replaceAll(', ', ',')).sort())===JSON.stringify(FULL_ACL[lane])&&digest(FULL_ACL[lane])===pin.lanes[lane].allowlist_sha256);
   return Object.freeze({async query(text,values=[]){if(dead||!allowed.has(text)||values.length!==allowed.get(text)||values.some(v=>v===undefined||typeof v==='function')){dispose();throw Error('ENROLLMENT_STATEMENT_DENIED')}try{return await raw(text,values)}catch(e){dispose();throw Object.assign(Error('ENROLLMENT_UNCONFIRMED'),e?.code==='42501'?{code:'42501'}:{})}},dispose});
  }catch{dispose();throw Error('ENROLLMENT_CONNECTION_UNAVAILABLE')}
 }
}
