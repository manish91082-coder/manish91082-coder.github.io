// Default-off commercial Finance / Ops reconciliation, no payout, bank login,
// raw evidence input, or local settlement. All work is from private reviewed packets.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const STATES={
 READY_FOR_FINANCE:"निजी प्रमाण की समीक्षा उपलब्ध — वित्त जाँच बाकी",
 AWAITING_FINANCE:"वित्त अधिकारी की पुष्टि बाकी",
 AWAITING_INDEPENDENT_REVIEW:"स्वतंत्र संचालन समीक्षा बाकी",
 READY_FOR_OPS:"स्वतंत्र प्रमाण की समीक्षा उपलब्ध — संचालन पुष्टि बाकी",
 REVIEW_EXPIRED:"प्रमाण की अवधि समाप्त — नई निजी समीक्षा चाहिए",
 REVIEWED_STATEMENT_MATCH:"दोनों समीक्षा पूरी — लेखा मिलान दर्ज",
};
const money=v=>Number.isSafeInteger(v)&&v>=0;
const isTime=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const actorOf=s=>{const id=s?.user?.id??s?.user_id;return typeof id==="string"&&UUID.test(id)?id.toLowerCase():null;};
const rupee=v=>new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"}).format(v/100);
const date=v=>new Intl.DateTimeFormat("hi-IN",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(v));
export function cityCommercialFinanceEnabled(role,tab,config){
 return ["finance","operations","admin"].includes(role)&&["finance","settlements","reconciliation"].includes(tab)&&config?.enabled===true&&["test","live"].includes(config.mode)&&typeof config.getSession==="function"&&typeof config.callRpc==="function";
}
export function validFinancePacket(row){
 if(!row||typeof row.packetId!=="string"||!UUID.test(row.packetId)||!["FINANCE","OPERATIONS_ADMIN"].includes(row.role)||!Object.hasOwn(STATES,row.state)||
 !(/^setl_[A-Za-z0-9]{1,100}$/).test(row.statementReference??"")||!Number.isInteger(row.orderCount)||row.orderCount<1||row.orderCount>100||
 !money(row.netMinor)||row.netMinor<=0||row.bankCreditMinor!==row.netMinor||row.currency!=="INR"||row.payoutStatus!=="NOT_PAID_BY_THIS_SYSTEM"||
 ![row.periodClosedAt,row.bankCreditAt,row.evidenceReviewedAt,row.validUntil].every(isTime)||Date.parse(row.bankCreditAt)<Date.parse(row.periodClosedAt)||Date.parse(row.validUntil)<=Date.parse(row.evidenceReviewedAt))return false;
 if(row.state==="READY_FOR_FINANCE"&&(row.role!=="FINANCE"||row.batchId!==null) ||row.state==="READY_FOR_OPS"&&(row.role!=="OPERATIONS_ADMIN"||!UUID.test(row.batchId??"")))return false;
 if(row.batchId===null)return row.batch===null&&["READY_FOR_FINANCE","AWAITING_FINANCE","REVIEW_EXPIRED"].includes(row.state);
 const b=row.batch;
 if(!UUID.test(row.batchId??"")||!b||b.batchId!==row.batchId||b.providerSettlementRef!==row.statementReference||b.currency!=="INR"||
 b.payoutStatus!=="NOT_PAID_BY_THIS_SYSTEM"||b.providerNetMinor!==row.netMinor||b.bankCreditMinor!==row.netMinor||!Array.isArray(b.lines)||b.lines.length!==row.orderCount||
 !["grossAfterRefundsMinor","providerFeeMinor","providerFeeTaxMinor"].every(k=>money(b[k]))||
 b.grossAfterRefundsMinor-b.providerFeeMinor-b.providerFeeTaxMinor!==row.netMinor||
 !["AWAITING_OPS_CONFIRMATION","REVIEWED_STATEMENT_MATCH"].includes(b.status)|| (row.state==="REVIEWED_STATEMENT_MATCH")!==(b.status==="REVIEWED_STATEMENT_MATCH"))return false;
 const keys=["capturedMinor","refundedMinor","sellerPayableMinor","commissionPayableMinor","merchantServicePayableMinor","taxLiabilityMinor","counterPayableMinor","providerFeeMinor","providerFeeTaxMinor"];
 if(!b.lines.every(x=>x&&UUID.test(x.orderId??"")&&keys.every(k=>money(x[k]))&&x.capturedMinor>=x.refundedMinor&&
 money(x.deliveryPayableMinor??0)&&x.capturedMinor-x.refundedMinor===keys.slice(2).reduce((total,k)=>total+x[k],0)+(x.deliveryPayableMinor??0)))return false;
 return new Set(b.lines.map(x=>x.orderId.toLowerCase())).size===row.orderCount&&
 b.lines.reduce((total,x)=>total+x.capturedMinor-x.refundedMinor,0)===b.grossAfterRefundsMinor&&
 b.lines.reduce((total,x)=>total+x.providerFeeMinor,0)===b.providerFeeMinor&&b.lines.reduce((total,x)=>total+x.providerFeeTaxMinor,0)===b.providerFeeTaxMinor;
}
export function validateFinanceQueue(data,mode,actor){
 return data?.mode===mode&&typeof data.actorId==="string"&&data.actorId.toLowerCase()===actor&&Array.isArray(data.rows)&&data.rows.length<=30&&data.rows.every(validFinancePacket)&&new Set(data.rows.map(r=>r.packetId.toLowerCase())).size===data.rows.length;
}
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=String(value);return el;};
function description(items){
 const el=document.createElement("dl");for(const [k,v] of items)el.append(text("dt",k),text("dd",v));return el;
}
function details(row){
 const b=row.batch,region=document.createElement("div");
 region.append(description([["संदर्भ",row.statementReference],["ऑर्डर",row.orderCount],["प्रदाता की शुद्ध राशि",rupee(row.netMinor)],["समीक्षा में दर्ज बैंक जमा",rupee(row.bankCreditMinor)],["विवरण की अवधि",date(row.periodClosedAt)],["बैंक जमा की दर्ज तारीख",date(row.bankCreditAt)],["निजी प्रमाण समीक्षा",date(row.evidenceReviewedAt)],["समीक्षा की वैधता",date(row.validUntil)]]));
 if(!b)return region;
 region.append(description([["रिफंड के बाद सकल राशि",rupee(b.grossAfterRefundsMinor)],["प्रदाता शुल्क",rupee(b.providerFeeMinor)],["प्रदाता शुल्क पर कर",rupee(b.providerFeeTaxMinor)]]));
 const expand=document.createElement("details");expand.append(text("summary","ऑर्डर-वार लेखा देनदारी"));
 for(const x of b.lines)expand.append(description([["ऑर्डर",x.orderId],["मूल भुगतान",rupee(x.capturedMinor)],["सत्यापित रिफंड",rupee(x.refundedMinor)],["विक्रेता देनदारी",rupee(x.sellerPayableMinor)],["केंद्र सेवा देनदारी",rupee(x.counterPayableMinor)],["घर पहुँचाने की सेवा देनदारी",rupee(x.deliveryPayableMinor??0)],["कमीशन देनदारी",rupee(x.commissionPayableMinor)],["व्यापारी सेवा देनदारी",rupee(x.merchantServicePayableMinor)],["कर देनदारी",rupee(x.taxLiabilityMinor)],["प्रदाता शुल्क",rupee(x.providerFeeMinor)],["प्रदाता शुल्क कर",rupee(x.providerFeeTaxMinor)]]));
 region.append(expand);return region;
}
export function mountCityCommercialFinance(panel,role,tab,config){
 panel.replaceChildren();
 if(!cityCommercialFinanceEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 let generation=0,busy=false,disposed=false,unknown=false;
 const refresh=text("button","लेखा काम फिर देखें");refresh.type="button";refresh.className="gs-action";
 const status=text("p","");status.setAttribute("role","status");status.setAttribute("aria-live","polite");status.tabIndex=-1;
 const grid=document.createElement("div");grid.className="gs-grid";
 panel.append(text("h3","वित्त और लेखा मिलान"),...(config.readbackOnly===true?[text("p","नया सुरक्षित सत्र · केवल वर्तमान लेखा रिकॉर्ड देखें। कोई कार्रवाई दोबारा न भेजें।")]:[]),text("p",config.mode==="test"?"सुरक्षित परीक्षण। कोई वास्तविक बैंक जमा या पैसा जारी नहीं।":"सिर्फ़ आपके लिए पहले अलग निजी समीक्षा में मंज़ूर प्रमाण। इस स्क्रीन से विक्रेता या किसी बैंक खाते में पैसा नहीं भेजा जाता।"),refresh,status,grid);
 const active=g=>!disposed&&panel.isConnected&&generation===g;
 const check=async expected=>{const actor=actorOf(await config.getSession(true));if(!actor||expected&&actor!==expected)throw Error("scope");return actor;};
 function setRefreshUnavailable(value){refresh.setAttribute("aria-disabled",String(value));}
 function clearGrid(){
  if(grid.contains(document.activeElement))status.focus();
  grid.replaceChildren();
 }
 function unknownResult(){unknown=true;clearGrid();setRefreshUnavailable(true);status.textContent="नतीजा अज्ञात — लेखा दर्ज हो चुका हो सकता है। दोबारा न भेजें। नए अधिकृत सत्र में केवल वर्तमान रिकॉर्ड जाँचें।";}
 function fail(){clearGrid();status.textContent="लेखा रिकॉर्ड नहीं खुला। अनुमति और कनेक्शन जाँचें।";}
 async function load(expected=null,expectedResult=null){
  if(busy||disposed||unknown)return;
  busy=true;setRefreshUnavailable(true);const g=++generation;clearGrid();status.textContent="सर्वर से लेखा कार्य खुल रहा है…";
  try{
   const actor=await check(expected);
   const data=await config.callRpc("list_my_city_commercial_settlement_packets",{p_mode:config.mode,p_limit:30});
   await check(actor);if(!active(g))return;if(!validateFinanceQueue(data,config.mode,actor))throw Error("invalid queue");
   if(expectedResult){const row=data.rows.find(x=>x.packetId===expectedResult.packetId);if(!row||row.batchId!==expectedResult.batchId||
    (expectedResult.operation==="confirm"?row.state!=="REVIEWED_STATEMENT_MATCH":!["AWAITING_INDEPENDENT_REVIEW","READY_FOR_OPS","REVIEWED_STATEMENT_MATCH"].includes(row.state)))throw Error("verification pending");}
   if(!data.rows.length)grid.append(text("p","अभी कोई निजी समीक्षा का मंज़ूर रिकॉर्ड नहीं। कोई बैंक जानकारी या मनमाना प्रमाण यहाँ दर्ज न करें।"));
   for(const row of data.rows)render(row,actor,g);
   status.textContent=expectedResult?"सर्वर ने नया लेखा रिकॉर्ड मिलाया। पैसा जारी नहीं हुआ।":"सर्वर के वर्तमान वित्त रिकॉर्ड दिख रहे हैं।";
  }catch{if(active(g)){if(expectedResult)unknownResult();else fail();}}
  finally{busy=false;if(!disposed)setRefreshUnavailable(unknown);}
 }
 function render(row,actor,g){
  const card=document.createElement("article");card.className="gs-card";card.dataset.settlementPacket=row.packetId;
  card.append(text("h4",STATES[row.state]),...(config.reviewedOrderId?[text("p","समीक्षित ऑर्डर: "+config.reviewedOrderId)]:[]),details(row),text("p","बैंक/विक्रेता को भुगतान: इस प्रणाली ने जारी नहीं किया।"));
  const operation=row.state==="READY_FOR_FINANCE"?"prepare":row.state==="READY_FOR_OPS"?"confirm":null;
  if(operation&&config.readbackOnly!==true){
   const fieldset=document.createElement("fieldset"),form=document.createElement("form"),label=text("label",""),checkbox=document.createElement("input");
   checkbox.type="checkbox";checkbox.required=true;label.append(checkbox,document.createTextNode(operation==="prepare"?" मैंने अलग निजी स्रोत में प्रदाता विवरण, बैंक जमा और ऑर्डर का मिलान पढ़ा है। केवल लेखा समीक्षा दर्ज करें।":" मैंने स्वतंत्र निजी समीक्षा में पूरा विवरण और राशि दोबारा मिलाई है। केवल लेखा मिलान की पुष्टि करें।"));
   fieldset.append(text("legend",operation==="prepare"?"वित्त समीक्षा":"स्वतंत्र संचालन समीक्षा"),label);
   const submit=text("button",operation==="prepare"?"लेखा समीक्षा दर्ज करें":"स्वतंत्र लेखा पुष्टि करें");submit.type="submit";submit.className="gs-action";
   const local=text("p","");local.setAttribute("role","status");fieldset.append(submit,local);form.append(fieldset);card.append(form);
   form.addEventListener("submit",async e=>{
    e.preventDefault();if(busy||unknown||!active(g)||!checkbox.checked)return;
    busy=true;setRefreshUnavailable(true);if(fieldset.contains(document.activeElement))status.focus();fieldset.disabled=true;let completed=false;
    try{
     await check(actor);if(!active(g))return;
     const rpc=operation==="prepare"?"prepare_my_city_commercial_settlement_packet":"confirm_my_city_commercial_settlement_packet";
     const result=await config.callRpc(rpc,{p_packet_id:row.packetId,p_mode:config.mode,p_confirmed:true});completed=true;
     await check(actor);if(!active(g))return;
     if(typeof result!=="string"||!UUID.test(result)||(operation==="confirm"&&result!==row.batchId))throw Error("invalid");
     busy=false;await load(actor,{packetId:row.packetId,batchId:result,operation});
    }catch(error){if(active(g)){if(completed||error?.code==="GS_SETTLEMENT_OUTCOME_UNKNOWN"){unknownResult();return;}try{await check(actor);}catch{fail();return;}checkbox.checked=false;local.textContent="सर्वर पुष्टि नहीं मिली। खाते की स्थिति नए सिरे से जाँचें। पैसा न भेजें।";}}
    finally{busy=false;if(!disposed)setRefreshUnavailable(unknown);fieldset.disabled=unknown;}
   });
  }
  grid.append(card);
 }
 refresh.addEventListener("click",()=>load());void load();
 return {dispose(){disposed=true;generation++;grid.replaceChildren();panel.replaceChildren();}};
}
