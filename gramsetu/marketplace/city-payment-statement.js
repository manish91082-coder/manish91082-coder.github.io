// Read-only synthetic buyer statement. Never enabled in public candidate,
// normal shared application, or live commerce. Existing receipt unchanged.
import { isHostedCityOperationalMvpEnabled } from "./backend.js";
import { fixtureEnabled } from "./fixture-api.js";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const money=new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const fields=["subtotal_minor","pickup_fee_minor","grand_total_minor","captured_minor","refunded_minor","net_minor"];
const keys=["synthetic_only","document_type","order_id","currency",...fields,"refund_pending"].sort().join("|");

export function cityPaymentStatementEnabled(){
  return isHostedCityOperationalMvpEnabled()||fixtureEnabled("gs_city_payment_statement");
}
function validStatement(value,row){
  return value&&typeof value==="object"&&Object.keys(value).sort().join("|")===keys
    &&value.synthetic_only===true&&value.document_type==="TEST_PAYMENT_STATEMENT"
    &&value.order_id===row.order_id&&value.currency==="INR"&&typeof value.refund_pending==="boolean"
    &&fields.every(k=>Number.isSafeInteger(value[k])&&value[k]>=0)
    &&value.subtotal_minor+value.pickup_fee_minor===value.grand_total_minor
    &&value.grand_total_minor===value.captured_minor
    &&value.refunded_minor<=value.captured_minor
    &&value.net_minor===value.captured_minor-value.refunded_minor
    &&Number.isFinite(row.grand_total)&&Math.round(row.grand_total*100)===value.grand_total_minor;
}

export function mountCityPaymentStatement(card,row,{rpc,run}){
  if(!cityPaymentStatementEnabled()||!uuid.test(row?.order_id))return;
  const button=document.createElement("button");
  button.type="button";button.className="gs-action";button.textContent="परीक्षण भुगतान का हिसाब देखें";
  const region=document.createElement("section");
  region.setAttribute("aria-label","परीक्षण भुगतान और वापसी का हिसाब");region.hidden=true;
  const clear=()=>{region.replaceChildren();region.hidden=true;button.setAttribute("aria-expanded","false");};
  button.setAttribute("aria-expanded","false");
  // Existing workspace session-change handler removes the entire order panel.
  // Recheck the actor around the request and never retain a per-card global listener.
  button.addEventListener("click",()=>run(async()=>{
    clear();
    const before=await rpc("session",{fresh:true});
    if(!card.isConnected||!uuid.test(before?.user_id))return "इस खाते का परीक्षण हिसाब देखने के लिए साइन इन करें।";
    const value=await rpc("read_my_city_p0_test_payment_statement",{p_order_id:row.order_id});
    const after=await rpc("session",{fresh:true});
    if(!card.isConnected||before.user_id!==after?.user_id)return "";
    if(!validStatement(value,row))throw Error("Invalid synthetic payment statement");
    const title=document.createElement("h5");title.tabIndex=-1;title.textContent="परीक्षण हिसाब — वास्तविक भुगतान या कर चालान नहीं";
    const details=document.createElement("dl");
    for(const [label,field] of [["सामान का परीक्षण मूल्य","subtotal_minor"],["पिकअप शुल्क","pickup_fee_minor"],["कुल परीक्षण रकम","grand_total_minor"],
      ["दर्ज परीक्षण भुगतान","captured_minor"],["दर्ज परीक्षण वापसी भुगतान","refunded_minor"],["बची परीक्षण रकम","net_minor"]]){
      const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=money.format(value[field]/100);details.append(dt,dd);
    }
    const note=document.createElement("p");
    note.textContent=value.refund_pending?"वापसी भुगतान की पुष्टि बाकी है।":"इस हिसाब में सिर्फ़ सत्यापित परीक्षण प्रविष्टियाँ हैं।";
    region.replaceChildren(title,details,note);
    region.hidden=false;button.setAttribute("aria-expanded","true");title.focus();
    return "परीक्षण भुगतान का हिसाब खुला। कोई वास्तविक रकम नहीं कटी।";
  }));
  card.append(button,region);
}
