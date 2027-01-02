// Read-only commercial health. No money, stock, raw provider IDs or action buttons.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const labels={EXPIRED_STOCK_HOLD:'समय पूरा हुआ स्टॉक होल्ड',SELLER_DECISION_OVERDUE:'विक्रेता की मंज़ूरी में देरी',FULFILMENT_OVERDUE:'डिलीवरी की तय अवधि पूरी',PROVIDER_INTENT_REVIEW:'भुगतान की स्वतंत्र जाँच जरूरी',PROVIDER_CLAIM_OVERDUE:'भुगतान शुरू हुआ, पुष्टि देर से',PROVIDER_PAYMENT_OPEN_OVERDUE:'भुगतान लंबित',PROVIDER_CAPTURE_SUSPENSE:'अनिश्चित भुगतान अलग सुरक्षित खाते में',PROVIDER_BOUND_REVIEW_EVIDENCE:'भुगतान प्रमाण की जाँच',PROVIDER_UNBOUND_REVIEW_EVIDENCE:'बिना ऑर्डर से जुड़े भुगतान प्रमाण',REFUND_PROVIDER_REVIEW:'रिफंड की अलग समीक्षा',REFUND_OVERDUE:'रिफंड में देरी',REFUND_JOURNAL_RETURN_NOT_CLOSED:'रिफंड प्रमाण दर्ज, वापसी केस खुला',CANCELLATION_AWAITING_REVIEW:'रद्द करने की स्वतंत्र समीक्षा बाकी',CASH_DISCREPANCY:'केंद्र नकद हिसाब में अंतर',CASH_UNMATCHED_OVERDUE:'केंद्र नकद मिलान बाकी',RETURN_OVERDUE:'वापसी में देरी',RETURN_QUARANTINE_RETAINED:'वापसी का सामान अलग रखा है',ORDER_SOURCE_STOCK_SAFETY_HOLD:'माल की सुरक्षा जाँच',HOME_SETTLEMENT_CORRECTION_REVIEW:'घर वापसी का पुराना लेखा सुधार बाकी',SETTLEMENT_INDEPENDENT_CONFIRMATION_OVERDUE:'स्वतंत्र लेखा पुष्टि में देरी',DELIVERED_SETTLEMENT_REVIEW_OVERDUE:'डिलीवरी हुई, लेखा समीक्षा देर से',ORDER_SUPPORT_OVERDUE:'ग्राहक मदद में देरी',POS_STOCK_RECONCILIATION_OVERDUE:'दुकान स्टॉक मिलान बाकी',POS_PHYSICAL_DISCREPANCY:'दुकान की गिनती में अंतर'};
const roleFor=(role,tab)=>['admin','operations'].includes(role)&&['operations','health','dashboard'].includes(tab)?'OPERATIONS_ADMIN':role==='finance'&&['finance','health','reconciliation'].includes(tab)?'FINANCE':null;
const uuid=v=>typeof v==='string'&&UUID.test(v);
const int=v=>Number.isSafeInteger(v)&&v>=0;
const time=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const actorOf=s=>{const v=s?.user?.id??s?.user_id;return uuid(v)?v.toLowerCase():null;};
export const healthEnabled=(role,tab,c)=>c?.enabled===true&&c.opsHealthEnabled===true&&['test','live'].includes(c.mode)&&typeof c.getSession==='function'&&typeof c.callRpc==='function'&&!!roleFor(role,tab);
export function validOpsHealth(q,mode,role,actor,limit=30){
 if(!q||q.mode!==mode||q.role!==role||String(q.actorId).toLowerCase()!==actor||!uuid(q.actorId)||q.readOnly!==true||typeof q.enabled!=='boolean'||!time(q.asOf)||!int(q.totalSignals)||typeof q.truncated!=='boolean'||!Array.isArray(q.counts)||!Array.isArray(q.items)||q.items.length>limit)return false;
 if(!q.enabled)return q.totalSignals===0&&q.counts.length===0&&q.items.length===0&&!q.truncated;
 const counts=q.counts;if(!counts.every(x=>x&&Object.hasOwn(labels,x.code)&&[1,2,3].includes(x.priority)&&int(x.count)&&x.count>0)||new Set(counts.map(x=>x.code)).size!==counts.length||counts.reduce((n,x)=>n+x.count,0)!==q.totalSignals)return false;
 if(q.items.length!==Math.min(q.totalSignals,limit)||q.truncated!==(q.totalSignals>limit))return false;
 return q.items.every(x=>x&&Object.hasOwn(labels,x.code)&&counts.some(c=>c.code===x.code&&c.priority===x.priority)&&uuid(x.referenceId)&&(x.orderId===null||uuid(x.orderId))&&['HOME','PICKUP','POS','MERCHANT'].includes(x.journey)&&time(x.since)&&x.action==='MANUAL_REVIEW_ONLY');
}
const N=(tag,t,attrs={})=>{const el=document.createElement(tag);if(t!=null)el.textContent=String(t);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
const date=v=>new Intl.DateTimeFormat('hi-IN',{timeZone:'Asia/Kolkata',dateStyle:'short',timeStyle:'short'}).format(new Date(v));
export function mountCityCommercialOpsHealth(panel,role,tab,c){
 panel.replaceChildren();if(!healthEnabled(role,tab,c))return {dispose(){panel.replaceChildren();}};
 const r=roleFor(role,tab);let seq=0,disposed=false,busy=false;
 const refresh=N('button','सर्वर जाँच फिर देखें',{type:'button',class:'gs-action'}),status=N('p','',{role:'status','aria-live':'polite'}),grid=N('div',null,{class:'gs-grid'});
 panel.append(N('h3','आज की जरूरी संचालन जाँच'),N('p','यह केवल जाँच की सूची है। इससे भुगतान, रिफंड, स्टॉक रिलीज़ या संपर्क अपने-आप नहीं होते। एक ऑर्डर में कई अलग संकेत हो सकते हैं।'),refresh,status,grid);
 const active=g=>!disposed&&seq===g&&panel.isConnected;
 async function show(){if(disposed||busy)return;busy=true;refresh.disabled=true;const g=++seq;grid.replaceChildren();status.textContent='सर्वर के संकेत पढ़ रहे हैं…';try{
 const a=actorOf(await c.getSession(true));if(!a)throw Error('session');
 const q=await c.callRpc('read_city_commercial_ops_health',{p_mode:c.mode,p_role:r,p_limit:30});
 if(actorOf(await c.getSession(true))!==a||!active(g)||!validOpsHealth(q,c.mode,r,a))throw Error('scope');
 if(!q.enabled){status.textContent='स्वतंत्र संचालन जाँच अभी सक्रिय नहीं है। कोई नकली हरा सिग्नल नहीं दिखाया जा रहा।';return;}
 status.textContent='जाँच: '+date(q.asOf)+' · कुल '+q.totalSignals+' संकेत'+(q.truncated?' · सबसे जरूरी 30 दिख रहे हैं':'');
 if(!q.totalSignals){grid.append(N('p','इस जाँच की तय श्रेणियों में अभी कोई संकेत नहीं मिला।'));return;}
 const counts=N('section');counts.append(N('h4','प्राथमिक संकेत'));for(const x of q.counts){const card=N('p',labels[x.code]+' · '+x.count);counts.append(card);}grid.append(counts);
 const list=N('section');list.append(N('h4','स्वतंत्र समीक्षा सूची'));
 for(const x of q.items){const el=N('article',null,{class:'gs-card'});el.append(N('h5',labels[x.code]),N('p',x.priority===1?'पहले जाँचें':x.priority===2?'आज जाँचें':'सुरक्षित स्थिति की निगरानी'),N('p','रिकॉर्ड: '+x.referenceId),...(x.orderId?[N('p','ऑर्डर: '+x.orderId)]:[]),N('p','सर्वर समय: '+date(x.since)),N('p','केवल स्वतंत्र जाँच। अपने-आप कोई राशि या स्टॉक जारी नहीं।'));list.append(el);}grid.append(list);
 }catch{if(active(g)){grid.replaceChildren();status.textContent='संचालन स्थिति सत्यापित नहीं हुई। अनुमति और कनेक्शन फिर जाँचें।';}}
 finally{busy=false;if(!disposed)refresh.disabled=false;}}
 refresh.onclick=show;void show();return {dispose(){disposed=true;seq++;panel.replaceChildren();}};
}
