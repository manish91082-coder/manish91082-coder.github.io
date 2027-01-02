// Detached, default-closed Hindi TEST-only pending address entry. No shell mount.
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/;
const match=(r,v)=>typeof v==='string'&&r.test(v),need=x=>{if(!x)throw Error('GS_PENDING_ADDRESS_CLOSED')};
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const unknown=Object.freeze({status:'OUTCOME_UNKNOWN',testOnly:true,homeBookingEnabled:false});
export async function createPendingAddressClient({build,approval,actor,getSession,origin=location.origin,fetchImpl=fetch}={}){
 need(build?.mode==='test'&&build.origin===origin&&origin.startsWith('https://')&&match(COMMIT,build.sourceSha)&&match(SHA,build.routeManifestSha256)&&match(UUID,actor)&&typeof getSession==='function'&&exact(approval,['version','manifestJson','manifestSha256'])&&approval.version==='GS_PENDING_ADDRESS_UI_V1'&&match(SHA,approval.manifestSha256)&&typeof approval.manifestJson==='string'&&approval.manifestJson.length<=12000);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(approval.manifestJson))),x=>x.toString(16).padStart(2,'0')).join('');need(digest===approval.manifestSha256);
 const m=JSON.parse(approval.manifestJson);need(exact(m,['version','mode','origin','sourceSha','routeManifestSha256','hostReviewSha256','admitRoute','actRoute'])&&m.version==='GS_PENDING_ADDRESS_ROUTE_V1'&&m.mode==='test'&&m.origin===origin&&m.sourceSha===build.sourceSha&&m.routeManifestSha256===build.routeManifestSha256&&match(SHA,m.hostReviewSha256)&&m.admitRoute==='/api/gramsetu/test-pending-address/admit'&&m.actRoute==='/api/gramsetu/test-pending-address/act');
 async function request(path,body,signal,mutation){
  let sent=false;
  try{
   need(navigator.onLine&&signal instanceof AbortSignal&&!signal.aborted&&(await getSession())?.user?.id===actor);
   const endpoint=origin+path;sent=true;
   const res=await fetchImpl(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
   need(res.url===endpoint&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(res.headers.get('content-type')||'')&&res.body);
   const reader=res.body.getReader(),chunks=[];let len=0;try{for(;;){const {done,value}=await reader.read();if(done)break;len+=value.byteLength;if(len>4096){await reader.cancel();throw Error('size');}chunks.push(value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(len);let offset=0;for(const v of chunks){bytes.set(v,offset);offset+=v.byteLength;}
   const out=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   need(!signal.aborted&&(await getSession())?.user?.id===actor);
   if(!mutation){need(res.status===200&&exact(out,['testOnly','addressDraftEnabled','homeBookingEnabled'])&&out.testOnly===true&&out.addressDraftEnabled===true&&out.homeBookingEnabled===false);return out;}
   if(res.status===403&&exact(out,['error'])&&out.error==='pending_address_unavailable')return null;
   if(res.status===409&&exact(out,['status','testOnly','homeBookingEnabled'])&&out.status==='OUTCOME_UNKNOWN'&&out.testOnly===true&&out.homeBookingEnabled===false)return unknown;
   need(res.status===200&&exact(out,['draftId','requestId','revision','status','testOnly','homeBookingEnabled'])&&out.draftId===body.draftId&&out.requestId===body.requestId&&out.revision===body.expectedRevision+1&&out.status===(body.action==='SUBMIT'?'PENDING_INDEPENDENT_REVIEW':'REVOKED_PENDING_DRAFT')&&out.testOnly===true&&out.homeBookingEnabled===false);
   return out;
  }catch{if(mutation&&sent)return unknown;throw Error('GS_PENDING_ADDRESS_CLOSED');}
 }
 return Object.freeze({admit:signal=>request(m.admitRoute,{},signal,false),act:(body,signal)=>request(m.actRoute,body,signal,true)});
}
const el=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n;};
export function mountPendingAddressDraft(target,{client,isCurrent}={}){
 // No capability: no entry fields or private requests. A separate reviewed
 // route must authorize this module before mounting it in any application.
 target.replaceChildren();const heading=el('h2','नया पता · नियंत्रित परीक्षण'),info=el('p','केवल काल्पनिक QA विवरण। पहले से जाँचा हुआ पता और उसकी पुष्टि नहीं बदलती। नया पता स्वतंत्र जाँच के लिए रहेगा; इससे ऑर्डर, बुकिंग या भुगतान नहीं होगा।'),status=el('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');target.append(heading,info,status);
 if(!client||typeof client.admit!=='function'||typeof client.act!=='function'||typeof isCurrent!=='function'){status.textContent='पता दर्ज करने की अनुमति उपलब्ध नहीं है।';return{dispose(){target.replaceChildren();}};}
 let closed=false,busy=false,admitted=false,locked=false,revision=0,draftId=null,active=new AbortController();
 const form=el('form');form.autocomplete='off';form.hidden=true;
 const fields={};
 for(const [name,label] of [['recipient','प्राप्तकर्ता का काल्पनिक नाम'],['line','काल्पनिक घर या सड़क'],['locality','काल्पनिक मोहल्ला']]){const l=el('label',label),i=el('input');i.type='text';i.name=name;i.required=true;i.maxLength=68;i.autocomplete='off';i.placeholder='QA TEST EXAMPLE';i.pattern='QA TEST [A-Z0-9 \\-]{1,60}';l.append(i);form.append(l,el('br'));fields[name]=i;}
 form.append(el('p','केवल QA TEST से शुरू होने वाला काल्पनिक अंग्रेज़ी पाठ। जिला: उज्जैन · पिन: 456001 · फ़ोन: 0000000000 (काल्पनिक)।'));
 const consentLabel=el('label'),consent=el('input');consent.type='checkbox';consent.required=true;consentLabel.append(consent,document.createTextNode(' मैं यह काल्पनिक पता स्वतंत्र जाँच के लिए भेजने की पुष्टि करता/करती हूँ।'));const submit=el('button','पता जाँच के लिए भेजें');submit.type='submit';form.append(consentLabel,el('br'),submit);target.append(form);
 const revokeForm=el('form');revokeForm.hidden=true;const revokeLabel=el('label'),revokeConsent=el('input');revokeConsent.type='checkbox';revokeConsent.required=true;revokeLabel.append(revokeConsent,document.createTextNode(' मैं सिर्फ़ इस लंबित काल्पनिक पते को वापस लेने की पुष्टि करता/करती हूँ।'));const revokeBtn=el('button','लंबित पता वापस लें');revokeBtn.type='submit';revokeForm.append(revokeLabel,el('br'),revokeBtn);target.append(revokeForm);
 function wipe(){for(const i of Object.values(fields))i.value='';consent.checked=revokeConsent.checked=false;}
 function current(){return !closed&&target.isConnected&&isCurrent()&&!document.hidden;}
 function controls(){const on=admitted&&!locked&&!busy&&current()&&navigator.onLine;form.hidden=!admitted||locked;revokeForm.hidden=!admitted||locked||revision===0;for(const i of [...Object.values(fields),consent,submit,revokeConsent,revokeBtn])i.disabled=!on;}
 function close(){if(closed)return;closed=true;active.abort();wipe();draftId=null;revision=0;admitted=false;form.hidden=revokeForm.hidden=true;status.textContent='खाता या सत्र बदल गया। निजी जानकारी हटाई गई।';}
 function offline(){wipe();if(busy){locked=true;active.abort();status.textContent='नतीजा अभी स्पष्ट नहीं है। दोबारा न भेजें। स्वतंत्र स्थिति जाँच उपलब्ध होने तक रोकें।';}else status.textContent='इंटरनेट बंद है। कुछ भी नहीं भेजा गया; निजी विवरण फिर भरें।';controls();}
 function online(){if(!locked&&current())status.textContent='फिर ऑनलाइन हैं। निजी विवरण और पुष्टि फिर भरें।';controls();}
 function vis(){if(document.hidden||!isCurrent())close();}
 function session(){close();}
 window.addEventListener('offline',offline);window.addEventListener('online',online);window.addEventListener('gramsetu:staging-session-changed',session);document.addEventListener('visibilitychange',vis);
 async function send(action){
  if(!current()||!navigator.onLine||busy||locked||!admitted||action==='SUBMIT'&&!consent.checked||action==='REVOKE'&&(!revokeConsent.checked||revision===0))return;
  if(action==='SUBMIT'&&!form.reportValidity())return;
  busy=true;controls();const body={action,draftId:draftId||crypto.randomUUID(),requestId:crypto.randomUUID(),expectedRevision:revision,confirmed:true};
  if(action==='SUBMIT')body.fields={recipient:fields.recipient.value,phone:'0000000000',line:fields.line.value,locality:fields.locality.value,district:'Ujjain',state:'Madhya Pradesh',pincode:'456001'};
  wipe();status.textContent='अनुमति और अनुरोध की जाँच हो रही है।';
  let result;try{result=await client.act(body,active.signal);}catch{result=unknown;}
  if(!current()){close();return;}busy=false;
  if(locked||result?.status==='OUTCOME_UNKNOWN'){locked=true;status.textContent='नतीजा अभी स्पष्ट नहीं है। दोबारा न भेजें। स्वतंत्र स्थिति जाँच उपलब्ध होने तक रोकें।';}
  else if(result===null){status.textContent='अनुरोध मंज़ूर नहीं हुआ। कोई अगला काम अपने-आप नहीं होगा।';}
  else{draftId=result.draftId;revision=result.revision;if(action==='REVOKE'){locked=true;status.textContent='लंबित पता वापस ले लिया गया। पुराना जाँचा पता नहीं बदला।';}else{status.textContent='संस्करण '+revision+' स्वतंत्र जाँच के लिए लंबित है। यह जाँचा या बुकिंग के लिए स्वीकार पता नहीं है।';submit.textContent='नया संस्करण जाँच के लिए भेजें';}}
  controls();
 }
 form.onsubmit=e=>{e.preventDefault();void send('SUBMIT');};revokeForm.onsubmit=e=>{e.preventDefault();void send('REVOKE');};
 controls();status.textContent='वर्तमान अनुमति की जाँच हो रही है।';
 void(async()=>{try{await client.admit(active.signal);if(!current()){close();return;}admitted=true;status.textContent='काल्पनिक लंबित पता दर्ज कर सकते हैं।';controls();}catch{if(current()){status.textContent='पता दर्ज करने की वर्तमान अनुमति नहीं मिली।';controls();}}})();
 return{dispose(){close();window.removeEventListener('offline',offline);window.removeEventListener('online',online);window.removeEventListener('gramsetu:staging-session-changed',session);document.removeEventListener('visibilitychange',vis);target.replaceChildren();}};
}
