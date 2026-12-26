// Owner-scoped, draft-only, default-off bulk preparation. No external reads/writes.
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const header="name\tvariant\tquantity\tunit\tmaterials\tprice_inr";
const activities=["MADE","PROCESSED","PACKED","ASSEMBLED"];
let adapter;
export function configureCityCommercialCatalogueImport({enabled=false,getSession,callRpc}={}){
 adapter=enabled===true&&typeof getSession==="function"&&typeof callRpc==="function"?{getSession,callRpc}:null;
}
const norm=x=>String(x).normalize("NFC").trim();
const key=(n,v)=>[norm(n).toLocaleLowerCase("en-IN"),norm(v).toLocaleLowerCase("en-IN")].join("\u001f");
const invalidText=s=>/[\u0000-\u001f\u007f]/.test(s)||/^[=+@]/.test(s);
export function parseCityCommercialCatalogueImport(text){
 if(typeof text!=="string"||text.length>40000)throw Error("IMPORT_LIMIT");
 const lines=text.replace(/\r\n/g,"\n").split("\n");if(lines[lines.length-1]==="")lines.pop();
 if(lines.shift()!==header||lines.length<1||lines.length>30)throw Error("IMPORT_HEADER_OR_LIMIT");
 const rows=lines.map((line,index)=>{
  const cols=line.split("\t").map(norm),[name,variant,quantity,unit,materials,price]=cols,row={line:index+2,name:name||"",variant:variant||"",errors:[]};
  const q=/^[1-9][0-9]{0,3}$/.test(quantity||"")?Number(quantity):0;
  const match=/^(0|[1-9][0-9]{0,6})(?:\.([0-9]{1,2}))?$/.exec(price||"");
  const minor=match?Number(match[1])*100+Number((match[2]||"").padEnd(2,"0")):0;
  if(cols.length!==6||!name||name.length<2||name.length>160||!variant||variant.length>80||!materials||materials.length<2||materials.length>500||[name,variant,materials].some(invalidText)||q<1||q>1000||!["piece","set"].includes(unit)||minor<100||minor>999999999)row.errors.push("छह कॉलम और मान्य नाम, प्रकार, मात्रा, इकाई, सामग्री, दाम आवश्यक।");
  else Object.assign(row,{quantity:q,unit,materials,priceMinor:minor});
  return row;
 });
 const counts=new Map();for(const r of rows)if(!r.errors.length)counts.set(key(r.name,r.variant),(counts.get(key(r.name,r.variant))||0)+1);
 for(const r of rows)if(counts.get(key(r.name,r.variant))>1)r.errors.push("नाम और प्रकार दोहराए गए हैं; एक ही प्रारूप रखें।");
 return rows;
}
async function draftId(user,payload){
 const b=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(["gramsetu-city-catalogue-import-v1",user,payload])))).slice(0,16);
 b[6]=(b[6]&15)|128;b[8]=(b[8]&63)|128;
 const h=Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
const node=(tag,s)=>{const n=document.createElement(tag);n.textContent=String(s??"");return n;};
function opts(el,rows,id,label){el.replaceChildren(new Option("चुनें",""));for(const r of rows)if(ID.test(r?.[id]||""))el.append(new Option(label(r),r[id]));}
export async function mountCityCommercialCatalogueImport(path,target=document.querySelector(".page-shell")){
 if(!adapter||!target||!["/workspace/seller/catalogue","/catalogue/commercial"].includes(path)||target.querySelector("[data-city-commercial-catalogue-import]"))return;
 const a=adapter,panel=document.createElement("section");panel.className="gs-card";panel.dataset.cityCommercialCatalogueImport="true";
 panel.innerHTML='<h2>एक साथ उत्पाद प्रारूप तैयार करें</h2><p>सिर्फ़ अपना सत्यापित विक्रेता स्थान, अधिकृत स्रोत और कला / गैर-खाद्य परिवार। शोध/खोज की जानकारी बिकने योग्य स्टॉक नहीं है। हर पंक्ति अलग जाँच और पुष्टि के बाद ही भेजें।</p><p role="status" aria-live="polite"></p><button type="button" data-refresh>अधिकृत स्थिति फिर जाँचें</button><form hidden><label>आपका स्थान<select name="site" required></select></label><label>स्रोत उत्पादक<select name="source" required></select></label><label>परिवार खोज<input name="search" maxlength="100"></label><button type="button" data-search>परिवार खोजें</button><label>परिवार<select name="family" required></select></label><label>काम<select name="activity" required></select></label><label>स्प्रेडशीट से टैब-विभाजित पंक्तियाँ (अधिकतम 30)<textarea name="rows" rows="7" required maxlength="40000"></textarea></label><button type="submit">केवल पूर्वावलोकन</button></form><div data-preview></div>';
 target.append(panel);const form=panel.querySelector("form"),status=panel.querySelector("[role=status]"),preview=panel.querySelector("[data-preview]"),e=form.elements;
 e.rows.value=header+"\n";let user=null,context=null,epoch=0,busy=false;
 const live=v=>panel.isConnected&&adapter===a&&epoch===v;
 const identity=async()=>{const id=(await a.getSession())?.user?.id;return ID.test(id||"")?id:null;};
 const rpc=(n,p)=>a.callRpc(n,p);
 const load=search=>rpc("read_my_city_commercial_catalogue_context",{p_category:"ART",p_search:search,p_limit:30});
 const list=()=>rpc("list_my_city_commercial_catalogue_work",{p_limit:50});
 const valid=c=>ID.test(c?.policy?.policy_id||"")&&Array.isArray(c.seller_sites)&&Array.isArray(c.sources)&&Array.isArray(c.families);
 const scope=c=>valid(c)&&c.seller_sites.some(r=>r.location_id===e.site.value)&&c.sources.some(r=>r.location_id===e.site.value&&r.producer_site_id===e.source.value&&r.activity_types?.includes(e.activity.value))&&c.families.some(r=>r.family_id===e.family.value);
 function activity(){e.activity.replaceChildren(new Option("चुनें",""));for(const k of context?.sources.find(x=>x.location_id===e.site.value&&x.producer_site_id===e.source.value)?.activity_types||[])if(activities.includes(k))e.activity.append(new Option(k,k));}
 function source(){opts(e.source,context.sources.filter(x=>x.location_id===e.site.value),"producer_site_id",x=>x.public_name+" · "+x.site_name);activity();}
 function invalidate(){preview.replaceChildren();++epoch;}
 async function refresh(){
  invalidate();const v=epoch;form.hidden=true;status.textContent="अधिकृत स्थिति जाँच रहे हैं…";
  try{const uid=await identity();if(!live(v))return;if(uid!==user){user=uid;e.rows.value=header+"\n";}if(!uid){status.textContent="अपना अधिकृत खाता खोलें।";return;}
   const c=await load("");if(!live(v)||await identity()!==user||!live(v))return;
   if(!valid(c)||!c.seller_sites.length||!c.sources.length){status.textContent="इस खाते का अधिकृत विक्रेता स्थान / स्रोत उपलब्ध नहीं।";return;}
   context=c;e.search.value="";opts(e.site,c.seller_sites,"location_id",r=>r.location_name);opts(e.family,c.families,"family_id",r=>r.family_name);source();form.hidden=false;status.textContent="यह केवल प्रारूप है; समीक्षा और बिक्री अलग हैं।";
  }catch{if(live(v))status.textContent="अधिकृत स्थिति उपलब्ध नहीं।";}
 }
 e.site.onchange=()=>{invalidate();source();};e.source.onchange=()=>{invalidate();activity();};e.activity.onchange=invalidate;e.family.onchange=invalidate;e.rows.oninput=invalidate;
 panel.querySelector("[data-search]").onclick=async()=>{if(busy)return;invalidate();const v=epoch;try{const c=await load(e.search.value);if(!live(v)||await identity()!==user||!live(v))return;if(!valid(c)||c.policy.policy_id!==context.policy.policy_id)throw Error("scope");context=c;opts(e.family,c.families,"family_id",r=>r.family_name);}catch{if(live(v))status.textContent="परिवार खोज उपलब्ध नहीं।";}};
 form.onsubmit=async ev=>{
  ev.preventDefault();if(busy)return;invalidate();const v=epoch;
  try{if(!scope(context)||await identity()!==user||!live(v))throw Error("scope");const rows=parseCityCommercialCatalogueImport(e.rows.value),current=await list();if(!live(v)||await identity()!==user||!live(v)||!Array.isArray(current))return;
   const priorKeys=new Set(current.map(r=>key(r.product_name,r.variant_name)));
   for(const row of rows){
    const card=node("article","");card.className="gs-card";card.append(node("h3","पंक्ति "+row.line+": "+row.name+" · "+row.variant));preview.append(card);
    if(row.errors.length){card.append(node("p",row.errors.join(" ")));continue;}
    const payload={p_policy:context.policy.policy_id,p_location:e.site.value,p_family:e.family.value,p_producer_site:e.source.value,p_name:row.name,p_variant:row.variant,p_quantity:row.quantity,p_unit:row.unit,p_materials:row.materials,p_activity:e.activity.value,p_price_minor:row.priceMinor,p_confirmed:true};
    const id=await draftId(user,payload);if(!live(v))return;
    card.append(node("p",row.quantity+" "+row.unit+" · ₹"+(row.priceMinor/100).toFixed(2)+" · "+row.materials+" · "+payload.p_activity));
    if(current.some(r=>r.draft_id===id)){card.append(node("p","समान प्रारूप पहले दर्ज है। बिक्री नहीं।"));continue;}
    if(priorKeys.has(key(row.name,row.variant))){card.append(node("p","मौजूदा सूची में समान नाम और प्रकार मिला। पहले उसे जाँचें; नया प्रारूप नहीं भेजा जाएगा।"));continue;}
    const label=node("label","इस पंक्ति की जानकारी सही है।"),check=document.createElement("input");check.type="checkbox";label.prepend(check);
    const btn=node("button","यह प्रारूप भेजें");btn.type="button";const result=node("p","समीक्षा लंबित होगी।");result.setAttribute("role","status");card.append(label,btn,result);
    btn.onclick=async()=>{
     if(!check.checked||busy||!live(v))return;
     if(!navigator.onLine){result.textContent="ऑफ़लाइन: प्रारूप नहीं भेजा गया।";return;}
     busy=true;btn.disabled=true;
     try{if(await identity()!==user||!live(v))return;const c=await load(e.search.value);if(!live(v)||await identity()!==user||!live(v)||!scope(c)||c.policy.policy_id!==payload.p_policy)throw Error("scope");
      // Exact deterministic replay after uncertain result or refresh. No global
      // duplicate claim for unrelated manually authored or differently priced drafts.
      const before=await list();if(!Array.isArray(before)||!live(v)||await identity()!==user||!live(v)||!navigator.onLine)return;
      if(before.some(r=>r.draft_id===id)){result.textContent="समान प्रारूप पहले दर्ज है। बिक्री नहीं।";btn.remove();label.remove();return;}
      if(before.some(r=>key(r.product_name,r.variant_name)===key(row.name,row.variant)))throw Error("duplicate");
      const out=await rpc("submit_city_commercial_catalogue_draft",{p_draft:id,...payload});
      if(out!==id||await identity()!==user||!live(v))throw Error("result");
      const after=await list();if(!Array.isArray(after)||!after.some(r=>r.draft_id===id)||await identity()!==user||!live(v))throw Error("readback");
      result.textContent="प्रारूप दर्ज। उत्पादक पुष्टि और स्वतंत्र समीक्षा बाकी। बिक्री नहीं।";btn.remove();label.remove();
     }catch{if(live(v))result.textContent="पुष्टि नहीं मिली या समान प्रारूप है। उसी पंक्ति की स्थिति फिर जाँचें; स्वतः पुनः प्रयास नहीं।";}
     finally{busy=false;btn.disabled=false;}
    };
   }
   if(live(v))status.textContent="पूर्वावलोकन तैयार। हर सही पंक्ति की अलग पुष्टि करें।";
  }catch{if(live(v))status.textContent="सही अधिकृत स्थान, स्रोत, परिवार और छह कॉलम की अधिकतम 30 पंक्तियाँ दें।";}
 };
 panel.querySelector("[data-refresh]").onclick=()=>{if(!busy)void refresh();};
 const changed=()=>{user=null;context=null;e.rows.value=header+"\n";void refresh();};
 window.addEventListener("gramsetu:staging-session-changed",changed);
 const dispose=()=>{user=null;context=null;e.rows.value=header+"\n";invalidate();window.removeEventListener("gramsetu:staging-session-changed",changed);panel.remove();};
 await refresh();return {dispose};
}
