// QA draft only. No GST invoice or government/fiscal signature.
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const actor=s=>{const x=s?.user?.id??s?.user_id;return ID.test(x||'')?x.toLowerCase():null;};
const str=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const amt=v=>Number.isSafeInteger(v)&&v>=0;
export function validFiscalQa(d,row){return !!d&&d.orderId===row.orderId&&d.orderNumber===row.orderNumber&&d.productName===row.productName&&ID.test(d.draftId||'')&&/^QA-DRAFT-[0-9]+$/.test(d.draftNumber||'')&&d.testOnly===true&&d.taxInvoice===false&&d.governmentValidated===false&&d.fiscalSerial===false&&str(d.issuerName,200)&&str(d.productName,300)&&str(d.sku,100)&&d.currency==='INR'&&Number.isInteger(d.quantity)&&d.quantity>0&&d.quantity<=100&&['unitMinor','subtotalMinor','taxMinor','fulfilmentMinor','totalMinor'].every(k=>amt(d[k]))&&d.unitMinor*d.quantity===d.subtotalMinor&&d.subtotalMinor+d.taxMinor+d.fulfilmentMinor===d.totalMinor&&Number.isFinite(Date.parse(d.createdAt));}
const money=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
export function fiscalQaText(d){return ['ग्रामसेतु · कृत्रिम टेस्ट दस्तावेज़ प्रारूप','यह टैक्स इनवॉइस नहीं है। कोई सरकारी मान्यता, GSTIN, IRN या वैधानिक क्रमांक नहीं। वास्तविक भुगतान या कर का प्रमाण नहीं।','प्रारूप संख्या: '+d.draftNumber,'ऑर्डर: '+d.orderNumber,'टेस्ट विक्रेता: '+d.issuerName,'उत्पाद: '+d.productName,'SKU: '+d.sku,'मात्रा: '+d.quantity,'टेस्ट प्रति पैक: '+money(d.unitMinor),'टेस्ट सामान मूल्य: '+money(d.subtotalMinor),'टेस्ट ऑर्डर कर राशि: '+money(d.taxMinor),'टेस्ट सेवा शुल्क: '+money(d.fulfilmentMinor),'टेस्ट कुल: '+money(d.totalMinor)].join('\n')+'\n';}
const N=(tag,t,a={})=>{const e=document.createElement(tag);if(t!==null)e.textContent=t;for(const[k,v]of Object.entries(a))e.setAttribute(k,v);return e;};
export function fiscalQaEnabled(role,tab,c){return role==='customer'&&tab==='orders'&&c?.enabled===true&&c.fiscalQaEnabled===true&&c.customerReceiptsEnabled===true&&c.mode==='test'&&typeof c.getSession==='function'&&typeof c.callRpc==='function';}
export function mountCityCommercialFiscalQa(panel,role,tab,c){
 panel.replaceChildren();if(!fiscalQaEnabled(role,tab,c))return{dispose(){panel.replaceChildren();}};
 let disposed=false,gen=0,busy=false;const state=N('p','',{role:'status','aria-live':'polite'}),grid=N('div',null),refresh=N('button','टेस्ट प्रारूप देखें',{type:'button',class:'gs-action'});
 panel.append(N('h3','विक्रेता का टेस्ट दस्तावेज़ प्रारूप'),N('p','यह स्क्रीन केवल कृत्रिम टेस्ट प्रारूप दिखाती है। कानूनी कर चालान नहीं।'),refresh,state,grid);
 async function check(u,g){if(disposed||g!==gen||!panel.isConnected||actor(await c.getSession(true))!==u)throw Error('scope');}
 async function fetch(name,params,u,g){await check(u,g);const r=await c.callRpc(name,params);await check(u,g);return r;}
 function fail(){grid.replaceChildren();state.textContent='टेस्ट प्रारूप सत्यापित नहीं हुआ।';}
 async function load(){if(disposed||busy)return;busy=true;const g=++gen;grid.replaceChildren();try{const u=actor(await c.getSession(true));if(!u)throw Error('auth');const rows=await fetch('list_my_city_commercial_customer_receipt_orders',{p_limit:20},u,g);if(!Array.isArray(rows)||rows.length>20||rows.some(r=>r.mode!=='test'||!ID.test(r.orderId||'')||!str(r.productName,300)||!str(r.orderNumber,100)))throw Error('rows');
 for(const row of rows){const b=N('button','प्रारूप खोलें',{type:'button',class:'gs-action'}),card=N('article',null,{class:'gs-card'}),detail=N('div',null);card.append(N('h4',row.productName),N('p',row.orderNumber),b,detail);grid.append(card);
 b.onclick=async()=>{if(busy)return;busy=true;detail.replaceChildren();try{const d=await fetch('read_my_city_commercial_fiscal_qa_draft',{p_order:row.orderId},u,g);if(d===null){detail.append(N('p','विक्रेता का टेस्ट प्रारूप अभी उपलब्ध नहीं।'));return;}if(!validFiscalQa(d,row))throw Error('draft');const save=N('button','टेस्ट प्रारूप डाउनलोड (TXT)',{type:'button',class:'gs-action'});detail.append(N('pre',fiscalQaText(d),{style:'white-space:pre-wrap;overflow-wrap:anywhere;font:inherit'}),save);
 save.onclick=async()=>{if(busy)return;busy=true;try{const x=await fetch('read_my_city_commercial_fiscal_qa_draft',{p_order:row.orderId},u,g);if(!validFiscalQa(x,row)||x.draftId!==d.draftId||fiscalQaText(x)!==fiscalQaText(d))throw Error('changed');const url=URL.createObjectURL(new Blob([fiscalQaText(x)],{type:'text/plain;charset=utf-8'})),a=N('a','टेस्ट प्रारूप',{href:url,download:x.draftNumber+'.txt'});panel.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{if(!disposed)fail();}finally{busy=false;}};
 }catch{if(!disposed)fail();}finally{busy=false;}};
 }state.textContent=rows.length?'अपना ऑर्डर चुनें।':'अभी कोई टेस्ट रिकॉर्ड नहीं।';}catch{if(!disposed)fail();}finally{busy=false;}}
 refresh.onclick=load;void load();return{dispose(){disposed=true;gen++;panel.replaceChildren();}};
}
