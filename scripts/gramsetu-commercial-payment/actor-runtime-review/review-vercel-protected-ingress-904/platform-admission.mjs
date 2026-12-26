/** Protected TEST Vercel workload attestation; does NOT authenticate a viewer.
 * Fresh separately signed actual protection observation is independently required.
 * No network or environment secret lookup at import. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
const minted=new WeakSet();
export const isReviewedPlatformAdmission=x=>minted.has(x);
const SHA=/^[a-f0-9]{64}$/,ID=/^[a-zA-Z0-9_-]{4,100}$/,COMMIT=/^[a-f0-9]{40}$/;
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y)),need=x=>{if(!x)throw Error('GS_PLATFORM_CLOSED')};
const canon=x=>Array.isArray(x)?x.map(canon):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const digest=x=>createHash('sha256').update(JSON.stringify(canon(x))).digest('hex');
export const REVIEW_FIELDS=['version','mode','sourceSha','origin','deploymentId','projectId','projectName','ownerId','teamSlug','environment','issuer','audience','jwksSha256','dispatcherManifestSha256','dispatcherPackageSha256','artifactManifestSha256','archiveSha256','profileSha','pgPackageSha256','pgReviewSha256','roleMapSha256','protectionReviewSha256','validFromMs','validUntilMs'];
const OBS_FIELDS=['version','mode','reviewSha256','nonce','phase','origin','deploymentId','projectId','sourceSha','protection','exceptions','bypassActive','sharedAlias','observedAtMs','validUntilMs'];
const keypair=keys=>{
 need(exact(keys,['tech','operations']));const out={};for(const role of ['tech','operations']){need(typeof keys[role]==='string'&&keys[role].startsWith('-----BEGIN PUBLIC KEY-----'));const key=createPublicKey(keys[role]);need(key.asymmetricKeyType==='ed25519');out[role]=key}
 need(!out.tech.export({type:'spki',format:'der'}).equals(out.operations.export({type:'spki',format:'der'})));return out;
};
function dual(keys,signatures,domain,h){need(exact(signatures,['tech','operations']));const msg=Buffer.from(domain+'|'+h);for(const role of ['tech','operations'])need(typeof signatures[role]==='string'&&/^[A-Za-z0-9_-]{86}$/.test(signatures[role])&&verify(null,msg,keys[role],Buffer.from(signatures[role],'base64url')))}
function decode(s,cap){need(typeof s==='string'&&s.length<=cap&&/^[A-Za-z0-9_-]+$/.test(s));const b=Buffer.from(s,'base64url');need(b.toString('base64url')===s);return b}
function jsonPart(s,cap){const b=decode(s,cap);const t=new TextDecoder('utf-8',{fatal:true}).decode(b);const parsed=JSON.parse(t);need(plain(parsed));return parsed;}
export function readVercelRuntimeMetadata(env=process.env){
 // Public system identity only. No VERCEL_OIDC_TOKEN/env token fallback or
 // provider secret. The per-request token must come from signed Vercel header.
 return {platform:env.VERCEL,environment:env.VERCEL_ENV,target:env.VERCEL_TARGET_ENV,deploymentId:env.VERCEL_DEPLOYMENT_ID,projectId:env.VERCEL_PROJECT_ID,projectName:env.VERCEL_PROJECT_NAME,hostname:env.VERCEL_URL,sourceSha:env.VERCEL_GIT_COMMIT_SHA};
}
export function createPlatformAdmission({review,expectedReviewSha256,reviewPublicKeys,signatures,issuerJwks,readProtectionObservation,runtimeMetadata=readVercelRuntimeMetadata,clock=Date.now}={}){
 need(exact(review,REVIEW_FIELDS)&&review.version==='GS_VERCEL_PROTECTED_NODE_V1'&&review.mode==='test'&&review.environment==='preview'&&COMMIT.test(review.sourceSha)&&SHA.test(expectedReviewSha256||'')&&digest(review)===expectedReviewSha256);
 const origin=new URL(review.origin);need(origin.protocol==='https:'&&origin.origin===review.origin&&/^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(origin.hostname)&&!origin.port&&/^dpl_[A-Za-z0-9]+$/.test(review.deploymentId)&&/^prj_[A-Za-z0-9]+$/.test(review.projectId)&&/^team_[A-Za-z0-9]+$/.test(review.ownerId)&&ID.test(review.projectName)&&ID.test(review.teamSlug)&&review.issuer==='https://oidc.vercel.com/'+review.teamSlug&&review.audience==='https://vercel.com/'+review.teamSlug);
 need(REVIEW_FIELDS.filter(k=>k.endsWith('Sha256')).every(k=>SHA.test(review[k]))&&Number.isSafeInteger(review.validFromMs)&&Number.isSafeInteger(review.validUntilMs)&&review.validFromMs<=clock()&&clock()<review.validUntilMs&&review.validUntilMs-review.validFromMs<=900000&&typeof readProtectionObservation==='function'&&typeof runtimeMetadata==='function');
 const keys=keypair(reviewPublicKeys);dual(keys,signatures,'GS-VERCEL-PROTECTED-NODE-v1',expectedReviewSha256);
 need(exact(issuerJwks,['keys'])&&Array.isArray(issuerJwks.keys)&&issuerJwks.keys.length>0&&issuerJwks.keys.length<=8&&digest(issuerJwks)===review.jwksSha256);
 const jwks=new Map();for(const jwk of issuerJwks.keys){need(plain(jwk)&&jwk.kty==='RSA'&&jwk.alg==='RS256'&&jwk.use==='sig'&&typeof jwk.kid==='string'&&ID.test(jwk.kid)&&!jwks.has(jwk.kid)&&typeof jwk.n==='string'&&typeof jwk.e==='string'&&!Object.hasOwn(jwk,'d'));const k=createPublicKey({key:jwk,format:'jwk'});need(k.asymmetricKeyType==='rsa'&&k.asymmetricKeyDetails.modulusLength>=2048&&k.asymmetricKeyDetails.modulusLength<=4096);jwks.set(jwk.kid,k)}
 const p=Object.freeze({...review});
 function current(){return Number.isSafeInteger(clock())&&clock()>=p.validFromMs&&clock()<p.validUntilMs}
 function runtime(){const m=runtimeMetadata();return exact(m,['platform','environment','target','deploymentId','projectId','projectName','hostname','sourceSha'])&&m.platform==='1'&&m.environment==='preview'&&m.target==='preview'&&m.deploymentId===p.deploymentId&&m.projectId===p.projectId&&m.projectName===p.projectName&&m.hostname===origin.hostname&&m.sourceSha===p.sourceSha}
 function workload(token){
  try{
   need(current()&&runtime()&&typeof token==='string'&&token.length<=8192);
   const parts=token.split('.');need(parts.length===3);
   const h=jsonPart(parts[0],2048),v=jsonPart(parts[1],8192);
   need(exact(h,['typ','alg','kid'])&&h.typ==='JWT'&&h.alg==='RS256'&&jwks.has(h.kid));
   need(verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),jwks.get(h.kid),decode(parts[2],1024)));
   const now=Math.floor(clock()/1000);
   need(v.iss===p.issuer&&v.aud===p.audience&&v.sub==='owner:'+p.teamSlug+':project:'+p.projectName+':environment:preview'&&v.owner===p.teamSlug&&v.owner_id===p.ownerId&&v.project===p.projectName&&v.project_id===p.projectId&&v.deployment_id===p.deploymentId&&v.environment==='preview'&&v.user_id===undefined&&v.custom_environment_id===undefined&&[v.iat,v.nbf,v.exp].every(Number.isSafeInteger)&&v.iat<=now&&v.nbf<=now&&now<v.exp&&v.iat<=v.nbf&&v.exp-v.iat<=7200);
   return true;
  }catch{return false}
 }
 async function protection(phase,signal){
  try{
   need(current()&&runtime()&&!signal?.aborted&&['BEFORE','AFTER'].includes(phase));
   const nonce=randomBytes(24).toString('hex'),challenge=Object.freeze({reviewSha256:expectedReviewSha256,nonce,phase,origin:p.origin,deploymentId:p.deploymentId,projectId:p.projectId,sourceSha:p.sourceSha,protectionReviewSha256:p.protectionReviewSha256});
   const r=await readProtectionObservation(challenge,{signal});need(!signal?.aborted&&current()&&runtime()&&exact(r,['observation','signatures'])&&exact(r.observation,OBS_FIELDS));const o=r.observation;
   need(o.version==='GS_VERCEL_PROTECTION_OBSERVATION_V1'&&o.mode==='test'&&o.reviewSha256===challenge.reviewSha256&&o.nonce===nonce&&o.phase===phase&&o.origin===p.origin&&o.deploymentId===p.deploymentId&&o.projectId===p.projectId&&o.sourceSha===p.sourceSha&&o.protection==='ALL_DEPLOYMENTS_VERCEL_AUTHENTICATION'&&Array.isArray(o.exceptions)&&o.exceptions.length===0&&o.bypassActive===false&&o.sharedAlias===false&&Number.isSafeInteger(o.observedAtMs)&&Number.isSafeInteger(o.validUntilMs)&&o.observedAtMs<=clock()&&clock()<o.validUntilMs&&o.validUntilMs-o.observedAtMs<=30000&&o.validUntilMs<=p.validUntilMs);
   dual(keys,r.signatures,'GS-VERCEL-PROTECTION-OBSERVATION-v1',digest(o));return Object.freeze({expiresAtMs:o.validUntilMs});
  }catch{return null}
 }
 const admission=Object.freeze({review:p,current,workload,protection,now:clock});minted.add(admission);return admission;
}
