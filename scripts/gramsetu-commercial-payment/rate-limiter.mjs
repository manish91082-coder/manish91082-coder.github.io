import {createHmac} from 'node:crypto';
const shared=new Set(['buyer_auth','webhook_ingress','auth_signin_global','auth_otp_global','auth_session_global','auth_logout_global','public_media_global','private_evidence_ingress']);
const subjects=new Set(['buyer_payment','webhook_verified','auth_signin_subject','auth_otp_subject','private_evidence_actor']);
export function createCommercialRateLimiter({runCommitted,hashSecret}={}){
 if(typeof runCommitted!=='function'||typeof hashSecret!=='string'||Buffer.byteLength(hashSecret)<32)throw Error('commercial_rate_config_invalid');
 return async({scope,subject}={})=>{
  try{
   if(!(shared.has(scope)||subjects.has(scope))||typeof subject!=='string'||subject.length<1||subject.length>254)return {allowed:false};
   if(shared.has(scope)&&subject!=='shared')return {allowed:false};
   if(['buyer_payment','private_evidence_actor'].includes(scope)&&!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(subject))return {allowed:false};
   if(scope==='webhook_verified'&&!/^acc_[A-Za-z0-9]{1,100}$/.test(subject))return {allowed:false};
   const key=shared.has(scope)?'shared':createHmac('sha256',hashSecret).update(scope+'\x00'+subject.toLowerCase()).digest('hex');
   const r=await runCommitted('SELECT gramsetu_runtime_security.consume($1::text,$2::text) AS value',[scope,key]);
   return {allowed:r?.rows?.length===1&&r.rows[0].value===true};
  }catch(_){return {allowed:false};}
 };
}
