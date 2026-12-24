import {RICH_CITY_BUILD} from './rich-city-build.js';
import {createRichShellBinding} from './rich-shell-binding.mjs';
import {configureCityCommercialBuyer,mountCityCommercialBuyer} from './city-commercial-buyer.js';
import {cityCommercialOperationsEnabled,mountCityCommercialOperations} from './city-commercial-operations.js';
const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const link=(path,label)=>node('a',label,{href:'#'+path,class:'gs-action'});
const roles=[['customer','खरीदार','orders'],['producer','उत्पादक','overview'],['seller','विक्रेता','orders'],['franchise','शहर फ़्रेंचाइज़ / केंद्र','operations'],['distributor','वितरक','overview'],['delivery','डिलीवरी पार्टनर','deliveries'],['ops','संचालन','overview'],['finance','वित्त','settlements'],['verifier','सत्यापन','catalogue'],['partner','स्थानीय केंद्र','deliveries']];
const sourceOptions=[["customer/overview","मेरी झलक"],["customer/orders","मेरे ऑर्डर"],["customer/cart","कार्ट preview"],["customer/wishlist","पसंद की चीज़ें"],["customer/addresses","डिलीवरी पता"],["customer/support","मदद और शिकायत"],["producer/overview","मेरी झलक"],["producer/profile","मेरा परिचय"],["producer/application","आवेदन"],["producer/products","मेरे उत्पाद"],["producer/orders","ऑर्डर"],["producer/settlements","हिसाब"],["producer/verification","जाँच की स्थिति"],["seller/overview","मेरी झलक"],["seller/application","व्यवसाय पंजीकरण"],["seller/products","उत्पाद सूची"],["seller/add-product","नया उत्पाद"],["seller/inventory","स्टॉक"],["seller/orders","ऑर्डर"],["seller/service-area","डिलीवरी क्षेत्र"],["seller/billing","बिल और हिसाब"],["partner/overview","मेरी झलक"],["partner/application","पार्टनर पंजीकरण"],["partner/delivery-application","डिलीवरी पंजीकरण"],["partner/tasks","मेरे काम"],["partner/coverage","सेवा क्षेत्र"],["partner/deliveries","डिलीवरी"],["partner/settlement","सेवा का हिसाब"],["partner/training","काम सीखें"],["franchise/overview","मेरी झलक"],["franchise/territories","क्षेत्र देखें"],["franchise/application","आवेदन"],["franchise/operations","संचालन"],["franchise/billing","फीस और हिसाब"],["franchise/training","प्रशिक्षण"],["ops/overview","नियंत्रण कक्ष"],["ops/verification","विक्रेता जाँच"],["ops/catalogue","कैटलॉग"],["ops/legacy-images","पुरानी 584 image library"],["ops/orders","ऑर्डर"],["ops/logistics","परिवहन"],["ops/finance","बिलिंग और भुगतान"],["ops/partners","पार्टनर नेटवर्क"],["ops/ai","AI सहायता"],["ops/audit","ऑडिट रिकॉर्ड"],["ops/media-review","चित्र QA समीक्षा"],["ops/system","MP Master / सेटिंग"]];
const buyerRoutes=new Set(['/commercial-city','/workspace/customer/cart','/workspace/customer/orders','/workspace/customer/overview','/workspace/customer']);
const actorValid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export async function createRichCityShell(){
 // Only reviewed new config is accepted by the manifest binding. Neither
 // rejected config nor legacy direct transport may fall back to private APIs.
 let audience='unavailable',cfg=null,current=null,binding=null,bindPending=null;
 let serial=0,panelMount=null,buyerMount=null,buyerHost=null,lastPath='',mountedHost=null;
 const handles=p=>p==='/commercial-city'||p==='/account'||p==='/join'||p==='/workspaces'||p==='/franchise'||p.startsWith('/apply/')||p.startsWith('/workspace/')||p.startsWith('/gaon-saathi');
 const routeAllowed=(lane,name)=>binding?.enabledRoute(lane,name)===true;
 const privateAllowed=()=>cfg?.enabled===true&&audience==='protected';
 const buyerAllowed=p=>p==='/commercial-city'?routeAllowed('guest','list_city_commercial_pickup_offers'):
   p==='/workspace/customer/cart'?['list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'].every(n=>routeAllowed('private',n)):
   buyerRoutes.has(p)&&routeAllowed('private','list_my_city_commercial_orders');
 const sellerAllowed=p=>p==='/workspace/seller/orders'&&['list_my_city_commercial_operations_work','accept_city_commercial_pickup_order'].every(n=>routeAllowed('private',n));
 function disposePanel(){panelMount?.dispose?.();panelMount=null;}
 function clearPrivate(){
  serial++;disposePanel();buyerMount?.dispose?.();buyerMount=null;buyerHost=null;current=null;cfg=null;audience='unavailable';
  // Clear credentials, receipts, custody proof and any private panel immediately,
  // not only on the next RPC. No cached view is restored without fresh bind.
  if(mountedHost?.isConnected){mountedHost.replaceChildren(node('p','खाते की स्थिति फिर जाँची जा रही है।',{role:'status'}));}
 }
 function resetIdentity(){clearPrivate();}
 function prepare(p){serial++;disposePanel();if(!buyerRoutes.has(p))buyerMount?.hide?.();lastPath=p;mountedHost=null;}
 const refresh=()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
 let channel=null;try{channel=new BroadcastChannel('gramsetu-rich-account-session-v1');channel.onmessage=e=>{if(e.data==='changed'){clearPrivate();if(!document.hidden)refresh();}};}catch{}
 function notifyLocalIdentity(){try{channel?.postMessage('changed');localStorage.setItem('gramsetu-rich-account-session-v1',crypto.randomUUID());}catch{}refresh();}
 window.addEventListener('storage',e=>{if(e.key==='gramsetu-rich-account-session-v1'){clearPrivate();if(!document.hidden)refresh();}});
 document.addEventListener('visibilitychange',()=>{clearPrivate();if(!document.hidden)refresh();});
 window.addEventListener('focus',()=>{if(!document.hidden){clearPrivate();refresh();}});
 window.addEventListener('pageshow',e=>{if(e.persisted){clearPrivate();refresh();}});
 window.addEventListener('pagehide',()=>{clearPrivate();channel?.close();},{once:true});
 try{binding=await createRichShellBinding({config:RICH_CITY_BUILD,onClearPrivate:clearPrivate});}catch{}
 async function ensureBinding(){
  if(current)return current;if(!binding)return null;
  if(!bindPending)bindPending=(async()=>{try{const v=await binding.bind();if(document.hidden)return null;current=v;audience=v.audience;cfg=v.config;if(cfg.enabled)configureCityCommercialBuyer(cfg);return v;}catch{clearPrivate();return null;}finally{bindPending=null;}})();
  return bindPending;
 }
 await ensureBinding();
 function heading(host,title,detail){host.replaceChildren(node('h1',title),node('p',detail));}
 function blocked(host,reason){heading(host,'यह सुविधा अभी उपलब्ध नहीं है',reason);host.append(link('/commercial-city','वर्तमान उपलब्धता देखें'),link('/workspaces','कार्य क्षेत्रों की जानकारी'),link('/','मुख्य बाज़ार'));}
 function roleInfo(host){const grid=node('div',null,{class:'gs-grid'});for(const [id,title,tab] of roles){const card=node('article',null,{class:'gs-card'});card.append(node('h2',title),node('p',id==='customer'&&privateAllowed()?'अपने खाते से जाँचे ऑर्डर।':id==='seller'&&privateAllowed()?'सर्वर से आवंटित स्वीकार कार्य।':'सुविधा की सक्रियता और पात्रता की अलग जाँच जरूरी है।'));const options=sourceOptions.filter(([path])=>path.startsWith(id+'/'));for(const [path,label] of options){const supported=privateAllowed()&&(buyerAllowed('/workspace/'+path)||sellerAllowed('/workspace/'+path));card.append(link('/workspace/'+path,label+(supported?' · नियंत्रित टेस्ट':' · अभी बंद')));}if(!options.length)card.append(link('/workspace/'+id+'/'+tab,'कार्य क्षेत्र देखें · अभी बंद'));grid.append(card);}host.append(grid);}
 async function mount(p,host){
  if(!host||p!==lastPath)return;mountedHost=host;await ensureBinding();if(!host.isConnected||p!==lastPath||document.hidden)return;const token=serial,active=()=>token===serial&&host.isConnected&&p===lastPath&&!document.hidden;
  if(p==='/workspaces'||p==='/join'||p==='/franchise'){
   heading(host,'GramSetu के कार्य क्षेत्र','हर भूमिका अलग सत्यापित अधिकारों से खुलेगी। आवेदन और कार्य अभी केवल स्वीकृत परीक्षण क्षमता में।');roleInfo(host);return;
  }
  if(p.startsWith('/gaon-saathi')){blocked(host,'गाँव साथी की मूल योजना सुरक्षित है। इस गाँव से शहर MVP में अभी सक्रिय नहीं।');return;}
  if(audience==='unavailable'||!cfg){blocked(host,'सर्वर की स्वीकृत व्यावसायिक क्षमता की पुष्टि नहीं हुई। कैटलॉग शोध संदर्भ उपलब्ध हैं, खरीद या खाता सक्रिय नहीं।');return;}
  if((p==='/commercial-city'||privateAllowed()&&buyerRoutes.has(p))&&buyerAllowed(p)){
   heading(host,p==='/commercial-city'?'वर्तमान उत्पाद उपलब्धता':'मेरा थैला और ऑर्डर',audience==='public'?'नियंत्रित देखने का परीक्षण। वास्तविक खरीद नहीं।':'नियंत्रित शहर पिकअप परीक्षण। पैसा, डिलीवरी और वास्तविक बिक्री अभी बंद।');
   if(!buyerHost)buyerHost=node('section',null);host.append(buyerHost);
   if(!buyerMount)buyerMount=mountCityCommercialBuyer(p,buyerHost);else buyerMount.navigate(p);return;
  }
  if(!privateAllowed()){blocked(host,'यह केवल देखने की समीक्षा है। खाता, आवेदन, निजी ऑर्डर और भुगतान उपलब्ध नहीं।');return;}
  if(p==='/account'){
   heading(host,'मेरा खाता','केवल जारी किए अधिकृत परीक्षण खाते का प्रवेश।');
   const status=node('p','खाता सेवाओं की जाँच हो रही है।',{role:'status'});host.append(status);let session;
   try{session=await cfg.getSession();}catch{if(active())status.textContent='खाता सेवा उपलब्ध नहीं।';return;}if(!active())return;
   if(actorValid(session?.user?.id)){status.textContent='आप अपने खाते में हैं।';const out=node('button','साइन आउट करें',{type:'button',class:'gs-action'});const auth=current?.auth;if(!routeAllowed('auth','logout')||!auth){host.append(node('p','इस परीक्षण में साइन आउट सेवा स्वीकृत नहीं है।'));return;}out.onclick=async()=>{out.disabled=true;try{await auth.signOut();notifyLocalIdentity();}catch{clearPrivate();if(host.isConnected)host.append(node('p','खाता स्थिति स्पष्ट नहीं है। फिर खोलें।'));}};host.append(out,link('/workspace/customer/orders','मेरे ऑर्डर'));return;}
   const auth=current?.auth;if(!routeAllowed('auth','signin')||!auth){status.textContent='इस परीक्षण में साइन इन उपलब्ध नहीं है।';return;}status.textContent='अपने अधिकृत खाते से साइन इन करें।';
   const form=node('form'),email=node('input',null,{type:'email',name:'email',autocomplete:'username',required:'',maxlength:'254'}),pass=node('input',null,{type:'password',name:'password',autocomplete:'current-password',required:'',maxlength:'512'}),el=node('label','ईमेल'),pl=node('label','पासवर्ड'),submit=node('button','साइन इन',{type:'submit',class:'gs-action'});el.append(email);pl.append(pass);form.append(el,pl,submit);host.append(form);form.onsubmit=async e=>{e.preventDefault();if(!active())return;submit.disabled=true;try{await auth.signIn(email.value,pass.value);form.reset();notifyLocalIdentity();}catch{clearPrivate();if(host.isConnected)host.append(node('p','साइन इन की स्थिति स्पष्ट नहीं है। फिर खोलें।'));}finally{pass.value='';if(active())submit.disabled=false;}};return;
  }
  if(p.startsWith('/workspace/')){
   const [,_,role,tab]=p.split('/');const detail=roles.find(x=>x[0]===role);
   if(!detail){blocked(host,'यह भूमिका सत्यापित नहीं है।');return;}
   // Existing canonical operation validates actor/route and never trusts visible
   // role labels. No other role or legacy fixture dashboard is mounted.
   if(sellerAllowed(p)&&cityCommercialOperationsEnabled(role,tab,cfg)){heading(host,detail[1]+' कार्यक्षेत्र','केवल सर्वर से आवंटित अधिकृत काम।');const target=node('section');host.append(target);panelMount=mountCityCommercialOperations(target,role,tab,cfg);return;}
   blocked(host,detail[1]+' की इस सुविधा का अलग सर्वर, पात्रता और ऑपरेशन सत्यापन बाकी है।');return;
  }
  blocked(host,'पंजीकरण और व्यवसाय सक्रियता की अलग जाँच बाकी है। जानकारी यहाँ से अनधिकृत रूप से नहीं ली जाएगी।');
 }
 function decoratePublic(p,root){
  if(p==='/'||p.startsWith('/browse/')||p.startsWith('/product/')||p==='/search'){
   const target=root.querySelector('#app-main');if(!target)return;
   const card=node('section',null,{class:'gs-card','data-rich-city-discovery-note':'true'});
   card.append(node('h2','संदर्भ और वर्तमान उपलब्धता अलग हैं'),node('p','कैटलॉग में शोध से मिले संदर्भ हैं; गाँव की उत्पत्ति, विक्रेता, स्टॉक, कीमत और सेवा की पुष्टि के बाद ही खरीद की क्षमता बनती है।'),link('/commercial-city','पिन कोड से वर्तमान उपलब्धता देखें'));
   if(p==='/'){const sections=target.querySelector('[data-home-collections]');if(sections)sections.after(card);else target.append(card);}else target.prepend(card);
  }
 }
 return Object.freeze({get audience(){return audience;},handles,prepare,mount,resetIdentity,decoratePublic});
}
