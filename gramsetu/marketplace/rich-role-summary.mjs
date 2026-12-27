// View-only composition. No role inference, no direct network, no hidden IDs,
// no order action, stock write, payout, or generic fallback.
const n=(tag,t)=>{const a=document.createElement(tag);if(t!=null)a.textContent=String(t);return a;};
const states={REVIEW_REQUIRED:'अधिकृत रिकॉर्ड की वर्तमान जाँच बाकी है।',CAPABILITY_REVIEW_REQUIRED:'इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।',SESSION_CHANGED:'खाता बदला है। फिर खोलें।',SIGNIN_REQUIRED:'अपना सुरक्षित खाता खोलें।',ADMISSION_REVIEW_REQUIRED:'स्वतंत्र डिलीवरी भूमिका की वर्तमान मंज़ूरी बाकी है।',EXACT_SERVICE_AREA_PROJECTION_NOT_ADMITTED:'इस भूमिका की सेवा-क्षेत्र जानकारी अभी स्वीकृत नहीं।'};
const roleLabel={PRODUCER:'उत्पादक',SELLER:'विक्रेता',FRANCHISE:'शहर फ़्रेंचाइज़',DISTRIBUTOR:'वितरक',DELIVERY:'डिलीवरी पार्टनर'};
function table(rows,columns){const t=n('table'),head=n('thead'),hr=n('tr');for(const [,label] of columns){const th=n('th',label);th.scope='col';hr.append(th);}head.append(hr);const b=n('tbody');for(const row of rows){const tr=n('tr');for(const [key,,format] of columns){const td=n('td',format?format(row[key]):row[key]??'उपलब्ध नहीं');tr.append(td);}b.append(tr);}t.append(head,b);const wrap=n('div');wrap.style.overflowX='auto';wrap.append(t);return wrap;}
const yes=v=>v===true?'जाँचा':'अभी पुष्टि नहीं',qty=v=>Number.isFinite(v)?v:'उपलब्ध नहीं';
const calendarDate=new Intl.DateTimeFormat('hi-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const stockLotStatus={AVAILABLE:'उपलब्ध बैच का रिकॉर्ड',QUARANTINE:'जाँच के लिए अलग',RESERVED:'आरक्षित बैच',RECALLED:'सुरक्षा रोक',EXPIRED:'समय सीमा समाप्त',CLOSED:'बैच बंद'};
const saleSummary={CURRENT_OFFER_VERIFIED:'वर्तमान बिक्री जाँच पास; ऑर्डर पर फिर जाँच होगी',OFFER_REVIEW_REQUIRED:'बिक्री की पुष्टि बाकी',CUSTODY_ONLY_NO_SALE_AUTHORITY:'अभिरक्षा मात्र; बिक्री का अधिकार नहीं'};
const specs={
 verification:['आवेदन और स्वतंत्र पुष्टि',[['intakeStatus','आवेदन'],['policyCurrent','शर्तें',yes],['reviewAttested','स्वतंत्र समीक्षा',yes],['evidenceCurrent','प्रमाण वर्तमान',yes]]],
 supply:['आज का आपूर्ति / उत्पाद सहमति कार्य',[['productName','उत्पाद'],['variant','प्रकार'],['supplyConsent','आपूर्ति सहमति',v=>v==='CONFIRMED'?'दर्ज':'उत्पादक की पुष्टि बाकी'],['published','कैटलॉग',yes]]],
 stock:['अपने खाते के अधिकृत स्टॉक / अभिरक्षा रिकॉर्ड',[['productName','उत्पाद'],['location','स्थल'],['viewScope','अधिकार',v=>v==='OWNER'?'स्वामित्व':v==='CUSTODY'?'अभिरक्षा':'पुष्टि बाकी'],['lotStatus','बैच स्थिति',v=>stockLotStatus[v]??'पुष्टि बाकी'],['available','बैच की समीक्षा योग्य मात्रा',qty],['held','ऑर्डर के लिए आरक्षित मात्रा',qty],['saleScopeStatus','बिक्री स्थिति',v=>saleSummary[v]??'बिक्री की पुष्टि बाकी']]],
 compliance:['आज का काम · दस्तावेज़ की वैधता',[['productName','उत्पाद'],['skuCode','उत्पाद कोड'],['sellerName','विक्रेता'],['documentType','दस्तावेज़ प्रकार'],['validUntil','इस तारीख तक मान्य',value=>calendarDate.format(new Date(value+'T00:00:00Z'))]]],
 orders:['आज के आवंटित ऑर्डर कार्य',[['productName','उत्पाद'],['quantity','मात्रा',qty],['orderStatus','ऑर्डर स्थिति'],['verificationStatus','जाँच स्थिति']]],
 coverage:['स्वतंत्र समीक्षा वाला संभावित डिलीवरी क्षेत्र',[['district','जिला'],['pincode','पिन'],['dailyCapacity','समीक्षा की दैनिक सीमा',qty],['status','स्थिति',()=> 'मार्ग मंज़ूरी बाकी — होम डिलीवरी बंद']]]
};
// Reuse only the current role's existing independently approved destinations.
// Linking a scoped route does not create any assignment or action authority.
function staffNextWork(path,out,admitted){
 if(out.status!=='REVIEWED_READ_ONLY'||out.view!=='overview'||typeof admitted!=='function')return null;
 const current=key=>out.panels?.[key]?.status==='CURRENT_SCOPED_READ';
 let label,items;
 if(path==='/workspace/seller/overview'&&out.role==='SELLER'&&(current('stock')||current('orders'))){
  label='विक्रेता के अगले अधिकृत काम';items=[
   ['/workspace/seller/inventory','स्टॉक',current('stock')],
   ['/workspace/seller/products','उत्पाद सूची',true],
   ['/workspace/seller/orders','ऑर्डर की अलग जाँच',true],
   ['/workspace/seller/service-area','डिलीवरी क्षेत्र',true],
   ['/workspace/seller/billing','बिल और हिसाब',true]];
 }else if(path==='/workspace/franchise/overview'&&out.role==='FRANCHISE'&&(current('stock')||current('orders'))){
  label='फ़्रेंचाइज़ के अगले अधिकृत काम';items=[
   ['/workspace/franchise/operations','संचालन',current('stock')],
   ['/workspace/franchise/pickup-proof','केंद्र पर सामान सौंपने का काम',current('orders')],
   ['/workspace/franchise/territories','क्षेत्र देखें',true],
   ['/workspace/franchise/billing','फीस और हिसाब',true],
   ['/workspace/franchise/training','प्रशिक्षण अभ्यास',true]];
 }else if(path==='/workspace/partner/overview'&&out.role==='DELIVERY'&&current('coverage')){
  label='डिलीवरी भूमिका के अगले अधिकृत काम';items=[
   ['/workspace/partner/coverage','सेवा क्षेत्र',true],
   ['/workspace/delivery/overview','डिलीवरी आवेदन और भूमिका स्थिति',true],
   ['/workspace/delivery/documents','निजी दस्तावेज़',true]];
 }else return null;
 const nav=n('nav');nav.className='gs-action-row';nav.setAttribute('aria-label',label);nav.setAttribute('data-rich-staff-next-work',out.role);
 for(const [destination,text,eligible] of items){if(!eligible||admitted(destination)!==true)continue;const a=n('a',text);a.setAttribute('href','#'+destination);a.className='gs-action';nav.append(a);}
 if(!nav.childElementCount)return null;
 const card=n('section');card.className='gs-card';card.append(n('h2','अगला अलग काम'),n('p','हर लिंक अपनी मंज़ूर सेवा की अलग सर्वर जाँच खोलता है। नया आवंटन, होम डिलीवरी, बिक्री, भुगतान या आधिकारिक प्रशिक्षण की मंज़ूरी यहाँ नहीं मिलती।'),nav);return card;
}
export function mountRichRoleSummary(target,{path,readSummary,isCurrent,scopedNavigation,staffCapability}){
 const status=n('p','वर्तमान अधिकृत रिकॉर्ड जाँचे जा रहे हैं।');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const refresh=n('button','स्थिति फिर जाँचें');refresh.type='button';refresh.className='gs-action';const panels=n('div');target.replaceChildren(status,refresh,panels);let epoch=0,disposed=false,loading=false;
 async function load(){if(loading||disposed)return;loading=true;const v=++epoch;panels.replaceChildren();status.textContent='वर्तमान अधिकृत रिकॉर्ड जाँचे जा रहे हैं।';refresh.setAttribute('aria-disabled','true');const live=()=>!disposed&&target.isConnected&&v===epoch&&isCurrent();
 try{const out=await readSummary(path);if(!live())return;if(!out||!Object.hasOwn(roleLabel,out.role))throw Error('summary');status.textContent=out.status==='REVIEWED_READ_ONLY'?'इस खाते की '+roleLabel[out.role]+' भूमिका के नियंत्रित रीड-ओनली रिकॉर्ड।':states[out.status]||states.REVIEW_REQUIRED;
 for(const [key,panel] of Object.entries(out.panels||{})){const spec=specs[key];if(!spec||!panel)throw Error('panel');const pickup=key==='coverage'&&panel.status==='CURRENT_SCOPED_PICKUP_REVIEW',card=n('section');card.className='gs-card';card.append(n('h2',pickup?'इस टेस्ट प्रोफ़ाइल का सत्यापित पिकअप क्षेत्र':spec[0]));if(panel.status!=='CURRENT_SCOPED_READ'&&panel.status!=='CURRENT_SCOPED_PICKUP_REVIEW'){card.append(n('p',states[panel.status]||states.REVIEW_REQUIRED));panels.append(card);continue;}if(!Array.isArray(panel.rows))throw Error('rows');if(panel.rows.length===0)card.append(n('p','इस जाँचे सीमित रिकॉर्ड में कोई पंक्ति नहीं।'));else card.append(table(panel.rows,pickup?[['district','जिला'],['pincode','पिन'],['routeStatus','पिकअप मार्ग',()=> 'समीक्षा वर्तमान'],['offerCheck','बिक्री और स्टॉक',v=>v==='CURRENT_OFFER_GATE_PASSED'?'वर्तमान ऑफ़र जाँच पास':'बिक्री / स्टॉक की अलग जाँच जरूरी']]:spec[1]));if(panel.bounded)card.append(n('p','अधिक रिकॉर्ड हो सकते हैं; यह सीमित समीक्षा है, कुल संख्या नहीं।'));if(key==='supply'&&out.role==='PRODUCER'&&out.view==='supply'){
    const pending=panel.rows.filter(row=>row.supplyConsent==='AWAITING_PRODUCER').length;
    card.append(n('p',pending?'इस सूची में बाकी सहमति: '+pending+'।':'इस सूची में कोई सहमति बाकी नहीं है।'));
   }if(key==='compliance')card.append(n('p','समय रहते नया दस्तावेज़ जाँच के लिए तैयार रखें। बिक्री की पात्रता की जाँच अलग से होती है।'));if(key==='stock')card.append(n('p','सभी मौजूदा अधिकृत स्थलों के रिकॉर्ड; इनसे खरीद या बिक्री की मंज़ूरी नहीं मिलती।'));if(key==='coverage')card.append(n('p',pickup?'यह केवल मौजूदा हस्ताक्षरित परीक्षण प्रोफ़ाइल का क्षेत्र है, पूरे संगठन या सभी क्षेत्रों की सूची नहीं। क्षेत्र समीक्षा वर्तमान। कोई विशेष क्षेत्राधिकार, होम डिलीवरी, नया स्टॉक या स्लॉट आरक्षण नहीं।':'यह मार्ग संचालन या सक्रिय होम डिलीवरी की मंज़ूरी नहीं।'));panels.append(card);}
 // Next-work links require successful read-only role projection, not route
 // name or an authenticated session alone. The destination rechecks scope.
 const scopedWork=out.status==='REVIEWED_READ_ONLY'&&(
  out.role==='DISTRIBUTOR'&&path==='/workspace/distributor/overview'&&out.view==='overview'&&out.panels?.stock?.status==='CURRENT_SCOPED_READ'||
  out.role==='PRODUCER'&&((path==='/workspace/producer/overview'&&out.view==='overview')||(path==='/workspace/producer/orders'&&out.view==='supply'))&&out.panels?.supply?.status==='CURRENT_SCOPED_READ'
 );
 if(scopedWork&&live()&&typeof scopedNavigation==='function'){const nav=scopedNavigation();if(nav)panels.append(nav);}
 if(live()){const staff=staffNextWork(path,out,staffCapability);if(staff)panels.append(staff);}
 }catch{if(live()){panels.replaceChildren();status.textContent=states.REVIEW_REQUIRED;}}finally{if(live()){loading=false;refresh.removeAttribute('aria-disabled');}}}
 refresh.onclick=()=>void load();void load();return{dispose(){disposed=true;epoch++;target.replaceChildren();}};
}
