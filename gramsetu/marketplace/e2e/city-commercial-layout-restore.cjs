const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const wave=path.join(__dirname,'..'),base=process.env.GRAMSETU_COMMERCIAL_BASE||wave;
const origin='https://gs-layout.invalid',url=origin+'/gramsetu/marketplace/';
const actor='11111111-1111-4111-8111-111111111111';
const cfg={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'email_verified',passwordResetEnabled:true,supportEnabled:true,privateEvidenceIntakeEnabled:true,membershipDocumentsEnabled:true};
const products=['रतलामी सेव','हाथकरघा दरी','तिल की रेवड़ी','मिट्टी का दीया','गुड़','कोदो चावल'].map((name,i)=>({id:`44444444-4444-4444-8444-44444444444${i}`,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',product_name:name,public_name:'परीक्षण विक्रेता',unit_price_minor:5000+i*2000,tax_per_unit_minor:0,pickup_fee_minor:1000,max_quantity:10,net_quantity:250,quantity_unit:'ग्राम',district:'उज्जैन',village:'परीक्षण ग्राम',location_name:'परीक्षण केंद्र'}));
const mime=f=>(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
try{
for(const width of [320,390,760,800,1440]){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 let actorOn=true;
 const cssOnlyBefore=false;
 const calls=[],errors=[]; page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
 const req=r.request(),u=new URL(req.url());
 const json=(data,status=200)=>r.fulfill({json:data,status,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'}});
 if(u.hostname==='example.apirest.neon.tech'){
   if(req.method()==='OPTIONS')return json({});
   const name=u.pathname.split('/').pop();calls.push(name);
   if(name==='list_city_commercial_pickup_offers')return json(products);
   return json([]);
 }
 if(u.origin!==origin)return r.abort();
 if(u.pathname==='/api/gramsetu/auth/session')return actorOn?json({userId:actor,accessToken:'fixture-only',expiresAtMs:Date.now()+60000}):json(null,401);
 const f=u.pathname.split('/').pop()||'city-commercial-index.html';
 if(f==='city-commercial-build.js')return r.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(cfg)});
 if(f==='neon-browser-sdk-0.10.3.mjs')return r.fulfill({contentType:'text/javascript',body:'export function createClient(){return {rpc:async(name,args)=>({data:await fetch("https://example.apirest.neon.tech/qa/rest/v1/rpc/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(args)}).then(r=>r.json()),error:null})}}'});
 if(!/^[a-z0-9.-]+$/i.test(f))return r.abort();
 const file=[path.join(wave,f),path.join(base,f)].find(fs.existsSync);
 return file?r.fulfill({contentType:mime(f),body:fs.readFileSync(file)}):r.fulfill({status:404});
 });
 await page.goto(url);
 await page.getByRole('heading',{name:'सेतु मार्केट',exact:true}).waitFor();await page.keyboard.press('Tab');
 assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')),'#app-main');
 await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'app-main');assert.equal(await page.evaluate(()=>location.hash),'');await page.getByRole('heading',{name:'सेतु मार्केट',exact:true}).waitFor();
 await page.locator('input[name=pin]').fill('456001');
 await page.getByRole('button',{name:'सामान खोजें'}).click();
 await page.locator('[data-offer]').last().waitFor();
 assert.equal(await page.locator('[data-offer]').count(),6);
 async function measure(){
 return page.evaluate(()=>{const mobile=document.querySelector('.mobile-bottom-nav'), desktop=document.querySelector('.desktop-task-shortcuts'),offer=document.querySelector('[data-commercial-offers]');return {scroll:document.documentElement.scrollWidth,width:innerWidth,mobile:getComputedStyle(mobile).display!=='none',desktop:getComputedStyle(desktop).display!=='none',fixed:getComputedStyle(mobile).position==='fixed',bar:Math.round(mobile.getBoundingClientRect().height),grid:offer?getComputedStyle(offer).gridTemplateColumns:null,buttons:[...(getComputedStyle(mobile).display!=='none'?mobile:desktop).querySelectorAll('a')].map(x=>Math.round(x.getBoundingClientRect().height))};});}
 const cmp=await measure();console.log(width,'catalogue',JSON.stringify(cmp));
 if(!cssOnlyBefore){
   assert.equal(cmp.scroll,width); assert.equal(cmp.desktop,width>760); assert.equal(cmp.mobile,width<=760); assert.ok(cmp.buttons.every(i=>i>=44)); assert.equal(cmp.buttons.length,4);
   assert.equal(cmp.grid.split(' ').length,width===320?1:width===390?2:width===760||width===800?3:5);
   if(process.env.GS_LAYOUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.GS_LAYOUT_SCREENSHOTS,'layout-'+width+'.png'),fullPage:true});
   if (width<=760) {
      const links=page.locator('.mobile-bottom-nav a');
      let focused=0;
      await links.last().focus();
      await page.keyboard.press('Tab');
      for(let i=0;i<24;i++){
        const focus=await page.evaluate(()=>{const el=document.activeElement;if(!el?.closest('#app-main'))return null;const r=el.getBoundingClientRect(),bar=document.querySelector('.mobile-bottom-nav').getBoundingClientRect();return {label:el.textContent||el.name,top:r.top,bottom:r.bottom,bar:bar.top};});
        if(focus){focused++;assert.ok(focus.top<focus.bar&&focus.bottom>0,'obscured focus '+JSON.stringify(focus));}
        await page.keyboard.press('Tab');
      }
      assert.ok(focused>=5);
   }
 }
 actorOn=false;
 for(const [hash,heading] of [['/account','मेरा खाता'],['/join','GramSetu से जुड़ें'],['/workspaces','अपना कार्यक्षेत्र'],['/help','शिकायत और सहायता'],['/membership/documents','मेरे दस्तावेज़']]){
   await page.keyboard.press('Tab');
   await page.goto(url+'#'+hash);await page.getByRole('heading',{name:heading,exact:true}).first().waitFor();
   if(hash==='/account'){
     await page.locator('input[type=email]').first().waitFor();
     for(const f of await page.locator('input:not([type=hidden]):visible').all()){
       const v=await f.evaluate(el=>{const br=el.getBoundingClientRect();return {left:br.left,right:br.right,height:br.height,width:innerWidth}});
       if(!cssOnlyBefore)assert.ok(v.height>=44&&v.left>=0&&v.right<=v.width);
     }
     await page.keyboard.press('Tab');
     if(!cssOnlyBefore){await page.locator('input[type=email]').first().focus();const focus=await page.locator(':focus-visible').first().evaluate(el=>getComputedStyle(el).outlineWidth);assert.notEqual(focus,'0px');}
   }
   if(!cssOnlyBefore)assert.equal((await measure()).scroll,width);
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(calls,['list_city_commercial_pickup_offers']);
 await page.close();
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
