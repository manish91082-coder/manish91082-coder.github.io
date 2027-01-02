/** Synthetic one-operation integration only, no canonical HTTP/broker mutation exposure. */
import {digest,need,exact} from './witness/broker-contract.mjs';
export function createExactSyntheticGrantAdapter({primary,store,snapshot,grant,intent,clock=Date.now}){
 // Not a general RPC adapter: only one canonical preissued synthetic grant and exact snapshot.
 const expectedIntentKeys=['profileSha','actor','sessionSha','lane','operation','resourceKind','resourceId','argsSha','offerScopeId'];
 need(snapshot.mode==='test'&&snapshot.identity.deploymentId.startsWith('dpl_LOCAL')&&snapshot.identity.sourceSha==='32eb5ea742fea20f67d64b7e671113a88f49d222'&&exact(intent,expectedIntentKeys)&&snapshot.enrollment.preissuedGrants.length===1&&digest(snapshot.enrollment.preissuedGrants[0])===digest(grant)&&expectedIntentKeys.every(k=>grant[k]===intent[k]));
 let closed=false;
 return Object.freeze({dispatch:async({nonce,attemptId})=>{
  need(!closed&&/^[a-f0-9]{48}$/.test(nonce)&&/^[a-f0-9]{48}$/.test(attemptId));const t=clock(),expiresAtMs=Math.min(snapshot.validUntilMs,grant.validUntilMs,t+10000);
  const input={reviewSha256:snapshot.enrollment.reviewSha256,nonce,purpose:'PREISSUED_GRANT',inputSha256:digest(intent),input:intent};
  // Canonical observation expiry includes reviewed packet/platform/etc windows, all > token expiry in this fixture.
  const receipt={version:'GS_VERCEL_ENROLLMENT_HOST_OBSERVATION_V1',mode:'test',reviewSha256:input.reviewSha256,nonce,purpose:input.purpose,inputSha256:input.inputSha256,result:grant,observedAtMs:t,validUntilMs:expiresAtMs};
  const attempt={kind:'ATTEMPT',attemptId,purpose:'ENROLLMENT',inputSha256:digest(input),receiptSha256:digest(receipt),nonceSha256:digest(nonce),grantSha256:null,window:Math.floor(t/60000)*60000,expiresAtMs};
  try{await primary.assertCurrent();await primary.mutate('broker',attempt);const prep=await primary.mutate('broker',{...attempt,kind:'PREPARE',window:null,grantSha256:digest(grant.grantId)});need(prep.status==='COMMITTED');await primary.assertCurrent();
   // The exact synchronous canonical operation. No generic callback or dispatch.
   // Local fixture has one caller. Production cutoff/SQL commit race remains CLOSED.
   const result=store.prepare('ENROLLMENT',input,expiresAtMs);need(result.bodyDigest===digest(receipt)&&store.readback('ENROLLMENT',nonce,result.bodyDigest));await primary.assertCurrent();
   return {status:'LOCAL_CANONICAL_GRANT_COMMITTED',bodyDigest:result.bodyDigest};
  }catch(e){closed=true;throw e}
 }})
}
