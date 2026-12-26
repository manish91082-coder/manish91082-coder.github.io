// Disposable local browser workflow for the canonical City P0 inward-stock RPCs.
// No hosted integration, real shipment acknowledgement, money, or automatic acceptance.
import {cityMvpTransportEnabled as fixtureEnabled,callCityMvpRpc as callFixtureRpc} from "./city-mvp-transport.js";
const flag="gs_city_inbound", ns="__city_inbound_fixture__";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const qa=/^QA-[A-Za-z0-9_-]{3,75}$/;
const dispositions={PENDING_INSPECTION:"जाँच बाकी · अलग रखा",COUNT_MISMATCH:"गिनती नहीं मिली · पूरा अलग रखा",
  HOLD:"जाँच पर अलग रखा",PARTIAL_ACCEPTED:"कुछ मात्रा स्वीकृत",ACCEPTED:"पूरी गिनी मात्रा स्वीकृत"};
const id=v=>typeof v==="string"&&uuid.test(v);
const qty=v=>Number.isInteger(v)&&v>=0&&v<=1000;
const label=v=>typeof v==="string"&&v.trim().length>0&&v.length<=500;
const productLabel=row=>[row.product_name,row.variant_name,row.location_name].filter(Boolean).join(" · ");
const validChoice=row=>id(row?.listing_id)&&id(row.location_id)&&label(row.product_name)&&label(row.location_name)&&(!row.variant_name||label(row.variant_name));
const validReceipt=row=>validChoice(row)&&id(row.receipt_id)&&qty(row.received_quantity)&&row.received_quantity>0&&
  Object.hasOwn(dispositions,row.disposition)&&qty(row.quarantine_quantity)&&row.quarantine_quantity<=row.received_quantity&&
  (row.disposition==="PENDING_INSPECTION" ? row.counted_quantity===null&&row.accepted_quantity===null&&row.quarantine_quantity===row.received_quantity :
    qty(row.counted_quantity)&&qty(row.accepted_quantity)&&row.accepted_quantity<=row.counted_quantity&&row.accepted_quantity+row.quarantine_quantity===row.received_quantity)&&
  typeof row.can_inspect==="boolean"&&typeof row.can_accept==="boolean";
function validWork(work,actor,role){
  return work?.synthetic_only===true&&work.actor_id===actor&&work.role===role&&Array.isArray(work.choices)&&work.choices.length<=50&&
    work.choices.every(validChoice)&&new Set(work.choices.map(c=>c.listing_id)).size===work.choices.length&&
    Array.isArray(work.receipts)&&work.receipts.length<=50&&work.receipts.every(validReceipt)&&
    new Set(work.receipts.map(r=>r.receipt_id)).size===work.receipts.length;
}
async function bytes(value) { return new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))); }
const hex=buffer=>[...buffer].map(b=>b.toString(16).padStart(2,"0")).join("");
async function stableId(value) {
  const b=(await bytes("GRAMSETU-DISPOSABLE-CITY-INBOUND:"+value)).slice(0,16);
  b[6]=(b[6]&15)|0x50; b[8]=(b[8]&63)|0x80;
  const h=hex(b);return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
async function proof(value) { if(!qa.test(value))throw Error("invalid_qa_ref");return hex(await bytes("GRAMSETU-CITY-INBOUND-QA:"+value)); }
export function cityInboundFixtureEnabled(role,tab) {
  return fixtureEnabled(flag)&&((role==="seller"&&tab==="inventory")||(role==="ops"&&tab==="verification"));
}
export function mountCityInboundFixture(panel,workspaceRole) {
  if(!fixtureEnabled(flag))return;
  const role=workspaceRole==="seller"?"SELLER":"VERIFIER";
  const seller=role==="SELLER";
  const rpc=(method,args={})=>callFixtureRpc(flag,ns,method,args);
  panel.innerHTML=`<h3>${seller?"प्राप्त माल · परीक्षण आवक":"प्राप्त माल · स्वतंत्र परीक्षण जाँच"}</h3>
    <p>केवल अलग स्थानीय गैर-खाद्य नमूना। वास्तविक खरीद, भुगतान या व्यावसायिक माल नहीं।</p>
    <p role="status" aria-live="polite">अधिकृत परीक्षण खाता जाँच रहे हैं…</p>
    <button class="gs-action" type="button" data-inbound-refresh>प्राप्त माल की सूची जाँचें</button>
    <section data-inbound-private hidden>
    ${seller?`<form data-inbound-form>
      <label>समीक्षित परीक्षण उत्पाद और केंद्र <select name="listing" required></select></label>
      <label>नमूना शिपमेंट लाइन संदर्भ (QA-) <input name="shipment" pattern="QA-[A-Za-z0-9_-]{3,75}" maxlength="78" required></label>
      <label>प्राप्त पैक की गिनती <input name="quantity" type="number" min="1" max="1000" step="1" required></label>
      <label>प्राप्ति प्रमाण का परीक्षण संदर्भ (QA-) <input name="evidence" pattern="QA-[A-Za-z0-9_-]{3,75}" maxlength="78" required></label>
      <label><input type="checkbox" name="confirmed" required> मैंने माल गिना है और इसे जाँच तक अलग रखूँगा।</label>
      <button class="gs-action primary" type="submit">प्राप्त परीक्षण माल अलग रखें</button></form>`:
      `<form data-inbound-form>
      <label>जाँच के लिए प्राप्त माल <select name="receipt" required></select></label>
      <p data-inbound-review-info></p>
      <label>मेरे सामने गिने पैक <input name="counted" type="number" min="0" max="1000" step="1" required></label>
      <label>ठीक मिले और स्वीकृत पैक <input name="accepted" type="number" min="0" max="1000" value="0" step="1" required></label>
      <label>स्वतंत्र जाँच का परीक्षण प्रमाण (QA-) <input name="evidence" pattern="QA-[A-Za-z0-9_-]{3,75}" maxlength="78" required></label>
      <label><input type="checkbox" name="confirmed" required> मैंने खुद गिनती और ठीक मिले पैक की जाँच की है।</label>
      <button class="gs-action primary" type="submit">परीक्षण जाँच की पुष्टि करें</button></form>`}
      <h4>प्राप्त माल और जाँच का रिकॉर्ड</h4><ul data-inbound-records></ul>
    </section>`;
  const status=panel.querySelector("[role=status]"), area=panel.querySelector("[data-inbound-private]"),
    form=panel.querySelector("[data-inbound-form]"), list=panel.querySelector("[data-inbound-records]"),
    choice=form.elements[seller?"listing":"receipt"], approve=form.elements.confirmed,
    button=form.querySelector("button"), signals=new AbortController();
  let active=null, generation=0,busy=false,work=null;
  function lock(message){
    generation++;active=null;work=null;busy=false;area.hidden=true;
    form.reset();choice.replaceChildren();list.replaceChildren();approve.checked=false;button.disabled=true;
    status.textContent=message||"परीक्षण खाता अधिकृत नहीं है।";
  }
  function guard(expected,revision){
    if(!panel.isConnected||active!==expected||generation!==revision)throw Error("session_changed");
  }
  const setStatus=(message)=>{status.textContent=message;};
  function rows(){
    if(!work)return;
    const current=choice.value;
    choice.replaceChildren(new Option("चुनें",""));
    const options=seller?work.choices:work.receipts.filter(r=>r.can_inspect&&r.disposition==="PENDING_INSPECTION");
    for(const row of options)
      choice.append(new Option(productLabel(row)+(seller?"":` · प्राप्त ${row.received_quantity} · ${row.receipt_id.slice(0,8)}`),seller?row.listing_id:row.receipt_id));
    if([...choice.options].some(option=>option.value===current))choice.value=current;
    list.replaceChildren();
    if(!work.receipts.length){const item=document.createElement("li");item.textContent="कोई परीक्षण प्राप्ति नहीं।";list.append(item);}
    for(const row of work.receipts){
      const item=document.createElement("li");item.dataset.receiptId=row.receipt_id;
      const title=document.createElement("strong");title.textContent=productLabel(row);
      const text=document.createElement("p");text.textContent=`प्राप्त: ${row.received_quantity} · ${dispositions[row.disposition]} · स्वीकृत: ${row.accepted_quantity??"—"} · अलग: ${row.quarantine_quantity}`+
        (row.counted_quantity===null?"":` · गिने: ${row.counted_quantity}`);
      item.append(title,text);list.append(item);
    }
    area.hidden=false;reviewState();
  }
  const selected=()=>work?.[seller?"choices":"receipts"].find(row=>(seller?row.listing_id:row.receipt_id)===choice.value);
  function reviewState(){
    const row=selected();
    if(!seller){
      const counted=form.elements.counted.valueAsNumber;
      const mayAccept=Boolean(row?.can_accept&&row.can_inspect&&counted===row.received_quantity);
      const input=form.elements.accepted;
      if(!mayAccept)input.value="0";
      input.max=String(mayAccept?row.received_quantity:0);
      input.disabled=!mayAccept;
      panel.querySelector("[data-inbound-review-info]").textContent=row
        ? `प्राप्ति में दर्ज: ${row.received_quantity} पैक। ${row.can_accept?"गिनती मिलने पर ठीक पाए पैक खुद भरें।":"वर्तमान उत्पाद मंज़ूरी नहीं; केवल अलग रखने की जाँच संभव है।"}`
        : "प्राप्ति चुनें; गिनती या स्वीकृति अपने-आप नहीं भरेगी।";
    }
    for (const field of form.elements) {
      if (field===button || field===form.elements.accepted) continue;
      field.disabled=busy;
    }
    if(!seller&&busy) form.elements.accepted.disabled=true;
    button.disabled=busy||!row;
  }
  async function refresh(expected,revision){
    const response=await rpc("list_city_p0_test_inbound_work",{p_role:role});
    guard(expected,revision);
    if(!validWork(response,expected,role))throw Error("invalid_work");
    work=response;rows();
  }
  async function connect(){
    lock("अधिकृत परीक्षण खाता जाँच रहे हैं…");
    const revision=generation;
    try{
      const session=await rpc("session");
      if(revision!==generation||!panel.isConnected)return;
      if(!id(session?.user_id))throw Error("invalid_session");
      active=session.user_id;
      await refresh(active,revision);
      setStatus(work.choices.length||work.receipts.length?"अधिकृत परीक्षण सूची मिली।":"कोई पात्र परीक्षण उत्पाद या प्राप्ति नहीं।");
    }catch{
      if(revision===generation)lock("परीक्षण खाते या केंद्र की अनुमति नहीं मिली।");
    }
  }
  async function submit(event){
    event.preventDefault();
    if(busy||!active||!approve.checked||!form.reportValidity())return;
    const expected=active,revision=generation,row=selected();
    if(!row)return;
    busy=true;reviewState();
    let recorded=false;
    try{
      const reference=form.elements.evidence.value.trim(), evidence=await proof(reference);
      let method,args;
      if(seller){
        const shipmentRef=form.elements.shipment.value.trim(), quantity=form.elements.quantity.valueAsNumber;
        if(!qa.test(shipmentRef)||!qty(quantity)||quantity===0)throw Error("invalid_receipt");
        const shipment=await stableId("SHIPMENT:"+shipmentRef);
        method="receive_city_p0_test_inventory";
        args={p_listing:row.listing_id,p_location:row.location_id,p_receipt:await stableId("RECEIPT:"+expected+":"+shipment),
          p_shipment_ref:shipment,p_quantity:quantity,p_evidence_sha256:evidence,p_confirmed:true};
      }else{
        const counted=form.elements.counted.valueAsNumber,accepted=Number(form.elements.accepted.value);
        if(!qty(counted)||!qty(accepted)||accepted>counted||accepted>row.received_quantity||
           (accepted>0&&(!row.can_accept||counted!==row.received_quantity)))throw Error("invalid_inspection");
        method="inspect_city_p0_test_inventory";
        args={p_receipt:row.receipt_id,p_inspection:await stableId("INSPECTION:"+expected+":"+row.receipt_id),
          p_counted:counted,p_accepted:accepted,p_evidence_sha256:evidence,p_confirmed:true};
      }
      guard(expected,revision);
      const session=await rpc("session");guard(expected,revision);
      if(session?.user_id!==expected){lock("परीक्षण खाता बदल गया। सूची फिर जाँचें।");return;}
      const result=await rpc(method,args);guard(expected,revision);
      if(result?.synthetic_only!==true||result.receipt_id!==args.p_receipt||typeof result.replayed!=="boolean"||
         (seller ? !id(result.quarantine_lot_id)||result.received_quantity!==args.p_quantity :
           result.inspection_id!==args.p_inspection||result.accepted_quantity!==args.p_accepted||
           result.quarantine_quantity!==row.received_quantity-args.p_accepted||
           !Object.hasOwn(dispositions,result.disposition)||result.disposition==="PENDING_INSPECTION"))
        throw Error("unverified_result");
      recorded=true;
      approve.checked=false;
      // Clear form only after an exact server confirmation; a lost response retains retry inputs.
      form.reset();
      await refresh(expected,revision);
      setStatus(seller?"प्राप्त परीक्षण माल अलग रखा गया। ऑनलाइन स्टॉक नहीं बढ़ा।":
        `परीक्षण जाँच दर्ज हुई: ${dispositions[result.disposition]} · स्वीकृत ${result.accepted_quantity} पैक।`);
    }catch(err){
      if(generation!==revision||active!==expected)return;
      if([401,403].includes(err?.status)){lock("इस परीक्षण कार्य की अनुमति नहीं है।");return;}
      setStatus(recorded?"सर्वर ने परीक्षण रिकॉर्ड स्वीकार किया; सूची फिर जाँचें।":
        "सर्वर पुष्टि बाकी या विवरण अमान्य है। वही विवरण जाँचकर फिर पुष्टि करें।");
    }finally{
      if(generation===revision){approve.checked=false;busy=false;reviewState();}
    }
  }
  // Native mobile focus/keyboard navigation must not land beneath the sticky
  // top nav or fixed shortcuts. A proof field and its confirmation are treated
  // as one scroll group when both can fit, avoiding a hidden next checkbox.
  function revealFocusedControl(control) {
    if(!panel.isConnected||document.activeElement!==control)return;
    const rect=control.getBoundingClientRect();
    const upper=Math.max(0,document.querySelector(".site-header")?.getBoundingClientRect().bottom||0)+10;
    const shortcut=document.querySelector(".mobile-bottom-nav");
    const lower=Math.min(window.innerHeight,shortcut?.offsetHeight ? shortcut.getBoundingClientRect().top : window.innerHeight)-10;
    if(lower<=upper)return;
    let start=rect.top,end=rect.bottom;
    if(control===form.elements.evidence){
      const confirmation=approve.closest("label")?.getBoundingClientRect();
      if(confirmation && confirmation.bottom-start<=lower-upper){
        end=Math.max(end,confirmation.bottom);
      }
    }
    if(start<upper||end>lower){
      window.scrollBy({top:(start+end-upper-lower)/2,behavior:"instant"});
    }
  }
  form.addEventListener("focusin",e=>{
    const control=e.target;
    if(control.matches("input,select,button"))requestAnimationFrame(()=>revealFocusedControl(control));
  });
  choice.addEventListener("change",()=>{approve.checked=false;reviewState();});
  form.addEventListener("input",e=>{if(e.target!==approve){approve.checked=false;reviewState();}});
  form.addEventListener("submit",submit);
  panel.querySelector("[data-inbound-refresh]").addEventListener("click",connect);
  window.addEventListener("gramsetu:staging-session-changed",connect,{signal:signals.signal});
  const cleanup=setInterval(()=>{if(!panel.isConnected){signals.abort();clearInterval(cleanup);}},500);
  void connect();
}
