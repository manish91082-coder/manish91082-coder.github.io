// Test-only home return work; no raw evidence hashes or bank controls.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const OPS={SELLER:'SELLER_REVIEW',CENTER:'CENTER_RECEIPT',FINANCE:'FINANCE_REFUND',OPERATIONS_ADMIN:'OPS_REFUND'};
const REASONS={CHANGE_OF_MIND:'मन बदल गया',WRONG_ITEM:'गलत सामान',DAMAGED:'खराब सामान'};
const CONDITIONS={INTACT:'सही पैक',DAMAGED:'खराब',WRONG_ITEM:'गलत सामान',SAFETY_HOLD:'सुरक्षा जाँच'};
const RETURN={NO_RETURN:'वापसी का अनुरोध नहीं',REQUESTED:'वापसी अनुरोध दर्ज',APPROVED:'विक्रेता समीक्षा पूरी',RECEIVED:'केंद्र पर प्राप्त, अलग सुरक्षित भंडार में',CLOSED:'वापसी केस बंद'};
const REFUND={NONE:'कोई रिफंड दर्ज नहीं',REVIEW_REQUIRED:'रिफंड समीक्षा बाकी',SETTLEMENT_CORRECTION_REVIEW_REQUIRED:'पहले की लेखा समीक्षा का अलग सुधार आवश्यक',APPROVED:'रिफंड मंज़ूर, भुगतान बाकी',PROCESSING:'रिफंड जाँच में',REFUNDED:'टेस्ट रिफंड सर्वर पर सत्यापित',FAILED:'रिफंड असफल',REJECTED:'रिफंड अस्वीकृत'};
const OP_LABEL={SELLER_REVIEW:'वापसी की समीक्षा दर्ज करें',CENTER_RECEIPT:'केंद्र पर सही मात्रा की वास्तविक प्राप्ति दर्ज करें',FINANCE_REFUND:'वित्त समीक्षा दर्ज करें',OPS_REFUND:'स्वतंत्र संचालन समीक्षा दर्ज करें'};
const roleFor=(role,tab)=>role==='customer'&&['orders','home'].includes(tab)?'BUYER':role==='seller'&&['orders','home','returns'].includes(tab)?'SELLER':role==='franchise'&&['operations','returns'].includes(tab)?'CENTER':role==='finance'&&['finance','settlements','returns'].includes(tab)?'FINANCE':['operations','admin'].includes(role)&&['finance','settlements','returns'].includes(tab)?'OPERATIONS_ADMIN':null;
const uuid=v=>typeof v==='string'&&UUID.test(v);
const time=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const int=v=>Number.isSafeInteger(v)&&v>=0;
const actorOf=s=>{const id=s?.user?.id??s?.user_id;return uuid(id)?id.toLowerCase():null;};
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const rupee=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const date=s=>new Intl.DateTimeFormat('hi-IN',{timeZone:'Asia/Kolkata',dateStyle:'short',timeStyle:'short'}).format(new Date(s));
export function homeReturnEnabled(role,tab,c){return c?.enabled===true&&c.homeTestEnabled===true&&c.homeAftercareTestEnabled===true&&c.mode==='test'&&typeof c.getSession==='function'&&typeof c.callRpc==='function'&&!!roleFor(role,tab);}
export function validHomeReturnRow(r,role){
 if(!r||r.testOnly!==true||!uuid(r.orderId)||typeof r.productName!=='string'||!r.productName.trim()||r.productName.length>300||!int(r.orderQuantity)||r.orderQuantity<1||r.orderQuantity>100||!time(r.deliveredAt)||
 !Object.hasOwn(RETURN,r.returnStatus)||!Object.hasOwn(REFUND,r.refundStatus)||!['NONE','REQUEST_RETURN','AWAITING_PRIVATE_REVIEW','APPLY_PACKET'].includes(r.action)||
 !(r.returnDeadline===null||time(r.returnDeadline))||!(r.changeMindDeadline===null||time(r.changeMindDeadline))||!(r.refundAmountMinor===null||int(r.refundAmountMinor)&&r.refundAmountMinor>0))return false;
 if(r.returnId===null){if(r.returnQuantity!==null||r.returnReason!==null||r.returnStatus!=='NO_RETURN'||role!=='BUYER')return false;}
 else if(!uuid(r.returnId)||!int(r.returnQuantity)||r.returnQuantity<1||r.returnQuantity>r.orderQuantity||!Object.hasOwn(REASONS,r.returnReason)||r.returnStatus==='NO_RETURN')return false;
 if(r.refundStatus==='REFUNDED'&&(!uuid(r.returnId)||r.refundAmountMinor===null))return false;
 if(r.action==='REQUEST_RETURN')return role==='BUYER'&&r.returnId===null&&time(r.returnDeadline)&&time(r.changeMindDeadline)&&r.packet===null;
 if(r.action==='AWAITING_PRIVATE_REVIEW')return role!=='BUYER'&&uuid(r.returnId)&&r.packet===null;
 if(r.action!=='APPLY_PACKET')return r.packet===null;
 const p=r.packet;if(role==='BUYER'||!uuid(r.returnId)||!p||!uuid(p.packetId)||p.operation!==OPS[role]||!time(p.reviewedAt)||!time(p.validUntil)||Date.parse(p.validUntil)<=Date.parse(p.reviewedAt))return false;
 if(role==='SELLER'||role==='CENTER')return p.quantity===r.returnQuantity&&p.amountMinor===null&&(role==='SELLER'?p.condition===null:Object.hasOwn(CONDITIONS,p.condition));
 return int(p.amountMinor)&&p.amountMinor>0&&p.quantity===null&&p.condition===null;
}
export function validHomeReturnQueue(q,role,actor){return q?.mode==='test'&&q.role===role&&same(q.actorId,actor)&&Array.isArray(q.rows)&&q.rows.length<=20&&q.rows.every(r=>validHomeReturnRow(r,role))&&new Set(q.rows.map(x=>x.orderId.toLowerCase())).size===q.rows.length;}
export function validHomeReturnOptions(value) {
 const fields=['eligible','centreAvailable','homeAvailable','buyerCollectionFeeMinor','bookingEnabled','testOnly'];
 return value&&Object.keys(value).length===fields.length&&fields.every(key=>Object.hasOwn(value,key))&&
  value.testOnly===true&&value.bookingEnabled===false&&value.buyerCollectionFeeMinor===0&&
  ['eligible','centreAvailable','homeAvailable'].every(key=>typeof value[key]==='boolean')&&
  (value.eligible||!value.centreAvailable&&!value.homeAvailable);
}
const N=(tag,value,attrs={})=>{const n=document.createElement(tag);if(value!=null)n.textContent=String(value);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
function detail(el,items){const d=N('dl');for(const [k,v] of items)d.append(N('dt',k),N('dd',v));el.append(d);}
function consent(form,label){const l=N('label'),c=N('input',null,{type:'checkbox',required:''});l.append(c,document.createTextNode(label));form.append(l);return c;}
export function mountCityCommercialHomeReturns(panel,role,tab,config){
 panel.replaceChildren();if(!homeReturnEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 const r=roleFor(role,tab);let generation=0,busy=false,disposed=false,owner=null;const drafts=new Map();
 const acknowledgedRequests=new Set();
 const refresh=N('button','वापसी फिर देखें',{type:'button',class:'gs-action'}),status=N('p','',{role:'status','aria-live':'polite'}),grid=N('div',null,{class:'gs-grid'});
 panel.append(N('h3','घर डिलीवरी की वापसी · नियंत्रित परीक्षण'),N('p','सिर्फ़ जाँचे गए टेस्ट रिकॉर्ड। मंज़ूर केंद्र पर वास्तविक प्राप्ति के बाद ही रिफंड की अलग समीक्षा। इस स्क्रीन से कोई वास्तविक पैसा नहीं भेजा जाता।'),refresh,status,grid);
 const active=g=>!disposed&&generation===g&&panel.isConnected;
 function clearBuyerState(){drafts.clear();acknowledgedRequests.clear();}
 async function verify(expected){const a=actorOf(await config.getSession(true));if(!a||expected&&a!==expected){clearBuyerState();owner=null;throw Error('scope');}if(owner&&a!==owner)clearBuyerState();owner=a;return a;}
 const awaitingReadback=row=>row.action==='REQUEST_RETURN'&&acknowledgedRequests.has(row.orderId.toLowerCase());
 function fail(){grid.replaceChildren();status.textContent='वापसी रिकॉर्ड सत्यापित नहीं हुआ। अनुमति और कनेक्शन फिर जाँचें।';}
 async function rpc(name,args,actor,g){await verify(actor);if(!active(g))throw Error('scope');const result=await config.callRpc(name,args);await verify(actor);if(!active(g))throw Error('scope');return result;}
 async function load(expected=null,result=null){if(busy||disposed)return;busy=true;refresh.setAttribute("aria-disabled","true");const g=++generation;grid.replaceChildren();status.textContent='सर्वर के रिकॉर्ड खुल रहे हैं…';try{
 const actor=await verify(expected),q=await rpc('list_my_city_commercial_home_return_work',{p_role:r,p_limit:20},actor,g);if(!validHomeReturnQueue(q,r,actor)||config.richHomeReadOnly&&q.rows.some(v=>v.action!=='NONE'||v.packet!==null))throw Error('queue');
 if(result){const row=q.rows.find(x=>same(x.orderId,result.orderId));if(!row||(!same(row.returnId,result.returnId)&&!awaitingReadback(row))||result.packetId&&row.action==='APPLY_PACKET'&&same(row.packet?.packetId,result.packetId))throw Error('stale');}
 if(!q.rows.length)grid.append(N('p','अभी कोई अधिकृत वापसी रिकॉर्ड नहीं।'));
 for(const row of q.rows)render(row,actor,g);
 status.textContent=q.rows.some(awaitingReadback)?'वापसी अनुरोध सर्वर ने स्वीकार किया। अपडेट किया हुआ रिकॉर्ड फिर देखें।':result?'सर्वर ने नया वापसी रिकॉर्ड सत्यापित किया। कोई वास्तविक पैसा नहीं भेजा गया।':'वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।';
 }catch{if(active(g))fail();}finally{busy=false;if(!disposed)refresh.removeAttribute("aria-disabled");}}
 function render(row,actor,g){const card=N('article',null,{class:'gs-card'});card.append(N('h4',row.productName));
 if(awaitingReadback(row)){grid.append(card);return;}
 detail(card,[['ऑर्डर',row.orderId],['मूल पैक',row.orderQuantity],['डिलीवरी',date(row.deliveredAt)],['वापसी',RETURN[row.returnStatus]],['रिफंड',REFUND[row.refundStatus]],...(row.returnId?[['वापसी मात्रा',row.returnQuantity],['कारण',REASONS[row.returnReason]]]:[]),...(row.refundAmountMinor===null?[]:[['टेस्ट रिफंड राशि',rupee(row.refundAmountMinor)]])]);
 if(row.action==='REQUEST_RETURN'){
  const form=N('form'),reason=N('select',null,{required:''}),reasonLabel=N('label','वापसी का कारण'),qty=N('input',null,{type:'number',min:'1',max:String(row.orderQuantity),value:'1',required:'',step:'1'}),qtyLabel=N('label','कितने पैक लौटाने हैं');
  reason.append(N('option','वापसी का कारण चुनें',{value:'',disabled:'',selected:''}));
  for(const [k,v] of Object.entries(REASONS))if(k!=='CHANGE_OF_MIND'||Date.parse(row.changeMindDeadline)>=Date.now())reason.append(N('option',v,{value:k}));
  reasonLabel.append(reason);qtyLabel.append(qty);form.append(qtyLabel,reasonLabel,N('p','फिलहाल एक मंज़ूर केंद्र पर वापसी का रास्ता। अन्य मामलों के लिए मदद केंद्र से संपर्क करें।'));const c=consent(form,'मैं सही मात्रा और कारण के साथ वापसी अनुरोध दर्ज करना चाहता/चाहती हूँ।');
  if(typeof config.readHomeReturnOptions==='function')mountOptions(form,row,actor,g,reason,qty);
  const button=N('button','वापसी अनुरोध भेजें',{type:'submit',class:'gs-action'});
  const feedback=N('p','',{role:'status','aria-live':'polite'});
  form.append(button,feedback);card.append(form);
  form.oninput=event=>{if(event.target!==c){c.checked=false;feedback.textContent='';}};
  form.onsubmit=async e=>{
   e.preventDefault();
   if(busy||!active(g)||!c.checked)return;
   const n=Number(qty.value),why=reason.value;
   if(!Number.isInteger(n)||n<1||n>row.orderQuantity||!Object.hasOwn(REASONS,why))return;
   if(Date.parse(row.returnDeadline)<Date.now()){
    c.checked=false;
    feedback.textContent='वापसी का समय समाप्त हो गया है। अनुरोध नहीं भेजा गया।';
    return;
   }
   if(why==='CHANGE_OF_MIND'&&Date.parse(row.changeMindDeadline)<Date.now()){
    c.checked=false;
    reason.querySelector('[value="CHANGE_OF_MIND"]').remove();
    reason.value='';
    feedback.textContent='मन बदलने पर वापसी का समय समाप्त हो गया है। अनुरोध नहीं भेजा गया। अगर कोई दूसरा कारण लागू है, उसे चुनकर फिर पुष्टि करें।';
    return;
   }
   const key=row.orderId,signature=JSON.stringify([n,why]);let draft=drafts.get(key);if(!draft||draft.signature!==signature){draft={signature,id:crypto.randomUUID()};drafts.set(key,draft);}
   await mutate(form,c,actor,g,async()=>{const id=await rpc('request_my_city_commercial_home_return',{p_order:key,p_return:draft.id,p_quantity:n,p_reason:why,p_confirmed:true},actor,g);if(!same(id,draft.id))throw Error('invalid');acknowledgedRequests.add(key.toLowerCase());drafts.delete(key);return {orderId:key,returnId:id};});
  };
 }else if(row.action==='AWAITING_PRIVATE_REVIEW')card.append(N('p','निजी प्रमाण की स्वतंत्र समीक्षा अभी बाकी है। यहाँ कोई प्रमाण कोड दर्ज न करें।'));
 else if(row.action==='APPLY_PACKET'){
  const p=row.packet,form=N('form');
  detail(form,[['निजी समीक्षा का निर्धारित काम',OP_LABEL[p.operation]],['समीक्षा समय',date(p.reviewedAt)],['वैधता',date(p.validUntil)],...(p.quantity===null?[]:[['जाँची मात्रा',p.quantity]]),...(p.condition===null?[]:[['जाँची स्थिति',CONDITIONS[p.condition]]]),...(p.amountMinor===null?[]:[['जाँची रिफंड राशि',rupee(p.amountMinor)]])]);
  const c=consent(form,p.operation==='CENTER_RECEIPT'?'स्वतंत्र निजी समीक्षा में दर्ज सही मात्रा वास्तव में केंद्र पर मिली है। उसे सुरक्षित अलग रखें।':'मैंने स्वतंत्र निजी प्रमाण के अनुसार निर्धारित समीक्षा पढ़ी है। केवल टेस्ट रिकॉर्ड दर्ज करें।');
  const button=N('button',OP_LABEL[p.operation],{type:'submit',class:'gs-action'});
  form.append(button);card.append(form);
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||!active(g)||!c.checked)return;
   if(Date.parse(p.validUntil)<=Date.now()){
    c.checked=false;c.disabled=true;button.disabled=true;
    status.textContent='इस समीक्षा की वैधता खत्म हो गई है। कोई कार्रवाई नहीं भेजी गई। वापसी फिर देखें।';
    refresh.focus();
    return;
   }
   await mutate(form,c,actor,g,async()=>{const x=await rpc('apply_my_city_commercial_home_return_packet',{p_packet_id:p.packetId,p_confirmed:true},actor,g);if(!x||x.testOnly!==true||!same(x.packetId,p.packetId)||!same(x.returnId,row.returnId)||x.operation!==p.operation||!['RETURN_REVIEWED','RETURN_RECEIVED_QUARANTINE','AWAITING_INDEPENDENT_REFUND_REVIEW','REFUND_AUTHORIZED_NOT_PAID'].includes(x.status))throw Error('invalid');return {orderId:row.orderId,returnId:row.returnId,packetId:p.packetId};});
  };
 }
 grid.append(card);}
 function mountOptions(form,row,actor,g,reason,qty){
  const check=N('button','वापसी के विकल्प जाँचें',{type:'button',class:'gs-action'});
  const result=N('p','',{role:'status','aria-live':'polite'});
  let revision=0,checking=false;
  function selectionChanged(){
   revision++;
   result.textContent='कारण या मात्रा बदली है। विकल्प फिर जाँचें।';
  }
  reason.addEventListener('input',selectionChanged);
  qty.addEventListener('input',selectionChanged);
  check.onclick=async()=>{
   if(checking||busy||!active(g))return;
   const quantity=Number(qty.value),why=reason.value;
   if(!Object.hasOwn(REASONS,why)){
    result.textContent='वापसी का कारण चुनें।';
    reason.focus();
    return;
   }
   if(!Number.isInteger(quantity)||quantity<1||quantity>row.orderQuantity){
    result.textContent='वापसी के लिए 1 से '+row.orderQuantity+' तक पूरे पैक चुनें।';
    qty.focus();
    return;
   }
   const checkedRevision=revision;
   const current=()=>!busy&&active(g)&&result.isConnected&&revision===checkedRevision;
   checking=true;check.setAttribute("aria-disabled","true");result.textContent='सर्वर पर वापसी के विकल्प जाँचे जा रहे हैं…';
   try{
    await verify(actor);
    if(!current())return;
    const options=await config.readHomeReturnOptions({p_order:row.orderId,p_reason:why,p_quantity:quantity});
    await verify(actor);
    if(!current())return;
    if(!validHomeReturnOptions(options))throw Error('options');
    if(!options.eligible){result.textContent='इस कारण या मात्रा के लिए वापसी की अलग जाँच चाहिए।';return;}
    const centre=options.centreAvailable?'स्वीकृत केंद्र पर वापसी शुल्क ₹0 है।':'केंद्र की वापसी अभी उपलब्ध नहीं है।';
    const home=options.homeAvailable?'टेस्ट में घर से वापसी उपलब्ध है। वापसी शुल्क ₹0 है। यहाँ बुकिंग नहीं होती।':'घर से वापसी अभी उपलब्ध नहीं है।';
    result.textContent=centre+' '+home;
   }catch{
    if(!active(g)||!result.isConnected)return;
    try{await verify(actor);}catch{fail();return;}
    if(current())result.textContent='वापसी के विकल्प सत्यापित नहीं हुए। फिर जाँचें।';
   }finally{checking=false;if(active(g)&&check.isConnected)check.removeAttribute("aria-disabled");}
  };
  form.append(check,result);
 }
 async function mutate(form,c,actor,g,action){busy=true;refresh.setAttribute("aria-disabled","true");const restoreFocus=r==='BUYER'&&form.contains(document.activeElement);const controls=[...form.elements];for(const n of controls)n.disabled=true;try{await verify(actor);if(!active(g))return;const result=await action();if(restoreFocus&&(document.activeElement===document.body||form.contains(document.activeElement)))refresh.focus();busy=false;await load(actor,result);}catch{if(active(g)){try{await verify(actor);c.checked=false;status.textContent='सर्वर पुष्टि नहीं मिली। नया रिकॉर्ड फिर जाँचें।';}catch{fail();}}}finally{for(const n of controls)n.disabled=false;busy=false;if(!disposed)refresh.removeAttribute("aria-disabled");}}
 refresh.onclick=()=>load();void load();return {dispose(){disposed=true;generation++;clearBuyerState();panel.replaceChildren();}};
}
