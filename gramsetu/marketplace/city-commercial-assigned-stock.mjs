// Detached 0215 opaque reviewed packet presentation. Never expose canonical
// identifiers, evidence SHA, operation args, or grant IDs to the browser.
// Exact actor-bound list/action adapter is required; no legacy fallback.
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const qty=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000;
const text=v=>typeof v==='string'&&v.trim()&&v.length<=300;
const codes={RECEIVE:'receive_city_commercial_source_inventory',INSPECT:'inspect_city_commercial_source_inventory',DISPATCH:'dispatch_city_inventory_custody',CUSTODY_RECEIVE:'receive_city_inventory_custody'};
const titles={RECEIVE:'मूल स्थल पर माल अलग रखें',INSPECT:'स्वतंत्र मात्रा और हालत जाँच',DISPATCH:'अधिकृत माल भेजें',CUSTODY_RECEIVE:'अधिकृत स्थान पर माल प्राप्त करें'};
const el=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n;};
const actor=s=>s?.user?.id;
const expiryLabel=new Intl.DateTimeFormat('hi-IN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Kolkata'});
export function mountAssignedCityStock(panel,{kind,config,expectedActor,listApprovedStockPackets,actApprovedStockPacket,clock=Date.now,packetOutcomes=new Map()}={}){
 let generation=0,busy=false,loading=false,closed=false;panel.replaceChildren();
 const status=el('p','');status.role='status';status.tabIndex=-1;const cards=document.createElement('div'),refresh=el('button','स्थिति फिर जाँचें');refresh.type='button';panel.append(el('h3',titles[kind]||'जाँचा आवंटन'),status,refresh,cards);
 const active=g=>!closed&&generation===g&&panel.isConnected;
 const valid=p=>exact(p,['action_handle','operation','label_hi','planned_quantity','accepted_quantity','site_label_hi','expires_at','status'])&&p.operation===codes[kind]&&uuid(p.action_handle)&&qty(p.planned_quantity)&&(p.accepted_quantity===null||qty(p.accepted_quantity)&&p.accepted_quantity<=p.planned_quantity)&&text(p.label_hi)&&text(p.site_label_hi)&&typeof p.expires_at==='string'&&Number.isFinite(Date.parse(p.expires_at))&&Date.parse(p.expires_at)>clock()&&['PENDING','ALREADY_APPLIED'].includes(p.status);
 async function verify(){if(actor(await config.getSession())!==expectedActor)throw Error('ACTOR_CHANGED');}
 const fail=()=>{cards.replaceChildren();status.textContent='स्वतंत्र आवंटित रिकॉर्ड की पुष्टि नहीं मिली। कोई नया काम नहीं भेजा जाएगा।';};
 async function readCurrentRows(g){
  if(!Object.hasOwn(titles,kind)||config?.mode!=='test'||!uuid(expectedActor)||typeof listApprovedStockPackets!=='function'||typeof actApprovedStockPacket!=='function')throw Error('GATE');
  await verify();
  if(!active(g))return null;
  const raw=await listApprovedStockPackets({p_limit:20});
  await verify();
  if(!active(g))return null;
  if(!Array.isArray(raw)||raw.length>20)throw Error('INVALID_PACKETS');
  const rows=raw.filter(p=>p?.operation===codes[kind]);
  if(rows.some(p=>!valid(p))||new Set(rows.map(p=>p.action_handle)).size!==rows.length)throw Error('INVALID_PACKETS');
  return rows;
 }
 async function load(){
  if(busy||loading||closed)return;
  loading=true;
  refresh.setAttribute('aria-disabled','true');
  const g=++generation;
  cards.replaceChildren();
  status.textContent='जाँचे आवंटन खुल रहे हैं…';
  try{
   const rows=await readCurrentRows(g);
   if(rows&&active(g))render(rows,g);
  }catch{if(active(g))fail();}
  finally{loading=false;if(!closed)refresh.removeAttribute('aria-disabled');}
 }
 function render(rows,g,changed=false){
  cards.replaceChildren();
  status.textContent=changed?'आवंटन बदल गया है। नए विवरण जाँचकर फिर पुष्टि करें।'
   :rows.length?'अधिकृत आवंटन; वास्तविक मात्रा या हालत अलग हो तो नई स्वतंत्र समीक्षा कराएँ।':'अभी कोई चालू स्वतंत्र आवंटन नहीं।';
  for(const p of rows){
   const card=document.createElement('article');
   card.className='gs-card';
   card.append(el('h4',p.label_hi),el('p',p.site_label_hi),el('p',p.accepted_quantity!==null?`गिनी/निर्धारित मात्रा ${p.planned_quantity} · स्वीकार ${p.accepted_quantity} · अलग ${p.planned_quantity-p.accepted_quantity}`:`निर्धारित मात्रा ${p.planned_quantity}`));
   cards.append(card);
   if(p.status==='ALREADY_APPLIED'){
    packetOutcomes.set(p.action_handle,'ALREADY_APPLIED');
    card.append(el('p','सर्वर ने यह काम दर्ज होने की पुष्टि की।'));
    continue;
   }
   const outcome=packetOutcomes.get(p.action_handle);
   if(outcome){
    card.append(el('p',outcome==='ALREADY_APPLIED'?
     'सर्वर ने पहले यह काम दर्ज होने की पुष्टि की थी। इसे फिर दर्ज न करें।':
     'पिछले प्रयास की पुष्टि बाकी। नई स्थिति जाँचें, दोबारा स्वतः नहीं भेजा जाएगा।'));
    continue;
   }
   const expires=el('time',expiryLabel.format(new Date(p.expires_at)));
   expires.dateTime=p.expires_at;
   const deadline=el('p','पुष्टि का अंतिम समय (भारतीय समय): ');
   deadline.append(expires);
   card.append(deadline);
   const form=document.createElement('form'),label=el('label','मैं सामने मिली / भेजी मात्रा और हालत से इस स्वतंत्र आवंटन का मिलान करता/करती हूँ।'),check=document.createElement('input'),button=el('button','जाँचा काम दर्ज करें');
   check.type='checkbox';check.required=true;button.type='submit';label.prepend(check);form.append(label,button);card.append(form);
   form.onsubmit=async e=>{
    e.preventDefault();
    if(busy||!active(g)||!check.checked)return;
    const submittedWithFocus=form.contains(document.activeElement);
    busy=true;form.inert=true;refresh.disabled=true;
    status.textContent='दर्ज करने से पहले आवंटन की नवीन स्थिति जाँची जा रही है…';
    if(submittedWithFocus)status.focus();
    let inspected=null,changedSelection=false;
    try{
     const rows=await readCurrentRows(g);
     if(!rows||!active(g))return;
     const current=rows.find(row=>row.action_handle===p.action_handle);
     const pending=current?.status==='PENDING';
     changedSelection=pending&&(!valid(p)||p.label_hi!==current.label_hi||p.site_label_hi!==current.site_label_hi||
      p.planned_quantity!==current.planned_quantity||p.accepted_quantity!==current.accepted_quantity||
      Date.parse(p.expires_at)!==Date.parse(current.expires_at));
     if(!pending||changedSelection||packetOutcomes.has(p.action_handle)){
      inspected=rows;
      return;
     }
     packetOutcomes.set(p.action_handle,'AWAITING_READBACK');
     status.textContent='स्वतंत्र आवंटन का काम सर्वर पर दर्ज हो रहा है…';
     const result=await actApprovedStockPacket({p_handle:p.action_handle,p_confirmed:true});
     if(!exact(result,['status'])||!['APPLIED','ALREADY_APPLIED'].includes(result.status))throw Error('READBACK_REQUIRED');
     await verify();
     if(active(g))status.textContent='काम का परिणाम मिला; स्वतंत्र नवीन स्थिति फिर जाँचना जरूरी है।';
    }catch{if(active(g))fail();}
    finally{
     busy=false;refresh.disabled=false;form.inert=false;
     if(active(g)){
      if(inspected){
       const focusLost=submittedWithFocus&&(document.activeElement===document.body||form.contains(document.activeElement));
       render(inspected,++generation,changedSelection);
       if(focusLost)status.focus();
      }else await load();
     }
    }
   };
  }
 }
 refresh.onclick=()=>void load();void load();return {dispose(){closed=true;generation++;cards.replaceChildren();panel.replaceChildren();}};
}
