/** Review-only composition for existing exact native role-specific drivers.
 * No sockets at import or binding creation; no endpoint/credential provisioning.
 * Trusted server must independently verify protected host and pass its signed
 * driver-review digest. The existing dispatcher still verifies every request,
 * actor, native grant, rate, backend binding, profile and ACL. */
import{createHash,verify,createPublicKey}from'node:crypto';
import{inspect}from'node:util';import{readFile}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
import{createStrictReviewedClient,verifyPinnedPg}from'./strict-pg-client.mjs';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/,need=x=>{if(!x)throw Error('GS_PG_REVIEW_CLOSED')};
const hash=b=>createHash('sha256').update(b).digest('hex'),plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(n=>Object.hasOwn(x,n));
const canonical=x=>Array.isArray(x)?x.map(canonical):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const sha=x=>hash(JSON.stringify(canonical(x)));
const R='scripts/gramsetu-commercial-payment/actor-runtime-review/';
const CORE={customer:'gs_live_customer_rpc',seller:'gs_live_seller_rpc'},PICKUP={SLOTS:'gs_test_pickup_slot_read',ACCEPT:'gs_test_pickup_accept_read'},AFTERCARE=['gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc'],REFUND='gs_refund_status_discovery';
export const PG_REVIEW_SOURCE=Object.freeze({pgVersion:'8.23.1',lockSha256:'20faf8d06233f43533bc69c0f4c46bfdd864942e947aca61a68002f0a8364682',strictClientSha256:'eade20f79a048b99800f70700b3c35701a9f0fdd40efacb74f6cf112a7617e7f',connectorPinsSha256:'20f232275773ed5da81622ace0834a9254eb042904846d4d1c70a85ccfce6a3b'});
const fields=['version','mode','sourceSha','origin','deploymentId','database','hostname','profileSha','archiveSha256','artifactManifestSha256','pgVersion','lockSha256','strictClientSha256','connectorPinsSha256','rolePins','validFromMs','validUntilMs'];
export function driverReviewDigest(review){return sha(review)}
function scopeReview(profile,role){
 return sha({version:'GS_PG_NODE_TEST_TRANSPORT_V1',sourceSha:profile.source_sha,deploymentId:profile.deployment_id,database:profile.database,hostname:profile.hostname,role,...PG_REVIEW_SOURCE});
}
export function transportReviewDigest(profile,role){need([...Object.values(CORE),...Object.values(PICKUP),...AFTERCARE,REFUND].includes(role));return scopeReview(profile,role)}
function reviewedKey(v){
 // Explicit Ed25519 public key only. No symmetric or private signing key.
 need(typeof v==='string'&&v.startsWith('-----BEGIN PUBLIC KEY-----')&&v.endsWith('-----END PUBLIC KEY-----\n'));
 const k=createPublicKey(v);need(k.asymmetricKeyType==='ed25519');return k;
}
function signature(x){need(typeof x==='string'&&/^[A-Za-z0-9_-]{86}$/.test(x));return Buffer.from(x,'base64url')}
const roleGroups=roles=>[...Object.values(CORE),...Object.values(PICKUP),...(AFTERCARE.some(r=>roles.includes(r))?AFTERCARE:[]),...(roles.includes(REFUND)?[REFUND]:[])].sort();
async function verifySource(root){
 need(typeof root==='string'&&root.startsWith('/'));const m=await readFile(new URL('./SOURCE-PINS.sha256',import.meta.url));need(hash(m)===PG_REVIEW_SOURCE.connectorPinsSha256);
 for(const l of m.toString().trim().split('\n')){
  const match=/^([a-f0-9]{64})  ([a-zA-Z0-9_/.\-]+)$/.exec(l);need(match&&match[2].startsWith(R)&&!match[2].split('/').includes('..'));need(hash(await readFile(resolve(root,match[2])))===match[1]);
 }
 need(hash(await readFile(new URL('./strict-pg-client.mjs',import.meta.url)))===PG_REVIEW_SOURCE.strictClientSha256&&hash(await readFile(new URL('./package-lock.json',import.meta.url)))===PG_REVIEW_SOURCE.lockSha256);verifyPinnedPg();
 const {digest}=await import(pathToFileURL(resolve(root,R+'live-rpc-contract.mjs')).href);
 return digest;
}
const dsnCheck=(s,role,p)=>{
 need(typeof s==='string'&&s.length<=8192);
 try{
  const u=new URL(s),pw=decodeURIComponent(u.password);
  need(u.protocol==='postgresql:'&&u.hostname===p.hostname&&!u.hostname.includes('-pooler')&&(!u.port||u.port==='5432')&&u.pathname==='/'+p.database&&decodeURIComponent(u.username)===role&&pw.length>0&&pw.length<=4096&&!pw.includes(String.fromCharCode(0))&&!u.hash&&[...u.searchParams].length===1&&u.searchParams.get('sslmode')==='verify-full');
  return hash(pw); // transient dedupe only; not returned/logged/persisted.
 }catch{throw Error('GS_PG_REVIEW_CLOSED')}
};
export async function buildReviewedPgTestDriverInputs({enabled=false,sourceRoot,profile,profileSha,review,expectedReviewSha256,reviewPublicKeys,signatures,dsns,hostScope,clock=Date.now}={}){
 need(enabled===true&&plain(profile)&&profile.mode==='test'&&SHA.test(profileSha||'')&&exact(review,fields)&&review.version==='GS_PG_NODE_TEST_REVIEW_V1'&&review.mode==='test'&&SHA.test(expectedReviewSha256||'')&&driverReviewDigest(review)===expectedReviewSha256);
 const digest=await verifySource(sourceRoot);need(digest(profile)===profileSha&&COMMIT.test(profile.source_sha)&&/^dpl_[A-Za-z0-9]+$/.test(profile.deployment_id)&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(profile.hostname)&&!profile.hostname.includes('-pooler')&&new URL(profile.origin).origin===profile.origin&&profile.origin.startsWith('https://'));
 need(exact(hostScope,['sourceSha','origin','deploymentId','archiveSha256','profileSha','artifactManifestSha256'])&&SHA.test(hostScope.archiveSha256)&&SHA.test(hostScope.artifactManifestSha256)&&hostScope.profileSha===profileSha&&hostScope.archiveSha256===profile.archive_sha256&&hostScope.sourceSha===profile.source_sha&&hostScope.origin===profile.origin&&hostScope.deploymentId===profile.deployment_id);
 for(const k of ['sourceSha','origin','deploymentId','archiveSha256','profileSha','artifactManifestSha256'])need(review[k]===hostScope[k]);
 for(const [k,v]of Object.entries(PG_REVIEW_SOURCE))need(review[k]===v);
 need(review.database===profile.database&&review.hostname===profile.hostname&&Number.isSafeInteger(review.validFromMs)&&Number.isSafeInteger(review.validUntilMs)&&Number.isSafeInteger(profile.valid_from)&&Number.isSafeInteger(profile.valid_until)&&review.validFromMs>=profile.valid_from*1000&&review.validUntilMs<=profile.valid_until*1000&&review.validFromMs<=clock()&&review.validUntilMs>clock()&&review.validUntilMs-review.validFromMs<=900000);
 need(exact(reviewPublicKeys,['tech','operations'])&&exact(signatures,['tech','operations']));const tech=reviewedKey(reviewPublicKeys.tech),ops=reviewedKey(reviewPublicKeys.operations);need(!tech.export({format:'der',type:'spki'}).equals(ops.export({format:'der',type:'spki'})));
 const msg=Buffer.from('GS-PG-NODE-TEST-REVIEW-v1|'+expectedReviewSha256);
 need(verify(null,msg,tech,signature(signatures.tech))&&verify(null,msg,ops,signature(signatures.operations)));
 need(Array.isArray(review.rolePins)&&review.rolePins.every(r=>exact(r,['role','transportReviewSha256','aclSha256'])&&SHA.test(r.transportReviewSha256)&&SHA.test(r.aclSha256)));
 const roles=review.rolePins.map(r=>r.role);need(new Set(roles).size===roles.length&&JSON.stringify(roles)===JSON.stringify(roleGroups(roles))&&exact(dsns,roles));
 const pwDedupe=new Set();
 for(const r of review.rolePins){
  const lane=profile.lanes?.[r.role];need(lane&&r.transportReviewSha256===scopeReview(profile,r.role)&&lane.transport_review_sha256===r.transportReviewSha256&&lane.allowlist_sha256===r.aclSha256);
  pwDedupe.add(dsnCheck(dsns[r.role],r.role,profile));
 }
 need(pwDedupe.size===roles.length);
 const StrictClient=createStrictReviewedClient({hostname:profile.hostname,database:profile.database,roles});
 // The driver manifest has a shorter expiry than native profile; enforce on
 // every construction/connect even if outer dispatcher caches its adapter.
 const deadline=review.validUntilMs;
 class ReviewedClient extends StrictClient{
  constructor(config){need(clock()<deadline);super(config)}
  #expired=false;
  #closeExpired(){if(this.#expired)return;this.#expired=true;try{this.connection.stream.destroy()}catch{};try{Promise.resolve(super.end()).catch(()=>{})}catch{}}
  async connect(callback){
   const remaining=Math.floor(deadline-clock());if(this.#expired||remaining<1){this.#closeExpired();throw Error('GS_PG_REVIEW_CLOSED')}
   let timer;
   try{
    await Promise.race([super.connect(callback),new Promise((_,reject)=>{timer=setTimeout(()=>{this.#closeExpired();reject(Error('GS_PG_REVIEW_CLOSED'))},remaining)})]);
    if(clock()>=deadline){this.#closeExpired();throw Error('GS_PG_REVIEW_CLOSED')}
   }catch(e){if(this.#expired||clock()>=deadline){this.#closeExpired();throw Error('GS_PG_REVIEW_CLOSED')}throw e}
   finally{clearTimeout(timer)}
  }
  async query(config,values,callback){
   const remaining=Math.floor(deadline-clock());
   if(this.#expired||remaining<1){this.#closeExpired();throw Error('GS_PG_REVIEW_CLOSED')}
   // Preserve only exact reviewed promise form; no callback or SQL queue.
   need(values===undefined&&callback===undefined&&plain(config)&&Object.keys(config).sort().join(',')==='query_timeout,text,values'&&Number.isSafeInteger(config.query_timeout)&&config.query_timeout>=1&&config.query_timeout<=5000);
   const bounded={...config,query_timeout:Math.min(config.query_timeout,remaining)};
   let timer;
   try{
    const result=await Promise.race([super.query(bounded),new Promise((_,reject)=>{timer=setTimeout(()=>{this.#closeExpired();reject(Error('GS_PG_REVIEW_CLOSED'))},remaining)})]);
    if(clock()>=deadline){this.#closeExpired();throw Error('GS_PG_REVIEW_CLOSED')}
    return result;
   }catch(e){if(this.#expired||clock()>=deadline){this.#closeExpired();throw Error('GS_PG_REVIEW_CLOSED')}throw e;}
   finally{clearTimeout(timer)}
  }
 }
 const privateObject=x=>{Object.defineProperties(x,{[inspect.custom]:{value:()=>'<GS private driver configuration: redacted>'},toJSON:{value:()=>'<GS private driver configuration: redacted>'}});return Object.freeze(x)};
 const map=(obj,fn)=>Object.freeze(Object.fromEntries(Object.entries(obj).map(([k,r])=>[k,fn(r)])));
 const driver=obj=>privateObject({Client:ReviewedClient,driverReviewSha256:map(obj,r=>profile.lanes[r].transport_review_sha256),dsns:privateObject(Object.fromEntries(Object.entries(obj).map(([k,r])=>[k,dsns[r]])))});
 const result={coreDriver:driver(CORE),pickupDriver:driver(PICKUP)};
 if(roles.includes(AFTERCARE[0])){const maproles=Object.fromEntries(AFTERCARE.map(r=>[r,r]));result.aftercareDriver=privateObject({...driver(maproles),approvedAclSha256:map(maproles,r=>profile.lanes[r].allowlist_sha256)})}
 if(roles.includes(REFUND))result.refundDiscoveryDriver=privateObject({Client:ReviewedClient,driverReviewSha256:profile.lanes[REFUND].transport_review_sha256,dsn:dsns[REFUND]});
 // Private server object; do not log or serialize. No network occurred.
 return privateObject(result);
}
