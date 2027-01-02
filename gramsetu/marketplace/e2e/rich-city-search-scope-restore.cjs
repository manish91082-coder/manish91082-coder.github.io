// Exact source overlay; never deploys or calls real backends.
'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),origin='https://gs-search-review.invalid',base=origin+'/gramsetu/marketplace/';
const replacements={};
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const marker='<strong data-gs-query-injection>not-markup</strong>';
async function run(browser,width){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let unexpected=0,errors=[],collectionEnabled=false;
await ctx.route('**/*',async route=>{const q=route.request(),u=new URL(q.url());if(u.origin!==origin||u.pathname.startsWith('/api/')){unexpected++;return route.abort();}const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});return route.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:rel==='rich-city-build.js'&&collectionEnabled?String(fs.readFileSync(f)).replace('export const RICH_CITY_COLLECTION_UI_BUILD=null;', 'export const RICH_CITY_COLLECTION_UI_BUILD='+JSON.stringify({version:'GS_RICH_COLLECTION_UI_V1',mode:'test',sourceSha:'a'.repeat(40),origin,routeReviewSha256:'b'.repeat(64),uiReviewSha256:'c'.repeat(64),route:'list_city_commercial_pickup_collection_page'})+';'):(replacements[rel]??fs.readFileSync(f))});});
const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
const detail=await ctx.newPage();
const catalogue=JSON.parse(fs.readFileSync(path.join(root,'catalogue-v0.5.json'),'utf8'));
const examples=[['परीक्षण कपड़ा','Sample cloth <blue>'],['एक नाम','एक नाम'],['','Single name']];
catalogue.records=catalogue.records.map((row,i)=>({...row,name_hi:examples[i]?.[0]??'नमूना',name:examples[i]?.[1]??'Sample'}));
await detail.route('**/catalogue-v0.5.json',route=>route.fulfill({json:catalogue}));
for(const [i,[hindi,original]] of examples.entries()){
 await detail.goto(base+'#/product/'+encodeURIComponent(catalogue.records[i].id));
 await detail.getByRole('heading',{level:1,name:hindi||original,exact:true}).waitFor();
 const label=detail.locator('.product-detail-hero [data-catalogue-original-name]');
 assert.deepEqual(await label.allTextContents(),i===0?['कैटलॉग में मूल नाम: '+original]:[]);
}
await detail.close();
console.log('PASS product detail distinct, duplicate and fallback names',width);
// Product district navigation uses the catalogue's exact raw district key.
const localityPage=await ctx.newPage();
const data=JSON.parse(fs.readFileSync(path.join(root,'catalogue-v0.5.json'),'utf8'));
data.records=data.records.map((row,i)=>({
 id:row.id,name:'Example '+i,name_hi:'नमूना '+i,kind:'product',category_group:'crafts',
 district:i===0||i===1?'Agar Malwa':i===2?'Ujjain / Dewas':'Ujjain',
 source_reference_scope:i===1?'CATEGORY_REFERENCE':'',description:''
}));
await localityPage.route('**/catalogue-v0.5.json',route=>route.fulfill({json:data}));
for(const i of [1,2,0]){
 await localityPage.goto(base+'#/product/'+encodeURIComponent(data.records[i].id));
 await localityPage.getByRole('heading',{level:1,name:'नमूना '+i,exact:true}).waitFor();
 const districtLink=localityPage.locator('.product-detail-hero a[href^="#/district?name="]');
 assert.equal(await districtLink.count(),i===0?1:0,'exact district detail link');
 if(i===0){
  assert.equal(await districtLink.getAttribute('href'),'#/district?name=Agar%20Malwa');
  await districtLink.focus();await localityPage.keyboard.press('Enter');
  await localityPage.getByRole('heading',{name:'आगर मालवा · Agar Malwa से जुड़े उत्पाद'}).waitFor();
  assert.deepEqual(await localityPage.locator('.product-card').evaluateAll(cards=>cards.map(c=>c.dataset.productId)),data.records.slice(0,2).map(r=>r.id));
 }
}
await localityPage.close();console.log('PASS product district keyboard navigation and scope',width);
// Product category navigation follows the same discovery group as the browse page.
const categoryPage=await ctx.newPage();
const categoryData=JSON.parse(fs.readFileSync(path.join(root,'catalogue-v0.5.json'),'utf8'));
categoryData.records=categoryData.records.map((row,i)=>({
 id:row.id,name:'Example '+i,name_hi:'नमूना '+i,kind:'product',district:'Ujjain',
 category_group:i<4?'crafts':i===4?'unlisted':'grains',
 catalogue_category_review_pending:i===2,is_local_speciality:i===3
}));
await categoryPage.route('**/catalogue-v0.5.json',route=>route.fulfill({json:categoryData}));
for(const i of [2,3,4,0]){
 await categoryPage.goto(base+'#/product/'+encodeURIComponent(categoryData.records[i].id));
 await categoryPage.getByRole('heading',{level:1,name:'नमूना '+i,exact:true}).waitFor();
 const link=categoryPage.locator('.product-detail-hero a[href*="?category="]');
 assert.equal(await link.count(),i===0?1:0,'product category link count');
 if(i===0){
  assert.equal(await link.getAttribute('href'),'#/browse/arts-crafts?category=crafts');
  assert.equal(await link.innerText(),'कला और हस्तशिल्प श्रेणी देखें');
  await link.focus();await categoryPage.keyboard.press('Enter');
  await categoryPage.getByRole('heading',{level:2,name:'कला और हस्तशिल्प',exact:true}).waitFor();
  assert.deepEqual(await categoryPage.locator('.product-card').evaluateAll(cards=>cards.map(card=>card.dataset.productId)),categoryData.records.slice(0,2).map(row=>row.id));
 }
}
await categoryPage.close();console.log('PASS product category keyboard navigation, scope and result IDs',width);
// Distinguish visible details links even when two references share a title.
const cardPage=await ctx.newPage();
const cardData=JSON.parse(fs.readFileSync(path.join(root,'catalogue-v0.5.json'),'utf8'));
cardData.records=cardData.records.map((row,i)=>({
 id:row.id,name:'Example '+i,name_hi:i<2?'नमूना कपड़ा':'अन्य नमूना',kind:'product',
 district:'Ujjain',category_group:i<2?'crafts':'grains'
}));
await cardPage.route('**/catalogue-v0.5.json',route=>route.fulfill({json:cardData}));
await cardPage.goto(base+'#/browse/arts-crafts?category=crafts');
await cardPage.locator('.product-card').nth(1).waitFor();
for(const row of cardData.records.slice(0,2)){
 const link=cardPage.getByRole('link',{name:'विवरण देखें → '+row.name_hi+' ('+row.id+')',exact:true});
 assert.equal(await link.count(),1,'named details link for this exact reference');
 assert.equal(await link.innerText(),'विवरण देखें →');
 assert.equal(await link.getAttribute('href'),'#/product/'+encodeURIComponent(row.id));
}
const second=cardData.records[1];
const secondLink=cardPage.getByRole('link',{name:'विवरण देखें → '+second.name_hi+' ('+second.id+')',exact:true});
await secondLink.focus();await cardPage.keyboard.press('Enter');
await cardPage.locator('.product-detail-art[data-product-id="'+second.id+'"]').waitFor();
assert.equal(new URL(cardPage.url()).hash,'#/product/'+encodeURIComponent(second.id));
await cardPage.close();console.log('PASS distinct accessible product reference links and keyboard destination',width);
// Check product information with a buyer's enlarged text setting.
const reflowPage=await ctx.newPage();
const sheet=JSON.parse(fs.readFileSync(path.join(root,'catalogue-v0.5.json'),'utf8'));
const sample=sheet.records[0];
Object.assign(sample,{name:'HandwovenTextile',name_hi:'',description_hi:'हाथ से बुना हुआ नमूना कपड़ा।'});
await reflowPage.route('**/catalogue-v0.5.json',route=>route.fulfill({json:sheet}));
await reflowPage.goto(base+'#/product/'+encodeURIComponent(sample.id));
const heading=reflowPage.getByRole('heading',{level:1,name:sample.name,exact:true});
await heading.waitFor();
for(const scale of [1,2]){
 const metrics=await heading.evaluate((h,scale)=>{
  if(scale===2)h.style.setProperty('font-size',parseFloat(getComputedStyle(h).fontSize)*2+'px','important');
  const range=document.createRange();range.selectNodeContents(h);
  const box=h.getBoundingClientRect();
  const rects=[...range.getClientRects()];
  return {fits:rects.every(r=>r.left>=box.left-1&&r.right<=Math.min(box.right,innerWidth)+1),width:Math.round(box.width),textRight:Math.round(Math.max(...rects.map(r=>r.right))),boxRight:Math.round(box.right)};
 },scale);
 console.log('product title bounds',width,scale,metrics);
 assert(metrics.fits,'complete enlarged product heading fits its column');
}
await reflowPage.close();
const waitReady=async()=>{await page.waitForFunction(()=>document.querySelector('#search-page-form select[name=district]')?.options.length>=55);};
await page.goto(base+'#/search?division=local-food&district=Ujjain');await waitReady();
const count=await page.locator('.product-card').count();assert(count>0);const ids=await page.locator('.product-card').evaluateAll(x=>x.map(y=>y.dataset.productId));assert(ids.length&&new Set(ids).size===ids.length);assert.equal(await page.locator('#search-page-form select[name=district]').inputValue(),'Ujjain');assert.equal(await page.locator('[data-invalid-search-scope]').count(),0);
const clearTerm=page.getByRole('link',{name:'खोज शब्द हटाएँ और चुने हुए फ़िल्टर रखें'});
// Both filters are valid, but this combination has no catalogue products.
const emptyScope='#/search?division=arts-crafts&district=Niwari';
for(const hash of [emptyScope,emptyScope+'&q=fictional-no-match-042']){
 await page.goto(base+hash);await waitReady();
 await page.getByRole('heading',{name:'कोई उत्पाद-संदर्भ नहीं मिला'}).waitFor();
 assert.equal(await page.locator('.product-card').count(),0);
 assert.equal(await clearTerm.count(),0,'empty scope must not offer an ineffective recovery');
 assert.equal(await page.getByRole('link',{name:'फ़िल्टर साफ़ करें'}).getAttribute('href'),'#/search');
}
await page.goto(base+'#/search?division=local-food&district=Ujjain');await waitReady();
const scopedHash='#/search?division=local-food&district=Ujjain';
assert.equal(await clearTerm.count(),0);
await page.goto(base+scopedHash+'&q=fictional-no-match-041&page=7');
await page.getByRole('heading',{name:'कोई उत्पाद-संदर्भ नहीं मिला'}).waitFor();
assert.equal(await clearTerm.getAttribute('href'),scopedHash);
await clearTerm.focus();
await page.keyboard.press('Enter');
await page.waitForURL(url=>url.hash===scopedHash);
assert.deepEqual(await page.locator('.product-card').evaluateAll(cards=>cards.map(card=>card.dataset.productId)),ids);
assert.equal(await page.locator('#search-page-form [name=q]').inputValue(),'');
for(const query of ['district=fictional-absent','division=fictional-absent','q=fictional-no-match-041']){
 await page.goto(base+'#/search?'+query+'&q=fictional-no-match-041');await waitReady();
 assert.equal(await clearTerm.count(),0);
}
console.log('PASS catalogue no-match keyboard recovery retains department and district',width);
await page.goto(base+'#/search?q='+encodeURIComponent('ＭＰ-０００１'));await waitReady();assert.equal(await page.locator('.product-card').count(),1);
for(const [input,id] of [['MP–०००१','MP-0001'],['KBR – ०१ – ००१','KBR-01-001'],['CRAFT-००४०','CRAFT-0040']]){
 await page.goto(base+'#/search?q='+encodeURIComponent(input));await waitReady();
 assert.deepEqual(await page.locator('.product-card').evaluateAll(cards=>cards.map(card=>card.dataset.productId)),[id],input);
}
await page.goto(base+'#/search?district=Ujjain&q='+encodeURIComponent('CRAFT–००४०'));await waitReady();
assert.equal(await page.locator('.product-card').count(),0,'exact SKU must not replace the requested district scope');
await page.goto(base+'#/search?q='+encodeURIComponent('MP–९९९९'));await waitReady();
assert.equal(await page.locator('.product-card').count(),0);
await page.goto(base+'#/search?q='+encodeURIComponent('आगर मालवा संतरा'));await waitReady();assert(await page.locator('.product-card').count()>0);
await page.goto(base+'#/search?district=Alirajpur');await waitReady();
const catalogueIds=()=>page.locator('.product-card').evaluateAll(cards=>cards.map(card=>card.dataset.productId));
const alirajpurIds=await catalogueIds();
assert(alirajpurIds.length>0,'Alirajpur fixtures are present');
const districtFilter=page.locator('#search-page-form select[name=district]');
assert.equal(await districtFilter.locator('option:checked').innerText(),'आलीराजपुर · Alirajpur');
await page.locator('#search-page-form [name=q]').fill('आलीराजपुर');
await page.locator('#search-page-form button').click();
await page.waitForURL(url=>url.hash.includes('q=')&&url.hash.includes('district=Alirajpur'));
await waitReady();
assert.deepEqual(await catalogueIds(),alirajpurIds,'Hindi district name finds the existing scoped products');
await page.reload();await waitReady();
assert.equal(await districtFilter.inputValue(),'Alirajpur');
assert.deepEqual(await catalogueIds(),alirajpurIds);
await page.goto(base+'#/browse/village-origin?district=Agar+Malwa');
const browseDistrict=page.locator('#division-district');
await browseDistrict.locator('option[value="Agar Malwa"]').waitFor({state:'attached'});
assert.equal(await browseDistrict.locator('option:checked').innerText(),'आगर मालवा · Agar Malwa');
await browseDistrict.selectOption({label:'आलीराजपुर · Alirajpur'});
await page.waitForURL(url=>url.hash.includes('district=Alirajpur'));
assert.equal(await browseDistrict.inputValue(),'Alirajpur');

await page.goto(base+'#/search?district='+encodeURIComponent(marker));await waitReady();assert.equal(await page.locator('[data-gs-query-injection]').count(),0);assert.equal(await page.locator('.product-card').count(),0);assert.match(await page.locator('[data-invalid-search-scope]').innerText(),/जिला निर्देशिका में नहीं मिला/);await page.locator('#search-page-form button').click();assert.equal(await page.locator('[data-invalid-search-scope]').count(),1);assert.equal(await page.locator('.product-card').count(),0);await page.locator('#search-page-form select[name=district]').selectOption('Ujjain');await page.locator('#search-page-form button').click();await page.waitForURL(/district=Ujjain/);await page.locator('.product-card').first().waitFor();assert.equal(await page.locator('[data-invalid-search-scope]').count(),0);assert(await page.locator('.product-card').count()>0);
for(const bad of ['invalid','__proto__','constructor','toString']){await page.goto(base+'#/search?division='+encodeURIComponent(bad));await waitReady();assert.equal(await page.locator('.product-card').count(),0,bad);assert.match(await page.locator('[data-invalid-search-scope]').innerText(),/विभाग उपलब्ध नहीं/);assert.equal(await page.locator('[data-rich-city-availability]').count(),0);assert.equal(await page.locator('[aria-labelledby=related-catalogue-title]').count(),0);}
collectionEnabled=true;await page.goto(base+'#/search?division=arts-crafts');await page.reload();await page.locator('[data-rich-city-availability]').waitFor();assert.equal(await page.locator('[data-rich-city-availability] select[name=collection]').inputValue(),'MP_ART_HANDLOOM');await page.goto(base+'#/search?division=constructor');await page.locator('[data-invalid-search-scope]').waitFor();assert.equal(await page.locator('[data-rich-city-availability]').count(),0);for(const route of ['search?district=Ujjain','browse/village-origin?district=Agar+Malwa','browse/village-origin?category=produce']){await page.goto(base+'#/'+route);await page.locator('[data-rich-city-discovery-note]').waitFor();assert(await page.locator('.product-card').count()>0,route);assert.equal(await page.locator('[data-rich-city-availability]').count(),0);assert.equal(await page.locator('[data-invalid-search-scope]').count(),0);assert.equal(await page.locator('[data-city-commercial-buyer]').count(),0);}for(const route of ['search?district='+encodeURIComponent(marker),'browse/village-origin?district=unknown','browse/village-origin?category=local-food','browse/village-origin?category=constructor']){await page.goto(base+'#/'+route);await page.locator('[data-invalid-search-scope]').waitFor();assert.equal(await page.locator('.product-card').count(),0,route);assert.equal(await page.locator('[data-rich-city-availability]').count(),0);assert.equal(await page.locator('[data-gs-query-injection]').count(),0);assert.equal(await page.locator('[data-city-commercial-buyer]').count(),0);}assert.equal(unexpected,0);await page.goto(base+'#/browse/village-origin');await page.locator('#browse-search').waitFor();assert.equal(await page.getByRole('searchbox',{name:'इस विभाग में नाम, उत्पाद या जगह खोजें'}).count(),1);assert.equal(await page.getByRole('button',{name:'इस विभाग में खोजें'}).count(),1);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
await page.goto(base+'#/districts');
const districtSearch=page.getByRole('searchbox',{name:'जिला का नाम खोजें'});
const visibleDistricts=page.locator('[data-directory-district]:visible');
await visibleDistricts.first().waitFor();
const directoryCount=await visibleDistricts.count();
assert(directoryCount>=55);
const districts=await visibleDistricts.evaluateAll(links=>links.map(link=>{
 const key=link.dataset.directoryDistrict;
 const label=link.firstChild.textContent.split(' · ')[0];
 return {key,label,href:link.getAttribute('href')};
}));
assert.equal(districts.length,55);
assert.equal(new Set(districts.map(({key})=>key)).size,55);
for (const {key,label,href} of districts){
 assert.match(label,/^[\p{Script=Devanagari}\s]+$/u,key+' needs a Hindi name');
 assert.equal(href,'#/district?name='+encodeURIComponent(key),label);
 await districtSearch.fill(label);
 assert.equal(await page.locator('[data-directory-district]:visible').evaluateAll(
  (links,district)=>links.some(link=>link.dataset.directoryDistrict===district),key
 ),true,label);
}
await districtSearch.fill('भिण्‍ड');
assert.equal(await page.locator('[data-directory-district="Bhind"]:visible').count(),1);
await districtSearch.fill('');

const districtContrast=await visibleDistricts.first().evaluate(link=>{
 const luminance=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
  .reduce((total,v,i)=>total+v*[0.2126,0.7152,0.0722][i],0);
 const rgb=color=>color.match(/[\d.]+/g).map(Number);
 const card=getComputedStyle(link),background=rgb(card.backgroundColor);
 const body=rgb(getComputedStyle(document.body).backgroundColor);
 const alpha=background[3]??1;
 const backdrop=luminance(background.slice(0,3).map((value,i)=>value*alpha+body[i]*(1-alpha)));
 return [card.color,getComputedStyle(link.querySelector('small')).color].map(color=>{
  const text=luminance(rgb(color));
  return (Math.max(text,backdrop)+0.05)/(Math.min(text,backdrop)+0.05);
 });
});
assert(districtContrast.every(ratio=>ratio>=4.5),'district directory text contrast: '+districtContrast);
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

for(const [input,key,caption] of [
 ['आगर मालवा','Agar Malwa','आगर मालवा'],['भोपाल','Bhopal','भोपाल'],['इंदौर','Indore','इंदौर'],
 ['ग्वालियर','Gwalior','ग्वालियर'],['जबलपुर','Jabalpur','जबलपुर'],['देवास','Dewas','देवास'],
 ['मंदसौर','Mandsaur','मंदसौर'],['नर्मदापुरम','Narmadapuram','नर्मदापुरम'],['मैहर','Maihar','मैहर'],
 ['मऊगंज','Mauganj','मऊगंज'],['पांढुर्णा','Pandhurna','पांढुर्णा'],['INDORE','Indore','इंदौर'],
]){
 await districtSearch.fill(input);
 assert.deepEqual(await visibleDistricts.evaluateAll(links=>links.map(link=>link.dataset.directoryDistrict)),[key],input);
 assert((await visibleDistricts.innerText()).includes(caption),input);
}
await page.getByRole('button',{name:'खोज साफ़ करें'}).click();
assert.equal(await visibleDistricts.count(),directoryCount);
assert.equal(await districtSearch.evaluate(input=>input===document.activeElement),true);
await districtSearch.fill('आगर मालवा');
await visibleDistricts.click();
await page.waitForURL('**/#/district?name=Agar%20Malwa');
await page.reload();
await page.getByRole('heading',{name:'आगर मालवा · Agar Malwa से जुड़े उत्पाद'}).waitFor();
let catalogueRequested,finishCatalogue;
const requested=new Promise(resolve=>{catalogueRequested=resolve;});
const released=new Promise(resolve=>{finishCatalogue=resolve;});
const early=await ctx.newPage();
early.on('pageerror',e=>errors.push(e.message));
await early.route('**/catalogue-v0.5.json',async request=>{
 catalogueRequested();
 await released;
 await request.fallback();
});
const earlyDistrictSearch=early.getByRole('searchbox',{name:'जिला का नाम खोजें'});
try{
 await early.goto(base+'#/districts',{waitUntil:'domcontentloaded'});
 await requested;
 await earlyDistrictSearch.fill('डिंडौरी');
 assert.equal(await early.locator('[data-directory-district]').count(),0);
}finally{finishCatalogue();}
await early.locator('[data-directory-district="Dindori"]').waitFor({state:'attached'});
assert.equal(await earlyDistrictSearch.inputValue(),'डिंडौरी','catalogue hydration keeps the query typed into the loading directory');
assert.equal(await earlyDistrictSearch.evaluate(input=>input===document.activeElement),true);
assert.deepEqual(await early.locator('[data-directory-district]:visible').evaluateAll(links=>links.map(link=>link.dataset.directoryDistrict)),['Dindori']);
for(const key of ['Narsingpur','constructor',marker,'आगर मालवा','']){
 await page.goto(base+'#/district?name='+encodeURIComponent(key));
 await page.getByRole('heading',{name:'जिला निर्देशिका में नहीं मिला'}).waitFor({timeout:2500});
 assert.equal(await page.locator('[data-gs-query-injection],.product-card,.region-theme-card').count(),0);
 assert.equal(await page.getByRole('link',{name:'जिला सूची खोलें'}).getAttribute('href'),'#/districts');
}
await page.getByRole('link',{name:'जिला सूची खोलें'}).click();
await page.locator('[data-directory-district="Narsinghpur"]').click();
await page.getByRole('heading',{name:'नरसिंहपुर · Narsinghpur से जुड़े उत्पाद'}).waitFor();
assert.equal(await page.locator('.product-card').count(),5);

const loadingSearch=await ctx.newPage();
loadingSearch.on('pageerror',e=>errors.push(e.message));
let searchCatalogueRequested,finishSearchCatalogue;
const searchRequested=new Promise(resolve=>{searchCatalogueRequested=resolve;});
const searchReleased=new Promise(resolve=>{finishSearchCatalogue=resolve;});
await loadingSearch.route('**/catalogue-v0.5.json',async request=>{
 searchCatalogueRequested();
 await searchReleased;
 await request.fallback();
});
const draftQuery=loadingSearch.locator('#search-page-form [name=q]');
const typedQuery='एमपी के उत्पाद';
try{
 await loadingSearch.goto(base+'#/search',{waitUntil:'domcontentloaded'});
 await searchRequested;
 await draftQuery.fill(typedQuery);
 assert.equal(await loadingSearch.locator('#search-page-form select[name=district] option[value="Alirajpur"]').count(),0);
}finally{finishSearchCatalogue();}
await loadingSearch.locator('#search-page-form select[name=district] option[value="Alirajpur"]').waitFor({state:'attached'});
assert.equal(await draftQuery.inputValue(),typedQuery,'loading catalogue must preserve the unsubmitted product query');
assert.equal(await draftQuery.evaluate(input=>input===document.activeElement),true);
assert.equal(new URL(loadingSearch.url()).hash,'#/search');
await draftQuery.fill('MP–०००१');
await loadingSearch.locator('#search-page-form button').click();
await loadingSearch.waitForURL(url=>url.hash.startsWith('#/search?q='));
await loadingSearch.getByRole('heading',{name:'आपकी खोज के नतीजे'}).waitFor();
await loadingSearch.getByText(/आपने खोजा: “MP–०००१”/).waitFor();
assert.deepEqual(await loadingSearch.locator('.product-card').evaluateAll(cards=>cards.map(card=>card.dataset.productId)),['MP-0001']);
assert.equal(unexpected,0);assert.deepEqual(errors,[]);await ctx.close();console.log('PASS exact rich guest route search/markup isolation/accessibility',width);}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
