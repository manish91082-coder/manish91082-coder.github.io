// Server-issued owner-private original payment receipt; no tax invoice.
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const uuid=x=>typeof x==='string'&&ID.test(x);
const txt=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const amount=v=>Number.isSafeInteger(v)&&v>=0;
// Receipt dates come from PostgreSQL timestamptz and must identify an absolute time.
const timestamp=/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:[0-5]\d)$/;
function time(value){
 const parts=typeof value==='string'?timestamp.exec(value):null;
 if(!parts||parts[1]==='0000'||!Number.isFinite(Date.parse(value)))return false;
 const [,year,month,day]=parts;
 return Number(day)<=new Date(Date.UTC(Number(year),Number(month),0)).getUTCDate();
}
// Date.parse discards the last three digits of PostgreSQL microseconds.
// Compare the remainder separately to retain precision across UTC offsets.
function atOrBefore(a,b){
 const delta=Date.parse(a)-Date.parse(b);
 if(delta!==0)return delta<0;
 const micros=value=>(/\.(\d+)/.exec(value)?.[1]??'').padEnd(6,'0');
 return micros(a)<=micros(b);
}
const actorOf=s=>{const x=s?.user?.id??s?.user_id;return uuid(x)?x.toLowerCase():null;};
const rowsKeys=['orderId','orderNumber','productName','createdAt','mode'];
const receiptKeys=['id','orderId','documentNumber','orderNumber','mode','journey','productName','sku','sellerName','quantity','unitMinor','subtotalMinor','taxMinor','fulfilmentMinor','captureMinor','currency','capturedAt','issuedAt','method','taxInvoice','testOnly'];
function exact(o,keys){return o&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));}
export function validReceiptRows(rows,mode){return Array.isArray(rows)&&rows.length<=20&&rows.every(r=>exact(r,rowsKeys)&&uuid(r.orderId)&&txt(r.orderNumber,100)&&txt(r.productName,300)&&time(r.createdAt)&&r.mode===mode)&&new Set(rows.map(r=>r.orderId.toLowerCase())).size===rows.length;}
export function validCustomerReceipt(r,row,mode){return ['test','live'].includes(mode)&&validReceiptRows([row],mode)&&exact(r,receiptKeys)&&uuid(r.id)&&r.orderId===row.orderId&&r.orderNumber===row.orderNumber&&r.productName===row.productName&&r.mode===mode&&r.taxInvoice===false&&r.testOnly===(mode==='test')&&r.documentNumber===(mode==='test'?'QA-RECEIPT-':'PAYMENT-RECEIPT-')+r.id&&txt(r.sku,100)&&txt(r.sellerName,200)&&['PICKUP','HOME'].includes(r.journey)&&r.currency==='INR'&&['ONLINE','TEST_CENTER_CASH'].includes(r.method)&&(r.method!=='TEST_CENTER_CASH'||mode==='test'&&r.journey==='PICKUP')&&Number.isInteger(r.quantity)&&r.quantity>0&&r.quantity<=100&&['unitMinor','subtotalMinor','taxMinor','fulfilmentMinor','captureMinor'].every(k=>amount(r[k]))&&r.captureMinor>0&&r.subtotalMinor===r.unitMinor*r.quantity&&r.captureMinor===r.subtotalMinor+r.taxMinor+r.fulfilmentMinor&&time(r.capturedAt)&&time(r.issuedAt)&&atOrBefore(row.createdAt,r.capturedAt)&&atOrBefore(r.capturedAt,r.issuedAt);}
const rupee=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const date=s=>new Intl.DateTimeFormat('hi-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(s));
export function receiptText(r){return [
r.testOnly?'ग्रामसेतु · कृत्रिम टेस्ट भुगतान पावती (वास्तविक पैसा नहीं)':'ग्रामसेतु · भुगतान पावती',
'यह टैक्स इनवॉइस नहीं है। मूल सत्यापित भुगतान का रिकॉर्ड; बाद का रिफंड/समायोजन अलग देखें।',
'पावती: '+r.documentNumber,'ऑर्डर: '+r.orderNumber,'विक्रेता: '+r.sellerName,'उत्पाद: '+r.productName,'SKU: '+r.sku,'पैक: '+r.quantity,
'प्रति पैक मूल्य: '+rupee(r.unitMinor),'सामान का मूल्य: '+rupee(r.subtotalMinor),'ऑर्डर में दर्ज कर राशि: '+rupee(r.taxMinor),
(r.journey==='HOME'?'घर डिलीवरी':'केंद्र सेवा')+' शुल्क: '+rupee(r.fulfilmentMinor),'मूल प्राप्त भुगतान: '+rupee(r.captureMinor),
'भुगतान माध्यम: '+(r.method==='ONLINE'?'ऑनलाइन':'केंद्र नकद टेस्ट'),'भुगतान समय: '+date(r.capturedAt),'पावती समय: '+date(r.issuedAt)
].join('\n')+'\n';}
const N=(tag,v,attrs={})=>{const n=document.createElement(tag);if(v!==null)n.textContent=String(v);for(const [k,x] of Object.entries(attrs))n.setAttribute(k,x);return n;};
export function customerReceiptsEnabled(role,tab,c){return role==='customer'&&tab==='orders'&&c?.enabled===true&&c.customerReceiptsEnabled===true&&['test','live'].includes(c.mode)&&typeof c.getSession==='function'&&typeof c.callRpc==='function';}
export function mountCityCommercialCustomerReceipts(panel,role,tab,c){
 panel.replaceChildren();if(!customerReceiptsEnabled(role,tab,c))return{dispose(){panel.replaceChildren();}};
 let generation=0,disposed=false,owner=null,busy=false;
 const text=N('p','मूल प्राप्त भुगतान की पावती। यह टैक्स इनवॉइस नहीं है। रिफंड या शिकायत अलग देखें। सामान लेने या डिलीवरी की ताज़ा स्थिति मेरे ऑर्डर में देखें।'),status=N('p','',{role:'status','aria-live':'polite'}),grid=N('div',null,{class:'gs-grid'}),refresh=N('button','पावती सूची फिर देखें',{type:'button',class:'gs-action'});
 panel.append(N('h3','मेरी भुगतान पावती'),text,refresh,status,grid);
 const alive=g=>!disposed&&panel.isConnected&&g===generation;
 async function session(expected=null){const id=actorOf(await c.getSession(true));if(!id||expected&&id!==expected)throw Error('scope');if(owner&&owner!==id)grid.replaceChildren();owner=id;return id;}
 async function rpc(name,args,id,g){await session(id);if(!alive(g))throw Error('scope');const data=await c.callRpc(name,args);await session(id);if(!alive(g))throw Error('scope');return data;}
 function fail(){
  const focusRemoved=grid.contains(document.activeElement);
  grid.replaceChildren();
  status.textContent='पावती सत्यापित नहीं हुई। कनेक्शन और खाते की स्थिति जाँचकर पावती सूची फिर देखें।';
  owner=null;
  if(focusRemoved)refresh.focus();
 }
 async function load(){
 if(busy||disposed)return;
 busy=true;refresh.setAttribute('aria-disabled','true');const g=++generation;
 grid.replaceChildren();status.textContent='सर्वर से पावती सूची खुल रही है…';
 try{const id=await session();const rows=await rpc('list_my_city_commercial_customer_receipt_orders',{p_limit:20},id,g);
 if(!validReceiptRows(rows,c.mode))throw Error('invalid');
 if(!rows.length)status.textContent='अभी कोई सत्यापित प्राप्त भुगतान नहीं है।';
 else status.textContent='मूल भुगतान की पावती खोलें।';
 for(const row of rows){const card=N('article',null,{class:'gs-card'}),open=N('button','पावती खोलें',{type:'button',class:'gs-action'}),detail=N('div',null);card.append(N('h4',row.productName),N('p',row.orderNumber),open,detail);grid.append(card);
 open.onclick=async()=>{if(busy||!alive(g))return;busy=true;open.setAttribute('aria-disabled','true');detail.replaceChildren();
 status.textContent='सर्वर से पावती खुल रही है…';
 try{
 const result=await rpc('read_my_city_commercial_customer_receipt',{p_order:row.orderId},id,g);if(result===null){status.textContent='उपयुक्त पावती नीति/सत्यापन अभी उपलब्ध नहीं।';return;}
 if(!validCustomerReceipt(result,row,c.mode))throw Error('receipt');const pre=N('pre',receiptText(result),{style:'white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;font:inherit;line-height:1.6'}),save=N('button','पावती डाउनलोड करें (TXT)',{type:'button',class:'gs-action'});
 detail.append(pre,save);
 status.textContent='मूल भुगतान पावती खुल गई।';
 save.onclick=async()=>{if(busy||!alive(g))return;busy=true;save.setAttribute('aria-disabled','true');status.textContent='डाउनलोड से पहले सर्वर से पावती सत्यापित हो रही है…';try{const fresh=await rpc('read_my_city_commercial_customer_receipt',{p_order:row.orderId},id,g);if(!validCustomerReceipt(fresh,row,c.mode)||!receiptKeys.every(key=>fresh[key]===result[key]))throw Error('changed');const url=URL.createObjectURL(new Blob([receiptText(fresh)],{type:'text/plain;charset=utf-8'}));const a=N('a','पावती',{href:url,download:fresh.documentNumber+'.txt'});panel.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='मूल भुगतान पावती डाउनलोड हुई।';}catch{if(alive(g))fail();}finally{busy=false;save.removeAttribute('aria-disabled');}};
 }catch{if(alive(g))fail();}finally{busy=false;open.removeAttribute('aria-disabled');}};
 }
 }catch{if(alive(g))fail();}finally{busy=false;if(!disposed)refresh.removeAttribute('aria-disabled');}}
 refresh.onclick=load;void load();return {dispose(){disposed=true;generation++;owner=null;panel.replaceChildren();}};
}
