// External seller-issued reviewed PDF; no GramSetu government validation claim.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const actor=s=>{const u=s?.user?.id??s?.user_id;return UUID.test(u||'')?u.toLowerCase():null;};
const str=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\u0000-\u001f]/.test(s);
const N=(t,v,a={})=>{const e=document.createElement(t);if(v!==null)e.textContent=v;for(const[k,x]of Object.entries(a))e.setAttribute(k,x);return e;};
export function externalFiscalEnabled(role,tab,c){return role==='customer'&&tab==='orders'&&c?.enabled===true&&c.externalFiscalEnabled===true&&c.customerReceiptsEnabled===true&&c.mode==='live'&&typeof c.callRpc==='function'&&typeof c.getSession==='function';}
export async function exactExternalFiscalPdf(d,orderId){
 if(!d||d.orderId!==orderId||!UUID.test(d.documentId||'')||d.externalIssuerReviewed!==true||d.governmentValidatedByGramSetu!==false||!['TAX_INVOICE','BILL_OF_SUPPLY'].includes(d.kind)||!/^[-A-Za-z0-9/]{1,16}$/.test(d.serial||'')||!Number.isFinite(Date.parse(d.issuedAt))||d.currency!=='INR'||!Number.isSafeInteger(d.totalMinor)||d.totalMinor<=0||d.mime!=='application/pdf'||!/^([a-f0-9]{64})$/.test(d.sha256||'')||typeof d.bytesBase64!=='string'||d.bytesBase64.length>2796204||!/^[A-Za-z0-9+/]+={0,2}$/.test(d.bytesBase64))throw Error('invalid');
 const b=Uint8Array.from(atob(d.bytesBase64),x=>x.charCodeAt(0));if(b.length<20||b.length>2097152||new TextDecoder().decode(b.slice(0,5))!=='%PDF-')throw Error('invalid');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');if(digest!==d.sha256)throw Error('digest');return b;
}
export function mountCityExternalFiscalDocuments(panel,role,tab,c){
 panel.replaceChildren();if(!externalFiscalEnabled(role,tab,c))return{dispose(){panel.replaceChildren();}};
 let gen=0,closed=false,busy=false;const grid=N('div',null),notice=N('p','',{role:'status','aria-live':'polite'}),refresh=N('button','दस्तावेज़ सूची फिर देखें',{type:'button',class:'gs-action'});
 panel.append(N('h3','विक्रेता का दस्तावेज़'),N('p','विक्रेता द्वारा जारी और स्वतंत्र समीक्षा में जाँचा गया दस्तावेज़। ग्रामसेतु स्वयं सरकारी कर दस्तावेज़ सत्यापन नहीं करता।'),refresh,notice,grid);
 async function check(u,g){if(closed||gen!==g||!panel.isConnected||actor(await c.getSession(true))!==u)throw Error('scope');}
 async function call(name,args,u,g){await check(u,g);const v=await c.callRpc(name,args);await check(u,g);return v;}
 function fail(){grid.replaceChildren();notice.textContent='दस्तावेज़ या खाते की पुष्टि नहीं हुई।';}
 async function load(){if(busy||closed)return;busy=true;const g=++gen;grid.replaceChildren();try{const u=actor(await c.getSession(true));if(!u)throw Error('auth');const rows=await call('list_my_city_commercial_customer_receipt_orders',{p_limit:20},u,g);
 if(!Array.isArray(rows)||rows.length>20||rows.some(r=>r.mode!=='live'||!UUID.test(r.orderId||'')||!str(r.productName,300)||!str(r.orderNumber,100)))throw Error('rows');
 for(const r of rows){const card=N('article',null,{class:'gs-card'}),btn=N('button','विक्रेता का PDF डाउनलोड करें',{type:'button',class:'gs-action'});card.append(N('h4',r.productName),N('p',r.orderNumber),btn);grid.append(card);
 btn.onclick=async()=>{if(busy)return;busy=true;btn.disabled=true;try{const d=await call('read_my_city_external_fiscal_document',{p_order:r.orderId},u,g);if(d===null){notice.textContent='जाँचा गया विक्रेता दस्तावेज़ अभी उपलब्ध नहीं।';return;}const b=await exactExternalFiscalPdf(d,r.orderId);await check(u,g);const url=URL.createObjectURL(new Blob([b],{type:'application/pdf'})),a=N('a','PDF',{href:url,download:'seller-document-'+d.documentId+'.pdf'});panel.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notice.textContent='विक्रेता का दस्तावेज़ डाउनलोड हुआ।';}catch{if(!closed)fail();}finally{busy=false;btn.disabled=false;}};
 }notice.textContent=rows.length?'ऑर्डर चुनें।':'अभी कोई प्राप्त भुगतान नहीं।';}catch{if(!closed)fail();}finally{busy=false;}}
 refresh.onclick=load;void load();return{dispose(){closed=true;gen++;panel.replaceChildren();}};
}
