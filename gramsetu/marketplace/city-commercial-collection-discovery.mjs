// Inline rich-home read-only guest discovery: exact PIN and independent approved
// offer pages, never mixed with research references or automatically ordered.
import {validateCollectionPageArgs,validateCollectionPageResult} from './collection-page-contract.mjs';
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
export function mountCityCollectionDiscovery(panel,{mode='test',readPage,initialPin='',collection='ALL',search='',checkoutPath=null}={}){
 panel.replaceChildren();if(mode!=='test'||typeof readPage!=='function')return {dispose(){panel.replaceChildren();},readPin(){return '';}};
 let disposed=false,serial=0,busy=false,context=null,cursor=null,seen=new Set(),seenCursors=new Set();
 const title=el('h2','इस क्षेत्र में कौन से उत्पाद उपलब्ध हैं?',{id:'gs-collection-availability-title'}),note=el('p','नियंत्रित परीक्षण के जाँचे ऑफ़र। ये नीचे के शोध-संदर्भ नहीं हैं; वास्तविक बिक्री या पैसा यहाँ शुरू नहीं होगा।'),scope=el('p','पिन कोड के अनुसार ही जाँच होगी। पास का पिन स्वतः नहीं चुना जाएगा।');
 const form=el('form',null,{class:'gs-collection-query'}),pin=el('input',null,{name:'pin',type:'text',inputmode:'numeric',maxlength:'12',autocomplete:'off',placeholder:'जैसे ४५६००१',required:''}),query=el('input',null,{name:'search',type:'search',maxlength:'120',placeholder:'उत्पाद का नाम, SKU या स्थान',autocomplete:'off'}),cat=el('select',null,{name:'collection'}),origin=el('select',null,{name:'origin'}),submit=el('button','उपलब्धता जाँचें',{type:'submit',class:'gs-action'});
 pin.value=validPin(normalizedPin(initialPin))?normalizedPin(initialPin):'';query.value=normalizedSearch(search).slice(0,120);options(cat,choices);cat.value=Object.hasOwn(choices,collection)?collection:'ALL';options(origin,origins);
 const originLabel=field('गाँव की पुष्ट गतिविधि',origin);function originGate(){const allowed=['VILLAGE_ORIGIN','VILLAGE_COW_BASED'].includes(cat.value);originLabel.hidden=!allowed;origin.disabled=!allowed;if(!allowed)origin.value='ANY';}
 originGate();form.append(field('अपना पिन कोड',pin),field('उत्पाद खोज',query),field('संग्रह चुनें',cat),originLabel,submit);
 const status=el('p','पिन कोड दर्ज करके जाँचें।',{role:'status','aria-live':'polite',class:'gs-collection-status'}),grid=el('div',null,{class:'gs-collection-offer-grid'}),actions=el('div',null,{class:'gs-collection-actions'});panel.append(title,note,scope,form,status,grid,actions);
 function alive(g){return !disposed&&serial===g&&panel.isConnected;}
 function invalidate(){serial++;busy=false;submit.disabled=false;context=null;cursor=null;seen=new Set();seenCursors=new Set();grid.replaceChildren();actions.replaceChildren();status.textContent='नई जानकारी पर फिर उपलब्धता जाँचें।';}
 for(const input of [pin,query,cat,origin])input.addEventListener('input',()=>{if(input===cat)originGate();invalidate();});
 cat.addEventListener('change',originGate);
 function card(item){const c=el('article',null,{class:'gs-card gs-collection-offer'}),identity=el('div',null,{class:'gs-offer-identity'}),price=el('div',null,{class:'gs-offer-price-group'}),availability=el('div',null,{class:'gs-offer-availability'});identity.append(el('span',categories[item.category_class],{class:'gs-demo-chip'}),el('h3',item.product_name),el('p',item.public_name+' · '+item.district+' · '+item.village),el('p','मूल गतिविधि: '+activities[item.activity_claim]));price.append(el('p',item.net_quantity+' '+item.quantity_unit+' प्रति पैक · '+money(item.unit_price_minor),{class:'gs-collection-price'}),el('p','कर '+money(item.tax_per_unit_minor)+' / पैक · केंद्र शुल्क '+money(item.pickup_fee_minor)),el('p','एक पैक और केंद्र का कुल संकेत: '+money(item.unit_price_minor+item.tax_per_unit_minor+item.pickup_fee_minor)));availability.append(el('p','इस जाँच में अधिकतम '+item.max_quantity+' पैक; ऑर्डर करते समय फिर जाँच होगी।'),el('p','केंद्र: '+item.location_name),el('small','सत्यापित उत्पाद फोटो इस ऑफ़र पेज में नहीं है। कोई अनुमानित चित्र नहीं।'));c.append(identity,price,availability);
  return c;}
 async function load(append){if(busy||disposed)return;let request;const g=++serial;busy=true;submit.disabled=true;actions.replaceChildren();
  try{if(append){if(!context||!cursor)throw Error('RESTART');request={...context,p_cursor:cursor};}else{const pp=normalizedPin(pin.value),q=normalizedSearch(query.value);if(!validPin(pp)){status.textContent='छह अंकों का सही पिन कोड दर्ज करें।';pin.focus();return;}if(Array.from(q).length>120||q.split(' ').length>8||/[\u0000-\u001f\u007f]/.test(query.value)){status.textContent='अधिकतम आठ शब्द या 120 अक्षर में खोजें।';query.focus();return;}pin.value=pp;query.value=q;context={p_pin:pp,p_collection:cat.value,p_mode:mode,p_search:q,p_origin:origin.disabled?'ANY':origin.value,p_limit:12};cursor=null;seen=new Set();seenCursors=new Set();grid.replaceChildren();request={...context,p_cursor:null};}
   validateCollectionPageArgs(request,mode);status.textContent='इसी पिन और चयन के जाँचे ऑफ़र खोज रहे हैं…';const v=validateCollectionPageResult(await readPage(request),request);if(!alive(g))return;
   if(v.next_cursor!==null&&seenCursors.has(v.next_cursor))throw Error('RESTART');if(v.next_cursor!==null)seenCursors.add(v.next_cursor);
   for(const item of v.offers){if(seen.has(item.id))continue;seen.add(item.id);grid.append(card(item));}
   cursor=v.next_cursor;if(!seen.size&&cursor)status.textContent='अभी इस हिस्से में ऑफ़र नहीं मिला। जाँच आगे बाकी है; और जाँचें।';else if(!seen.size)status.textContent='इस पिन और चयन के लिए कोई जाँचा उपलब्ध ऑफ़र नहीं मिला।';else status.textContent=seen.size+' जाँचे ऑफ़र मिले।'+(cursor?' और उम्मीदवारों की जाँच बाकी है।':' इस चयन की जाँच पूरी हुई।');
   if(cursor){const more=el('button','और जाँचें',{type:'button',class:'gs-action'});more.onclick=()=>void load(true);actions.append(more);}
   if(seen.size&&checkoutPath){actions.append(el('a','सुरक्षित खरीद कार्यक्षेत्र खोलें (दाम फिर जाँचें)',{href:checkoutPath,class:'gs-action'}));}
  }catch(e){if(alive(g)){cursor=null;context=null;seen.clear();seenCursors.clear();grid.replaceChildren();actions.replaceChildren();status.textContent=e?.code==='RATE_DENIED'?'अभी जाँच की सीमा पूरी है। थोड़ी देर बाद फिर उपलब्धता जाँचें।':e?.code==='INVALID_ARGUMENTS'?'पृष्ठ की जाँच अवधि या चयन बदल गया। इन्हीं विवरणों से शुरुआत की जाँच दोबारा करें।':'जाँची उपलब्धता अभी स्पष्ट नहीं है। नया पिन / चयन देकर शुरुआत से जाँचें।';}}finally{if(alive(g)){busy=false;submit.disabled=false;}}
 }
 form.onsubmit=e=>{e.preventDefault();void load(false);};return {dispose(){disposed=true;serial++;grid.replaceChildren();actions.replaceChildren();panel.replaceChildren();},readPin(){const value=normalizedPin(pin.value);return validPin(value)?value:'';}};
}
