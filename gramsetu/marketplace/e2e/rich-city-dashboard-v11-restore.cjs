// 0228 + 0229 independently reviewed, intercepted TEST-only source.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-rich-dashboard.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=uid(1),S=uid(2),F=uid(3),D=uid(4),C=uid(5),X=uid(6),FIN=uid(7),draft=uid(8),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const kinds={seller:'SELLER_PAYABLE',franchise:'FRANCHISE_SELLER_PAYABLE',counter:'COUNTER_PAYABLE',producer:'PRODUCER_NO_DIRECT_ALLOCATION',finance:'FINANCE_ASSIGNED_ORDER'},actors={seller:S,franchise:F,counter:C,producer:A,finance:FIN};
const ops=['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','list_my_city_commercial_stock_dashboard','read_my_city_commercial_delivery_status'];
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let badCapacity=false,actor=A,gate=false,badDigest=false,revoked=false,staleAfter=false,activationReads=0,badRow=false,statementDenied=false, profileDenied=false, profileGroup=true;const calls=[];let heldStatementPage=null, heldActivation=null;
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});if(h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);assert.equal(q.method(),'POST');const args=q.postDataJSON();calls.push([u.pathname,actor,args]);
 const sm=/^\/api\/gramsetu\/beneficiary-statements\/(seller|franchise|counter|producer|finance)\/list$/.exec(u.pathname);
 if(sm){const role=sm[1];assert.deepEqual(Object.keys(args),['offset']);if(actors[role]!==actor||statementDenied)return json({error:'statement_unavailable'},403);
  if(role==='franchise'&&args.offset===20&&heldStatementPage){
   const held=heldStatementPage;heldStatementPage=null;
   held.started();await held.release;
   return json({error:'temporarily_unavailable'},503);
  }const row={label:'GS-ST-ABCDEF012345',kind:kinds[role],state:role==='producer'?'NO_DIRECT_PRODUCER_ALLOCATION':'REVIEWED_STATEMENT_MATCH',amountMinor:role==='producer'?null:12000,currency:'INR',reviewCurrent:role!=='producer',paidBySystem:false};if(role==='finance')Object.assign(row,{capturedMinor:13000,refundedMinor:0,providerFeeMinor:1000,providerFeeTaxMinor:0,sellerPayableMinor:10000,counterPayableMinor:500,commissionPayableMinor:500,merchantServicePayableMinor:500,taxLiabilityMinor:500});if(badRow)row.providerId='secret-provider';return json({testOnly:true,scope:'PICKUP_AND_EXACT_WHOLESALE',rows:args.offset===0?[row]:[],nextOffset:args.offset===0?20:null,wholesale:args.offset===0&&['seller','franchise'].includes(role)?[{label:'GS-WH-ABCDEF012345',kind:role==='seller'?'SUPPLIER_PAID_EVIDENCE':'FRANCHISE_PURCHASE_EVIDENCE',state:'RECORDED_PAID_TITLE',amountMinor:33000,currency:'INR',paidBySystem:false}]:[],wholesaleTruncated:false,payoutsEnabled:false});}
 const m=u.pathname.split('/').at(-1),role=actor===A?'PRODUCER':actor===S?'SELLER':actor===F?'FRANCHISE':actor===D?'DELIVERY':'OTHER';
 if(m===ops[0]){
  activationReads++;
  if(heldActivation){const hold=heldActivation;heldActivation=null;hold.started();await hold.release;}
  if(profileDenied)return json({error:'profile_unavailable'},403);
  return json({value:role==='OTHER'?[]:[{role,activation_id:uid(9),capability_current:!revoked&&!(staleAfter&&activationReads>1)}]});}
 if(m===ops[1])return json({value:role==='OTHER'?[]:[{role,policy_current:true,review_attested:true,private_evidence_current:true,intake_status:'APPROVED',membership_status:'ACTIVE',private_secret:'never display'}]});
 if(m===ops[2]){assert.equal(actor,A);return json({value:[{draft_id:draft,product_name:'QA supply only',variant_name:'कपड़ा',producer_confirmed:false,private_secret:'never display'}]});}
 if(m===ops[3]){assert.equal(actor,A);assert.deepEqual(args,{p_draft:draft});return json({value:{draft_id:draft,can_producer_confirm:true}});}
 if(m===ops[4])return json({value:{actor_id:actor,mode:'test',lots:[
  {product_name:'QA lot',location_name:'QA site',view_scope:'CUSTODY',lot_status:'AVAILABLE',recorded_available_quantity:2,reviewable_available_quantity:2,active_held_quantity:1,sale_scope_status:'CURRENT_OFFER_VERIFIED',private_secret:'never display'},
  {product_name:'QA quarantine lot',location_name:'QA site',view_scope:'OWNER',lot_status:'QUARANTINE',recorded_available_quantity:8,reviewable_available_quantity:8,active_held_quantity:0,sale_scope_status:'CURRENT_OFFER_VERIFIED'},
  {product_name:'QA verified lot',location_name:'QA site',view_scope:'OWNER',lot_status:'AVAILABLE',recorded_available_quantity:2,reviewable_available_quantity:2,active_held_quantity:1,sale_scope_status:'CURRENT_OFFER_VERIFIED'},
  {product_name:'QA conflicting lot',location_name:'QA site',view_scope:'OWNER',lot_status:'AVAILABLE',recorded_available_quantity:2,reviewable_available_quantity:3,active_held_quantity:0,sale_scope_status:'CURRENT_OFFER_VERIFIED'},
  {product_name:'QA unrecorded lot',location_name:'QA site',view_scope:'OWNER',lot_status:'AVAILABLE',reviewable_available_quantity:3,active_held_quantity:0,sale_scope_status:'CURRENT_OFFER_VERIFIED'},
  {product_name:'QA zero lot',location_name:'QA site',view_scope:'OWNER',lot_status:'AVAILABLE',recorded_available_quantity:0,reviewable_available_quantity:0,active_held_quantity:0,sale_scope_status:'CURRENT_OFFER_VERIFIED'},
  {product_name:'QA invalid expiry lot',location_name:'QA site',view_scope:'OWNER',lot_status:'AVAILABLE',recorded_available_quantity:2,reviewable_available_quantity:2,active_held_quantity:1,sale_scope_status:'CURRENT_OFFER_VERIFIED',expires_on:'2026-02-30'},
  {product_name:'QA valid expiry lot',location_name:'QA site',view_scope:'OWNER',lot_status:'AVAILABLE',recorded_available_quantity:2,reviewable_available_quantity:2,active_held_quantity:1,sale_scope_status:'CURRENT_OFFER_VERIFIED',expires_on:'2028-02-29'}
 ],dispatch:[],receive:[]}});
 if(m===ops[5])return json({value:actor===D?[{enrollment_id:uid(20),admission_id:uid(21),intake_status:'APPROVED_IN_PRINCIPLE',transport_mode:'BICYCLE',max_load_grams:8000,max_daily_deliveries:badCapacity?2:3,admission_current:!revoked,coverage:[{district:'उज्जैन',pincode:'456001',daily_capacity:3,status:'REVIEWED_PENDING_ROUTE'}],home_delivery_active:false}]:[]});
 if(m==='list_my_city_commercial_operations_work'){assert.equal(actor,F);assert.equal(args.p_operation,'HANDOVER');return json({value:{actor_id:actor,mode:'test',operation:'HANDOVER',rows:[]}});}
 throw Error('unexpected '+m);}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
 if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:ops,auth:['session'],payment:[],packet:[],aftercare:['list_my_city_commercial_operations_work'],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:{},documentArtifacts:{}}),approval=gate?{version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:'d'.repeat(64),groups:profileGroup?['dashboardRead']:[],artifactConfig:{manifestJson:artifact,manifestSha256:sha(artifact)}}:null,stmt=JSON.stringify({version:'GS_BENEFICIARY_STATEMENT_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3',roles:Object.keys(kinds)}),statement=gate?{version:'GS_RICH_BENEFICIARY_UI_V1',manifestJson:stmt,manifestSha256:badDigest?'f'.repeat(64):sha(stmt)}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(approval)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_STATEMENT_UI_BUILD='+JSON.stringify(statement)+';'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));
 async function route(hash){await p.goto(base+'#'+hash);}async function switchActor(a,hash){actor=a;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.getByText('GS-ST-ABCDEF012345').count(),0);await route(hash);await p.reload();}
 await route('/workspace/producer/overview');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);gate=true;await p.reload();await p.getByText('QA supply only').waitFor();assert(!(await panel.innerText()).includes(draft));assert(!(await panel.innerText()).includes('never display'));
 const producerProfile='/workspace/producer/profile';
 const scopeHeading=p.getByRole('heading',{name:'मेरा उत्पादक परिचय · निजी भूमिका स्थिति',exact:true});
 const unavailable=p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'});
 profileGroup=false;
 await route(producerProfile);await p.reload();await unavailable.waitFor();
 assert.equal(await panel.getByText('APPROVED',{exact:true}).count(),0);
 profileGroup=true;
 await p.reload();await scopeHeading.waitFor();await panel.getByText('APPROVED',{exact:true}).waitFor();
 assert.equal(await panel.locator('form,input').count(),0);
 assert(!(await panel.innerText()).includes('never display'));
 assert.equal(await panel.getByText('QA supply only').count(),0);

 let activationStarted,releaseActivation;
 const activationReady=new Promise(resolve=>{activationStarted=resolve;});
 heldActivation={started:activationStarted,release:new Promise(resolve=>{releaseActivation=resolve;})};
 const profileRefresh=panel.getByRole('button',{name:'स्थिति फिर जाँचें'});
 profileDenied=true;
 const beforeProfileRefresh=activationReads;
 try{
  await profileRefresh.press('Enter');await activationReady;
  assert.equal(await profileRefresh.getAttribute('aria-disabled'),'true');
  assert(await profileRefresh.evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Space');
  assert.equal(activationReads,beforeProfileRefresh+1);
 }finally{releaseActivation();}
 await panel.getByText(/अधिकृत रिकॉर्ड की वर्तमान जाँच बाकी|निजी रिकॉर्ड उपलब्ध नहीं हैं/).waitFor();
 assert.equal(await panel.getByText('APPROVED',{exact:true}).count(),0);
 profileDenied=false;

 await switchActor(X,producerProfile);await scopeHeading.waitFor();
 await panel.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();
 assert.equal(await panel.getByText('APPROVED',{exact:true}).count(),0);
 await switchActor(A,producerProfile);await scopeHeading.waitFor();await panel.getByText('APPROVED',{exact:true}).waitFor();
 console.log('PASS producer profile direct, reload, wrong actor, missing approval, denied read and keyboard focus',width);

 await route('/workspace/producer/orders');await p.getByRole('heading',{name:'उत्पादक ऑर्डर · आपूर्ति सहमति',exact:true}).waitFor();await p.getByText('अपने उत्पादों की आपूर्ति सहमति और कैटलॉग की स्थिति देखें। खरीदार ऑर्डर की सूची अभी उपलब्ध नहीं है।',{exact:true}).waitFor();await p.getByText('QA supply only').waitFor();assert.equal(await panel.locator('form,input').count(),0);revoked=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();assert.equal(await panel.getByText('QA supply only').count(),0);revoked=false;
 activationReads=0;staleAfter=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();assert.equal(await panel.getByText('QA supply only').count(),0);staleAfter=false;
 await route('/workspace/producer/verification');await p.getByRole('heading',{name:'आवेदन और स्वतंत्र पुष्टि'}).waitFor();await route('/workspace/producer/settlements');await p.getByText('इस ऑर्डर में उत्पादक को सीधा आवंटन नहीं').waitFor();assert.equal(await panel.getByText('राशि उपलब्ध नहीं / लागू नहीं').count(),1);assert.equal(await panel.locator('form,input').count(),0);
 await switchActor(S,'/workspace/seller/overview');await p.getByText('QA lot',{exact:true}).waitFor();
 await p.getByRole('row').filter({hasText:'QA lot'}).getByText('अभिरक्षा मात्र; बिक्री का अधिकार नहीं',{exact:true}).waitFor();
 const quarantine=p.getByRole('row').filter({hasText:'QA quarantine lot'});
 await quarantine.getByText('जाँच के लिए अलग',{exact:true}).waitFor();
 assert.equal(await quarantine.getByText('8',{exact:true}).count(),0);
 assert.equal(await quarantine.getByText('बिक्री की पुष्टि बाकी',{exact:true}).count(),1);
 const verifiedLot=p.getByRole('row').filter({hasText:'QA verified lot'});
 await verifiedLot.getByText('वर्तमान बिक्री जाँच पास; ऑर्डर पर फिर जाँच होगी',{exact:true}).waitFor();
 assert.equal(await verifiedLot.getByRole('cell').nth(4).textContent(),'2');
 const validExpiry=p.getByRole('row').filter({hasText:'QA valid expiry lot'});
 assert.equal(await validExpiry.getByRole('cell').nth(4).textContent(),'2');
 assert.equal(await validExpiry.getByRole('cell').nth(6).textContent(),'वर्तमान बिक्री जाँच पास; ऑर्डर पर फिर जाँच होगी');
 for(const name of ['QA conflicting lot','QA unrecorded lot','QA invalid expiry lot']){
  const row=p.getByRole('row').filter({hasText:name});
  assert.equal(await row.getByRole('cell').nth(4).textContent(),'उपलब्ध नहीं');
  assert.equal(await row.getByRole('cell').nth(6).textContent(),'बिक्री की पुष्टि बाकी');
 }
 const noStock=p.getByRole('row').filter({hasText:'QA zero lot'});
 assert.equal(await noStock.getByRole('cell').nth(4).textContent(),'0');
 assert.equal(await noStock.getByRole('cell').nth(6).textContent(),'बिक्री की पुष्टि बाकी');
 console.log('PASS stock overview preserves proven zero and unrelated stock while holding unverified quantities',width);
 assert.equal(await panel.getByText('CURRENT_OFFER_VERIFIED',{exact:true}).count(),0);
 assert(!calls.some(x=>x[1]===S&&x[0].endsWith('list_my_city_commercial_operations_work')));await route('/workspace/seller/billing');await p.getByText('GS-ST-ABCDEF012345').waitFor();await p.getByText('GS-WH-ABCDEF012345').waitFor();await p.getByText('नीचे का थोक प्रमाण खुदरा देय से अलग है। इसे जोड़कर नया देय या भुगतान न मानें।').waitFor();badRow=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('अधिकृत वित्त विवरण की वर्तमान पुष्टि नहीं मिली। इसे शून्य देय न मानें।').waitFor();assert.equal(await panel.getByText('GS-ST-ABCDEF012345').count(),0);badRow=false;
 await switchActor(F,'/workspace/franchise/overview');await p.getByText('QA lot').waitFor();await p.getByRole('heading',{name:'आज के आवंटित ऑर्डर कार्य'}).waitFor();
 const franchiseExpiry=p.getByRole('row').filter({hasText:'QA invalid expiry lot'});
 assert.equal(await franchiseExpiry.getByRole('cell').nth(4).textContent(),'उपलब्ध नहीं');
 assert.equal(await franchiseExpiry.getByRole('cell').nth(6).textContent(),'बिक्री की पुष्टि बाकी');
 console.log('PASS seller and franchise overviews hold impossible expiry without affecting valid and unrecorded dates',width);
 await route('/workspace/franchise/billing');await p.getByText('GS-WH-ABCDEF012345').waitFor();
 const more=panel.getByRole('button',{name:'और रिकॉर्ड देखें'}),refreshFinance=panel.getByRole('button',{name:'स्थिति फिर जाँचें'});
 const franchiseOffsets=()=>calls.filter(([path,who])=>path.endsWith('/beneficiary-statements/franchise/list')&&who===F).map(([, ,args])=>args.offset);
 let startFinanceRead,resolveFinanceRead;
 const startedFinanceRead=new Promise(resolve=>{startFinanceRead=resolve;});
 heldStatementPage={started:startFinanceRead,release:new Promise(resolve=>{resolveFinanceRead=resolve;})};
 try{
  await more.press('Enter');await startedFinanceRead;
  assert.equal(await more.getAttribute('aria-disabled'),'true');
  assert(await more.evaluate(el=>el===document.activeElement));
  await more.press('Enter');
  assert.deepEqual(franchiseOffsets(),[0,20]);
 }finally{resolveFinanceRead();}
 await panel.getByText('अधिकृत वित्त विवरण की वर्तमान पुष्टि नहीं मिली। इसे शून्य देय न मानें।').waitFor();
 assert(await refreshFinance.evaluate(el=>el===document.activeElement));
 assert.equal(await panel.getByText('GS-WH-ABCDEF012345').count(),0);
 await refreshFinance.press('Enter');
 await p.getByText('इस सीमित जाँचे विवरण में कोई रिकॉर्ड नहीं।').waitFor();
 assert.equal(await panel.getByText('GS-WH-ABCDEF012345').count(),0);
 assert.deepEqual(franchiseOffsets(),[0,20,20]);
 await panel.getByRole('button',{name:'पिछला पेज'}).press('Enter');
 await p.getByText('GS-WH-ABCDEF012345').waitFor();
 assert.deepEqual(franchiseOffsets(),[0,20,20,0]);
 console.log('PASS franchise billing route retries the same failed page with keyboard focus',width);
 await switchActor(D,'/workspace/partner/overview');await p.getByText('456001',{exact:true}).waitFor();await route('/workspace/partner/coverage');await p.getByText('मार्ग मंज़ूरी बाकी — होम डिलीवरी बंद').waitFor();
 badCapacity=true;await p.reload();await p.getByText('अधिकृत रिकॉर्ड की वर्तमान जाँच बाकी है।',{exact:false}).first().waitFor();
 assert.equal(await p.getByText('456001',{exact:true}).count(),0);
 badCapacity=false;await p.reload();await p.getByText('456001',{exact:true}).waitFor();
 await switchActor(C,'/workspace/partner/settlement');await p.getByText('GS-ST-ABCDEF012345').waitFor();await p.getByText('केवल अधिकृत स्थानीय केंद्र का खुदरा आवंटन; यह डिलीवरी की कमाई नहीं है।').waitFor();
 await switchActor(FIN,'/workspace/finance/settlements');await p.getByText('विक्रेता देय',{exact:true}).waitFor();statementDenied=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('अधिकृत वित्त विवरण की वर्तमान पुष्टि नहीं मिली। इसे शून्य देय न मानें।').waitFor();assert.equal(await panel.getByText('GS-ST-ABCDEF012345').count(),0);statementDenied=false;
 await switchActor(X,'/workspace/seller/billing');await p.getByText('अधिकृत वित्त विवरण की वर्तमान पुष्टि नहीं मिली। इसे शून्य देय न मानें।').waitFor();assert.equal(await panel.getByText('GS-ST-ABCDEF012345').count(),0);
 badDigest=true;await p.reload();await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();for(const hash of ['/workspace/seller/service-area','/workspace/franchise/territories','/workspace/partner/coverage/extra']){await route(hash);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();}
 assert.deepEqual(errors,[]);await ctx.close();console.log('PASS V11 scoped dashboard/statement role routes, revoke/session, null producer, wholesale separated, malformed/foreign/default closed',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
