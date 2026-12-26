// Exact pending corrected V8 source, existing signed synthetic native routes.
// Local browser interception only; no real account/host/partner or transport.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{createInterface}=require('node:readline');
const canonical=process.env.GS_REPO_ROOT,root=process.env.GS_MARKET_ROOT;assert(canonical&&root);
const {chromium}=require(path.join(canonical,'gramsetu/marketplace/e2e/node_modules/playwright'));
const sourceSha='9a8b83769c7b2040bcc2af29f41da68c66013416',origin='https://protected.example.invalid',base=origin+'/gramsetu/marketplace/',h=x=>createHash('sha256').update(x).digest('hex');
const lines=createInterface({input:process.stdin,terminal:false})[Symbol.asyncIterator](),read=async()=>{const x=await lines.next();if(x.done)throw Error('fixture ended');return JSON.parse(x.value)},write=x=>process.stdout.write(JSON.stringify(x)+'\n');let queue=Promise.resolve();
const cb=(op,args)=>{const run=queue.then(async()=>{write({op,args});const x=await read();assert.equal(x.op,op);return x});queue=run.catch(()=>{});return run;};
const methods=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment','list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document','issue_my_city_commercial_membership_document','list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review','approve_my_city_commercial_delivery_assignment'];
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
(async()=>{
 const f=await read();assert.equal(f.sourceSha,sourceSha);
 const browser=await chromium.launch({headless:true,executablePath:process.env.GS_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block',acceptDownloads:true});
 let actor=f.actors.APPLICANT,admitted=false,controlled=false,errs=[];
 await context.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  try{
    if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});
    if(u.pathname.startsWith('/api/')){
     const headers=await q.allHeaders();assert.equal(headers.authorization,undefined);assert.equal(headers['x-gramsetu-expected-actor'],actor);
     if(u.pathname.startsWith('/api/gramsetu/ops/artifacts/text/')){const sha=u.pathname.split('/').at(-1),a=await cb('artifact',{actor,sha});return a.status===200?route.fulfill({status:200,contentType:'text/plain; charset=utf-8',body:a.value}):json({error:'CLOSED'},403);}
     assert(u.pathname.startsWith('/api/gramsetu/ops/private/'));const method=u.pathname.split('/').at(-1),payload=JSON.parse(q.postData()||'{}');assert(methods.includes(method));const a=await cb('rpc',{actor,method,payload});return a.status===200?json({value:a.value}):json({error:'CLOSED'},403);
    }
    const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
    if(rel==='rich-city-build.js'){
     const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:controlled?'controlled_review':'full_synthetic',reviewSha256:h('exact local delivery signed fixture'),routes:{guest:[],private:[],operations:controlled?[]:methods,auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=h(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest};
     const artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:h('reviewed synthetic delivery policy bytes'),enrollmentArtifacts:f.enrollmentArtifacts,documentArtifacts:f.documentArtifacts});
     const approval={version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:h('local reviewed delivery UI fixture'),groups:['deliveryRead','deliveryEnrollment','deliveryDocuments','deliveryReview','deliveryApprove'],artifactConfig:{manifestJson:artifact,manifestSha256:h(artifact)}};
     return route.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(admitted?approval:null)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});
    }
    const file=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  }catch(e){errs.push(e.message);return route.abort();}
 });
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errs.push(e.message));const panel=page.locator('[data-rich-city-panel]'),docs=page.locator('[data-city-commercial-membership-documents]');
 const go=async hash=>{await page.goto(base+'#'+hash);await page.reload();},swap=async role=>{actor=f.actors[role];await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));};
 const closed=()=>page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();
 const ready=()=>docs.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।',{exact:true}).waitFor();
 const download=async kind=>{const item=docs.locator('[data-membership-kind='+kind+']'),form=item.locator('form');await form.locator('input[type=checkbox]').check();await form.locator('button').click();const b=item.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'});await b.waitFor();const dPromise=page.waitForEvent('download');await b.click();const d=await dPromise,txt=fs.readFileSync(await d.path(),'utf8');assert(txt.includes('यह सरकारी प्रमाणपत्र, लाइसेंस या डिजिटल हस्ताक्षर नहीं है'));assert(txt.includes('केवल काल्पनिक परीक्षण'));await d.delete();};
 const action=async label=>{const b=panel.getByRole('button',{name:label,exact:true});await b.waitFor().catch(async e=>{console.error('staff action not visible',label,(await panel.innerText()).slice(0,900));throw e});const form=b.locator('xpath=..');await form.locator('input[type=checkbox]').check();await b.click();};
 try{
  await go('/apply/delivery');await closed();admitted=true;controlled=true;await go('/apply/delivery');await closed();controlled=false;
  await go('/apply/delivery');await panel.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor();
  const form=panel.locator('form');for(const [k,v] of Object.entries({public_name:'QA delivery partner',representative_name:'QA synthetic driver',site_name:'QA delivery base',village:'QA village',district:'Ujjain',pincode:'456001'}))await form.locator('[name='+k+']').fill(v);
  await form.locator('input[type=checkbox]').evaluateAll(xs=>xs.forEach(x=>x.click()));await form.getByRole('button',{name:'पुष्टि करके आवेदन भेजें'}).click();await panel.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor();
  await go('/workspace/delivery/overview');await panel.getByText('अपने खाते की आवेदन स्थिति जाँची गई।').waitFor();await panel.getByText('भूमिका की स्वतंत्र मंज़ूरी अभी प्रमाणित नहीं।').waitFor();
  await go('/workspace/delivery/documents');await ready();assert.equal(await docs.locator('[data-membership-kind="ROLE_CARD"] form').count(),0);assert.equal(await docs.locator('[data-membership-kind="MEMBERSHIP_CERTIFICATE"] form').count(),0);await download('AGREEMENT_RECEIPT');
  assert.equal((await cb('fixture',{action:'PREPARE_REVIEW'})).status,200);
  await swap('VERIFIER');await page.setViewportSize({width:1440,height:900});await go('/workspace/verifier/enrollment');await action('स्वतंत्र पुष्टि दर्ज करें');await panel.getByText('स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।',{exact:true}).waitFor();assert.equal(await panel.getByRole('button',{name:'डिलीवरी भूमिका की अलग पुष्टि'}).count(),0);
  await swap('OPS');await go('/workspace/operations/enrollment');await action('लंबित संस्था दर्ज करें');await panel.getByText('परिवहन या अन्य स्वतंत्र जाँच की पुष्टि बाकी।',{exact:true}).waitFor();assert.equal(await panel.getByRole('button',{name:'डिलीवरी भूमिका की अलग पुष्टि'}).count(),0);
  assert.equal((await cb('fixture',{action:'PREPARE_TRANSPORT'})).status,200);
  await go('/workspace/operations/enrollment');await action('डिलीवरी भूमिका की अलग पुष्टि');await page.waitForFunction(()=>{const t=document.querySelector('[data-rich-city-panel]')?.innerText||'';return /डिलीवरी की स्वतंत्र भूमिका वर्तमान में जाँची गई/.test(t)&&!Array.from(document.querySelectorAll('[data-rich-city-panel] button')).some(b=>b.textContent==='डिलीवरी भूमिका की अलग पुष्टि')});
  await swap('APPLICANT');await go('/workspace/delivery/overview');await panel.getByText('स्वतंत्र भूमिका की वर्तमान जाँच सर्वर पर दर्ज है। काम या भुगतान की मंज़ूरी नहीं।').waitFor();
  await page.reload();await panel.getByText('स्वतंत्र भूमिका की वर्तमान जाँच सर्वर पर दर्ज है। काम या भुगतान की मंज़ूरी नहीं।').waitFor();
  await go('/workspace/delivery/documents');await ready();await download('ROLE_CARD');await download('MEMBERSHIP_CERTIFICATE');await go('/workspace/delivery/documents');await ready();assert.equal(await docs.getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),3);
  const card=docs.locator('[data-membership-kind="ROLE_CARD"]');await card.getByRole('button',{name:'दस्तावेज़ खोलें'}).click();const down=card.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'});await down.waitFor();
  assert.equal((await cb('fixture',{action:'REVOKE'})).status,200);let downloaded=false;const onDownload=()=>downloaded=true;page.on('download',onDownload);await down.click();await docs.getByText('दस्तावेज़ की वर्तमान मंज़ूरी नहीं मिली। डाउनलोड नहीं हुआ।').waitFor();page.off('download',onDownload);assert.equal(downloaded,false);
  await page.setViewportSize({width:390,height:900});await go('/workspace/delivery/overview');await panel.getByText('भूमिका की स्वतंत्र मंज़ूरी अभी प्रमाणित नहीं।').waitFor();
  await go('/workspace/delivery/documents');await ready();assert.equal(await docs.locator('[data-membership-kind="ROLE_CARD"]').getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),0);assert.equal(await docs.locator('[data-membership-kind="MEMBERSHIP_CERTIFICATE"]').getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),0);assert.equal(await docs.locator('[data-membership-kind="AGREEMENT_RECEIPT"]').getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),1);
  await swap('OUTSIDER');await go('/workspace/delivery/overview');await panel.getByText('अपने खाते में डिलीवरी आवेदन का रिकॉर्ड नहीं मिला। नया पंजीकरण अभी बंद है।').waitFor();assert.equal(await panel.getByText('मेरा डिलीवरी आवेदन').count(),0);
  await go('/workspace/delivery/documents');await docs.getByText('इस भूमिका का स्वीकृत पंजीकरण अभी नहीं मिला।').waitFor();assert.equal(await docs.getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),0);
  await swap('VERIFIER');await go('/workspace/delivery/documents');await panel.getByText('निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।').waitFor();assert.equal(await docs.getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),0);
  assert.deepEqual(errs,[]);write({op:'done',args:{applicantEnrollment:'PASS',verifierAttest:'PASS',opsBindApprove:'PASS',ownerReloadAndThreeDownloads:'PASS',outsiderWrongRoleRevoked:'PASS',homeDeliveryNotActive:true}});
 }finally{await context.close();await browser.close();}
 process.exit(0);
})().catch(e=>{console.error(e.message);process.exit(1)});
