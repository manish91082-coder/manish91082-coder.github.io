import {CITY_COMMERCIAL_BUILD} from './city-commercial-build.js';
const HEX=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HOME_RPC=new Set(['list_my_city_commercial_home_work', 'list_my_city_commercial_home_checkout_options', 'list_my_city_commercial_home_address_reviews', 'confirm_my_city_commercial_home_address', 'read_my_city_commercial_home_quote', 'submit_my_city_commercial_home_checkout', 'accept_city_commercial_home_order', 'cancel_my_city_commercial_home_unpaid', 'pack_city_commercial_home', 'offer_city_commercial_home_dispatch', 'accept_city_commercial_home_custody', 'read_my_city_commercial_home_destination', 'handover_city_commercial_home']);
const SUPPORT_RPC=new Set(['open_my_city_commercial_support', 'list_my_city_commercial_support', 'read_my_city_commercial_support_case', 'list_city_commercial_support_assignees', 'act_my_city_commercial_support']);
const DOCUMENT_RPC=new Set(["list_my_city_commercial_membership_documents","issue_my_city_commercial_membership_document","read_my_city_commercial_membership_document"]);
const POS_RPC=new Set(["confirm_city_commercial_pos_test_reconciliation","list_my_city_commercial_pos_test_work"]);
const HOME_RETURN_RPC=new Set(["apply_my_city_commercial_home_return_packet","list_my_city_commercial_home_return_work","request_my_city_commercial_home_return"]);
const CENTER_CASH_RPC=new Set(['list_my_city_commercial_center_cash_work','choose_my_city_commercial_center_cash','apply_my_city_commercial_center_cash_packet','read_my_city_commercial_center_cash_liability_receipt']);
const INTAKE_RPC=new Set(['create_my_city_commercial_evidence_upload_intent','list_my_city_commercial_evidence_uploads']);
const DISCLOSURE_PUBLIC_RPC=new Set(['read_city_commercial_public_entity','read_city_commercial_public_offer_disclosure']);
const DISCLOSURE_CASE_RPC=new Set(['read_my_city_commercial_complaint_copy','acknowledge_city_commercial_grievance']);
const GUEST_RPC=new Set(['list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers','list_city_commercial_offer_media',...DISCLOSURE_PUBLIC_RPC]);
const EXTERNAL_FISCAL_RPC=new Set(['read_my_city_external_fiscal_document']);
const FISCAL_QA_RPC=new Set(['read_my_city_commercial_fiscal_qa_draft']);
const RECEIPT_RPC=new Set(['list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt']);
const ENROLLMENT_REVIEW_RPC=new Set(['list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review']);
const RPC=new Set([...EXTERNAL_FISCAL_RPC,...FISCAL_QA_RPC,...RECEIPT_RPC,...ENROLLMENT_REVIEW_RPC,...DISCLOSURE_PUBLIC_RPC,...DISCLOSURE_CASE_RPC,...HOME_RPC,...SUPPORT_RPC,...DOCUMENT_RPC,...POS_RPC,...HOME_RETURN_RPC,...CENTER_CASH_RPC,...INTAKE_RPC,'read_city_commercial_ops_health','read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers','list_city_commercial_offer_media','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','submit_my_city_commercial_pickup_batch','read_my_city_commercial_pickup_batch','list_my_city_commercial_orders','reissue_my_city_commercial_pickup_proof','request_my_city_commercial_cancel','read_my_city_commercial_cancel','list_my_city_commercial_operations_work','accept_city_commercial_pickup_order','pack_city_commercial_pickup','handover_city_commercial_pickup','list_my_city_commercial_return_work','read_my_city_commercial_return','request_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return','read_city_commercial_catalogue_policy','submit_city_commercial_catalogue_draft','confirm_city_commercial_catalogue_producer','review_city_commercial_catalogue','publish_city_commercial_catalogue','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_context','read_my_city_commercial_catalogue_permissions','read_city_commercial_catalogue_review_evidence','list_my_city_commercial_stock_dashboard','dispatch_city_inventory_custody','receive_city_inventory_custody','submit_city_commercial_delivery_enrollment','read_my_city_commercial_delivery_status','read_my_city_commercial_cancel_refund','list_my_city_commercial_settlement_packets','prepare_my_city_commercial_settlement_packet','confirm_my_city_commercial_settlement_packet']);
const config=CITY_COMMERCIAL_BUILD;
// Explicit temporary TEST checkout transport; do not widen the server contract here.
const SERVER_GUEST=new Set(['list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers']);
const SERVER_PRIVATE=new Set(['read_my_city_commercial_enrollments','list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','read_my_city_commercial_cancel','request_my_city_commercial_cancel','list_my_city_commercial_operations_work','accept_city_commercial_pickup_order']);
const SERVER_DISABLED_FLAGS=['publicMediaEnabled','batchBagEnabled','homeTestEnabled','supportEnabled','membershipDocumentsEnabled','posTestReviewEnabled','homeAftercareTestEnabled','centerCashTestEnabled','privateEvidenceIntakeEnabled','opsHealthEnabled','catalogueImportEnabled','externalFiscalEnabled','fiscalQaEnabled','customerReceiptsEnabled','enrollmentReviewEnabled','privateEvidenceEnabled','pickupReauthEnabled','passwordResetEnabled'];
const serverMode=()=>config?.rpcMode==='same_origin_server';
let observedServerActor=null,serverActorEpoch=0,serverSessionSerial=0;
function rememberServerActor(id){if(observedServerActor!==id){observedServerActor=id;serverActorEpoch++;}}
function invalidateServerActor(){serverSessionSerial++;rememberServerActor(null);}
const exactOrigin=v=>{try{const u=new URL(v);return u.protocol==='https:'&&u.origin===v&&!u.username&&!u.password;}catch{return false;}};
const endpoint=(v,kind)=>{try{const u=new URL(v);return Boolean(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&new RegExp('^/[a-z0-9_-]+/'+kind+'$').test(u.pathname)&&u.hostname.endsWith('.neon.tech'));}catch{return false;}};
export function cityCommercialBuildDeclared(){return config!==null;}
export function cityCommercialBuildEnabled(){
 const common=Boolean(config&&config.enabled===true&&exactOrigin(config.origin)&&location.origin===config.origin&&location.pathname==='/gramsetu/marketplace/'&&SHA.test(config.sourceSha));
 if(!common)return false;
 // Server transport must be explicitly TEST-only and may not activate any
 // unsupported browser feature. Unknown mode never falls back to Data API.
 if(Object.hasOwn(config,'rpcMode'))return serverMode()&&config.mode==='test'&&config.authMode==='same_origin'&&config.authUrl===config.origin+'/api/gramsetu/auth'&&config.enrollment==='managed'&&config.paymentEnabled===false&&SERVER_DISABLED_FLAGS.every(k=>!Object.hasOwn(config,k)||config[k]===false);
 return Boolean(['test','live'].includes(config.mode)&&(config.enrollment==='managed'||config.authMode==='same_origin'&&config.enrollment==='email_verified')&&endpoint(config.dataApiUrl,'rest/v1')&&(config.authMode==='direct'&&endpoint(config.authUrl,'auth')||config.authMode==='same_origin'&&config.authUrl===config.origin+'/api/gramsetu/auth'&&endpoint(config.anonymousAuthUrl,'auth')));
}
export function getCityCommercialMode(){return cityCommercialBuildEnabled()?config.mode:null;}
let clientPromise;
async function client(){
 if(!cityCommercialBuildEnabled()||serverMode())throw Error('COMMERCIAL_BUILD_DISABLED');
 if(!clientPromise)clientPromise=import('./neon-browser-sdk-0.10.3.mjs').then(({createClient})=>createClient({auth:{url:config.authMode==='same_origin'?config.anonymousAuthUrl:config.authUrl,allowAnonymous:true},dataApi:{url:config.dataApiUrl,options:{db:{schema:'marketplace'}}}})).catch(()=>{clientPromise=null;throw Error('COMMERCIAL_AUTH_UNAVAILABLE');});
 return clientPromise;
}
function data(result){if(!result||result.error)throw Error('COMMERCIAL_REQUEST_UNAVAILABLE');return result.data;}
const exactObject=(v,keys)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)));
function exactServerResponse(r,url){if(r.redirected||r.url!==url||new URL(url).origin!==location.origin)throw Error('COMMERCIAL_REQUEST_UNAVAILABLE');}
async function boundedServerJson(r,limit){
 const type=r.headers.get('content-type'),rawLen=r.headers.get('content-length');
 if(!/^application\/json(?:\s*;|$)/i.test(type||'')||(rawLen!==null&&(!/^\d+$/.test(rawLen)||Number(rawLen)>limit))||!r.body)throw Error('COMMERCIAL_RESPONSE_INVALID');
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||n+value.byteLength>limit){await reader.cancel();throw Error('COMMERCIAL_RESPONSE_INVALID');}chunks.push(value);n+=value.byteLength;}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.byteLength;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw Error('COMMERCIAL_RESPONSE_INVALID');}
}
function serverBody(args){
 const plain=v=>Boolean(v&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null));
 if(!plain(args)||Object.keys(args).some(k=>!/^p_[a-z0-9_]+$/.test(k)))throw Error('COMMERCIAL_RPC_BODY_INVALID');
 const seen=new Set();let nodes=0;
 function check(v,depth=0){if(++nodes>4096||depth>12)throw Error('COMMERCIAL_RPC_BODY_INVALID');
  if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return;
  if(typeof v!=='object'||(!plain(v)&&!Array.isArray(v))||seen.has(v))throw Error('COMMERCIAL_RPC_BODY_INVALID');
  seen.add(v);
  if(Array.isArray(v)){if(Object.keys(v).length!==v.length||Object.keys(v).some((k,i)=>k!==String(i)))throw Error('COMMERCIAL_RPC_BODY_INVALID');for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,'value'))throw Error('COMMERCIAL_RPC_BODY_INVALID');check(d.value,depth+1);}}
  else{for(const k of Reflect.ownKeys(v)){const d=Object.getOwnPropertyDescriptor(v,k);if(typeof k!=='string'||['__proto__','constructor','prototype','toJSON'].includes(k)||!d.enumerable||!Object.hasOwn(d,'value'))throw Error('COMMERCIAL_RPC_BODY_INVALID');check(d.value,depth+1);}}
  seen.delete(v);
 }
 check(args);const body=JSON.stringify(args);if(new TextEncoder().encode(body).byteLength>16384)throw Error('COMMERCIAL_RPC_BODY_INVALID');return body;
}

async function authPost(path,body={},allowAnonymous=false){
 if(!cityCommercialBuildEnabled()||config.authMode!=='same_origin'||!['signin','session','logout','signup','verify-email/send','verify-email','reset/send','reset/confirm','pickup-reauth'].includes(path))throw Error('COMMERCIAL_AUTH_DISABLED');
 const url=config.authUrl+'/'+path;
 if(serverMode()&&!['signin','session','logout'].includes(path))throw Error('COMMERCIAL_AUTH_DISABLED');
 const r=await fetch(url,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json'},...(serverMode()?{mode:'same-origin'}:{}),body:JSON.stringify(body)});
 if(serverMode())exactServerResponse(r,url);
 if(allowAnonymous&&(serverMode()?r.status===401:[401,403].includes(r.status)))return null;
 if(!r.ok)throw Error('COMMERCIAL_AUTH_UNAVAILABLE');
 if(r.status===204){if(serverMode()&&path!=='logout')throw Error('COMMERCIAL_AUTH_UNAVAILABLE');return null;}
 if(!serverMode())return r.json();
 const value=await boundedServerJson(r,4096);
 if(path==='signin'&&(!exactObject(value,['signedIn'])||value.signedIn!==true)||path==='logout'&&(!exactObject(value,['signedOut'])||value.signedOut!==true))throw Error('COMMERCIAL_AUTH_UNAVAILABLE');
 return value;
}
// Audience is UX only, never authorization. The protected host's exact
// session route distinguishes approved anonymous review from issued-account
// access; URL/hash, query strings and local storage cannot select this mode.
export async function detectCityReviewAudience(){
 if(!serverMode())return 'normal';
 if(!cityCommercialBuildEnabled())return 'unavailable';
 const url=config.authUrl+'/session',abort=new AbortController(),timer=setTimeout(()=>abort.abort(),3500);try{
  const r=await fetch(url,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',mode:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',signal:abort.signal});
  exactServerResponse(r,url);const v=await boundedServerJson(r,4096);
  if(r.status===401&&!r.headers.has('www-authenticate')&&exactObject(v,['code'])&&v.code==='CONTROLLED_TEST_ACCOUNT_REQUIRED')return 'public';
  if(r.status===401&&(exactObject(v,['error'])&&v.error==='authentication_required'||exactObject(v,['code'])&&v.code==='AUTH_REQUIRED'))return 'protected';
  if(r.status===200&&exactObject(v,['userId','expiresAtMs'])&&UUID.test(v.userId||'')&&Number.isFinite(v.expiresAtMs)&&v.expiresAtMs>Date.now())return 'protected';
 }catch{}finally{clearTimeout(timer);}
 return 'unavailable'; // no login/checkout controls during unknown state
}
async function rawSession(){
 if(config.authMode==='same_origin'){
  const r=await authPost('session',{},true);
  if(!r)return null;
  if(serverMode()){
   if(!exactObject(r,['userId','expiresAtMs'])||!UUID.test(r.userId||'')||!Number.isFinite(r.expiresAtMs)||r.expiresAtMs<=Date.now())throw Error('COMMERCIAL_SESSION_INVALID');
   return {user:{id:r.userId}};
  }
  if(!UUID.test(r.userId||'')||typeof r.accessToken!=='string'||r.accessToken.length>8192||!Number.isFinite(r.expiresAtMs)||r.expiresAtMs<=Date.now())throw Error('COMMERCIAL_SESSION_INVALID');
  return {user:{id:r.userId},session:{token:r.accessToken}};
 }
 const r=data(await (await client()).auth.getSession({query:{disableCookieCache:true},fetchOptions:{headers:{'X-Force-Fetch':'true'},cache:'no-store'}}));
 return UUID.test(r?.user?.id||'')&&r?.session?r:null;
}
export async function getSession(){
 if(!serverMode()){const r=await rawSession();return r?{user:{id:r.user.id}}:null;}
 const serial=++serverSessionSerial;
 try{const r=await rawSession(),id=r?.user?.id??null;if(serial===serverSessionSerial)rememberServerActor(id);else if(id!==observedServerActor)throw Error('COMMERCIAL_SESSION_CHANGED');return r?{user:{id}}:null;}
 catch(e){if(serial===serverSessionSerial)invalidateServerActor();throw e;}
}
export async function signIn(email,password){if(typeof email!=='string'||email.length>254||typeof password!=='string'||password.length>512)throw Error('COMMERCIAL_LOGIN_INVALID');if(serverMode())invalidateServerActor();if(config.authMode==='same_origin')await authPost('signin',{email:email.trim(),password});else data(await(await client()).auth.signIn.email({email:email.trim(),password}));return getSession();}
export async function signOut(){if(serverMode())invalidateServerActor();if(config.authMode==='same_origin')await authPost('logout');else data(await(await client()).auth.signOut());}
export function signupEnabled(){return cityCommercialBuildEnabled()&&config.authMode==='same_origin'&&config.enrollment==='email_verified';}
export function passwordResetEnabled(){return cityCommercialBuildEnabled()&&config.authMode==='same_origin'&&config.passwordResetEnabled===true;}
export async function signUp(email,password,name){if(!signupEnabled()||password.length<12||password.length>128||name.trim().length<2||name.length>120)throw Error('COMMERCIAL_SIGNUP_DISABLED');return authPost('signup',{email,password,name});}
export async function verifyEmail(email,otp){if(!signupEnabled()||!/^\d{6}$/.test(otp))throw Error('COMMERCIAL_VERIFICATION_CLOSED');const r=await authPost('verify-email',{email,otp});if(r?.verified!==true)throw Error('COMMERCIAL_VERIFICATION_UNCONFIRMED');}
export async function resendVerification(email){if(!signupEnabled())throw Error('COMMERCIAL_VERIFICATION_CLOSED');return authPost('verify-email/send',{email});}
export async function requestPasswordReset(email){if(!passwordResetEnabled())throw Error('COMMERCIAL_RECOVERY_CLOSED');return authPost('reset/send',{email});}
export async function confirmPasswordReset(email,otp,password){if(!passwordResetEnabled()||!/^\d{6}$/.test(otp)||password.length<12||password.length>128)throw Error('COMMERCIAL_RECOVERY_CLOSED');const r=await authPost('reset/confirm',{email,otp,password});if(r?.reset!==true)throw Error('COMMERCIAL_RECOVERY_UNCONFIRMED');}

async function sameOriginServerRpc(name,args){
 const guest=SERVER_GUEST.has(name);
 if(!guest&&!SERVER_PRIVATE.has(name))throw Error('COMMERCIAL_RPC_DENIED');
 const body=serverBody(args),headers={'Content-Type':'application/json'};
 // Never put an arbitrary operation or unsupported mutation on the canary.
 if(name==='list_my_city_commercial_operations_work'&&args.p_operation!=='ACCEPT')throw Error('COMMERCIAL_RPC_DENIED');
 const actor=guest?null:observedServerActor,epoch=serverActorEpoch;
 async function checkActor(){
  if(!actor||epoch!==serverActorEpoch||actor!==observedServerActor)throw Error('COMMERCIAL_LOGIN_REQUIRED');
  let now;try{now=await rawSession();}catch(e){if(epoch===serverActorEpoch)invalidateServerActor();throw e;}
  if(now?.user?.id!==actor||epoch!==serverActorEpoch||actor!==observedServerActor){if(epoch===serverActorEpoch)invalidateServerActor();throw Error('COMMERCIAL_SESSION_CHANGED');}
 }
 if(!guest){await checkActor();headers['X-GramSetu-Expected-Actor']=actor;}
 const url=config.origin+'/api/gramsetu/rpc/'+(guest?'guest':'private')+'/'+name;
 const q=await fetch(url,{method:'POST',mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',headers,body});
 exactServerResponse(q,url);
 if(!q.ok){if(!guest&&[401,403].includes(q.status)&&epoch===serverActorEpoch)invalidateServerActor();throw Error('COMMERCIAL_REQUEST_UNAVAILABLE');}
 const answer=await boundedServerJson(q,65536);
 if(!exactObject(answer,['value']))throw Error('COMMERCIAL_RESPONSE_INVALID');
 if(!guest)await checkActor();
 return answer.value;
}
export async function callRpc(name,args={}){
 if(!RPC.has(name)||!cityCommercialBuildEnabled()||(EXTERNAL_FISCAL_RPC.has(name)&&(config.externalFiscalEnabled!==true||config.customerReceiptsEnabled!==true||config.mode!=='live'))||(FISCAL_QA_RPC.has(name)&&(config.fiscalQaEnabled!==true||config.customerReceiptsEnabled!==true||config.mode!=='test'))||(RECEIPT_RPC.has(name)&&config.customerReceiptsEnabled!==true)||(ENROLLMENT_REVIEW_RPC.has(name)&&config.enrollmentReviewEnabled!==true)||(HOME_RPC.has(name)&&(config.homeTestEnabled!==true||config.mode!=='test'))||(SUPPORT_RPC.has(name)&&config.supportEnabled!==true)||(DISCLOSURE_PUBLIC_RPC.has(name)&&config.mode!=='live')||(DISCLOSURE_CASE_RPC.has(name)&&(config.mode!=='live'||config.supportEnabled!==true))||(DOCUMENT_RPC.has(name)&&config.membershipDocumentsEnabled!==true)||(POS_RPC.has(name)&&(config.posTestReviewEnabled!==true||config.mode!=='test'))||(HOME_RETURN_RPC.has(name)&&(config.homeTestEnabled!==true||config.homeAftercareTestEnabled!==true||config.mode!=='test'))||(CENTER_CASH_RPC.has(name)&&(config.centerCashTestEnabled!==true||config.mode!=='test'))||(INTAKE_RPC.has(name)&&(config.privateEvidenceIntakeEnabled!==true||config.authMode!=='same_origin'))||(name==='read_city_commercial_ops_health'&&config.opsHealthEnabled!==true)||(name==='list_city_commercial_offer_media'&&config.publicMediaEnabled!==true)||(['submit_my_city_commercial_pickup_batch','read_my_city_commercial_pickup_batch'].includes(name)&&config.batchBagEnabled!==true))throw Error('COMMERCIAL_RPC_DENIED');
 if(serverMode())return sameOriginServerRpc(name,args);
 if(config.authMode==='same_origin'){
  const r=await rawSession();
  if(!r){if(!GUEST_RPC.has(name))throw Error('COMMERCIAL_LOGIN_REQUIRED');return data(await(await client()).rpc(name,args));}
  const q=await fetch(config.dataApiUrl+'/rpc/'+name,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+r.session.token,'Content-Type':'application/json','Accept-Profile':'marketplace','Content-Profile':'marketplace'},body:JSON.stringify(args)});
  if(!q.ok)throw Error('COMMERCIAL_REQUEST_UNAVAILABLE');return q.json();
 }
 if(!GUEST_RPC.has(name)&&!await getSession())throw Error('COMMERCIAL_LOGIN_REQUIRED');
 return data(await(await client()).rpc(name,args));
}
async function approvedText(hash){
 if(!cityCommercialBuildEnabled()||typeof hash!=='string'||!HEX.test(hash)||!config.approvedArtifactHashes?.includes(hash))throw Error('COMMERCIAL_ARTIFACT_NOT_APPROVED');
 // Only the exact reviewed local artifact route. Same-origin credentials
 // preserve a protected host session/HTTP authentication; never forward them
 // to a different origin or through a redirect.
 const url=new URL('/gramsetu/marketplace/commercial-artifacts/'+hash+'.txt',config.origin);
 if(url.origin!==location.origin||url.origin!==config.origin)throw Error('COMMERCIAL_ARTIFACT_NOT_APPROVED');
 const r=await fetch(url.href,{credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(!r.ok||r.redirected||r.url!==url.href||!r.body)throw Error('COMMERCIAL_ARTIFACT_UNAVAILABLE');
 const length=r.headers.get('content-length'),limit=256000;
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw Error('COMMERCIAL_ARTIFACT_INVALID');
 const reader=r.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||size+value.byteLength>limit){await reader.cancel();throw Error('COMMERCIAL_ARTIFACT_INVALID');}chunks.push(value);size+=value.byteLength;}}finally{reader.releaseLock();}
 if(size===0)throw Error('COMMERCIAL_ARTIFACT_INVALID');
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==hash)throw Error('COMMERCIAL_ARTIFACT_INVALID');
 let txt;try{txt=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch{throw Error('COMMERCIAL_ARTIFACT_INVALID');}
 if(!txt.trim())throw Error('COMMERCIAL_ARTIFACT_INVALID');return txt;
}
async function loadApprovedArtifacts({role,policyId,termsVersion,privacyVersion}){const a=config.enrollmentArtifacts?.[policyId];if(!a||a.role!==role||a.termsVersion!==termsVersion||a.privacyVersion!==privacyVersion)throw Error('COMMERCIAL_ARTIFACT_MISMATCH');return{termsText:await approvedText(a.termsSha),privacyText:await approvedText(a.privacySha)};}
async function loadReviewedEvidence({draftId,manifestId}){if(config.privateEvidenceEnabled!==true||config.authMode!=='same_origin'||!UUID.test(draftId)||!UUID.test(manifestId))throw Error('COMMERCIAL_EVIDENCE_UNAVAILABLE');const r=await rawSession();if(!r?.session?.token)throw Error('COMMERCIAL_LOGIN_REQUIRED');const h=await fetch('/api/gramsetu/evidence/review',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+r.session.token,'Content-Type':'application/json'},body:JSON.stringify({draftId,manifestId})});if(!h.ok)throw Error('COMMERCIAL_EVIDENCE_UNAVAILABLE');const d=await h.json();if(typeof d.mediaBase64!=='string'||d.mediaBase64.length>12e6)throw Error('COMMERCIAL_EVIDENCE_INVALID');return {...d,mediaBytes:Uint8Array.from(atob(d.mediaBase64),c=>c.charCodeAt(0))};}
async function privateEvidenceHeaders(){if(config.privateEvidenceIntakeEnabled!==true||config.authMode!=='same_origin')throw Error('COMMERCIAL_INTAKE_CLOSED');const r=await rawSession();if(!r?.session?.token)throw Error('COMMERCIAL_LOGIN_REQUIRED');return {Authorization:'Bearer '+r.session.token};}
async function loadApprovedDocumentTemplate({documentPolicyId,templateVersion,sha256}){if(config.membershipDocumentsEnabled!==true||!UUID.test(documentPolicyId))throw Error('COMMERCIAL_ARTIFACT_MISMATCH');const a=config.documentArtifacts?.[documentPolicyId];if(a?.templateVersion!==templateVersion||a.sha256!==sha256)throw Error('COMMERCIAL_ARTIFACT_MISMATCH');return approvedText(sha256);}
async function loadApprovedAgreementTerms({policyId,termsVersion,sha256}){if(config.membershipDocumentsEnabled!==true||!UUID.test(policyId))throw Error('COMMERCIAL_ARTIFACT_MISMATCH');const a=config.enrollmentArtifacts?.[policyId];if(a?.termsVersion!==termsVersion||a.termsSha!==sha256)throw Error('COMMERCIAL_ARTIFACT_MISMATCH');return approvedText(sha256);}
async function loadApprovedSupplyTerms({policyId,termsSha256}){const a=config.supplyArtifacts?.[policyId];if(a?.sha256!==termsSha256)throw Error('COMMERCIAL_ARTIFACT_MISMATCH');return approvedText(termsSha256);}
async function loadApprovedOfferTerms({scopeId,revision,sha256}){const a=config.offerArtifacts?.[scopeId];if(a?.revision!==revision||a.sha256!==sha256)throw Error('COMMERCIAL_ARTIFACT_MISMATCH');return approvedText(sha256);}
async function paymentRpc(path,body){if(!cityCommercialBuildEnabled()||config.paymentEnabled!==true||config.authMode!=='same_origin')throw Error('COMMERCIAL_PAYMENT_DISABLED');const r=await rawSession();if(!r?.session?.token)throw Error('COMMERCIAL_LOGIN_REQUIRED');const h=await fetch('/api/gramsetu/payment/'+path,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+r.session.token,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!h.ok)throw Error('COMMERCIAL_PAYMENT_PENDING');return h.json();}
let checkoutPromise;
async function openPaymentCheckout(o){
 if(!cityCommercialBuildEnabled()||config.paymentEnabled!==true||config.authMode!=='same_origin'||o.mode!==config.mode||o.currency!=='INR'||!Number.isSafeInteger(o.amountMinor)||o.amountMinor<100||!/^order_[A-Za-z0-9]+$/.test(o.providerOrderId)||!new RegExp('^rzp_'+config.mode+'_[A-Za-z0-9]+$').test(o.keyId))throw Error('COMMERCIAL_PAYMENT_DISABLED');
 // Load only the provider's fixed checkout script after the buyer chooses payment.
 if(!checkoutPromise)checkoutPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.referrerPolicy='no-referrer';s.src='https://checkout.razorpay.com/v1/checkout.js';s.onload=()=>typeof window.Razorpay==='function'?resolve():reject(Error('PAYMENT_LOAD'));s.onerror=()=>reject(Error('PAYMENT_LOAD'));document.head.append(s);});
 await checkoutPromise;
 return new Promise((resolve,reject)=>{try{new window.Razorpay({key:o.keyId,order_id:o.providerOrderId,amount:o.amountMinor,currency:'INR',name:'GramSetu',handler:r=>resolve({providerPaymentId:r.razorpay_payment_id,providerOrderId:r.razorpay_order_id,signature:r.razorpay_signature}),modal:{ondismiss:()=>resolve(null)}}).open();}catch{reject(Error('PAYMENT_OPEN'));}});
}
export function commercialConfig(){
 if(!cityCommercialBuildEnabled())return null;
 const payment=config.paymentEnabled===true&&config.authMode==='same_origin'?{startPayment:body=>paymentRpc('session',body),openPaymentCheckout,confirmPaymentCheckout:body=>paymentRpc('checkout',body)}:{};
 const recovery=config.pickupReauthEnabled===true&&config.authMode==='same_origin'?{authorizeProofReissue:async(body)=>authPost('pickup-reauth',body)}:{};
 return Object.freeze({enabled:true,mode:config.mode,serverCheckoutOnly:serverMode(),batchBagEnabled:config.batchBagEnabled===true,publicMediaEnabled:config.publicMediaEnabled===true,homeTestEnabled:config.homeTestEnabled===true&&config.mode==='test',supportEnabled:config.supportEnabled===true,membershipDocumentsEnabled:config.membershipDocumentsEnabled===true,posTestReviewEnabled:config.posTestReviewEnabled===true&&config.mode==='test',homeAftercareTestEnabled:config.homeTestEnabled===true&&config.homeAftercareTestEnabled===true&&config.mode==='test',centerCashTestEnabled:config.centerCashTestEnabled===true&&config.mode==='test',privateEvidenceIntakeEnabled:config.privateEvidenceIntakeEnabled===true&&config.authMode==='same_origin',privateEvidenceHeaders,opsHealthEnabled:config.opsHealthEnabled===true,catalogueImportEnabled:config.catalogueImportEnabled===true,externalFiscalEnabled:config.externalFiscalEnabled===true&&config.mode==='live',fiscalQaEnabled:config.fiscalQaEnabled===true&&config.mode==='test',customerReceiptsEnabled:config.customerReceiptsEnabled===true,enrollmentReviewEnabled:config.enrollmentReviewEnabled===true,loadApprovedDocumentTemplate,loadApprovedAgreementTerms,getSession,callRpc,loadApprovedArtifacts,loadApprovedOfferTerms,loadApprovedSupplyTerms,...(config.privateEvidenceEnabled===true?{loadReviewedEvidence}:{}),...payment,...recovery});
}
