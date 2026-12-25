/* Detached TEST review only. Never mount this as a public file directory or
   replace the canonical host's denied GET/POST artifact routes. */
import {createHash,createPublicKey,verify} from 'node:crypto';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const roles=['BUYER','SELLER','PRODUCER','FRANCHISE','DISTRIBUTOR','DELIVERY'];
const keyRoles=['TEST_TECH','TEST_OPERATIONS'];
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const need=x=>{if(!x)throw Error('GS_APPROVED_TEXT_CLOSED')};
const hash=b=>createHash('sha256').update(b).digest('hex');
const originOk=x=>{try{return new URL(x).origin===x&&x.startsWith('https://')}catch{return false}};
const version=x=>typeof x==='string'&&x.length>0&&x.length<=128&&!x.includes('\0');
const scopeKeys=['version','mode','origin','sourceSha','deploymentId','hostManifestSha256','routeManifestSha256','opsManifestSha256','actor','session','generation','role','issuedAtMs','expiresAtMs','grants'];
const grantKeys=['kind','id','version','sha256'];
const kinds=['ENROLLMENT_TERMS','ENROLLMENT_PRIVACY','DOCUMENT_TEMPLATE','OFFER_TERMS'];
const routeKeys=['guest','private','operations','auth','payment','packet','aftercare','refundStatus'];
const utf8=new TextDecoder('utf-8',{fatal:true});
const maxBytes=256000;
// Canonical order and exact scalar grant fields, no user-controlled extra keys.
export const approvedTextMessage=s=>Buffer.from('gramsetu.approved-text.test.v1:'+JSON.stringify(Object.fromEntries(scopeKeys.map(k=>[k,k==='grants'?s.grants.map(g=>Object.fromEntries(grantKeys.map(p=>[p,g[p]]))):s[k]]))));
function parse(raw,max=65536){need(typeof raw==='string'&&Buffer.byteLength(raw)<=max);const obj=JSON.parse(raw);need(plain(obj));return obj}
function response(b,status=200){return new Response(b,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Content-Length':String(Buffer.byteLength(b)),'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'Cookie','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; sandbox"}})}
const closed=()=>response('GS_APPROVED_TEXT_CLOSED',403);
export function createApprovedTextHandler({enabled=false,scope,actual,routeManifestJson,opsManifestJson,approvals,trustedReviewers,bytesBySha,verifyHostCurrent,verifyGrantCurrent,authenticate,clock=Date.now,deadlineMs=8000}={}){
 if(enabled!==true)return async()=>closed();
 try{
 need(exact(scope,scopeKeys)&&scope.version==='GS_APPROVED_TEXT_SCOPE_V1'&&scope.mode==='test'&&originOk(scope.origin)&&COMMIT.test(scope.sourceSha)&&/^dpl_[A-Za-z0-9]{4,100}$/.test(scope.deploymentId)&&[scope.hostManifestSha256,scope.routeManifestSha256,scope.opsManifestSha256].every(x=>SHA.test(x))&&[scope.actor,scope.session].every(x=>UUID.test(x))&&roles.includes(scope.role)&&Number.isSafeInteger(scope.generation)&&scope.generation>=0&&Number.isSafeInteger(scope.issuedAtMs)&&Number.isSafeInteger(scope.expiresAtMs)&&scope.expiresAtMs>scope.issuedAtMs&&scope.expiresAtMs-scope.issuedAtMs<=3600000&&Array.isArray(scope.grants)&&scope.grants.length>0&&scope.grants.length<=16);
 const observed=['origin','sourceSha','deploymentId','hostManifestSha256','routeManifestSha256','opsManifestSha256','mode'];
 need(exact(actual,observed)&&observed.every(k=>actual[k]===scope[k])&&[verifyHostCurrent,verifyGrantCurrent,authenticate,clock].every(x=>typeof x==='function')&&Number.isSafeInteger(deadlineMs)&&deadlineMs>0&&deadlineMs<=8000);
 const route=parse(routeManifestJson),ops=parse(opsManifestJson);
 need(hash(routeManifestJson)===scope.routeManifestSha256&&hash(opsManifestJson)===scope.opsManifestSha256);
 need(exact(route,['version','mode','origin','sourceSha','audience','reviewSha256','routes','offerArtifacts'])&&route.version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&route.mode==='test'&&route.origin===scope.origin&&route.sourceSha===scope.sourceSha&&route.audience==='full_synthetic'&&SHA.test(route.reviewSha256)&&exact(route.routes,routeKeys)&&routeKeys.every(k=>Array.isArray(route.routes[k]))&&route.routes.auth.includes('session')&&plain(route.offerArtifacts));
 need(exact(ops,['version','mode','sourceSha','origin','reviewSha256','enrollmentArtifacts','documentArtifacts'])&&ops.version==='GS_OPS_APPROVED_TEXTS_V1'&&ops.mode==='test'&&ops.origin===scope.origin&&ops.sourceSha===scope.sourceSha&&SHA.test(ops.reviewSha256)&&plain(ops.enrollmentArtifacts)&&plain(ops.documentArtifacts));
 for(const [id,a] of Object.entries(route.offerArtifacts))need(UUID.test(id)&&exact(a,['revision','sha256'])&&Number.isSafeInteger(a.revision)&&a.revision>0&&SHA.test(a.sha256));
 for(const [id,a] of Object.entries(ops.enrollmentArtifacts))need(UUID.test(id)&&exact(a,['role','termsVersion','privacyVersion','termsSha','privacySha'])&&roles.includes(a.role)&&version(a.termsVersion)&&version(a.privacyVersion)&&SHA.test(a.termsSha)&&SHA.test(a.privacySha));
 for(const [id,a] of Object.entries(ops.documentArtifacts))need(UUID.test(id)&&exact(a,['templateVersion','sha256'])&&version(a.templateVersion)&&SHA.test(a.sha256));
 const map=new Map();need(bytesBySha instanceof Map&&bytesBySha.size===scope.grants.length);
 for(const g of scope.grants){
  need(exact(g,grantKeys)&&kinds.includes(g.kind)&&UUID.test(g.id)&&SHA.test(g.sha256)&&!map.has(g.sha256));
  const entry=g.kind==='OFFER_TERMS'?route.offerArtifacts[g.id]:g.kind==='DOCUMENT_TEMPLATE'?ops.documentArtifacts[g.id]:ops.enrollmentArtifacts[g.id];
  need(entry);
  if(g.kind==='OFFER_TERMS')need(scope.role==='BUYER'&&route.routes.private.includes('read_my_city_commercial_pickup_quote')&&entry.revision===g.version&&entry.sha256===g.sha256&&Number.isSafeInteger(g.version)&&g.version>0);
  else if(g.kind==='DOCUMENT_TEMPLATE')need(route.routes.operations.includes('list_my_city_commercial_membership_documents')&&entry.templateVersion===g.version&&entry.sha256===g.sha256);
  else {const type=g.kind==='ENROLLMENT_TERMS'?'terms':'privacy';need(entry.role===scope.role&&entry[type+'Version']===g.version&&entry[type+'Sha']===g.sha256&&route.routes.operations.some(n=>['read_city_commercial_enrollment_policy','list_my_city_commercial_membership_documents'].includes(n)));}
  const b=bytesBySha.get(g.sha256);need(b instanceof Uint8Array&&b.byteLength>0&&b.byteLength<=maxBytes&&hash(b)===g.sha256);const copy=Buffer.from(b),text=utf8.decode(copy);need(!text.includes('\0')&&text.trim().length>0&&Buffer.from(text,'utf8').equals(copy));
  map.set(g.sha256,{grant:Object.freeze({...g}),bytes:copy});
 }
 need(exact(approvals,keyRoles)&&exact(trustedReviewers,keyRoles));const fingerprints=new Set(),reviewers=new Set();
 const frozen=Object.freeze({...scope,grants:Object.freeze(scope.grants.map(g=>Object.freeze({...g})))});
 for(const role of keyRoles){const t=trustedReviewers[role],a=approvals[role];need(exact(t,['reviewerId','key'])&&exact(a,['reviewerId','signature'])&&t.reviewerId===a.reviewerId&&/^[A-Za-z0-9_.-]{3,101}$/.test(t.reviewerId)&&!reviewers.has(t.reviewerId.toLowerCase())&&/^[A-Za-z0-9_-]{86}$/.test(a.signature));const k=t.key?.type==='public'?t.key:createPublicKey(t.key),fp=hash(k.export({type:'spki',format:'der'}));need(k.asymmetricKeyType==='ed25519'&&!fingerprints.has(fp)&&verify(null,Buffer.concat([approvedTextMessage(frozen),Buffer.from(':'+role+':'+t.reviewerId)]),k,Buffer.from(a.signature,'base64url')));fingerprints.add(fp);reviewers.add(t.reviewerId.toLowerCase());}
 const active=()=>Number.isSafeInteger(clock())&&frozen.issuedAtMs<=clock()&&clock()<frozen.expiresAtMs;need(active());
 const same=s=>exact(s,['actor','session','generation','role','revoked','expiresAtMs'])&&s.actor===frozen.actor&&s.session===frozen.session&&s.generation===frozen.generation&&s.role===frozen.role&&s.revoked===false&&Number.isSafeInteger(s.expiresAtMs)&&clock()<s.expiresAtMs;
 let busy=false,pending=0,times=[];
 const within=(op,signal)=>new Promise((resolve,reject)=>{if(signal.aborted)return reject(Error('GS_APPROVED_TEXT_CLOSED'));const abort=()=>reject(Error('GS_APPROVED_TEXT_CLOSED'));signal.addEventListener('abort',abort,{once:true});pending++;Promise.resolve().then(()=>{need(!signal.aborted);return op()}).then(resolve,reject).finally(()=>{pending--;signal.removeEventListener('abort',abort)})});
 return async req=>{
  let claimed=false;try{
   const u=new URL(req.url),method=req.method;need(u.origin===frozen.origin&&!u.search&&!u.hash&&req.headers.get('sec-fetch-site')==='same-origin'&&req.headers.get('sec-fetch-mode')==='same-origin'&&req.headers.get('sec-fetch-dest')==='empty'&&!req.headers.has('authorization')&&!req.headers.has('range')&&active());
   const post=/^\/api\/gramsetu\/ops\/artifacts\/text\/([a-f0-9]{64})$/.exec(u.pathname),get=/^\/gramsetu\/marketplace\/commercial-artifacts\/([a-f0-9]{64})\.txt$/.exec(u.pathname);
   need((method==='POST'&&post)||(method==='GET'&&get));const digest=(post??get)[1],record=map.get(digest);need(record&&req.url===frozen.origin+u.pathname&&((method==='GET')===(record.grant.kind==='OFFER_TERMS')));
   const origin=req.headers.get('origin'),length=req.headers.get('content-length');need(method==='POST'?origin===frozen.origin&&req.headers.get('content-type')==='application/json'&&req.headers.get('x-gramsetu-expected-actor')===frozen.actor&&(length===null||length==='2'):(!origin||origin===frozen.origin)&&!req.headers.has('x-gramsetu-expected-actor')&&!req.body&&(length===null||length==='0')&&!req.headers.has('content-type'));
   const now=clock();times=times.filter(t=>now-t<60000);need(!busy&&pending===0&&times.length<24);times.push(now);busy=true;claimed=true;
   const signal=AbortSignal.any([req.signal,AbortSignal.timeout(deadlineMs)]);
   if(post){const rd=req.body?.getReader();need(rd);const chunks=[];let size=0;try{for(;;){const r=await within(()=>rd.read(),signal);if(r.done)break;size+=r.value.byteLength;need(size<=2);chunks.push(Buffer.from(r.value))}}finally{if(signal.aborted||size>2)void rd.cancel().catch(()=>{});rd.releaseLock()}need(Buffer.concat(chunks).equals(Buffer.from('{}')));}
   const check=async()=>{need(active()&&!signal.aborted&&await within(()=>verifyHostCurrent(frozen,{signal}),signal)===true&&same(await within(()=>authenticate(req,{signal}),signal))&&await within(()=>verifyGrantCurrent(frozen,record.grant,{signal}),signal)===true&&!signal.aborted&&active())};
   await check();const bytes=Buffer.from(record.bytes);need(hash(bytes)===digest);await check();return response(bytes);
  }catch{return closed()}finally{if(claimed)busy=false}
 };
 }catch{return async()=>closed()}
}
