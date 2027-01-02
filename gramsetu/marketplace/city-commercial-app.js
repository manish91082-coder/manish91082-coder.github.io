import {mountCityExternalFiscalDocuments,externalFiscalEnabled} from './city-commercial-external-fiscal.js';
import {mountCityCommercialFiscalQa,fiscalQaEnabled} from './city-commercial-fiscal-qa.js';
import {mountCityCommercialCustomerReceipts,customerReceiptsEnabled} from './city-commercial-customer-receipts.js';
import {configureCityCommercialEnrollmentReview,mountCityCommercialEnrollmentReview,cityCommercialEnrollmentReviewEnabled} from './city-commercial-enrollment-review.js';
import {configureCityCommercialPublicDisclosure,mountCityCommercialPublicEntity,mountCityCommercialComplaintCopy} from './city-commercial-public-disclosure.js';
import {mountCityCommercialOpsHealth,healthEnabled} from './city-commercial-ops-health.js';
import {configureCityCommercialCatalogueImport,mountCityCommercialCatalogueImport} from './city-commercial-catalogue-import.js';
import {mountCityCommercialCenterCash,cityCommercialCenterCashEnabled} from './city-commercial-center-cash.js';
import {configureCityCommercialEvidenceIntake,mountCityCommercialEvidenceIntake,createSameOriginEvidenceUploader} from './city-commercial-evidence-intake.js';
import {mountCityCommercialHomeReturns,homeReturnEnabled} from './city-commercial-home-returns.js';
import {mountCityCommercialPosReview,cityCommercialPosReviewEnabled} from './city-commercial-pos-review.js';
import {configureCityCommercialMembershipDocuments,mountCityCommercialMembershipDocuments,cityCommercialMembershipDocumentsEnabled} from './city-commercial-membership-documents.js';
import {mountCityCommercialHome,cityCommercialHomeEnabled} from './city-commercial-home.js';
import {configureCityCommercialSupport,mountCityCommercialSupport,cityCommercialSupportEnabled} from './city-commercial-support.js';
import {configureCityCommercialBag,mountCityCommercialBag,cityCommercialBagEnabled,cityCommercialBagCount} from './city-commercial-bag.js';
import {mountCityCommercialFinance,cityCommercialFinanceEnabled} from './city-commercial-finance.js';
import {mountCityCommercialDelivery,cityCommercialDeliveryEnabled} from './city-commercial-delivery.js';
import {configureCityCommercialCatalogue,renderCityCommercialCatalogue,cityCommercialCatalogueEnabled} from './city-commercial-catalogue.js';
import {mountCityCommercialStock,cityCommercialStockEnabled} from './city-commercial-stock.js';
// Same GramSetu entry point, exclusive commercial route tree. No synthetic data or
// fallback actions when a commercial build is declared, even if binding fails.
import {cityCommercialBuildEnabled,commercialConfig,detectCityReviewAudience,getSession,signIn,signOut,signUp,verifyEmail,signupEnabled,resendVerification,passwordResetEnabled,requestPasswordReset,confirmPasswordReset} from './city-commercial-transport.js';
import {configureCityCommercialBuyer,mountCityCommercialBuyer,cityCommercialBuyerEnabled} from './city-commercial-buyer.js';
import {configureCityCommercialEnrollment,renderCityCommercialEnrollment,cityCommercialEnrollmentEnabled} from './city-commercial-enrollment.js';
import {mountCityCommercialOperations,cityCommercialOperationsEnabled} from './city-commercial-operations.js';
import {mountCityCommercialAftercare,cityCommercialAftercareEnabled} from './city-commercial-aftercare.js';
const N=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const link=(path,label,cls='gs-action')=>N('a',label,{href:'#'+path,class:cls});
const roles=[['buyer','खरीदार'],['producer','उत्पादक'],['seller','विक्रेता'],['franchise','शहर फ़्रेंचाइज़'],['distributor','वितरक'],['delivery','डिलीवरी पार्टनर']];
const dashboards=[['customer/orders','मेरे ऑर्डर'],['seller/orders','विक्रेता का काम'],['franchise/operations','फ़्रेंचाइज़ केंद्र'],['distributor/overview','वितरक'],['producer/overview','उत्पादक'],['seller/catalogue','उत्पाद सूची'],['producer/catalogue','उत्पादक की सहमति'],['verifier/catalogue','सत्यापन'],['operations/catalogue','प्रकाशन समीक्षा'],['seller/inventory','विक्रेता का स्टॉक'],['distributor/inventory','वितरक का स्टॉक'],['partner/deliveries','सौंपने का काम'],['delivery/overview','डिलीवरी आवेदन और क्षेत्र'],['finance/settlements','वित्त और लेखा'],['operations/reconciliation','स्वतंत्र लेखा समीक्षा']];
const routes=['/','/workspace/customer/cart','/workspace/customer/orders','/help'];
const navLabels=['शुरुआत','मेरा थैला','मेरा ऑर्डर','मदद'];
function nav(cls,audience='normal'){const n=N('nav',null,{class:cls,'aria-label':'मुख्य काम'}),review=audience==='public'||audience==='unavailable';(review?['/','/commercial-city','/browse/arts-crafts','/help']:routes).forEach((r,i)=>n.append(link(r,audience==='unavailable'?['शुरुआत','उत्पाद की स्थिति','कला की स्थिति','मदद'][i]:review?['शुरुआत','उत्पाद','कला','मदद'][i]:navLabels[i])));return n;}
function formInput(label,name,type='text',auto='off'){const w=N('label',label),i=N('input',null,{name,type,autocomplete:auto,required:'',maxlength:type==='password'?'512':'254'});w.append(i);return w;}
export async function startCityCommercialApp(root){
 if(!root)return Promise.resolve(null);
 root.replaceChildren();
 if(!cityCommercialBuildEnabled()){root.append(N('main','यह commercial build सत्यापित hostname पर ही खुल सकता है। अभी बंद है।',{role:'alert',class:'page-shell'}));return Promise.resolve(null);}
 const baseConfig=commercialConfig(), homeProofs=new Map();
 const audience=baseConfig.serverCheckoutOnly?await detectCityReviewAudience():'normal',reviewOnly=audience==='public'||audience==='unavailable';
 const config=Object.freeze({...baseConfig,reviewOnly,rememberHomeProof(actor,id,raw){if(/^[0-9a-f]{64}$/.test(raw))homeProofs.set(actor+':'+id,raw);},readHomeProof(actor,id){return homeProofs.get(actor+':'+id)??null;}});
 configureCityCommercialPublicDisclosure({...config,enabled:config.mode==='live'});configureCityCommercialEnrollmentReview({...config,enabled:config.enrollmentReviewEnabled===true});configureCityCommercialSupport({...config,enabled:config.supportEnabled===true});configureCityCommercialCatalogueImport({...config,enabled:config.catalogueImportEnabled===true});configureCityCommercialEvidenceIntake({...config,enabled:config.privateEvidenceIntakeEnabled===true,uploadPrivateEvidence:createSameOriginEvidenceUploader({getAuthorizationHeaders:config.privateEvidenceHeaders})});configureCityCommercialMembershipDocuments({...config,enabled:config.membershipDocumentsEnabled===true}); configureCityCommercialBag({...config,enabled:config.batchBagEnabled===true}); configureCityCommercialBuyer(config);configureCityCommercialEnrollment({...config,enabled:!config.serverCheckoutOnly});configureCityCommercialCatalogue({...config,enabled:!config.serverCheckoutOnly});
 const top=N('header',null,{class:'site-header'}),head=N('div',null,{class:'header-main'}),logo=link('/','GramSetu · मध्य प्रदेश का अपना बाज़ार','brand');
 const account=reviewOnly?link('/help',audience==='unavailable'?'सेवा की जानकारी':'समीक्षा की जानकारी','tool-button'):link('/account','साइन इन / मेरा खाता','tool-button'),status=N('p',audience==='public'?'उज्जैन 456001 · केवल देखने का परीक्षण · खरीद, खाता और भुगतान बंद':audience==='unavailable'?'सेवा की स्थिति अभी सत्यापित नहीं हुई · फिर से जाँचें':config.serverCheckoutOnly?'उज्जैन 456001 · नियंत्रित ऑर्डर परीक्षण · वास्तविक पैसा या सामान नहीं':config.mode==='test'?'नियंत्रित व्यावसायिक परीक्षण · वास्तविक पैसा या सामान नहीं':'सेतु मार्केट · केवल सर्वर पर सत्यापित सामग्रियाँ',{role:'note',class:'gs-form-note'});
 head.append(logo,account);top.append(status,head,nav('desktop-task-shortcuts',audience));
 const category=N('nav',null,{class:'main-nav','aria-label':'अलग संग्रह'});
 [['/browse/village-origin','🌾 गाँव के उत्पाद'],['/browse/local-food',config.mode==='live'?'🍲 मध्य प्रदेश के खास स्वाद (अभी खरीद नहीं)':'🍲 मध्य प्रदेश के खास स्वाद'],['/browse/arts-crafts','🧵 कला और हैंडलूम'],['/join','जुड़ें'],['/workspaces','कार्य डैशबोर्ड']].filter(([p])=>audience!=='unavailable'&&(!reviewOnly||p.startsWith('/browse/'))).forEach(([p,t])=>category.append(link(p,t,'nav-link')));
 top.append(category);root.append(top);
 const showCount=()=>{for(const a of root.querySelectorAll('a[href="#/workspace/customer/cart"]')){const count=cityCommercialBagCount();a.textContent=count>0?'मेरा थैला ('+count+')':'मेरा थैला';}};
 window.addEventListener('gramsetu:commercial-bag-changed',showCount);
 const main=N('main',null,{id:'app-main',class:'page-shell'}),intro=N('div',null,{class:'page-header'}),buyer=N('section',null,{class:'panel'}),other=N('section',null,{class:'gs-grid'}),footer=N('footer','© GramSetu · निजी जानकारी केवल अपने खाते में।',{class:'site-footer'});
 main.append(intro,buyer,other);root.append(main,footer,nav('mobile-bottom-nav',audience));
 if(config.mode==='live'){footer.append(link('/help','व्यवसाय और शिकायत संपर्क'));void mountCityCommercialPublicEntity(footer);}
 let buyerMount=null,parts=[],current=null,epoch=0,disposed=false;
 function clearParts(){for(const p of parts)p?.dispose?.();parts=[];other.replaceChildren();}
 function panel(){const p=N('section',null,{class:'gs-card'});other.append(p);return p;}
 async function mountIntake(r,g){const q=await mountCityCommercialEvidenceIntake(r,panel());if(g===epoch&&!disposed)parts.push(q);else q?.dispose?.();}
 function title(t,desc){intro.replaceChildren(N('h1',t),N('p',desc));}
 function homeLinks(){const x=N('div',null,{class:'gs-grid','aria-label':'चार मुख्य रास्ते'});for(const [p,t] of (reviewOnly?[['/browse/village-origin','गाँव के उत्पाद देखें'],['/browse/local-food','खास स्वाद देखें'],['/browse/arts-crafts','कला और हैंडलूम देखें'],['/help','समीक्षा की जानकारी']]:[['/commercial-city','सामान खरीदें'],['/join','सामान बेचें'],['/gaon-saathi','गाँव साथी (अभी उपलब्ध नहीं)'],['/help','मदद']]))x.append(link(p,t,'primary-button'));intro.append(x);}
 const path=()=>'/'+location.hash.replace(/^#\/?/,'').split('?')[0];
 async function loginPanel(p,g){
  const live=N('p','खाता जाँच रहे हैं…',{role:'status','aria-live':'polite'});p.append(live);
  const active=()=>!disposed&&g===epoch&&p.isConnected;
  try{const session=await getSession();if(!active())return;
   if(session){live.textContent='आप अपने खाते में हैं।';const out=N('button','साइन आउट करें',{type:'button',class:'gs-action'});out.onclick=async()=>{out.disabled=true;clearPrivate();try{await signOut();window.dispatchEvent(new Event('gramsetu:staging-session-changed'));}catch{if(active())live.textContent='साइन आउट की पुष्टि नहीं हुई। कोई निजी रिकॉर्ड अभी नहीं दिखाया जाएगा।';}};p.append(out,link('/workspace/customer/orders','मेरे ऑर्डर'),link('/workspaces','कार्य डैशबोर्ड'));return;}
   live.textContent='अपने खाते से सुरक्षित साइन इन करें।';
   const f=N('form',null);f.append(formInput('ईमेल','email','email','username'),formInput('पासवर्ड','password','password','current-password'),N('button','साइन इन',{type:'submit',class:'gs-action'}));p.append(f);
   f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f),b=f.querySelector('button');b.disabled=true;try{await signIn(String(fd.get('email')),String(fd.get('password')));f.reset();window.dispatchEvent(new Event('gramsetu:staging-session-changed'));}catch{if(active())live.textContent='साइन इन सत्यापित नहीं हुआ। विवरण और कनेक्शन जाँचें।';}finally{if(active())b.disabled=false;}};
   if(signupEnabled()){
    const signup=N('form',null);signup.append(N('h3','नया खाता'),formInput('नाम','name'),formInput('ईमेल','email','email','email'),formInput('पासवर्ड (कम से कम 12 अक्षर)','password','password','new-password'),N('button','ईमेल सत्यापन शुरू करें',{type:'submit',class:'gs-action'}));p.append(signup);
    signup.onsubmit=async e=>{e.preventDefault();const fd=new FormData(signup),email=String(fd.get('email'));try{await signUp(email,String(fd.get('password')),String(fd.get('name')));signup.reset();if(!active())return;const verify=N('form',null);verify.append(formInput('ईमेल पर मिला छह अंक वाला कोड','otp','text','one-time-code'),N('button','ईमेल सत्यापित करें',{type:'submit',class:'gs-action'}));p.append(verify);live.textContent='यदि ईमेल योग्य है तो कोड प्राप्त होगा। ईमेल की पुष्टि करें।';const resend=N('button','कोड फिर भेजें',{type:'button',class:'gs-action'});resend.onclick=async()=>{resend.disabled=true;try{await resendVerification(email);if(active())live.textContent='योग्य ईमेल के लिए कोड का अनुरोध भेजा गया।';}catch{if(active())live.textContent='कोड का अनुरोध अभी पूरा नहीं हुआ।';}finally{if(active())resend.disabled=false;}};verify.append(resend);verify.onsubmit=async ev=>{ev.preventDefault();try{await verifyEmail(email,String(new FormData(verify).get('otp')));window.dispatchEvent(new Event('gramsetu:staging-session-changed'));}catch{if(active())live.textContent='ईमेल सत्यापन नहीं हुआ।';}};}catch{if(active())live.textContent='नया खाता अभी नहीं बना।';}};
   }else p.append(N('p','अभी सिर्फ़ जारी किए हुए अधिकृत खाते से प्रवेश करें।'));
   if(passwordResetEnabled()){
    const recovery=N('form',null);recovery.append(N('h3','पासवर्ड भूल गए?'),formInput('खाते का ईमेल','email','email','email'),N('button','पासवर्ड बदलने का कोड माँगें',{type:'submit',class:'gs-action'}));p.append(recovery);
    recovery.onsubmit=async e=>{e.preventDefault();const email=String(new FormData(recovery).get('email'));const btn=recovery.querySelector('button');btn.disabled=true;try{await requestPasswordReset(email);if(!active())return;live.textContent='योग्य ईमेल पर कोड माँगा गया है।';const reset=N('form',null);reset.append(formInput('छह अंक का कोड','otp','text','one-time-code'),formInput('नया पासवर्ड (कम से कम 12 अक्षर)','password','password','new-password'),N('button','पासवर्ड बदलें और पुराने सत्र बंद करें',{type:'submit',class:'gs-action'}));recovery.replaceWith(reset);reset.onsubmit=async ev=>{ev.preventDefault();const f=new FormData(reset),b=reset.querySelector('button');b.disabled=true;try{await confirmPasswordReset(email,String(f.get('otp')),String(f.get('password')));reset.reset();if(active()){reset.remove();live.textContent='पासवर्ड बदलने की पुष्टि हुई। नए पासवर्ड से साइन इन करें।';}}catch{if(active())live.textContent='पासवर्ड बदलने की पुष्टि नहीं हुई।';}finally{if(active())b.disabled=false;}};}catch{if(active())live.textContent='कोड का अनुरोध अभी पूरा नहीं हुआ।';}finally{if(active())btn.disabled=false;}};
   }
  }catch{if(active())live.textContent='खाता सेवा उपलब्ध नहीं है। फिर कोशिश करें।';}
 }
 function clearPrivate(){homeProofs.clear();if(buyerMount){buyerMount.dispose();buyerMount=null;}clearParts();buyer.replaceChildren();}
 async function render(){
  if(disposed)return;const g=++epoch,r=path(),previous=current;current=r;clearParts();for(const a of category.querySelectorAll('a')){if(a.getAttribute('href')==='#'+r)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
  if(audience==='unavailable'){buyerMount?.dispose();buyerMount=null;buyer.replaceChildren();buyer.hidden=true;title('सेवा की स्थिति अभी सत्यापित नहीं हुई','उत्पाद, खाता या ऑर्डर की उपलब्धता की पुष्टि नहीं हुई। कनेक्शन जाँचें और फिर खोलें।');const retry=N('button','फिर से जाँचें',{type:'button',class:'gs-action'});retry.onclick=()=>location.reload();panel().append(retry);return;}
  if(reviewOnly&&!['/','/commercial-city','/browse/village-origin','/browse/local-food','/browse/arts-crafts','/help'].includes(r)){
   buyerMount?.dispose();buyerMount=null;buyer.replaceChildren();buyer.hidden=true;title('यह सुविधा अभी बंद है','इस नियंत्रित समीक्षा में केवल उत्पाद देख सकते हैं। खाता, ऑर्डर, पंजीकरण और भुगतान उपलब्ध नहीं हैं।');panel().append(link('/commercial-city','उत्पाद देखें'),link('/help','समीक्षा की जानकारी'));return;
  }
  if(reviewOnly&&r==='/help'){buyerMount?.dispose();buyerMount=null;buyer.replaceChildren();buyer.hidden=true;title('समीक्षा की जानकारी','यह काल्पनिक उज्जैन उत्पादों की केवल देखने वाली नियंत्रित समीक्षा है। वास्तविक बिक्री, साइन इन, ऑर्डर और भुगतान उपलब्ध नहीं हैं।');panel().append(link('/commercial-city','उत्पाद देखें'));return;}
  const bagRoute=cityCommercialBagEnabled(r);
  if(bagRoute){
   buyerMount?.hide?.();buyer.hidden=true;
   title('मेरा थैला','हर विक्रेता का स्पष्ट हिसाब, दाम और समय देखकर पुष्टि करें।');
   parts.push(mountCityCommercialBag(r,panel()));
   if(previous!==null&&previous!==r){
    const heading=intro.querySelector('h1');
    heading.tabIndex=-1;heading.focus();
   }
   return;
  }
  const buy=cityCommercialBuyerEnabled(r);buyer.hidden=!buy;
  if(buy){
   title(r.includes('/orders')?'मेरे ऑर्डर':'सेतु मार्केट',reviewOnly?'पिन कोड से नियंत्रित समीक्षा के काल्पनिक उत्पाद देखें। खरीद अभी उपलब्ध नहीं।':r.startsWith('/browse/')?'संग्रह चुनकर पिन कोड से उपलब्ध सामान देखें।':'सही कीमत, सत्यापित स्टॉक और स्पष्ट लेने का समय।');
   if(r==='/')homeLinks();
   if(!buyerMount)buyerMount=mountCityCommercialBuyer(r,buyer);else buyerMount.navigate(r);
   if(r==='/workspace/customer/orders'&&config.serverCheckoutOnly){panel().append(N('p','इस नियंत्रित परीक्षण में बिना भुगतान का ऑर्डर और रद्दकरण ही उपलब्ध है। वास्तविक भुगतान, वापसी और डिलीवरी सुविधा अभी बंद हैं।'));}
   if(r==='/workspace/customer/orders'&&!config.serverCheckoutOnly){const p=panel();parts.push(mountCityCommercialAftercare(p,'customer','orders',config));if(cityCommercialHomeEnabled('customer','orders',config))parts.push(mountCityCommercialHome(panel(),'customer','orders',config));if(homeReturnEnabled('customer','orders',config))parts.push(mountCityCommercialHomeReturns(panel(),'customer','orders',config));if(cityCommercialCenterCashEnabled('customer','orders',config))parts.push(mountCityCommercialCenterCash(panel(),'customer','orders',config));if(customerReceiptsEnabled('customer','orders',config))parts.push(mountCityCommercialCustomerReceipts(panel(),'customer','orders',config));if(fiscalQaEnabled('customer','orders',config))parts.push(mountCityCommercialFiscalQa(panel(),'customer','orders',config));if(externalFiscalEnabled('customer','orders',config))parts.push(mountCityExternalFiscalDocuments(panel(),'customer','orders',config));}
   if(r==='/workspace/customer/overview'&&!config.serverCheckoutOnly){const p=panel();await renderCityCommercialEnrollment(r,p);}
   return;
  }
  buyerMount?.hide?.();
  if(r==='/account'){title('मेरा खाता','अपनी जानकारी सुरक्षित रखें।');await loginPanel(panel(),g);return;}
  if(config.serverCheckoutOnly){
   if(r==='/workspaces'){title('अपना कार्यक्षेत्र','उज्जैन का नियंत्रित ऑर्डर परीक्षण। केवल अधिकृत खाते के रिकॉर्ड देख सकेंगे।');panel().append(link('/workspace/customer/orders','मेरे ऑर्डर'),link('/workspace/seller/orders','विक्रेता का काम'),N('p','अन्य कार्यक्षेत्र इस सीमित टेस्ट में उपलब्ध नहीं हैं।'));return;}
   if(r==='/workspace/seller/orders'){title('विक्रेता का काम','अधिकृत परीक्षण विक्रेता बिना भुगतान का ऑर्डर स्वीकार कर सकते हैं।');parts.push(mountCityCommercialOperations(panel(),'seller','orders',config));return;}
   if(r==='/join'||r.startsWith('/apply/')||r.startsWith('/workspace/')||r.startsWith('/membership/')){title('यह रास्ता इस टेस्ट में अभी उपलब्ध नहीं है','इस सीमित परीक्षण में केवल पहले से जारी परीक्षण खाते, खरीद, विक्रेता की मंज़ूरी और बिना भुगतान रद्दकरण उपलब्ध हैं।');panel().append(link('/account','परीक्षण खाते में साइन इन करें'),link('/workspaces','उपलब्ध कार्यक्षेत्र'));return;}
  }

  if(r==='/membership/documents'&&cityCommercialMembershipDocumentsEnabled(r)){title('मेरे दस्तावेज़','सर्वर द्वारा सत्यापित निजी दस्तावेज़।');parts.push(mountCityCommercialMembershipDocuments(r,panel()));if(config.privateEvidenceIntakeEnabled===true)await mountIntake(r,g);return;}
  if(r==='/join'){title('GramSetu से जुड़ें','आपका आवेदन अलग समीक्षा से सत्यापित होगा।');const p=panel();for(const [role,label] of roles)p.append(link('/apply/'+role,label+' का पंजीकरण'));p.append(N('p','अन्य भूमिकाएँ वास्तविक क्षमता और अलग स्वीकृति मिलने पर उपलब्ध होंगी।'));return;}
  if(r==='/workspaces'){title('अपना कार्यक्षेत्र','आपको केवल अधिकृत रिकॉर्ड दिखेंगे।');const p=panel();for(const [route,label] of dashboards)p.append(link('/workspace/'+route,label));if(config.homeTestEnabled===true&&config.mode==='test'){for(const [route,label] of [['customer/home','घर डिलीवरी (टेस्ट)'],['seller/home','घर ऑर्डर (टेस्ट)'],['delivery/deliveries','घर सौंपना (टेस्ट)']])p.append(link('/workspace/'+route,label));}if(config.centerCashTestEnabled===true&&config.mode==='test'){for(const [r,label] of [['franchise/cash-collection','केंद्र टेस्ट नकद'],['partner/cash-count','स्वतंत्र नकद गिनती'],['finance/cash-review','नकद लेखा टेस्ट']])p.append(link('/workspace/'+r,label));}if(config.opsHealthEnabled===true){for(const [r,label] of [['operations/health','संचालन अलर्ट'],['finance/health','वित्त अपवाद']])p.append(link('/workspace/'+r,label));}if(config.enrollmentReviewEnabled===true){try{const session=await config.getSession(),actor=session?.user?.id;if(actor){const rows=await config.callRpc('list_my_city_commercial_enrollment_review_work',{p_limit:50});const current=await config.getSession();if(!disposed&&g===epoch&&p.isConnected&&current?.user?.id===actor&&Array.isArray(rows)&&rows.length<=50){if(rows.some(x=>x?.is_reviewer===true))p.append(link('/workspace/verifier/enrollment','आवंटित स्वतंत्र पंजीकरण जाँच'));if(rows.some(x=>x?.is_operations===true))p.append(link('/workspace/operations/enrollment','आवंटित संचालन पंजीकरण'));}}}catch{/* No assigned staff workspace link when authorization cannot be verified. */}}if(config.membershipDocumentsEnabled===true)p.append(link('/membership/documents','मेरे ग्रामसेतु दस्तावेज़'));if(config.supportEnabled===true){for(const [route,label] of [['customer/support','मेरी शिकायतें'],['support/tickets','शिकायत का काम'],['operations/support','शिकायत समीक्षा']])p.append(link('/workspace/'+route,label));}return;}
  if(r.startsWith('/apply/')&&cityCommercialEnrollmentEnabled(r)){title('सुरक्षित पंजीकरण','पहले खाता और फिर मंज़ूर शर्तें।');await renderCityCommercialEnrollment(r,panel());if(g===epoch&&config.privateEvidenceIntakeEnabled===true)await mountIntake(r,g);return;}
  if(r.startsWith('/workspace/')){
    const [role,tab]=r.split('/').slice(2);title('मेरा काम','सर्वर का ठीक वही काम देखें जिसके लिए आप अधिकृत हैं।');
    if(cityCommercialEnrollmentEnabled(r))await renderCityCommercialEnrollment(r,panel());
    if(g===epoch&&cityCommercialEnrollmentReviewEnabled(r)){const mounted=await mountCityCommercialEnrollmentReview(r,panel());if(g===epoch&&!disposed)parts.push(mounted);else mounted?.dispose?.();}
    if(cityCommercialCatalogueEnabled(r))await renderCityCommercialCatalogue(r,panel());
    if(g===epoch&&config.catalogueImportEnabled===true&&r==='/workspace/seller/catalogue'){const mounted=await mountCityCommercialCatalogueImport(r,panel());if(g===epoch&&!disposed)parts.push(mounted);else mounted?.dispose?.();}
    if(g!==epoch)return;
    if(config.privateEvidenceIntakeEnabled===true&&/^\/workspace\/(customer|seller|producer|franchise|distributor)(\/|$)/.test(r))await mountIntake(r,g);
    if(g!==epoch)return;
    if(cityCommercialOperationsEnabled(role,tab,config))parts.push(mountCityCommercialOperations(panel(),role,tab,config));
    if(cityCommercialCenterCashEnabled(role,tab,config))parts.push(mountCityCommercialCenterCash(panel(),role,tab,config));
    if(cityCommercialPosReviewEnabled(role,tab,config))parts.push(mountCityCommercialPosReview(panel(),role,tab,config));
    if(homeReturnEnabled(role,tab,config))parts.push(mountCityCommercialHomeReturns(panel(),role,tab,config));
    if(cityCommercialHomeEnabled(role,tab,config))parts.push(mountCityCommercialHome(panel(),role,tab,config));
    if(cityCommercialMembershipDocumentsEnabled(r))parts.push(mountCityCommercialMembershipDocuments(r,panel()));
    if(cityCommercialSupportEnabled(r)){parts.push(mountCityCommercialSupport(r,panel()));if(config.mode==='live'){const q=await mountCityCommercialComplaintCopy(r,panel());if(g===epoch&&!disposed)parts.push(q);else q?.dispose?.();}}
    if(healthEnabled(role,tab,config))parts.push(mountCityCommercialOpsHealth(panel(),role,tab,config));
    if(cityCommercialFinanceEnabled(role,tab,config))parts.push(mountCityCommercialFinance(panel(),role,tab,config));
    if(cityCommercialDeliveryEnabled(role,tab,config))parts.push(mountCityCommercialDelivery(panel(),role,tab,config));
    if(cityCommercialStockEnabled(role,tab,config))parts.push(mountCityCommercialStock(panel(),role,tab,config));
    if(cityCommercialAftercareEnabled(role,tab,config))parts.push(mountCityCommercialAftercare(panel(),role,tab,config));
    if(!other.childNodes.length)panel().append(N('p','यह कार्यक्षेत्र अभी स्वीकृत commercial क्षमता में उपलब्ध नहीं है।'));
    return;
  }
  if(r==='/help'){title('मदद और सुरक्षा','अपने आदेश, वापसी और खाते का हिसाब देखें।');const p=panel();p.append(link('/workspace/customer/orders','मेरे ऑर्डर और वापसी'),link('/account','मेरा खाता'),N('p','सहायता का वास्तविक संपर्क तभी दिखेगा जब संचालन टीम सत्यापित करेगी।'));if(config.mode==='live')void mountCityCommercialPublicEntity(p);if(cityCommercialSupportEnabled(r)){parts.push(mountCityCommercialSupport(r,panel()));if(config.mode==='live'){const q=await mountCityCommercialComplaintCopy(r,panel());if(g===epoch&&!disposed)parts.push(q);else q?.dispose?.();}}return;}
  if(r==='/gaon-saathi'){title('गाँव साथी','शहर से गाँव की अलग यात्रा मूल प्रोजेक्ट में सुरक्षित है। इस commercial City build में अभी सक्रिय नहीं।');panel().append(link('/','शहर के बाज़ार पर लौटें'));return;}
  title('यह रास्ता अभी उपलब्ध नहीं है','केवल सत्यापित कार्य खोलें।');panel().append(link('/','शुरुआत पर लौटें'));
 }
 function changed(){clearPrivate();if(!disposed)render();}
 window.addEventListener('hashchange',render);window.addEventListener('gramsetu:staging-session-changed',changed);
 window.addEventListener('pagehide',()=>{disposed=true;clearPrivate();window.removeEventListener('gramsetu:commercial-bag-changed',showCount);window.removeEventListener('hashchange',render);window.removeEventListener('gramsetu:staging-session-changed',changed);},{once:true});
 return render();
}
