/** Detached UI binding for existing experience.js commercial modules. Never
 * mounts legacy private fixtures. Caller must dispose old DOM on identity
 * invalidation, then explicitly rebind; role visibility remains server data. */
import {createVillageCityBrowserBridge} from './village-city-browser-bridge-v8.mjs';
const deny=()=>{throw Error('GS_PRIVATE_VIEW_CLOSED');};
export async function createRichShellBinding({config,origin,fetchImpl,clock,onClearPrivate,onAudienceChange=()=>{}}={}){
 if(typeof onClearPrivate!=='function')throw Error('GS_PRIVATE_DISPOSAL_REQUIRED');let generation=0,active=null;
 const bridge=await createVillageCityBrowserBridge({config,origin,fetchImpl,clock,onIdentityChange:event=>{generation++;active=null;onClearPrivate(event?.reason);}});
 function capabilityConfig(){const g=bridge.groupEnabled,guest=n=>bridge.enabledRoute('guest',n),controlled=bridge.serverCheckoutOnly;return Object.freeze({enabled:bridge.enabled,mode:bridge.mode,serverCheckoutOnly:controlled,
  publicMediaEnabled:!controlled&&guest('list_city_commercial_offer_media'),batchBagEnabled:!controlled&&g('batch'),supportEnabled:!controlled&&g('support'),membershipDocumentsEnabled:!controlled&&g('membership'),homeTestEnabled:!controlled&&g('homeTest'),homeAftercareTestEnabled:!controlled&&g('homeReturnTest'),centerCashTestEnabled:!controlled&&g('cashTest'),posTestReviewEnabled:!controlled&&g('posTest'),fiscalQaEnabled:!controlled&&g('fiscalQa'),customerReceiptsEnabled:!controlled&&g('receipt'),enrollmentReviewEnabled:!controlled&&g('enrollmentReview'),catalogueImportEnabled:!controlled&&g('catalogue'),opsHealthEnabled:!controlled&&g('opsHealth'),
  // Byte transfer/evidence/fiscal artifacts and actual provider checkout require
  // separate reviewed endpoint+storage/provider adapters, not just RPC names.
  privateEvidenceIntakeEnabled:false,privateEvidenceEnabled:false,externalFiscalEnabled:false,paymentEnabled:false,
  pickupReauthEnabled:!controlled&&bridge.enabledRoute('auth','pickup-reauth'),passwordResetEnabled:!controlled&&bridge.passwordResetEnabled(),loadApprovedOfferTerms:bridge.loadApprovedOfferTerms});}
 const guestCall=(name,args)=>{if(!bridge.enabledRoute('guest',name))return Promise.reject(Error('GS_PRIVATE_VIEW_CLOSED'));return bridge.callRpc(name,args);};
 function authFor(version,view){const check=()=>{if(version!==generation)deny();};const entries=['signIn','signOut','signUp','verifyEmail','resendVerification','requestPasswordReset','confirmPasswordReset'].map(n=>[n,async(...args)=>{check();if(n==='signOut'&&view)await view.getSession();check();return bridge[n](...args);}]);return Object.freeze({...Object.fromEntries(entries),signupEnabled:bridge.signupEnabled,passwordResetEnabled:bridge.passwordResetEnabled});}
 async function bind(){
  const audience=await bridge.getAudience();onAudienceChange(audience);const flags=capabilityConfig();
  if(audience==='unavailable'){active=null;return Object.freeze({audience,config:Object.freeze({...flags,enabled:false,reviewOnly:true,getSession:async()=>null,callRpc:deny}),auth:null});}
  if(audience==='public'){active=null;return Object.freeze({audience,config:Object.freeze({...flags,reviewOnly:true,getSession:async()=>null,callRpc:guestCall}),auth:null});}
  const s=await bridge.getSession();if(!s){active=null;return Object.freeze({audience:'protected',config:Object.freeze({...flags,reviewOnly:false,getSession:async()=>null,callRpc:guestCall}),auth:authFor(generation,null)});}
  // A new view is bound to the displayed signed-in actor after fresh session;
  // navigation may preserve this config while generation/identity stay current.
  const token=await bridge.captureAction(s.user.id),view=bridge.bindView(token),version=generation;
  const guard=()=>{if(version!==generation)deny();};const pinned=Object.freeze({...flags,reviewOnly:false,getSession:async()=>{guard();return view.getSession();},callRpc:(name,args)=>{guard();return view.callRpc(name,args);},listMyRefundStatuses:args=>{guard();return view.listMyRefundStatuses(args);},readMyRefundStatus:args=>{guard();return view.readMyRefundStatus(args);},listFinanceRefundStatuses:args=>{guard();return view.listFinanceRefundStatuses(args);},readFinanceRefundStatus:args=>{guard();return view.readFinanceRefundStatus(args);},listApprovedStockPackets:args=>{guard();return view.listApprovedStockPackets(args);},actApprovedStockPacket:args=>{guard();return view.actApprovedStockPacket(args);},authorizeProofReissue:args=>{guard();if(!flags.pickupReauthEnabled)deny();return view.authorizeProofReissue(args);}});
  active=Object.freeze({audience:'protected',actor:s.user.id,generation:version,config:pinned,auth:authFor(version,view)});return active;
 }
 return Object.freeze({bind,active:()=>active,enabledRoute:bridge.enabledRoute});
}
