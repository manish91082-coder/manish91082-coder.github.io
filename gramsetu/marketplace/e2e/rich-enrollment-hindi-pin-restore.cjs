// Current-trigger normalized enrollment regression derived from immutable efe6 old/new comparison. No real account/host/database.
const {chromium}=require(process.env.GS_PLAYWRIGHT||'playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),overlay=root,origin='https://gs-rich-enrollment-pin.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=uid(1),B=uid(2),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='efe6b51a88e873f22850d8c5ea19c09c611291ae';
const roles=['PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'],terms='QA independently reviewed terms',privacy='QA independently reviewed privacy',termsSha=sha(terms),privacySha=sha(privacy),pv='GRAMSETU-REGISTRATION-PRIVACY-1.0';const policies=Object.fromEntries(roles.map((role,i)=>[role,{role,policy_id:uid(20+i),terms_version:'T1',privacy_version:pv,terms_sha256:termsSha,privacy_sha256:privacySha}]));
const revisedTerms='QA revised independently reviewed seller terms',revisedTermsSha=sha(revisedTerms),revisedSellerPolicy={...policies.SELLER,policy_id:uid(29),terms_version:'T2',terms_sha256:revisedTermsSha};
const operations=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment'];
const manifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations,auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}}),routeManifestSha256=sha(manifestJson),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:manifestJson,routeManifestSha256};
const textManifest=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:Object.fromEntries([...roles.map(r=>[policies[r].policy_id,{role:r,termsVersion:'T1',privacyVersion:pv,termsSha,privacySha}]),[revisedSellerPolicy.policy_id,{role:'SELLER',termsVersion:'T2',privacyVersion:pv,termsSha:revisedTermsSha,privacySha}]]),documentArtifacts:{}}),approval={version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256,opsUiReviewSha256:'d'.repeat(64),groups:['applicant','deliveryEnrollment'],artifactConfig:{manifestJson:textManifest,manifestSha256:sha(textManifest)}};
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
async function run(browser,width,corrected){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await ctx.newPage();let gate=true,actor=A,hideSeller=false,revisedSeller=false;const rows=[],writes=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(data,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);assert.equal(h['x-gramsetu-expected-actor'],actor);assert.equal(q.method(),'POST');const args=q.postDataJSON(),method=u.pathname.split('/').at(-1);if(u.pathname.startsWith('/api/gramsetu/ops/artifacts/text/')){assert.deepEqual(args,{});assert([termsSha,privacySha,revisedTermsSha].includes(method));return r.fulfill({status:200,contentType:'text/plain',body:method===termsSha?terms:method===revisedTermsSha?revisedTerms:privacy});}assert(u.pathname.startsWith('/api/gramsetu/ops/private/'));assert(operations.includes(method));if(method==='read_city_commercial_enrollment_policy')return json({value:args.p_role==='SELLER'&&revisedSeller?revisedSellerPolicy:policies[args.p_role]||null});if(method==='read_my_city_commercial_enrollments')return json({value:actor===A?rows.filter(row=>!hideSeller||row.role!=='SELLER').map(row=>revisedSeller&&row.role==='SELLER'?{...row,policy_current:false}:row):[]});if(method==='read_my_city_commercial_actor_activations'||method==='read_my_city_commercial_delivery_status')return json({value:[]});if(method.startsWith('submit_')){assert(corrected);const role=method==='submit_city_commercial_delivery_enrollment'?'DELIVERY':args.p_role;assert(roles.includes(role));assert.equal(args.p_payload.operating_site.pincode,'456001');if(role==='SELLER')assert.equal(args.p_payload.operating_site.site_name,'QA revised site');assert.equal(args.p_policy_id,policies[role].policy_id);assert.equal(args.p_terms_sha256,termsSha);assert.equal(args.p_privacy_sha256,privacySha);assert.equal(args.p_confirmed,true);assert.deepEqual(args.p_consent,{privacy_notice_version:pv,application_processing:true,accuracy_declaration:true,approval_boundary_acknowledged:true});assert(!rows.some(e=>e.role===role));assert.doesNotMatch(JSON.stringify(args),/"(?:contact_phone|whatsapp_phone|contact_email|preferred_contact|contact_followup_optional)"/);writes.push({role,method,pin:args.p_payload.operating_site.pincode});const id=uid(30+rows.length);rows.push({role,enrollment_id:id,policy_id:policies[role].policy_id,policy_current:true,intake_status:'SUBMITTED',organisation_id:null});
  if(role==='SELLER')return json({error:'synthetic acknowledgement unavailable'},503);
  return json({value:id});}throw Error('unexpected method '+method);}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js')return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(build)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(gate?approval:null)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});
 const f=corrected&&rel==='city-commercial-enrollment.js'?path.join(overlay,rel):path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(![root,overlay].some(x=>f.startsWith(x+path.sep))||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 for(const role of corrected?roles:['SELLER']){await page.goto(base+'#/apply/'+role.toLowerCase());const panel=page.locator('[data-city-commercial-enrollment='+role+']');await panel.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor({timeout:10000});const form=panel.locator('form');
 await form.getByText('यह सहमति आवेदन पर कार्रवाई के लिए है। कॉल या संदेश के लिए अलग सहमति चाहिए।',{exact:true}).waitFor({timeout:5000});
 assert.equal(await form.locator('[name=contact_phone],[name=whatsapp_phone],[name=contact_email],[name=preferred_contact],[name=consent_contact_followup]').count(),0);
 if(role==='PRODUCER'){await form.locator('[name=kind]').selectOption('SHG');await form.locator('[name=activities][value=MADE]').check();}if(role==='SELLER')await form.locator('[name=kind]').selectOption('SELLER');for(const [k,v] of Object.entries({public_name:'QA synthetic',representative_name:'QA synthetic',site_name:'QA site',village:'QA village',district:'Ujjain'}))await form.locator('[name='+k+']').fill(v);const pin=form.locator('[name=pincode]'),before=writes.length;await pin.fill('४५६००१');if(!corrected){assert.equal(await pin.inputValue(),'४५६००१');assert.equal(await pin.evaluate(n=>n.validity.patternMismatch),true);console.log('REPRO old actual rich SELLER Hindi PIN blocked',width);break;}assert.equal(await pin.inputValue(),'456001');assert.equal(await pin.evaluate(n=>n.validity.valid),true);assert.equal(writes.length,before);await form.getByRole('button',{name:'पुष्टि करके आवेदन भेजें'}).click();assert.equal(writes.length,before);for(const name of ['terms','processing','accuracy','boundary'])await form.locator('[name='+name+']').check();for(const invalid of ['०५६००१','४५६ ०१','४५६x०१','४५६००']){await pin.fill(invalid);assert.equal(await pin.evaluate(n=>n.validity.valid),false,`${role} ${invalid}`);await form.getByRole('button',{name:'पुष्टि करके आवेदन भेजें'}).click();assert.equal(writes.length,before);}await pin.fill(role==='SELLER'?'४5६०0१':'४५६००१');assert.equal(await pin.inputValue(),'456001');assert.equal(await pin.evaluate(n=>n.validity.valid),true);
 if(role==='SELLER'){
  await form.evaluate(f=>{
   f.querySelector('button[type=submit]').click();
   window.dispatchEvent(new Event('offline'));
   window.dispatchEvent(new Event('online'));
  });
  await panel.getByText(/आवेदन नहीं भेजा गया/).waitFor({timeout:4000});
  assert.equal(writes.length,before,'offline interrupted registration');
  assert.equal(await pin.inputValue(),'456001');
  await form.locator('[name=site_name]').fill('QA revised site');
 }
 await form.getByRole('button',{name:'पुष्टि करके आवेदन भेजें'}).click();if(role==='SELLER'){
  await panel.getByText(/काम का परिणाम अभी सत्यापित नहीं हुआ/).waitFor();
  assert.equal(await form.count(),0);
  assert.equal(writes.length,before+1);
  const retry=panel.getByRole('button',{name:'स्थिति फिर जाँचें'});
  assert.equal(await retry.evaluate(button=>button===document.activeElement),true,'seller can recover an unknown result from keyboard focus');
  await page.keyboard.press('Enter');
 }
 await panel.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor({timeout:10000});
 const reference=panel.locator('[data-enrollment-reference]');
 const enrollment=rows.find(row=>row.role===role).enrollment_id;
 assert.equal(await reference.textContent(),enrollment);
 const originalApplicantRoutes={
  PRODUCER:'/workspace/producer/application',
  SELLER:'/workspace/seller/application',
  FRANCHISE:'/workspace/franchise/application',
  DISTRIBUTOR:'/workspace/distributor/application',
  DELIVERY:'/workspace/partner/delivery-application'
 };
 const originalPath=originalApplicantRoutes[role];
 if(originalPath){
  await page.goto(base+'#'+originalPath);
  await page.reload();
  await panel.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor({timeout:8000});
  assert.equal(new URL(page.url()).hash,'#'+originalPath);
  assert.equal(await reference.textContent(),enrollment);
  assert.equal(await form.count(),0);
  assert.equal(writes.length,before+1);
  actor=B;
  await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
  await reference.waitFor({state:'detached',timeout:8000});
  await page.reload();
  await panel.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor({timeout:8000});
  assert.equal(await reference.count(),0);
  actor=A;
  await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
  await page.reload();
  await panel.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor({timeout:8000});
  assert.equal(await reference.textContent(),enrollment);
  assert.equal(writes.length,before+1);
  console.log('PASS original dashboard applicant route, reload and actor isolation',originalPath,width);
 }
 if(role==='SELLER'){
  rows.push({...rows.find(row=>row.role===role),enrollment_id:enrollment,intake_status:'REJECTED'});
  const refresh=panel.getByRole('button',{name:'स्थिति फिर जाँचें'});
  await refresh.press('Enter');
  await panel.getByText('जाँची हुई शर्तें या निजी रिकॉर्ड उपलब्ध नहीं हैं। अभी आवेदन नहीं भेजा जा सकता।').waitFor({timeout:3000});
  assert.equal(await reference.count(),0);
  assert.equal(await form.count(),0);
  assert.equal(writes.length,before+1);
  rows.pop();
  await refresh.press('Enter');
  await panel.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor({timeout:8000});
  assert.equal(await reference.textContent(),enrollment);
  assert.equal(writes.length,before+1);
  console.log('PASS conflicting duplicate enrollment clears state and clean read recovers without a write',width);
  hideSeller=true;
  await refresh.press('Enter');
  await panel.getByText('पहले दर्ज आवेदन नई सूची में नहीं मिला। नया आवेदन न भेजें। स्थिति फिर जाँचें।',{exact:true}).waitFor();
  assert.equal(await form.count(),0);
  assert.equal(await reference.count(),0);
  assert.equal(writes.length,before+1);
  hideSeller=false;revisedSeller=true;
  await refresh.press('Enter');
  await form.locator('[data-terms]').getByText(revisedTerms,{exact:true}).waitFor();
  assert.equal(await form.locator('[data-terms-version]').textContent(),'T2');
  assert.equal(await form.locator('input[type=checkbox]:checked').count(),0);
  assert.equal(await reference.textContent(),enrollment);
  assert.equal(writes.length,before+1);
  revisedSeller=false;
  console.log('PASS stale seller application blocks same-policy resubmission and revised policy requires fresh consent',width);
 }assert.equal(writes.length,before+1);assert.equal(writes.at(-1).role,role);assert.equal(await panel.getByText(/क्षमता की वर्तमान जाँच पास/).count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);console.log('PASS exact current rich',role,'Hindi PIN→ASCII, invalids/consent blocked, own readback and separate contact consent boundary',width);}
 if(corrected){gate=false;await page.goto(base+'#/apply/seller');await page.reload();await page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await page.locator('[data-city-commercial-enrollment] form').count(),0);assert.equal(await page.locator('[data-enrollment-reference]').count(),0);assert.equal(writes.length,roles.length);gate=true;actor=null;await page.reload();await page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await page.locator('[data-city-commercial-enrollment] form').count(),0);assert.equal(await page.locator('[data-enrollment-reference]').count(),0);assert.equal(writes.length,roles.length);}
 assert.deepEqual(errors,[]);await ctx.close();}
async function buyerInterruptions(browser,width){
 const page=await browser.newPage({viewport:{width,height:900}});
 try{
  await page.route('**/*',r=>r.request().url()===base?r.fulfill({contentType:'text/html',body:'<main></main>'}):
   r.request().url()===base+'city-commercial-enrollment.js'?r.fulfill({contentType:'text/javascript',path:path.join(root,'city-commercial-enrollment.js')}):r.abort());
  await page.goto(base);
  const result=await page.evaluate(async({actor,policy,entry,activation})=>{
   const mod=await import('./city-commercial-enrollment.js'),host=document.querySelector('main');
   const writes=[],counts=[];
   let release,delay=false,confirmed=false,missing=false;
   const options={enabled:true,mode:'test',getSession:async()=>{
    if(delay)await new Promise(resolve=>{release=resolve;});
    return {user:{id:actor}};
   },callRpc:async(name,args)=>{
    if(name==='read_city_commercial_enrollment_policy')return policy;
    if(name==='read_my_city_commercial_enrollments')return missing?[]:[entry];
    if(name==='read_my_city_commercial_actor_activations')return confirmed?[activation]:[];
    if(name!=='activate_my_city_commercial_buyer')throw Error(name);
    writes.push(args);throw Error('lost acknowledgement');
   }};
   async function mount(){
    host.replaceChildren();mod.configureCityCommercialEnrollment(options);
    await mod.renderCityCommercialEnrollment('/apply/buyer',host);
   }
   const hide=()=>Object.defineProperty(document,'hidden',{configurable:true,value:true});
   for(const kind of ['initial','pagehide','hidden','offline']){
    await mount();
    delay=true;release=null;
    if(kind==='initial')hide();
    host.querySelector('input').checked=true;
    host.querySelector('button[type=submit]').click();
    if(kind==='hidden'){hide();document.dispatchEvent(new Event('visibilitychange'));}
    if(kind==='pagehide'||kind==='offline')window.dispatchEvent(new Event(kind));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
    delay=false;release?.();
    await new Promise(r=>setTimeout(r,0));
    counts.push(writes.length);
    if(writes.length)return {counts};
   }
   host.querySelector('button[type=submit]').click();
   await new Promise(r=>setTimeout(r,0));
   await mount();
   const blocked=!host.querySelector('form')&&host.textContent.includes('स्थिति फिर जाँचें');
   missing=true;await mount();
   const missingBlocked=!host.querySelector('form')&&host.textContent.includes('पहले दर्ज आवेदन');
   missing=false;confirmed=true;await mount();
   const current=host.textContent.includes('क्षमता की वर्तमान जाँच पास');
   confirmed=false;await mount();
   return {counts,blocked:blocked&&missingBlocked,current,staleBlocked:!host.querySelector('form'),writes};
  },{actor:A,policy:{role:'BUYER',policy_id:uid(91),terms_sha256:termsSha,privacy_sha256:privacySha,terms_version:'T1',privacy_version:pv},
   entry:{role:'BUYER',policy_id:uid(91),enrollment_id:uid(92),policy_current:true},
   activation:{role:'BUYER',enrollment_id:uid(92),activation_id:uid(93),capability_current:true}});
  assert.deepEqual(result.counts,[0,0,0,0]);
  assert(result.blocked&&result.current&&result.staleBlocked);
  assert.equal(result.writes.length,1);assert.equal(result.writes[0].p_enrollment_id,uid(92));
  console.log('PASS buyer interrupted preflight, explicit activation, lost ACK and stale remount',width);
 }finally{await page.close();}
}
(async()=>{assert.equal(sha(fs.readFileSync(path.join(root,'city-commercial-enrollment.js'))),'dc25052a909316750555d0d412544f5fed0c5fad7173e7287280c86239dc34ad');const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});try{for(const width of [390,1440]){await buyerInterruptions(b,width);await run(b,width,true);}}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
