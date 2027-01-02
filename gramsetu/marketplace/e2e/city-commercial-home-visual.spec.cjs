
/** Local actual-app visual regression, zero provider or mutation; synthetic
 * authenticated session only, mock empty catalogue (no product fixtures). */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.GRAMSETU_COMMERCIAL_BASE||path.join(__dirname,'..');
const origin='https://gs-commercial-layout.invalid',url=origin+'/gramsetu/marketplace/',actor='11111111-1111-4111-8111-111111111111';
const config={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false};
const mime=f=>f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try {
  for(const [width,height] of [[1440,900],[390,844],[320,760]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'}),errors=[],rpc=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url()),json=(x,s=200)=>r.fulfill({json:x,status:s,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'}});
    if(u.hostname==='example.apirest.neon.tech'){
     if(req.method()==='OPTIONS')return json({});
     rpc.push(u.pathname.split('/').pop());
     assert.equal(rpc.at(-1),'list_city_commercial_pickup_offers');return json([]);
    }
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,accessToken:'synthetic-only',expiresAtMs:Date.now()+60000});
    const f=u.pathname.split('/').pop()||'city-commercial-index.html';
    if(f==='city-commercial-build.js')return r.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(config)});
    if(f==='neon-browser-sdk-0.10.3.mjs')return r.fulfill({contentType:'text/javascript',body:'export function createClient(){return {rpc:async()=>({data:[],error:null})}}'});
    if(!/^[a-zA-Z0-9_.-]+$/.test(f))return r.abort();const file=path.join(root,f);
    return fs.existsSync(file)?r.fulfill({contentType:mime(f),body:fs.readFileSync(file)}):r.fulfill({status:404});
   });
   await page.goto(url);await page.getByRole('heading',{name:'सेतु मार्केट',exact:true}).waitFor();
   const pin=page.locator('input[name=pin]');await pin.waitFor();
   const m=await page.evaluate(()=>{
    const rect=e=>{const b=e.getBoundingClientRect();return {top:Math.round(b.top),bottom:Math.round(b.bottom),left:Math.round(b.left),right:Math.round(b.right),height:Math.round(b.height),width:Math.round(b.width)}};
    const header=document.querySelector('#app-root .site-header'),intro=document.querySelector('#app-main .page-header'),actions=[...intro.querySelectorAll('.gs-grid a')].map(rect),form=document.querySelector('input[name=pin]').closest('form');
    return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,header:rect(header),title:rect(intro.querySelector('h1')),hero:rect(intro),actions,pin:rect(form.querySelector('input')),search:rect(form.querySelector('button[type=submit]')),pins:document.querySelectorAll('input[name=pin]').length,storeBar:getComputedStyle(document.querySelector('.mobile-bottom-nav')).display,storeBarTop:rect(document.querySelector('.mobile-bottom-nav')).top};
   });
   assert.equal(m.scrollWidth,width);assert.equal(m.pins,1);assert.equal(m.actions.length,4);assert.equal(new Set(m.actions.map(a=>a.top)).size,width===1440?1:2);assert.ok(m.actions.every(a=>a.height>=44&&a.width>=44&&a.left>=0&&a.right<=width));
   assert.ok(m.title.top-m.header.bottom<=70,'title gap '+JSON.stringify(m));assert.ok(m.hero.height<=(width===1440?180:230),'hero blank '+JSON.stringify(m));assert.ok(m.pin.height>=44&&m.search.height>=44);
   assert.ok(m.search.bottom<=(width===1440?620:m.storeBarTop),'PIN search below fixed bar '+JSON.stringify(m));assert.deepEqual(errors,[]);assert.deepEqual(rpc,[]);
   assert.equal(await page.getByText('नियंत्रित व्यावसायिक परीक्षण · वास्तविक पैसा या सामान नहीं',{exact:true}).count(),1);
   if(process.env.GRAMSETU_VISUAL_PROOF_DIR)await page.screenshot({path:path.join(process.env.GRAMSETU_VISUAL_PROOF_DIR,'commercial-home-'+width+'.png')});
   await pin.fill('456001');await page.getByRole('button',{name:'सामान खोजें',exact:true}).click();await page.getByText('अभी इस पिन कोड में खरीदने योग्य सामान नहीं दिखा।',{exact:true}).waitFor();
   assert.deepEqual(rpc,['list_city_commercial_pickup_offers']);assert.deepEqual(errors,[]);
   console.log('PASS actual commercial composed shell',width,JSON.stringify(m));await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
