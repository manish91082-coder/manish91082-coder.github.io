import {createHash,createPublicKey,verify} from 'node:crypto';
import {createNeonCommercialAuth} from './source/scripts/gramsetu-commercial-payment/neon-auth.mjs';
const SHA='c27ff918b2b34c17dae3c031d73fb3840ea9b86b',U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[0-9a-f]{64}$/;
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const json=x=>JSON.stringify(canonical(x));
const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('GS_E08_SCOPE_CLOSED')};
const validOrigin=x=>{try{return new URL(x).origin===x&&new URL(x).protocol==='https:'}catch{return false}};
const roles=['BUYER','COLLECTED','COUNTED','FINANCE'], paths=new Map(Object.entries({authorize:'AUTHORIZE',list:'LIST',choose:'CHOOSE',apply:'APPLY',receipt:'RECEIPT',readback:'READBACK'}));
export const approvalMessage=(s,role)=>Buffer.from(json({domain:'gramsetu.e08.typed.test.v2',role,scope:s}));
export const scopeDigest=s=>createHash('sha256').update(json(s)).digest('hex');
export function validateActivation({activation,expected,reviewers,now=Date.now()}){
 const {scope:s,approvals}=activation||{};
 need(exact(activation,['scope','approvals'])&&exact(s,['mode','sourceSha','origin','deploymentId','profileSha','orderId','offerScopeId','authorizationId','amountMinor','actors','issuedAt','expiresAt','shiftId','reviewSha256'])&&s.mode==='test'&&s.sourceSha===SHA&&s.sourceSha===expected.sourceSha&&validOrigin(s.origin)&&s.origin===expected.origin&&s.deploymentId===expected.deploymentId&&H.test(s.profileSha)&&s.profileSha===expected.profileSha&&U.test(s.orderId)&&U.test(s.offerScopeId)&&U.test(s.authorizationId)&&U.test(s.shiftId)&&H.test(s.reviewSha256)&&Number.isSafeInteger(s.amountMinor)&&s.amountMinor>=100&&s.amountMinor<=100000&&exact(s.actors,roles)&&roles.every(r=>U.test(s.actors[r]))&&new Set(Object.values(s.actors)).size===4&&Number.isSafeInteger(s.issuedAt)&&Number.isSafeInteger(s.expiresAt)&&s.issuedAt<=now&&s.expiresAt>now&&s.expiresAt-s.issuedAt<=300000&&exact(reviewers,['TECH','OPERATIONS'])&&Array.isArray(approvals)&&approvals.length===2);
 const fingerprints=new Set(),ids=new Set();
 for(const role of ['TECH','OPERATIONS']){const a=approvals.find(x=>x.role===role),r=reviewers[role];need(exact(a,['role','reviewerId','signature'])&&exact(r,['reviewerId','publicKey'])&&a.reviewerId===r.reviewerId&&U.test(r.reviewerId)&&!ids.has(r.reviewerId)&&!Object.values(s.actors).includes(r.reviewerId));ids.add(r.reviewerId);const k=createPublicKey(r.publicKey),fp=createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex');need(k.asymmetricKeyType==='ed25519'&&!fingerprints.has(fp)&&/^[A-Za-z0-9_-]{86}$/.test(a.signature)&&verify(null,approvalMessage(s,role),k,Buffer.from(a.signature,'base64url')));fingerprints.add(fp);}
 const scope=structuredClone(s);return {scope,binding:scopeDigest(scope)};
}
const answer=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function body(request){
 need(request.headers.get('content-type')==='application/json'&&request.body);
 const reader=request.body.getReader();let size=0,parts=[];
 try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;need(size<=1024);parts.push(r.value);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
// Only private pg.Pool and pinned managed Neon Auth configuration. No generic
// route or scope callback. Admission table remains empty until independent
// trusted reviewer verifies signatures AND inserts exact gate fields.
export function createCenterCashTypedHandler({activation=null,expected,reviewers,authConfig,pool,clock=Date.now}={}){
 if(activation===null)return Object.freeze({enabled:false,handle:async()=>answer(404,{status:'CLOSED'})});
 const {scope:s,binding}=validateActivation({activation,expected,reviewers,now:clock()});
 const auth=createNeonCommercialAuth({...authConfig,allowedOrigin:s.origin,clock});
 need(pool&&typeof pool.connect==='function');
 const unknown=r=>answer(202,{status:'UNKNOWN',request_id:r,action:'READBACK_ONLY'});
 async function handle(request){
  let op,actor,resource=null,rq=null,confirmed=null,dispatched=false,mutation=false;
  try{
   const url=new URL(request.url),prefix='/api/gramsetu/test/center-cash/';
   if(url.origin!==s.origin||!url.pathname.startsWith(prefix)||url.search||url.hash||request.method!=='POST'||request.headers.get('origin')!==s.origin)return answer(404,{status:'CLOSED'});
   op=paths.get(url.pathname.slice(prefix.length));need(op&&clock()>=s.issuedAt&&clock()<s.expiresAt);
   actor=request.headers.get('x-gramsetu-expected-actor');need(U.test(actor||'')&&Object.values(s.actors).includes(actor));
   const session=await auth.currentSession(request);need(session?.userId===actor&&session.expiresAtMs>clock());
   const role=roles.find(r=>s.actors[r]===actor),a=await body(request);
   mutation=op==='CHOOSE'||op==='APPLY';
   if(mutation){need(exact(a,['resource','request','confirmed'])&&U.test(a.resource)&&U.test(a.request)&&a.confirmed===true&&(op==='CHOOSE'?role==='BUYER'&&a.resource===s.authorizationId:role!=='BUYER'));resource=a.resource;rq=a.request;confirmed=true;}
   else if(op==='READBACK'){need(exact(a,['resource','request'])&&U.test(a.resource)&&U.test(a.request));resource=a.resource;rq=a.request;}
   else if(op==='RECEIPT'){need(exact(a,[])&&role==='BUYER');resource=s.orderId;}
   else need(exact(a,[]));
   const conn=await pool.connect();
   let begun=false;
   try{
    await conn.query('BEGIN');begun=true;
    await conn.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,true)",[actor]);
    need(clock()<s.expiresAt&&clock()<session.expiresAtMs);
    dispatched=true;
    const r=await conn.query('SELECT gramsetu_e08_cash_review.dispatch($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid,$6::boolean) AS value',[binding,actor,op,resource,rq,confirmed]);
    need(r?.rows?.length===1&&r.rows[0]?.value);
    await conn.query('COMMIT');begun=false;
    const fresh=await auth.currentSession(request);
    if(fresh?.userId!==actor||fresh.expiresAtMs<=clock()||clock()>=s.expiresAt){if(mutation)return unknown(rq);return answer(403,{status:'CLOSED'});}
    return answer(200,r.rows[0].value);
   }catch(e){if(begun)await conn.query('ROLLBACK').catch(()=>{});throw e;}finally{conn.release();}
  }catch(_){if(mutation&&dispatched)return unknown(rq);return answer(403,{status:'CLOSED'});}
 }
 return Object.freeze({enabled:true,centerCashTestEnabled:false,handle,binding});
}
