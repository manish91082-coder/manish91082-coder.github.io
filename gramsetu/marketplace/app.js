const categories = [
 {id:"local-food",title:"स्थानीय मशहूर स्वाद",icon:"🍬",sub:"क्षेत्रीय खाद्य विशेषताएँ"},
 {id:"grains",title:"अनाज एवं मिलेट्स",icon:"🌾",sub:"अनाज, धान और मिलेट्स"},
 {id:"pulses",title:"दालें एवं प्रोटीन",icon:"🫘",sub:"दालें, चना और सत्तू"},
 {id:"flours",title:"आटा एवं मिलिंग",icon:"🥣",sub:"आटा, बेसन और मिक्स"},
 {id:"spices",title:"मसाले एवं तेल",icon:"🌶️",sub:"मसाले और खाद्य तेल"},
 {id:"pantry",title:"गुड़, शहद एवं pantry",icon:"🍯",sub:"अचार, गुड़ और शहद"},
 {id:"produce",title:"फल, सब्ज़ियाँ एवं प्रसंस्करण",icon:"🍊",sub:"ताज़ी और processed उपज"},
 {id:"dairy",title:"दूध एवं डेयरी",icon:"🥛",sub:"डेयरी उत्पाद"},
 {id:"gobar",title:"गोबर आधारित उत्पाद",icon:"🌱",sub:"ग्रामीण जैव-संसाधन"},
 {id:"gomutra",title:"गोमूत्र आधारित कृषि उत्पाद",icon:"🌿",sub:"कृषि-उपयोग संदर्भ"},
 {id:"panchagavya",title:"पंचगव्य एवं पारंपरिक कृषि inputs",icon:"🪴",sub:"प्रमाणन और परीक्षण आवश्यक"},
 {id:"biogas",title:"बायोगैस एवं bio-slurry",icon:"♻️",sub:"ऊर्जा और जैव-संसाधन"},
 {id:"homecare",title:"होम केयर एवं स्वच्छता",icon:"🧼",sub:"घरेलू उपयोग की श्रेणी"},
 {id:"crafts",title:"कला, हस्तशिल्प एवं décor",icon:"🏺",sub:"हस्तनिर्मित कला और शिल्प"},
 {id:"textiles",title:"हैंडलूम एवं वस्त्र",icon:"🧵",sub:"स्थानीय वस्त्र और बुनाई"},
 {id:"women",title:"महिला समूह / SHG से जुड़ें",icon:"👩🏽‍🌾",sub:"उत्पादक नेटवर्क"}
];
const districts = [
 "Agar Malwa","Alirajpur","Anuppur","Ashoknagar","Balaghat","Barwani","Betul","Bhind","Bhopal","Burhanpur","Chhatarpur","Chhindwara","Damoh","Datia","Dewas","Dhar","Dindori","Guna","Gwalior","Harda","Indore","Jabalpur","Jhabua","Katni","Khandwa","Khargone","Maihar","Mandla","Mandsaur","Mauganj","Morena","Narmadapuram","Narsingpur","Neemuch","Niwari","Pandhurna","Panna","Raisen","Rajgarh","Ratlam","Rewa","Sagar","Satna","Sehore","Seoni","Shahdol","Shajapur","Sheopur","Shivpuri","Sidhi","Singrauli","Tikamgarh","Ujjain","Umaria","Vidisha"
];
const products = [
 {id:"MP-0001",name:"Agar Malwa Orange",district:"Agar Malwa",group:"produce",kind:"food",icon:"🍊",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Agar Malwa ODOP source product; lot, grade, origin, current supplier and actual availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0002",name:"Alirajpur Mahua",district:"Alirajpur",group:"produce",kind:"food",icon:"🌼",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Alirajpur ODOP source product; lot, grade, origin, current supplier and actual availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0003",name:"Anuppur Kodu Kutki",district:"Anuppur",group:"grains",kind:"millet",icon:"🌾",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Anuppur ODOP source product; lot, grade, origin, current supplier and actual availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0004",name:"Ashoknagar Chanderi Handloom - artisan collection",district:"Ashoknagar",group:"textiles",kind:"craft",icon:"🧵",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Ashoknagar Chanderi Handloom reference; maker, material, origin and current production proof pending.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0005",name:"Balaghat Chinnor Rice",district:"Balaghat",group:"grains",kind:"grain",icon:"🍚",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Balaghat Chinnor Rice source reference; lot, grade, origin, current supplier and availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0006",name:"Barwani Ginger",district:"Barwani",group:"spices",kind:"spice",icon:"🫚",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Barwani Ginger source reference; lot, grade, origin, current supplier and availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0007",name:"Betul Teak - artisan collection",district:"Betul",group:"crafts",kind:"craft",icon:"🪵",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Betul Teak artisan collection reference; maker, material, origin and current production proof pending.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0008",name:"Bhind Mustard",district:"Bhind",group:"spices",kind:"oilseed",icon:"🌻",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Bhind Mustard source reference; lot, grade, origin, current supplier and availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0009",name:"Bhopal Zari Jardozi - artisan collection",district:"Bhopal",group:"crafts",kind:"craft",icon:"🪡",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Bhopal Zari Jardozi artisan collection reference; maker, material and current production proof pending.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0010",name:"Burhanpur Banana",district:"Burhanpur",group:"produce",kind:"food",icon:"🍌",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Burhanpur Banana source reference; lot, grade, origin, current supplier and availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0011",name:"Chhatarpur Wooden Furniture - artisan collection",district:"Chhatarpur",group:"crafts",kind:"craft",icon:"🪑",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Chhatarpur Wooden Furniture artisan collection reference; maker, material and current production proof pending.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"},
 {id:"MP-0012",name:"Chhindwara Orange",district:"Chhindwara",group:"produce",kind:"food",icon:"🍊",recordType:"MP product / value-add catalogue",status:"Seller onboarding + QC pending",description:"Chhindwara Orange source reference; lot, grade, origin, current supplier and availability need verification.",proof:"District / state product reference",source:"https://invest.mp.gov.in/export-promotion/"}
];
const state={category:"all",district:"all",query:""};
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function initCategories(){
 $("categoryGrid").innerHTML=categories.map(c=>'<button class="category-card" type="button" data-category="'+esc(c.id)+'"><span class="category-icon">'+c.icon+'</span><span><b>'+esc(c.title)+'</b><small>'+esc(c.sub)+'</small></span></button>').join("");
}
function initDistricts(){
 const options=districts.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join("");
 $("districtFilter").insertAdjacentHTML("beforeend",options);
 $("districtJump").insertAdjacentHTML("beforeend",options);
 $("districtCount").textContent=String(districts.length);
}
function filteredProducts(){
 const q=state.query.toLocaleLowerCase("hi");
 return products.filter(p=>{
  const catOk=state.category==="all"||p.group===state.category;
  const districtOk=state.district==="all"||p.district===state.district;
  const textOk=!q||[p.name,p.district,p.id,p.kind,p.description].join(" ").toLocaleLowerCase("hi").includes(q);
  return catOk&&districtOk&&textOk;
 });
}
function renderProducts(){
 const rows=filteredProducts();
 $("resultSummary").textContent=rows.length+" preview records shown · source sample only";
 $("activeFilters").textContent=(state.category==="all"?"सभी श्रेणियाँ":(categories.find(c=>c.id===state.category)?.title||state.category))+" · "+(state.district==="all"?"सभी जिले":state.district)+(state.query?" · “"+state.query+"”":"");
 $("clearFilters").hidden=state.category==="all"&&state.district==="all"&&!state.query;
 if(!rows.length){
  $("productGrid").innerHTML='<div class="empty-state">इस फ़िल्टर में अभी कोई preview record नहीं है। इसका अर्थ यह नहीं कि इस जिले में उत्पादक या उत्पाद उपलब्ध नहीं हैं।</div>';
  return;
 }
 $("productGrid").innerHTML=rows.map(p=>'<article class="product-card"><div class="product-art"><span aria-hidden="true">'+p.icon+'</span><small>स्रोत संदर्भ</small></div><div class="product-body"><div class="product-meta"><span>'+esc(p.id)+'</span><span>'+esc(p.district)+'</span></div><h4>'+esc(p.name)+'</h4><span class="product-status"><i></i>विक्रेता सत्यापन लंबित</span><p>यह एक catalogue discovery reference है। सक्रिय seller listing या current stock नहीं है।</p><div class="product-footer"><span>कीमत / उपलब्धता लंबित</span><button type="button" class="detail-button" data-product="'+esc(p.id)+'">विवरण देखें</button></div></div></article>').join("");
}
function setCategory(id){
 state.category=state.category===id?"all":id;
 document.querySelectorAll(".category-card").forEach(el=>el.classList.toggle("selected",el.dataset.category===state.category));
 renderProducts();
 $("shop").scrollIntoView({behavior:"smooth",block:"start"});
}
function openProduct(id){
 const p=products.find(x=>x.id===id);if(!p)return;
 $("dialogTitle").textContent=p.name;
 $("dialogContent").innerHTML='<div class="dialog-details"><div class="detail-cell"><small>कैटलॉग ID</small><b>'+esc(p.id)+'</b></div><div class="detail-cell"><small>जिला संदर्भ</small><b>'+esc(p.district)+'</b></div><div class="detail-cell"><small>रिकॉर्ड प्रकार</small><b>'+esc(p.recordType)+'</b></div><div class="detail-cell"><small>वर्तमान स्थिति</small><b>'+esc(p.status)+'</b></div><div class="detail-cell"><small>उत्पादक</small><b>सत्यापन लंबित</b></div><div class="detail-cell"><small>कीमत / स्टॉक</small><b>अभी उपलब्ध नहीं</b></div></div><p class="dialog-description">'+esc(p.description)+'</p><p class="dialog-description">स्रोत श्रेणी: '+esc(p.proof)+'. स्रोत: <a href="'+esc(p.source)+'" target="_blank" rel="noopener noreferrer">Invest MP ODOP reference</a>. यह संदर्भ विक्रेता, वास्तविक गाँव, मौजूदा उत्पादन, stock या product-specific GI अधिकार प्रमाणित नहीं करता।</p>';
 $("productDialog").showModal();
}
function onDistrictJump(){
 const d=$("districtJump").value;
 if(!d){$("districtResult").textContent="जिला चुनने पर उपलब्ध कैटलॉग संदर्भ दिखेंगे।";return;}
 state.district=d;$("districtFilter").value=d;renderProducts();
 const matches=products.filter(p=>p.district===d);
 $("districtResult").textContent=matches.length?matches.length+" discovery reference उपलब्ध · seller/stock verification लंबित":"इस sample view में "+d+" का product reference शामिल नहीं है। इसका अर्थ उत्पादक उपलब्ध न होना नहीं है।";
 $("shop").scrollIntoView({behavior:"smooth",block:"start"});
}
function clearFilters(){
 state.category="all";state.district="all";state.query="";
 $("searchInput").value="";$("districtFilter").value="all";$("districtJump").value="";
 document.querySelectorAll(".category-card").forEach(el=>el.classList.remove("selected"));
 $("districtResult").textContent="जिला चुनने पर उपलब्ध कैटलॉग संदर्भ दिखेंगे।";
 renderProducts();
}
function init(){
 initCategories();initDistricts();renderProducts();
 $("categoryGrid").addEventListener("click",e=>{const b=e.target.closest("[data-category]");if(b)setCategory(b.dataset.category);});
 $("productGrid").addEventListener("click",e=>{const b=e.target.closest("[data-product]");if(b)openProduct(b.dataset.product);});
 $("searchInput").addEventListener("input",e=>{state.query=e.target.value.trim();renderProducts();});
 $("districtFilter").addEventListener("change",e=>{state.district=e.target.value;renderProducts();});
 $("districtJump").addEventListener("change",onDistrictJump);
 $("clearFilters").addEventListener("click",clearFilters);
 $("closeDialog").addEventListener("click",()=>$("productDialog").close());
 $("productDialog").addEventListener("click",e=>{if(e.target===$("productDialog"))$("productDialog").close();});
 $("menuToggle").addEventListener("click",()=>{const nav=$("mobileNav");const open=nav.hidden;nav.hidden=!open;$("menuToggle").setAttribute("aria-expanded",String(open));});
 $("mobileNav").addEventListener("click",e=>{if(e.target.closest("a")){$("mobileNav").hidden=true;$("menuToggle").setAttribute("aria-expanded","false");}});
}
init();
