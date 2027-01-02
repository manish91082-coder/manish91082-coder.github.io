/** Separate TEST-only role connector. Reuse exact reviewed live transport audit
 * and SQL allowlist but never adapt the LIVE pin or relax live closure.
 * No network at import and no DSN provisioned here. */
import tls from 'node:tls';
import {LIMITS,within,roleAuditSQL,checkRole} from '../bounds.mjs';
import {ROLE_ACL_AUDIT_SQL,expectedFunctions} from '../live-native-driver.mjs';
import {digest,sqlAllowlist,roleAllowlistFingerprint} from '../live-rpc-contract.mjs';
const need=x=>{if(!x)throw Error('TEST_DRIVER_CLOSED')};
const SHA=/^[a-f0-9]{64}$/;const names={customer:'gs_live_customer_rpc',seller:'gs_live_seller_rpc'};
export function createPinnedTestCoreConnect({enabled=false,profile,profileSha,driverReviewSha256,dsns,Client}={}){
 need(enabled===true&&SHA.test(profileSha||'')&&digest(profile)===profileSha&&profile.mode==='test'&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(profile.hostname)&&!profile.hostname.includes('-pooler')&&typeof Client==='function'&&Object.keys(dsns||{}).sort().join(',')==='customer,seller');
 need(driverReviewSha256&&Object.keys(driverReviewSha256).sort().join(',')==='customer,seller');
 const configs={};
 for(const [lane,login] of Object.entries(names)){
  const r=profile.lanes?.[login];need(r&&driverReviewSha256[lane]===r.transport_review_sha256&&r.allowlist_sha256===roleAllowlistFingerprint(lane));
  const u=new URL(dsns[lane]),user=decodeURIComponent(u.username),password=decodeURIComponent(u.password);
  need(u.protocol==='postgresql:'&&u.hostname===profile.hostname&&(!u.port||u.port==='5432')&&u.pathname==='/'+profile.database&&user===login&&password.length>0&&password.length<=4096&&!u.hash&&[...u.searchParams].length===1&&u.searchParams.get('sslmode')==='verify-full');
  configs[lane]={host:profile.hostname,port:5432,database:profile.database,user:login,password,ssl:{rejectUnauthorized:true,servername:profile.hostname,checkServerIdentity:(_,cert)=>tls.checkServerIdentity(profile.hostname,cert)},enableChannelBinding:true,connectionTimeoutMillis:LIMITS.acquire,query_timeout:LIMITS.statement,statement_timeout:LIMITS.serverStatement,lock_timeout:LIMITS.lock,idle_in_transaction_session_timeout:LIMITS.idleTransaction,options:'-c search_path=pg_catalog,pg_temp',application_name:'gramsetu-test-private-core-rpc'};
 }
 need(configs.customer.password!==configs.seller.password);const pin=structuredClone(profile);
 return async lane=>{
  let c,dead=false;need(Object.hasOwn(configs,lane));const config=configs[lane],allowed=sqlAllowlist(lane);
  const dispose=()=>{if(dead)return;dead=true;try{c?.connection?.stream?.destroy()}catch{}try{Promise.resolve(c?.end()).catch(()=>{})}catch{}};
  try{
   need(Date.now()>=pin.valid_from*1000&&Date.now()<pin.valid_until*1000);
   c=new Client({...config,ssl:{...config.ssl}});need(typeof c.on==='function'&&typeof c.query==='function'&&typeof c.connect==='function'&&typeof c.connection?.stream?.destroy==='function');c.on('error',dispose);
   const pending=Promise.resolve(c.connect());pending.then(()=>{if(dead)try{c.connection.stream.destroy()}catch{}},()=>{});await within(pending,LIMITS.acquire,dispose);need(!dead&&c.connection.stream.authorized===true&&c.connection.stream.encrypted===true);
   const raw=(text,values=[])=>within(c.query({text,values,query_timeout:LIMITS.statement}),LIMITS.statement,dispose);
   checkRole((await raw(roleAuditSQL)).rows?.[0],pin.database,config.user);
   const acl=(await raw(ROLE_ACL_AUDIT_SQL)).rows?.[0];need(acl?.raw===0&&Array.isArray(acl.funcs)&&JSON.stringify([...acl.funcs].sort())===JSON.stringify(expectedFunctions(allowed))&&digest(acl.funcs.map(x=>x.replaceAll(', ', ',')).sort())===pin.lanes[config.user].allowlist_sha256);
   return Object.freeze({async query(text,values=[]){if(dead||!allowed.has(text)||values.length!==allowed.get(text)||values.some(v=>v===undefined||typeof v==='function')){dispose();throw Error('TEST_STATEMENT_DENIED')}try{return await raw(text,values)}catch(e){dispose();throw Object.assign(Error('TEST_STATEMENT_UNCONFIRMED'),e?.code==='42501'?{code:'42501'}:{})}},dispose});
  }catch{dispose();throw Error('TEST_CONNECTION_UNAVAILABLE')}
 };
}
