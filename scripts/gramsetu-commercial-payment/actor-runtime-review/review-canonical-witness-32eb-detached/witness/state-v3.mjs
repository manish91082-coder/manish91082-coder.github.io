import {need,exact,H,N,digest} from './broker-contract.mjs';
export const D='GS-INDEPENDENT-STATE-WITNESS-LOCAL-V3';
export const KINDS=['PACKET','PLATFORM','ENROLLMENT','PAYMENT','PORT'];
export const roles=['broker','tech','operations'];
const uint=x=>Number.isSafeInteger(x)&&x>=0;
const h=x=>typeof x==='string'&&H.test(x);
export const initial=()=>({generation:1,sequence:0,revision:1,enabled:false,admitted:0,attempts:[],prepares:[],grants:[],signed:[]});
export const seal=s=>({generation:s.generation,sequence:s.sequence,revision:s.revision,enabled:s.enabled,stateSha256:digest(s)});
export const same=(a,b)=>digest(a)===digest(b);
const marker=(s)=>({generation:s.generation,revision:s.revision});
const matching=(a,s)=>a.generation===s.generation&&a.revision===s.revision;
const proofKeys=['kind','attemptId','purpose','inputSha256','receiptSha256','nonceSha256','grantSha256','window','expiresAtMs'];
export function delta(s,caller,o,nowMs,cap,rate){
 const window=Math.floor(nowMs/60000)*60000;
 need(s?.enabled&&s.admitted<cap&&roles.includes(caller)&&exact(o,proofKeys)&&N.test(o.attemptId)&&KINDS.includes(o.purpose)&&h(o.inputSha256)&&h(o.receiptSha256)&&h(o.nonceSha256)&&uint(o.expiresAtMs)&&o.expiresAtMs>nowMs&&o.expiresAtMs-nowMs<=30000);
 const next=structuredClone(s);
 if(o.kind==='ATTEMPT'){
  need(o.grantSha256===null&&uint(o.window)&&o.window===window&&o.window%60000===0&&!s.attempts.some(a=>a.id===o.attemptId));
  need(s.attempts.filter(a=>a.caller===caller&&a.window===window).length<rate);
  next.attempts.push({id:o.attemptId,caller,purpose:o.purpose,inputSha256:o.inputSha256,receiptSha256:o.receiptSha256,nonceSha256:o.nonceSha256,expiresAtMs:o.expiresAtMs,window,...marker(s),used:false});
 }else{
  need(o.window===null);
  const a=next.attempts.find(a=>a.id===o.attemptId);
  need(a&&!a.used&&a.caller===caller&&matching(a,s)&&a.window===window&&['purpose','inputSha256','receiptSha256','nonceSha256','expiresAtMs'].every(k=>a[k]===o[k]));
  if(o.kind==='PREPARE'){
   need(caller==='broker'&&(o.grantSha256===null||h(o.grantSha256))&&!s.prepares.some(p=>p.nonceSha256===o.nonceSha256)&&(!o.grantSha256||!s.grants.includes(o.grantSha256)));
   next.prepares.push({purpose:o.purpose,inputSha256:o.inputSha256,receiptSha256:o.receiptSha256,nonceSha256:o.nonceSha256,expiresAtMs:o.expiresAtMs,...marker(s)});
   if(o.grantSha256)next.grants.push(o.grantSha256)
  }else{
   need(o.kind==='SIGNER_USE'&&caller!=='broker'&&o.grantSha256===null);
   const p=s.prepares.find(p=>p.nonceSha256===o.nonceSha256);
   need(p&&matching(p,s)&&['purpose','inputSha256','receiptSha256','expiresAtMs'].every(k=>p[k]===o[k])&&!s.signed.some(x=>x.role===caller&&x.nonceSha256===o.nonceSha256));
   next.signed.push({role:caller,nonceSha256:o.nonceSha256,...marker(s)})
  }
  a.used=true
 }
 next.sequence++;next.admitted++;return next
}
export function controlDelta(s,o,cap){
 need(exact(o,['action','generation','revision'])&&uint(o.generation)&&uint(o.revision));
 if(o.action==='GENESIS'){need(!s&&o.generation===1&&o.revision===1);return initial()}
 need(s&&o.revision===s.revision+1);
 const next=structuredClone(s);
 if(o.action==='REVOKE'){need(s.enabled&&o.generation===s.generation);next.enabled=false}
 else{
  need(s.admitted<cap&&!s.enabled);
  if(o.action==='INSTALL'){need(o.generation===s.generation);next.enabled=true}
  else{need(o.action==='ROTATE'&&o.generation===s.generation+1);next.generation=o.generation}
  next.admitted++;
 }
 next.sequence++;next.revision=o.revision;return next
}
