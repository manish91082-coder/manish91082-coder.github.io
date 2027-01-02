/** Mock composed application routes, no live credentials or hosted access. */
const {chromium}=require('playwright'),{readFileSync,existsSync}=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const market=path.join(__dirname,'..'),wave=process.env.GRAMSETU_COMMERCIAL_WAVE4||market,baseMarket=process.env.GRAMSETU_COMMERCIAL_BASE||market;
const origin='https://gs-disclosure.invalid',base=origin+'/gramsetu/marketplace/';
const user='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',scope='33333333-3333-4333-8333-333333333333',ticket='44444444-4444-4444-8444-444444444444';
const entity={};for(const k of 'legal_name headquarters branches website customer_care_email customer_care_landline customer_care_mobile grievance_name grievance_designation grievance_email grievance_landline grievance_mobile ranking_explanation'.split(' '))entity[k]='QA '+k;
const disclosure={offer_scope_id:scope,revision:1,currency:'INR',sale_model:'INDEPENDENT_SELLER_ONLINE',seller_registered:true,unit_price_minor:2500,tax_per_unit_minor:100,pickup_fee_minor:500,product_name:'QA art',pack_quantity:1,pack_unit:'piece'};
for(const k of 'seller_legal_name seller_geographic_address seller_branches seller_website seller_email seller_customer_care seller_grievance_name seller_grievance_designation seller_grievance_contact public_business_registration_review country_of_origin return_refund_exchange warranty_guarantee delivery_shipment return_shipping_cost payment_methods_security_fees cancellation_chargeback payment_provider_contact best_before_or_use_before other_mandatory_notices'.split(' '))disclosure[k]='QA '+k;
const offer={id:scope,revision:1,sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'MP_ART_HANDLOOM',product_name:'QA art',public_name:'QA seller',district:'Ujjain',village:'QA village',net_quantity:1,quantity_unit:'piece',unit_price_minor:2500,tax_per_unit_minor:100,pickup_fee_minor:500,max_quantity:10,location_name:'QA center'};
const mime=f=>f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
async function run(browser,width,mode,approved){
 const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});let actor=user,allowed=approved,calls=[],errors=[];p.on('pageerror',e=>errors.push(e.message));
 const cfg={enabled:true,mode,sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neon.tech/qa/auth',dataApiUrl:'https://example.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false,supportEnabled:true,enrollmentReviewEnabled:mode==='live'&&approved,customerReceiptsEnabled:mode==='live'&&approved};
 const reviewer='55555555-5555-4555-8555-555555555555',ops='66666666-6666-4666-8666-666666666666';
 const rpc=(name,args)=>{calls.push(name);switch(name){
 case 'list_my_city_commercial_enrollment_review_work':return actor===reviewer?[{is_reviewer:true,is_operations:false}]:actor===ops?[{is_reviewer:false,is_operations:true}]:[];
 case 'list_my_city_commercial_customer_receipt_orders':return [];
 case 'list_my_city_commercial_return_work':return [];
 case 'list_my_city_commercial_returns':return [];
 case 'read_city_commercial_public_entity':return approved?entity:null;
 case 'read_city_commercial_public_offer_disclosure':return allowed?disclosure:null;
 case 'list_city_commercial_pickup_offers':return [{...offer,mode}];
 case 'list_my_city_commercial_support':return actor===user?[{ticket_id:ticket,category:'ACCOUNT',mode,created_at:'2026-12-24T12:00:00Z',ticket_status:'OPEN',revision:0,is_owner:true,can_assign:false,is_assigned_support:false,order_id:null}]:[];
 case 'read_my_city_commercial_complaint_copy':return actor===user?{ticket_id:ticket,receipt_kind:'SYSTEM_RECORDED_COMPLAINT',complaint:'QA PRIVATE COMPLAINT',status:'OPEN',recorded_at:'2026-12-24T12:00:00Z',acknowledge_due_at:'2026-12-26T12:00:00Z',resolution_due_at:'2027-01-24T12:00:00Z',officer_acknowledged_at:null}:null;
 case 'list_my_city_commercial_orders':return {mode,actor_id:actor,rows:[]};
 case 'read_my_city_commercial_support_case':return null;
 default:throw Error('unexpected RPC '+name);
 }};
 await p.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());const json=(v,s=200)=>r.fulfill({status:s,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'},body:JSON.stringify(v)});
  if(u.hostname==='example.neon.tech'){if(req.method()==='OPTIONS')return json({});const name=u.pathname.split('/').pop();return json(rpc(name,req.postDataJSON()));}
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,accessToken:'fixture-only',expiresAtMs:Date.now()+60000}):json(null,401);
  const f=u.pathname.split('/').pop()||'city-commercial-index.html';
  if(f==='city-commercial-build.js')return r.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(cfg)+';'});
  if(f==='neon-browser-sdk-0.10.3.mjs')return r.fulfill({contentType:'text/javascript',body:'export function createClient(){return {rpc:async(name,args)=>({data:await fetch("https://example.neon.tech/qa/rest/v1/rpc/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(args)}).then(r=>r.json()),error:null})}}'});
  if(!/^[A-Za-z0-9_.-]+$/.test(f))return r.abort();const file=[market,wave,baseMarket].map(dir=>path.join(dir,f)).find(existsSync);return file?r.fulfill({contentType:mime(f),body:readFileSync(file)}):r.fulfill({status:404});
 });
 // actual guest SDK route, public disclosure is not login gated.
 actor=null;await p.goto(base+'#/commercial-city');await p.locator('input[name=pin]').fill('456001');await p.getByRole('button',{name:'सामान खोजें'}).click();await p.getByText('QA art',{exact:true}).first().waitFor();
 if(mode==='live'){
  if(approved){await p.getByText('QA seller_legal_name',{exact:true}).waitFor();const readPrice=p.getByRole('button',{name:'पैक का भाव सुनें'});const speechControls=await readPrice.count();assert.equal(await p.getByRole('button',{name:'थैले में जोड़ें'}).count(),1);allowed=false;await p.getByRole('button',{name:'थैले में जोड़ें'}).click();await p.getByText('वर्तमान विक्रेता जानकारी उपलब्ध नहीं।',{exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'थैले में जोड़ें'}).count(),0);assert.equal(await readPrice.count(),speechControls,'the separate price readout remains available');}
  else{await p.getByText(/अभी खरीद उपलब्ध नहीं/).waitFor();assert.equal(await p.getByRole('button',{name:'थैले में जोड़ें'}).count(),0);}
  assert.ok(calls.includes('read_city_commercial_public_entity')&&calls.includes('read_city_commercial_public_offer_disclosure'));
  const previousCalls=calls.length;
  await p.getByRole('link',{name:/मध्य प्रदेश के खास स्वाद/}).click();
  await p.getByText('पहले लाइव चरण में खाद्य उत्पादों की खरीद अभी उपलब्ध नहीं है।',{exact:true}).waitFor();
  assert.equal(await p.locator('input[name=pin]').count(),0);assert.equal(calls.length,previousCalls);

 }else{await p.getByRole('button',{name:'थैले में जोड़ें'}).waitFor();assert.ok(!calls.some(x=>x.startsWith('read_city_commercial_public_')));}
 actor=user;await p.goto(base+'#/help');await p.getByRole('heading',{name:'शिकायत और सहायता'}).waitFor();
 if(mode==='live'){await p.getByText(/QA PRIVATE COMPLAINT/).waitFor();actor=other;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await p.waitForFunction(()=>!document.body.textContent.includes('QA PRIVATE COMPLAINT'));assert.ok(calls.includes('read_my_city_commercial_complaint_copy'));}
 else assert.ok(!calls.includes('read_my_city_commercial_complaint_copy'));
 if(mode==='live'&&approved){
  const reviewLink=p.getByRole('link',{name:'आवंटित स्वतंत्र पंजीकरण जाँच'}),opsLink=p.getByRole('link',{name:'आवंटित संचालन पंजीकरण'});
  async function board(as){actor=as;const done=p.waitForResponse(x=>x.url().endsWith('/rpc/list_my_city_commercial_enrollment_review_work'));await p.goto(base+'#/workspaces');await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await done;await p.getByRole('heading',{name:'अपना कार्यक्षेत्र'}).waitFor();}
  await board(user);assert.equal(await reviewLink.count(),0);assert.equal(await opsLink.count(),0);
  await board(reviewer);await reviewLink.waitFor();assert.equal(await opsLink.count(),0);
  await board(ops);await opsLink.waitFor();assert.equal(await reviewLink.count(),0);
  await board(other);assert.equal(await reviewLink.count(),0);assert.equal(await opsLink.count(),0);
  actor=user;const receiptDone=p.waitForResponse(x=>x.url().endsWith('/rpc/list_my_city_commercial_customer_receipt_orders'));await p.goto(base+'#/workspace/customer/orders');await receiptDone;assert.ok(calls.includes('list_my_city_commercial_customer_receipt_orders'));
 }
 assert.equal(calls.filter(x=>/^(submit|acknowledge|open|act)_/.test(x)).length,0);assert.deepEqual(errors,[]);await p.close();console.log('PASS integrated public disclosure route',width,mode,approved);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [1440,390])for(const [mode,approved] of [['test',false],['live',false],['live',true]])await run(b,width,mode,approved);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
