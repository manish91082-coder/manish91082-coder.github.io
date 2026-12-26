import {verify,createPublicKey,createHash} from 'node:crypto';
import {route,roles,knownStatus,exact,validateHomeStatus} from './home-status.mjs';
const hex=/^[0-9a-f]{64}$/,uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,commit=/^[0-9a-f]{40}$/;
const scopeKeys=['mode','origin','sourceSha','routeManifestSha256','hostReviewSha256','aclSha256','deploymentId','database','actor','session','generation','order','role','expiresAtMs','issuedAtMs'];
const domain='gramsetu.home-status.one-assignment.v2:';
const need=x=>{if(!x)throw Error('GS_HOME_READ_CLOSED')};
const strictScope=s=>exact(s,scopeKeys)&&s.mode==='test'&&typeof s.origin==='string'&&/^https:\/\/[a-z0-9.-]+$/.test(s.origin)&&commit.test(s.sourceSha)&&[s.routeManifestSha256,s.hostReviewSha256,s.aclSha256].every(x=>typeof x==='string'&&hex.test(x))&&typeof s.deploymentId==='string'&&/^dpl_[A-Za-z0-9]+$/.test(s.deploymentId)&&typeof s.database==='string'&&/^gramsetu_stock_test_[0-9a-f]{12}$/.test(s.database)&&[s.actor,s.session,s.order].every(x=>typeof x==='string'&&uuid.test(x))&&roles.includes(s.role)&&Number.isSafeInteger(s.generation)&&s.generation>=0&&Number.isSafeInteger(s.issuedAtMs)&&Number.isSafeInteger(s.expiresAtMs)&&s.expiresAtMs>s.issuedAtMs&&s.expiresAtMs-s.issuedAtMs<=3600000;
export const homeStatusApprovalMessage=s=>Buffer.from(domain+JSON.stringify(Object.fromEntries(scopeKeys.map(k=>[k,s[k]]))));
const fingerprint=k=>createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex');
const output=(value,status)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
export function createHomeStatusHandler({scope,approvals,keys,actual,authenticate,readCanonical,clock=Date.now}){
 need(strictScope(scope)&&exact(actual,['origin','sourceSha','routeManifestSha256','hostReviewSha256','aclSha256','deploymentId','database'])&&Object.keys(actual).every(k=>actual[k]===scope[k])&&typeof authenticate==='function'&&typeof readCanonical==='function'&&exact(keys,['TECH','OPS'])&&exact(approvals,['TECH','OPS']));
 scope=Object.freeze({...scope});const ks=Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,createPublicKey(v)]));need(Object.values(ks).every(k=>k.asymmetricKeyType==='ed25519')&&fingerprint(ks.TECH)!==fingerprint(ks.OPS));
 for(const k of ['TECH','OPS'])need(typeof approvals[k]==='string'&&/^[A-Za-z0-9+/]{86}==$/.test(approvals[k])&&verify(null,homeStatusApprovalMessage(scope),ks[k],Buffer.from(approvals[k],'base64')));
 // One in-flight request; 12 well-formed ingress attempts per rolling minute.
 // An ignoring adapter keeps its pending slot until it actually settles.
 // This is an instance-local review budget; no distributed host admission implied.
 let busy=false,pending=0,admissions=[];
 const within=(op,signal)=>new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(Error('GS_HOME_READ_CLOSED'));
  const abort=()=>reject(Error('GS_HOME_READ_CLOSED'));signal.addEventListener('abort',abort,{once:true});
  pending++;Promise.resolve().then(()=>{need(!signal.aborted);return op()}).then(resolve,reject).finally(()=>{pending--;signal.removeEventListener('abort',abort)});
 });
 const active=()=>scope.issuedAtMs<=clock()&&clock()<scope.expiresAtMs;
 const same=s=>exact(s,['actor','session','generation','role','revoked'])&&s.actor===scope.actor&&s.session===scope.session&&s.generation===scope.generation&&s.role===scope.role&&s.revoked===false;
 need(active());
 return async request=>{
 let claimed=false;
 try{
  const u=new URL(request.url);need(u.origin===scope.origin&&u.pathname===route&&!u.search&&request.method==='POST'&&request.headers.get('origin')===scope.origin&&request.headers.get('content-type')==='application/json'&&request.headers.get('sec-fetch-site')==='same-origin'&&active());
  const now=clock();admissions=admissions.filter(at=>now-at<60000);need(!busy&&pending===0&&admissions.length<12);admissions.push(now);busy=true;claimed=true;
  // Empty fixed body only; do not read caller-chosen order/role/scope. Bound bytes.
  const signal=AbortSignal.any([AbortSignal.timeout(8000),request.signal]);const rd=request.body?.getReader();need(rd);let n=0,body='';try{for(;;){const a=await within(()=>rd.read(),signal);if(a.done)break;n+=a.value.length;if(n>2){void rd.cancel().catch(()=>{});throw Error('GS_HOME_READ_CLOSED')}body+=new TextDecoder().decode(a.value);}}finally{if(signal.aborted)void rd.cancel().catch(()=>{});rd.releaseLock()}need(body==='{}');
  need(same(await within(()=>authenticate(request,signal),signal))&&!signal.aborted&&active());
  // Adapter must use same actor's verified database identity and existing canonical function.
  // Only the trusted immutable assignment enters; no anonymous/owner/service credentials.
  const raw=await within(()=>readCanonical({actor:scope.actor,session:scope.session,generation:scope.generation,role:scope.role,order:scope.order,signal}),signal);
  need(!signal.aborted&&active()&&same(await within(()=>authenticate(request,signal),signal))&&!signal.aborted&&active());
  need(raw?.mode==='test'&&raw.actor_id===scope.actor&&raw.role===scope.role&&Array.isArray(raw.rows)&&raw.rows.length<=20);
  const rows=raw.rows.filter(r=>r?.order_id===scope.order);need(rows.length===1);const row=rows[0];const recovery=row.recovery_status;need(recovery==null||['FAILED_HELD','RETURN_OFFERED_HELD','RETURNED_TO_SOURCE_HELD'].includes(recovery)&&row.action==='NONE'&&!row.authorization_id);const status=recovery??row.order_status;need(knownStatus(status));
  const response=validateHomeStatus({testOnly:true,readOnly:true,scope:'ONE_ASSIGNED_HOME_ORDER',role:scope.role,status,asOf:new Date(clock()).toISOString()},{role:scope.role,clock});
  return output(response,200);
 }catch{return output({error:'GS_HOME_READ_CLOSED'},403)}finally{if(claimed)busy=false;}
 };
}
