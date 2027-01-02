import {digest,need,exact} from './witness/broker-contract.mjs';
export function createExactEffectAdapter({primary,authority,store,snapshot,grant,intent,finalAck,clock=Date.now,beforeMaterialize=async()=>{}}){
 const expected=['profileSha','actor','sessionSha','lane','operation','resourceKind','resourceId','argsSha','offerScopeId'];
 need(snapshot.mode==='test'&&snapshot.identity.deploymentId.startsWith('dpl_LOCAL')&&snapshot.identity.sourceSha==='32eb5ea742fea20f67d64b7e671113a88f49d222'&&exact(intent,expected)&&snapshot.enrollment.preissuedGrants.length===1&&digest(snapshot.enrollment.preissuedGrants[0])===digest(grant)&&expected.every(k=>grant[k]===intent[k]));
 let closed=false,record=null;
 const acknowledge=async(action,r)=>{const x=await finalAck(action,r.command,r.nonce);need(x.status==='ACKNOWLEDGED'&&x.effectId===r.command.transitionId&&x.commandSha256===digest(r.command)&&x.receiptSha256===r.command.operation.receiptSha256);const current=await authority.current();need(current.epoch===r.command.epoch&&current.lease===r.command.lease&&current.active===null&&digest(current.seal)===digest(r.command.after));return {status:'ACKNOWLEDGED_SYNTHETIC_EFFECT',effectId:x.effectId,bodyDigest:x.receiptSha256}};
 return Object.freeze({dispatch:async({nonce,attemptId})=>{
  need(!closed&&record===null&&/^[a-f0-9]{48}$/.test(nonce)&&/^[a-f0-9]{48}$/.test(attemptId));const t=clock(),expiresAtMs=Math.min(snapshot.validUntilMs,grant.validUntilMs,t+10000),input={reviewSha256:snapshot.enrollment.reviewSha256,nonce,purpose:'PREISSUED_GRANT',inputSha256:digest(intent),input:intent};
  const receipt={version:'GS_VERCEL_ENROLLMENT_HOST_OBSERVATION_V1',mode:'test',reviewSha256:input.reviewSha256,nonce,purpose:input.purpose,inputSha256:input.inputSha256,result:grant,observedAtMs:t,validUntilMs:expiresAtMs},attempt={kind:'ATTEMPT',attemptId,purpose:'ENROLLMENT',inputSha256:digest(input),receiptSha256:digest(receipt),nonceSha256:digest(nonce),grantSha256:null,window:Math.floor(t/60000)*60000,expiresAtMs};
  try{await primary.assertCurrent();await primary.mutate('broker',attempt);const before=await authority.current(),operation={...attempt,kind:'PREPARE',window:null,grantSha256:digest(grant.grantId)},prep=await primary.mutate('broker',operation);need(prep.status==='COMMITTED');
   const command={transitionId:prep.transitionId,before:before.seal,after:prep.seal,operation,epoch:before.epoch,lease:before.lease,signatures:null};need(digest(command)===prep.transitionSha256);record={command,nonce};
   await primary.assertCurrent();await beforeMaterialize(); // deterministic local fault injection boundary; never production.
   const effect={effectId:command.transitionId,epoch:command.epoch,leaseSha256:digest(command.lease),commandSha256:digest(command),inputSha256:operation.inputSha256,receiptSha256:operation.receiptSha256,grantSha256:operation.grantSha256,command};
   const result=store.prepareWitnessedSyntheticGrant(input,expiresAtMs,effect);need(result.bodyDigest===operation.receiptSha256&&store.readback('ENROLLMENT',nonce,result.bodyDigest));
   // Never deliver canonical receipt/body. Only independently acknowledged metadata.
   return await acknowledge('ACK',record)
  }catch(e){closed=true;throw e}
 },readback:async effectId=>{const r=store.readWitnessedSyntheticEffect(effectId);return acknowledge('READ_ACK',r)},pendingEvidence:()=>record?structuredClone(record):null})
}
