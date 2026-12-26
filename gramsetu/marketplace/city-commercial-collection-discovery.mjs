// Inline rich-home read-only guest discovery: exact PIN and independent approved
// offer pages, never mixed with research references or automatically ordered.
import {appendCityFoodLabelNotice,readReviewedFoodLabel} from './city-commercial-public-disclosure.js';
import {validateCollectionPageArgs,validateCollectionPageResult,collectionComparablePrice} from './collection-page-contract.mjs';
const choices={ALL:'सभी श्रेणियाँ',VILLAGE_ORIGIN:'गाँव के उत्पाद',MP_LOCAL_FOOD:'प्रदेश के खास स्वाद',MP_ART_HANDLOOM:'कला, हस्तशिल्प और हैंडलूम',VILLAGE_COW_BASED:'गौ-आधारित उत्पाद (गाँव की अलग श्रेणी)'};
const origins={ANY:'सभी पुष्ट गतिविधियाँ',GROWN:'गाँव में उगा',MADE_OR_PROCESSED:'गाँव में बना / प्रसंस्कृत',PACKED:'गाँव में पैक हुआ'};
const activities={GROWN:'उगाया गया',HARVESTED:'कटाई हुई',MADE:'बनाया गया',PROCESSED:'प्रसंस्करण',PACKED:'पैक हुआ',ASSEMBLED:'संयोजित'};
const categories={VILLAGE_NONFOOD:'गाँव · गैर-खाद्य',VILLAGE_FOOD:'गाँव · खाद्य',VILLAGE_COW_BASED:'गौ-आधारित',MP_FOOD_SPECIALTY:'प्रदेश का खास स्वाद',MP_ART_HANDLOOM:'कला / हैंडलूम'};
const normalizedPin=v=>String(v??'').normalize('NFKC').trim().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x0966));
const validPin=v=>/^[1-9][0-9]{5}$/.test(v);
const normalizedSearch=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const money=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const el=(tag,value,attrs={})=>{const n=document.createElement(tag);if(value!==null)n.textContent=value;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const options=(select,values)=>{for(const [value,label] of Object.entries(values)){const o=el('option',label,{value});select.append(o);}};
const field=(text,input)=>{const label=el('label',text);label.append(input);return label;};
export function mountCityCollectionDiscovery(panel,{mode='test',readPage,readFoodLabel,initialPin='',collection='ALL',search='',checkoutPath=null,canCheckout=null,checkoutNeedsSignIn=null,onCheckout=null}={}){
 panel.replaceChildren();if(mode!=='test'||typeof readPage!=='function')return {dispose(){panel.replaceChildren();},readPin(){return '';}};
 let disposed=false,serial=0,busy=false,context=null,cursor=null,seen=new Set(),seenCursors=new Set();
 const title=el('h2','इस क्षेत्र में कौन से उत्पाद उपलब्ध हैं?',{id:'gs-collection-availability-title'}),note=el('p','नियंत्रित परीक्षण के जाँचे ऑफ़र। ये नीचे के शोध-संदर्भ नहीं हैं; वास्तविक बिक्री या पैसा यहाँ शुरू नहीं होगा।'),scope=el('p','पिन कोड के अनुसार ही जाँच होगी। पास का पिन स्वतः नहीं चुना जाएगा।');
 const form=el('form',null,{class:'gs-collection-query',novalidate:''}),pin=el('input',null,{name:'pin',type:'text',inputmode:'numeric',maxlength:'12',autocomplete:'off',placeholder:'जैसे ४५६००१',required:''}),query=el('input',null,{name:'search',type:'search',maxlength:'120',placeholder:'उत्पाद का नाम, SKU या स्थान',autocomplete:'off'}),cat=el('select',null,{name:'collection'}),origin=el('select',null,{name:'origin'}),submit=el('button','उपलब्धता जाँचें',{type:'submit',class:'gs-action'});
 pin.value=validPin(normalizedPin(initialPin))?normalizedPin(initialPin):'';query.value=normalizedSearch(search).slice(0,120);options(cat,choices);cat.value=Object.hasOwn(choices,collection)?collection:'ALL';options(origin,origins);
 const originLabel=field('गाँव की पुष्ट गतिविधि',origin);function originGate(){const allowed=['VILLAGE_ORIGIN','VILLAGE_COW_BASED'].includes(cat.value);originLabel.hidden=!allowed;origin.disabled=!allowed;if(!allowed)origin.value='ANY';}
 const pinError=el('p',null,{id:'gs-collection-pin-error',hidden:''});
 const searchError=el('p',null,{id:'gs-collection-search-error',hidden:''});
 const pinField=el('div',null),searchField=el('div',null);
 pinField.append(field('अपना पिन कोड',pin),pinError);
 searchField.append(field('उत्पाद खोज',query),searchError);
 originGate();form.append(pinField,searchField,field('संग्रह चुनें',cat),originLabel,submit);
 const status=el('p','पिन कोड दर्ज करके जाँचें।',{role:'status','aria-live':'polite',tabindex:'-1',class:'gs-collection-status'}),resultScope=el('p',null,{'data-collection-result-scope':'true',hidden:''}),grid=el('div',null,{class:'gs-collection-offer-grid'}),actions=el('div',null,{class:'gs-collection-actions'});panel.append(title,note,scope,form,status,resultScope,grid,actions);
 function alive(g){return !disposed&&serial===g&&panel.isConnected;}
 const checkoutReady=()=>!!checkoutPath&&(typeof canCheckout!=='function'||canCheckout()===true);
 function clearCheckout(){if(context&&!sameSelection(context)){invalidate();return;}actions.querySelector('[data-collection-checkout]')?.remove();actions.querySelector('[data-collection-checkout-closed]')?.remove();if(seen.size){const needsSignIn=typeof checkoutNeedsSignIn==='function'&&checkoutNeedsSignIn()===true;const note=el('p',needsSignIn?'खरीद के लिए अधिकृत खाते में साइन इन करें। उपलब्धता केवल देखें।':'खरीद की पूरी जाँची क्षमता अभी उपलब्ध नहीं। उपलब्धता केवल देखें।',{'data-collection-checkout-closed':'true','role':'note'});if(needsSignIn)note.append(el('a','साइन इन करें',{href:'#/account',class:'gs-action'}));actions.append(note);}}
 function currentSelection(){const p_pin=normalizedPin(pin.value),p_search=normalizedSearch(query.value),p_collection=cat.value,p_origin=origin.disabled?'ANY':origin.value;return {p_pin,p_collection,p_mode:mode,p_search,p_origin,p_limit:12};}
 function validSearch(q){return Array.from(q).length<=120&&q.split(' ').length<=8&&!/[\u0000-\u001f\u007f]/.test(query.value);}
 function sameSelection(expected){if(!expected)return false;const now=currentSelection();return validPin(now.p_pin)&&validSearch(now.p_search)&&Object.keys(now).every(k=>now[k]===expected[k]);}
 function clearResult(){context=null;cursor=null;seen=new Set();seenCursors=new Set();grid.replaceChildren();actions.replaceChildren();resultScope.replaceChildren();resultScope.hidden=true;}
 function invalidate(){serial++;busy=false;submit.removeAttribute('aria-disabled');clearResult();status.textContent='नई जानकारी पर फिर उपलब्धता जाँचें।';}
 function clearFieldError(input,error){
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
  error.hidden=true;
  error.textContent='';
 }
 function showFieldError(input,error,message){
  error.textContent=message;
  error.hidden=false;
  input.setAttribute('aria-invalid','true');
  input.setAttribute('aria-describedby',error.id);
  status.textContent='दर्ज जानकारी ठीक करके फिर जाँचें।';
  input.focus();
 }
 for(const input of [pin,query,cat,origin])for(const event of ['input','change'])input.addEventListener(event,()=>{
  if(input===pin)clearFieldError(pin,pinError);
  if(input===query)clearFieldError(query,searchError);
  if(input===cat)originGate();
  if(!sameSelection(context))invalidate();
 });

 function card(item){const c=el('article',null,{class:'gs-card gs-collection-offer'}),identity=el('div',null,{class:'gs-offer-identity'}),price=el('div',null,{class:'gs-offer-price-group'}),availability=el('div',null,{class:'gs-offer-availability'});identity.append(el('span',categories[item.category_class],{class:'gs-demo-chip'}),el('h3',item.product_name),el('p','पैक कोड: '+item.sku_code),el('p',item.public_name+' · '+item.district+' · '+item.village),el('p','मूल गतिविधि: '+activities[item.activity_claim]));price.append(el('p',item.net_quantity+' '+item.quantity_unit+' प्रति पैक · '+money(item.unit_price_minor),{class:'gs-collection-price'}),el('p','कर '+money(item.tax_per_unit_minor)+' / पैक · केंद्र शुल्क '+money(item.pickup_fee_minor)),el('p','एक पैक और केंद्र का कुल संकेत: '+money(item.unit_price_minor+item.tax_per_unit_minor+item.pickup_fee_minor)));const comparable=collectionComparablePrice(item);price.append(el('p',comparable?'बराबर मात्रा का भाव: '+(comparable.lessThanPaisa?money(1)+' से कम':money(comparable.minor))+' / '+comparable.baseLabel+' (कर सहित, केंद्र शुल्क अलग)':'इस इकाई या मात्रा के लिए बराबर भाव उपलब्ध नहीं।',{'data-comparable-price':'true'}));availability.append(el('p','इस जाँच में अधिकतम '+item.max_quantity+' पैक; ऑर्डर करते समय फिर जाँच होगी।'),el('p','केंद्र: '+item.location_name),el('small','इस पैक की सत्यापित फ़ोटो यहाँ उपलब्ध नहीं है।'));c.append(identity,price,availability);
  appendCityFoodLabelNotice(c,item.category_class,null,typeof readFoodLabel==='function'?()=>readReviewedFoodLabel(readFoodLabel,item.id,item.revision):null);
  return c;}
 async function load(append,trigger=null){if(busy||disposed)return;originGate();if(append&&!sameSelection(context)){invalidate();return;}let request;const g=++serial;busy=true;submit.setAttribute('aria-disabled','true');
  const restoreFocus=append&&trigger!==null&&document.activeElement===trigger;
  if(restoreFocus)status.focus();
  actions.replaceChildren();
  try{if(append){if(!context||!cursor)throw Error('RESTART');request={...context,p_cursor:cursor};}else{
   clearResult();
   clearFieldError(pin,pinError);
   clearFieldError(query,searchError);
   const fresh=currentSelection();
   if(!validPin(fresh.p_pin)){
    showFieldError(pin,pinError,'छह अंकों का सही पिन कोड दर्ज करें।');
    return;
   }
   if(!validSearch(fresh.p_search)){
    showFieldError(query,searchError,'अधिकतम आठ शब्द या 120 अक्षर में खोजें।');
    return;
   }
   pin.value=fresh.p_pin;
   query.value=fresh.p_search;
   context=fresh;
   request={...context,p_cursor:null};
  }
   validateCollectionPageArgs(request,mode);status.textContent='इसी पिन और चयन के जाँचे ऑफ़र खोज रहे हैं…';const raw=await readPage(request);if(!alive(g))return;if(!sameSelection(request)){invalidate();return;}const v=validateCollectionPageResult(raw,request);
   resultScope.textContent='जाँचा क्षेत्र: पिन कोड '+request.p_pin+' · '+choices[request.p_collection]+(request.p_origin!=='ANY'?' · '+origins[request.p_origin]:'')+(request.p_search?' · खोज: '+request.p_search:'');resultScope.hidden=false;
   if(v.next_cursor!==null&&seenCursors.has(v.next_cursor))throw Error('RESTART');if(v.next_cursor!==null)seenCursors.add(v.next_cursor);
   let firstNewCard=null;
   for(const item of v.offers){
    if(seen.has(item.id))continue;
    seen.add(item.id);
    const offerCard=card(item);
    firstNewCard??=offerCard;
    grid.append(offerCard);
   }
   cursor=v.next_cursor;
   if(!seen.size&&cursor){
    status.textContent='अभी इस हिस्से में ऑफ़र नहीं मिला। जाँच आगे बाकी है; और जाँचें।';
   }else if(!seen.size){
    const filtered=request.p_search!==''||request.p_collection!=='ALL'||request.p_origin!=='ANY';
    status.textContent=filtered?'इस खोज में सामान नहीं मिला।':'इस पिन पर पिकअप की पुष्टि नहीं है।';
    if(filtered){
     const reset=el('button','खोज और फ़िल्टर हटाएँ',{type:'button',class:'gs-action'});
     reset.onclick=()=>{
      query.value='';
      cat.value='ALL';
      originGate();
      invalidate();
      query.focus();
     };
     actions.append(reset);
    }else{
     const changePin=el('button','दूसरा पिन डालें',{type:'button',class:'gs-action'});
     changePin.onclick=()=>{pin.focus();pin.select();};
     actions.append(changePin);
    }
   }else{
    status.textContent=seen.size+' जाँचे ऑफ़र मिले।'+(cursor?' और उम्मीदवारों की जाँच बाकी है।':' इस चयन की जाँच पूरी हुई।');
   }
   if(cursor){const more=el('button','और जाँचें',{type:'button',class:'gs-action'});more.onclick=()=>void load(true,more);actions.append(more);}
   if(seen.size){if(checkoutReady()){const checkout=el('a','सुरक्षित खरीद कार्यक्षेत्र खोलें (पिन साथ, दाम/स्टॉक फिर जाँचें)',{href:checkoutPath,class:'gs-action','data-collection-checkout':'true'});checkout.addEventListener('click',ev=>{if(!alive(g)||!sameSelection(context)){ev.preventDefault();invalidate();return;}if(!checkoutReady()||!context||!validPin(context.p_pin)||typeof onCheckout==='function'&&onCheckout(context.p_pin)!==true){ev.preventDefault();clearCheckout();}});actions.append(checkout);}else clearCheckout();}
   const firstHeading=firstNewCard?.querySelector('h3');
   if(restoreFocus&&document.activeElement===status&&firstHeading){
    firstHeading.tabIndex=-1;
    firstHeading.focus();
   }
  }catch(e){if(alive(g)){if(request&&!sameSelection(request)){invalidate();return;}clearResult();status.textContent=e?.code==='RATE_DENIED'?'अभी जाँच की सीमा पूरी है। थोड़ी देर बाद फिर उपलब्धता जाँचें।':e?.code==='INVALID_ARGUMENTS'?'पृष्ठ की जाँच अवधि या चयन बदल गया। इन्हीं विवरणों से शुरुआत की जाँच दोबारा करें।':'अभी जाँच नहीं हो सकी। फिर जाँचें।';}}finally{if(alive(g)){busy=false;submit.removeAttribute('aria-disabled');}}
 }
 form.onsubmit=e=>{e.preventDefault();void load(false);};return {clearCheckout,dispose(){disposed=true;serial++;grid.replaceChildren();actions.replaceChildren();panel.replaceChildren();},readPin(){const value=normalizedPin(pin.value);return validPin(value)?value:'';}};
}
