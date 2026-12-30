// Own commercial delivery admission and reviewed PIN coverage only.
// No vehicle/identity upload, approval, job assignment, route activation,
// order, cash or payment action in this panel.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const intake={SUBMITTED:"आवेदन दर्ज",UNDER_REVIEW:"जाँच चल रही है",NEEDS_INFORMATION:"अधिक जानकारी चाहिए",APPROVED_IN_PRINCIPLE:"शुरुआती समीक्षा पास",REJECTED:"आवेदन मंज़ूर नहीं",WITHDRAWN:"आवेदन वापस"};
const modes={WALK:"पैदल",BICYCLE:"साइकिल",MOTOR_TWO_WHEELER:"मोटर दोपहिया",MOTOR_FOUR_WHEELER:"मोटर चारपहिया"};
const coverageStates={REVIEWED_PENDING_ROUTE:"क्षेत्र की समीक्षा पास, सेवा शुरू नहीं",REVIEW_REQUIRED:"नई जाँच जरूरी"};
const N=(tag,v)=>{const e=document.createElement(tag);e.textContent=String(v);return e;};
const validId=id=>typeof id==="string"&&UUID.test(id);
const actor=s=>{const id=s?.user?.id??s?.user_id;return validId(id)?id.toLowerCase():null;};
const textOk=v=>typeof v==="string"&&v.trim()&&v.length<=100;
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function cityCommercialDeliveryEnabled(role,tab,config){
 return config?.enabled===true&&["test","live"].includes(config.mode)&&typeof config.getSession==="function"&&typeof config.callRpc==="function"&&
 ((role==="delivery"&&["overview","coverage"].includes(tab))||(role==="partner"&&["overview","coverage","deliveries"].includes(tab)));
}
function valid(row){
 if(!row||!validId(row.enrollment_id)||!Object.hasOwn(intake,row.intake_status)||
  typeof row.admission_current!=="boolean"||row.home_delivery_active!==false||
  !Array.isArray(row.coverage)||row.coverage.length>100)return false;
 if(row.admission_id===null)return !row.admission_current&&row.transport_mode===null&&
  row.max_daily_deliveries===null&&row.max_load_grams===null&&row.coverage.length===0;
 if(!validId(row.admission_id)||!Object.hasOwn(modes,row.transport_mode)||
  !int(row.max_daily_deliveries,1,500)||!int(row.max_load_grams,1,1000000)||
  row.admission_current&&row.intake_status!=="APPROVED_IN_PRINCIPLE")return false;
 let reviewedCapacity=0;
 for(const coverage of row.coverage){
  if(!coverage||!textOk(coverage.district)||typeof coverage.pincode!=="string"||
   !/^[1-9][0-9]{5}$/.test(coverage.pincode)||!int(coverage.daily_capacity,1,500)||
   !Object.hasOwn(coverageStates,coverage.status))return false;
  if(coverage.status==="REVIEWED_PENDING_ROUTE"){
   if(!row.admission_current)return false;
   reviewedCapacity+=coverage.daily_capacity;
  }
 }
 return reviewedCapacity<=row.max_daily_deliveries;
}
function admissionMessage(row) {
 if(row.intake_status==="REJECTED")return "आवेदन की समीक्षा पूरी हुई। डिलीवरी सेवा शुरू नहीं हुई।";
 if(row.intake_status==="WITHDRAWN")return "आवेदन वापस लिया गया है। डिलीवरी सेवा शुरू नहीं हुई।";
 if(row.admission_current)return "डिलीवरी साथी की क्षमता सत्यापित; सेवा शुरू नहीं।";
 if(row.admission_id)return "पुरानी क्षमता की नई जाँच जरूरी; सेवा शुरू नहीं।";
 return "पहचान, कार्यस्थल और परिवहन प्रमाण की मंज़ूरी बाकी।";
}
export function mountCityCommercialDelivery(panel,role,tab,config){
 panel.replaceChildren();
 if(!cityCommercialDeliveryEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 let disposed=false,busy=false,generation=0;
 panel.append(N("h3","डिलीवरी साथी — अपना आवेदन और क्षेत्र"),N("p",config.mode==="test"?
 "सुरक्षित व्यावसायिक परीक्षण। कोई असली ऑर्डर, डिलीवरी, पैसा या वाहन सक्रिय नहीं।":
 "यह सिर्फ़ आपकी सत्यापित क्षमता और क्षेत्र की समीक्षा है। घर तक डिलीवरी शुरू होने की अलग मंज़ूरी बाकी है।"));
 const refresh=N("button","स्थिति फिर देखें");refresh.type="button";refresh.className="gs-action";refresh.dataset.deliveryRefresh="";
 const status=N("p","");status.role="status";status.setAttribute("aria-live","polite");const records=document.createElement("div");records.className="gs-grid";panel.append(refresh,status,records);
 const active=g=>!disposed&&panel.isConnected&&generation===g;
 async function load(){
  if(disposed||busy)return;busy=true;refresh.setAttribute("aria-disabled","true");const g=++generation;records.replaceChildren();status.textContent="अपना रिकॉर्ड खोल रहे हैं…";
  try{
   const who=actor(await config.getSession(true));if(!who)throw Error("session");
   const rows=await config.callRpc("read_my_city_commercial_delivery_status",{});
   const after=actor(await config.getSession(true));if(!active(g))return;
   if(after!==who||!Array.isArray(rows)||rows.length>50||!rows.every(valid)||new Set(rows.map(r=>r.enrollment_id.toLowerCase())).size!==rows.length)throw Error("scope");
   for(const row of rows){
    const card=document.createElement("article");card.className="gs-card";card.dataset.deliveryEnrollment=row.enrollment_id;
    card.append(N("h4",intake[row.intake_status]),N("p",admissionMessage(row)));
    if(row.admission_id){
     const dl=document.createElement("dl");
     const current=row.admission_current;
     const details=[
      [current?"सत्यापित परिवहन प्रकार":"पिछली जाँच का परिवहन प्रकार",modes[row.transport_mode]],
      [current?"दर्ज अधिकतम दैनिक क्षमता":"पिछली जाँच में दर्ज दैनिक क्षमता",row.max_daily_deliveries],
      [current?"दर्ज अधिकतम भार":"पिछली जाँच में दर्ज अधिकतम भार",row.max_load_grams+" ग्राम"]
     ];
     for(const [label,value] of details)dl.append(N("dt",label),N("dd",value));
     card.append(dl);
    }
    if(row.coverage.length){const section=document.createElement("section");section.append(N("h5","समीक्षित क्षेत्र"));
     for(const c of row.coverage){
      const line=document.createElement("article");line.dataset.deliveryPin=c.pincode;
      const capacityLabel=c.status==="REVIEW_REQUIRED"?"पिछली जाँच की दैनिक क्षमता: ":"समीक्षित दैनिक क्षमता: ";
      line.append(N("p",c.district+" · "+c.pincode),N("p",coverageStates[c.status]),N("p",capacityLabel+c.daily_capacity+" (सेवा का वादा नहीं)"));
      section.append(line);
     }
     card.append(section);
    }else card.append(N("p","अभी कोई समीक्षित डिलीवरी क्षेत्र नहीं।"));
    records.append(card);
   }
   if(!rows.length)records.append(N("p","आपके खाते में डिलीवरी साथी का आवेदन नहीं मिला।"));
   status.textContent=rows.length?"सर्वर के वर्तमान डिलीवरी आवेदन रिकॉर्ड दिख रहे हैं।":"डिलीवरी साथी का कोई आवेदन नहीं मिला।";
  }catch{if(active(g)){records.replaceChildren();status.textContent="आवेदन रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें।";}}
  finally{busy=false;if(!disposed)refresh.removeAttribute("aria-disabled");}
 }
 refresh.addEventListener("click",load);void load();
 return {dispose(){disposed=true;generation++;records.replaceChildren();panel.replaceChildren();}};
}
