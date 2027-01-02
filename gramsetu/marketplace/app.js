import { richHomeConceptMarkup } from "./rich-home-concepts.mjs";
import { localDiscoveryEnabled, mountLocalDiscovery } from "./local-discovery-fixture.js";
import { mountAssistedRequest } from "./assisted-request.js";
import { fixtureEnabled } from "./fixture-api.js";
import { flushQueuedRegistrationDrafts } from "./registrations.js";
import { mountPickupNotice, pickupNoticeEnabled, renderPickupNotice } from "./pickup-notice-fixture.js";
import { createLocalHindiRecognition, localHindiRecognitionAPI, readWithLocalHindiVoice } from "./local-hindi-speech.js";
import { customerDataRequestEnabled, mountCustomerDataRequests, renderCustomerDataRequests } from "./customer-data-request-fixture.js";
import { mountPilotPickupAvailability, pilotPickupEnabled, renderPilotPickupAvailability } from "./pilot-pickup-fixture.js";
import { cityStockInterestEnabled } from "./city-stock-interest-fixture.js";
import { mountOfferHub, offerHubEnabled, renderOfferHub } from "./p0-offer-hub.js";
import { demandSignalsEnabled, mountDemandSignals, renderDemandSignals } from "./demand-signals-fixture.js";
import { boxSuggestionsEnabled, mountBoxSuggestions, renderBoxSuggestions } from "./p0-box-suggestions.js";
import { mountOfferFunding, offerFundingEnabled, renderOfferFunding } from "./p0-offer-funding.js";
import { campaignCalendarEnabled, mountCampaignCalendar, mountCampaignOutcomes, renderCampaignCalendar } from "./p0-campaign-calendar.js";
import { mountWorkspaceSuggestions, renderWorkspaceSuggestions, workspaceSuggestionsEnabled } from "./workspace-suggestions-fixture.js";
import { gaonWalkinEnabled, mountGaonWalkin, renderGaonWalkin } from "./gaon-walkin-fixture.js";
import { mountSplitPickup, renderSplitPickup, splitPickupEnabled } from "./p0-split-pickup.js";
import { configureP0HostedRoleIntake, p0IntakeEnabled, renderP0RoleIntake } from "./p0-role-intake.js";
import { readP0Bag, renderP0CityCatalogue } from "./p0-city-catalogue.js";
import { callHostedP0Rpc, getStagingSession, isCityTesterBuild, isHostedMarketplaceEnabled, isHostedP0Enabled, isHostedCityOperationalMvpEnabled, isCityOperationalPublicCandidate } from "./backend.js";
if (isHostedP0Enabled()) configureP0HostedRoleIntake({getSession:getStagingSession,callRpc:callHostedP0Rpc,operationalMvp:isHostedCityOperationalMvpEnabled()});
const cityOperationalVerificationRoute = path => isHostedCityOperationalMvpEnabled() && path==="/workspace/ops/verification";
const cityTesterStaffRoute = path => /^\/workspace\/(seller|franchise|distributor)(\/|$)/.test(path) || cityOperationalVerificationRoute(path);
let testerStaffSession;
let testerStaffSessionPending = false;
const $ = id => document.getElementById(id);
const root = $("app-root");
// Installed only by the separately bound rich City entry. This hook is UI
// composition, not an authorization boundary. Legacy entry has no adapter.
const richCity=window.__gsRichCityShell || null;
const S = {records:[],cats:[],districts:[],district:localStorage.getItem("gs-district")||"Ujjain",voiceAttempt:null,submissions:0,catalogueError:null};
const DIV = {
 "village-origin":{name:"गाँव में उगा, बना या पैक हुआ",short:"गाँव के उत्पाद",desc:"किसान, FPO, SHG, छोटे निर्माता और ग्रामीण उद्यम। कृषि और गैर-कृषि दोनों उत्पाद, जहाँ काम सच में गाँव में हुआ हो।",icon:"🌾",tone:"village"},
 "local-food":{name:"मध्य प्रदेश के खास स्थानीय स्वाद",short:"खास स्वाद",desc:"गाँव, शहर और कस्बे की मशहूर खाने-पीने की चीज़ें। रतलामी सेव, इंदौर का नमकीन, उज्जैन, सागर, दमोह और हर इलाके की खासियत।",icon:"🍲",tone:"food"},
 "arts-crafts":{name:"कला, हस्तशिल्प और हैंडलूम",short:"कला और शिल्प",desc:"मध्य प्रदेश में कहीं भी बनने वाली कला, हस्तशिल्प, बुनाई, चित्रकला और handmade वस्तुएँ। गाँव में बनना जरूरी नहीं।",icon:"🧵",tone:"craft"}
};
const GROUP = {
 "local-food":["खास स्थानीय स्वाद","🍲","local-food"],"grains":["अनाज और मिलेट्स","🌾","village-origin"],"pulses":["दालें और प्रोटीन","🫘","village-origin"],"flours":["आटा और मिलिंग","🥣","village-origin"],"spices":["मसाले और तेल","🌶️","village-origin"],"pantry":["गुड़, शहद और pantry","🍯","village-origin"],"produce":["फल, सब्ज़ियाँ और उपज","🍊","village-origin"],"dairy":["दूध और डेयरी","🥛","village-origin"],"gobar":["गोबर आधारित उत्पाद","🌱","village-origin"],"gomutra":["कृषि उपयोग के उत्पाद","🌿","village-origin"],"panchagavya":["पंचगव्य","🪴","village-origin"],"biogas":["बायोगैस और जैव-संसाधन","♻️","village-origin"],"homecare":["होम केयर","🧼","village-origin"],"crafts":["कला और हस्तशिल्प","🏺","arts-crafts"],"textiles":["हैंडलूम और वस्त्र","🧵","arts-crafts"],"rural-enterprise":["ग्रामीण उद्यम","🏡","village-origin"]
};
const foodCatalogueGroups = new Set(["local-food", "grains", "pulses", "flours", "spices", "pantry", "produce", "dairy"]);
const REGION = {"Agar Malwa":"malwa","Narsingpur":"mahakoshal","Maihar":"baghelkhand","Mauganj":"baghelkhand","Alirajpur":"nimar","Anuppur":"baghelkhand","Betul":"satpura","Harda":"narmada","Narmadapuram":"narmada","Pandhurna":"satpura","Shahdol":"baghelkhand","Umaria":"mahakoshal","Dewas":"malwa","Dhar":"malwa","Indore":"malwa","Jhabua":"malwa","Mandsaur":"malwa","Neemuch":"malwa","Ratlam":"malwa","Shajapur":"malwa","Ujjain":"malwa","Barwani":"nimar","Burhanpur":"nimar","Khargone":"nimar","Khandwa":"nimar","Chhatarpur":"bundelkhand","Damoh":"bundelkhand","Datia":"bundelkhand","Niwari":"bundelkhand","Panna":"bundelkhand","Sagar":"bundelkhand","Tikamgarh":"bundelkhand","Rewa":"baghelkhand","Satna":"baghelkhand","Sidhi":"baghelkhand","Singrauli":"baghelkhand","Jabalpur":"mahakoshal","Mandla":"mahakoshal","Dindori":"mahakoshal","Balaghat":"mahakoshal","Seoni":"mahakoshal","Chhindwara":"mahakoshal","Narsinghpur":"mahakoshal","Katni":"mahakoshal","Bhind":"chambal","Morena":"chambal","Gwalior":"chambal","Shivpuri":"chambal","Guna":"chambal","Ashoknagar":"chambal","Sheopur":"chambal","Bhopal":"bhopal","Raisen":"bhopal","Rajgarh":"bhopal","Sehore":"bhopal","Vidisha":"bhopal"};
const RNAME={malwa:"मालवा की रंग-छटा",nimar:"निमाड़ की धरती और बुनावट",bundelkhand:"बुंदेलखंड की मिट्टी और शिल्प",baghelkhand:"बघेलखंड की लोक-छटा",mahakoshal:"महाकौशल की प्रकृति-प्रेरित छटा",chambal:"चंबल क्षेत्र की बनावट",bhopal:"भोपाल और मध्य क्षेत्र की छटा",other:"मध्य प्रदेश की साझा पहचान"};
const ROLES={
 customer:{title:"मेरा GramSetu",icon:"🛍️",intro:"अपनी पसंद, कार्ट, ऑर्डर और सहायता देखें",tabs:[["overview","मेरी झलक"],["orders","मेरे ऑर्डर"],["cart","कार्ट preview"],["wishlist","पसंद की चीज़ें"],["addresses","डिलीवरी पता"],["support","मदद और शिकायत"]]},
 producer:{title:"उत्पादक कार्यक्षेत्र",icon:"🌱",intro:"अपना परिचय दें, उत्पाद जोड़ें और जाँच देखें",tabs:[["overview","मेरी झलक"],["profile","मेरा परिचय"],["application","आवेदन"],["products","मेरे उत्पाद"],["orders","ऑर्डर"],["settlements","हिसाब"],["verification","जाँच की स्थिति"]]},
 seller:{title:"विक्रेता डैशबोर्ड",icon:"🏪",intro:"उत्पाद, स्टॉक और ऑर्डर सँभालें",tabs:[["overview","मेरी झलक"],["application","व्यवसाय पंजीकरण"],["products","उत्पाद सूची"],["add-product","नया उत्पाद"],["inventory","स्टॉक"],["orders","ऑर्डर"],["service-area","डिलीवरी क्षेत्र"],["billing","बिल और हिसाब"]]},
 partner:{title:"स्थानीय सेवा केंद्र",icon:"📦",intro:"कलेक्शन, स्टोर, fulfilment और स्थानीय सेवाएँ",tabs:[["overview","मेरी झलक"],["application","पार्टनर पंजीकरण"],["delivery-application","डिलीवरी पंजीकरण"],["tasks","मेरे काम"],["coverage","सेवा क्षेत्र"],["deliveries","डिलीवरी"],["settlement","सेवा का हिसाब"],["training","काम सीखें"]]},
 franchise:{title:"फ्रेंचाइज़ कार्यक्षेत्र",icon:"🧭",intro:"क्षेत्रीय सेवा मॉडल और आवेदन",tabs:[["overview","मेरी झलक"],["territories","क्षेत्र देखें"],["application","आवेदन"],["operations","संचालन"],["billing","फीस और हिसाब"],["training","प्रशिक्षण"]]},
 ops:{title:"GramSetu संचालन केंद्र",icon:"🛡️",intro:"जाँच, ऑर्डर, वित्त और पूरा संचालन",tabs:[["overview","नियंत्रण कक्ष"],["verification","विक्रेता जाँच"],["catalogue","कैटलॉग"],["legacy-images","पुरानी 584 image library"],["orders","ऑर्डर"],["logistics","परिवहन"],["finance","बिलिंग और भुगतान"],["partners","पार्टनर नेटवर्क"],["ai","AI सहायता"],["audit","ऑडिट रिकॉर्ड"],["media-review","चित्र QA समीक्षा"],["system","MP Master / सेटिंग"]]}
};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>Number(n||0).toLocaleString("en-IN");
function cartPreviewCount(){
 if(richCity)return 0; // reference counts never masquerade as canonical cart stock
 const pickupCount=readP0Bag()?.quantity??0;
 try{
  const data=JSON.parse(sessionStorage.getItem("gramsetu.cart-preview.v1")||"{}");
  return Array.isArray(data.items)?data.items.reduce((sum,item)=>sum+Math.max(0,Math.min(99,Math.floor(Number(item.quantity)||0))),pickupCount):pickupCount;
 }catch(error){return pickupCount;}
}
const route=()=>{const raw=location.hash.replace(/^#\/?/,"");const [path,q=""]=raw.split("?");return {path:"/"+path,params:new URLSearchParams(q)}};
const go=p=>location.hash="#/"+String(p||"").replace(/^\/+/,"");
const toast=m=>{const host=$("toast-region");if(!host)return;const n=document.createElement("div");n.className="toast";n.textContent=m;host.append(n);setTimeout(()=>n.remove(),4000)};
const divFor=p=>p.category_group==="local-food"||p.is_local_speciality===true||String(p.record_type||"").includes("Local speciality")?"local-food":p.category_group==="crafts"||p.category_group==="textiles"||String(p.record_type||"").includes("handicraft")?"arts-crafts":"village-origin";
const isCatalogueService=p=>p.category_group==="services"||p.kind==="service";
const productRecords=()=>S.records.filter(p=>!isCatalogueService(p));
const records=id=>productRecords().filter(p=>divFor(p)===id);
function localityInfo(value){
 const raw=String(value??"").trim();
 if(!raw)return {type:"unknown",label:"स्थान दर्ज नहीं",value:"स्थान उपलब्ध नहीं"};
 if(S.districts.includes(raw))return {type:"district",label:"जिला निर्देशिका से exact match",value:raw};
 if(/to confirm|location to confirm|locality to confirm/i.test(raw))return {type:"pending",label:"स्थान की पुष्टि बाकी",value:raw};
 if(/multi-maker bundle/i.test(raw))return {type:"bundle",label:"बहु-निर्माता संदर्भ",value:raw};
 if(/\bclusters?\b/i.test(raw))return {type:"cluster",label:"क्लस्टर/समूह संदर्भ",value:raw};
 if(/\bregion\b/i.test(raw)||/^(nimar|malwa)$/i.test(raw))return {type:"regional",label:"क्षेत्रीय संदर्भ",value:raw};
 if(/[\/,]/.test(raw))return {type:"multi",label:"बहु-स्थान संदर्भ",value:raw};
 return {type:"locality",label:"स्थानीयता संदर्भ",value:raw};
}
function localityMarkup(value,compact=false){
 const location=localityInfo(value);
 // Use the same Hindi-first district label as the directory and search filters.
 // Only the displayed exact-district name changes; locality classification and raw keys stay intact.
 const displayName=location.type==="district"?catalogueDistrictLabel(location.value):location.value;
 return `<span class="locality-identity${compact?" locality-identity--compact":""}"><span class="locality-name">${esc(displayName)}</span><small class="locality-scope locality-scope--${location.type}">${esc(location.label)}</small></span>`;
}
const counts=()=>Object.fromEntries(Object.keys(DIV).map(k=>[k,records(k).length]));
const theme=()=>REGION[S.district]||"other";
const category=p=>GROUP[p.category_group]?.[0]||p.category||"उत्पाद संदर्भ";
const ico=p=>GROUP[p.category_group]?.[1]||"🌾";
const nav=(to,label,cls="")=>`<a class="${cls}" href="#/${to}">${label}</a>`;

const taskShortcuts = [
 ["", "शुरुआत", "⌂"],
 ["workspace/customer/cart", "मेरा थैला", "▣"],
 ["workspace/customer/orders", "मेरा ऑर्डर", "▤"],
 ["help", "मदद", "?"]
];

function renderTaskShortcuts(path, className){
 const links = taskShortcuts.map(([route,label,icon]) =>
  `<a href="#/${route}"${path === "/" + route ? ' aria-current="page"' : ''}><span class="nav-ico" aria-hidden="true">${icon}</span>${label}</a>`);
 return `<nav class="${className}" aria-label="मुख्य काम">${links.join("")}</nav>`;
}

// A rich hash navigation replaces the entire shell. Transfer keyboard focus
// to the new route once; delayed private mounts must never steal moved focus.
let cancelRichRouteFocus=null;
function stopRichRouteFocus(){cancelRichRouteFocus?.();}
function focusRichRoute(){
 stopRichRouteFocus();const main=root.querySelector("#app-main");if(!main)return;
 const move=node=>{if(!node.hasAttribute("tabindex"))node.setAttribute("tabindex","-1");node.focus({preventScroll:true});};
 const heading=main.querySelector("h1");if(heading){move(heading);return;}
 move(main);const expectedHash=location.hash;
 const observer=new MutationObserver(()=>{
  if(!main.isConnected||location.hash!==expectedHash||document.activeElement!==main){cancel();return;}
  const title=main.querySelector("h1");if(title){cancel();move(title);}
 });
 const moved=event=>{if(event.target!==main)cancel();};
 function cancel(){observer.disconnect();document.removeEventListener("focusin",moved);if(cancelRichRouteFocus===cancel)cancelRichRouteFocus=null;}
 cancelRichRouteFocus=cancel;document.addEventListener("focusin",moved);observer.observe(main,{childList:true,subtree:true});
}

function shell(content,path){
 flushQueuedRegistrationDrafts(root);
 root.innerHTML=`<header class="site-header${richCity?" gs-rich-site-header":""}">
  ${richCity ? '<p class="gs-form-note" role="note">GramSetu · कैटलॉग संदर्भ और सत्यापित उपलब्धता अलग हैं। वास्तविक बिक्री अभी सक्रिय नहीं।</p>' : isCityTesterBuild() ? '<p class="gs-form-note" role="note">सेतु मार्केट परीक्षण · केवल काल्पनिक खाते, सामान और भुगतान</p>' : ""}
  <div class="header-main">
   <a class="brand" href="#/" aria-label="GramSetu होम"><span class="brand-emblem"><img class="brand-logo-image" src="./icon.svg" alt="" width="48" height="48"></span><span class="brand-copy"><strong>Gram<span>Setu</span></strong><small>मध्य प्रदेश का अपना बाज़ार</small></span></a>
   <form class="header-search" id="top-search"><label class="sr-only" for="global-search">उत्पाद या जगह खोजें</label><input id="global-search" name="q" type="search" placeholder="क्या ढूँढना है? जैसे रतलामी सेव…"><button aria-label="खोजें">⌕</button></form>
   <div class="header-tools"><a class="tool-button cart-header-button" href="#/workspace/customer/cart" aria-label="कार्ट preview खोलें"><span aria-hidden="true">🛒</span><span class="tool-label">कार्ट</span><span class="gs-cart-header-count" id="gs-cart-count" aria-live="polite">${cartPreviewCount()}</span></a><button class="tool-button voice-button" id="voice-button" data-action="voice" aria-label="बोलकर खोजें">🎙️ <span class="tool-label">बोलकर खोजें</span></button><button class="tool-button" type="button" data-action="read-page" aria-label="पेज पढ़कर सुनाएँ">🔊 <span class="tool-label">सुनें</span></button><button class="tool-button" type="button" data-action="shortcuts" aria-label="कीबोर्ड शॉर्टकट">⌨️</button><a class="tool-button account-button" href="#/workspaces">👤 <span class="tool-label">मेरा कार्यक्षेत्र</span></a></div>
  </div>
  <div class="nav-row">${renderTaskShortcuts(path,"desktop-task-shortcuts")}<nav class="main-nav" aria-label="मुख्य मेन्यू">
   ${nav("","होम",path==="/"?"active":"")}
   ${nav("browse/village-origin","🌾 गाँव के उत्पाद",path==="/browse/village-origin"?"active":"")}
   ${nav("browse/local-food","🍲 खास स्वाद",path==="/browse/local-food"?"active nav-food":"nav-food")}
   ${nav("browse/arts-crafts","🧵 कला और शिल्प",path==="/browse/arts-crafts"?"active nav-craft":"nav-craft")}
   ${nav("districts","जिला खोज",path==="/districts"?"active":"")}
   ${richCity?nav("commercial-city","वर्तमान उपलब्धता","nav-link"):""}
   ${richCity?nav("account","मेरा खाता","nav-link"):""}
    ${nav("workspace/customer/cart","🛒 कार्ट",path==="/workspace/customer/cart"?"active":"")}
   ${nav("join","जुड़ें / पंजीकरण",path==="/join"?"active":"")}
   ${nav("producers","उत्पादक निर्देशिका",path==="/producers"?"active":"")}
   ${nav("sellers","विक्रेता निर्देशिका",path==="/sellers"?"active":"")}
   ${nav("franchise","फ्रेंचाइज़",path==="/franchise"?"active":"")}
   ${nav("ai","AI सहायता",path==="/ai"?"active":"")}
  </nav></div>
 </header>
 <main id="app-main" tabindex="-1">${content}</main>
 <footer class="site-footer"><div class="footer-inner">
  <div class="footer-brand"><a class="brand" href="#/"><span class="brand-emblem"><img class="brand-logo-image" src="./icon.svg" alt="" width="48" height="48"></span><span class="brand-copy"><strong style="color:#fff">Gram<span>Setu</span></strong><small style="color:#C8D7D7">मध्य प्रदेश का अपना बाज़ार</small></span></a><p>गाँव, शहर, स्थानीय स्वाद, कला और हुनर को पहचान, प्रमाण और बाज़ार से जोड़ने का मंच।</p></div>
  <div class="footer-col"><b>खोजें</b>${nav("browse/village-origin","गाँव के उत्पाद")}${nav("browse/local-food","खास स्वाद")}${nav("browse/arts-crafts","कला और हैंडलूम")}${nav("districts","जिला निर्देशिका")}</div>
  <div class="footer-col"><b>जुड़ें</b>${nav("join","सभी पंजीकरण")}${nav("apply/producer","उत्पादक आवेदन")}${nav("apply/seller","विक्रेता आवेदन")}${nav("sellers","विक्रेता निर्देशिका")}${nav("apply/partner","स्थानीय सेवा पार्टनर")}${nav("apply/delivery","डिलीवरी पार्टनर")}${nav("apply/franchise","फ्रेंचाइज़ आवेदन")}${nav("workspaces","डैशबोर्ड")}</div>
  <div class="footer-col"><b>सहायता</b>${nav("verification","सत्यापन")}${nav("about","हमारे बारे में")}${nav("help","मदद केंद्र")}${nav("policies","सुरक्षा और नीतियाँ")}${nav("ai","AI सहायता")}</div>
 </div><div class="footer-bottom"><span>© GramSetu · Madhya Pradesh</span><span>Clickable UI preview · वास्तविक ऑर्डर/भुगतान सक्रिय नहीं</span></div></footer>
 ${renderTaskShortcuts(path,"mobile-bottom-nav")}`;
 $("top-search")?.addEventListener("submit",e=>{e.preventDefault();const q=$("global-search").value.trim();if(q)go("search?q="+encodeURIComponent(q))});
 document.documentElement.classList.remove(...["region-malwa","region-nimar","region-bundelkhand","region-baghelkhand","region-mahakoshal","region-chambal","region-bhopal","region-other"]);
 document.documentElement.classList.add("region-"+theme());
}

function header(k,t,d,extra=""){return `<div class="page-header"><div><p class="eyebrow">${k}</p><h1>${t}</h1><p>${d}</p></div>${extra?`<div class="page-tools">${extra}</div>`:""}</div>`}
function tile(p){const g=GROUP[p.group]||[p.title||p.id,"🏡", "village-origin"];return `<a class="category-tile" data-category-group="${esc(p.group||p.id)}" href="#/browse/${g[2]}?category=${encodeURIComponent(p.group||p.id)}"><span class="cat-icon">${g[1]}</span><span><b>${esc(p.title||g[0])}</b><small>${fmt(S.records.filter(x=>x.category_group===(p.group||p.id)).length)} खोज-संदर्भ</small></span></a>`}
function catalogueProductLocality(product){
 return product.source_reference_scope==="CATEGORY_REFERENCE"
  ? '<span class="locality-identity locality-identity--compact"><small class="locality-scope locality-scope--pending">निर्माण स्थान की पुष्टि बाकी</small></span>'
  : localityMarkup(product.district,true);
}
function catalogueSourceHref(value){
 if(typeof value!=="string"||!/^https?:\/\//i.test(value.trim()))return null;
 try{
  const url=new URL(value.trim());
  return url.hostname&&!url.username&&!url.password?url.href:null;
 }catch{return null;}
}
function descriptionEvidenceFor(product){
 if(product.description_status!=="SOURCE_BACKED"||!Array.isArray(product.description_evidence))return [];
 const evidence=[];
 for(const item of product.description_evidence){
  const url=catalogueSourceHref(item?.url||item?.source_url);
  if(url)evidence.push({url,title:item.source_title||item.publisher||"मूल संदर्भ",checkedOn:item.checked_on||""});
 }
 return evidence;
}
function card(p){
 const d=divFor(p),tone=d==="local-food"?"food":d==="arts-crafts"?"craft":"";
 const title=p.name_hi||p.name||"उत्पाद";
 const referenceOnly=p.marketplace_reference_only===true;
 const description=p.description_hi||p.description||"इस उत्पाद का विवरण उपलब्ध नहीं है।";
 const descriptionStatus=descriptionEvidenceFor(p).length
  ? `<small class="description-evidence-status is-source-backed">स्रोत-आधारित संदर्भ · उत्पाद सत्यापन बाकी</small>`
  : p.description_status==="SOURCE_BACKED"
  ? `<small class="description-evidence-status is-needs-review">स्रोत लिंक अभी उपलब्ध नहीं</small>`
  : p.description_status==="NEEDS_REVIEW"
  ? `<small class="description-evidence-status is-needs-review">विवरण समीक्षा में</small>`
  : `<small class="description-evidence-status is-research-pending">विवरण पर शोध जारी</small>`;
 return `<article class="product-card" data-product-id="${esc(p.id)}" data-division="${d}"><a class="product-art ${tone}" data-product-id="${esc(p.id)}" href="#/product/${encodeURIComponent(p.id)}" aria-label="${esc(title)} का विवरण खोलें"></a><div class="product-info"><div class="product-meta"><span>${esc(p.id)}</span>${catalogueProductLocality(p)}</div><h3>${esc(title)}</h3><p>${esc(description.slice(0,220))}</p>${descriptionStatus}<span class="status-pending">${referenceOnly?"केवल जिला संदर्भ":"विक्रेता पुष्टि बाकी"}</span><div class="product-actions"><small>${referenceOnly?"बिक्री उपलब्ध नहीं":"कीमत और स्टॉक<br>पुष्टि बाकी"}</small><a href="#/product/${encodeURIComponent(p.id)}" aria-label="विवरण देखें → ${esc(title)} (${esc(p.id)})">विवरण देखें →</a></div></div></article>`;
}
function cards(rows,limit=48){return rows.length?`<div class="product-grid">${rows.slice(0,limit).map(card).join("")}</div>`:`<div class="empty-state">🔎<br><b>अभी इस खोज में कोई रिकॉर्ड नहीं मिला।</b><p>दूसरा नाम या जिला चुनें। इससे यह साबित नहीं होता कि वहाँ उत्पादक नहीं हैं।</p></div>`}
// Legacy category codes remain in the source for lineage and collection placement.
const discoveryCategoryGroup=product=>product.catalogue_category_review_pending===true?null:product.category_group;
function relatedCatalogueReferences(matches,district){
 if(!matches.length || !S.districts.includes(district))return "";
 const matchedIds=new Set(matches.map(product=>product.id));
 const categoryKey=product=>`${divFor(product)}:${discoveryCategoryGroup(product)}`;
 const categories=new Set(matches.filter(discoveryCategoryGroup).map(categoryKey));
 const suggestions=productRecords().filter(product=>product.district===district &&
  !matchedIds.has(product.id) && categories.has(categoryKey(product))).slice(0,3);
 if(!suggestions.length)return "";
 return `<section class="panel" aria-labelledby="related-catalogue-title">
  <h2 id="related-catalogue-title">ये भी देखें</h2>
  <p>इसी श्रेणी के ${esc(district)} जिले के कैटलॉग संदर्भ। कीमत और उपलब्धता की पुष्टि बाकी है।</p>
  <ul>${suggestions.map(product=>`<li>${nav(`product/${encodeURIComponent(product.id)}`,esc(product.name_hi||product.name))}</li>`).join("")}</ul>
 </section>`;
}
function catalogueResults(rows,routePath,params,pageSize=48){
 const total=rows.length,totalPages=Math.max(1,Math.ceil(total/pageSize));
 const requested=Number.parseInt(params.get("page")||"1",10);
 const page=Number.isFinite(requested)&&requested>0?Math.min(requested,totalPages):1;
 const offset=(page-1)*pageSize,visible=rows.slice(offset,offset+pageSize);
 const end=Math.min(total,offset+visible.length);
 const range=total?("दिखाए जा रहे "+(offset+1)+"–"+end+" / "+total+" खोज-संदर्भ"):"0 खोज-संदर्भ";
 const pageHref=n=>{
  const next=new URLSearchParams(params);
  if(n>1)next.set("page",String(n));else next.delete("page");
  const query=next.toString();
  return "#/"+routePath+(query?"?"+query:"");
 };
 const controls=totalPages>1
  ? `<nav class="catalogue-pagination" aria-label="कैटलॉग परिणाम पृष्ठ"><span class="catalogue-range" aria-live="polite">${range}</span>${page>1?`<a class="catalogue-page-link" href="${pageHref(page-1)}" aria-label="पिछले परिणाम">← पिछले</a>`:`<span class="catalogue-page-link is-disabled" aria-disabled="true">← पिछले</span>`}<span class="catalogue-page-current" aria-current="page">पृष्ठ ${page} / ${totalPages}</span>${page<totalPages?`<a class="catalogue-page-link" href="${pageHref(page+1)}" aria-label="अगले परिणाम">अगले →</a>`:`<span class="catalogue-page-link is-disabled" aria-disabled="true">अगले →</span>`}</nav>`
  : `<p class="catalogue-range" aria-live="polite">${range}</p>`;
 return cards(visible,pageSize)+controls;
}
function districtOptions(){return `<option value="">जिला चुनें</option>${S.districts.map(d=>`<option value="${esc(d)}" ${d===S.district?"selected":""}>${esc(d)}</option>`).join("")}`}
function notice(t){return `<div class="notice-panel"><strong>महत्वपूर्ण:</strong> ${t}</div>`}
const homeTasks = [
 {id:"shop",route:"browse/village-origin",icon:"🛍",label:"सामान लो",description:"गाँव के उत्पाद और उनके विवरण देखें।"},
 {id:"sell",route:"apply/producer",icon:"🌾",label:"अपना सामान बेचो",description:"अपना उत्पाद जोड़ने के लिए उत्पादक आवेदन खोलें।"},
 {id:"orders",route:"workspace/customer/orders",icon:"▤",label:"मेरा ऑर्डर",description:"अपने ऑर्डर और उनकी स्थिति देखें।"},
 {id:"help",route:"help",icon:"?",label:"मदद चाहिए",description:"जानें कि मदद और शिकायत का रास्ता कहाँ है।"}
];
const easyReadLabel = "इस काम को सुनें";
let easyTaskSpeech;

function easyMode(params){
 const requested=params.get("task");
 const current=homeTasks.findIndex(task=>task.id===requested);
 const index=Math.max(0,current);
 const task=homeTasks[index],previous=homeTasks[index-1],next=homeTasks[index+1];
 const step=entry=>"easy?task="+entry.id;
 return `<div class="page-shell">
  <section class="gs-card" data-easy-mode aria-labelledby="easy-task-title">
   <p class="eyebrow">आसान मोड · काम और सेवा</p>
   <p>काम ${index+1} / ${homeTasks.length}</p>
   <h1 id="easy-task-title" tabindex="-1">${task.label}</h1>
   <p>${task.description}</p>
   <div class="hero-actions">${nav(task.route,"यह काम खोलें","primary-button")}
    <button type="button" class="secondary-button" data-action="read-home-task" data-task="${task.id}">${easyReadLabel}</button>
   </div>
   <p data-easy-readout-status role="status"></p>
   <nav class="hero-actions" aria-label="आसान मोड में चलें">
    ${previous?nav(step(previous),"पिछला काम","secondary-button"):nav("","वापस सामान्य होम","secondary-button")}
    ${next?nav(step(next),"अगला काम","secondary-button"):nav("","सामान्य होम पर लौटें","secondary-button")}
   </nav>
  </section>
 </div>`;
}

const homeGuides=[
 {route:"guides/kitchen",title:"सेहत और रसोई",summary:"खाद्य पैक का लेबल पढ़ें और सामग्री, एलर्जी व भंडारण की जानकारी ढूँढें।",
  steps:[
   "पैक पर लिखी सामग्री और एलर्जी की चेतावनी पढ़ें। जानकारी अधूरी हो तो उत्पादक या विक्रेता से उसी पैक की पुष्टि लें।",
   "पोषण तालिका में देखें कि मात्रा प्रति 100 ग्राम है या प्रति परोस। तुलना के लिए दोनों पैक पर एक ही मात्रा का आधार रखें।",
   "पैक पर दिए भंडारण, इस्तेमाल की तारीख और खोलने के बाद के निर्देश देखें।"
  ],next:{route:"browse/village-origin",label:"गाँव के उत्पाद देखें"}},
 {route:"guides/village-help",title:"खेती और गाँव साथी मदद",summary:"सामान, किराये या मरम्मत की बात करते समय सही जानकारी साथ रखें।",
  steps:[
   "अपना गाँव, काम और जरूरत की तारीख बताने के लिए तैयार रखें। कौन-सी सेवा मिल सकती है, यह गाँव और उपलब्धता पर निर्भर है।",
   "सामान के लिए पैक और मात्रा बताएं। किराये के लिए उपकरण और अवधि, तथा मरम्मत के लिए मॉडल और खराबी बताएं।",
   "हाँ कहने से पहले पूरा भाव, पिकअप की जगह और समय, तथा लौटाने की शर्तें पढ़ें या समझ लें।"
  ],next:{route:"help",label:"GramSetu मदद खोलें"}}
];

function homeGuidePreviews(){
 return `<section class="content-section" aria-labelledby="home-guides-heading">
  <h2 class="section-title" id="home-guides-heading">रोज़ के काम की जानकारी</h2>
  <div class="gs-grid two">${homeGuides.map(guide=>`<article class="panel">
   <h3>${guide.title}</h3><p>${guide.summary}</p>
   ${nav(guide.route,`${guide.title} की पूरी जानकारी पढ़ें`,"secondary-button")}
  </article>`).join("")}</div>
 </section>`;
}

function readHomeGuide(guide){
 const usesLocalDraft=guide.route==="guides/village-help" && !isCityTesterBuild() && !isHostedMarketplaceEnabled();
 const draft=usesLocalDraft
  ? (S.districts.length ? '<section data-public-assisted-request></section>' : '<p role="status">जिला सूची अभी तैयार नहीं है।</p>')
  : "";
 return `<div class="page-shell">
  <a href="#/">← शुरुआत पर लौटें</a>
  <article class="panel" aria-labelledby="home-guide-title">
   <h1 id="home-guide-title" tabindex="-1">${guide.title}</h1>
   <p>${guide.summary}</p>
   <ul>${guide.steps.map(step=>`<li>${step}</li>`).join("")}</ul>
   ${nav(guide.next.route,guide.next.label,"secondary-button")}
  </article>${draft}
 </div>`;
}

function home(){
 const c=counts(),cats=S.cats.filter(x=>x.id!=="women"&&x.id!=="services");
 const homeSamples=productRecords().filter(p=>p.id!=="MP-0030").slice(0,6);
 const screenPilot=fixtureEnabled("gs_home_screen_pilot");
 const easyLink=nav("easy","आसान मोड खोलें",screenPilot?"hero-easy-link hero-easy-link-pilot":"hero-easy-link");
 const pilotExit=screenPilot?`<p class="home-screen-pilot"><a href="./#/">स्क्रीन परीक्षण बंद करें</a></p>`:"";
 return `<section class="hero hero-compact${richCity?" gs-rich-hero":""}" data-home-hero><div class="hero-copy"><span class="hero-kicker">मध्य प्रदेश · अपने लोग · अपनी पहचान</span><h1>अपने प्रदेश की चीज़ें,<br><em>अपने लोगों के नाम।</em></h1><p class="hero-lead">गाँव की उपज, प्रदेश के खास स्वाद और स्थानीय कारीगरी। उत्पाद, स्रोत और जगह की जानकारी एक ही जगह खोजें।</p><nav class="hero-actions home-task-actions" aria-label="होम के बड़े काम">
 ${homeTasks.map(({route,icon,label},index)=>nav(route,`<span aria-hidden="true">${icon}</span> ${label}`,index===0?"primary-button":"secondary-button")).join("")}
 </nav><div class="hero-meta">${easyLink}<span><i>✓</i> स्रोत जानकारी</span><span><i>⌖</i> जगह की पहचान</span><button type="button" class="hero-easy-link" data-action="read-home-task">चार काम सुनें</button></div>${pilotExit}</div>
 <div class="marketplace-photo-stage gs-rich-concept-stage" data-gs-home-photo-stage data-gs-photo-ready="true" data-rich-home-concepts>${richHomeConceptMarkup()}</div></section>
 <div class="trust-strip"><div class="trust-item"><span class="trust-icon">01</span><span><b>उत्पादक पहचान</b><small>जाँच के बाद ही verified</small></span></div><div class="trust-item"><span class="trust-icon">02</span><span><b>स्थान और उत्पत्ति</b><small>स्रोत व locality अलग-अलग</small></span></div><div class="trust-item"><span class="trust-icon">03</span><span><b>उत्पाद विवरण</b><small>वस्तु, पैक और सामग्री</small></span></div><div class="trust-item"><span class="trust-icon">04</span><span><b>सेवा उपलब्धता</b><small>क्षेत्र की पुष्टि के बाद</small></span></div></div>
 <section class="division-section" data-home-collections aria-labelledby="home-collection-title"><div class="section-inner"><div class="section-head-row"><div><p class="section-kicker">तीन अलग पहचान · एक GramSetu</p><h2 class="section-title" id="home-collection-title">आप क्या ढूँढ रहे हैं?</h2><p class="section-intro">एक साझा catalogue, हर product की सही category, locality और evidence state के साथ।</p></div><a class="secondary-button" href="#/districts">जिला चुनें →</a></div>
 <div class="division-grid">
 <a class="division-card village" data-division="village-origin" href="#/browse/village-origin"><div class="division-top"><span class="division-symbol">01</span><span class="division-count">${fmt(c["village-origin"])} संदर्भ</span></div><div><h3>गाँव में उगा, बना या पैक हुआ</h3><p>किसान, महिला समूह, FPO और छोटे निर्माता।</p><div class="division-bottom"><span>गाँव के उत्पाद देखें</span><span>→</span></div></div></a>
 <a class="division-card food" data-division="local-food" href="#/browse/local-food"><div class="division-top"><span class="division-symbol">02</span><span class="division-count">${fmt(c["local-food"])} संदर्भ</span></div><div><h3>मध्य प्रदेश के खास स्वाद</h3><p>रतलामी सेव, इंदौरी नमकीन और स्थानीय खाद्य पहचान।</p><div class="division-bottom"><span>स्थानीय स्वाद देखें</span><span>→</span></div></div></a>
 <a class="division-card craft" data-division="arts-crafts" href="#/browse/arts-crafts"><div class="division-top"><span class="division-symbol">03</span><span class="division-count">${fmt(c["arts-crafts"])} संदर्भ</span></div><div><h3>कला, हस्तशिल्प और हैंडलूम</h3><p>कारीगर, बुनकर, चित्रकला और handmade products।</p><div class="division-bottom"><span>कला और शिल्प देखें</span><span>→</span></div></div></a></div>
 <p class="gs-catalogue-scope-note">Catalogue संख्या source references की है, verified sellers या खरीदने योग्य stock की नहीं।</p></div></section>
 <section class="content-section home-category-discovery"><div class="section-head-row"><div><p class="section-kicker">तेज़ category discovery</p><h2 class="section-title">श्रेणी से सीधे उत्पादों तक।</h2><p class="section-intro">सीधे product group चुनें और उपलब्ध संदर्भ देखें।</p></div></div><div class="category-grid">${cats.map(tile).join("")}</div></section>
 <section class="content-section home-product-discovery"><div class="section-head-row"><div><p class="section-kicker">कैटलॉग से उदाहरण</p><h2 class="section-title">उत्पाद संदर्भ एक नज़र में।</h2><p class="section-intro">ये catalogue references हैं, verified seller listings या orderable stock नहीं।</p></div><a class="secondary-button" href="#/browse/village-origin">सभी उत्पाद खोजें →</a></div>${cards(homeSamples,6)}<div class="notice-panel"><strong>स्पष्ट स्थिति:</strong> उत्पादक, वास्तविक उपलब्धता, कीमत और stock की पुष्टि अलग से लंबित हो सकती है।</div></section>
 ${homeGuidePreviews()}
 <section class="district-feature"><div class="district-content"><p class="section-kicker" style="color:#F5C979">जिला और स्थानीय पहचान</p><h2 class="section-title" style="color:white">मध्य प्रदेश के हर कोने की खोज।</h2><p class="section-intro">अपना जिला चुनें और उससे जुड़े catalogue references देखें।</p><div class="district-grid">${S.districts.slice(0,18).map(d=>`<a class="district-chip" href="#/district?name=${encodeURIComponent(d)}">${esc(d)}<small>देखें →</small></a>`).join("")}</div><div style="margin-top:17px"><a class="primary-button" href="#/districts">सभी ${S.districts.length} जिलों की सूची देखें</a></div></div></section>
 <section class="content-section"><div class="split-section"><div><p class="section-kicker">जो बनाते हैं, वे खुद जुड़ें</p><h2 class="section-title">आपके हाथ का काम, आपकी पहचान।</h2><p class="section-intro">किसान, महिला समूह, FPO, कारीगर, बुनकर, खाद्य निर्माता या व्यक्तिगत उद्यमी आवेदन कर सकते हैं।</p><div class="hero-actions"><a class="primary-button" href="#/apply/producer">उत्पादक के रूप में जुड़ें</a><a class="secondary-button" href="#/verification">जाँच कैसे होगी?</a></div></div><div class="split-visual"><span class="big-symbol">उपज · हुनर · स्वाद</span></div></div></section>
 <section class="content-section" style="padding-top:0"><div class="section-head-row"><div><p class="section-kicker">मध्य प्रदेश की अलग-अलग रंगत</p><h2 class="section-title">क्षेत्र बदले, अंदाज़ बदले।</h2><p class="section-intro">क्षेत्रीय दृश्य-भाषा design inspiration है, किसी प्रमाणित कला का दावा नहीं।</p></div></div><div class="culture-ribbon"><div class="culture-note malwa"><b>मालवा</b><p>मिट्टी के रंग और ज्यामितीय लोक-लय।</p></div><div class="culture-note nimar"><b>निमाड़</b><p>धरती, नदी और block-print से प्रेरित रंग।</p></div><div class="culture-note bundelkhand"><b>बुंदेलखंड</b><p>पत्थर, मिट्टी और किले की बनावट।</p></div><div class="culture-note mahakaushal"><b>महाकौशल</b><p>वन और प्रकृति से प्रेरित हल्की छटा।</p></div></div></section>
 <section class="content-section" style="padding-top:0"><div class="franchise-hero"><h2>अपने क्षेत्र में GramSetu का काम करना है?</h2><p>जिला, तहसील, गाँव/वार्ड, स्टोर, कलेक्शन और डिलीवरी के वास्तविक service model के लिए आवेदन करें।</p><div class="hero-actions"><a class="primary-button" href="#/franchise">फ्रेंचाइज़ मॉडल समझें</a><a class="secondary-button" href="#/apply/partner">स्थानीय पार्टनर</a></div></div></section>`;
}
const narrowHomeLayout=window.matchMedia("(max-width:760px)");
function placeHomeCollections() {
 if (isCityTesterBuild()) return;
 const hero=root.querySelector("[data-home-hero]");
 const collections=root.querySelector("[data-home-collections]");
 if (!hero || !collections || narrowHomeLayout.matches === hero.contains(collections)) return;
 // Move the section so keyboard order follows the visual order at each width.
 const focused=collections.contains(document.activeElement) ? document.activeElement : null;
 if (narrowHomeLayout.matches) hero.querySelector("[data-gs-home-photo-stage]").before(collections);
 else hero.nextElementSibling.after(collections);
 focused?.focus({preventScroll:true});
}
function localDiscoveryCatalogueParams(params){
 const filters=new URLSearchParams();
 for(const field of ["category","district","q","page"]){
  if(params.has(field))filters.set(field,params.get(field));
 }
 return filters;
}
function localDiscovery(r){
 const division=r.params.get("division");
 const fromCatalogue=Object.hasOwn(DIV,division);
 const filters=fromCatalogue?localDiscoveryCatalogueParams(r.params).toString():"";
 const back="browse/"+(fromCatalogue?division:"village-origin")+(filters?"?"+filters:"");
 return `<div class="page-shell">
  ${header("परीक्षण","नई स्थानीय खोज","अपने पिन कोड में पात्र नए विक्रेताओं के उत्पाद देखें।")}
  <section class="gs-card" data-local-discovery>
   <form novalidate>
    <fieldset>
     <div class="gs-form-field"><label for="local-discovery-pin">पिन कोड</label>
      <input class="gs-field" id="local-discovery-pin" name="pincode" type="text" inputmode="numeric"
        autocomplete="postal-code" maxlength="6" aria-describedby="local-discovery-status" required></div>
     <button class="gs-action primary" type="submit">उत्पाद देखें</button>
    </fieldset>
   </form>
   <p id="local-discovery-status" role="status"></p>
   ${nav(back,"कैटलॉग पर लौटें","secondary-button")}
   <div class="gs-grid" data-local-results></div>
  </section>
 </div>`;
}

// Hindi/source-language reference search; exact SKU identity preserved.
function normalizeCatalogueQuery(v){return String(v??'').normalize('NFKC').toLocaleLowerCase('hi-IN').trim().replace(/\s+/g,' ');}
function hindiSearchKey(value){return value.replace(/\u093c/g,"");}
function matchesCatalogueQuery(p,q){
 const needle=normalizeCatalogueQuery(q);if(!needle)return true;
 const code=needle.replace(/[\u0966-\u096f]/g,d=>String(d.charCodeAt(0)-0x0966)).replace(/\s*[-\u2010-\u2015\u2212]\s*/g,'-');
 if(/^(?:(?:mp|local|opp|craft)-[0-9]{4}|frd-[0-9]{3}|kbr-[0-9]{2}-[0-9]{3})$/.test(code)){
  return normalizeCatalogueQuery(p.id)===code;
 }
 const legacyCategory=p.catalogue_category_review_pending===true?[]:[p.category,discoveryCategoryGroup(p)];
 const hay=normalizeCatalogueQuery([p.name,p.name_hi,p.district,districtHindiNames.get(p.district),p.description,p.description_hi,p.id,p.record_type,...legacyCategory].join(' '));
 const searchable=hindiSearchKey(hay);
 // Treat the two evidenced Hindi orange inflections as the same whole token.
 const hasOrangeToken=()=>searchable.split(/[^\p{L}\p{M}\p{N}]+/u).some(token=>token==='संतरा'||token==='संतरे');
 return hindiSearchKey(needle).split(' ').every(word=>word==='संतरा'||word==='संतरे'?hasOrangeToken():searchable.includes(word));
}
function browse(r){
 const id=r.path.split("/")[2]||"village-origin",baseMeta=Object.hasOwn(DIV,id)?DIV[id]:null,meta=richCity&&id==="village-origin"&&baseMeta?{...baseMeta,name:"गाँव के उत्पादों की खोज · उत्पत्ति की पुष्टि बाकी"}:baseMeta;if(!meta)return notFound();
 const cat=r.params.get("category")||"",dist=r.params.get("district")||"",q=r.params.get("q")||"";
 const invalidCategory=Boolean(cat&&(!Object.hasOwn(GROUP,cat)||GROUP[cat][2]!==id)),invalidDistrict=Boolean(dist&&!S.districts.includes(dist));
 const invalidStatus=invalidCategory||invalidDistrict?`<p role="status" data-invalid-search-scope class="locality-coverage-note">${invalidCategory?"यह श्रेणी इस विभाग में उपलब्ध नहीं है। ":""}${invalidDistrict?(S.districts.length?"यह जिला निर्देशिका में नहीं मिला। ":"जिला सूची अभी उपलब्ध नहीं है। "):""}सही विकल्प चुनें या फ़िल्टर साफ़ करें; इस चयन के परिणाम नहीं दिखाए जाएँगे।</p>`:"";
 let list=invalidCategory||invalidDistrict?[]:records(id);if(cat)list=list.filter(p=>discoveryCategoryGroup(p)===cat);if(dist)list=list.filter(p=>p.district===dist);
 if(q)list=list.filter(p=>matchesCatalogueQuery(p,q));
 const cats=S.cats.filter(c=>c.id!=="women"&&GROUP[c.group||c.id]?.[2]===id);
 const discovery=localDiscoveryCatalogueParams(r.params);
 discovery.set("division",id);
 return `<div class="page-shell">${header(meta.short||meta.name,meta.name,meta.desc,`<a class="secondary-button" href="#/districts">📍 जिला चुनें</a>`)}
 <div class="region-theme-card region-${theme()}"><b>${meta.icon} ${meta.short}</b><p>${fmt(records(id).length)} source references · verified sellers नहीं</p><div class="local-theme-note">आपका चुना क्षेत्र: ${esc(S.district)} · ${esc(RNAME[theme()]||RNAME.other)}</div></div>
 ${localDiscoveryEnabled()?nav("local-discovery?"+discovery,"नई स्थानीय खोज","secondary-button"):""}
 ${pilotPickupEnabled()?nav("pilot-pickup","पिकअप क्षेत्र की जाँच","secondary-button"):""}
 ${offerHubEnabled()?nav("offers","परीक्षण ऑफ़र","secondary-button"):""}
 ${boxSuggestionsEnabled()?nav("box-suggestions","परीक्षण बॉक्स","secondary-button"):""}
 <div class="category-grid">${cats.map(tile).join("")}</div>
 ${invalidStatus}<div class="product-toolbar"><div><p class="eyebrow ${meta.tone}">CATALOGUE DISCOVERY</p><h2>${cat?esc(GROUP[cat]?.[0]||cat):"उत्पाद और स्थानीय संदर्भ"}</h2><p>${fmt(list.length)} खोज-संदर्भ · लाइव ऑफर नहीं</p></div><div class="filter-tools"><form id="browse-search" class="search-field" role="search" aria-label="इस विभाग में उत्पाद खोजें"><input class="field" type="search" name="q" aria-label="इस विभाग में नाम, उत्पाद या जगह खोजें" value="${esc(q)}" placeholder="नाम, उत्पाद या जगह खोजें…"><button type="submit" aria-label="इस विभाग में खोजें">⌕</button></form><select class="field filter-select" id="division-district" aria-label="जिला फ़िल्टर">${invalidDistrict?'<option value="" disabled selected>सही जिला चुनें</option>':""}<option value="">सभी जिले</option>${S.districts.map(d=>`<option value="${esc(d)}" ${dist===d?"selected":""}>${esc(catalogueDistrictLabel(d))}</option>`).join("")}</select></div></div>
 <div class="result-line"><span>${fmt(list.length)} उत्पाद-संदर्भ मिले</span><a href="#/browse/${id}">फ़िल्टर साफ़ करें</a></div><p class="locality-coverage-note">जिला फ़िल्टर केवल जिले के नाम से exact-match वाले रिकॉर्ड दिखाता है। क्लस्टर, क्षेत्रीय, बहु-स्थान और स्थान-पुष्टि लंबित रिकॉर्ड स्वतः किसी जिले में नहीं जोड़े जाते।</p>${catalogueResults(list,"browse/"+id,r.params)}
 ${notice("यह केवल catalogue reference है। इसे cart preview में रखा जा सकता है, लेकिन seller, exact sellable SKU, कीमत, stock, compliance और serviceability की पुष्टि के बिना वास्तविक checkout या payment नहीं होगा।")}</div>`;
}
function serviceReference(p){
 const sourceUrl=catalogueSourceHref(p.source_url);
 const districtReference=p.source_reference_scope==="CATEGORY_REFERENCE";
 const sourceLabel=districtReference?"जिले की सामान्य पर्यटन जानकारी देखें":"मूल पर्यटन संदर्भ खोलें";
 const sourceLink=sourceUrl
  ? `<a class="secondary-button" href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${sourceLabel}</a>`
  : "";
 return `<div class="page-shell" data-catalogue-service-reference>
  ${header("पर्यटन सेवा का संदर्भ",esc(p.name_hi||p.name),esc(p.description_hi||p.description||""))}
  <div class="notice-panel">अभी इस अनुभव के संचालक, दाम, तारीख या बुकिंग की पुष्टि उपलब्ध नहीं है।</div>
  ${sourceLink&&districtReference?"<p>यह लिंक जिले की सामान्य पर्यटन जानकारी देता है। प्रस्तावित अनुभव की पुष्टि अलग से बाकी है।</p>":""}
  <div class="hero-actions">${sourceLink}<a class="secondary-button" href="#/">सेतु मार्केट पर लौटें</a></div>
 </div>`;
}
function product(id){
 const p=S.records.find(x=>x.id===id);
 if(!p)return notFound();
 if(isCatalogueService(p))return serviceReference(p);
 const d=divFor(p),m=DIV[d],referenceOnly=p.marketplace_reference_only===true;
 const has=(value)=>value!==undefined&&value!==null&&String(value).trim()!=="";
 const category=discoveryCategoryGroup(p);
 const categoryLink=typeof category==="string"&&Object.hasOwn(GROUP,category)&&GROUP[category][2]===d
  ? `<a href="#/browse/${d}?category=${encodeURIComponent(category)}">${esc(GROUP[category][0])} श्रेणी देखें</a>`:"";
 const locality=catalogueProductLocality(p);
 const detailLocality=p.source_reference_scope!=="CATEGORY_REFERENCE"&&S.districts.includes(p.district)
  ? `<a href="#/district?name=${encodeURIComponent(p.district)}" aria-label="${esc(catalogueDistrictLabel(p.district))} से जुड़े उत्पाद देखें">${locality}</a>`:locality;
 const originalName=typeof p.name==="string"?p.name.trim():"";
 const hindiName=typeof p.name_hi==="string"?p.name_hi.trim():"";
 const alternateName=hindiName&&originalName&&hindiName.normalize("NFC")!==originalName.normalize("NFC")
  ? `<p data-catalogue-original-name>कैटलॉग में मूल नाम: <bdi>${esc(originalName)}</bdi></p>`:"";
 const descriptionEvidence=descriptionEvidenceFor(p);
 const descriptionStatusLabel=descriptionEvidence.length?"स्रोत-आधारित संदर्भ उपलब्ध":p.description_status==="SOURCE_BACKED"?"स्रोत लिंक अभी उपलब्ध नहीं":p.description_status==="NEEDS_REVIEW"?"विवरण समीक्षा में":"विवरण पर शोध जारी";
 const descriptionResearchMarkup=descriptionEvidence.length?`<div class="description-evidence-panel"><strong>${descriptionStatusLabel}</strong><p>ये स्रोत उत्पाद-परिवार, कला-परंपरा या दर्ज संदर्भ का समर्थन करते हैं। ये इस विशेष वस्तु, निर्माता, गाँव, बैच, सामग्री या विक्रेता की स्वतंत्र पुष्टि नहीं हैं।</p><div class="description-evidence-links">${descriptionEvidence.map(item=>`<span><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ↗</a>${/^\d{4}-\d{2}-\d{2}$/.test(item.checkedOn)?` <small>स्रोत जाँचा <time datetime="${item.checkedOn}">${item.checkedOn}</time></small>`:""}</span>`).join("")}</div></div>`:`<p class="description-status-note">${descriptionStatusLabel}; उत्पाद के वास्तविक विनिर्देश, निर्माता और उपलब्धता की पुष्टि बाकी है।</p>`;
 const sourceLink=catalogueSourceHref(p.source_url);
 const sourceName=has(p.source_name), evidenceNote=has(p.evidence_note), sourceStatus=has(p.source_status);
 const categorySource=p.source_reference_scope==="CATEGORY_REFERENCE";
 const districtProductSource=p.source_reference_scope==="DISTRICT_PRODUCT_FAMILY_REFERENCE";
 const sourceLabel=districtProductSource?"जिला उत्पाद सूची खोलें":categorySource?"श्रेणी का संदर्भ खोलें":"मूल स्रोत खोलें";
 const sourceLinkMarkup=sourceLink
  ? `<a class="secondary-button" href="${esc(sourceLink)}" target="_blank" rel="noopener noreferrer">${sourceLabel} ↗</a>`
  : `<span class="pill pending" data-provenance="source-link-missing">सीधा स्रोत लिंक उपलब्ध नहीं</span>`;
 const sourceState=sourceLink?(districtProductSource?"एक जिला एक उत्पाद सूची":categorySource?"श्रेणी का सामान्य संदर्भ":"सीधा URL उपलब्ध"):sourceName?"स्रोत का नाम उपलब्ध, URL नहीं":"स्रोत का नाम और URL दोनों उपलब्ध नहीं";
 const giState=p.gi_registered===true?"रिकॉर्ड में GI पंजीकरण: हाँ (स्वतंत्र जाँच जरूरी)":p.gi_registered===false?"रिकॉर्ड में GI पंजीकरण: नहीं":"GI पंजीकरण स्थिति दर्ज नहीं";
 const claims=p.is_gi_claim===true?"GI दावा मौजूद; आधिकारिक रजिस्टर से जाँच जरूरी":p.is_gi_claim===false?"रिकॉर्ड में GI दावा नहीं":"GI दावा स्थिति दर्ज नहीं";
 const truthRows=[
  ["कैटलॉग रिकॉर्ड ID",p.id],
  ["स्रोत प्रकार",p.record_type||"दर्ज नहीं"],
  ["स्रोत नाम",sourceName?p.source_name:"स्रोत नाम उपलब्ध नहीं"],
  ["स्रोत संस्थागत स्थिति",sourceStatus?p.source_status:"स्रोत की संस्थागत स्थिति दर्ज नहीं"],
  ["साक्ष्य टिप्पणी",evidenceNote?p.evidence_note:"अलग साक्ष्य टिप्पणी उपलब्ध नहीं"],
  ["स्रोत विवरण",sourceState],
  ["उत्पत्ति / आधार",p.proof||"आधार विवरण उपलब्ध नहीं"],
  ["उत्पाद स्थिति",p.listing_status||"समीक्षा स्थिति दर्ज नहीं"],
  ["कीमत स्थिति",p.price_status||"विक्रेता quote की पुष्टि बाकी"],
  ["GI स्थिति",giState],
  ["GI दावा",claims]
 ];
 const provenanceStats=[
  ["स्रोत URL",sourceLink?"उपलब्ध":"अनुपलब्ध"],
  ["स्रोत नाम",sourceName?"उपलब्ध":"अनुपलब्ध"],
  ["साक्ष्य टिप्पणी",evidenceNote?"उपलब्ध":"अनुपलब्ध"],
  ["स्रोत प्रकार/स्थिति",sourceStatus?"उपलब्ध":"अनुपलब्ध"]
 ];
 return `<div class="page-shell"><div class="result-line"><a href="#/browse/${d}">← ${m.short} पर लौटें</a><span class="pill pending">सिर्फ खोज-संदर्भ</span></div>
 <div class="split-section product-detail-hero" style="align-items:start"><div class="product-art product-detail-art ${m.tone}" data-product-id="${esc(p.id)}"></div>
 <div><p class="eyebrow ${m.tone}">${m.name}</p><h1 style="color:var(--blue);font-size:34px;margin:8px 0 14px">${esc(hindiName||originalName)}</h1>${alternateName}<div class="product-meta"><span>${esc(p.id)}</span>${detailLocality}${categoryLink}</div><span class="status-pending" style="margin:14px 0">${referenceOnly?"केवल जिला संदर्भ":"विक्रेता पुष्टि बाकी"}</span><p style="color:var(--muted)">${esc(p.description_hi||p.description||"इस रिकॉर्ड का विवरण उपलब्ध नहीं।")}</p>
 ${descriptionResearchMarkup}
 ${!referenceOnly&&foodCatalogueGroups.has(p.category_group) ? `<section class="notice-panel" data-food-label-status aria-labelledby="food-label-heading">
  <strong id="food-label-heading">पैक की सामग्री, पोषण और एलर्जी</strong>
  <p data-food-label-message>इस कैटलॉग संदर्भ से किसी खास पैक की सामग्री, पोषण या एलर्जी की स्थिति सत्यापित नहीं है। इससे यह नहीं पता चलता कि पैक में कोई एलर्जी वाली सामग्री है या नहीं। खरीदने से पहले उसी पैक का जाँचा हुआ लेबल देखें।</p>
  <button class="secondary-button" type="button" data-action="read-food-label-status">एलर्जी की स्थिति सुनें</button>
 </section>` : ""}
 ${referenceOnly?notice("खरीद, बिक्री और इस संदर्भ से आवेदन उपलब्ध नहीं हैं।"):`${notice("यह खरीदने योग्य listing नहीं है। seller, exact item, origin, अनुपालन, कीमत, stock और delivery की पुष्टि बाकी है।")}
 <details class="accordion" data-stock-arrival-guidance>
  <summary>स्टॉक आने की सूचना</summary>
  <p>अभी इस संदर्भ पर स्टॉक की सूचना माँगने की सुविधा उपलब्ध नहीं है।</p>
  <p>सूचना अलग से माँगनी होगी। खेप पहुँचने, जाँच होने और आपके क्षेत्र में बिक्री के लिए खुलने की पुष्टि ज़रूरी है। ऐसी सूचना अग्रिम बुकिंग, ऑर्डर या भुगतान नहीं है।</p>
 </details>
 <div class="hero-actions"><a class="primary-button" href="#/apply/producer?product_id=${encodeURIComponent(p.id)}">मैं यह उत्पाद बनाता/बनाती हूँ</a><a class="secondary-button" href="#/apply/seller?product_id=${encodeURIComponent(p.id)}">मैं इसे बेचता/बेचती हूँ</a>${richCity?'<a class="primary-button" href="#/commercial-city">वर्तमान सत्यापित उपलब्धता देखें</a><p class="gs-form-note">संदर्भ को अपने आप उपलब्ध SKU या स्टॉक नहीं मानते।</p>':`<button class="primary-button" type="button" data-gs-action="cart-add-reference" data-gs-product-id="${esc(p.id)}">🛒 कार्ट preview में जोड़ें</button><a class="secondary-button" href="#/workspace/customer/cart">कार्ट देखें</a><button class="secondary-button" type="button" data-gs-action="xj-start" data-gs-product-id="${esc(p.id)}">इस संदर्भ से DEMO journey शुरू करें</button>`}</div>`}</div></div>
 <section class="panel provenance-panel" aria-labelledby="provenance-heading" data-product-id="${esc(p.id)}">
  <div class="panel-head"><h3 id="provenance-heading">स्रोत और प्रमाण की पारदर्शिता</h3><span class="pill pending">कैटलॉग स्रोत</span></div>
  <p class="provenance-intro">यह पैनल उपलब्ध catalogue metadata दिखाता है। किसी स्रोत का नाम या URL अपने-आप उत्पाद की वास्तविक उत्पत्ति, वर्तमान उपलब्धता, विक्रेता या प्रमाणित दावे को सिद्ध नहीं करता।</p>
  <div class="provenance-summary" aria-label="स्रोत metadata coverage">
   ${provenanceStats.map(([label,value])=>`<div class="provenance-stat"><small>${esc(label)}</small><b>${esc(value)}</b></div>`).join("")}
  </div>
  <div class="form-grid provenance-grid">
   ${truthRows.map(([label,value])=>`<div class="provenance-field"><small>${esc(label)}</small><b>${esc(value)}</b></div>`).join("")}
   <div class="provenance-field"><small>चित्र प्रस्तुति</small><b>कैटलॉग दृश्य संदर्भ</b></div>
  </div>
  <p class="provenance-image-note">इस उत्पाद की तस्वीर की स्थिति ऊपर देखें। उपलब्ध चित्र कैटलॉग के दृश्य संदर्भ हैं।</p>
  <div class="provenance-links">${sourceLinkMarkup}</div>
 </section>
 <section class="panel provenance-boundary"><h3>क्या अभी सत्यापित नहीं है?</h3><p>वर्तमान विक्रेता, वास्तविक SKU/बैच, उत्पादक का स्थान, origin evidence, लागू खाद्य/उत्पाद अनुपालन, कीमत, stock और delivery coverage की अलग जाँच आवश्यक है। यह catalogue reference बिक्री प्रस्ताव, GI प्रमाणपत्र या seller approval नहीं है।</p></section>
 ${relatedCatalogueReferences([p],S.district)}
 </div>`;
}
function catalogueLoading(){
 return '<p role="status">कैटलॉग खुल रहा है…</p>';
}
function searchPage(r){
 const q=(r.params.get("q")||"").trim(),division=r.params.get("division")||"",districtName=r.params.get("district")||"";
 const divisionKnown=!division||Object.hasOwn(DIV,division);
 const districtKnown=!districtName||S.districts.includes(districtName);
 const invalidDivision=Boolean(division&&!divisionKnown),invalidDistrict=Boolean(districtName&&!districtKnown);
 // Only known catalogue scope is eligible. Never interpret a malformed/stale
 // URL as an all-district or all-division search. Do not render raw URL text.
 let list=invalidDivision||invalidDistrict?[]:productRecords();
 if(division&&divisionKnown)list=list.filter(p=>divFor(p)===division);
 if(districtName&&districtKnown)list=list.filter(p=>p.district===districtName);
 const scopedCount=list.length;
 if(q)list=list.filter(p=>matchesCatalogueQuery(p,q));
 const context=[q?`आपने खोजा: “${esc(q)}”`:"सभी उत्पाद-संदर्भ",division&&divisionKnown?esc(DIV[division].short):"",districtName&&districtKnown?esc(catalogueDistrictLabel(districtName)):""].filter(Boolean).join(" · ");
 const invalidStatus=invalidDivision||invalidDistrict?`<p role="status" data-invalid-search-scope class="locality-coverage-note">${invalidDivision?"यह उत्पाद विभाग उपलब्ध नहीं है। ":""}${invalidDistrict?(S.districts.length?"यह जिला निर्देशिका में नहीं मिला। ":"जिला सूची अभी उपलब्ध नहीं है। "):""}सही विकल्प चुनकर फिर खोजें; इस चयन के परिणाम नहीं दिखाए जाएँगे।</p>`:"";
 const retainedFilters=new URLSearchParams();
 if(division&&divisionKnown)retainedFilters.set("division",division);
 if(districtName&&districtKnown)retainedFilters.set("district",districtName);
 const clearTerm=q&&scopedCount>0&&!list.length&&!invalidDivision&&!invalidDistrict&&retainedFilters.size
  ? `<a class="secondary-button" href="#/search?${esc(retainedFilters.toString())}">खोज शब्द हटाएँ और चुने हुए फ़िल्टर रखें</a>`:"";
 const queryField=`<form id="search-page-form" class="product-toolbar" role="search" aria-label="कैटलॉग में उत्पाद खोजें">
  <input class="field" type="search" name="q" aria-label="कैटलॉग में फिर से खोजें" style="flex:1;min-width:220px" value="${esc(q)}" placeholder="उत्पाद, जिला या स्थानीय नाम">`;
 if(!S.records.length)return `<div class="page-shell"><h1>उत्पाद खोजें</h1>${S.catalogueError?catalogueRecovery("h2"):catalogueLoading()}
  ${queryField}<button class="primary-button" ${division||districtName?"disabled":""}>खोजें</button></form></div>`;
 return `<div class="page-shell">${header("खोज",!invalidDivision&&!invalidDistrict&&!list.length?"कोई उत्पाद-संदर्भ नहीं मिला":"आपकी खोज के नतीजे",context+" · service-only references इस product search में शामिल नहीं हैं.")}
 ${invalidStatus}${queryField}
  <div class="filter-tools">
   <select class="field" name="division" aria-label="उत्पाद विभाग फ़िल्टर">${invalidDivision?'<option value="" disabled selected>सही विभाग चुनें</option>':""}<option value="">सभी विभाग</option>${Object.entries(DIV).map(([id,meta])=>`<option value="${id}" ${division===id?"selected":""}>${esc(meta.short)}</option>`).join("")}</select>
   <select class="field" name="district" aria-label="जिला फ़िल्टर">${invalidDistrict?'<option value="" disabled selected>सही जिला चुनें</option>':""}<option value="">सभी जिले</option>${S.districts.map(d=>`<option value="${esc(d)}" ${districtName===d?"selected":""}>${esc(catalogueDistrictLabel(d))}</option>`).join("")}</select>
  </div>
  <button class="primary-button">खोजें</button>
  <a class="secondary-button" href="#/search">फ़िल्टर साफ़ करें</a>
 </form>
 <div class="result-line"><span>${fmt(list.length)} उत्पाद-संदर्भ मिले</span><span>दिखाए गए परिणाम पृष्ठों में बाँटे गए हैं</span></div><p class="locality-coverage-note">जिला फ़िल्टर केवल जिले के नाम से exact-match वाले रिकॉर्ड दिखाता है। क्षेत्र/क्लस्टर/बहु-स्थान references raw location search से मिलेंगे, लेकिन किसी एक जिले में नहीं जोड़े जाते।</p>
 ${clearTerm}${catalogueResults(list,"search",r.params)}${q?relatedCatalogueReferences(list,districtName||S.district):""}</div>`;
}
// These aliases label existing district keys. They do not assign new locations or coverage.
const districtHindiNames = new Map([
 ["Agar Malwa","आगर मालवा"],
 ["Alirajpur","आलीराजपुर"],
 ["Anuppur","अनूपपुर"],
 ["Ashoknagar","अशोकनगर"],
 ["Balaghat","बालाघाट"],
 ["Barwani","बड़वानी"],
 ["Betul","बैतूल"],
 ["Bhind","भिण्ड"],
 ["Bhopal","भोपाल"],
 ["Burhanpur","बुरहानपुर"],
 ["Chhatarpur","छतरपुर"],
 ["Chhindwara","छिंदवाड़ा"],
 ["Damoh","दमोह"],
 ["Datia","दतिया"],
 ["Dewas","देवास"],
 ["Dhar","धार"],
 ["Dindori","डिंडौरी"],
 ["Guna","गुना"],
 ["Gwalior","ग्वालियर"],
 ["Harda","हरदा"],
 ["Indore","इंदौर"],
 ["Jabalpur","जबलपुर"],
 ["Jhabua","झाबुआ"],
 ["Katni","कटनी"],
 ["Khandwa","खण्डवा"],
 ["Khargone","खरगौन"],
 ["Maihar","मैहर"],
 ["Mandla","मंडला"],
 ["Mandsaur","मंदसौर"],
 ["Mauganj","मऊगंज"],
 ["Morena","मुरैना"],
 ["Narmadapuram","नर्मदापुरम"],
 ["Narsinghpur","नरसिंहपुर"],
 ["Neemuch","नीमच"],
 ["Niwari","निवाड़ी"],
 ["Pandhurna","पांढुर्णा"],
 ["Panna","पन्ना"],
 ["Raisen","रायसेन"],
 ["Rajgarh","राजगढ़"],
 ["Ratlam","रतलाम"],
 ["Rewa","रीवा"],
 ["Sagar","सागर"],
 ["Satna","सतना"],
 ["Sehore","सीहोर"],
 ["Seoni","सिवनी"],
 ["Shahdol","शहडोल"],
 ["Shajapur","शाजापुर"],
 ["Sheopur","श्योपुर"],
 ["Shivpuri","शिवपुरी"],
 ["Sidhi","सीधी"],
 ["Singrauli","सिंगरौली"],
 ["Tikamgarh","टीकमगढ़"],
 ["Ujjain","उज्जैन"],
 ["Umaria","उमरिया"],
 ["Vidisha","विदिशा"],
]);
function catalogueDistrictLabel(district){
 const hindi=districtHindiNames.get(district);
 return hindi?`${hindi} · ${district}`:district;
}
const districtSearchKey = value => hindiSearchKey(value.normalize("NFC")).replace(/[\u200C\u200D]/gu,"").trim().replace(/\s+/gu," ").toLowerCase();

function filterDistrictDirectory(value){
 const query=districtSearchKey(value);
 let matches=0;
 for(const link of $("all-districts").querySelectorAll("[data-directory-district]")){
  const district=link.dataset.directoryDistrict;
  const names=[district,districtHindiNames.get(district)??""];
  link.hidden=!names.some(name=>districtSearchKey(name).includes(query));
  if(!link.hidden)matches++;
 }
 $("district-search-status").textContent=!query||!S.districts.length?"":matches
  ? `${fmt(matches)} जिले मिले।`
  : "कोई जिला नहीं मिला। नाम की वर्तनी जाँचें या खोज साफ़ करें।";
}

function districts(){
 const products=productRecords();
 return `<div class="page-shell">${header("MP DISTRICT DIRECTORY","अपना जिला चुनें","मध्य प्रदेश की 55 जिलों की निर्देशिका। नीचे की संख्या केवल catalogue में जिले के नाम से exact-match वाले रिकॉर्ड हैं, verified sellers नहीं.")}
 <input id="district-search" class="field" type="search" aria-label="जिला का नाम खोजें" placeholder="जैसे उज्जैन, रतलाम, सागर…" style="max-width:420px">
 <button type="button" class="secondary-button" data-action="clear-district-search">खोज साफ़ करें</button>
 ${S.records.length?"":catalogueLoading()}
 <p id="district-search-status" role="status"></p>
 <p class="locality-coverage-note">यह exact-name directory view है। राज्य/क्लस्टर, क्षेत्रीय, बहु-स्थान और पुष्टि लंबित references को किसी एक जिले में नहीं बाँटा गया है। 0 का अर्थ यह नहीं कि उस जिले में उत्पादक या उत्पाद मौजूद नहीं हैं।</p>
 <div class="district-grid" id="all-districts">${S.districts.map(d=>`<a class="district-chip" data-directory-district="${esc(d)}" href="#/district?name=${encodeURIComponent(d)}">${esc(catalogueDistrictLabel(d))}<small>${fmt(products.filter(p=>p.district===d).length)} रिकॉर्ड: जिला नाम का exact match · देखें →</small></a>`).join("")}</div>
 ${notice("जिला directory में किसी नाम का होना active seller, franchise, ODOP coverage, inventory या delivery availability का प्रमाण नहीं है।")}</div>`;
}
function district(r){
 const d=r.params.get("name")||"";
 if(!(S.districts.length?S.districts.includes(d):districtHindiNames.has(d))){
  return `<div class="page-shell">${header("जिला विशेष","जिला निर्देशिका में नहीं मिला","उत्पाद-संदर्भ देखने के लिए मध्य प्रदेश की सूची से जिला चुनें।",nav("districts","जिला सूची खोलें","secondary-button"))}</div>`;
 }
 const list=productRecords().filter(p=>p.district===d);
 return `<div class="page-shell region-${REGION[d]||"other"}">${header("जिला विशेष",esc(catalogueDistrictLabel(d))+" से जुड़े उत्पाद",`${esc(catalogueDistrictLabel(d))} के ${fmt(list.length)} ऐसे catalogue records जिनका district field इस नाम से exact match करता है।`,`<a class="secondary-button" href="#/districts">← सभी जिले</a>`)}
 <div class="region-theme-card region-${REGION[d]||"other"}"><b>📍 ${esc(d)} · ${esc(RNAME[REGION[d]||"other"])}</b><p>जिले के हिसाब से रंग और सजावटी pattern बदलता है। यह सांस्कृतिक प्रेरणा है, प्रामाणिक craft pattern का दावा नहीं।</p><div class="culture-pattern"></div></div>
 <p class="locality-coverage-note">यहाँ केवल exact district-name matches हैं। क्षेत्रीय, क्लस्टर, multi-locality और location-to-confirm references को इस जिले में auto-assign नहीं किया गया है। खाली परिणाम का मतलब स्थानीय उत्पादक/उत्पाद का न होना नहीं है।</p>
 ${catalogueResults(list,"district",r.params)}</div>`;
}
function publicProfileDirectoryPage(kind){
 const producer=kind==="producer";
 const title=producer?"उत्पादक निर्देशिका":"विक्रेता निर्देशिका";
 const scope=producer?"किसान, FPO, SHG, कारीगर, बुनकर और निर्माता":"दुकान, उत्पाद-विक्रेता, निर्माता और अधिकृत वितरण से जुड़े व्यवसाय";
 const route=producer?"producer":"seller";
 const apply=producer?"apply/producer":"apply/seller";
 const other=producer?"sellers":"producers";
 const otherTitle=producer?"विक्रेता निर्देशिका देखें":"उत्पादक निर्देशिका देखें";
 const count=0;
 return `<div class="page-shell gs-public-directory" data-testid="${route}-public-directory" data-directory-state="EMPTY_UNTIL_CONSENTED_VERIFIED_RECORDS">
  ${header(producer?"PRODUCER NETWORK":"SELLER NETWORK",title,scope+" की public profiles तभी दिखाई जाएँगी जब संबंधित व्यक्ति/संस्था स्पष्ट public consent दे और आवश्यक human verification तथा publication review पूरा हो।")}
  <section class="gs-public-directory-intro">
   <div class="gs-public-directory-copy">
    <p class="section-kicker">PUBLIC DIRECTORY · TRUST FIRST</p>
    <h2>${producer?"जो बनाते हैं, उनकी पहचान प्रमाण के साथ।":"जो बेचते हैं, उनकी पहचान और अधिकार की जाँच के बाद।"}</h2>
    <p>यह सार्वजनिक निर्देशिका अभी प्रारंभिक अवस्था में है। वर्तमान public dataset में कोई consented और verified ${producer?"producer":"seller"} profile प्रकाशित नहीं है। इसलिए यहाँ काल्पनिक नाम, sample लोग, नकली rating या verified badge नहीं दिखाए जाते।</p>
    <div class="gs-public-directory-status" role="status">
     <span><b>0</b><small>प्रकाशित verified profiles</small></span>
     <span><b>NOT CONNECTED</b><small>सुरक्षित profile publication service</small></span>
     <span><b>HUMAN REVIEW</b><small>अंतिम verification और publication</small></span>
    </div>
   </div>
   <div class="gs-public-directory-boundary">
    <span class="gs-public-directory-mark" aria-hidden="true">${producer?"🌾":"🏪"}</span>
    <b>अभी कोई public profile उपलब्ध नहीं</b>
    <p>इसका अर्थ यह नहीं कि मध्य प्रदेश में producer या seller नहीं हैं। इसका अर्थ है कि इस frontend में दिखाने योग्य consented, verified और प्रकाशित profile record उपलब्ध नहीं है।</p>
    <a class="primary-button" href="#/${apply}">${producer?"उत्पादक आवेदन शुरू करें":"विक्रेता आवेदन शुरू करें"}</a>
    <a class="secondary-button" href="#/${other}">${otherTitle}</a>
   </div>
  </section>
  <section class="gs-public-profile-process">
   <div class="section-head-row"><div><p class="section-kicker">PROFILE PUBLISHING GATES</p><h2 class="section-title">किसी profile को public कब दिखाया जाएगा?</h2></div></div>
   <div class="gs-public-profile-gates">
    ${[
      ["01","स्वैच्छिक public consent","व्यक्ति/संस्था को अलग से पता हो कि कौन-सी जानकारी सार्वजनिक होगी।"],
      ["02","पहचान और अधिकार की जाँच","आवेदक और प्रतिनिधि के अधिकार की मानवीय समीक्षा।"],
      ["03","काम और स्थान के प्रमाण","उत्पादन/व्यवसाय गतिविधि और locality को उपयुक्त प्रमाण से जाँचना।"],
      ["04","अंतिम public-field review","केवल अनुमत, गैर-संवेदनशील जानकारी प्रकाशित करना; private evidence कभी नहीं।"]
    ].map(item=>`<article class="gs-public-profile-gate"><span>${item[0]}</span><div><b>${item[1]}</b><p>${item[2]}</p></div></article>`).join("")}
   </div>
  </section>
  <div class="notice-panel"><strong>महत्वपूर्ण सीमा:</strong> आवेदन करना, local profile draft सहेजना या catalogue में product reference होना public profile, identity verification, origin approval, seller activation या publication का प्रमाण नहीं है।</div>
  <div class="gs-public-directory-actions"><a class="secondary-button" href="#/verification">सत्यापन प्रक्रिया पढ़ें</a><a class="secondary-button" href="#/join">सभी जुड़ने के विकल्प</a></div>
 </div>`;
}
function producers(){return publicProfileDirectoryPage("producer");}
function sellers(){return publicProfileDirectoryPage("seller");}
function publicProfileDetailPage(kind, profileRef) {
 const producer = kind === "producer";
 const label = producer ? "उत्पादक" : "विक्रेता";
 const directory = producer ? "producers" : "sellers";
 const apply = producer ? "apply/producer" : "apply/seller";
 const testId = producer ? "producer-public-profile-detail" : "seller-public-profile-detail";
 const ref = String(profileRef || "").trim();
 return `<div class="page-shell gs-public-profile-detail" data-testid="${testId}" data-profile-state="NOT_FOUND_OR_NOT_PUBLISHED">
  ${header(producer ? "PRODUCER PROFILE" : "SELLER PROFILE", label + " प्रोफ़ाइल अभी सार्वजनिक नहीं है", "इस reference से जुड़ी कोई consented, verified और प्रकाशित public profile उपलब्ध नहीं है।")}
  <section class="gs-public-directory-boundary" role="status" aria-live="polite">
   <span class="gs-public-directory-mark" aria-hidden="true">${producer ? "🌾" : "🏪"}</span>
   <b>PROFILE_NOT_FOUND_OR_NOT_PUBLISHED</b>
   <p>Reference: <strong>${esc(ref || "NOT_PROVIDED")}</strong></p>
   <p>Private workspace draft, local profile preview या unverified application इस पेज पर प्रदर्शित नहीं किए जाते। Public profile केवल स्पष्ट consent, आवश्यक human verification और publication review के बाद उपलब्ध होगी।</p>
   <div class="gs-public-directory-actions">
    <a class="primary-button" href="#/${directory}">${label} निर्देशिका देखें</a>
    <a class="secondary-button" href="#/${apply}">${label} आवेदन खोलें</a>
   </div>
  </section>
 </div>`;
}
function verification(){return `<div class="page-shell">${header("TRUST AND VERIFICATION","हर उत्पाद की सही पहचान कैसे होगी?","व्यक्ति, उत्पाद, जगह, स्थानीय पहचान और बिक्री की अनुमति अलग-अलग जाँची जाएगी।")}<div class="steps-grid">${[["01","कौन बना रहा है?","व्यक्ति/संगठन की पहचान"],["02","कहाँ काम होता है?","गाँव, शहर या workshop"],["03","क्या काम होता है?","उगाना, बनाना, प्रोसेस, पैक"],["04","उत्पाद कैसा है?","सामग्री, pack, मात्रा, नियम"],["05","तस्वीर किसकी है?","exact product, source और rights"],["06","बेचने की तैयारी?","कीमत, stock और delivery"],["07","किसने जाँचा?","reviewer, प्रमाण और कारण"],["08","कब दोबारा जाँच?","expiry और re-verification"]].map(x=>`<div class="step-card"><span class="step-number">${x[0]}</span><b>${x[1]}</b><p>${x[2]}</p></div>`).join("")}</div>${notice("Seller verified होने से हर SKU verified नहीं होता। Locality या नाम से GI claim नहीं बनता। AI मदद करेगा, consequential approvals जिम्मेदार reviewer करेगा।")}</div>`}
function franchise(){const a=[["01","राज्य स्तर","राज्य समन्वय"],["02","क्षेत्र / डिवीजन","कई जिलों का coordination"],["03","जिला पार्टनर","seller और सेवा नेटवर्क"],["04","तहसील / ब्लॉक","collection और fulfilment"],["05","गाँव / वार्ड / स्टोर","स्थानीय बिक्री और सहायता"],["06","कलेक्शन / डिलीवरी","pickup और last mile"]];return `<div class="page-shell">${header("LOCAL FRANCHISE NETWORK","अपने क्षेत्र में GramSetu का काम सँभालें","फ्रेंचाइज़ मॉडल का आधार असली सेवा, क्षमता और जिम्मेदारी होगी। यह recruitment या downline scheme नहीं है।")}<div class="franchise-hero"><h2>स्थानीय काम · स्पष्ट जिम्मेदारी · सही हिसाब</h2><p>हर क्षेत्र में कौन-सी सेवा होगी, कितनी capacity है और customer support कौन करेगा, यह आवेदन और समीक्षा में तय होगा।</p><div class="hero-actions"><a class="primary-button" href="#/apply/franchise">फ्रेंचाइज़ आवेदन</a><a class="secondary-button" href="#/apply/partner">स्थानीय पार्टनर</a></div></div><div class="territory-grid" style="margin-top:18px">${a.map(x=>`<div class="territory-card"><span class="level">स्तर ${x[0]}</span><h3>${x[1]}</h3><p>${x[2]}</p></div>`).join("")}</div>${notice("Franchise fee, deposit, royalty, commission, exclusivity और income claim अभी तय नहीं। Owner input, unit economics और legal review जरूरी है।")}</div>`}
function workspaces(){
 if(isCityOperationalPublicCandidate()){
  const entries=[["customer","/workspace/customer"],["seller","/workspace/seller"],["franchise","/workspace/franchise"],["distributor","/workspace/distributor/overview"]];
  return `<div class="page-shell">${header("एक मंच · अलग काम","आप कौन-सा काम करना चाहते हैं?","सिर्फ़ जारी किए गए परीक्षण खाते और काल्पनिक सामान।") }<div class="feature-grid">${entries.map(([id,path])=>{const r=ROLES[id]??{icon:"📦",title:"वितरक कार्यक्षेत्र",intro:"परीक्षण आवेदन और आवंटित काम"};return `<a class="feature-card" href="#${path}"><span class="feature-icon">${r.icon}</span><h3>${r.title}</h3><p>${r.intro}</p><span class="pill demo">कार्य खोलें →</span></a>`;}).join("")}</div>${notice("पंजीकृत परीक्षण खाते में साइन इन करें। इस परीक्षण में कोई वास्तविक पैसा नहीं लिया जाता।")}</div>`;
 }
 return `<div class="page-shell">${header("एक मंच · अलग काम","आप कौन-सा काम करना चाहते हैं?","हर भूमिका का अपना dashboard और अंदर के pages होंगे। अभी login के बिना केवल UI preview खुलता है।")}<div class="feature-grid">${Object.entries(ROLES).map(([id,r])=>`<a class="feature-card" href="#/workspace/${id==="ops"&&isHostedCityOperationalMvpEnabled()?"ops/verification":id}"><span class="feature-icon">${r.icon}</span><h3>${r.title}</h3><p>${r.intro}</p><span class="pill demo">डेमो खोलें →</span></a>`).join("")}</div>${isCityTesterBuild()?"":nav("apply/delivery","डिलीवरी पार्टनर पंजीकरण","secondary-button")}${notice("Login अभी जुड़ा नहीं है। ये role screens केवल product UX देखने के लिए हैं।")}</div>`}
function empty(title,desc,icon="📭"){return `<div class="empty-panel"><div class="empty-icon">${icon}</div><b>${title}</b><p>${desc}</p></div>`}
function metric(t,v,d,i="◇"){return `<div class="metric-card"><span class="metric-icon">${i}</span><small>${t}</small><strong>${v}</strong><span>${d}</span></div>`}
function form(kind,title,desc){
 let f="";
 const sel=(label,n,opts)=>`<div class="form-field"><label>${label}</label><select name="${n}" required>${opts.map((x,i)=>`<option ${i===0?"selected":""}>${x}</option>`).join("")}</select></div>`;
 if(kind==="producer")f=sel("आप किस रूप में जुड़ेंगे?","type",["व्यक्तिगत उत्पादक","किसान / पशुपालक","महिला SHG","FPO / सहकारी संस्था","कारीगर / कलाकार","बुनकर","खाद्य निर्माता","छोटा निर्माता / प्रोसेसर","अन्य संगठन"])+sel("मुख्य काम","activity",["उगाना","बनाना","प्रोसेस करना","पैक करना","कारीगरी / बुनाई","बेचना / वितरण"])+sel("Product division","division",["गाँव में उगा या बना","मध्य प्रदेश का स्थानीय खास खाना","कला, हस्तशिल्प और हैंडलूम"])+`<div class="form-field"><label>जिला</label><select name="district">${districtOptions()}</select></div><div class="form-field full"><label>आप क्या बनाते/उगाते हैं?</label><textarea name="description" placeholder="काल्पनिक विवरण लिखें"></textarea></div>`;
 if(kind==="product")f=`<div class="form-field"><label>उत्पाद का नाम</label><input name="name" required placeholder="उदाहरण: स्थानीय मसाला"></div>`+sel("किस विभाग में?","division",["गाँव में उगा या बना","मध्य प्रदेश का स्थानीय खास खाना","कला, हस्तशिल्प और हैंडलूम"])+sel("आपका काम","activity",["उगाना","बनाना","प्रोसेस करना","पैक करना","कारीगरी / बुनाई","बेचना"])+`<div class="form-field"><label>उत्पादन जिला</label><select name="district">${districtOptions()}</select></div><div class="form-field full"><label>उत्पाद विवरण</label><textarea name="description"></textarea></div>`;
 if(kind==="franchise"||kind==="partner")f=sel("आप किस तरह का काम करेंगे?","service",kind==="franchise"?["राज्य संचालन","क्षेत्र / डिवीजन","जिला","तहसील / ब्लॉक","गाँव / वार्ड / स्टोर","कलेक्शन / डिलीवरी"]:["कलेक्शन","स्थानीय स्टोर","पैकिंग / fulfilment","डिलीवरी","ग्राहक सहायता"])+`<div class="form-field"><label>जिला</label><select name="district">${districtOptions()}</select></div>`+sel("आपकी व्यवस्था","capacity",["स्थानीय स्थान / स्टोर","कर्मचारी","वाहन / डिलीवरी","पैकिंग / स्टोरेज","अभी केवल रुचि"])+`<div class="form-field full"><label>सेवा विवरण</label><textarea name="description"></textarea></div>`;
 if(kind==="support")f=sel("विषय","topic",["उत्पाद जानकारी","ऑर्डर / डिलीवरी","उत्पादक आवेदन","फ्रेंचाइज़","तकनीकी समस्या","अन्य"])+`<div class="form-field full"><label>समस्या</label><textarea name="description" required></textarea></div>`;
 return `<form class="form-card" data-demo-form="${kind}"><p class="eyebrow">FORM PREVIEW</p><h3 style="margin:4px 0;color:var(--blue)">${title}</h3><p style="font-size:12px;color:var(--muted)">${desc}</p><div class="form-safety">डेमो सुरक्षा: असली फोन, Aadhaar, बैंक या निजी दस्तावेज़ न भरें। यह form server पर जमा नहीं होता।</div><div class="form-grid">${f}</div><div class="form-actions"><button class="primary-button">डेमो में आगे बढ़ें →</button><button class="secondary-button" type="reset">साफ़ करें</button></div><div class="demo-result" hidden></div></form>`;
}
function workspaceContent(role,sub){
 const no=empty("अभी कोई वास्तविक रिकॉर्ड नहीं","Backend जुड़ने पर असली data आएगा। कोई order, seller, payment या delivery record नहीं बनाया गया है।");
 if(role==="ops"){
  if(sub==="catalogue")return `<div class="dashboard-grid">${metric("Seed records",fmt(S.records.length),"सभी reference, orderable नहीं","▤")}${metric("Product divisions","3","एक shared SKU engine","◫")}${metric("Verified sellers","0","live seller अभी नहीं","✓")}</div><div class="panel"><h3>Data trust states</h3>${["REFERENCE_ONLY","SOURCE_CANDIDATE","CONSENTED_PROFILE","IDENTITY_VERIFIED","ORIGIN_OR_SPECIALITY_VERIFIED","PRODUCT_SUBMITTED","LISTING_APPROVED","ACTIVE_ORDERABLE"].map(x=>`<div class="workspace-row"><b>${x}</b><span>नियम लागू होंगे</span></div>`).join("")}</div>`;
  const titles={verification:"Seller और origin verification",orders:"Order operations",logistics:"Transport और fulfilment",finance:"Billing, payment और settlement",partners:"Partner और franchise",audit:"Audit trail",ai:"AI operations"};
  return `<div class="panel"><div class="panel-head"><h3>${titles[sub]||"Operations"}</h3><span class="pill pending">0 live record</span></div>${no}</div>`;
 }
 if(role==="seller"&&sub==="add-product")return `<div class="panel">${form("product","नया उत्पाद जोड़ें","यह केवल product entry का frontend flow है। Listing server पर नहीं बनेगी।")}</div>`;
 if(role==="producer"&&(sub==="application"||sub==="profile"))return `<div class="panel">${form("producer","उत्पादक आवेदन","व्यक्ति, किसान, SHG, FPO, कारीगर या निर्माता के रूप में जुड़ने का preview।")}</div>`;
 if(role==="customer"&&sub==="support")return `<div class="panel">${form("support","मदद माँगें","यह demo request server पर नहीं जाएगी।")}</div>`;
 if(role==="franchise"&&sub==="application")return `<div class="panel">${form("franchise","फ्रेंचाइज़ आवेदन","क्षेत्र और सेवा मॉडल का preview। कोई fees/ROI claim नहीं।")}</div>`;
 if(role==="partner"&&sub==="coverage")return `<div class="panel"><h3>सेवा क्षेत्र</h3><select class="field" data-action="district" aria-label="सेवा क्षेत्र का जिला चुनें">${districtOptions()}</select>${no}<p class="local-theme-note">District theme बदलना serviceability का प्रमाण नहीं है।</p></div>`;
 if(role==="producer"&&sub==="products"||role==="seller"&&sub==="products")return `<div class="panel"><h3>मेरे उत्पाद</h3>${empty("कोई approved listing नहीं","Seller और product approval के बाद listing बनेगी।","📦")}<a class="primary-button" href="#/workspace/seller/add-product">नया उत्पाद जोड़ें</a></div>`;
 const titleMap={customer:{overview:"मेरी शुरुआत",orders:"मेरे ऑर्डर",cart:"कार्ट preview",wishlist:"मेरी पसंद",addresses:"डिलीवरी पता",support:"मदद"},producer:{overview:"उत्पादक की शुरुआत",orders:"उत्पाद से जुड़े ऑर्डर",settlements:"हिसाब और भुगतान",verification:"जाँच की स्थिति"},seller:{overview:"विक्रेता की शुरुआत",inventory:"स्टॉक और batch",orders:"विक्रेता के ऑर्डर", "service-area":"डिलीवरी क्षेत्र",billing:"बिल और हिसाब"},partner:{overview:"स्थानीय सेवा dashboard",tasks:"मेरे काम",deliveries:"डिलीवरी",settlement:"सेवा का हिसाब",training:"काम सीखें"},franchise:{overview:"क्षेत्रीय संचालन",territories:"सेवा स्तर",operations:"दैनिक संचालन",billing:"फीस और हिसाब",training:"प्रशिक्षण"},ops:{overview:"नियंत्रण कक्ष"}};
 if(role==="franchise"&&sub==="territories")return `<div class="territory-grid">${["राज्य","क्षेत्र/डिवीजन","जिला","तहसील/ब्लॉक","गाँव/वार्ड/स्टोर","कलेक्शन/डिलीवरी"].map((x,i)=>`<div class="territory-card"><span class="level">स्तर ${i+1}</span><h3>${x}</h3><p>क्षमता और क्षेत्र की समीक्षा बाकी।</p></div>`).join("")}</div>`;
 if(role==="partner"&&sub==="training")return `<div class="panel"><h3>सुरक्षित संचालन</h3><div class="process-list">${["सेवा क्षेत्र और क्षमता जाँचें","पार्सल handling निर्देश पढ़ें","हर handover का प्रमाण रखें","ग्राहक सहायता का सही रास्ता अपनाएँ","रसीद और हिसाब record करें"].map(x=>`<div class="process-item"><div><b>${x}</b><p>Training module बाद में जुड़ेगा।</p></div></div>`).join("")}</div></div>`;
 if(role==="ops"&&sub==="ai")return `<div class="panel"><a class="primary-button" href="#/ai">AI सहायता केंद्र खोलें</a></div>`;
 return `<div class="panel"><h3>${titleMap[role]?.[sub]||"Dashboard"}</h3>${no}</div>`;
}
function workspace(r){
 const [, ,role,sub0]=r.path.split("/"),sub=sub0||"overview",m=ROLES[role];if(!m)return notFound();
 const operationalVerification=role==="ops"&&cityOperationalVerificationRoute(r.path);
 const managedCityCustomer=role==="customer"&&["cart","orders"].includes(sub)&&isHostedP0Enabled()&&(isHostedCityOperationalMvpEnabled()||isCityOperationalPublicCandidate());
 const tabs=(operationalVerification?m.tabs.filter(x=>x[0]==="verification"):m.tabs).map(x=>`<a class="${x[0]===sub?"active":""}" aria-current="${x[0]===sub?"page":"false"}" href="#/workspace/${role}/${x[0]}"><span aria-hidden="true">${x[0]==="overview"?"⌂":"•"}</span>${x[1]}</a>`).join("");
 return `<div class="page-shell region-shell region-${theme()}">${header("WORKSPACE / "+role.toUpperCase(),m.title,m.intro,`<a class="secondary-button" href="#/workspaces">भूमिका बदलें</a>`)}
 <div class="workspace-layout"><aside class="workspace-side"><div class="workspace-profile"><span class="workspace-avatar">${m.icon}</span><span><b>${m.title}</b><small>${operationalVerification?"परीक्षण · अधिकृत खाता":managedCityCustomer?"परीक्षण खाता · सर्वर से जुड़ा":"डेमो · login जुड़ा नहीं"}</small></span></div><nav aria-label="${esc(m.title)} के कार्यक्षेत्र">${tabs}</nav><div style="margin-top:12px"><a class="soft-button" style="width:100%" href="#/workspaces">भूमिका बदलें ↗</a></div></aside>
 <section class="workspace-content" aria-label="${esc(m.title)}">
  <div class="workspace-banner"><h2>${m.icon} ${m.title}</h2><p>${m.intro} ${operationalVerification?"अलग काल्पनिक रिकॉर्ड; हर काम की अनुमति सर्वर जाँचेगा।":managedCityCustomer?"परीक्षण खाते से साइन इन करके अपना थैला और ऑर्डर देखें। सर्वर पर केवल काल्पनिक रिकॉर्ड और परीक्षण भुगतान हैं; वास्तविक बिक्री चालू नहीं है।":"यह अभी UI preview है; वास्तविक account और backend workflow बाद में जुड़ेंगे।"}</p><span class="region-tag">📍 ${esc(S.district)} · ${esc(RNAME[theme()]||RNAME.other)}</span></div>
  <div class="region-theme-card region-${theme()}"><b>अपने क्षेत्र का रूप चुनें</b><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px"><select class="field" style="max-width:260px" data-action="district" aria-label="अपने क्षेत्र का जिला चुनें">${districtOptions()}</select><span class="local-theme-note">रंग और pattern बदलेंगे, service availability नहीं।</span></div><div class="culture-pattern" style="margin-top:10px"></div></div>
  <div class="workspace-loading" role="status" aria-live="polite"><span aria-hidden="true">◌</span><span>कार्य क्षेत्र का डेटा तैयार हो रहा है…</span><small>यह पृष्ठ तभी सक्रिय होगा जब catalogue और MP reference data उपलब्ध हों। कोई व्यक्तिगत जानकारी जमा नहीं हो रही है।</small></div>
 </section></div></div>`;
}
function simpleForm(k,title,desc){
 let f="";
 const sel=(label,n,opts)=>`<div class="form-field"><label>${label}</label><select name="${n}" required>${opts.map((x,i)=>`<option ${i===0?"selected":""}>${x}</option>`).join("")}</select></div>`;
 if(k==="producer")f=sel("आप किस रूप में जुड़ेंगे?","type",["व्यक्तिगत उत्पादक","किसान / पशुपालक","महिला SHG","FPO / सहकारी संस्था","कारीगर / कलाकार","बुनकर","खाद्य निर्माता","छोटा निर्माता / प्रोसेसर","अन्य संगठन"])+sel("मुख्य काम","activity",["उगाना","बनाना","प्रोसेस करना","पैक करना","कारीगरी / बुनाई","बेचना / वितरण"])+sel("Product division","division",["गाँव में उगा या बना","मध्य प्रदेश का स्थानीय खास खाना","कला, हस्तशिल्प और हैंडलूम"])+`<div class="form-field"><label>जिला</label><select name="district">${districtOptions()}</select></div><div class="form-field full"><label>आप क्या बनाते/उगाते हैं?</label><textarea name="description" placeholder="काल्पनिक विवरण लिखें"></textarea></div>`;
 if(k==="product")f=`<div class="form-field"><label>उत्पाद का नाम</label><input name="name" required></div>`+sel("किस विभाग में?","division",["गाँव में उगा या बना","मध्य प्रदेश का स्थानीय खास खाना","कला, हस्तशिल्प और हैंडलूम"])+sel("आपका काम","activity",["उगाना","बनाना","प्रोसेस करना","पैक करना","कारीगरी / बुनाई"])+`<div class="form-field"><label>जिला</label><select name="district">${districtOptions()}</select></div><div class="form-field full"><label>उत्पाद विवरण</label><textarea name="description"></textarea></div>`;
 if(k==="partner"||k==="franchise")f=sel("सेवा मॉडल","service",k==="franchise"?["राज्य संचालन","डिवीजन","जिला","तहसील / ब्लॉक","गाँव / वार्ड / स्टोर","कलेक्शन / डिलीवरी"]:["कलेक्शन","स्थानीय स्टोर","पैकिंग / fulfilment","डिलीवरी","ग्राहक सहायता"])+`<div class="form-field"><label>जिला</label><select name="district">${districtOptions()}</select></div>`+sel("आपकी व्यवस्था","capacity",["स्थानीय स्थान","कर्मचारी","वाहन / डिलीवरी","पैकिंग / स्टोरेज","अभी केवल रुचि"]);
 if(k==="support")f=sel("मदद का विषय","topic",["उत्पाद जानकारी","ऑर्डर / डिलीवरी","उत्पादक आवेदन","फ्रेंचाइज़","तकनीकी समस्या","अन्य"])+`<div class="form-field full"><label>समस्या</label><textarea name="description" required></textarea></div>`;
 return `<form class="form-card" data-demo-form="${k}"><p class="eyebrow">FORM PREVIEW</p><h3 style="color:var(--blue)">${title}</h3><p style="font-size:12px;color:var(--muted)">${desc}</p><div class="form-safety">असली फोन, Aadhaar, बैंक या निजी दस्तावेज़ न भरें। यह form server पर जमा नहीं होता।</div><div class="form-grid">${f}</div><div class="form-actions"><button class="primary-button">डेमो में आगे बढ़ें →</button><button class="secondary-button" type="reset">साफ़ करें</button></div><div class="demo-result" hidden></div></form>`;
}
function applyPage(r){
 const k=r.path.split("/")[2]||"producer";
 const cfg={
  producer:isHostedMarketplaceEnabled() ? ["Setu Market का परीक्षण खाता","नमूना खरीदारी या अपनी परीक्षण भूमिका के लिए साइन इन करें।"] :
   ["उत्पादक / निर्माता पंजीकरण","किसान, पशुपालक, SHG, FPO, कारीगर, बुनकर और स्थानीय निर्माता के लिए विस्तृत आवेदन।"],
  seller:["विक्रेता / व्यवसाय पंजीकरण","दुकान, निर्माता, वितरक, reseller और अपने उत्पाद बेचने वाले व्यवसाय के लिए।"],
  partner:["स्थानीय सेवा पार्टनर पंजीकरण","कलेक्शन, स्थानीय स्टोर, packing, fulfilment और क्षेत्रीय सेवाओं के लिए।"],
  delivery:["डिलीवरी पार्टनर पंजीकरण","Rider, bicycle / EV / वाहन और last-mile delivery fleet के लिए।"],
  franchise:["फ्रेंचाइज़ / क्षेत्रीय संचालन आवेदन","क्षेत्र, सेवा मॉडल, टीम, परिसर और क्षमता के प्रस्ताव के लिए।"]
 }[k]||["आवेदन",""];
 if(k==="distributor" && p0IntakeEnabled(r.path))return '<div class="page-shell">'+header("JOIN GRAMSETU","वितरक का परीक्षण आवेदन","पावती और आवंटित काम अपने परीक्षण खाते में देखें।")+'</div>';
 const productId=r.params.get("product_id")||"";
 return `<div class="page-shell">${header("JOIN GRAMSETU",cfg[0],cfg[1])}<div id="gs-registration-public-root" data-registration-type="${esc(k)}" data-product-id="${esc(productId)}"></div></div>`;
}
function joinPage(){
 const cards=[
  ["🌾","उत्पादक / निर्माता","किसान, पशुपालक, SHG, FPO, कारीगर, बुनकर और ग्रामीण इकाइयाँ","apply/producer"],
  ["🏪","विक्रेता / दुकान","अपने उत्पाद, retail, reseller और authorized distribution business","apply/seller"],
  ["🧭","फ्रेंचाइज़ / क्षेत्रीय संचालक","जिला, ब्लॉक, गाँव और क्षेत्रीय संचालन का प्रस्ताव","apply/franchise"],
  ["📦","स्थानीय सेवा पार्टनर","कलेक्शन, स्थानीय स्टोर, पैकिंग और fulfilment सेवाएँ","apply/partner"],
  ["🚚","डिलीवरी पार्टनर","स्वतंत्र rider, bicycle / EV / vehicle fleet और last-mile delivery","apply/delivery"]
 ];
 if(p0IntakeEnabled("/apply/distributor"))cards.push(["📦","वितरक परीक्षण आवेदन","परीक्षण पावती और आवंटित काम","apply/distributor"]);
 return `<div class="page-shell">${header("JOIN GRAMSETU","GramSetu से जुड़ें","अपना काम चुनें। हर आवेदन में भूमिका, संपर्क, कार्यस्थल, क्षमता, प्रमाण-readiness और consent की अलग जाँच होगी। आवेदन से स्वतः approval नहीं मिलता।")}<div class="gs-join-grid">${cards.map(x=>`<a class="gs-join-card" href="#/${x[3]}"><span>${x[0]}</span><h2>${x[1]}</h2><p>${x[2]}</p><b>आवेदन शुरू करें →</b></a>`).join("")}</div><div class="notice-panel"><b>पंजीकरण के चरण:</b> आवेदक → संस्था और संपर्क → स्थल / क्षेत्र → काम और क्षमता → प्रमाण की तैयारी → consent और review। अभी यह सुरक्षित frontend demo है; कोई वास्तविक आवेदन या database write सक्रिय नहीं। कोई fee, income, ROI या territory guarantee नहीं दी जाती।</div><div class="gs-reg-secondary-links"><a href="#/verification">सत्यापन कैसे होगा?</a><a href="#/policies">Privacy और data policy</a><a href="#/help">मदद केंद्र</a></div></div>`;
}
function aiCards(){return [["🔎","हिंदी खोज","स्थानीय नाम और spelling"],["🧾","फॉर्म सहायक","आवेदन को सरल बनाना"],["📚","Catalogue QA","duplicate और missing fields"],["📍","Origin evidence","reviewer को सारांश"],["📦","Demand forecast","वास्तविक order data आने पर"],["🚚","Delivery matching","क्षेत्र और क्षमता"],["💬","Support triage","शिकायत और order summary"],["🛡️","Risk alerts","असामान्य घटना की समीक्षा"],["🎙️","Voice control","browser support पर"]].map(x=>`<div class="ai-tool"><span class="ai-icon">${x[0]}</span><b>${x[1]}</b><p>${x[2]}</p><small>${x[1]==="Voice control"?"Browser सुविधा":"AI backend जुड़ना बाकी"}</small></div>`).join("")}
const voiceTranscriptPrompt = "आप जो बोलेंगे, वह यहाँ दिखाई देगा।";
function aiPage(){return `<div class="page-shell">${header("AI AND VOICE","GramSetu सहायक","बोलकर खोजें, आसान हिंदी में पूछें या लिखकर बताएँ। अभी voice और navigation demo है; AI business backend जुड़ा नहीं।")}<div class="ai-panel"><h2>नमस्ते! क्या ढूँढना है?</h2><p>कहें: “रतलामी सेव दिखाओ”, “उज्जैन के उत्पाद”, “मैं अपना उत्पाद जोड़ना चाहता हूँ”, “फ्रेंचाइज़ समझाओ”।</p><div class="ai-command"><input id="ai-query" placeholder="यहाँ लिखें या माइक दबाकर बोलें…"><button class="primary-button" data-action="ai">पूछें →</button></div><div class="ai-result" id="ai-result">मैं अभी simple demo commands से सही पेज खोल सकता हूँ। AI model आगे जुड़ेगा।</div></div><div class="panel" style="text-align:center"><p class="eyebrow">VOICE CONTROL</p><div class="voice-orb" id="voice-orb">🎙️</div><button class="primary-button" data-action="voice">बोलना शुरू करें</button><p class="local-theme-note">Microphone permission माँगी जाएगी। Voice recognition हर browser में उपलब्ध नहीं होती।</p><div class="voice-transcript" id="voice-transcript">${voiceTranscriptPrompt}</div></div><h2 class="section-title" style="margin-top:25px">AI कहाँ काम आएगा?</h2><div class="ai-tools-grid">${aiCards()}</div>${notice("AI पहचान, origin claim, GI, food compliance, payout, refund या franchise contract को अकेले approve नहीं करेगा।")}</div>`}
function helpPage(){return `<div class="page-shell">${header("HELP CENTRE","आपको किस बात में मदद चाहिए?","आम बोलचाल की हिंदी में सहायता।")}${pickupNoticeEnabled()?nav("notification-privacy","पिकअप सूचना की निजता","secondary-button"):""}${customerDataRequestEnabled()?nav("my-data-requests","मेरे डेटा के अनुरोध","secondary-button")+nav("centre-data-request-help","केंद्र पर डेटा अनुरोध की मदद","secondary-button"):""}<div class="help-grid"><div class="help-card"><h3>🛒 उत्पाद कैसे खोजें?</h3><p>तीन sections में जाएँ या ऊपर search लिखें। माइक से भी खोज सकते हैं।</p></div><div class="help-card"><h3>🌱 उत्पाद कैसे जोड़ें?</h3><p>उत्पादक आवेदन में अपना प्रकार, काम और जिला बताएँ।</p></div><div class="help-card"><h3>🧭 Franchise कैसे लें?</h3><p>पहले सेवा मॉडल और क्षेत्र देखें। फीस बाद में तय होगी।</p></div><div class="help-card"><h3>🎙️ Voice कैसे चलाएँ?</h3><p>बोलकर खोजें दबाएँ और “उज्जैन के खास स्वाद” कहें।</p></div></div><div class="panel"><h3>आम सवाल</h3><details class="accordion"><summary>क्या अभी खरीद सकता हूँ?</summary><p>नहीं। अभी UI preview है। Live seller, stock, price, delivery और payment बाद में जुड़ेंगे।</p></details><details class="accordion"><summary>क्या शहर के उत्पाद भी आएँगे?</summary><p>हाँ। Local Special Foods और Arts/Crafts/Handloom में गाँव, शहर और कस्बे सभी शामिल होंगे।</p></details></div></div>`}
function infoPage(type){if(type==="verification")return verification();if(type==="franchise")return franchise();if(type==="producers")return producers();if(type==="about")return `<div class="page-shell">${header("हमारी सोच","मध्य प्रदेश की पहचान, उत्पादक के साथ","GramSetu गाँव में बने उत्पाद, स्थान-विशेष खाद्य स्वाद और प्रदेश की कला-कारीगरी को ग्राहक से जोड़ेगा।")}<div class="feature-grid"><div class="feature-card"><span class="feature-icon">🌾</span><h3>गाँव की उपज</h3><p>किसान, SHG और छोटे निर्माता।</p></div><div class="feature-card"><span class="feature-icon">🍲</span><h3>स्थानीय स्वाद</h3><p>शहर, कस्बे और गाँव की खासियत।</p></div><div class="feature-card"><span class="feature-icon">🧵</span><h3>कला और शिल्प</h3><p>कारीगर, बुनकर और कलाकार।</p></div></div></div>`;return `<div class="page-shell">${header("TRUST CENTRE","सुरक्षा और नीतियाँ","सहमति, सत्यापन, निजी जानकारी और AI review के नियम।")}<details class="accordion" open><summary>उत्पादक की सहमति</summary><p>Public directory में नाम होने से कोई active seller नहीं बनेगा। सहमति जरूरी है।</p></details><details class="accordion"><summary>उत्पाद और उत्पत्ति</summary><p>Village origin, local speciality और craft claims अलग प्रमाण से जाँचे जाएँगे।</p></details><details class="accordion"><summary>Payment और private data</summary><p>अभी real payment या private document upload नहीं है।</p></details><details class="accordion"><summary>AI और मानव समीक्षा</summary><p>AI सुझाव देगा। पहचान, compliance और financial approval जिम्मेदार reviewer करेगा।</p></details></div>`}
function notFound(){return `<div class="page-shell">${header("पेज नहीं मिला","यह रास्ता अभी उपलब्ध नहीं है","होम पर लौटें या product sections में खोजें।")}<a class="primary-button" href="#/">होम पर जाएँ</a></div>`}
function catalogueRecovery(heading="h1"){
 return `<section class="notice-panel" data-testid="catalogue-recovery-panel" aria-labelledby="catalogue-recovery-title">
  <${heading} id="catalogue-recovery-title">कैटलॉग अभी उपलब्ध नहीं है</${heading}>
  <p role="alert">कैटलॉग लोड नहीं हुआ। कनेक्शन जाँचकर फिर कोशिश करें।</p>
  <div class="hero-actions">
   <button class="primary-button" type="button" data-action="retry-catalogue" ${catalogueRequest?'aria-disabled="true"':""}>फिर से कोशिश करें</button>
   <a class="secondary-button" href="#/help">मदद और जानकारी</a>
  </div>
  <p role="status" data-catalogue-progress>${catalogueRequest?"कैटलॉग फिर से खुल रहा है…":""}</p>
 </section>`;
}
function catalogueRecoveryPage(){return `<div class="page-shell">${catalogueRecovery()}</div>`;}
function render(retainedSplitPanel=null){
 if(easyTaskSpeech)stopPageSpeech();
 const r=route(),p=r.path;let c="";
 if(richCity){
  richCity.prepare(p);
  if(richCity.handles(p)){
   shell('<div class="page-shell"><section data-rich-city-panel aria-live="polite"></section></div>',p);
   void richCity.mount(p,root.querySelector("[data-rich-city-panel]"));window.scrollTo({top:0,behavior:"instant"});return;
  }
 }

 if(isCityTesterBuild() && (
  (p.startsWith("/workspace/") && !/^\/workspace\/(customer|seller|franchise|distributor)(\/|$)/.test(p) && !cityOperationalVerificationRoute(p)) ||
  (p.startsWith("/apply/") && !["/apply/producer","/apply/seller","/apply/franchise","/apply/distributor"].includes(p))
 )){
  shell('<div class="page-shell"><h1>यह कार्यक्षेत्र इस परीक्षण में उपलब्ध नहीं है</h1><a href="#/workspaces">परीक्षण कार्यक्षेत्र देखें</a></div>',p);
  return;
 }
 if(isCityTesterBuild() && cityTesterStaffRoute(p) && !testerStaffSession){
  shell('<div class="page-shell"><h1>परीक्षण कार्यक्षेत्र</h1><p>अपना आवंटित काम देखने के लिए परीक्षण खाते में साइन इन करें।</p><a href="#/apply/producer">परीक्षण खाते में साइन इन करें</a></div>',p);
  if(testerStaffSession===undefined && !testerStaffSessionPending){
   testerStaffSessionPending=true;
   getStagingSession().then(session=>{
    if(testerStaffSession!==undefined)return;
    testerStaffSession=Boolean(session?.user?.id);
    if(testerStaffSession && cityTesterStaffRoute(route().path))render();
   }).catch(()=>{}).finally(()=>{testerStaffSessionPending=false});
  }
  return;
 }
 const guide=homeGuides.find(item=>`/${item.route}`===p);
 if(p==="/easy")c=easyMode(r.params);
 else if(guide)c=readHomeGuide(guide);
 else if(p==="/offers" && offerHubEnabled())c=`<div class="page-shell">${renderOfferHub(false)}</div>`;
 else if(p==="/box-suggestions" && boxSuggestionsEnabled()){
  if(S.catalogueError)c=catalogueRecoveryPage();
  else if(S.records.length)c=renderBoxSuggestions();
  else c='<div class="page-shell"><p role="status">पिकअप सुझाव तैयार हो रहे हैं…</p></div>';
 }
 else if(p==="/pilot-pickup" && pilotPickupEnabled())c=renderPilotPickupAvailability();
 else if(p==="/notification-privacy" && pickupNoticeEnabled())c=renderPickupNotice();
 else if((p==="/my-data-requests" || p==="/centre-data-request-help") && customerDataRequestEnabled())c=renderCustomerDataRequests(p==="/centre-data-request-help");
 else if(S.catalogueError && !S.records.length && p!=="/help" && p!=="/search")c=catalogueRecoveryPage();
 else if(!S.records.length && (p==="/district" || p.startsWith("/browse/") || p.startsWith("/product/")))c=`<div class="page-shell">${catalogueLoading()}</div>`;
 else if(p==="/")c=home();
 else if(p==="/local-discovery" && localDiscoveryEnabled())c=localDiscovery(r);
 else if(p.startsWith("/browse/"))c=browse(r);
 else if(p==="/search")c=searchPage(r);
 else if(p==="/districts")c=districts();
 else if(p==="/district")c=district(r);
 else if(p.startsWith("/product/"))c=product(decodeURIComponent(p.split("/")[2]||""));
 else if(p==="/producers")c=producers();
 else if(p==="/sellers")c=sellers();
 else if(p.startsWith("/producer/"))c=publicProfileDetailPage("producer",decodeURIComponent(p.split("/")[2]||""));
 else if(p.startsWith("/seller/"))c=publicProfileDetailPage("seller",decodeURIComponent(p.split("/")[2]||""));
 else if(p==="/verification")c=verification();
 else if(p==="/franchise")c=franchise();
 else if(p==="/join")c=joinPage();
 else if(p==="/workspaces")c=workspaces();
 else if(p==="/workspace/distributor/overview" && p0IntakeEnabled(p))
  c='<div class="page-shell">'+header("GRAMSETU","वितरक का परीक्षण कार्यक्षेत्र","अपनी आवेदन पावती और आवंटित काम देखें।")+'</div>';
 else if(p.startsWith("/workspace/"))c=workspace(r);
 else if(p.startsWith("/apply/"))c=applyPage(r);
 else if(p==="/ai")c=aiPage();
 else if(p==="/help")c=helpPage();
 else if(p==="/about")c=infoPage("about");
 else if(p==="/policies")c=infoPage("policies");
 else c=notFound();
 shell(c,p);
 const assistedDraft=root.querySelector("[data-public-assisted-request]");
 if(assistedDraft)mountAssistedRequest(assistedDraft,"",{districts:S.districts,initialKind:r.params.get("task")});
 if(p==="/")placeHomeCollections();
 if(richCity){richCity.decoratePublic(p,root);window.scrollTo({top:0,behavior:"instant"});return;}
 if(p==="/local-discovery")mountLocalDiscovery(root.querySelector("[data-local-discovery]"));void renderP0CityCatalogue(p);if(p.startsWith("/apply/") || p==="/workspace/distributor/overview")void renderP0RoleIntake(p);window.scrollTo({top:0,behavior:"instant"});
 if(p==="/notification-privacy")mountPickupNotice(root.querySelector("[data-pickup-notice]"));
 if(p==="/my-data-requests")mountCustomerDataRequests(root.querySelector("[data-customer-data-requests]"));
 if(p==="/pilot-pickup")mountPilotPickupAvailability(root.querySelector("[data-pilot-pickup]"));
 if(offerHubEnabled() && ["/workspace/customer","/workspace/customer/overview"].includes(p)) {
  $("app-main").insertAdjacentHTML("beforeend",renderOfferHub(true));
 }
 if(offerHubEnabled())mountOfferHub(root.querySelector("[data-offer-hub]"));
 if(p==="/box-suggestions")mountBoxSuggestions(root.querySelector("[data-p0-boxes]"));
 if(offerFundingEnabled(p)) {
  $("app-main").insertAdjacentHTML("beforeend",renderOfferFunding(p==="/workspace/seller/billing"));
  mountOfferFunding(root.querySelector("[data-offer-funding]"));
 }
 if(campaignCalendarEnabled(p)) {
  $("app-main").insertAdjacentHTML("beforeend",renderCampaignCalendar());
  mountCampaignCalendar(root.querySelector("[data-campaign-calendar]"));
  mountCampaignOutcomes(root.querySelector("[data-campaign-outcomes]"));
 }
 if(workspaceSuggestionsEnabled(p)) {
  const seller=p==="/workspace/seller/overview";
  $("app-main").insertAdjacentHTML("beforeend",renderWorkspaceSuggestions(seller));
  mountWorkspaceSuggestions(root.querySelector("[data-workspace-suggestions]"),seller);
 }
 if(gaonWalkinEnabled(p)) {
  $("app-main").insertAdjacentHTML("beforeend",renderGaonWalkin(p));
  mountGaonWalkin(root.querySelector("[data-gaon-walkin]"));
 }
 if(splitPickupEnabled(p)) {
  if(retainedSplitPanel){
   $("app-main").append(retainedSplitPanel);
  }else{
   $("app-main").insertAdjacentHTML("beforeend",renderSplitPickup());
   mountSplitPickup(root.querySelector("[data-split-pickup]"));
  }
 }
 if(demandSignalsEnabled(p)) {
  $("app-main").insertAdjacentHTML("beforeend",renderDemandSignals());
  mountDemandSignals(root.querySelector("[data-demand-signals]"));
 }
}
function setDistrict(v){if(!v)return;S.district=v;localStorage.setItem("gs-district",v);render();toast(v+" का visual theme चुना गया। यह delivery availability नहीं है।")}
function stopVoiceSearch(abort = true){
 const attempt=S.voiceAttempt;
 S.voiceAttempt=null;
 $("voice-button")?.classList.remove("is-listening");
 $("voice-orb")?.classList.remove("active");
 if(attempt && $("voice-transcript"))$("voice-transcript").textContent=voiceTranscriptPrompt;
 if(abort)attempt?.recognizer?.abort();
}
async function voice(){
 if(S.voiceAttempt){stopVoiceSearch();return;}
 const Speech=localHindiRecognitionAPI();
 const fallback="डिवाइस पर हिंदी आवाज़ पहचान उपलब्ध नहीं है। लिखकर खोजें।";
 if(!Speech){toast(fallback);return;}
 const attempt={hash:location.hash,recognizer:null};
 S.voiceAttempt=attempt;
 const isCurrent=()=>S.voiceAttempt===attempt && location.hash===attempt.hash;
 try {
  const recognizer=await createLocalHindiRecognition(Speech);
  if(!isCurrent())return;
  if(!recognizer){stopVoiceSearch(false);toast(fallback);return;}
  attempt.recognizer=recognizer;
  recognizer.continuous=false;
  recognizer.interimResults=true;
  $("voice-button")?.classList.add("is-listening");
  $("voice-orb")?.classList.add("active");
  if($("voice-transcript"))$("voice-transcript").textContent="सुन रहा हूँ… बोलिए।";
  recognizer.onresult=event=>{
   if(!isCurrent())return;
   let final="",interim="";
   for(const result of Array.from(event.results).slice(event.resultIndex)){
    if(result.isFinal)final+=result[0].transcript;
    else interim+=result[0].transcript;
   }
   if($("voice-transcript"))$("voice-transcript").textContent=final||interim||"सुन रहा हूँ…";
   if(final.trim())voiceCommand(final.trim());
  };
  recognizer.onerror=()=>{
   if(!isCurrent())return;
   stopVoiceSearch(false);
   toast("आवाज़ पहचान नहीं हुई। लिखकर खोजें।");
  };
  recognizer.onend=()=>{if(isCurrent())stopVoiceSearch(false);};
  recognizer.start();
 } catch {
  if(!isCurrent())return;
  stopVoiceSearch(false);
  toast(fallback);
 }
}
function speakPage(){
 if(easyTaskSpeech)stopPageSpeech();
 const text=$("app-main")?.innerText?.slice(0,3500)||"GramSetu";
 if(!readWithLocalHindiVoice(text))toast("डिवाइस पर हिंदी में पढ़कर सुनाने की सुविधा उपलब्ध नहीं है।");
}
function stopPageSpeech(){
 stopVoiceSearch();
 clearEasyTaskSpeech();
 window.speechSynthesis?.cancel();
}
function clearEasyTaskSpeech(){
 if(!easyTaskSpeech)return;
 const {button,status}=easyTaskSpeech;
 easyTaskSpeech=null;
 button.textContent=easyReadLabel;
 status.textContent="";
}
function speakEasyTask(button,text){
 const status=button.closest("[data-easy-mode]")?.querySelector("[data-easy-readout-status]");
 if(!status)return;
 if(easyTaskSpeech?.button===button){
  stopPageSpeech();
  return;
 }
 const active={button,status};
 easyTaskSpeech=active;
 button.textContent="सुनना रोकें";
 status.textContent="काम का विवरण सुनाया जा रहा है।";
 const unavailable="इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। इस काम का विवरण ऊपर लिखा है।";
 const finish=event=>{
  if(easyTaskSpeech!==active)return;
  clearEasyTaskSpeech();
  if(event?.type==="error")status.textContent=unavailable;
 };
 stopVoiceSearch();
 let started=false;
 try { started=readWithLocalHindiVoice(text,finish); } catch {
  // A failed playback leaves the written task instructions available.
 }
 if(!started){
  clearEasyTaskSpeech();
  status.textContent=unavailable;
 }
}
function voiceCommand(q){
 if(!isCityTesterBuild() && !isHostedMarketplaceEnabled()){
  if(/शिकायत/u.test(q)){go("workspace/customer/support");toast("मदद और शिकायत खोल दी।");return}
  if(/(?:मेरे|मेरा|मेरी|अपना|अपने)\s+(?:ऑर्डर|आर्डर)|(?:ऑर्डर|आर्डर)\s+(?:की स्थिति|कहाँ|दिखा|देख)/u.test(q)){
   go("workspace/customer/orders");toast("मेरे ऑर्डर खोल दिए।");return
  }
  const rent=/किरा(?:या|ए|ये)/u.test(q),repair=/मरम्मत/u.test(q);
  if(rent||repair){
   const task=rent&&repair?"":rent?"rent":"quote";
   go("guides/village-help"+(task?"?task="+task:""));
   toast("गाँव साथी मदद खोली। अपना जिला और ज़रूरत की तारीख चुनें।");
   return
  }
 }
 const t=q.toLowerCase(),cmd=[
 [/फ्रेंचाइज़|फ्रेंचाइजी|franchise/,"franchise"],[/उत्पादक|किसान|एसएचजी|shg|उत्पाद जोड़/,"apply/producer"],[/कारीगर|हैंडलूम|हस्तशिल्प|कला/,"browse/arts-crafts"],[/सेव|नमकीन|खाना|खाद्य|स्वाद|food/,"browse/local-food"],[/गाँव|गांव|खेती|अनाज|grain/,"browse/village-origin"],[/एडमिन|प्रशासन|admin|ऑपरेशन/,"workspace/ops"],[/मदद|सहायता|help/,"help"],[/डैशबोर्ड|कार्य क्षेत्र/,"workspaces"]
 ].find(x=>x[0].test(t));
 if(cmd){go(cmd[1]);toast("आपने कहा: "+q);return}
 if(/उज्जैन|ujjain/.test(t)){go("district?name=Ujjain");return}
 if(/रतलाम|ratlam/.test(t)){go("district?name=Ratlam");return}
 go("search?q="+encodeURIComponent(q));toast("बोलकर खोज: "+q)
}
function showShortcuts(){modal("कीबोर्ड से चलाएँ",["/ या Ctrl+K · Search खोलें","Alt+1 · Home","Alt+2 · गाँव के उत्पाद","Alt+3 · खास स्वाद","Alt+4 · कला और शिल्प","Alt+5 · Dashboard","Tab / Shift+Tab · आगे/पीछे चलें","Enter · Link या button खोलें"].map(x=>`<div class="workspace-row"><b>${esc(x)}</b><span>सहायता</span></div>`).join(""))}
function modal(title,body){$("modal-root").innerHTML=`<div class="modal-backdrop"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">GRAMSETU</p><h2>${esc(title)}</h2></div><button class="modal-close" data-action="close-modal">×</button></div>${body}</section></div>`}
function action(key,el){
 if(key==="voice"){if(easyTaskSpeech)stopPageSpeech();voice();return}
 if(key==="retry-catalogue"){
  const panel=el.closest('[data-testid="catalogue-recovery-panel"]');
  if(!panel){location.reload();return;}
  if(catalogueRequest)return;
  el.setAttribute("aria-disabled","true");
  panel.querySelector("[data-catalogue-progress]").textContent="कैटलॉग फिर से खुल रहा है…";
  loadCatalogue();
  return;
 }
 if(key==="close-modal"){$("modal-root").innerHTML="";return}
 if(key==="read-home-task"){
  const task=homeTasks.find(entry=>entry.id===el.dataset.task);
  if(el.dataset.task&&!task)return;
  const text=(task?[task]:homeTasks).map(entry=>`${entry.label}। ${entry.description}`).join(" ");
  if(task){speakEasyTask(el,text);return}
  stopVoiceSearch();
  if(!readWithLocalHindiVoice(text))toast("इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। लिखित विवरण के लिए आसान मोड खोलें।");
  return
 }
 if(key==="read-food-label-status"){
  const message=el.closest("[data-food-label-status]")?.querySelector("[data-food-label-message]")?.textContent;
  if(message&&!readWithLocalHindiVoice(message))toast("इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। एलर्जी की स्थिति ऊपर लिखी है।");
  return
 }
 if(key==="clear-district-search"){
  const input=$("district-search");
  input.value="";
  filterDistrictDirectory(input.value);
  input.focus();
  return;
 }
 if(key==="district"){setDistrict(el.value);return}
 if(key==="ai"){const q=$("ai-query")?.value.trim();if(!q){toast("पहले लिखें या बोलें।");return}if($("ai-result"))$("ai-result").textContent="आपका सवाल: "+q+"। यह demo assistant अभी page खोज/navigation करता है, business AI backend नहीं।";voiceCommand(q);return}
 if(key==="shortcuts"){showShortcuts();return} if(key==="read-page"){speakPage();return} if(key==="install"){toast("Browser menu से Install app या Add to Home screen चुनें।");return}
}
document.addEventListener("gramsetu:cart-updated",()=>{const count=$("gs-cart-count");if(count)count.textContent=String(cartPreviewCount());});
function init(){
 document.querySelector('.skip-link[href="#app-main"]')?.addEventListener("click",event=>{
  const main=root.querySelector("#app-main");
  if(!main)return;
  event.preventDefault();
  main.focus();
 });
 narrowHomeLayout.addEventListener("change",placeHomeCollections);
 root.addEventListener("click",e=>{const a=e.target.closest("[data-action]");if(a)action(a.dataset.action,a)});
 root.addEventListener("submit",e=>{
  const form=e.target.closest("[data-demo-form]");if(form){e.preventDefault();S.submissions++;const n=[...form.querySelectorAll("input,select,textarea")].filter(x=>x.value).length;const r=form.querySelector(".demo-result");r.hidden=false;r.innerHTML=`<b>✓ Demo preview तैयार।</b><br>${n} field भरे गए। कोई जानकारी server पर नहीं भेजी गई। असली आवेदन के लिए सुरक्षित login/API जुड़ना बाकी है।`;toast("Form demo पूरा हुआ।");return}
  if(e.target.id==="browse-search"){e.preventDefault();const params=new URLSearchParams(route().params);const q=String(new FormData(e.target).get("q")||"").trim();if(q)params.set("q",q);else params.delete("q");params.delete("page");const query=params.toString();go("browse/"+(route().path.split("/")[2]||"village-origin")+(query?"?"+query:""))}
  if(e.target.id==="search-page-form"){e.preventDefault();const invalid=[...e.target.querySelectorAll("select")].find(x=>x.selectedOptions[0]?.disabled);if(invalid){invalid.focus();return;}const params=new URLSearchParams();for(const [key,value] of new FormData(e.target).entries()){const clean=String(value||"").trim();if(clean)params.set(key,clean)}const query=params.toString();go("search"+(query?"?"+query:""))}
 });
 root.addEventListener("change",e=>{
  if(e.target.matches('[data-action="district"]'))setDistrict(e.target.value);
  if(e.target.id==="division-district"){const id=route().path.split("/")[2],u=new URLSearchParams(route().params);if(e.target.value)u.set("district",e.target.value);else u.delete("district");u.delete("page");const query=u.toString();go("browse/"+id+(query?"?"+query:""))}
 });
 root.addEventListener("input",e=>{
  if(e.target.id==="district-search")filterDistrictDirectory(e.target.value);
 });
 $("modal-root").addEventListener("click",e=>{if(e.target.classList.contains("modal-backdrop")||e.target.closest('[data-action="close-modal"]'))$("modal-root").innerHTML=""});
 document.addEventListener("keydown",e=>{
  if(e.key==="Escape")$("modal-root").innerHTML="";
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"||e.key==="/"&&!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName)){e.preventDefault();$("global-search")?.focus()}
  if(e.altKey&&["1","2","3","4","5"].includes(e.key)){e.preventDefault();go(({"1":"","2":"browse/village-origin","3":"browse/local-food","4":"browse/arts-crafts","5":"workspaces"})[e.key])}
 });
 window.addEventListener("hashchange",()=>{
  stopPageSpeech();stopRichRouteFocus();
  render();
  const special=root.querySelector("#easy-task-title, #home-guide-title");
  if(special)special.focus();else if(richCity||route().path==="/search")focusRichRoute();
 });
 window.addEventListener("gramsetu:staging-session-changed",()=>{
  stopPageSpeech();
  if(richCity){richCity.resetIdentity();render();return;}
  if($("voice-transcript"))$("voice-transcript").textContent="";
  const path=route().path;
  if(isCityTesterBuild()){
   testerStaffSession=Boolean(window.__gsStagingUserId);
   if(cityTesterStaffRoute(path))render();
  }
  if(["/notification-privacy","/my-data-requests","/box-suggestions"].includes(path) || demandSignalsEnabled(path) ||
     (path==="/pilot-pickup" && cityStockInterestEnabled()) ||
     offerFundingEnabled(path) || campaignCalendarEnabled(path) || workspaceSuggestionsEnabled(path) || gaonWalkinEnabled(path) || splitPickupEnabled(path) ||
     (offerHubEnabled() && ["/offers","/workspace/customer","/workspace/customer/overview"].includes(path)))render();
 });
 window.addEventListener("pagehide",()=>{stopPageSpeech();stopRichRouteFocus();});
 render();
 root.querySelector("#easy-task-title")?.focus();
 loadCatalogue();
}

let catalogueRequest=null;
let acceptCatalogue;
export const catalogueReady=new Promise(resolve=>{acceptCatalogue=resolve;});

function loadCatalogue(){
 const controller=new AbortController();
 let timer;
 const deadline=new Promise((_,reject)=>{
  timer=setTimeout(()=>{
   reject(new Error("catalogue request timed out"));
   controller.abort();
  },12000);
 });
 const read=fetch("./catalogue-v0.5.json",{cache:"no-cache",signal:controller.signal}).then(response=>{
  if(!response.ok)throw new Error("catalogue "+response.status);
  return response.json();
 });
 catalogueRequest=Promise.race([read,deadline]).finally(()=>clearTimeout(timer)).then(d=>{
  if(!Array.isArray(d.records)||d.records.length!==1197||!Array.isArray(d.categories)||d.categories.length!==16||!Array.isArray(d.district_directory)||d.district_directory.length!==55)throw new Error("catalogue integrity");
  const districts=d.district_directory.map(x=>typeof x==="string"?x:x?.district);
  if(districts.some(name=>typeof name!=="string"||!name.trim())||new Set(districts).size!==55)throw new Error("district integrity");
  S.districts=districts.sort((a,b)=>a.localeCompare(b));S.records=d.records;S.cats=d.categories;
  S.catalogueError=null;
  return d;
 }).catch(err=>{S.catalogueError=err;console.error(err);return null}).finally(()=>{
  catalogueRequest=null;
  // These pages can already be in use while catalogue data loads for other routes.
  const {path,params}=route();
  // Rich commercial private panels are independent of the discovery data.
  // A late catalogue result must not dispose an in-progress identity-bound form.
  if(richCity&&richCity.handles(path))return;
  if((path==="/pilot-pickup" && root.querySelector("[data-pilot-pickup]")) ||
     (path==="/notification-privacy" && root.querySelector("[data-pickup-notice]")) ||
     (path==="/easy" && root.querySelector("[data-easy-mode]")))return;
  const oldMain=root.querySelector("#app-main"),focused=document.activeElement;
  const topSearch=$("global-search");
  const topDraft=topSearch?.value;
  const restoreSearchFocus=(previous,next)=>{
   if(focused!==previous)return;
   next.focus({preventScroll:true});
   next.setSelectionRange(previous.selectionStart,previous.selectionEnd,previous.selectionDirection);
  };
  const catalogueQuerySelector="#search-page-form input[name=q]";
  const oldQueryField=path==="/search"?root.querySelector(catalogueQuerySelector):null;
  const catalogueDraft=oldQueryField?.defaultValue===(params.get("q")||"").trim()?oldQueryField.value:null;
  const oldDistrictSearch=path==="/districts"?$("district-search"):null;
  const districtQuery=oldDistrictSearch?.value;
  const restoreMain=Boolean(oldMain&&focused===oldMain);
  const retrySelector='[data-testid="catalogue-recovery-panel"] [data-action="retry-catalogue"]';
  const restoreRetry=focused?.matches(retrySelector);
  const restoreHeading=Boolean((richCity||path==="/search")&&oldMain&&focused===oldMain.querySelector("h1"));
  // Discovery data can arrive while the independent pickup review is in use.
  const splitPanel=splitPickupEnabled(path)?root.querySelector("[data-split-pickup]"):null;
  const splitFocus=splitPanel?.contains(focused)?focused:null;
  render(splitPanel);
  if(splitFocus?.isConnected)splitFocus.focus({preventScroll:true});
  const nextSearch=$("global-search");
  if(nextSearch && topDraft!==undefined){
   nextSearch.value=topDraft;
   restoreSearchFocus(topSearch,nextSearch);
  }
  const catalogueQuery=catalogueDraft!==null?root.querySelector(catalogueQuerySelector):null;
  if(catalogueQuery){
   catalogueQuery.value=catalogueDraft;
   restoreSearchFocus(oldQueryField,catalogueQuery);
  }
  const districtSearch=oldDistrictSearch?$("district-search"):null;
  if(districtSearch){
   districtSearch.value=districtQuery;
   filterDistrictDirectory(districtQuery);
   restoreSearchFocus(oldDistrictSearch,districtSearch);
  }
  if(restoreMain)root.querySelector("#app-main")?.focus({preventScroll:true});
  else if(restoreRetry){
   const retry=root.querySelector(retrySelector);
   if(retry)retry.focus({preventScroll:true});
   else focusRichRoute();
  } else if(restoreHeading)focusRichRoute();
 }).then(data=>{
  // Initial readiness settles even when retry is still available.
  acceptCatalogue(data);
  if(data)document.dispatchEvent(new CustomEvent("gramsetu:catalogue-ready",{detail:{catalogue:data}}));
 });
}
init();
