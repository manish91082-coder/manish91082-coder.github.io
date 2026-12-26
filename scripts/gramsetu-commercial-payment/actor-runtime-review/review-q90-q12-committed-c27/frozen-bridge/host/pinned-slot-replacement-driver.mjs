/** Separate TEST-only read roles; exact reviewed existing raw ACL audit.
 * No real login, DSN, connection, host or privilege provisioned here. */
import tls from 'node:tls';
import {LIMITS,within,roleAuditSQL,checkRole} from './bounds.mjs';
import {ROLE_ACL_AUDIT_SQL} from './live-native-driver.mjs';
import {digest} from './live-rpc-contract.mjs';
import {SLOT_LANE,SIGNATURES,ALLOWLIST_SHA,slotSQLAllowlist} from './slot-replacement-http.mjs';
const need=x=>{if(!x)throw Error('SLOT_REPLACEMENT_DRIVER_CLOSED')},H=/^[a-f0-9]{64}$/;

export function createPinnedSlotReplacementConnect({enabled=false,profile,profileSha,driverReviewSha256,dsn,Client}={}){
 need(enabled===true&&H.test(profileSha||'')&&digest(profile)===profileSha&&profile.mode==='test'&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(profile.hostname)&&!profile.hostname.includes('-pooler')&&typeof Client==='function');
 const login=SLOT_LANE;
 {
  const r=profile.lanes?.[login];need(r&&driverReviewSha256===r.transport_review_sha256&&r.allowlist_sha256===ALLOWLIST_SHA);
  const u=new URL(dsn),user=decodeURIComponent(u.username),password=decodeURIComponent(u.password);
  need(u.protocol==='postgresql:'&&u.hostname===profile.hostname&&(!u.port||u.port==='5432')&&u.pathname==='/'+profile.database&&user===login&&password.length>0&&password.length<=4096&&!u.hash&&[...u.searchParams].length===1&&u.searchParams.get('sslmode')==='verify-full');
  var config={host:profile.hostname,port:5432,database:profile.database,user:login,password,ssl:{rejectUnauthorized:true,servername:profile.hostname,checkServerIdentity:(_,cert)=>tls.checkServerIdentity(profile.hostname,cert)},enableChannelBinding:true,connectionTimeoutMillis:LIMITS.acquire,query_timeout:LIMITS.statement,statement_timeout:LIMITS.serverStatement,lock_timeout:LIMITS.lock,idle_in_transaction_session_timeout:LIMITS.idleTransaction,options:'-c search_path=pg_catalog,pg_temp',application_name:'gramsetu-test-slot-replacement'};
 }
 const pin=structuredClone(profile);
 return async()=>{
  let c,dead=false;const allowed=slotSQLAllowlist();
  const dispose=()=>{if(dead)return;dead=true;try{c?.connection?.stream?.destroy()}catch{}try{Promise.resolve(c?.end()).catch(()=>{})}catch{}};
  try{
   need(Date.now()>=pin.valid_from*1000&&Date.now()<pin.valid_until*1000);c=new Client({...config,ssl:{...config.ssl}});need(typeof c.on==='function'&&typeof c.query==='function'&&typeof c.connect==='function'&&typeof c.connection?.stream?.destroy==='function');c.on('error',dispose);
   const pending=Promise.resolve(c.connect());pending.then(()=>{if(dead)try{c.connection.stream.destroy()}catch{}},()=>{});await within(pending,LIMITS.acquire,dispose);need(!dead&&c.connection.stream.authorized===true&&c.connection.stream.encrypted===true);
   const raw=(text,values=[])=>within(c.query({text,values,query_timeout:LIMITS.statement}),LIMITS.statement,dispose);checkRole((await raw(roleAuditSQL)).rows?.[0],pin.database,config.user);
   const a=(await raw(ROLE_ACL_AUDIT_SQL)).rows?.[0];need(a?.raw===0&&Array.isArray(a.funcs)&&JSON.stringify(a.funcs.map(x=>x.replaceAll(', ', ',')).sort())===JSON.stringify([...SIGNATURES].sort())&&digest(a.funcs.map(x=>x.replaceAll(', ', ',')).sort())===pin.lanes[config.user].allowlist_sha256);
   return Object.freeze({async query(text,values=[]){if(dead||!allowed.has(text)||values.length!==allowed.get(text)||values.some(v=>v===undefined||typeof v==='function')){dispose();throw Error('SLOT_REPLACEMENT_STATEMENT_DENIED')}try{return await raw(text,values)}catch(e){dispose();throw Object.assign(Error('SLOT_REPLACEMENT_UNCONFIRMED'),e?.code==='42501'?{code:'42501'}:{})}},dispose});
  }catch{dispose();throw Error('SLOT_REPLACEMENT_CONNECTION_UNAVAILABLE')}
 };
}
