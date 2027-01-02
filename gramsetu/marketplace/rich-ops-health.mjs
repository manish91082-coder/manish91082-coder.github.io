// 0236 exact independently assigned OPS_ADMIN one-profile pickup signals.
// Counts only; never raw order identifiers, global ops or financial actions.
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/;
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x)),need=v=>{if(!v)throw Error('GS_OPS_HEALTH_CLOSED');};
const priority={EXPIRED_STOCK_HOLD:1,SELLER_DECISION_OVERDUE:2,FULFILMENT_OVERDUE:2,PROVIDER_INTENT_REVIEW:1,PROVIDER_CLAIM_OVERDUE:1,PROVIDER_PAYMENT_OPEN_OVERDUE:2,PROVIDER_CAPTURE_SUSPENSE:1,PROVIDER_BOUND_REVIEW_EVIDENCE:1,REFUND_PROVIDER_REVIEW:1,REFUND_OVERDUE:2,REFUND_JOURNAL_RETURN_NOT_CLOSED:2,CANCELLATION_AWAITING_REVIEW:1,CASH_DISCREPANCY:1,CASH_UNMATCHED_OVERDUE:1,RETURN_OVERDUE:2,RETURN_QUARANTINE_RETAINED:3,ORDER_SOURCE_STOCK_SAFETY_HOLD:1,SETTLEMENT_INDEPENDENT_CONFIRMATION_OVERDUE:2,DELIVERED_SETTLEMENT_REVIEW_OVERDUE:2,ORDER_SUPPORT_OVERDUE:2};
const labels={EXPIRED_STOCK_HOLD:'समय पूरा हुआ स्टॉक होल्ड',SELLER_DECISION_OVERDUE:'विक्रेता की मंज़ूरी में देरी',FULFILMENT_OVERDUE:'सामान सौंपने की तय अवधि पूरी',PROVIDER_INTENT_REVIEW:'भुगतान की स्वतंत्र जाँच जरूरी',PROVIDER_CLAIM_OVERDUE:'भुगतान शुरू हुआ, पुष्टि देर से',PROVIDER_PAYMENT_OPEN_OVERDUE:'भुगतान लंबित',PROVIDER_CAPTURE_SUSPENSE:'अनिश्चित भुगतान की स्वतंत्र जाँच',PROVIDER_BOUND_REVIEW_EVIDENCE:'भुगतान प्रमाण की समीक्षा',REFUND_PROVIDER_REVIEW:'रिफंड की अलग समीक्षा',REFUND_OVERDUE:'रिफंड में देरी',REFUND_JOURNAL_RETURN_NOT_CLOSED:'रिफंड प्रमाण दर्ज, वापसी केस खुला',CANCELLATION_AWAITING_REVIEW:'रद्द करने की स्वतंत्र समीक्षा बाकी',CASH_DISCREPANCY:'केंद्र नकद हिसाब में अंतर',CASH_UNMATCHED_OVERDUE:'केंद्र नकद मिलान बाकी',RETURN_OVERDUE:'वापसी में देरी',RETURN_QUARANTINE_RETAINED:'वापसी का सामान अलग रखा है',ORDER_SOURCE_STOCK_SAFETY_HOLD:'माल की सुरक्षा जाँच',SETTLEMENT_INDEPENDENT_CONFIRMATION_OVERDUE:'स्वतंत्र लेखा पुष्टि में देरी',DELIVERED_SETTLEMENT_REVIEW_OVERDUE:'सामान सौंपा गया, लेखा समीक्षा देर से',ORDER_SUPPORT_OVERDUE:'ग्राहक मदद में देरी'};
export function validateOpsHealth(x,clock=Date.now){
 need(exact(x,['testOnly','scope','readOnly','asOf','totalSignals','counts','truncated'])&&x.testOnly===true&&x.scope==='SIGNED_PICKUP_ONLY'&&x.readOnly===true&&typeof x.asOf==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x.asOf)&&Number.isFinite(Date.parse(x.asOf))&&Math.abs(clock()-Date.parse(x.asOf))<=60000&&Number.isSafeInteger(x.totalSignals)&&x.totalSignals>=0&&Array.isArray(x.counts)&&x.counts.length<=20&&typeof x.truncated==='boolean');
 let sum=0;for(let i=0;i<x.counts.length;i++){const r=x.counts[i],prev=x.counts[i-1];need(exact(r,['code','priority','count'])&&Object.hasOwn(priority,r.code)&&priority[r.code]===r.priority&&Number.isSafeInteger(r.count)&&r.count>0&&(!prev||prev.priority<r.priority||prev.priority===r.priority&&prev.code<r.code));sum+=r.count;}
 // UI fixed limit=30, only twenty admitted signal codes. Truncation impossible
 // under this exact adapter; no fake completeness if server sends it.
 need(Number.isSafeInteger(sum)&&x.truncated===false&&sum===x.totalSignals);return x;
}
export async function createOpsHealthClient({build,approval,actor,getSession,origin=location.origin,fetchImpl=fetch}={}){
 need(build?.mode==='test'&&build.origin===origin&&COMMIT.test(build.sourceSha)&&SHA.test(build.routeManifestSha256)&&origin.startsWith('https://')&&exact(approval,['version','manifestJson','manifestSha256'])&&approval.version==='GS_RICH_OPS_HEALTH_UI_V1'&&SHA.test(approval.manifestSha256)&&typeof approval.manifestJson==='string'&&approval.manifestJson.length<=12000&&UUID.test(actor)&&typeof getSession==='function');
 const computed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(approval.manifestJson))),x=>x.toString(16).padStart(2,'0')).join('');need(computed===approval.manifestSha256);
 const m=JSON.parse(approval.manifestJson);need(exact(m,['version','mode','origin','sourceSha','routeManifestSha256','hostReviewSha256','aclSha256','route'])&&m.version==='GS_OPS_HEALTH_ROUTE_V1'&&m.mode==='test'&&m.origin===origin&&m.sourceSha===build.sourceSha&&m.routeManifestSha256===build.routeManifestSha256&&SHA.test(m.hostReviewSha256)&&m.aclSha256==='b36a442a5848c254ffed2525574116b73bfd0c180d74b0420e32f06cb37e644a'&&m.route==='/api/gramsetu/ops-health/read');
 const endpoint=origin+m.route;return async()=>{
  need((await getSession())?.user?.id===actor);
  const res=await fetchImpl(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify({p_mode:'test',p_role:'OPERATIONS_ADMIN',p_limit:30}),signal:AbortSignal.timeout(12000)});
  need(res.ok&&res.url===endpoint&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(res.headers.get('content-type')||'')&&res.body);
  const reader=res.body.getReader(),pieces=[];let size=0;try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();throw Error('GS_OPS_HEALTH_SIZE');}pieces.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let i=0;for(const piece of pieces){bytes.set(piece,i);i+=piece.length;}const page=validateOpsHealth(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  need((await getSession())?.user?.id===actor);return validateOpsHealth(page);
 };
}
const n=(tag,t)=>{const e=document.createElement(tag);if(t!=null)e.textContent=String(t);return e;};
export function mountOpsHealthSummary(target,{readHealth,isCurrent}){
 need(typeof readHealth==='function'&&typeof isCurrent==='function');let disposed=false,epoch=0,busy=false;
 const intro=n('p','केवल इस हस्ताक्षरित परीक्षण प्रोफ़ाइल के एक स्वीकृत पिकअप ऑफ़र, स्लॉट और व्यापारी से जुड़े संकेत। पूरे ग्रामसेतु या सभी ऑर्डर की स्थिति नहीं। यहाँ कोई भुगतान, रिफंड, स्टॉक रिलीज़, ग्राहक संपर्क या नया काम नहीं होता।');
 const status=n('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const cards=n('section'),refresh=n('button','सर्वर जाँच फिर देखें');refresh.type='button';refresh.className='gs-action';target.replaceChildren(intro,status,cards,refresh);
 async function load(){
 if(disposed||busy||!target.isConnected||!isCurrent())return;
 busy=true;const v=++epoch;cards.replaceChildren();status.textContent='आवंटित संचालन संकेत जाँचे जा रहे हैं।';
 refresh.setAttribute('aria-disabled','true');
 const live=()=>!disposed&&target.isConnected&&v===epoch&&isCurrent();
 try{const page=validateOpsHealth(await readHealth());if(!live())return;status.textContent='सर्वर जाँच '+new Intl.DateTimeFormat('hi-IN',{timeZone:'Asia/Kolkata',dateStyle:'short',timeStyle:'medium'}).format(new Date(page.asOf))+' · '+page.totalSignals+' संकेत। एक काम में कई संकेत हो सकते हैं।';if(page.counts.length===0)cards.append(n('p','इस स्वीकृत सीमित पिकअप प्रोफ़ाइल की तय श्रेणियों में इस पढ़ने के समय कोई संकेत नहीं मिला। यह पूरे सिस्टम की सुरक्षा पुष्टि नहीं।'));
 for(const [rank,title] of [[1,'पहले जाँचें'],[2,'आज जाँचें'],[3,'सुरक्षित स्थिति की निगरानी']]){const list=page.counts.filter(x=>x.priority===rank);if(list.length){const card=n('article');card.className='gs-card';card.append(n('h2',title));for(const item of list)card.append(n('p',labels[item.code]+' · '+item.count));cards.append(card);}}
 }catch{if(live()){cards.replaceChildren();status.textContent='आवंटित संचालन स्थिति की वर्तमान पुष्टि नहीं मिली। इसे शून्य संकेत या सुरक्षित स्थिति न समझें।';}}finally{busy=false;if(!disposed)refresh.removeAttribute('aria-disabled');}}
 refresh.onclick=()=>void load();void load();return{dispose(){disposed=true;epoch++;target.replaceChildren();}};
}
