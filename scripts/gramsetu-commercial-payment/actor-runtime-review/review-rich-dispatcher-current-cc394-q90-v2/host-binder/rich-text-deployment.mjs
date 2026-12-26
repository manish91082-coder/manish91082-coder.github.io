/* Narrow TEST deployment sub-adapter, never a host or generic path router. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createApprovedTextHandler} from './approved-text-handler.mjs';
const H=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const hash=b=>createHash('sha256').update(b).digest('hex'),need=x=>{if(!x)throw Error('GS_RICH_TEXT_DEPLOYMENT_CLOSED')};
const loaderPath='gramsetu/marketplace/operational-artifact-loader.mjs',loaderSha='b0239889eee6a5b3ded922ee7f14b3e9a1b837c74cae0a5ebf06b7a516b460c3';
const groups={
 applicant:['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer'],
 membership:['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document'],
 deliveryEnrollment:['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment'],
 deliveryDocuments:['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document'],
 staffReview:['list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review'],
 deliveryReview:['list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review'],
 deliveryApprove:['list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review','approve_my_city_commercial_delivery_assignment']
};
export function isReviewedTextPath(req){try{const p=new URL(req.url).pathname;return p==='/api/gramsetu/ops/artifacts/text'||p.startsWith('/api/gramsetu/ops/artifacts/text/')||p==='/gramsetu/marketplace/commercial-artifacts'||p.startsWith('/gramsetu/marketplace/commercial-artifacts/')}catch{return false}}
const closed=()=>new Response('GS_APPROVED_TEXT_CLOSED',{status:403,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export async function validateRichTextApproval({sourceRoot,config,approval}){
 need(exact(approval,['version','mode','sourceSha','routeManifestSha256','opsUiReviewSha256','groups','artifactConfig'])&&approval.version==='GS_RICH_OPS_UI_BINDING_V1'&&approval.mode==='test'&&approval.sourceSha===config.sourceSha&&approval.routeManifestSha256===config.routeManifestSha256&&H.test(approval.opsUiReviewSha256)&&Array.isArray(approval.groups)&&new Set(approval.groups).size===approval.groups.length&&approval.groups.every(g=>Object.hasOwn(groups,g))&&exact(approval.artifactConfig,['manifestJson','manifestSha256'])&&H.test(approval.artifactConfig.manifestSha256));
 const m=JSON.parse(config.routeManifestJson);need(m.version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&m.mode==='test'&&m.audience==='full_synthetic'&&approval.groups.every(g=>groups[g].every(n=>m.routes.operations.includes(n)))&&(!approval.groups.includes('deliveryDocuments')||approval.groups.includes('deliveryEnrollment'))&&(!approval.groups.includes('deliveryApprove')||approval.groups.includes('deliveryReview')));
 need(approval.groups.length>0||Object.keys(m.offerArtifacts).length>0);
 // Use exact canonical loader validator, no fetch, no actual actor or session.
 const full=resolve(sourceRoot,loaderPath);need(hash(await readFile(full))===loaderSha);
 const {createOperationalArtifactLoader}=await import(pathToFileURL(full));
 await createOperationalArtifactLoader({...approval.artifactConfig,sourceSha:config.sourceSha,origin:config.origin,mode:'test',expectedActor:'00000000-0000-4000-8000-000000000000',getSession:()=>null,fetchImpl:()=>{throw Error('unexpected_network')}});
 return Object.freeze({...approval,groups:Object.freeze([...approval.groups]),artifactConfig:Object.freeze({...approval.artifactConfig})});
}
const closedAdapter=()=>Object.freeze({enabled:false,handles:isReviewedTextPath,handle:async()=>closed()});
/* Explicit private startup inputs only. A finite signed TEST actor registry,
   not account enrolment, user-controlled header authorization, or a token issuer. */
export function createReviewedTextDeploymentAdapter({enabled=false,artifact,host,observedDeploymentId,authenticate,verifyGrantCurrent,registrations,clock=Date.now,deadlineMs=8000}={}){
 if(enabled!==true)return closedAdapter();
 try{
  need(host?.enabled===true&&typeof host.approvedTextAdmission==='function'&&typeof host.verify==='function'&&typeof authenticate==='function'&&typeof verifyGrantCurrent==='function'&&Array.isArray(registrations)&&registrations.length>0&&registrations.length<=16&&Number.isSafeInteger(deadlineMs)&&deadlineMs>0&&deadlineMs<=8000);
  const m=artifact?.manifest,cfg=artifact?.config,approval=artifact?.opsTextApproval;
  need(m?.mode==='test'&&m.productionReady===false&&m.deployable===false&&cfg?.mode==='test'&&m.routeManifestSha256===cfg.routeManifestSha256&&H.test(artifact.manifestSha256)&&H.test(m.approvedTextManifestSha256)&&approval?.artifactConfig.manifestSha256===m.approvedTextManifestSha256&&typeof observedDeploymentId==='string');
  const actual=Object.freeze({origin:cfg.origin,sourceSha:cfg.sourceSha,deploymentId:observedDeploymentId,hostManifestSha256:artifact.manifestSha256,routeManifestSha256:cfg.routeManifestSha256,opsManifestSha256:m.approvedTextManifestSha256,mode:'test'});
  const registry=new Map();for(const r of registrations){
   need(exact(r,['scope','approvals','trustedReviewers','bytesBySha'])&&r.scope&&Object.keys(actual).every(k=>r.scope[k]===actual[k]));
   const key=[r.scope.actor,r.scope.session,r.scope.generation,r.scope.role].join(':');need(!registry.has(key)&&UUID.test(r.scope.actor)&&UUID.test(r.scope.session));
   const handler=createApprovedTextHandler({...r,enabled:true,actual,routeManifestJson:cfg.routeManifestJson,opsManifestJson:approval.artifactConfig.manifestJson,verifyHostCurrent:()=>host.verify(),verifyGrantCurrent,authenticate,clock,deadlineMs});registry.set(key,handler);
  }
  // The first cookie lookup is bounded and never trusts caller-selected scope.
  // Subsequent handler checks independently reauthenticate before/after bytes.
  let pending=0;const within=async(req)=>{const signal=AbortSignal.any([req.signal,AbortSignal.timeout(deadlineMs)]);if(signal.aborted||pending>=4)return null;pending++;return new Promise(resolve=>{const abort=()=>resolve(null);signal.addEventListener('abort',abort,{once:true});Promise.resolve().then(()=>authenticate(req,{signal})).then(s=>resolve(signal.aborted?null:s),()=>resolve(null)).finally(()=>{pending--;signal.removeEventListener('abort',abort)})})};
  return Object.freeze({enabled:true,handles:isReviewedTextPath,handle:async req=>{
   try{need(isReviewedTextPath(req)&&await host.approvedTextAdmission(req,actual.opsManifestSha256,actual.hostManifestSha256));const s=await within(req);need(s&&s.revoked===false&&s.expiresAtMs>clock());const handler=registry.get([s.actor,s.session,s.generation,s.role].join(':'));need(handler);return await handler(req)}catch{return closed()}
  }});
 }catch{return closedAdapter()}
}
