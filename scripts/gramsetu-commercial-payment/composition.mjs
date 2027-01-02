import {createEvidenceIntakeHttp,createEvidenceIntakeDb} from '../gramsetu-commercial-evidence/intake-http.mjs';
import {createCommercialPublicMediaHandler} from '../gramsetu-commercial-media/public-media.mjs';
import {createCommercialEvidenceHandler} from '../gramsetu-commercial-evidence/http.mjs';
import {createPickupReauthHandler} from './pickup-reauth.mjs';
/** Private composition for a trusted host adapter. No global server secrets read;
 * no exported public config, no static bundle, no automatic hosted activation. */
import {createCommercialPaymentHandler} from './runtime.mjs';
import {createCommercialPostgresLedgerPort} from './postgres-port.mjs';
import {createNeonCommercialAuth} from './neon-auth.mjs';
import {createCommercialRateLimiter} from './rate-limiter.mjs';
import {createCommercialAuthProxy} from './auth-proxy.mjs';
const disabled=async()=>new Response(JSON.stringify({error:'commercial_runtime_disabled'}),{status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
export function createCommercialRuntime({config={},paymentRunCommitted,rateRunCommitted,reauthRunCommitted,evidenceRunCommitted,evidenceStorage,mediaRunCommitted,publicMediaStorage,intakeRunCommitted,intakeStorage,authFetch,providerFetch,clock=Date.now}={}){
 const authOn=config.authProxyEnabled===true,payOn=config.paymentEnabled===true;
 if(!authOn&&!payOn)return disabled;
 if(!authOn&&payOn)throw Error('commercial_payment_requires_same_origin_auth_proxy');
 if(typeof authFetch!=='function'||payOn&&typeof providerFetch!=='function')throw Error('commercial_private_transport_required');
 if(payOn&&(paymentRunCommitted===rateRunCommitted||typeof paymentRunCommitted!=='function'))throw Error('commercial_separate_db_runtime_roles_required');
 const limitRequest=createCommercialRateLimiter({runCommitted:rateRunCommitted,hashSecret:config.rateLimitHashSecret});
 const auth=createNeonCommercialAuth({...config.auth,allowedOrigin:config.allowedOrigin,fetchImpl:authFetch,clock});
 const authHandler=createCommercialAuthProxy({enabled:authOn,...config.auth,allowedOrigin:config.allowedOrigin,fetchImpl:authFetch,auth,limitRequest,otpExistingOnlyVerified:config.otpExistingOnlyVerified===true,signupEmailVerificationVerified:config.signupEmailVerificationVerified===true,passwordResetRevokesSessionsVerified:config.passwordResetRevokesSessionsVerified===true});
 const reauthHandler=createPickupReauthHandler({enabled:config.pickupReauthVerified===true&&authOn,...config.auth,allowedOrigin:config.allowedOrigin,fetchImpl:authFetch,auth,limitRequest,runCommitted:reauthRunCommitted,evidenceSecret:config.reauthEvidenceSecret,clock});
 if(config.pickupReauthVerified===true&&(reauthRunCommitted===paymentRunCommitted||reauthRunCommitted===rateRunCommitted))throw Error('commercial_reauth_separate_role_required');
 const evidenceHandler=createCommercialEvidenceHandler({enabled:authOn&&config.privateEvidenceVerified===true,origin:config.allowedOrigin,auth,storage:evidenceStorage,runCommitted:evidenceRunCommitted,limitRequest});
 if(config.privateEvidenceVerified===true&&[paymentRunCommitted,rateRunCommitted,reauthRunCommitted].includes(evidenceRunCommitted))throw Error('commercial_evidence_separate_role_required');
 const mediaOn=config.publicMediaVerified===true&&authOn;
 if(mediaOn&&[paymentRunCommitted,rateRunCommitted,reauthRunCommitted,evidenceRunCommitted].includes(mediaRunCommitted))throw Error('commercial_media_separate_role_required');
 const mediaHandler=createCommercialPublicMediaHandler({enabled:mediaOn,origin:config.allowedOrigin,mode:config.mode,runCommitted:mediaRunCommitted,storage:publicMediaStorage,limitRequest});
 const intakeOn=authOn&&config.privateEvidenceIntakeVerified===true;
 if(intakeOn&&[paymentRunCommitted,rateRunCommitted,reauthRunCommitted,evidenceRunCommitted,mediaRunCommitted].includes(intakeRunCommitted))throw Error('commercial_intake_separate_role_required');
 const intakeHandler=intakeOn?createEvidenceIntakeHttp({origin:config.allowedOrigin,auth:{verifyApplicant:async request=>{const m=/^Bearer (.{1,8192})$/.exec(request.headers.get('authorization')||'');if(!m)return null;const actor=await auth.verifySession({accessToken:m[1],request});return actor;}},db:createEvidenceIntakeDb({query:intakeRunCommitted}),storage:intakeStorage,rateLimit:async ({actorId})=>(await limitRequest({scope:'private_evidence_ingress',subject:'shared'})).allowed===true&&(await limitRequest({scope:'private_evidence_actor',subject:actorId})).allowed===true}):disabled;
 const paymentHandler=payOn?createCommercialPaymentHandler({enabled:true,config:config.payment,store:createCommercialPostgresLedgerPort({runCommitted:paymentRunCommitted}),fetchImpl:providerFetch,verifySession:auth.verifySession,limitRequest,allowedOrigin:config.allowedOrigin,clock}):disabled;
 return async(req)=>{
  const pathname=new URL(req.url).pathname;
  if(pathname.startsWith('/api/gramsetu/commercial/private-evidence/'))return intakeHandler(req);
  if(pathname.startsWith('/api/gramsetu/media/'))return mediaHandler(req);
  if(pathname==='/api/gramsetu/evidence/review')return evidenceHandler(req);
  if(pathname==='/api/gramsetu/auth/pickup-reauth')return reauthHandler(req);
  if(pathname.startsWith('/api/gramsetu/auth/'))return authHandler(req);
  if(pathname.startsWith('/api/gramsetu/payment/'))return paymentHandler(req);
  return new Response(JSON.stringify({error:'not_found'}),{status:404,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
 };
}
