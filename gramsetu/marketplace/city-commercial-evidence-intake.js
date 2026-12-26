// Protected opt-in intake. No browser storage, file names in payloads or OCR.
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MIME=["image/png","image/jpeg","image/webp","application/pdf"],MAX=8*1024*1024;
const roles={BUYER:"खरीदार",SELLER:"विक्रेता",PRODUCER:"उत्पादक",FRANCHISE:"फ़्रेंचाइज़",DISTRIBUTOR:"वितरक"};
const kinds={IDENTITY_DOCUMENT:"पहचान प्रमाण",BUSINESS_DOCUMENT:"व्यवसाय प्रमाण",ORIGIN:"उत्पत्ति प्रमाण",MEDIA:"उत्पाद चित्र",RIGHTS:"चित्र अधिकार",COMPLIANCE:"अनुपालन प्रमाण"};
let adapter;
export function configureCityCommercialEvidenceIntake({enabled=false,getSession,callRpc,uploadPrivateEvidence}={}){
 adapter=enabled===true&&[getSession,callRpc,uploadPrivateEvidence].every(x=>typeof x==="function")?{getSession,callRpc,uploadPrivateEvidence}:null;
}
export function createSameOriginEvidenceUploader({getAuthorizationHeaders=async()=>({})}={}){
 return async({intentId,mime,bytes})=>{
  if(!ID.test(intentId)||!MIME.includes(mime)||!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>MAX)throw Error("PRIVATE_UPLOAD_UNAVAILABLE");
  const headers=new Headers(await getAuthorizationHeaders());headers.set("content-type",mime);
  const r=await fetch("/api/gramsetu/commercial/private-evidence/"+intentId,{method:"POST",headers,body:bytes,credentials:"same-origin",redirect:"error",cache:"no-store"});
  if(!r.ok)throw Error("PRIVATE_UPLOAD_UNAVAILABLE");return r.json();
 };
}
export async function mountCityCommercialEvidenceIntake(path,target=document.querySelector(".page-shell")){
 if(!adapter||!target||!(/^\/apply\/(buyer|seller|producer|franchise|distributor)$/.test(path)||/^\/workspace\/(customer|seller|producer|franchise|distributor)(\/.*)?$/.test(path)||path==="/catalogue/commercial"||path==="/membership/documents")||target.querySelector("[data-city-commercial-evidence-intake]"))return;
 const a=adapter,section=document.createElement("section");section.className="gs-card";section.dataset.cityCommercialEvidenceIntake="true";
 section.innerHTML='<h2>निजी प्रमाण जमा करें</h2><p>फ़ाइल सिर्फ़ अधिकृत निजी समीक्षा के लिए है। कोई स्वतः पहचान, अधिकार या बिक्री मंज़ूरी नहीं। ऑफ़लाइन हो तो फ़ाइल इसी स्क्रीन में रहती है; अपने आप नहीं भेजी जाती।</p><p role="status" aria-live="polite"></p><button type="button" data-refresh>स्थिति फिर जाँचें</button><div data-receipts></div><form hidden><label>अपना आवेदन / उत्पाद<select name="target" required></select></label><label>प्रमाण प्रकार<select name="kind" required></select></label><label>स्थानीय फ़ाइल (PDF, PNG, JPEG, WebP)<input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required></label><label><input name="confirmed" type="checkbox" required>यह सही प्रमाण है और मैं इसे निजी समीक्षा के लिए भेजने की पुष्टि करता/करती हूँ।</label><button type="submit">निजी प्रमाण भेजें</button></form>';
 target.append(section);
 const status=section.querySelector("[role=status]"),form=section.querySelector("form"),receipts=section.querySelector("[data-receipts]"),sel=form.elements.target;
 let user=null,epoch=0,busy=false,pending=null,targets=[];
 const live=v=>section.isConnected&&adapter===a&&epoch===v;
 const identity=async()=>{const id=(await a.getSession())?.user?.id;return ID.test(id||"")?id:null;};
 const rpc=(n,p={})=>a.callRpc(n,p);
 const say=s=>status.textContent=s;
 const option=(select,value,label)=>select.append(new Option(label,value));
 const targetNow=()=>targets.find(t=>t.id===sel.value);
 const setKinds=()=>{form.elements.kind.replaceChildren();for(const k of targetNow()?.type==="ENROLLMENT"?["IDENTITY_DOCUMENT","BUSINESS_DOCUMENT"]:["ORIGIN","MEDIA","RIGHTS","COMPLIANCE"])option(form.elements.kind,k,kinds[k]);};
 const clear=()=>{form.reset();pending=null;};
 const list=async()=>{const r=await rpc("list_my_city_commercial_evidence_uploads",{p_limit:50});if(!Array.isArray(r))throw Error("invalid receipts");return r;};
 const showRows=rows=>{receipts.replaceChildren();for(const row of rows){if(!ID.test(row?.intent_id||"")||!Object.hasOwn(kinds,row.file_kind))continue;const p=document.createElement("p");p.textContent=kinds[row.file_kind]+": "+(row.status==="PENDING_REVIEW"&&ID.test(row.receipt_id||"")?"प्राप्त — समीक्षा लंबित। रसीद "+row.receipt_id:row.status==="EXPIRED"?"अवधि समाप्त":"फ़ाइल अभी प्राप्त नहीं");receipts.append(p);}};
 async function refresh(){
  const v=++epoch;form.hidden=true;receipts.replaceChildren();say("निजी स्थिति जाँच रहे हैं…");
  try{const next=await identity();if(!live(v))return;if(next!==user){clear();user=next;}if(!user){say("अपना अधिकृत खाता खोलें।");return;}
   const [en,work,rows]=await Promise.all([rpc("read_my_city_commercial_enrollments"),rpc("list_my_city_commercial_catalogue_work",{p_limit:30}),list()]);
   if(!Array.isArray(en)||!Array.isArray(work))throw Error("invalid targets");
   const entries=en.filter(r=>ID.test(r?.enrollment_id||"")&&Object.hasOwn(roles,r.role)&&r.policy_current===true&&!["REJECTED","WITHDRAWN"].includes(r.intake_status)).map(r=>({id:r.enrollment_id,type:"ENROLLMENT",label:roles[r.role]+" आवेदन"}));
   for(const r of work){if(!ID.test(r?.draft_id||"")||r.reviewed||r.listing_id)continue;const p=await rpc("read_my_city_commercial_catalogue_permissions",{p_draft:r.draft_id});if(p?.draft_id===r.draft_id&&(p.is_author===true||p.can_producer_confirm===true&&r.producer_confirmed===true))entries.push({id:r.draft_id,type:"CATALOGUE",label:"उत्पाद: "+String(r.product_name||"").slice(0,160)});}
   if(!live(v)||await identity()!==user||!live(v))return;
   const old=sel.value,k=form.elements.kind.value;targets=entries;sel.replaceChildren();for(const t of targets)option(sel,t.id,t.label);if(targets.some(t=>t.id===old))sel.value=old;setKinds();if([...form.elements.kind.options].some(x=>x.value===k))form.elements.kind.value=k;
   showRows(rows);form.hidden=!targets.length;say(targets.length?"फ़ाइल भेजने से पहले पुष्टि करें।":"इस खाते का योग्य आवेदन या उत्पाद नहीं मिला।");
  }catch{if(live(v))say("निजी स्थिति उपलब्ध नहीं। फिर जाँचें।");}
 }
 sel.addEventListener("change",()=>{pending=null;form.elements.confirmed.checked=false;setKinds();});
 for(const el of [form.elements.kind,form.elements.file])el.addEventListener("change",()=>{pending=null;form.elements.confirmed.checked=false;});
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(busy)return;const v=epoch,t=targetNow(),file=form.elements.file.files?.[0],kind=form.elements.kind.value;
  if(!navigator.onLine){say("ऑफ़लाइन: फ़ाइल भेजी नहीं गई। ऑनलाइन होकर फिर पुष्टि करें।");return;}
  if(!t||!form.elements.confirmed.checked||!file||!MIME.includes(file.type)||file.size<1||file.size>(t.type==="ENROLLMENT"?5*1024*1024:MAX)||kind==="MEDIA"&&file.type==="application/pdf"){say("मान्य फ़ाइल और पुष्टि आवश्यक हैं।");return;}
  busy=true;const btn=form.querySelector("[type=submit]");btn.disabled=true;for(const el of [sel,form.elements.kind,form.elements.file,form.elements.confirmed])el.disabled=true;
  try{
   if(await identity()!==user||!live(v))throw Error("session");
   const bytes=new Uint8Array(await file.arrayBuffer()),sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
   if(!live(v)||await identity()!==user||!live(v))return;
   const key=[t.type,t.id,kind,file.type,file.size,sha].join("|");
   if(!pending||pending.key!==key)pending={key,request:crypto.randomUUID(),intent:null};
   const p=pending;
   if(!p.intent){const intent=await rpc("create_my_city_commercial_evidence_upload_intent",{p_request_id:p.request,p_target_kind:t.type,p_target_id:t.id,p_file_kind:kind,p_mime:file.type,p_byte_count:file.size,p_sha256:sha,p_confirmed:true});if(!ID.test(intent?.intentId||"")||!["AWAITING_PRIVATE_UPLOAD","PENDING_REVIEW"].includes(intent.status))throw Error("intent");p.intent=intent.intentId;}
   if(!live(v)||await identity()!==user||!live(v)||!navigator.onLine)return;
   // Existing receipt is authoritative; retry same immutable intent, never create duplicate.
   const prior=(await list()).find(r=>r.intent_id===p.intent&&r.status==="PENDING_REVIEW"&&ID.test(r.receipt_id||""));
   if(!live(v)||await identity()!==user||!live(v)||!navigator.onLine)return;
   const result=prior?{intentId:prior.intent_id,receiptId:prior.receipt_id,status:prior.status}:await a.uploadPrivateEvidence({intentId:p.intent,mime:file.type,bytes});
   if(!live(v)||await identity()!==user||!live(v))return;
   if(result?.intentId!==p.intent||!ID.test(result.receiptId||"")||result.status!=="PENDING_REVIEW")throw Error("receipt");
   const actual=await list();if(!live(v)||await identity()!==user||!live(v))return;
   if(!actual.some(r=>r.intent_id===p.intent&&r.receipt_id===result.receiptId&&r.status==="PENDING_REVIEW"))throw Error("readback");
   clear();showRows(actual);say("प्रमाण प्राप्त — स्वतंत्र समीक्षा लंबित। कोई स्वतः मंज़ूरी नहीं।");
  }catch{if(live(v))say("प्राप्ति की पुष्टि नहीं हुई। स्थिति जाँचें और उसी फ़ाइल से फिर पुष्टि करें; कोई स्वतः पुनः प्रयास नहीं।");}
  finally{busy=false;btn.disabled=false;for(const el of [sel,form.elements.kind,form.elements.file,form.elements.confirmed])el.disabled=false;}
 });
 section.querySelector("[data-refresh]").onclick=refresh;
 const changed=()=>{clear();form.hidden=true;receipts.replaceChildren();user=null;refresh();};
 const offline=()=>{if(section.isConnected)say("ऑफ़लाइन: प्रमाण स्वतः नहीं भेजा जाएगा।");};
 window.addEventListener("gramsetu:staging-session-changed",changed);window.addEventListener("offline",offline);
 const dispose=()=>{epoch++;clear();user=null;window.removeEventListener("gramsetu:staging-session-changed",changed);window.removeEventListener("offline",offline);section.remove();};
 await refresh();return {dispose};
}
