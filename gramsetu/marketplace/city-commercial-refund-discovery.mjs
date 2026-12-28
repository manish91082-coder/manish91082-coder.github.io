// 0222 read-only owner/assigned Finance status presentation, TEST gate only.
// Opaque session-bound handles live only in closure, never shown/stored or supplied by user.
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const states={APPROVED:'अधिकृत धनवापसी की मंज़ूरी दर्ज; भुगतान बाकी',WORKING:'धनवापसी की प्रक्रिया की सर्वर जाँच बाकी',REVIEW:'स्वतंत्र समीक्षा बाकी',BOUND:'लेखा रिकॉर्ड से जुड़ा; धनवापसी अभी सत्यापित नहीं',REFUNDED:'सर्वर के लेखे में धनवापसी सत्यापित'};
const money=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const offsetOK=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000&&n%20===0;
const rowOK=r=>exact(r,['handle','orderLabel','state','amountMinor','recordedRefundMinor','currency','kind','canonicalRecorded'])&&typeof r.handle==='string'&&SHA.test(r.handle)&&typeof r.orderLabel==='string'&&/^GS-REF-[A-F0-9]{12}$/.test(r.orderLabel)&&typeof r.state==='string'&&Object.hasOwn(states,r.state)&&Number.isSafeInteger(r.amountMinor)&&r.amountMinor>0&&r.currency==='INR'&&['RETURN','CANCELLATION'].includes(r.kind)&&r.recordedRefundMinor===(r.state==='REFUNDED'?r.amountMinor:0)&&r.canonicalRecorded===(r.state==='REFUNDED');
const el=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
export function mountCityRefundDiscovery(panel,{mode,role,expectedActor,getSession,listRefundStatus,readRefundStatus}={}){
 panel.replaceChildren();let generation=0,disposed=false,busy=false,currentOffset=0;const status=el('p','');status.role='status';const content=document.createElement('div'),refresh=el('button','स्थिति फिर जाँचें');refresh.type='button';panel.append(el('h3',role==='FINANCE_STATUS'?'आवंटित धनवापसी रिकॉर्ड':'मेरी धनवापसी की स्थिति'),el('p','केवल नियंत्रित परीक्षण का सत्यापित लेखा रिकॉर्ड। यह स्क्रीन धनवापसी शुरू, मंज़ूर या भेज नहीं सकती।'),refresh,status,content);
 const visible=()=>!disposed&&panel.isConnected&&!document.hidden&&navigator.onLine;
 const active=g=>generation===g&&visible();
 const interrupt=()=>{
  if(disposed)return;
  generation++;busy=false;
  refresh.removeAttribute('aria-disabled');
  content.replaceChildren();
  status.textContent='निजी रिकॉर्ड हटा दिए गए। धनवापसी की स्थिति फिर जाँचें।';
 };
 const visibility=()=>{if(document.hidden)interrupt();};
 const events=['gramsetu:staging-session-changed','pagehide','offline'];
 for(const event of events)window.addEventListener(event,interrupt);
 document.addEventListener('visibilitychange',visibility);
 async function verify(){if(mode!=='test'||!['OWNER','FINANCE_STATUS'].includes(role)||typeof expectedActor!=='string'||!UUID.test(expectedActor)||typeof listRefundStatus!=='function'||typeof readRefundStatus!=='function'||(await getSession())?.user?.id!==expectedActor)throw Error('REFUND_SCOPE');}
 const fail=(restoreFocus=false)=>{
  content.replaceChildren(el('p','धनवापसी की ताज़ा स्थिति अभी मालूम नहीं है।'));
  status.textContent='अधिकृत धनवापसी रिकॉर्ड सत्यापित नहीं हुआ। नए सत्र से फिर जाँचें।';
  if(restoreFocus)refresh.focus();
 };
 // A session-bound handle identifies one refund. An order label may cover several.
 // Retain only verified terms in this mount. Never substitute them for a fresh read.
 const verified=new Map();
 const conflict='पहले सत्यापित धनवापसी से ताज़ा रिकॉर्ड नहीं मिलता। सहायता से मिलान कराएँ।';
 function reconcile(r){
  const prior=verified.get(r.handle);
  if(prior)return r.canonicalRecorded&&prior.amountMinor===r.amountMinor&&prior.kind===r.kind&&prior.orderLabel===r.orderLabel;
  if(r.canonicalRecorded){
   if(verified.size>=1020)throw Error('REFUND_SCOPE_LIMIT');
   verified.set(r.handle,{amountMinor:r.amountMinor,kind:r.kind,orderLabel:r.orderLabel});
  }
  return true;
 }
 function summary(box,r){
  const recorded=role==='OWNER'&&!r.canonicalRecorded
   ?'लेखे में अभी कोई धनवापसी सत्यापित नहीं है।'
   :'लेखे में दर्ज धनवापसी: '+money(r.recordedRefundMinor);
  box.append(el('p',r.kind==='RETURN'?'वापसी का मामला':'ऑर्डर रद्द होने का मामला'),el('p',states[r.state]),el('p','मंज़ूर राशि: '+money(r.amountMinor)),el('p',recorded));
 }
 async function load(offset,origin){
  if(busy||!visible()||!offsetOK(offset))return;
  busy=true;currentOffset=offset;
  if(origin===document.activeElement)refresh.focus({preventScroll:true});
  refresh.setAttribute('aria-disabled','true');const g=++generation;content.replaceChildren();status.textContent='सर्वर की स्थिति जाँची जा रही है…';try{
 await verify();if(!active(g))return;
 const page=await listRefundStatus({offset});if(!active(g))return;
 await verify();if(!active(g))return;
 if(!exact(page,['rows','nextOffset'])||!Array.isArray(page.rows)||page.rows.length>20||!page.rows.every(rowOK)||new Set(page.rows.map(x=>x.handle)).size!==page.rows.length||(page.nextOffset!==null&&(page.nextOffset!==offset+20||!offsetOK(page.nextOffset))))throw Error('INVALID_PAGE');
 status.textContent=page.rows.length?'जाँचे रिकॉर्ड उपलब्ध हैं।':'इस पेज पर कोई अधिकृत रिकॉर्ड नहीं।';
 for(const record of page.rows){
  const row={...record};
  const prior=verified.get(row.handle);
  if(prior&&prior.orderLabel!==row.orderLabel)throw Error('REFUND_IDENTITY_CHANGED');
  const card=document.createElement('article'),detail=document.createElement('div'),open=el('button','अभी की स्थिति खोलें');
  card.className='gs-card';
  open.type='button';
  card.append(el('h4',row.orderLabel),detail,open);
  if(reconcile(row))summary(detail,row);
  else{
   detail.append(el('p',conflict));
   status.textContent='कुछ रिकॉर्ड का मिलान बाकी है।';
  }
  content.append(card);
  open.onclick=async()=>{
   if(busy||!active(g))return;
   busy=true;
   open.setAttribute('aria-disabled','true');
   detail.replaceChildren();
   status.textContent='इस धनवापसी की ताज़ा स्थिति जाँची जा रही है…';
   try{
    await verify();if(!active(g))return;
    const current=await readRefundStatus({offset,handle:row.handle});
    if(!active(g))return;
    await verify();
    if(!active(g))return;
    if(!rowOK(current)||current.handle!==row.handle||current.orderLabel!==row.orderLabel)throw Error('INVALID_ROW');
    if(current.amountMinor!==row.amountMinor||current.kind!==row.kind){
     const restoreFocus=document.activeElement===open;
     content.replaceChildren(el('p','धनवापसी की राशि या मामले का प्रकार बदल गया है। ताज़ा सूची फिर जाँचें।'));
     status.textContent='पहले देखे रिकॉर्ड से नई जानकारी का मिलान नहीं हुआ।';
     if(restoreFocus)refresh.focus();
     return;
    }
    if(!reconcile(current)){
     detail.append(el('p',conflict));
     status.textContent='इस रिकॉर्ड का मिलान बाकी है।';
     return;
    }
    detail.append(el('h5','ताज़ा सर्वर पुष्टि'));
    summary(detail,current);
    status.textContent='इस रिकॉर्ड की ताज़ा स्थिति दिख रही है।';
   }catch{if(active(g))fail(document.activeElement===open);}
   finally{if(generation===g){busy=false;open.removeAttribute('aria-disabled');}}
  };
 }
 if(page.nextOffset!==null){const next=el('button','और रिकॉर्ड देखें');next.type='button';next.onclick=()=>void load(page.nextOffset,next);content.append(next);}if(offset>0){const back=el('button','पिछला पेज');back.type='button';back.onclick=()=>void load(offset-20,back);content.append(back);}
 }catch{if(active(g))fail();}finally{if(generation===g){busy=false;refresh.removeAttribute('aria-disabled');}}}
 refresh.onclick=()=>void load(currentOffset);void load(0);return {dispose(){disposed=true;generation++;verified.clear();
  for(const event of events)window.removeEventListener(event,interrupt);
  document.removeEventListener('visibilitychange',visibility);
  panel.replaceChildren();}};
}
