import {cityMvpTransportEnabled as fixtureEnabled,callCityMvpRpc as callFixtureRpc} from "./city-mvp-transport.js";
const flag="gs_city_variant",ns="__city_variant_fixture__";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validId=x=>typeof x==="string"&&uuid.test(x);
const validText=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
const validVariant=v=>validId(v?.sku_id)&&validId(v.listing_id)&&validText(v.variant,80)&&Number.isInteger(v.pack_quantity)&&v.pack_quantity>=1&&v.pack_quantity<=1000&&["piece","set"].includes(v.pack_unit);
const validRow=r=>validId(r?.draft_id)&&Number.isInteger(r.revision)&&r.revision>0&&validText(r.family_name,200)&&validText(r.specifications,500)&&Array.isArray(r.variants)&&r.variants.every(validVariant);
export function cityVariantFixtureEnabled(role,tab){return role==="ops"&&tab==="verification"&&fixtureEnabled(flag);}
export function mountCityVariantFixture(panel){
  if(!fixtureEnabled(flag))return;
  panel.innerHTML=`<h3>समीक्षित उत्पाद के प्रकार बनाएं</h3>
    <p>काल्पनिक ART परीक्षण: केवल SKU और लिस्टिंग का प्रारूप बनेगा। यह बिक्री, मूल्य, स्टॉक या स्रोत की मंज़ूरी नहीं है।</p>
    <p role="status" aria-live="polite"></p>
    <button type="button" data-variant-refresh class="gs-action">समीक्षित प्रारूप देखें</button>
    <form data-variant-form hidden>
      <label>समीक्षित प्रारूप <select name="draft" required></select></label>
      <p data-variant-spec></p><ul data-variant-existing></ul>
      <label>समीक्षित विवरण में लिखा प्रकार <input name="variant" required maxlength="80"></label>
      <label>पैक मात्रा <input name="quantity" type="number" min="1" max="1000" step="1" required value="1"></label>
      <label for="gs-city-variant-unit">इकाई</label><select id="gs-city-variant-unit" name="unit"><option value="piece">पीस</option><option value="set">सेट</option></select>
      <label><input name="confirm" type="checkbox" required> मैं इस प्रकार को केवल परीक्षण प्रारूप के रूप में दर्ज करने की पुष्टि करता/करती हूँ।</label>
      <button type="submit" class="gs-action primary">परीक्षण SKU प्रारूप बनाएं</button>
    </form>`;
  const form=panel.querySelector("form"),select=form.elements.draft,status=panel.querySelector("[role=status]");
  const rpc=(name,args={})=>callFixtureRpc(flag,ns,name,args);
  const controller=new AbortController();
  let generation=0,actor=null,rows=[],busy=false,request=null;
  function clear(message){
    generation++; actor=null;rows=[];busy=false;request=null;
    form.reset();form.inert=false;select.replaceChildren();form.hidden=true;
    panel.querySelector("[data-variant-spec]").textContent="";
    panel.querySelector("[data-variant-existing]").replaceChildren();
    status.textContent=message||"अधिकृत परीक्षण खाते की जाँच जारी है…";
  }
  function view(){
    const row=rows.find(r=>r.draft_id===select.value);
    panel.querySelector("[data-variant-spec]").textContent=row?`संस्करण ${row.revision}: ${row.specifications}`:"";
    const list=panel.querySelector("[data-variant-existing]");list.replaceChildren();
    for(const v of row?.variants||[]){
      const item=document.createElement("li");
      item.textContent=`${v.variant} · ${v.pack_quantity} ${v.pack_unit==="piece"?"पीस":"सेट"} · SKU प्रारूप ${v.sku_id}`;
      list.append(item);
    }
    form.querySelector("button[type=submit]").disabled=!row;
  }
  function current(g,id){return panel.isConnected&&g===generation&&actor===id;}
  async function load(preserve=false){
    const oldRequest=request;
    const selected=select.value;
    clear();
    const g=generation;
    try{
      const session=await rpc("session");
      if(!panel.isConnected||g!==generation)return;
      if(!validId(session?.user_id))throw Error("denied");
      actor=session.user_id;
      const next=await rpc("list_city_p0_test_reviewed_variant_queue",{p_limit:20});
      if(!current(g,session.user_id))return;
      if((await rpc("session"))?.user_id!==actor){clear("खाता बदल गया। फिर जाँचें।");return;}
      if(!current(g,session.user_id))return;
      if(!Array.isArray(next)||next.length>20||new Set(next.map(r=>r.draft_id)).size!==next.length||!next.every(validRow))throw Error("invalid queue");
      rows=next;
      for(const r of rows)select.append(new Option(`${r.family_name} · संस्करण ${r.revision}`,r.draft_id));
      if(rows.some(r=>r.draft_id===selected))select.value=selected;
      if(preserve&&oldRequest?.actor===actor)request=oldRequest;
      form.hidden=!rows.length;
      view();
      status.textContent=rows.length?"अलग संचालन अधिकारी की परीक्षण कतार खुली।":"कोई पात्र समीक्षित प्रारूप नहीं।";
    }catch{if(g===generation)clear("कतार नहीं खुली। अलग अधिकृत संचालन खाते से जाँचें।");}
  }
  select.addEventListener("change",()=>{request=null;view();});
  form.addEventListener("input",()=>{if(!busy)request=null;});
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(busy||!actor||form.hidden||!form.reportValidity())return;
    const row=rows.find(r=>r.draft_id===select.value),variant=form.elements.variant.value.trim(),quantity=Number(form.elements.quantity.value);
    const unit=form.elements.unit.value;
    if(!row||!validText(variant,80)||!row.specifications.toLowerCase().includes(variant.toLowerCase())||!Number.isInteger(quantity)||quantity<1||quantity>1000||!["piece","set"].includes(unit)){
      status.textContent="समीक्षित विवरण में लिखा सही प्रकार और पैक मात्रा चुनें।";return;
    }
    const g=generation,id=actor;
    const args={p_draft:row.draft_id,p_revision:row.revision,p_variant:variant,p_pack_quantity:quantity,p_pack_unit:unit,p_confirmed:true};
    const fingerprint=JSON.stringify(args);
    if(request?.fingerprint!==fingerprint||request?.actor!==id)request={actor:id,fingerprint,key:crypto.randomUUID()};
    busy=true;form.inert=true;
    try{
      if((await rpc("session"))?.user_id!==id){clear("खाता बदल गया। फिर जाँचें।");return;}
      if(!current(g,id))return;
      const saved=await rpc("materialize_city_p0_test_variant_draft",{...args,p_request_id:request.key});
      if(!current(g,id))return;
      if((await rpc("session"))?.user_id!==id){clear("खाता बदल गया। फिर जाँचें।");return;}
      if(!current(g,id))return;
      if(!saved?.synthetic_only||saved.sale_ready!==false||!validId(saved.sku_id)||!validId(saved.listing_id))throw Error("invalid draft receipt");
      await load();
      if(actor===id&&rows.some(r=>r.variants.some(v=>v.sku_id===saved.sku_id&&v.listing_id===saved.listing_id)))
        status.textContent="परीक्षण SKU और लिस्टिंग प्रारूप सहेजा गया। बिक्री अभी बंद है।";
    }catch{
      if(current(g,id))status.textContent="सर्वर पुष्टि बाकी है। वही प्रकार और मात्रा फिर भेजें।";
    }finally{if(current(g,id)){busy=false;form.inert=false;}}
  });
  panel.querySelector("[data-variant-refresh]").addEventListener("click",()=>{if(!busy)void load(true);});
  window.addEventListener("gramsetu:staging-session-changed",()=>{clear("खाता बदल गया। फिर जाँचें।");void load();},{signal:controller.signal});
  const timer=setInterval(()=>{if(!panel.isConnected){clearInterval(timer);controller.abort();}},500);
  void load();
}
