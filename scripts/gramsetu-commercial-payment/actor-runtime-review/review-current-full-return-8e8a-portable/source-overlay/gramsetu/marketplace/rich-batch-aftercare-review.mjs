// Separate source-only current controlled TEST contract. No approved hosted
// admission, payment service, physical inspection or quality mutation here.
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[0-9a-f]{64}$/,ORIGIN=/^https:\/\/[a-z0-9-]+\.invalid$/;
const TOTAL=3000,REFUND=2500,FEE=500,exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)),deny=()=>{throw Error('BATCH_AFTERCARE_SCOPE_CLOSED');};
const paths={
 '/workspace/customer/returns':{role:'BUYER',ops:['RETURN_REQUEST','RETURN_STATUS']},'/workspace/seller/returns':{role:'SELLER',ops:['RETURN_REVIEW']},'/workspace/franchise/returns':{role:'COUNTER',ops:['RETURN_RECEIVE']},'/workspace/finance/refund-status':{role:'FINANCE',ops:['REFUND_FINANCE']},'/workspace/customer/support':{role:'BUYER',ops:['SUPPORT_OPEN','SUPPORT_CLOSE','SUPPORT_STATUS']},'/workspace/support/tickets':{role:'SUPPORT',ops:['SUPPORT_START','SUPPORT_RESOLVE']},'/workspace/ops/support-assignment':{role:'OPS',ops:['SUPPORT_ASSIGN']}
};
export const isBatchAftercarePath=p=>Object.hasOwn(paths,p);
const capKeys=['version','mode','sourceSha','routeManifestSha256','origin','profile','actor','session','role','path','operation','batchRequest','scopeA','slotA','scopeB','slotB','order','declinedOrder','returnId','ticketId','supportRequest','assignee','receiptId','refundId','expiresAtMs'];
// Independent V3 exact local proof, not an upgrade of legacy V2 authority.
const fullTerms=Object.freeze({refundPolicy:'ON_FULL_ORDER_RETURN',buyerReverseFeeMinor:0,goodsRefundMinor:2500,originalPickupFeeRefundMinor:500,fullRefundMinor:3000});
const fullKeys=Object.keys(fullTerms),attemptedFullScopes=new Set();
const exactTerms=v=>fullKeys.every(k=>v[k]===fullTerms[k]);
const statuses={RETURN_REQUEST:'DELIVERED',RETURN_REVIEW:'REQUESTED',RETURN_RECEIVE:'APPROVED',REFUND_FINANCE:'RECEIVED',SUPPORT_OPEN:'RECEIVED',SUPPORT_ASSIGN:'OPEN',SUPPORT_START:'ASSIGNED',SUPPORT_RESOLVE:'IN_PROGRESS',SUPPORT_CLOSE:'RESOLVED',SUPPORT_STATUS:'CLOSED'};
const next={RETURN_REQUEST:'REQUESTED',RETURN_REVIEW:'APPROVED',RETURN_RECEIVE:'RECEIVED',REFUND_FINANCE:'APPROVED_TEST_ONLY',SUPPORT_OPEN:'OPEN',SUPPORT_ASSIGN:'ASSIGNED',SUPPORT_START:'IN_PROGRESS',SUPPORT_RESOLVE:'RESOLVED',SUPPORT_CLOSE:'CLOSED'};
const revision={SUPPORT_ASSIGN:0,SUPPORT_START:1,SUPPORT_RESOLVE:2,SUPPORT_CLOSE:3,SUPPORT_STATUS:4};
const labels={RETURN_REQUEST:'एक गलत वस्तु की टेस्ट वापसी माँगें',RETURN_REVIEW:'टेस्ट वापसी मंज़ूर करें',RETURN_RECEIVE:'एक पैक क्वारंटीन में लें',REFUND_FINANCE:'केवल ₹25 टेस्ट धनवापसी मंज़ूर करें',SUPPORT_OPEN:'वापसी की टेस्ट शिकायत दर्ज करें',SUPPORT_ASSIGN:'स्वतंत्र टेस्ट सहायता कर्मी आवंटित करें',SUPPORT_START:'टेस्ट शिकायत की जाँच शुरू करें',SUPPORT_RESOLVE:'जाँचा टेस्ट समाधान दर्ज करें',SUPPORT_CLOSE:'टेस्ट शिकायत बंद करें'};
const success={RETURN_REQUEST:'टेस्ट वापसी अनुरोध दर्ज हुआ।',RETURN_REVIEW:'टेस्ट वापसी मंज़ूरी दर्ज हुई।',RETURN_RECEIVE:'टेस्ट पैक क्वारंटीन में दर्ज हुआ।',REFUND_FINANCE:'टेस्ट वित्त मंज़ूरी दर्ज है; धनवापसी प्रमाण अलग से जाँचें।',SUPPORT_OPEN:'टेस्ट शिकायत दर्ज हुई।',SUPPORT_ASSIGN:'टेस्ट सहायता कर्मी आवंटित हुआ।',SUPPORT_START:'टेस्ट शिकायत की जाँच शुरू हुई।',SUPPORT_RESOLVE:'टेस्ट समाधान दर्ज हुआ।',SUPPORT_CLOSE:'टेस्ट शिकायत बंद हुई।'};
const n=(tag,text)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;return el;},money=v=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(v/100),b64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)),int=v=>Number.isSafeInteger(v)&&v>=0;
const proofMessage='QA original-method simulated INR25 refund verified; INR5 retained; wrong item on HOLD.';
const openMessage='QA wrong item returned; review original remedy and quarantine.';
const baseRecordKeys=['order','declinedOrder','returnId','ticketId','status','quantity','currency','captureMinor','pickupFeeMinor','declinedMinor','declinedPaymentMinor','declinedStatus','refundMinor','retainedMinor','refundState','quarantine','qualityDisposition','revision','assignee','receiptId','refundId','captureMethod','refundMethod','refundJournalCount','approvedQuoteMinor','approvedQuotePickupFeeMinor'];
// A reviewed server must independently produce these records and enforce all
// capabilities. Merely echoing a browser packet is not canonical admission.
export async function mountSignedBatchAftercareTest({panel,path,actor,build,approval,getSession,isCurrent,origin=location.origin,fetchImpl=fetch,clock=Date.now}){
 const lane=paths[path],a=approval,full=a?.version==='GS_RICH_BATCH_FULL_RETURN_TEST_V1',refund=full?TOTAL:REFUND,feeRetained=full?0:FEE,refundPickup=full?FEE:0,keys=full?[...capKeys,...fullKeys]:capKeys,bindingKeys=keys.filter(k=>!['version','mode','expiresAtMs'].includes(k));let manifest;
 try{manifest=JSON.parse(build?.routeManifestJson);}catch{deny();}
 if(!lane||!U.test(actor)||!exact(a,['version','mode','sourceSha','routeManifestSha256','origin','reviewSha256','publicKey'])||!['GS_RICH_BATCH_TEST_V1','GS_RICH_BATCH_FULL_RETURN_TEST_V1'].includes(a.version)||a.mode!=='test'||build?.mode!=='test'||build.rpcMode!=='same_origin_village_city_v8'||a.sourceSha!==build.sourceSha||!H.test(a.routeManifestSha256)||a.routeManifestSha256!==build.routeManifestSha256||a.origin!==origin||build.origin!==origin||!ORIGIN.test(origin)||!H.test(a.reviewSha256)||manifest?.audience!=='full_synthetic'||manifest.reviewSha256!==a.reviewSha256||manifest.sourceSha!==a.sourceSha||manifest.origin!==origin||manifest.mode!=='test'||b64(a.publicKey).length!==32)deny();
 const encodedManifest=new TextEncoder().encode(build.routeManifestJson),actualManifest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encodedManifest)),x=>x.toString(16).padStart(2,'0')).join('');if(actualManifest!==a.routeManifestSha256)deny();
 let disposed=false,pending=false;
 const fresh=async()=>{if(disposed||!isCurrent()||(await getSession(true))?.user?.id!==actor||disposed||!isCurrent())deny();};
 const request=async(op,body)=>{
  await fresh();const url=origin+'/api/gramsetu/local-test/'+(full?'batch-aftercare-full':'batch-aftercare')+'/'+op;
  const res=await fetchImpl(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!res.ok||res.redirected||res.url!==url||!/^application\/json(?:;|$)/i.test(res.headers.get('content-type')||'')||!res.body)deny();
  const rd=res.body.getReader(),parts=[];let size=0;try{for(;;){const x=await rd.read();if(x.done)break;size+=x.value.length;if(size>32768){await rd.cancel();deny();}parts.push(x.value);}}finally{rd.releaseLock();}
  const raw=new Uint8Array(size);let off=0;for(const x of parts){raw.set(x,off);off+=x.length;}const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));await fresh();return value;
 };
 const cap=await request('AUTHORIZE',{path});if(!exact(cap,['payload','signature'])||typeof cap.payload!=='string'||cap.payload.length>4096||typeof cap.signature!=='string'||b64(cap.signature).length!==64)deny();
 const key=await crypto.subtle.importKey('raw',b64(a.publicKey),{name:'Ed25519'},false,['verify']);if(!await crypto.subtle.verify('Ed25519',key,b64(cap.signature),new TextEncoder().encode(cap.payload)))deny();
 const p=JSON.parse(cap.payload),op=p.operation,sp=typeof op==='string'&&op.startsWith('SUPPORT_');
 if(!exact(p,keys)||p.version!==(full?'GS_PICKUP_BATCH_AFTERCARE_CAP_V3':'GS_PICKUP_BATCH_AFTERCARE_CAP_V2')||full&&!exactTerms(p)||p.mode!=='test'||p.actor!==actor||p.role!==lane.role||p.path!==path||!lane.ops.includes(op)||p.sourceSha!==a.sourceSha||p.routeManifestSha256!==a.routeManifestSha256||p.origin!==origin||!H.test(p.session)||!['profile','batchRequest','scopeA','slotA','scopeB','slotB','order','declinedOrder','returnId','receiptId'].every(k=>U.test(p[k]))||p.scopeA===p.scopeB||p.slotA===p.slotB||p.order===p.declinedOrder||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock()||p.expiresAtMs>clock()+120000)deny();
 if(sp?(op==='SUPPORT_OPEN'?p.ticketId!==null:!U.test(p.ticketId))||!U.test(p.supportRequest)||(op==='SUPPORT_ASSIGN'?!U.test(p.assignee)||p.assignee===actor:p.assignee!==null):p.ticketId!==null||p.supportRequest!==null||p.assignee!==null)deny();
 if(['SUPPORT_RESOLVE','SUPPORT_CLOSE','SUPPORT_STATUS'].includes(op)?!U.test(p.refundId):op==='RETURN_STATUS'?(p.refundId!==null&&!U.test(p.refundId)):p.refundId!==null)deny();
 const expires=()=>{if(p.expiresAtMs<=clock())deny();};
 const call=async(method,args)=>{if(!['READ',op].includes(method)||(method===op&&!Object.hasOwn(next,op)))deny();expires();const v=await request(method,{cap,args});expires();if(!exact(v,['binding','record'])||!exact(v.binding,bindingKeys)||!bindingKeys.every(k=>v.binding[k]===p[k]))deny();return v.record;};
 const record=await call('READ',{});
 if(!exact(record,full?[...baseRecordKeys,...fullKeys]:baseRecordKeys)||full&&!exactTerms(record)||record.order!==p.order||record.declinedOrder!==p.declinedOrder||record.returnId!==p.returnId||record.ticketId!==p.ticketId||record.quantity!==1||record.currency!=='INR'||record.captureMinor!==TOTAL||record.pickupFeeMinor!==FEE||record.declinedMinor!==TOTAL||record.declinedPaymentMinor!==0||record.declinedStatus!=='SELLER_REJECTED'||record.assignee!==p.assignee||record.receiptId!==p.receiptId||record.refundId!==p.refundId||record.captureMethod!=='ONLINE'||!int(record.refundMinor)||!int(record.retainedMinor)||record.refundMinor+record.retainedMinor!==TOTAL)deny();
 if(op==='REFUND_FINANCE'?(record.approvedQuoteMinor!==refund||record.approvedQuotePickupFeeMinor!==refundPickup):record.approvedQuoteMinor!==null||record.approvedQuotePickupFeeMinor!==null)deny();
 if(op!=='RETURN_STATUS'&&record.status!==statuses[op])deny();
 if(sp&&op!=='SUPPORT_OPEN'&&record.revision!==revision[op]||(!sp||op==='SUPPORT_OPEN')&&record.revision!==null)deny();
 const settled=record.refundState==='REFUNDED_VERIFIED';
 if(settled?(record.refundMinor!==refund||record.retainedMinor!==feeRetained||!U.test(record.refundId)||record.refundMethod!=='ORIGINAL_ONLINE_TEST'||record.refundJournalCount!==1||record.quarantine!=='QUARANTINE'||record.qualityDisposition!=='HOLD'):(record.refundMinor!==0||record.retainedMinor!==TOTAL||record.refundMethod!==null||record.refundJournalCount!==0||!['SEPARATE_FINANCE_REVIEW_REQUIRED','FINANCE_CONFIRMATION_PENDING'].includes(record.refundState)))deny();
 if(['SUPPORT_RESOLVE','SUPPORT_CLOSE','SUPPORT_STATUS'].includes(op)&&!settled)deny();
 if(['RETURN_REQUEST','RETURN_REVIEW','RETURN_RECEIVE'].includes(op)&&(settled||record.quarantine!==null||record.qualityDisposition!==null))deny();
 if(['REFUND_FINANCE','SUPPORT_OPEN','SUPPORT_ASSIGN','SUPPORT_START'].includes(op)&&(settled||record.quarantine!=='QUARANTINE'||record.qualityDisposition!=='HOLD'))deny();
 if(op==='RETURN_STATUS'&&(!['RECEIVED','CLOSED'].includes(record.status)||record.quarantine!=='QUARANTINE'||record.qualityDisposition!=='HOLD'||(record.status==='CLOSED')!==settled))deny();
 const attemptScope=[actor,p.order,p.returnId,op].join('|'),resolveMessage=full?'QA original-method simulated INR30 refund verified; INR25 goods and INR5 original pickup fee; zero reverse fee; wrong item on HOLD.':proofMessage;
 const body=n('div'),status=n('p');status.setAttribute('role','status');panel.replaceChildren(n('h3','दो विक्रेता · निजी नियंत्रित टेस्ट वापसी/शिकायत'),n('p','केवल निश्चित स्थानीय काल्पनिक परीक्षण। असली भुगतान, भौतिक निरीक्षण, स्टॉक रिलीज या नया व्यावसायिक अधिकार नहीं।'),body,status);
 body.append(n('p',full?'पूर्ण-वापसी स्थानीय TEST प्रमाण: सामान ₹25 + मूल पिकअप शुल्क ₹5 वापस; खरीदार का वापसी शुल्क ₹0। आपूर्तिकर्ता के वास्तविक वापसी खर्च का भुगतान / व्यावसायिक नियम यहाँ प्रमाणित नहीं।':'पुराना ऐतिहासिक TEST प्रमाण: ₹5 मूल पिकअप शुल्क था, वापसी शुल्क नहीं। इसे अंतिम लॉन्च नियम न मानें।'));
 body.append(n('p','स्वीकृत मूल पावती '+money(TOTAL)+' · अस्वीकृत '+money(TOTAL)+' कभी देय नहीं।'));
 if(op==='RETURN_STATUS'||op==='SUPPORT_STATUS'){
  body.append(n('h4',op==='RETURN_STATUS'?'टेस्ट वापसी जाँची गई':'टेस्ट शिकायत बंद'),n('p','माल अलग क्वारंटीन HOLD में; बिक्री योग्य नहीं।'));
  body.append(n('p',settled?'मूल माध्यम की नकली टेस्ट धनवापसी '+money(record.refundMinor)+' · मूल पावती '+money(TOTAL)+(full?' · मूल पिकअप शुल्क '+money(FEE)+' भी वापस · वापसी शुल्क '+money(0)+'।':' · '+money(record.retainedMinor)+' केंद्र शुल्क वापस नहीं।'):'धनवापसी की स्वतंत्र वित्तीय पुष्टि बाकी; अभी कोई धनवापसी प्रमाण नहीं।'));
  return {dispose(){disposed=true;panel.replaceChildren();}};
 }
 if(op==='REFUND_FINANCE')body.append(n('p','जाँची राशि '+money(refund)+' · मूल '+money(TOTAL)+(full?' · सामान '+money(2500)+' + मूल पिकअप शुल्क '+money(FEE)+' · वापसी शुल्क '+money(0)+'।':' · '+money(FEE)+' केंद्र शुल्क वापस नहीं।')));
 if(['SUPPORT_RESOLVE','SUPPORT_CLOSE'].includes(op))body.append(n('p','सर्वर-जाँची मूल माध्यम की '+money(refund)+' नकली टेस्ट धनवापसी और क्वारंटीन HOLD।'));
 const f=n('form'),c=n('input'),l=n('label',' मैंने इस एक निजी नियंत्रित टेस्ट कार्रवाई की पुष्टि की है।'),btn=n('button',full&&op==='REFUND_FINANCE'?'केवल पूरे ₹30 टेस्ट धनवापसी मंज़ूर करें':labels[op]);c.type='checkbox';c.required=true;l.prepend(c);btn.type='submit';
 let evd=null,qty=null,msg=null;
 if(['RETURN_REVIEW','RETURN_RECEIVE','REFUND_FINANCE'].includes(op)){const el=n('label','स्वतंत्र टेस्ट समीक्षा प्रमाण SHA-256');evd=n('input');evd.required=true;evd.pattern='[0-9a-f]{64}';evd.maxLength=64;evd.autocomplete='off';el.append(evd);f.append(el);}
 if(op==='RETURN_RECEIVE'){const q=n('label','गिने गए पैक');qty=n('input');qty.type='number';qty.min='1';qty.max='1';qty.required=true;q.append(qty);f.append(q,n('p','स्थिति: गलत वस्तु; केवल क्वारंटीन।'));}
 if(op==='RETURN_REQUEST')f.append(n('p','कारण: गलत वस्तु। एक पैक, वापसी शुल्क नहीं।'));
 if(['SUPPORT_OPEN','SUPPORT_RESOLVE'].includes(op)){const ml=n('label','निजी टेस्ट शिकायत / समाधान');msg=n('textarea');msg.required=true;msg.maxLength=240;ml.append(msg);f.append(ml);}
 f.append(l,btn);if(full&&attemptedFullScopes.has(attemptScope)){status.textContent='स्थिति पहले भेजी गई। दोबारा कार्रवाई बंद; स्वतंत्र अधिकृत जाँच आवश्यक।';return {dispose(){disposed=true;panel.replaceChildren();}};}panel.append(f);
 f.onsubmit=async e=>{e.preventDefault();if(!c.checked||pending||disposed||evd&&!H.test(evd.value)||qty&&qty.valueAsNumber!==1||msg&&msg.value.trim()!==(op==='SUPPORT_OPEN'?openMessage:resolveMessage))return;if(full&&attemptedFullScopes.has(attemptScope))return;if(full)attemptedFullScopes.add(attemptScope);pending=true;btn.disabled=true;
  const id=op==='SUPPORT_OPEN'?p.supportRequest:crypto.randomUUID();
  let args={request:id,confirmed:true};if(op==='RETURN_REQUEST')args={...args,returnId:p.returnId,quantity:1,reason:'WRONG_ITEM'};else if(op==='RETURN_REVIEW')args={...args,returnId:p.returnId,quantity:1,evidence:evd.value};else if(op==='RETURN_RECEIVE')args={...args,returnId:p.returnId,quantity:1,condition:'WRONG_ITEM',evidence:evd.value};else if(op==='REFUND_FINANCE')args={...args,returnId:p.returnId,amountMinor:refund,evidence:evd.value};else if(op==='SUPPORT_OPEN')args={...args,message:openMessage};else args={...args,ticketId:p.ticketId,revision:record.revision,...(op==='SUPPORT_ASSIGN'?{assignee:p.assignee}:op==='SUPPORT_RESOLVE'?{message:resolveMessage}:{})};
  try{const result=await call(op,args);if(!exact(result,['order','declinedOrder','returnId','ticketId','request','status','revision','amountMinor'])||result.order!==p.order||result.declinedOrder!==p.declinedOrder||result.returnId!==p.returnId||result.request!==id||result.status!==next[op]||(op==='SUPPORT_OPEN'?!U.test(result.ticketId):result.ticketId!==p.ticketId)||(sp?result.revision!==(op==='SUPPORT_OPEN'?0:record.revision+1):result.revision!==null)||(op==='REFUND_FINANCE'?result.amountMinor!==refund:result.amountMinor!==null))deny();status.textContent=success[op];}
  catch{status.textContent='स्थिति अनिश्चित। दोबारा कार्रवाई बंद; स्वतंत्र अधिकृत जाँच आवश्यक।';}finally{f.remove();if(msg)msg.value='';}};
 return {dispose(){disposed=true;if(msg)msg.value='';panel.replaceChildren();}};
}
