// Protected synthetic POS review only. Never enable terminal enrollment, offline
// sale, queue access or payment from this normal dashboard route.
import {callCityMvpRpc,cityMvpTransportEnabled} from "./city-mvp-transport.js";
const flag="gs_city_pos_review",ns="__city_pos_review_fixture__";
const rpc=(name,args={})=>callCityMvpRpc(flag,ns,name,args);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states={
 CLOSED:"परीक्षण मिलान बंद",ENROLMENT_REVIEW_REQUIRED:"टर्मिनल प्रमाण की जाँच बाकी",
 SUSPENDED_REVIEW_REQUIRED:"टर्मिनल बंद — अलग जाँच बाकी",OPERATOR_SCOPE_REVIEW_REQUIRED:"ऑपरेटर की अनुमति की जाँच बाकी",
 LOT_REVIEW_REQUIRED:"माल के बैच की अलग जाँच बाकी",PHYSICAL_COUNT_REQUIRED:"स्वतंत्र भौतिक गिनती बाकी"
};
export function cityPosReviewEnabled(role,tab){
 return cityMvpTransportEnabled(flag)&&((role==="seller"&&tab==="inventory")||(role==="ops"&&tab==="verification"));
}
const number=n=>Number.isInteger(n)&&n>=0&&n<=1000;
function validRow(r,role){
 return uuid.test(r?.allotment_id)&&typeof r.product_name==="string"&&r.product_name.trim()
  &&typeof r.site_name==="string"&&r.site_name.trim()&&Object.hasOwn(states,r.status)
  &&[r.allocated_quantity,r.recorded_quantity,r.held_unreconciled_quantity,r.returned_quantity].every(number)
  &&r.allocated_quantity>0&&r.recorded_quantity<=r.allocated_quantity
  &&(r.status==="CLOSED"?r.held_unreconciled_quantity===0&&r.returned_quantity+r.recorded_quantity===r.allocated_quantity:
    r.returned_quantity===0&&r.held_unreconciled_quantity+r.recorded_quantity===r.allocated_quantity)
  &&typeof r.can_reconcile==="boolean"&&(!r.can_reconcile||role==="OPS"&&r.status==="PHYSICAL_COUNT_REQUIRED");
}
export function mountCityPosReview(panel,role){
 const scope=role==="seller"?"SELLER":"OPS";
 panel.innerHTML='<h3>दुकान POS — परीक्षण स्टॉक का मिलान</h3><p>केवल दर्ज परीक्षण रिकॉर्ड। ऑफलाइन बिक्री, टर्मिनल सक्रिय करना और असली भुगतान इस स्क्रीन पर उपलब्ध नहीं। बिना मिलान का बचा माल ऑनलाइन बिक्री के लिए उपलब्ध नहीं माना जाता।</p><button class="gs-action" type="button" data-pos-review-refresh>परीक्षण स्थिति फिर देखें</button><p role="status" aria-live="polite"></p><div data-pos-review-rows class="gs-grid"></div>';
 const status=panel.querySelector("[role=status]"),rows=panel.querySelector("[data-pos-review-rows]"),refresh=panel.querySelector("[data-pos-review-refresh]");
 let generation=0,pending=false;
 const active=token=>panel.isConnected&&token===generation;
 const clear=()=>rows.replaceChildren();
 async function load(){
  if(pending)return;
  pending=true;refresh.disabled=true;const token=++generation;clear();status.textContent="परीक्षण रिकॉर्ड खुल रहे हैं…";
  try{
   const before=await rpc("session");if(!uuid.test(before?.user_id))throw Error("No session");
   const data=await rpc("list_city_pos_test_reconciliation_work",{p_role:scope});
   const after=await rpc("session");if(!active(token))return;
   if(data?.synthetic_only!==true||data.actor_id!==before.user_id||after?.user_id!==before.user_id||data.role!==scope||
      !Array.isArray(data.rows)||data.rows.length>20||!data.rows.every(r=>validRow(r,scope))||
      new Set(data.rows.map(r=>r.allotment_id.toLowerCase())).size!==data.rows.length)throw Error("Invalid POS review scope");
   for(const r of data.rows)render(r,before.user_id,token);
   status.textContent=data.rows.length?"अधिकृत परीक्षण रिकॉर्ड मिले।":"कोई अधिकृत परीक्षण आवंटन नहीं।";
  }catch{if(active(token)){clear();status.textContent="परीक्षण स्टॉक का रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें।";}}
  finally{pending=false;refresh.disabled=false;}
 }
 function render(r,actor,token){
  const card=document.createElement("article");card.className="gs-card";
  card.dataset.posReviewAllotment=r.allotment_id;
  const heading=document.createElement("h4");heading.textContent=r.product_name+" · "+r.site_name;card.append(heading);
  const detail=document.createElement("dl");
  for(const [label,value] of [["स्थिति",states[r.status]],["अलग किए गए पैक",r.allocated_quantity],
    ["सर्वर पर दर्ज परीक्षण रसीद के पैक",r.recorded_quantity],
    ["बिना मिलान अलग रखा अनुमानित बचा माल",r.held_unreconciled_quantity],
    ["मिलान के बाद लौटाए गए परीक्षण पैक",r.returned_quantity]]){
   const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=String(value);detail.append(dt,dd);
  }
  card.append(detail);
  if(r.can_reconcile){
   const form=document.createElement("form");form.className="gs-review-form";
   form.innerHTML='<fieldset><legend>स्वतंत्र परीक्षण भौतिक गिनती</legend><label>मेरे सामने गिने बचे पैक <input name="counted" type="number" min="0" max="1000" step="1" inputmode="numeric" required></label><label>स्वतंत्र परीक्षण प्रमाण का UUID <input name="evidence" maxlength="36" required autocomplete="off"></label><p>दर्ज रसीदें और वास्तव में गिने बचे पैक ही मिलेंगे; अनुमान न डालें। प्रमाण पहले से अलग दर्ज होना चाहिए।</p><label><input type="checkbox" name="confirmed" required> मैंने स्वतंत्र परीक्षण प्रमाण और भौतिक गिनती जाँची।</label><button type="submit" class="gs-action">परीक्षण स्टॉक का मिलान बंद करें</button><p role="status"></p></fieldset>';
   const local=form.querySelector("[role=status]");let retry=null;
   form.addEventListener("input",event=>{
    if(event.target.name!=="confirmed"){
     form.elements.confirmed.checked=false;retry=null;local.textContent="";
    }
   });
   form.addEventListener("submit",async event=>{
    event.preventDefault();if(pending||!active(token)||!form.elements.confirmed.checked)return;
    const counted=form.elements.counted.valueAsNumber,evidence=form.elements.evidence.value.trim().toLowerCase();
    if(!number(counted)||!uuid.test(evidence)){
     local.textContent="सही परीक्षण प्रमाण और गिने हुए पैक दर्ज करें।";return;
    }
    if(!retry)retry={p_close_id:crypto.randomUUID(),p_allotment:r.allotment_id,p_expected_allocated:r.allocated_quantity,
      p_expected_recorded:r.recorded_quantity,p_physical_count:counted,p_evidence_ref:evidence,p_confirmed:true};
    const request=retry;
    pending=true;refresh.disabled=true;[...form.elements].forEach(el=>el.disabled=true);
    try{
     const before=await rpc("session");if(!active(token)||before?.user_id!==actor)throw Error("Scope changed");
     const saved=await rpc("confirm_city_pos_test_reconciliation",request);
     const after=await rpc("session");if(!active(token)||after?.user_id!==actor){clear();return;}
     if(saved?.synthetic!==true||saved.id!==request.p_close_id||saved.receipt_quantity!==r.recorded_quantity
        ||saved.returned_quantity!==counted||saved.returned_quantity+saved.receipt_quantity!==r.allocated_quantity)throw Error("Invalid close result");
     local.textContent="परीक्षण मिलान दर्ज हुआ; कोई वास्तविक बिक्री या पैसा नहीं।";
     // Re-read from server; do not compute usable stock in the browser.
     pending=false;refresh.disabled=false;await load();
    }catch{
     if(active(token)){
      form.elements.confirmed.checked=false;
      local.textContent="मिलान की पुष्टि नहीं मिली। दर्ज रसीद और गिनती फिर जाँचें; उसी प्रमाण पर दोबारा पुष्टि करें या स्थिति फिर खोलें।";
     }
    }finally{
     pending=false;refresh.disabled=false;[...form.elements].forEach(el=>el.disabled=false);
    }
   });
   card.append(form);
  }
  rows.append(card);
 }
 refresh.addEventListener("click",load);void load();
}
