/** REVIEW-ONLY native node-postgres direct TCP factory. No credential, network,
 * package install or actual Client construction at import. Hosted network and
 * exact driver version/TLS behavior require a separately reviewed acceptance. */
import tls from 'node:tls';
import {LIMITS,within,roleAuditSQL,txSettings} from './bounds.mjs';
import {SIGNATURES} from './canonical-signatures.mjs';
import {FIRST_PRIVATE,FIXTURE_PROVISION} from './canonical-scope.mjs';
const DIRECT=/^ep-[a-z0-9]+(?:-[a-z0-9]+)*\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/;
const SHA=/^[a-f0-9]{64}$/;
const ALLOWED=new Map([
 ['BEGIN',0],['COMMIT',0],['ROLLBACK',0],
 ...txSettings.map(s=>[s,0]),[roleAuditSQL,0],
 ['SELECT gs_qa_bind.challenge() AS value',0],
 ['SELECT gs_qa_bind.bind_actor($1::uuid,$2::bigint,$3::text) AS value',3],
 ['SELECT gs_qa_bind.confirm_actor() AS value',0],
 // Replace ONLY with independently reviewed exact canonical signatures.
 ['SELECT gs_qa_fixture.list_my_city_commercial_orders($1::integer) AS value',1],
 ['SELECT gs_qa_fixture.request_my_city_commercial_cancel($1::uuid,$2::uuid,$3::text,$4::boolean) AS value',4]
]);
export function pinnedPgConfig({dsn,expected,reviewManifestSha}={}){
 if(!expected||!SHA.test(reviewManifestSha||'')||expected.reviewManifestSha!==reviewManifestSha||!DIRECT.test(expected.hostname||'')||expected.hostname.includes('-pooler.')||!/^gramsetu_stock_test_[a-f0-9]{12}$/.test(expected.database||'')||!['gs_qa_rpc_transport','gs_qa_rpc_guest'].includes(expected.login)||expected.cloneId!=='br-spring-snow-bi727x8j'||expected.deploymentId!=='gs-ujjain-checkout-20261224-v1'||expected.hostname!=='ep-small-bar-bi9uc1ef.c-5.ap-southeast-1.aws.neon.tech'||expected.database!=='gramsetu_stock_test_72fa50c13be8')throw Error('review pin invalid');
 let u,user,password;
 try{u=new URL(dsn);user=decodeURIComponent(u.username);password=decodeURIComponent(u.password);}catch{throw Error('db pin invalid');}
 // Direct endpoint + explicit full certificate verification. URI options,
 // ambient PG SSL defaults, user, host, DB name and ports cannot override.
 if(u.protocol!=='postgresql:'||u.hostname!==expected.hostname||u.port&&u.port!=='5432'||u.pathname!=='/'+expected.database||user!==expected.login||!password||password.length>4096||u.hash||[...u.searchParams].length!==1||u.searchParams.get('sslmode')!=='verify-full')throw Error('db pin invalid');
 return {
  host:expected.hostname,port:5432,user,database:expected.database,password,
  ssl:{rejectUnauthorized:true,servername:expected.hostname,checkServerIdentity:(_,cert)=>tls.checkServerIdentity(expected.hostname,cert)},
  // Enable channel binding negotiation, not a claim every server negotiates PLUS.
  enableChannelBinding:true,
  connectionTimeoutMillis:LIMITS.acquire,
  query_timeout:LIMITS.statement,
  statement_timeout:LIMITS.serverStatement,
  lock_timeout:LIMITS.lock,
  idle_in_transaction_session_timeout:LIMITS.idleTransaction,
  options:'-c search_path=pg_catalog,pg_temp',
  application_name:'gramsetu-reviewed-synthetic-rpc'
 };
}
export function createPinnedPgFactory({dsn,expected,reviewManifestSha,Client,lane='LOCAL_FIXTURE',stage='CHECKOUT'}={}){
 if(typeof Client!=='function')throw Error('reviewed native pg Client required');
 const config=pinnedPgConfig({dsn,expected,reviewManifestSha});
 if(!['LOCAL_FIXTURE','PRIVATE','GUEST'].includes(lane)||!['CHECKOUT','PROVISION'].includes(stage)||expected.login!==(lane==='GUEST'?'gs_qa_rpc_guest':'gs_qa_rpc_transport'))throw Error('lane denied');
 const allowed=new Map(ALLOWED);
 if(lane!=='LOCAL_FIXTURE'){
  allowed.delete('SELECT gs_qa_fixture.list_my_city_commercial_orders($1::integer) AS value');
  allowed.delete('SELECT gs_qa_fixture.request_my_city_commercial_cancel($1::uuid,$2::uuid,$3::text,$4::boolean) AS value');
  if(lane==='GUEST'){
   if(stage!=='CHECKOUT')throw Error('guest disabled');
   for(const sql of [...allowed.keys()])if(sql.includes('gs_qa_bind.'))allowed.delete(sql);
   const s=SIGNATURES.list_city_commercial_pickup_collection_offers;allowed.set(s.sql,s.keys.length);
  }else {
   for(const name of stage==='CHECKOUT'?FIRST_PRIVATE:FIXTURE_PROVISION){const s=SIGNATURES[name];allowed.set(s.sql,s.keys.length);}
   if(stage==='CHECKOUT'){
    allowed.set('SELECT gs_qa_bind.assert_canary_scope($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid,$7::text) AS value',7);
    allowed.set('SELECT gs_qa_bind.scoped_order_ids() AS value',0);
    allowed.set('SELECT gs_qa_bind.confirm_submitted_order($1::uuid,$2::uuid) AS value',2);
   }
  }
 }
 // One newly acquired native Client per RPC transaction; no connection pool,
 // no arbitrary SQL, no external error payload, no reuse after any outcome.
 return async function connect(){
  let c,dead=false;
  const destroy=()=>{
   if(dead)return;dead=true;
   try{c?.connection?.stream?.destroy();}catch{}
   try{Promise.resolve(c?.end()).catch(()=>{});}catch{}
  };
  try{
   c=new Client({...config,ssl:{...config.ssl}});
   if(typeof c.connect!=='function'||typeof c.query!=='function'||typeof c.end!=='function'||typeof c.on!=='function'||typeof c.connection?.stream?.destroy!=='function')throw Error('driver incompatible');
   c.on('error',destroy);
   const pending=Promise.resolve(c.connect());
   // Late resolution cannot resurrect a timed-out client.
   pending.then(()=>{if(dead){try{c.connection.stream.destroy();}catch{}}},()=>{});
   await within(pending,LIMITS.acquire,destroy);
   if(dead||c.connection.stream.encrypted!==true||c.connection.stream.authorized!==true)throw Error('TLS unavailable');
   return Object.freeze({
    async query(text,values=[]){
     if(dead)throw Error('connection closed');
     if(!allowed.has(text)||!Array.isArray(values)||values.length!==allowed.get(text)||values.some(x=>x===undefined||typeof x==='function')){destroy();throw Error('SQL denied');}
     try{return await within(c.query({text,values,query_timeout:LIMITS.statement}),LIMITS.statement,destroy);}
     catch(e){destroy();if(e?.code==='42501')throw Object.assign(Error('SQL denied'),{code:'42501'});throw Error('transaction unconfirmed');}
    },
    // Dispose always hard-closes; no rollback reliance when command is ambiguous.
    // PostgreSQL connection death rolls back uncommitted transactions.
    async dispose(){destroy();}
   });
  }catch{destroy();throw Error('connection unavailable');}
 };
}
