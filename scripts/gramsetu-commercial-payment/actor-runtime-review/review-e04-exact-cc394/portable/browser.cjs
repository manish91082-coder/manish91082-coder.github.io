// Exact rich V8 UI, actual independently scoped synthetic signed native RPCs via local pipe.
// No real endpoint, commercial rights, real actor or credential.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{createInterface}=require('node:readline');
const repo=process.env.GS_REPO_ROOT,{chromium}=require(process.env.GS_PLAYWRIGHT_MODULE);
const root=process.env.GS_E04_BROWSER_ROOT,sourceSha='cc3942140b6db5a7e3d21ecbd44c70d0f001161e',origin='https://protected.example.invalid',base=origin+'/gramsetu/marketplace/';
const h=x=>createHash('sha256').update(x).digest('hex'),lines=createInterface({input:process.stdin,terminal:false})[Symbol.asyncIterator]();
const read=async()=>{const x=await lines.next();if(x.done)throw Error('fixture ended');return JSON.parse(x.value)};const write=x=>process.stdout.write(JSON.stringify(x)+'\n');let queue=Promise.resolve();
function cb(args){const run=queue.then(async()=>{write({op:'rpc',args});const x=await read();assert.equal(x.op,'rpc');return x});queue=run.catch(()=>{});return run;}
const operations=['read_my_city_commercial_actor_activations','read_my_city_commercial_catalogue_context','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','submit_city_commercial_catalogue_draft','list_my_city_commercial_stock_dashboard','confirm_city_commercial_catalogue_producer','read_city_commercial_catalogue_review_evidence','review_city_commercial_catalogue','publish_city_commercial_catalogue'];
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
(async()=>{
 const f=await read(),phase=f.phase;assert.equal(f.sourceSha,sourceSha);assert.match(f.bundleSha,/^[a-f0-9]{64}$/);
 const browser=await chromium.launch({headless:true,executablePath:process.env.GS_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:phase==='AUTHOR'?390:1440,height:900},serviceWorkers:'block'});let actor=f.actors.SELLER,admitted=true,controlled=false,errors=[],draft=null,actionEnabled=false;
 await context.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  try{
   if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});
   if(u.pathname.startsWith('/api/')){
    const headers=await q.allHeaders();assert.equal(headers.authorization,undefined);assert.equal(headers['x-gramsetu-expected-actor'],actor);if(u.pathname.startsWith('/api/gramsetu/catalogue-review/')){const kind=u.pathname.split('/').at(-1);assert(['terms','evidence'].includes(kind));const a=await cb({actor,method:'artifact_'+kind,payload:JSON.parse(q.postData()||'{}')});return a.status===200?json(a.value):json({error:'CLOSED'},403);}assert(u.pathname.startsWith('/api/gramsetu/ops/private/'));
    const method=u.pathname.split('/').at(-1),payload=JSON.parse(q.postData()||'{}');assert(operations.includes(method));const a=await cb({actor,method,payload});if(method==='submit_city_commercial_catalogue_draft'&&a.status===200)draft=a.value;return a.status===200?json({value:a.value}):json({error:'CLOSED'},403);
   }
   const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
   if(rel==='rich-city-build.js'){
    const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:controlled?'controlled_review':'full_synthetic',reviewSha256:f.bundleSha,routes:{guest:[],private:[],operations:controlled?[]:operations,auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=h(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest};
    const approval={version:'GS_RICH_CATALOGUE_STOCK_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:f.bundleSha,groups:['catalogueRead','stockRead','sellerDraft']};
    const role={CONSENT:'producer',REVIEW:'verifier',PUBLISH:'operations'}[phase],expected={producer:f.actors.PRODUCER,verifier:f.actors.VERIFIER,operations:f.actors.OPS}[role];const a=role&&actionEnabled?{version:'GS_CATALOGUE_ACTION_REVIEW_V1',mode:'test',sourceSha,routeManifestSha256:digest,origin,reviewSha256:f.bundleSha,actor:expected,role,policy:f.policy,draft:f.draft,manifest:role==='verifier'?f.manifest:null,termsSha:role==='producer'?f.termsSha:null,manifestSha:role==='verifier'?f.manifestSha:null}:null;const action=a?{version:'GS_RICH_CATALOGUE_ACTION_UI_V1',manifestJson:JSON.stringify(a),manifestSha256:h(JSON.stringify(a))}:null;
    return route.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD='+JSON.stringify(admitted?approval:null)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_CATALOGUE_ACTION_UI_BUILD='+JSON.stringify(action)+';'});
   }
   const file=path.join(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  }catch(e){errors.push(e.message);return route.abort();}
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);const panel=page.locator('[data-rich-city-panel]');
 const go=async hash=>{await page.goto(base+'#'+hash);await page.reload()};
 const switchTo=async role=>{actor=f.actors[role];await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')))};
 const ready=()=>panel.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।',{exact:true}).waitFor();
 const closed=()=>page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();
 const product=()=>panel.getByRole('heading',{name:'QA woven item · blue',exact:true});
 try{
  if(phase==='AUTHOR'){
   admitted=false;await go('/workspace/seller/add-product');await closed();admitted=true;controlled=true;await go('/workspace/seller/add-product');await closed();controlled=false;
   await go('/workspace/seller/add-product');const submit=panel.getByRole('button',{name:'उत्पाद प्रारूप भेजें'});await submit.waitFor();const form=panel.locator('form');
   for(const [k,v] of Object.entries({site:f.location,source:f.site,family:f.family,activity:'MADE'}))await form.locator('[name='+k+']').selectOption(v);
   for(const [k,v] of Object.entries({name:'QA woven item',variant:'blue',materials:'QA cotton',quantity:'1',price:'25.00'}))await form.locator('[name='+k+']').fill(v);
   await form.locator('[name=confirm]').check();await submit.click();await product().waitFor();await ready();assert(draft);assert((await panel.innerText()).includes('उत्पादक की पुष्टि बाकी'));
   await switchTo('PRODUCER');await go('/workspace/producer/catalogue');await product().waitFor();await ready();assert((await panel.innerText()).includes('उत्पादक की पुष्टि बाकी'));assert.equal(await panel.getByRole('button',{name:'उत्पादक पुष्टि दर्ज करें'}).count(),0);
   write({op:'result',args:{draft,author:'PASS',producerReadBeforeConsent:'PASS',producerBrowserWriteClosed:true}});
  }else if(['CONSENT','REVIEW','PUBLISH'].includes(phase)){
   const role={CONSENT:'PRODUCER',REVIEW:'VERIFIER',PUBLISH:'OPS'}[phase],route={CONSENT:'/workspace/producer/products',REVIEW:'/workspace/verifier/catalogue',PUBLISH:'/workspace/ops/catalogue'}[phase];await switchTo(role);await go(route);await product().waitFor();await ready();assert.equal(await panel.locator('form').count(),0);actionEnabled=true;await go(route);await product().waitFor();await ready();
   if(phase==='CONSENT'){await panel.getByRole('button',{name:'स्वीकृत आपूर्ति शर्तें पढ़ें'}).click();await panel.getByText(f.termsText,{exact:true}).waitFor();const btn=panel.getByRole('button',{name:'उत्पादक पुष्टि दर्ज करें'});await btn.locator('xpath=ancestor::form').locator('input[type=checkbox]').check();await btn.click();await panel.getByText('उत्पादक की पुष्टि दर्ज। प्रमाण की स्वतंत्र जाँच बाकी।').waitFor();}
   if(phase==='REVIEW'){await panel.getByRole('button',{name:'वास्तविक प्रमाण खोलें'}).click();await panel.getByText('QA synthetic test bytes only, no commercial rights',{exact:true}).waitFor();const btn=panel.getByRole('button',{name:'स्वतंत्र समीक्षा दर्ज करें'});await btn.locator('xpath=ancestor::form').locator('input[type=checkbox]').check();await btn.click();await panel.getByText('स्वतंत्र जाँच पूरी। अलग संचालन मंज़ूरी बाकी।').waitFor();}
   if(phase==='PUBLISH'){const btn=panel.getByRole('button',{name:'संचालन सूची मंज़ूर करें'});await btn.locator('xpath=ancestor::form').locator('input[type=checkbox]').check();await btn.click();await panel.getByText('सूची तैयार है। स्टॉक, मार्ग, ऑफ़र और बिक्री की अलग मंज़ूरी बाकी।').waitFor();}
   await ready();write({op:'result',args:{phase,actualOriginalAction:'PASS',defaultOff:'PASS'}});
  }else{
   for(const [role,url,width] of [['SELLER','seller/products',390],['PRODUCER','producer/products',1440],['VERIFIER','verifier/catalogue',390],['OPS','ops/catalogue',1440]]){
    await switchTo(role);await page.setViewportSize({width,height:900});await go('/workspace/'+url);await product().waitFor();await ready();
    const txt=await panel.innerText();assert(txt.includes('₹25'));assert(txt.includes('सूची तैयार है। स्टॉक, मार्ग, ऑफ़र और बिक्री की अलग मंज़ूरी बाकी।'));assert(txt.includes('QA cotton'));assert(!txt.includes('private/qa/'));
    assert.equal(await panel.locator('form').count(),0);await page.reload();await product().waitFor();await ready();
   }
   await switchTo('SELLER');await go('/workspace/seller/inventory');await panel.getByText('सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।').waitFor();
   const stock=panel.locator('[data-commercial-stock-lot="'+f.lot+'"]');await stock.waitFor();const txt=await stock.innerText();assert(txt.includes('QA woven item'));assert(txt.includes('रिकॉर्ड में शेष (बिक्री का वादा नहीं)'));assert(txt.includes('3'));assert(txt.includes('बिक्री की पुष्टि बाकी'));
   assert.equal(await stock.locator('form').count(),0);await page.reload();await stock.waitFor();
   await switchTo('OUTSIDER');await go('/workspace/seller/catalogue');await page.waitForFunction(()=>{const t=document.querySelector('[data-rich-city-panel]')?.innerText||'';return /निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।/.test(t)}).catch(async e=>{console.error('outsider catalogue text', (await panel.innerText()).slice(0,700));throw e});assert.equal(await product().count(),0);
   await go('/workspace/seller/inventory');await page.waitForFunction(()=>{const t=document.querySelector('[data-rich-city-panel]')?.innerText||'';return /निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।/.test(t)}).catch(async e=>{console.error('outsider stock text',(await panel.innerText()).slice(0,700));throw e});assert.equal(await stock.count(),0);
   write({op:'result',args:{sellerPrice:'PASS',producerVerifierOpsSameBuild:'PASS',sellerAcceptedStock3:'PASS',outsider:'DENIED',separateWriteProfileClosedOnReadback:true}});
  }
  assert.deepEqual(errors,[]);write({op:'done'});
 }finally{await context.close();await browser.close();}
 process.exit(0);
})().catch(e=>{console.error(e.message);process.exit(1)});
