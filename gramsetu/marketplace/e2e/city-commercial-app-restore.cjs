/** Private HTTPS interception only: no network, auth provider, or real account. */
const {chromium}=require('playwright');
const {readFileSync,existsSync}=require('node:fs');
const path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const fallback=process.env.GRAMSETU_COMMERCIAL_BASE||root;
const origin='https://gramsetu-commercial-test.invalid',bad='https://wrong-commercial-test.invalid';
const user='11111111-1111-4111-8111-111111111111';
const config={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false};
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
   const method=u.pathname.split('/').pop();assert.equal(req.method(),'POST');
   if(method==='signin'){session=true;return j({signedIn:true});}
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
 await page.goto(base);await page.getByRole('heading',{name:'सेतु मार्केट',exact:true}).waitFor();
 assert.equal(await page.getByRole('navigation',{name:'अलग संग्रह'}).getByRole('link').count(),5);
 assert.equal(await page.getByRole('link',{name:'गाँव साथी (अभी उपलब्ध नहीं)',exact:true}).count(),1);
 await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByText('अभी इस पिन कोड में खरीदने योग्य सामान नहीं दिखा।').waitFor();
 await page.getByRole('link',{name:'साइन इन / मेरा खाता'}).click();await page.getByLabel('ईमेल',{exact:true}).fill('fixture@example.invalid');await page.getByLabel('पासवर्ड',{exact:true}).fill('fixture-only-not-a-password');await page.getByRole('button',{name:'साइन इन',exact:true}).click();
 await page.getByText('आप अपने खाते में हैं।').waitFor();await page.getByRole('link',{name:'मेरे ऑर्डर',exact:true}).click();
 await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();await page.getByText('सामान वापसी और मदद',{exact:true}).waitFor();
 await page.getByRole('link',{name:'कार्य डैशबोर्ड',exact:true}).click();await page.getByRole('link',{name:'विक्रेता का काम',exact:true}).click();
 await page.getByText('काम का रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें, फिर खोलें।').count(); // server-scope empty, not synthetic content
 assert.equal(await page.locator('[data-demo-form]').count(),0);
 await page.goto(base+'#/workspace/delivery/overview');await page.getByRole('heading',{name:'मेरा काम',exact:true}).waitFor();await page.getByText('डिलीवरी पार्टनर का नियंत्रित परीक्षण पंजीकरण',{exact:true}).waitFor();assert.equal(await page.getByText('डिलीवरी पार्टनर का वास्तविक पंजीकरण',{exact:true}).count(),0);
 await page.getByRole('link',{name:'साइन इन / मेरा खाता'}).click();await page.getByRole('button',{name:'साइन आउट करें'}).click();await page.getByRole('button',{name:'साइन इन',exact:true}).waitFor();
 await page.goto(base+'#/workspace/customer/orders');await page.getByText('निजी ऑर्डर बिना साइन इन नहीं दिखेंगे।').waitFor();
 assert.equal(await page.locator('[data-commercial-order]').count(),0);assert.ok(!JSON.stringify(await page.evaluate(()=>[localStorage,sessionStorage])).includes('fixture-test-bearer'));
 assert.equal(requests.filter(x=>/payment\/|\/catalogue-v0.5|\/experience.js|\/sw.js/.test(x.url)).length,0);
 await page.goto(bad+'/gramsetu/marketplace/');await page.getByRole('alert').getByText(/सत्यापित hostname/).waitFor();assert.equal(requests.filter(x=>x.url.startsWith(bad+'/api/')).length,0);
 assert.deepEqual(errors,[]);await page.close();console.log('PASS exact commercial app shell and login/role/private/host isolation browser',viewport.width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const v of [{width:1440,height:900},{width:390,height:844}])await run(b,v);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
