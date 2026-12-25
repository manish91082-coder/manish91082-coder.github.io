/** Candidate server assembly, never mounted. Current rich artifact binder and
 * Neon managed cookie session are the same reviewed components. Core rate
 * scope and deployment/profile binding require separate independent review;
 * existing payment rate scopes must not be silently reused. */
import {createRichReviewedHostBinding} from '../review-rich-artifact-binder/rich-reviewed-host-binding.mjs';
import {createNeonCommercialAuth} from '../../neon-auth.mjs';
import {createProtectedTestCore} from './core-test-assembly.mjs';
import {LIMITS,within} from '../bounds.mjs';
import {createPinnedTestCoreConnect} from './pinned-test-driver.mjs';
const closed=()=>async()=>new Response(JSON.stringify({code:'TEST_ASSEMBLY_CLOSED'}),{status:503,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store'}});
const need=x=>{if(!x)throw Error('CLOSED')};
const SOURCE='9a8b83769c7b2040bcc2af29f41da68c66013416',SHA=/^[a-f0-9]{64}$/;
export async function composeReviewedVillageCityCore({enabled=false,host,profile,profileSha,backendAdmission,rateAdmission,authConfig,driver,proofKeys}={}){
 try{
  need(enabled===true&&profile?.source_sha===SOURCE&&profile.mode==='test'&&SHA.test(profileSha||'')&&host?.scope?.sourceSha===SOURCE&&host.scope.origin===profile.origin&&host.scope.deploymentId===profile.deployment_id&&host.scope.mode==='test'&&host.observedOrigin===profile.origin&&host.observedDeploymentId===profile.deployment_id);
  // A separately reviewed backend/host isolation admission must bind the exact
  // profile, source, deployed archive and artifact. Binder scope does not
  // independently attest the provider archive or DB backend identity.
  const scope=Object.freeze({sourceSha:SOURCE,origin:profile.origin,deploymentId:profile.deployment_id,archiveSha256:profile.archive_sha256,profileSha}),artifactDigest=host.scope.artifactManifestSha256;need(SHA.test(artifactDigest));
  need(backendAdmission?.enabled===true&&typeof backendAdmission.verify==='function'&&await within(Promise.resolve().then(()=>backendAdmission.verify(scope,artifactDigest)),LIMITS.statement)===true);
  need(rateAdmission?.enabled===true&&rateAdmission.mode==='test'&&rateAdmission.profileSha===profileSha&&SHA.test(rateAdmission.reviewSha256||'')&&typeof rateAdmission.consumeGlobal==='function'&&typeof rateAdmission.consumeActor==='function');
  const hostBinding=await within(createRichReviewedHostBinding({...host,enabled:true}),15000);need(hostBinding.enabled===true);
  need(authConfig?.allowedOrigin===profile.origin&&authConfig.baseUrl===profile.auth_base&&authConfig.issuer===profile.auth_issuer&&authConfig.audience===profile.auth_audience&&typeof authConfig.fetchImpl==='function');
  const auth=createNeonCommercialAuth(authConfig),connect=createPinnedTestCoreConnect({...driver,enabled:true,profile,profileSha});
  const current=async()=>await hostBinding.verify()===true&&await within(Promise.resolve().then(()=>backendAdmission.verify(scope,artifactDigest)),LIMITS.statement)===true;
  const hostAdmission={enabled:true,admit:async req=>await hostBinding.admit(req)===true&&await current(),verify:current};
  // These are independently committed TEST-only core rate controls. Do not
  // inject the existing buyer_payment/auth scopes or a permissive callback.
  return createProtectedTestCore({enabled:true,profile,profileSha,proofKeys,connect,hostAdmission,hostScope:scope,currentSession:auth.currentSession,limitGlobal:()=>rateAdmission.consumeGlobal('test_core_global'),limitActor:actor=>rateAdmission.consumeActor('test_core_actor',actor)});
 }catch{return closed()}
}
