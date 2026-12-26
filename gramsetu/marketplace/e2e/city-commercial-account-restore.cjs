/** Private HTTPS interception only: no network, auth provider, or real account. */
const {chromium}=require('playwright');
const {readFileSync,existsSync}=require('node:fs');
const path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const fallback=process.env.GRAMSETU_COMMERCIAL_BASE||root;
const origin='https://gramsetu-commercial-test.invalid',bad='https://wrong-commercial-test.invalid';
const user='11111111-1111-4111-8111-111111111111';
const config={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'email_verified',passwordResetEnabled:true,paymentEnabled:false};
const staticMime=f=>f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
async function run(browser,viewport){
 const page=await browser.newPage({viewport,serviceWorkers:'block'});let session=false,requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());requests.push({url:req.url(),method:req.method()});
  const j=(body,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'},body:JSON.stringify(body)});
  if(u.hostname==='example.apirest.neon.tech'){
   if(req.method()==='OPTIONS')return j({},200);
   assert.equal(req.headers().authorization,'Bearer fixture-test-bearer');
   const rpc=u.pathname.split('/').pop();
   if(rpc==='list_my_city_commercial_orders')return j([]);
   if(rpc==='list_my_city_commercial_return_work')return j({mode:'test',operation:'BUYER',actor_id:user,rows:[]});
   if(rpc==='list_my_city_commercial_operations_work')return j({mode:'test',operation:req.postDataJSON().p_operation,actor_id:user,rows:[]});
   if(rpc==='read_city_commercial_enrollment_policy')return j(null);
   if(rpc==='read_my_city_commercial_delivery_status')return j({mode:'test',actor_id:user,rows:[]});
   if(rpc==='list_my_city_commercial_catalogue_work')return j([]);
   if(rpc==='list_my_city_commercial_stock_dashboard')return j({mode:'test',actor_id:user,lots:[],dispatches:[],receipts:[]});
   if(rpc.startsWith('read_my_city_commercial_'))return j([]);
   throw Error('unexpected RPC '+rpc);
  }
  if(![origin,bad].includes(u.origin))return r.abort();
  if(u.pathname.startsWith('/api/gramsetu/auth/')){
   const method=u.pathname.slice('/api/gramsetu/auth/'.length);assert.equal(req.method(),'POST');
   if(method==='signin'){session=true;return j({signedIn:true});}
   if(method==='signup'||method==='verify-email/send'||method==='reset/send')return j({requested:true});
   if(method==='verify-email')return j({verified:true});
   if(method==='reset/confirm')return j({reset:true});
   if(method==='logout'){session=false;return j({signedOut:true});}
   if(method==='session')return session?j({userId:user,accessToken:'fixture-test-bearer',expiresAtMs:Date.now()+60000}):j({error:'authentication_required'},401);
   throw Error('unexpected auth '+method);
  }
  const f=u.pathname.split('/').pop()||'city-commercial-index.html';
  if(f==='city-commercial-build.js')return r.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(config)+';'});
  if(f==='neon-browser-sdk-0.10.3.mjs')return r.fulfill({contentType:'text/javascript',body:'export function createClient(){return {rpc:async(name)=>({data:[],error:null})}}'});
  if(!/^[A-Za-z0-9_.-]+$/.test(f))return r.abort();
  const file=[path.join(root,f),path.join(fallback,f)].find(existsSync);
  if(!file)return r.fulfill({status:404,body:'Not found'});
  return r.fulfill({contentType:staticMime(f),body:readFileSync(file)});
 });
 const base=origin+'/gramsetu/marketplace/';
 await page.goto(base+'#/account');
 await page.getByRole('heading',{name:'नया खाता',exact:true}).waitFor();
 const signup=page.locator('form').filter({has:page.getByRole('heading',{name:'नया खाता',exact:true})});
 await signup.getByLabel('नाम',{exact:true}).fill('QA fixture');await signup.getByLabel('ईमेल',{exact:true}).fill('fixture@example.invalid');await signup.getByLabel('पासवर्ड (कम से कम 12 अक्षर)').fill('fixture-only-strong-pass');
 await signup.getByRole('button',{name:'ईमेल सत्यापन शुरू करें'}).click();await page.getByLabel('ईमेल पर मिला छह अंक वाला कोड').fill('123456');await page.getByRole('button',{name:'ईमेल सत्यापित करें'}).click();
 await page.getByLabel('ईमेल पर मिला छह अंक वाला कोड').waitFor({state:'detached'});await page.getByText('अपने खाते से सुरक्षित साइन इन करें।',{exact:true}).waitFor();assert.equal(session,false);
 const reset=page.locator('form').filter({has:page.getByRole('heading',{name:'पासवर्ड भूल गए?',exact:true})});
 await reset.getByLabel('खाते का ईमेल').fill('fixture@example.invalid');await reset.getByRole('button',{name:'पासवर्ड बदलने का कोड माँगें'}).click();
 await page.getByLabel('छह अंक का कोड').fill('654321');await page.getByLabel('नया पासवर्ड (कम से कम 12 अक्षर)').fill('fixture-new-strong-pass');
 await page.getByRole('button',{name:'पासवर्ड बदलें और पुराने सत्र बंद करें'}).click();await page.getByText('पासवर्ड बदलने की पुष्टि हुई। नए पासवर्ड से साइन इन करें।').waitFor();assert.equal(session,false);
 assert.equal(requests.filter(x=>x.url.includes('/auth/signup')).length,1);assert.equal(requests.filter(x=>x.url.includes('/auth/reset/confirm')).length,1);
 assert.ok(!JSON.stringify(await page.evaluate(()=>[localStorage,sessionStorage])).includes('fixture-new-strong-pass'));
 assert.deepEqual(errors,[]);await page.close();console.log('PASS controlled commercial signup, email verification and password recovery browser',viewport.width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const v of [{width:1440,height:900},{width:390,height:844}])await run(b,v);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
