// Review-only canonical bridge. Host must first pass reviewed protected Basic
// gate, strip Authorization, and consume committed global rate limit.
// No real connection or deployment at import.
import {createHmac} from 'node:crypto';
import {createNeonCommercialAuth,publicOrigin} from '../neon-auth.mjs';
import {createCanonicalScope,scopePlanHash,FIRST_PRIVATE,FIRST_GUEST,FIXTURE_PROVISION} from './canonical-scope.mjs';
import {createPinnedPgFactory} from './pinned-pg-factory.mjs';
import {LIMITS,within,roleAuditSQL,txSettings,checkRole} from './bounds.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
function response(status,v){const text=JSON.stringify(v);if(Buffer.byteLength(text)>65536)throw Error('result limit');return new Response(text,{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});}
async function body(req){
 const size=req.headers.get('content-length');if(size!==null&&(!/^\d+$/.test(size)||Number(size)>16384))throw Error('body');
 if(!req.body||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||''))throw Error('body');
 const reader=req.body.getReader();let n=0;const chunks=[];
 try{
  await within((async()=>{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>16384){void reader.cancel().catch(()=>{});throw Error('body');}chunks.push(Buffer.from(value));}})(),LIMITS.body,()=>{void reader.cancel().catch(()=>{});});
 }finally{try{reader.releaseLock();}catch{}}
 const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,n)));
 if(!v||Object.getPrototypeOf(v)!==Object.prototype)throw Error('body');return v;
}
export function createReviewedSyntheticRpcHandler({mode,stage,pin,plan,authConfig,privateDsn,guestDsn,Client,proofKey,clock=Date.now}={}){
 if(mode!=='PROTECTED_SYNTHETIC_ONLY'||!pin||!SHA.test(pin.reviewManifestSha||'')||pin.reviewManifestSha!==plan?.reviewSha||!SHA.test(pin.scopePlanSha||'')||scopePlanHash(plan)!==pin.scopePlanSha||!Buffer.isBuffer(proofKey)||proofKey.length!==32||!['CHECKOUT','PROVISION'].includes(stage))throw Error('review required');
 const origin=publicOrigin(authConfig.allowedOrigin),auth=createNeonCommercialAuth({...authConfig,clock});
 if(origin!==pin.origin||authConfig.baseUrl!==pin.authBase||new URL(pin.authBase).pathname!=='/'+pin.database+'/auth')throw Error('auth pin mismatch');
 const scope=createCanonicalScope({stage,plan});
 plan=structuredClone(plan);pin=Object.freeze({...pin});
 const privateLogin='gs_qa_rpc_transport',guestLogin='gs_qa_rpc_guest';
 const connectPrivate=createPinnedPgFactory({dsn:privateDsn,expected:{...pin,login:privateLogin},reviewManifestSha:pin.reviewManifestSha,Client,lane:'PRIVATE',stage});
 const connectGuest=stage==='CHECKOUT'?createPinnedPgFactory({dsn:guestDsn,expected:{...pin,login:guestLogin},reviewManifestSha:pin.reviewManifestSha,Client,lane:'GUEST',stage}):null;
 return async function handle(req,{limitActor}={}){
  let lane,name,args;
  try{
   const u=new URL(req.url),m=u.pathname.match(/^\/api\/gramsetu\/rpc\/(guest|private)\/([a-z0-9_]+)$/);
   if(u.origin!==origin||req.headers.get('origin')!==origin||req.headers.has('authorization')||req.method!=='POST'||u.search||u.hash||!m)return response(403,{code:'DENIED'});
   [,lane,name]=m;
   if(!(lane==='guest'?FIRST_GUEST:stage==='CHECKOUT'?FIRST_PRIVATE:FIXTURE_PROVISION).includes(name))return response(404,{code:'UNKNOWN_RPC'});
   args=await body(req);
  }catch{return response(400,{code:'INVALID_REQUEST'});}
  const readSession=async()=>{try{return await within(auth.currentSession(req),LIMITS.auth);}catch{return null;}};
  let actor,identity,op,c,committing=false;
  try{
   if(lane==='private'){
    identity=await readSession();actor=identity?.userId;
    if(typeof actor!=='string'||!UUID.test(actor)||req.headers.get('x-gramsetu-expected-actor')!==actor||identity.expiresAtMs-clock()<3000)return response(401,{code:'AUTH_REQUIRED'});
   }else if(!connectGuest||req.headers.has('x-gramsetu-expected-actor'))return response(403,{code:'DENIED'});
   // Only reviewed committed test limiter scopes. Actor from verified session,
   // never browser header. Callback must be a pinned, audited committed runner.
   if(lane==='private'&&(typeof limitActor!=='function'||await within(limitActor(actor),LIMITS.statement)!==true))return response(429,{code:'RATE_DENIED'});
   if(lane==='guest'||stage==='PROVISION'){
    op=scope.select({lane,name,args,verifiedActor:actor});
    if(Object.hasOwn(op,'immediate'))return response(200,{value:op.immediate});
   }else if(!Object.values(plan.actors).includes(actor))return response(403,{code:'DENIED'});
   c=await (lane==='private'?connectPrivate():connectGuest());
   // Canonical guest collection uses FOR SHARE locks: ordinary bounded read
   // and lock transaction, not BEGIN READ ONLY (which would reject browse).
   // Guest dedicated role has only reviewed exact collection EXECUTE.
   await c.query('BEGIN');for(const s of txSettings)await c.query(s);
   checkRole((await c.query(roleAuditSQL)).rows?.[0],pin.database,lane==='private'?privateLogin:guestLogin);
   if(lane==='private'){
    const x=(await c.query('SELECT gs_qa_bind.challenge() AS value')).rows?.[0]?.value;
    if(!x||x.clone_id!==pin.cloneId||x.deployment_id!==pin.deploymentId||!/^[1-9][0-9]{0,19}$/.test(x.xid)||!Number.isSafeInteger(x.pid)||x.pid<1)throw Error('challenge');
    const expiry=Math.min(Math.floor(identity.expiresAtMs/1000),Math.floor(clock()/1000)+20);
    if(expiry<=Math.floor(clock()/1000))throw Error('expired');
    const proof=createHmac('sha256',proofKey).update(['GS-RPC-QA-v2',pin.cloneId,pin.deploymentId,pin.database,x.xid,x.pid,actor,expiry].join('|')).digest('hex');
    if((await c.query('SELECT gs_qa_bind.bind_actor($1::uuid,$2::bigint,$3::text) AS value',[actor,expiry,proof])).rows?.[0]?.value!==actor)throw Error('binding');
    if(stage==='CHECKOUT'){
     const admitted=(await c.query('SELECT gs_qa_bind.assert_canary_scope($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid,$7::text) AS value',[plan.offerId,plan.slotId,plan.sellerOrg,plan.actors.BUYER,plan.actors.SELLER,plan.actors.OUTSIDER,plan.termsSha])).rows?.[0]?.value;
     if(admitted!==true)throw Error('canary scope');
     const ids=(await c.query('SELECT gs_qa_bind.scoped_order_ids() AS value')).rows?.[0]?.value;
     if(!Array.isArray(ids)||ids.length>2||!ids.every(x=>typeof x==='string'&&UUID.test(x)))throw Error('order scope');
     // Derive order scope only from canonical SQL in the same bound transaction.
     op=createCanonicalScope({stage,plan:{...plan,orderIds:ids}}).select({lane,name,args,verifiedActor:actor});
    }
   }
   const r=await c.query(op.sql,op.params);
   if(r.rows?.length!==1||!Object.hasOwn(r.rows[0],'value'))throw Error('result');
   const result=op.result(r.rows[0].value);
   if(name==='submit_my_city_commercial_pickup'&&lane==='private'&&stage==='CHECKOUT'){
    if((await c.query('SELECT gs_qa_bind.confirm_submitted_order($1::uuid,$2::uuid) AS value',[result,args.p_request_id])).rows?.[0]?.value!==true)throw Error('unconfirmed scoped order');
   }
   // Validate complete response envelope before commit.
   const ready=response(200,{value:result});
   if(lane==='private'){
    if(op.mutation){const again=await readSession();if(!again||again.userId!==actor||again.sessionId!==identity.sessionId||again.expiresAtMs<=clock())throw Error('session changed');}
    if((await c.query('SELECT gs_qa_bind.confirm_actor() AS value')).rows?.[0]?.value!==actor||identity.expiresAtMs<=clock())throw Error('binding expired');
   }
   committing=true;await c.query('COMMIT');return ready;
  }catch(e){
   // No second SQL after failed or ambiguous operation; disposal hard-closes.
   return response(committing?503:e?.code==='42501'?403:503,{code:committing?'OUTCOME_UNKNOWN_CHECK_REQUEST':'RPC_DENIED_OR_UNAVAILABLE'});
  }finally{await c?.dispose().catch(()=>{});}
 };
}
