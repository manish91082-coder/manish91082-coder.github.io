/* Controlled actual browser reload/staggered hydration regression.
   The server response is synthetic here; native restore CI remains mandatory. */
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test'),fs=require('node:fs'),path=require('node:path');
const {submitReceiptLookup}=require('./gaon-receipt-lookup.cjs');
const root=path.resolve(__dirname,'..'),origin='http://127.0.0.1:17531',prefix='/gramsetu/marketplace/',base=origin+prefix;
const order='aa1b2551-6831-49df-8fd2-a1f748206612';
const row={order_id:order,order_status:'RETURN_REQUESTED',product_name:'परीक्षण कॉपी',quantity:1,pickup_location:'परीक्षण गाँव केंद्र',grand_total:16.75,currency:'INR',payment_status:'CAPTURED',return_status:'RECEIVED',received_quantity:1,actions:[]};
const mime={'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.GS_TEST_CHROMIUM||undefined});
 try{
  for(const width of [390,1365]){
   const c=await b.newContext({viewport:{width,height:900},serviceWorkers:'block'}),p=await c.newPage();let reads=0,catalogue=0,load=0,actor='bb1b2551-6831-49df-8fd2-a1f748206612';const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await c.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    if(u.pathname.startsWith(prefix+'__gaon_lifecycle_fixture__/')){
     const n=u.pathname.split('/').at(-1);
     if(n==='session')return r.fulfill({json:{user_id:actor,role:'buyer'}});
     assert.equal(n,'read_gaon_saathi_sandbox_lifecycle');
     assert.deepEqual(r.request().postDataJSON(),{p_order_id:order,p_workspace_role:'buyer'});
     reads++;await new Promise(x=>setTimeout(x,35));return r.fulfill({json:row});
    }
    if(!u.pathname.startsWith(prefix))return r.abort();
    const name=decodeURIComponent(u.pathname.slice(prefix.length))||'index.html',f=path.resolve(root,name);
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
    if(name==='catalogue-v0.5.json'){catalogue++;await new Promise(x=>setTimeout(x,load%2?220:30));}
    if((name.endsWith('manifest.json')||name.endsWith('manifest-v2.json'))&&load%2===0)await new Promise(x=>setTimeout(x,190));
    return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
   });
   const url=base+'?gs_gaon_lifecycle=fixture#/workspace/customer/orders';
   await p.goto(url);
   const panel=p.locator('[data-gs-gaon-lifecycle-fixture]');
   for(load=0;load<3;load++){
    if(load)await p.reload();
    await submitReceiptLookup(p,panel,order,()=>reads,{forceSameWorkspaceHydration:true});
    await expect(panel).toContainText('वापसी केंद्र पर दर्ज');
    await expect(panel.locator('dt',{hasText:'कुल रकम'}).locator('+ dd')).toHaveText(new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(row.grand_total));
    assert.equal(catalogue,load+1,'one catalogue request per reload');
    assert.equal(reads,load+1,'one lifecycle request per explicit action');
   }
   // A session change must not transfer the old receipt code, active focus,
   // or private lookup output into the newly mounted actor's form.
   const field=panel.getByLabel('परीक्षण ऑर्डर कोड');
   await field.focus();await expect(field).toBeFocused();
   const previous=await field.elementHandle();assert(previous);
   actor='cc1b2551-6831-49df-8fd2-a1f748206612';
   try{
    await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
    await p.waitForFunction(old=>{const n=document.querySelector('[data-gs-gaon-lifecycle-fixture] input');return n&&n!==old;},previous);
    await expect(field).toBeVisible();await expect(field).toHaveValue('');await expect(field).not.toBeFocused();
    await expect(panel.locator('[data-gs-lifecycle-details]')).toBeHidden();assert.equal(reads,3);
   }finally{await previous.dispose();}
   assert.deepEqual(errors,[]);console.log('PASS controlled reload/hydration three times, one request/receipt per submission and account change clears old focus/data',width);
   await c.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});
