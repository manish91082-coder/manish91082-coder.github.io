import {CITY_COMMERCIAL_BUILD} from './city-commercial-build.js';
const HEX=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const RPC=new Set(['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','list_city_commercial_pickup_offers','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders','reissue_my_city_commercial_pickup_proof','list_my_city_commercial_operations_work','accept_city_commercial_pickup_order','pack_city_commercial_pickup','handover_city_commercial_pickup','list_my_city_commercial_return_work','read_my_city_commercial_return','request_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return']);
const config=CITY_COMMERCIAL_BUILD;
const exactOrigin=v=>{try{const u=new URL(v);return u.protocol==='https:'&&u.origin===v&&!u.username&&!u.password;}catch{return false;}};
const endpoint=(v,kind)=>{try{const u=new URL(v);return Boolean(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&new RegExp('^/[a-z0-9_-]+/'+kind+'$').test(u.pathname)&&u.hostname.endsWith('.neon.tech'));}catch{return false;}};
export function cityCommercialBuildDeclared(){return config!==null;}
export function cityCommercialBuildEnabled(){return Boolean(config&&config.enabled===true&&exactOrigin(config.origin)&&location.origin===config.origin&&location.pathname==='/gramsetu/marketplace/'&&SHA.test(config.sourceSha)&&['test','live'].includes(config.mode)&&config.enrollment==='managed'&&endpoint(config.dataApiUrl,'rest/v1')&&(config.authMode==='direct'&&endpoint(config.authUrl,'auth')||config.authMode==='same_origin'&&config.authUrl===config.origin+'/api/gramsetu/auth'&&endpoint(config.anonymousAuthUrl,'auth')));}
export function getCityCommercialMode(){return cityCommercialBuildEnabled()?config.mode:null;}
let clientPromise;
async function client(){
 if(!cityCommercialBuildEnabled())throw Error('COMMERCIAL_BUILD_DISABLED');
 if(!clientPromise)clientPromise=import('./neon-browser-sdk-0.10.3.mjs').then(({createClient})=>createClient({auth:{url:config.authMode==='same_origin'?config.anonymousAuthUrl:config.authUrl,allowAnonymous:true},dataApi:{url:config.dataApiUrl,options:{db:{schema:'marketplace'}}}})).catch(()=>{clientPromise=null;throw Error('COMMERCIAL_AUTH_UNAVAILABLE');});
 return clientPromise;
}
function data(result){if(!result||result.error)throw Error('COMMERCIAL_REQUEST_UNAVAILABLE');return result.data;}
async function authPost(path,body={},allowAnonymous=false){
 if(!cityCommercialBuildEnabled()||config.authMode!=='same_origin'||!['signin','session','logout'].includes(path))throw Error('COMMERCIAL_AUTH_DISABLED');
 const r=await fetch(config.authUrl+'/'+path,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(allowAnonymous&&[401,403].includes(r.status))return null;
 if(!r.ok)throw Error('COMMERCIAL_AUTH_UNAVAILABLE');
 if(r.status===204)return null;
 return r.json();
}
async function rawSession(){
 if(config.authMode==='same_origin'){
  const r=await authPost('session',{},true);
  if(!r)return null;
  if(!UUID.test(r.userId||'')||typeof r.accessToken!=='string'||r.accessToken.length>8192||!Number.isFinite(r.expiresAtMs)||r.expiresAtMs<=Date.now())throw Error('COMMERCIAL_SESSION_INVALID');
  return {user:{id:r.userId},session:{token:r.accessToken}};
 }
 const r=data(await (await client()).auth.getSession({query:{disableCookieCache:true},fetchOptions:{headers:{'X-Force-Fetch':'true'},cache:'no-store'}}));
 return UUID.test(r?.user?.id||'')&&r?.session?r:null;
}
export async function getSession(){const r=await rawSession();return r?{user:{id:r.user.id}}:null;}
export async function signIn(email,password){if(typeof email!=='string'||email.length>254||typeof password!=='string'||password.length>512)throw Error('COMMERCIAL_LOGIN_INVALID');if(config.authMode==='same_origin')await authPost('signin',{email:email.trim(),password});else data(await(await client()).auth.signIn.email({email:email.trim(),password}));return getSession();}
export async function signOut(){if(config.authMode==='same_origin')await authPost('logout');else data(await(await client()).auth.signOut());}
export function signupEnabled(){return false;} // confirmed existing-account scope only; separate reviewed verified-email enrolment is a launch gate.
export async function signUp(){throw Error('COMMERCIAL_SIGNUP_DISABLED');}
export async function verifyEmail(){throw Error('COMMERCIAL_VERIFICATION_CLOSED');}
export async function callRpc(name,args={}){
 if(!RPC.has(name)||!cityCommercialBuildEnabled())throw Error('COMMERCIAL_RPC_DENIED');
 if(config.authMode==='same_origin'){
  const r=await rawSession();
  if(!r){if(name!=='list_city_commercial_pickup_offers')throw Error('COMMERCIAL_LOGIN_REQUIRED');return data(await(await client()).rpc(name,args));}
  const q=await fetch(config.dataApiUrl+'/rpc/'+name,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+r.session.token,'Content-Type':'application/json','Accept-Profile':'marketplace','Content-Profile':'marketplace'},body:JSON.stringify(args)});
  if(!q.ok)throw Error('COMMERCIAL_REQUEST_UNAVAILABLE');return q.json();
 }
 if(name!=='list_city_commercial_pickup_offers'&&!await getSession())throw Error('COMMERCIAL_LOGIN_REQUIRED');
 return data(await(await client()).rpc(name,args));
}
async function approvedText(hash){if(!HEX.test(hash)||!config.approvedArtifactHashes?.includes(hash))throw Error('COMMERCIAL_ARTIFACT_NOT_APPROVED');const r=await fetch('./commercial-artifacts/'+hash+'.txt',{credentials:'omit',cache:'no-store',redirect:'error'});if(!r.ok)throw Error('COMMERCIAL_ARTIFACT_UNAVAILABLE');const txt=await r.text();if(!txt.trim()||txt.length>256000)throw Error('COMMERCIAL_ARTIFACT_INVALID');return txt;}
async function loadApprovedArtifacts({role,policyId,termsVersion,privacyVersion}){const a=config.enrollmentArtifacts?.[policyId];if(!a||a.role!==role||a.termsVersion!==termsVersion||a.privacyVersion!==privacyVersion)throw Error('COMMERCIAL_ARTIFACT_MISMATCH');return{termsText:await approvedText(a.termsSha),privacyText:await approvedText(a.privacySha)};}
async function loadApprovedOfferTerms({scopeId,revision,sha256}){const a=config.offerArtifacts?.[scopeId];if(a?.revision!==revision||a.sha256!==sha256)throw Error('COMMERCIAL_ARTIFACT_MISMATCH');return approvedText(sha256);}
async function paymentRpc(path,body){if(!cityCommercialBuildEnabled()||config.paymentEnabled!==true||config.authMode!=='same_origin')throw Error('COMMERCIAL_PAYMENT_DISABLED');const r=await rawSession();if(!r?.session?.token)throw Error('COMMERCIAL_LOGIN_REQUIRED');const h=await fetch('/api/gramsetu/payment/'+path,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+r.session.token,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!h.ok)throw Error('COMMERCIAL_PAYMENT_PENDING');return h.json();}
let checkoutPromise;
async function openPaymentCheckout(o){
 if(!cityCommercialBuildEnabled()||config.paymentEnabled!==true||config.authMode!=='same_origin'||o.mode!==config.mode||o.currency!=='INR'||!Number.isSafeInteger(o.amountMinor)||o.amountMinor<100||!/^order_[A-Za-z0-9]+$/.test(o.providerOrderId)||!new RegExp('^rzp_'+config.mode+'_[A-Za-z0-9]+$').test(o.keyId))throw Error('COMMERCIAL_PAYMENT_DISABLED');
 // Load only the provider's fixed checkout script after the buyer chooses payment.
 if(!checkoutPromise)checkoutPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://checkout.razorpay.com/v1/checkout.js';s.onload=()=>typeof window.Razorpay==='function'?resolve():reject(Error('PAYMENT_LOAD'));s.onerror=()=>reject(Error('PAYMENT_LOAD'));document.head.append(s);});
 await checkoutPromise;
 return new Promise((resolve,reject)=>{try{new window.Razorpay({key:o.keyId,order_id:o.providerOrderId,amount:o.amountMinor,currency:'INR',name:'GramSetu',handler:r=>resolve({providerPaymentId:r.razorpay_payment_id,providerOrderId:r.razorpay_order_id,signature:r.razorpay_signature}),modal:{ondismiss:()=>resolve(null)}}).open();}catch{reject(Error('PAYMENT_OPEN'));}});
}
export function commercialConfig(){
 if(!cityCommercialBuildEnabled())return null;
 const payment=config.paymentEnabled===true&&config.authMode==='same_origin'?{startPayment:body=>paymentRpc('session',body),openPaymentCheckout,confirmPaymentCheckout:body=>paymentRpc('checkout',body)}:{};
 return Object.freeze({enabled:true,mode:config.mode,getSession,callRpc,loadApprovedArtifacts,loadApprovedOfferTerms,...payment});
}
