// Exact V4 manifest/role routing mock. Mutations and packet/artifact readers are NOT mounted.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');const root=path.join(__dirname,'..'),origin='https://gs-rich-0212.invalid',base=origin+'/gramsetu/marketplace/';const A='00000001-1111-4111-8111-111111111111',B='00000002-1111-4111-8111-111111111111',D='00000003-1111-4111-8111-111111111111';const E="00000004-1111-4111-8111-111111111111",F="00000005-1111-4111-8111-111111111111";const ops=['list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','list_my_city_commercial_stock_dashboard','read_my_city_commercial_catalogue_context','submit_city_commercial_catalogue_draft','confirm_city_commercial_catalogue_producer','review_city_commercial_catalogue','publish_city_commercial_catalogue','receive_city_commercial_source_inventory','inspect_city_commercial_source_inventory','dispatch_city_inventory_custody','receive_city_inventory_custody'];const sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
async function run(browser,width){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,enabled=false,onlySeller=false,stockResult="empty",releaseStock,markStockStarted;const calls=[];await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const headers=await q.allHeaders();assert.equal(headers.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});assert.equal(u.pathname.startsWith('/api/gramsetu/ops/private/'),true);if(headers['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);const name=u.pathname.split('/').at(-1);calls.push([name,actor]);if(name==='list_my_city_commercial_catalogue_work')return json({value:actor===A?[{draft_id:D,product_name:'QA actor A catalogue record',variant_name:'blue',producer_name:'QA producer',seller_name:'QA seller',pack_quantity:1,pack_unit:'piece',price_minor:1234},{draft_id:E,product_name:'QA actor A producer history',variant_name:'red',producer_name:'QA second producer',seller_name:'QA other seller',pack_quantity:2,pack_unit:'piece',price_minor:4321,producer_confirmed:true},{draft_id:F,product_name:'QA no role association',variant_name:'unknown',producer_name:'QA other',seller_name:'QA other seller',pack_quantity:1,pack_unit:'piece',price_minor:10}].slice(0,onlySeller?1:3):[]});if(name==='read_my_city_commercial_catalogue_permissions'){const {p_draft}=q.postDataJSON();return json({value:p_draft===D?{draft_id:D,is_author:true,can_producer_confirm:false,can_review:false,can_publish:false}:p_draft===E?{draft_id:E,is_author:false,can_producer_confirm:true,can_review:false,can_publish:false}:{draft_id:F,can_review:true,can_publish:false}})};if(name==='read_my_city_commercial_catalogue_context')return json({value:{policy:{policy_id:D},seller_sites:[{location_id:E,location_name:'QA forbidden seller selector'}],sources:[{location_id:E,producer_site_id:F,public_name:'QA forbidden producer selector',site_name:'QA site',district:'Ujjain',activity_types:['MADE']}],families:[{family_id:D,family_name:'QA forbidden family selector'}]}});if(name==='list_my_city_commercial_stock_dashboard'){
  assert.deepEqual(q.postDataJSON(),{p_limit:20});
  if(stockResult==='failed'){
   await new Promise(resolve=>{releaseStock=resolve;markStockStarted();});
   return json({error:'unavailable'},503);
  }
  const lot={lot_id:D,lot_code:'QA-BATCH-01',product_name:'QA assigned lot',sku_code:'QA-SKU',owner_name:'QA owner',location_name:'QA pickup point',view_scope:stockResult==='custody'?'CUSTODY':'OWNER',ownership_model:'ORIGINAL_OWNER',lot_status:'QUARANTINE',sale_scope_status:stockResult==='custody'?'CUSTODY_ONLY_NO_SALE_AUTHORITY':'OFFER_REVIEW_REQUIRED',quantity_received:2,recorded_available_quantity:2,reviewable_available_quantity:0,active_held_quantity:0,expired_unreleased_quantity:0,title_out_quantity:0,expires_on:null};
  const currentLot={...lot,lot_status:'AVAILABLE',sale_scope_status:'CURRENT_OFFER_VERIFIED',reviewable_available_quantity:2};
  if(stockResult==='badExpiry'||stockResult==='validExpiry'){
   const expiry=stockResult==='badExpiry'?'2026-02-30':'2028-02-29';
   return json({value:{mode:'test',actor_id:actor,lots:[{...currentLot,expires_on:expiry},{...currentLot,lot_id:E,lot_code:'QA-BATCH-02'}],dispatch:[],receive:[],history:[]}});
  }
  return json({value:{mode:'test',actor_id:actor,lots:stockResult==='empty'?[]:stockResult==='custody'?[lot,{...lot,lot_id:E,lot_code:'QA-BATCH-02'}]:[lot],dispatch:[],receive:[],history:[]}});
 }throw Error('unadmitted request '+name);}
const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V4',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:ops,auth:['session'],payment:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v4',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},approval=enabled?{version:'GS_RICH_CATALOGUE_STOCK_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'c'.repeat(64),groups:['catalogueRead','stockRead']}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD='+JSON.stringify(approval)+';export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});}const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});const p=await ctx.newPage();await p.goto(base+'#/workspace/seller/products');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);enabled=true;await p.reload();await p.getByText('QA actor A catalogue record · blue').waitFor();assert.equal(await p.locator('[data-city-commercial-catalogue] form').count(),0);await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await p.getByText('QA actor A producer history · red').count(),0);assert.equal(await p.getByText('QA no role association · unknown').count(),0);await p.goto(base+'#/workspace/producer/products');await p.getByText('QA actor A producer history · red').waitFor();await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await p.getByText('QA actor A catalogue record · blue').count(),0);assert.equal(await p.getByText('QA no role association · unknown').count(),0);await p.getByText('उत्पादक की पुष्टि दर्ज। प्रमाण की स्वतंत्र जाँच बाकी।').waitFor();assert.equal(await p.locator('[data-city-commercial-catalogue] form,[data-city-commercial-catalogue] select').count(),0);assert.equal(await p.getByText('QA forbidden seller selector').count(),0);assert.equal(await p.getByText('नया उत्पाद जोड़ने के लिए चालू नीति, अपना सत्यापित स्थान और अधिकृत स्रोत आवश्यक हैं।').count(),0);for(const role of ['verifier/catalogue','ops/catalogue']){await p.goto(base+'#/workspace/'+role);await p.getByText('QA actor A catalogue record · blue').waitFor();await p.getByText('QA actor A producer history · red').waitFor();assert.equal(await p.locator('[data-city-commercial-catalogue] form').count(),0);}onlySeller=true;await p.goto(base+'#/workspace/producer/products');await p.getByText('प्राप्त सीमित सर्वर सूची में इस भूमिका से जुड़ा कोई जाँचा उत्पाद प्रारूप नहीं मिला।').waitFor();assert.equal(await p.getByText('QA actor A catalogue record · blue').count(),0);await p.goto(base+'#/workspace/seller/products');await p.getByText('QA actor A catalogue record · blue').waitFor();await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await p.getByText('QA actor A producer history · red').count(),0);onlySeller=false;await p.goto(base+'#/workspace/seller/products/arbitrary');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();await p.goto(base+'#/workspace/distributor/inventory');await p.getByText('सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।').waitFor();assert.equal(await p.locator('input[name=evidence]').count(),0);
 const lots=p.locator('[data-commercial-stock-section=lots]'),lot=lots.locator('article');
 const stockStatus=p.locator('[data-rich-city-panel]').getByRole('status');
 const refreshButton=p.getByRole('button',{name:'स्टॉक फिर देखें'});
 const refreshStock=()=>refreshButton.click();
 const stockReads=()=>calls.filter(([name])=>name==='list_my_city_commercial_stock_dashboard').length;
 await p.goto(base+'#/workspace/seller/inventory');
 await lots.getByText('इस खाते में कोई अधिकृत स्टॉक बैच नहीं मिला।',{exact:true}).waitFor({timeout:7000});
 await p.locator('[data-commercial-stock-section=dispatch]').getByText('भेजने के लिए कोई अधिकृत काम नहीं मिला।',{exact:true}).waitFor();
 await p.locator('[data-commercial-stock-section=receive]').getByText('प्राप्ति दर्ज करने के लिए कोई अधिकृत काम नहीं मिला।',{exact:true}).waitFor();
 assert.equal(await lot.count(),0);
 stockResult='zero';
 await refreshStock();
 await lot.getByText('इस बैच में बिक्री की जाँच के लिए उपलब्ध मात्रा 0 है।',{exact:true}).waitFor();
 assert.equal(await lot.getByText('जाँच के लिए अलग',{exact:true}).count(),1);
 assert.equal(await lots.getByText('इस खाते में कोई अधिकृत स्टॉक बैच नहीं मिला।',{exact:true}).count(),0);
 stockResult='failed';
 const readsBeforeFailure=stockReads();
 const stockStarted=new Promise(resolve=>{markStockStarted=resolve;});
 try{
  await refreshButton.focus();
  await p.keyboard.press('Enter');
  await stockStatus.filter({hasText:'सर्वर से स्टॉक रिकॉर्ड खुल रहे हैं…'}).waitFor();
  await stockStarted;
  assert.equal(await lots.count(),0);
  assert.equal(await refreshButton.evaluate(button=>document.activeElement===button),true);
  assert.equal(await refreshButton.getAttribute('aria-busy'),'true');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Space');
 }finally{
  releaseStock?.();
 }
 await stockStatus.filter({hasText:'स्टॉक की मौजूदा मात्रा की पुष्टि नहीं हुई।'}).waitFor();
 assert.equal(await stockReads(),readsBeforeFailure+1);
 assert.equal(await refreshButton.evaluate(button=>document.activeElement===button),true);
 assert.equal(await lots.count(),0);
 stockResult='zero';
 await p.keyboard.press('Enter');
 await lot.getByText('इस बैच में बिक्री की जाँच के लिए उपलब्ध मात्रा 0 है।',{exact:true}).waitFor();
 assert.equal(await stockReads(),readsBeforeFailure+2);
 console.log('PASS stock refresh keeps keyboard focus, suppresses duplicate activation and recovers after a failed read',width);
 stockResult='badExpiry';
 await refreshStock();
 const affected=lot.filter({hasText:'QA-BATCH-01'});
 const unrelated=lot.filter({hasText:'QA-BATCH-02'});
 const saleVerified='इस समय सूची और बैच की सर्वर जाँच पास; ऑर्डर पर फिर जाँच होगी';
 await affected.getByText('बैच की समाप्ति तारीख: तारीख की पुष्टि बाकी है।',{exact:true}).waitFor({timeout:4000});
 assert.equal(await affected.getByText(saleVerified,{exact:true}).count(),0);
 assert.equal(await affected.locator('time').count(),0);
 const amount=affected.locator('dt',{hasText:'उपलब्ध बैच की शेष मात्रा'}).locator('xpath=following-sibling::dd[1]');
 assert.equal(await amount.textContent(),'पुष्टि बाकी');
 await unrelated.getByText(saleVerified,{exact:true}).waitFor();
 assert.equal(await unrelated.getByText('बैच की समाप्ति तारीख: दर्ज नहीं है।',{exact:true}).count(),1);
 stockResult='validExpiry';
 await refreshStock();
 await affected.locator('time[datetime="2028-02-29"]').waitFor();
 await affected.getByText(saleVerified,{exact:true}).waitFor();
 assert.equal(await amount.textContent(),'2');
 console.log('PASS stock expiry uncertainty holds the affected lot and recovers on exact fresh data',width);
 stockResult='custody';
 await p.goto(base+'#/workspace/franchise/operations');
 await lot.getByText('केवल माल रखने/सौंपने की जिम्मेदारी — बिक्री का अधिकार नहीं',{exact:true}).last().waitFor();
 assert.equal(await lot.count(),2);
 assert.equal(await lot.getByText('इस बैच में बिक्री की जाँच के लिए उपलब्ध मात्रा 0 है।',{exact:true}).count(),0);
 assert.equal(await p.locator('[data-rich-city-panel] form').count(),0);
 stockResult='empty';
 await refreshStock();
 await lots.getByText('इस खाते में कोई अधिकृत स्टॉक बैच नहीं मिला।',{exact:true}).waitFor();
 assert.equal(await lot.count(),0);
 await p.goto(base+'#/workspace/seller/products');await p.getByText('QA actor A catalogue record · blue').waitFor();actor=B;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await p.getByText('QA actor A catalogue record · blue').count(),0);await p.reload();await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await p.getByText('QA actor A catalogue record · blue').count(),0);assert(calls.some(x=>x[1]===B));assert(calls.every(x=>['list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','list_my_city_commercial_stock_dashboard'].includes(x[0])));await ctx.close();console.log('PASS explicit V4 read-only gates, exact rich routes and old actor private records disposed',width);}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
