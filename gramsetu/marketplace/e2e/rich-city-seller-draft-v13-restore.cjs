// 0212 seller draft exact signed runtime shape mocked at same-origin, plus scoped original tabs.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-rich-v13.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',S=uid(1),P=uid(2),O=uid(3),X=uid(4),F=uid(5),LOC=uid(6),SITE=uid(7),POL=uid(8),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const ops=['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments','read_my_city_commercial_catalogue_context','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','submit_city_commercial_catalogue_draft','list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review'];
async function run(browser,width,direct=false){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=S,gate=false,revoked=false,staleSource=false,ambiguousFreshFamilies=false,draft=null,lost=false,missing=false,hiddenRow=false,invalidResult=false,reviewAction=false,reviewRoute=true,holdFamily=null,holdPartners=null;const calls=[],mutations=[];
 const role=()=>actor===S?'SELLER':actor===P?'PRODUCER':'OTHER',context=()=>({policy:{policy_id:POL},seller_sites:[{location_id:LOC,location_name:'QA Ujjain'}],sources:staleSource?[]:[{location_id:LOC,producer_site_id:SITE,public_name:'QA producer',site_name:'QA site',district:'Ujjain',activity_types:['MADE']}],families:[{family_id:F,family_name:'QA craft'}]});
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});if(h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);assert.equal(q.method(),'POST');const args=q.postDataJSON();calls.push([u.pathname,actor,args]);
 if(u.pathname==='/api/gramsetu/beneficiary-statements/finance/list'){assert.deepEqual(args,{offset:0});if(actor!==O)return json({error:'statement_unavailable'},403);return json({testOnly:true,scope:'PICKUP_AND_EXACT_WHOLESALE',rows:[{label:'GS-ST-ABCDEF012345',kind:'FINANCE_ASSIGNED_ORDER',state:'REVIEWED_STATEMENT_MATCH',amountMinor:100,currency:'INR',reviewCurrent:true,paidBySystem:false,capturedMinor:100,refundedMinor:0,providerFeeMinor:0,providerFeeTaxMinor:0,sellerPayableMinor:100,counterPayableMinor:0,commissionPayableMinor:0,merchantServicePayableMinor:0,taxLiabilityMinor:0}],nextOffset:null,wholesale:[],wholesaleTruncated:false,payoutsEnabled:false});}
 const m=u.pathname.split('/').at(-1);assert(u.pathname.startsWith('/api/gramsetu/ops/private/')&&ops.includes(m));
 if(m===ops[0])return json({value:role()==='OTHER'?[]:[{role:role(),activation_id:uid(10),capability_current:!revoked}]});
 if(m===ops[1])return json({value:role()==='OTHER'?[]:[{role:role(),policy_current:true,intake_status:'APPROVED',review_attested:true,private_evidence_current:true}]});
 if(m===ops[2]){
  assert.equal(actor,S);assert.equal(args.p_category,'ART');assert.equal(args.p_limit,30);
  if(args.p_search==='पुराना'){
   const held=holdFamily;holdFamily=null;
   await held;
   return json({value:{...context(),families:[{family_id:uid(99),family_name:'QA previous family'}]}});
  }
  if(args.p_search==='खाली')return json({value:{...context(),families:[]}});
  if(args.p_search==='त्रुटि')return json({error:'unavailable'},503);
  if(args.p_search==='दोहराव'||ambiguousFreshFamilies)return json({value:{...context(),families:[
   {family_id:F,family_name:'QA craft'}, {family_id:F,family_name:'QA ambiguous label'},
  ]}});
  if(args.p_search==='सीमा')return json({value:{...context(),families:
   Array.from({length:31},(_,index)=>({family_id:uid(100+index),family_name:'QA family '+index})),
  }});
  return json({value:context()});
 }
 if(m===ops[3])return json({value:actor===S&&draft&&!hiddenRow?[draft]:[]});
 if(m===ops[4]){assert.equal(actor,S);assert.equal(args.p_draft,draft.draft_id);return json({value:{draft_id:draft.draft_id,is_author:true,can_publish:false,can_review:false,can_producer_confirm:false}});}
 if(m===ops[5]){assert.equal(actor,S);assert(!staleSource);assert.equal(args.p_policy,POL);assert.equal(args.p_location,LOC);assert.equal(args.p_family,F);assert.equal(args.p_producer_site,SITE);assert.equal(args.p_activity,'MADE');assert.equal(args.p_price_minor,2500);assert.equal(args.p_confirmed,true);assert(!Object.hasOwn(args,'p_evidence_sha256'));mutations.push(args.p_draft);assert.equal(mutations.length,1);draft={draft_id:args.p_draft,policy_id:POL,product_name:args.p_name,variant_name:args.p_variant,producer_name:'QA producer',seller_name:'QA seller',pack_quantity:args.p_quantity,pack_unit:args.p_unit,price_minor:args.p_price_minor};if(lost)return r.abort();return json({value:invalidResult?uid(90):args.p_draft});}
 if(m===ops[6]){assert.deepEqual(args,{p_limit:30});const value=actor===O?[{assignment_id:uid(21),enrollment_id:uid(31),application_status:'APPROVED',can_bind:reviewAction,role:'FRANCHISE',organisation_display_name:'QA assigned franchise',district:'Ujjain',pincode:'456001',is_operations:true,is_reviewer:false,attested:true,pending_bound:false},{assignment_id:uid(22),enrollment_id:uid(32),role:'SELLER',organisation_display_name:'QA excluded seller',district:'Ujjain',pincode:'456001',is_operations:true,attested:true,pending_bound:true},{assignment_id:uid(23),enrollment_id:uid(33),is_operations:false,role:'DELIVERY',organisation_display_name:'QA verifier only',district:'Ujjain',pincode:'456001',is_reviewer:true,attested:true,pending_bound:true}]:[];
  if(actor===O)for(const [index,role,name] of [[24,'DISTRIBUTOR','QA assigned distributor'],[25,'DELIVERY','QA assigned delivery']]){
   value.push({assignment_id:uid(index),enrollment_id:uid(index+10),role,organisation_display_name:name,district:'Ujjain',pincode:'456001',is_operations:true,is_reviewer:false,attested:false,pending_bound:false});
  }
  if(holdPartners){const hold=holdPartners;holdPartners=null;hold.started();await hold.release;try{if(hold.status)return await json({error:'partner_scope_unavailable'},hold.status);return await json({value});}catch{return;}}
  return json({value});
 }throw Error('unbound');}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:ops.filter(x=>(!missing||x!==ops[5])&&(reviewRoute||x!==ops[7])),auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:{},documentArtifacts:{}}),approval=gate?{version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:'d'.repeat(64),groups:['dashboardRead','staffReview'],artifactConfig:{manifestJson:artifact,manifestSha256:sha(artifact)}}:null,catalogue={version:'GS_RICH_CATALOGUE_STOCK_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'e'.repeat(64),groups:['catalogueRead',...(gate?['sellerDraft']:[])]},stmt=JSON.stringify({version:'GS_BENEFICIARY_STATEMENT_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3',roles:['finance']}),statement=gate?{version:'GS_RICH_BENEFICIARY_UI_V1',manifestJson:stmt,manifestSha256:sha(stmt)}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(approval)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD='+JSON.stringify(catalogue)+';export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_STATEMENT_UI_BUILD='+JSON.stringify(statement)+';'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));const go=h=>p.goto(base+'#'+h),submit=()=>panel.getByRole('button',{name:'उत्पाद प्रारूप भेजें'});
 async function swap(a,h){actor=a;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await submit().count(),0);await go(h);await p.reload();}
 async function checkFamilySearch(){
  const form=panel.locator('form');
  const query=form.locator('[name=family_search]');
  const name=form.locator('[name=name]');
  const search=form.getByRole('button',{name:'परिवार खोजें'});
  const families=form.locator('[name=family]');
  await name.fill('लिखा हुआ नाम');
  let release;
  holdFamily=new Promise(resolve=>{release=resolve;});
  const match=request=>request.method()==='POST'&&request.url().endsWith('/'+ops[2])&&request.postDataJSON().p_search==='पुराना';
  const requested=p.waitForRequest(match),returned=p.waitForResponse(response=>match(response.request()));
  try{
   await query.fill('पुराना');
   await query.press('Enter');
   await requested;
   await query.fill('खाली');
  }finally{release();}
  await returned;
  await search.waitFor();
  await p.waitForFunction(()=>{const b=document.querySelector('[data-family-search]');return b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true';});
  assert.equal(await families.getByRole('option',{name:'QA previous family',exact:true}).count(),0,'the previous query must never repopulate the current choices');
  assert.equal(await families.locator('option').count(),1);
  await search.click();
  await form.getByRole('status').filter({hasText:'इस खोज में कोई अधिकृत परिवार नहीं मिला।'}).waitFor();
  assert.equal(await families.locator('option').count(),1);
  await query.fill('त्रुटि');
  await search.click();
  await form.getByRole('status').filter({hasText:'अभी अधिकृत परिवारों की खोज पूरी नहीं हो सकी। फिर खोजें।'}).waitFor();
  assert.equal(await families.locator('option').count(),1);
  for(const invalidQuery of ['दोहराव','सीमा']){
   await query.fill(invalidQuery);
   await search.click();
   await form.getByRole('status').filter({hasText:'अभी अधिकृत परिवारों की खोज पूरी नहीं हो सकी। फिर खोजें।'}).waitFor({timeout:4000});
   assert.equal(await families.locator('option').count(),1);
   assert.equal(await families.inputValue(),'');
   assert.equal(await name.inputValue(),'लिखा हुआ नाम');
   assert.equal(mutations.length,0);
  }
  await query.fill('');
  await search.click();
  await families.getByRole('option',{name:'QA craft',exact:true}).waitFor({state:'attached'});
  assert.equal(await name.inputValue(),'लिखा हुआ नाम');
  assert.equal(mutations.length,0);
 }
 async function fill(){const f=panel.locator('form');for(const [n,v] of Object.entries({site:LOC,source:SITE,family:F,activity:'MADE'}))await f.locator('[name='+n+']').selectOption(v);for(const [n,v] of Object.entries({name:'QA authored craft',variant:'blue',materials:'QA cotton',quantity:'1',price:'25.00'}))await f.locator('[name='+n+']').fill(v);await f.locator('[name=confirm]').check();}
 await go('/workspace/seller/add-product');await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await submit().count(),0);gate=true;missing=true;await p.reload();await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await submit().count(),0);missing=false;await p.reload();await submit().waitFor();await checkFamilySearch();await fill();
 ambiguousFreshFamilies=true;
 await submit().click();
 const retryForm=panel.locator('form'),retryQuery=retryForm.locator('[name=family_search]');
 await retryForm.getByRole('status').filter({hasText:'प्रारूप नहीं भेजा गया। अधिकृत परिवार फिर खोजें।'}).waitFor({timeout:4000});
 assert.equal(mutations.length,0);
 assert.equal(await retryForm.locator('[name=name]').inputValue(),'QA authored craft');
 assert.equal(await retryForm.locator('[name=materials]').inputValue(),'QA cotton');
 assert.equal(await retryForm.locator('[name=family] option').count(),1);
 assert.equal(await retryForm.locator('[name=confirm]').isChecked(),false);
 assert.equal(await retryQuery.evaluate(input=>input===document.activeElement),true);
 ambiguousFreshFamilies=false;
 await retryQuery.press('Enter');
 await retryForm.locator('[name=family]').selectOption(F);
 await retryForm.locator('[name=confirm]').check();
 staleSource=true;await submit().click();await p.getByText('काम की पुष्टि नहीं मिली। पहले स्थिति फिर जाँचें; अपने आप दोबारा नहीं भेजा जाएगा।').waitFor();assert.equal(mutations.length,0);staleSource=false;
 await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await submit().waitFor();await fill();
 const form=panel.locator('form'),familyQuery=form.locator('[name=family_search]');
 const from=calls.length;
 await familyQuery.press('Enter');
 await form.getByRole('status').filter({hasText:'मिले परिवारों में से एक चुनें।'}).waitFor();
 assert.deepEqual(calls.slice(from).map(([route])=>route.split('/').at(-1)),[ops[2]]);
 assert.equal(mutations.length,0);
 assert.equal(await form.locator('[name=name]').inputValue(),'QA authored craft');
 assert.equal(await form.locator('[name=confirm]').isChecked(),true);
 assert.equal(await familyQuery.evaluate(input=>input===document.activeElement),true);
 await form.locator('[name=family]').selectOption(F);
 console.log('PASS Enter in product-family search only reads families even when the confirmed seller draft is valid',width);
 lost=!direct&&width===1440;invalidResult=!direct&&width===390;await submit().click();if(!direct){await p.getByText('काम की पुष्टि नहीं मिली। पहले स्थिति फिर जाँचें; अपने आप दोबारा नहीं भेजा जाएगा।').waitFor();assert.equal(mutations.length,1);lost=invalidResult=false;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();}await p.getByRole('heading',{name:'QA authored craft · blue'}).waitFor();await p.getByText('उत्पादक की पुष्टि बाकी।').waitFor();assert.equal(mutations.length,1);assert.equal(await panel.getByRole('button',{name:'स्वतंत्र समीक्षा दर्ज करें'}).count(),0);assert.equal(await panel.getByRole('button',{name:'संचालन सूची मंज़ूर करें'}).count(),0);
 revoked=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('अधिकृत सूची उपलब्ध नहीं। कोई काम नहीं भेजा गया।').waitFor();assert.equal(await submit().count(),0);revoked=false;
 await swap(P,'/workspace/producer/profile');await p.getByRole('heading',{name:'मेरा उत्पादक परिचय · निजी भूमिका स्थिति'}).waitFor();await p.getByRole('heading',{name:'आवेदन और स्वतंत्र पुष्टि'}).waitFor();assert.equal(await panel.locator('form,input').count(),0);await go('/workspace/seller/add-product');await p.getByText('अधिकृत सूची उपलब्ध नहीं। कोई काम नहीं भेजा गया।').waitFor();assert.equal(await submit().count(),0);
 await swap(O,'/workspace/ops/partners');await p.getByRole('heading',{name:'फ़्रेंचाइज़ · QA assigned franchise'}).waitFor();assert.equal(await panel.getByText('QA excluded seller',{exact:false}).count(),0);assert.equal(await panel.getByText('QA verifier only',{exact:false}).count(),0);assert.equal(await panel.locator('form,input').count(),0);
 const reviewLink=panel.getByRole('link',{name:'आवंटित संचालन समीक्षा खोलें'});
 const assignedPartners=panel.locator('article');
 await panel.getByRole('heading',{name:'वितरक · QA assigned distributor'}).waitFor();
 await panel.getByRole('heading',{name:'डिलीवरी पार्टनर · QA assigned delivery'}).waitFor();
 assert.equal(await assignedPartners.count(),3);
 assert(!(await panel.innerText()).includes(uid(21)));

 const partnerRefresh=panel.getByRole('button',{name:'स्थिति फिर जाँचें'});
 const partnerReads=()=>calls.filter(([route])=>route.endsWith(ops[6])).length;
 const holdPartnerRead=status=>{
  let started,release;
  const seen=new Promise(resolve=>started=resolve);
  holdPartners={started,release:new Promise(resolve=>release=resolve),status};
  return {seen,release};
 };
 const first=holdPartnerRead(503),readsBefore=partnerReads();
 try{
  await partnerRefresh.focus();await p.keyboard.press('Enter');await first.seen;
  assert.equal(await partnerRefresh.getAttribute('aria-disabled'),'true');
  assert(await partnerRefresh.evaluate(el=>el===document.activeElement));
  assert.equal(await assignedPartners.count(),0);
  await p.keyboard.press('Space');await p.keyboard.press('Enter');
  assert.equal(partnerReads(),readsBefore+1);
 }finally{first.release();}
 await panel.getByText('आवंटित पार्टनर रिकॉर्ड की वर्तमान पुष्टि नहीं मिली।').waitFor();
 assert.equal(await assignedPartners.count(),0);
 assert(await partnerRefresh.evaluate(el=>el===document.activeElement));
 await p.keyboard.press('Space');
 await panel.getByRole('heading',{name:'फ़्रेंचाइज़ · QA assigned franchise'}).waitFor();
 assert.equal(partnerReads(),readsBefore+2);

 const oldPartnerRefresh=await partnerRefresh.elementHandle();
 const denied=holdPartnerRead(403);
 try{
  await partnerRefresh.press('Enter');await denied.seen;
 }finally{denied.release();}
 await panel.getByText('निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।').waitFor();
 assert.equal(await assignedPartners.count(),0);
 assert.equal(await oldPartnerRefresh.evaluate(element=>element.isConnected),false);
 assert.equal(await partnerRefresh.count(),1);
 await p.reload();
 await panel.getByRole('heading',{name:'फ़्रेंचाइज़ · QA assigned franchise'}).waitFor();

 const stale=holdPartnerRead(null);
 try{
  await partnerRefresh.press('Enter');await stale.seen;
  actor=X;
  await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
  assert.equal(await assignedPartners.count(),0);
 }finally{stale.release();}
 await p.reload();
 await panel.getByText('इस कर्मचारी को कोई वर्तमान अधिकृत पार्टनर आवेदन आवंटित नहीं है।').waitFor();
 assert.equal(await assignedPartners.count(),0);
 await swap(O,'/workspace/ops/partners');
 await panel.getByRole('heading',{name:'फ़्रेंचाइज़ · QA assigned franchise'}).waitFor();
 console.log('PASS Ops Partners admitted roles, deferred denial, keyboard retry and actor switch',width);
 assert.equal(await reviewLink.count(),0);
 reviewAction=true;reviewRoute=false;await p.reload();await p.getByText('आवंटित सीमित रिकॉर्ड जाँचे गए।').waitFor();assert.equal(await reviewLink.count(),0);
 reviewRoute=true;await p.reload();await reviewLink.click();
 await panel.getByRole('button',{name:'लंबित संस्था दर्ज करें'}).waitFor();
 assert.equal(await panel.getByText('QA verifier only',{exact:false}).count(),0);
 await go('/workspace/ops/finance');await p.getByText('GS-ST-ABCDEF012345').waitFor();assert.equal(await panel.locator('form,input').count(),0);
 await swap(X,'/workspace/ops/partners');await p.getByText('इस कर्मचारी को कोई वर्तमान अधिकृत पार्टनर आवेदन आवंटित नहीं है।').waitFor();assert.equal(await reviewLink.count(),0);await go('/workspace/ops/finance');await p.getByText('अधिकृत वित्त विवरण की वर्तमान पुष्टि नहीं मिली। इसे शून्य देय न मानें।').waitFor();assert.equal(await panel.getByText('GS-ST-ABCDEF012345').count(),0);for(const h of ['/workspace/customer/addresses','/workspace/customer/wishlist','/workspace/ops/orders','/workspace/ops/partners/extra']){await go(h);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();}
 assert.equal(mutations.length,1);assert(!calls.some(([route])=>route.endsWith(ops[7])));assert.deepEqual(errors,[]);await ctx.close();console.log('PASS V13 seller draft actual typed authoring, stale source/role, ambiguous result readback, three scoped original routes and assigned operations handoff',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);await run(b,390,true);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
