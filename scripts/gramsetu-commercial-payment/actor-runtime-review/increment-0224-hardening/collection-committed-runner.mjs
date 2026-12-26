// Reviewed dedicated native PostgreSQL driver only; no owner/HTTP fallback.
// Pool is the reviewed pg-compatible constructor, not an arbitrary browser
// input. A native role READ COMMITTED transaction and server timeouts are mandatory.
// SQL 0224 intentionally locks binding/reviewer rows FOR SHARE. PostgreSQL
// forbids those locks in READ ONLY; use READ WRITE with the exact restricted
// role (no general write or direct table privileges, only fixed wrapper).
import {COLLECTION_SQL} from './guest-collection-route.mjs';
const CHECK="SELECT current_user AS current_role, session_user AS session_role, current_database() AS database, current_setting('transaction_isolation') AS isolation, current_setting('transaction_read_only') AS read_only, current_setting('statement_timeout') AS statement_timeout, current_setting('lock_timeout') AS lock_timeout";
export function createPublicCollectionCommittedRunner({connectionString,expected,Pool,roleVerified=false,nativeDriverVerified=false}={}){
 if(roleVerified!==true||nativeDriverVerified!==true||typeof Pool!=='function'||expected?.login!=='gs_public_collection_rpc'||typeof expected.database!=='string'||!/^[-a-zA-Z0-9_]{1,63}$/.test(expected.database))throw Error('COLLECTION_ROLE_UNVERIFIED');
 const u=new URL(connectionString);
 if(u.protocol!=='postgresql:'||u.hostname!==expected.hostname||!/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(u.hostname)||decodeURIComponent(u.username)!==expected.login||!u.password||u.pathname!=='/'+expected.database||u.hash||u.port&&u.port!=='5432'||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>k!=='sslmode')||u.searchParams.getAll('sslmode').length!==1)throw Error('COLLECTION_ENDPOINT_INVALID');
 const database=expected.database;
 const pool=new Pool({connectionString,max:2,connectionTimeoutMillis:700,idleTimeoutMillis:5000,allowExitOnIdle:true});
 if(typeof pool?.connect!=='function'||typeof pool?.end!=='function'||typeof pool?.on!=='function')throw Error('COLLECTION_DRIVER_INVALID');
 // Pool idle errors never reveal connection/driver details.
 pool.on('error',()=>{});
 return async(sql,args,{signal}={})=>{
  if(sql!==COLLECTION_SQL||!Array.isArray(args)||args.length!==9||args.some(v=>v===undefined||typeof v==='function'||typeof v==='object'&&v!==null))throw Error('COLLECTION_SQL_DENIED');
  let client,timer,aborted=false,released=false,abort;
  const destroy=()=>{if(client&&!released){released=true;client.release(true);}};
  const stop=()=>{aborted=true;try{destroy();}catch{}};
  const deadline=new Promise((_,reject)=>{abort=()=>{stop();reject(Error('TIMEOUT'));};timer=setTimeout(abort,2600);});
  const withDeadline=p=>Promise.race([p,deadline]);
  if(signal?.aborted===true)abort();else signal?.addEventListener('abort',abort,{once:true});
  try{
   client=await withDeadline(Promise.resolve().then(()=>pool.connect()).then(c=>{
    if(typeof c?.query!=='function'||typeof c?.release!=='function')throw Error('DRIVER');
    if(aborted){c.release(true);throw Error('TIMEOUT');}
    return c;
   }));
   const query=(text,values=[])=>{if(aborted)throw Error('TIMEOUT');return withDeadline(client.query(text,values));};
   await query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
   await query("SET LOCAL statement_timeout = '1500ms'");
   await query("SET LOCAL lock_timeout = '500ms'");
   const checked=await query(CHECK);
   const v=checked?.rows?.length===1?checked.rows[0]:null;
   if(v?.current_role!=='gs_public_collection_rpc'||v.session_role!=='gs_public_collection_rpc'||v.database!==database||v.isolation!=='read committed'||v.read_only!=='off'||v.statement_timeout!=='1500ms'||v.lock_timeout!=='500ms')throw Error('ROLE_TRANSACTION_MISMATCH');
   const r=await query(COLLECTION_SQL,args);
   if(!Array.isArray(r?.rows)||r.rows.length!==1||!Object.hasOwn(r.rows[0],'value'))throw Error('SHAPE');
   await query('COMMIT');
   if(aborted)throw Error('TIMEOUT');
   client.release();released=true;
   return {rows:r.rows};
  }catch(e){
   // Never return an uncertain transaction or a client with pending work to
   // the pool. pg release(true) destroys the native connection and all work
   // is independently bounded by PostgreSQL statement/lock timeout.
   try{destroy();}catch{}
   const failure=Error('COLLECTION_COMMITTED_READ_UNAVAILABLE');if(e?.code==='22023')failure.code='22023';throw failure;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 };
}
