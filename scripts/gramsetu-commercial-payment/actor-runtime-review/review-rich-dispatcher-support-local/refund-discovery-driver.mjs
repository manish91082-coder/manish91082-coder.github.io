/** Narrow reviewed TEST native discovery role connector. No network or active
 * connection on import; injected pg Client must be independently reviewed. */
import tls from 'node:tls';import{createHash}from'node:crypto';import{readFile}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
const lane='gs_refund_status_discovery',H=/^[a-f0-9]{64}$/,need=x=>{if(!x)throw Error('REFUND_DISCOVERY_DRIVER_CLOSED')},hash=x=>createHash('sha256').update(x).digest('hex');
const ROOT='scripts/gramsetu-commercial-payment/actor-runtime-review/';
const pins={'bounds.mjs':'5259399e1056f4dbc4b577c10baa67372e554b963a5ecb08c36c6536affa86ba','live-native-driver.mjs':'e7237e39dc6f2611f3fab761fcfff0aa1c5bfc98a36aed590a3e26a14b9a13e8','live-rpc-contract.mjs':'60aa67a6dc731e0e41013303a703c71a148239fa047f220bb83848d005ed4d8e','increment-0226/refund-status-discovery.mjs':'bf39fe9dbbcfc4bb6071623da01bbd4a27fc8e9f5bbadb0da4f7ef1b216e9ba0'};
export async function createPinnedRefundDiscoveryConnect({sourceRoot,enabled=false,profile,profileSha,driverReviewSha256,dsn,Client}={}){
 if(enabled!==true)return async()=>{throw Error('REFUND_DISCOVERY_DRIVER_CLOSED')};
 // Immutable trusted filesystem source only, no request-provided root/module.
 const load=async n=>{const p=resolve(sourceRoot,ROOT,n);need(hash(await readFile(p))===pins[n]);return import(pathToFileURL(p).href)};
 const {LIMITS,within,roleAuditSQL,checkRole}=await load('bounds.mjs'),{ROLE_ACL_AUDIT_SQL}=await load('live-native-driver.mjs'),{digest}=await load('live-rpc-contract.mjs'),{allowedRefundDiscoverySQL,refundDiscoveryAclSha256}=await load('increment-0226/refund-status-discovery.mjs');
 need(H.test(profileSha||'')&&digest(profile)===profileSha&&profile.mode==='test'&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(profile.hostname)&&!profile.hostname.includes('-pooler')&&typeof Client==='function');
 const r=profile.lanes?.[lane];need(r&&driverReviewSha256===r.transport_review_sha256&&r.allowlist_sha256===refundDiscoveryAclSha256);
 const u=new URL(dsn),user=decodeURIComponent(u.username),password=decodeURIComponent(u.password);need(u.protocol==='postgresql:'&&u.hostname===profile.hostname&&(!u.port||u.port==='5432')&&u.pathname==='/'+profile.database&&user===lane&&password.length>0&&password.length<=4096&&!u.hash&&[...u.searchParams].length===1&&u.searchParams.get('sslmode')==='verify-full');
 const cfg={host:profile.hostname,port:5432,database:profile.database,user:lane,password,ssl:{rejectUnauthorized:true,servername:profile.hostname,checkServerIdentity:(_,cert)=>tls.checkServerIdentity(profile.hostname,cert)},enableChannelBinding:true,connectionTimeoutMillis:LIMITS.acquire,query_timeout:LIMITS.statement,statement_timeout:LIMITS.serverStatement,lock_timeout:LIMITS.lock,idle_in_transaction_session_timeout:LIMITS.idleTransaction,options:'-c search_path=pg_catalog,pg_temp',application_name:'gramsetu-test-refund-discovery'};
 const allowed=new Map(allowedRefundDiscoverySQL.map(x=>[x,(x.match(/\$[0-9]+/g)||[]).length])),pin=structuredClone(profile);
 return async({lane:requested,signal}={})=>{let c,dead=false;need(requested===lane&&signal instanceof AbortSignal&&!signal.aborted);const dispose=()=>{if(dead)return;dead=true;signal.removeEventListener('abort',dispose);try{c?.connection?.stream?.destroy()}catch{}try{Promise.resolve(c?.end()).catch(()=>{})}catch{}};
  try{need(Date.now()>=pin.valid_from*1000&&Date.now()<pin.valid_until*1000);c=new Client({...cfg,ssl:{...cfg.ssl}});need(typeof c.on==='function'&&typeof c.query==='function'&&typeof c.connect==='function'&&typeof c.connection?.stream?.destroy==='function');c.on('error',dispose);signal.addEventListener('abort',dispose,{once:true});
   const pending=Promise.resolve(c.connect());pending.then(()=>{if(dead)try{c.connection.stream.destroy()}catch{}},()=>{});await within(pending,LIMITS.acquire,dispose);need(!dead&&c.connection.stream.authorized===true&&c.connection.stream.encrypted===true);
   const raw=(text,values=[])=>within(c.query({text,values,query_timeout:LIMITS.statement}),LIMITS.statement,dispose);checkRole((await raw(roleAuditSQL)).rows?.[0],pin.database,lane);
   const a=(await raw(ROLE_ACL_AUDIT_SQL)).rows?.[0];need(a?.raw===0&&Array.isArray(a.funcs)&&digest(a.funcs.map(x=>x.replaceAll(', ', ',')).sort())===pin.lanes[lane].allowlist_sha256);
   return Object.freeze({async query(text,values=[]){if(dead||!allowed.has(text)||values.length!==allowed.get(text)||values.some(v=>v===undefined||typeof v==='function')){dispose();throw Error('REFUND_DISCOVERY_STATEMENT_DENIED')}try{return await raw(text,values)}catch(e){dispose();throw Object.assign(Error('REFUND_DISCOVERY_UNCONFIRMED'),e?.code==='42501'?{code:'42501'}:{})}},dispose});
  }catch{dispose();throw Error('REFUND_DISCOVERY_CONNECTION_UNAVAILABLE')}
 };
}
