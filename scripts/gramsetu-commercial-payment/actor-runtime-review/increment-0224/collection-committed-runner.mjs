// Platform-neutral reviewed Neon HTTP runner, no connection at import.
// Only injected independently verified dedicated login, exactly one SQL.
import {COLLECTION_SQL} from './guest-collection-route.mjs';
export function createPublicCollectionCommittedRunner({connectionString,expected,neon,roleVerified=false}={}){
 if(roleVerified!==true||typeof neon!=='function'||expected?.login!=='gs_public_collection_rpc'||typeof expected.database!=='string'||!/^[-a-zA-Z0-9_]{1,63}$/.test(expected.database))throw Error('COLLECTION_ROLE_UNVERIFIED');
 const u=new URL(connectionString);
 if(u.protocol!=='postgresql:'||u.hostname!==expected.hostname||!/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(u.hostname)||decodeURIComponent(u.username)!==expected.login||!u.password||u.pathname!=='/'+expected.database||u.hash||u.port&&u.port!=='5432'||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>k!=='sslmode')||u.searchParams.getAll('sslmode').length!==1)throw Error('COLLECTION_ENDPOINT_INVALID');
 const query=neon(connectionString,{fullResults:true,arrayMode:false});
 if(typeof query?.query!=='function')throw Error('COLLECTION_DRIVER_INVALID');
 return async (sql,args)=>{
  if(sql!==COLLECTION_SQL||!Array.isArray(args)||args.length!==9||args.some(v=>v===undefined||typeof v==='function'||typeof v==='object'&&v!==null))throw Error('COLLECTION_SQL_DENIED');
  try{
   const r=await query.query(COLLECTION_SQL,args,{fullResults:true,arrayMode:false});
   if(!Array.isArray(r?.rows)||r.rows.length!==1||!Object.hasOwn(r.rows[0],'value'))throw Error('SHAPE');
   return {rows:r.rows};
  }catch(e){const failure=Error('COLLECTION_COMMITTED_READ_UNAVAILABLE');if(e?.code==='22023')failure.code='22023';throw failure;}
 };
}
