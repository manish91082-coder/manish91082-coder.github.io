import tls from 'node:tls';
import {LIMITS,within,roleAuditSQL,checkRole} from './transport/bounds.mjs';
const ROLE='gs_qa_checkout_rate',DB='gramsetu_stock_test_72fa50c13be8',HOST='ep-small-bar-bi9uc1ef.c-5.ap-southeast-1.aws.neon.tech';
const QUERY='SELECT gs_qa_checkout_rate.consume($1::text,$2::text) AS value';
const per=new Set(['auth_signin_subject','qa_rpc_actor']);
const shared=new Set(['auth_signin_global','auth_session_global','auth_logout_global','qa_rpc_global']);
export function createRateRunner({dsn,Client}){
 let u,user,password;try{u=new URL(dsn);user=decodeURIComponent(u.username);password=decodeURIComponent(u.password);}catch{throw Error('rate pin denied');}
 if(typeof Client!=='function'||u.protocol!=='postgresql:'||u.hostname!==HOST||u.port&&u.port!=='5432'||u.pathname!=='/'+DB||user!==ROLE||!password||password.length>4096||u.hash||[...u.searchParams].length!==1||u.searchParams.get('sslmode')!=='verify-full')throw Error('rate pin denied');
 const config={host:HOST,port:5432,user:ROLE,password,database:DB,ssl:{rejectUnauthorized:true,servername:HOST,checkServerIdentity:(_,cert)=>tls.checkServerIdentity(HOST,cert)},enableChannelBinding:true,connectionTimeoutMillis:LIMITS.acquire,query_timeout:LIMITS.statement,statement_timeout:LIMITS.serverStatement,lock_timeout:LIMITS.lock,idle_in_transaction_session_timeout:LIMITS.idleTransaction,options:'-c search_path=pg_catalog,pg_temp',application_name:'gramsetu-checkout-rate'};
 return async({scope,subject})=>{
  if(typeof subject!=='string'||!(per.has(scope)&&/^[a-f0-9]{64}$/.test(subject)||shared.has(scope)&&subject==='shared'))return {allowed:false};
  let c,dead=false;const destroy=()=>{if(dead)return;dead=true;try{c?.connection?.stream?.destroy();}catch{}try{Promise.resolve(c?.end()).catch(()=>{});}catch{}};
  try{return await within((async()=>{c=new Client({...config,ssl:{...config.ssl}});if(typeof c.connect!=='function'||typeof c.query!=='function'||typeof c.on!=='function'||typeof c.end!=='function'||typeof c.connection?.stream?.destroy!=='function')throw Error('driver');c.on('error',destroy);const pending=Promise.resolve(c.connect());pending.then(()=>{if(dead){try{c.connection.stream.destroy();}catch{}}},()=>{});await within(pending,LIMITS.acquire,destroy);if(dead||c.connection.stream.encrypted!==true||c.connection.stream.authorized!==true)throw Error('TLS');
   const q=(text,values)=>{if(dead)throw Error('closed');return within(c.query({text,values,query_timeout:LIMITS.statement}),LIMITS.statement,destroy);};checkRole((await q(roleAuditSQL,[])).rows?.[0],DB,ROLE);const r=await q(QUERY,[scope,subject]);return {allowed:r.rows?.length===1&&r.rows[0].value===true};})(),4500,destroy);
  }catch{return {allowed:false};}finally{destroy();}
 };
}
