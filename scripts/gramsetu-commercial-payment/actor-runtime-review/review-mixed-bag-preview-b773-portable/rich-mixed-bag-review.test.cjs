const {chromium}=require(process.env.GS_PLAYWRIGHT_MODULE||'playwright'),{readFileSync}=require('node:fs'),{createHash,generateKeyPairSync,sign}=require('node:crypto'),assert=require('node:assert/strict'),path=require('node:path');
const raw=JSON.parse(readFileSync(process.env.GS_MIXED_QUOTE_OUT,'utf8')),code=readFileSync(path.join(__dirname,'rich-mixed-bag-review.mjs'));
const origin='https://gs-mixed-bag-review.invalid',route='/workspace/customer/cart',actor='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',sourceSha='b7731b8591033ca3e15242943635e056bdaa7e41';
const hash=t=>createHash('sha256').update(t).digest('hex');
const expected=Object.fromEntries(raw.lines.map(x=>[x.journey.toLowerCase(),{scope:x.scopeId,slot:x.slotId,quantity:x.quantity}]));
assert.equal(raw.totalMinor,6700);assert.equal(raw.feeMinor,1200);assert(Date.parse(raw.reviewUntil)>Date.now()+10000,'actual native quote expired; rerun native quote fixture, never retime it');
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try{for(const width of[1440,390])for(const mode of ['success','tamper','switch','expired','default-off']){
 const ctx=await b.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await ctx.newPage();let authorize=0,quotes=0,otherCalls=[],release,seen;const blocked=new Promise(r=>release=r),started=new Promise(r=>seen=r);
 const manifest=JSON.stringify({mode:'test',origin,sourceSha,audience:'full_synthetic'}),build={mode:'test',origin,sourceSha,routeManifestJson:manifest,routeManifestSha256:hash(manifest)},key=generateKeyPairSync('ed25519');
 const approval={version:'GS_RICH_MIXED_BAG_REVIEW_TEST_V1',mode:'test',sourceSha,routeManifestSha256:build.routeManifestSha256,origin,reviewSha256:hash('review-only local independent scope'),publicKey:key.publicKey.export({format:'jwk'}).x};
 const p={version:'GS_MIXED_BAG_REVIEW_CAP_V1',mode:'test',actor,session:hash('synthetic local session'),role:'BUYER',path:route,origin,sourceSha,routeManifestSha256:build.routeManifestSha256,reviewSha256:approval.reviewSha256,...expected,expiresAtMs:Date.now()+(mode==='expired'?-10:180000)};
 const payload=JSON.stringify(p),cap={payload,signature:sign(null,Buffer.from(payload),key.privateKey).toString('base64url')};
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());assert.equal(u.origin,origin);
  if(u.pathname==='/'){return r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="view"></main>'})}
  if(u.pathname==='/module.mjs')return r.fulfill({contentType:'text/javascript',body:code});
  if(u.pathname.endsWith('/AUTHORIZE')){authorize++;assert.deepEqual(req.postDataJSON(),{path:route});assert.equal(req.headers()['x-gramsetu-expected-actor'],actor);return r.fulfill({contentType:'application/json',body:JSON.stringify(cap)})}
  if(u.pathname.endsWith('/QUOTE')){quotes++;assert.equal(req.headers()['x-gramsetu-expected-actor'],actor);assert.deepEqual(req.postDataJSON(),{cap});seen();if(mode==='switch')await blocked;const q=JSON.parse(JSON.stringify(raw));if(mode==='tamper')q.lines[1].feeMinor+=1;return r.fulfill({contentType:'application/json',body:JSON.stringify(q)})}
  otherCalls.push(u.pathname);return r.abort();
 });
 try{
 await page.goto(origin+'/');
 const ok=await page.evaluate(async({build,approval,actor,route,mode})=>{window.qaActor=actor;const m=await import('/module.mjs');try{window.qaPanel=await m.mountSignedMixedBagReview({panel:document.querySelector('#view'),route,build,approval:mode==='default-off'?null:approval,actor,getSession:async()=>({user:{id:window.qaActor}}),isCurrent:()=>window.qaActor===actor});return Boolean(window.qaPanel);}catch{return false;}},{build,approval,actor,route,mode});
 if(mode==='default-off'||mode==='expired'){assert.equal(ok,false);assert.equal(await page.locator('#view').innerText(),'');assert.equal(authorize,mode==='default-off'?0:1);assert.equal(quotes,0);}
 else{
  assert(ok);assert.equal(quotes,0);await page.getByRole('button',{name:'दोनों अलग दाम और समय जाँचें'}).click();await started;
  if(mode==='switch'){await page.evaluate(Other=>{window.qaActor=Other;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},other);release();await page.waitForFunction(()=>document.querySelector('#view').innerText==='');}
  else if(mode==='tamper'){await page.getByText('दोनों अलग भाव सत्यापित नहीं हुए। कोई ऑर्डर या भुगतान नहीं।',{exact:true}).waitFor();assert.equal(await page.locator('[data-mixed-bag-line]').count(),0);}
  else{
   await page.locator('[data-mixed-bag-line="HOME"]').waitFor();assert.equal(await page.locator('[data-mixed-bag-line]').count(),2);
   const pickup=page.locator('[data-mixed-bag-line="PICKUP"]'),home=page.locator('[data-mixed-bag-line="HOME"]');
   assert.match(await pickup.innerText(),/समय:/);assert.match(await home.innerText(),/समय:/);assert.match(await pickup.innerText(),/केंद्र शुल्क ₹5\.00/);assert.match(await home.innerText(),/डिलीवरी शुल्क ₹7\.00/);
   assert.match(await page.locator('#view').innerText(),/समीक्षा कुल ₹67\.00/);
   const done=page.getByRole('button',{name:'केवल समीक्षा समझ ली'});assert.equal(await done.isDisabled(),true);await pickup.getByRole('checkbox').check();assert.equal(await done.isDisabled(),true);await home.getByRole('checkbox').check();assert.equal(await done.isEnabled(),true);await done.click();await page.getByText('दोनों समीक्षा हिस्से समझे गए। कोई ऑर्डर, बुकिंग या भुगतान नहीं भेजा।',{exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);assert.equal(await page.getByRole('checkbox').first().isDisabled(),true);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  }
  assert.equal(quotes,1);
 }
 assert.deepEqual(otherCalls,[]);console.log('PASS actual Chromium mixed canonical quote review',width,mode,'quote',quotes,'write',0);
 }finally{release();await ctx.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})
