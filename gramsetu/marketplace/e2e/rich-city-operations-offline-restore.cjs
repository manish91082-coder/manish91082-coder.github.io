// Actual rich shell, intercepted TEST only. No live/native claims.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-ops-offline.invalid',base=origin+'/gramsetu/marketplace/',sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='ce6fac5b252a7216aefcafa0ae8e9318778d376a';
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',S=id(1),C=id(2),X=id(3),A=id(11),P=id(12),H=id(13),H2=id(14),proof='a'.repeat(64);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const methods={ACCEPT:'accept_city_commercial_pickup_order',PACK:'pack_city_commercial_pickup',HANDOVER:'handover_city_commercial_pickup'},data={ACCEPT:[A,'ORDER_CREATED','CHECKOUT_VERIFIED'],PACK:[P,'PAYMENT_PENDING','PAYMENT_AND_SCOPE_VERIFIED'],HANDOVER:[H,'PACKED','PAYMENT_AND_SCOPE_VERIFIED']};
async function run(browser,width){
 data.HANDOVER[0]=H;const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=S,enabled=false,drop='',hold=null,holdRead=null,show={ACCEPT:true,PACK:true,HANDOVER:true};const reads=[],mutations=[],errors=[];let trainingStatus,handoverParcelCheck,handoverQuantity=1,keepAcceptListed=false,keepPackListed=false,keepHandoverListed=false;
 const row=op=>({...(op==='HANDOVER'&&trainingStatus?{training_status:trainingStatus}:{}),...(op==='HANDOVER'&&handoverParcelCheck!==undefined?{parcel_check_required:handoverParcelCheck}:{}),order_id:data[op][0],order_number:'QA private '+op,product_name_snapshot:'Private synthetic '+op,location_name:'QA Ujjain',quantity:op==='HANDOVER'?handoverQuantity:1,order_status:data[op][1],verification_status:data[op][2],opens_at:'2026-12-24T00:00:00Z',closes_at:'2027-01-01T00:00:00Z'});
 const config=()=>{const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[methods.ACCEPT],operations:[],auth:['session'],payment:[],packet:[],aftercare:['list_my_city_commercial_operations_work',methods.PACK,methods.HANDOVER],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},approval={version:'GS_RICH_AFTERCARE_UI_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'c'.repeat(64),groups:['sellerPickupAccept','sellerPickupPack','counterRead','counterProof']};let text=fs.readFileSync(path.join(root,'rich-city-build.js'),'utf8');for(const [k,v] of Object.entries({RICH_CITY_BUILD:build,RICH_CITY_AFTERCARE_UI_BUILD:enabled?approval:null})){const token='export const '+k+'=null;';assert.equal(text.split(token).length,2);text=text.replace(token,'export const '+k+'='+JSON.stringify(v)+';');}return text;};
 await ctx.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
  const json=(x,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(x)});
  try{if(u.pathname.startsWith('/api/')){
   const headers=await q.allHeaders();assert.equal(headers.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});if(headers['x-gramsetu-expected-actor']!==actor)return json({error:'closed'},403);
   const name=u.pathname.split('/').at(-1),args=q.postDataJSON();assert.equal(q.method(),'POST');
   if(name==='list_my_city_commercial_operations_work'){const op=args.p_operation;assert(Object.hasOwn(data,op));assert.equal(args.p_limit,20);reads.push([actor,op]);
    if(holdRead){const pendingRead=holdRead;holdRead=null;pendingRead.started();await pendingRead.ready;}
    return json({value:{actor_id:actor,mode:'test',operation:op,rows:show[op]&&((actor===S&&op!=='HANDOVER')||(actor===C&&op==='HANDOVER'))?[row(op)]:[]}});}
   const op=Object.keys(methods).find(k=>methods[k]===name);assert(op);assert.equal(actor,op==='HANDOVER'?C:S);assert.equal(args.p_order_id,data[op][0]);assert.equal(args.p_confirmed,true);if(op==='HANDOVER')assert.equal(args.p_raw_proof,proof);else if(op==='PACK')assert.equal(args.p_evidence_sha256,undefined);
   const key=args.p_request_id??args.p_handover_id;assert.match(key,/^[0-9a-f-]{36}$/);mutations.push({op,key,actor});
   if(hold&&hold.op===op){const h=hold;hold=null;h.seen();await h.wait;}
   if(drop===op){drop='';return json({error:'unknown'},503);}
   show[op]=op==='ACCEPT'&&keepAcceptListed||op==='PACK'&&keepPackListed||op==='HANDOVER'&&keepHandoverListed;return json({value:op==='ACCEPT'?args.p_order_id:op==='PACK'?{order_id:args.p_order_id,pack_recorded:true,request_id:key}:{order_id:args.p_order_id,handover_recorded:true,handover_id:key}});
  }
  const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js')return route.fulfill({contentType:'text/javascript',body:config()});const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});return route.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
  }catch(e){errors.push(e.message);return route.abort();}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));const panel=page.locator('[data-rich-city-panel]'),cards=panel.locator('[data-commercial-order]'),card=op=>panel.locator('[data-commercial-operation='+op+'] [data-commercial-order]'),refresh=panel.getByRole('button',{name:'काम फिर देखें'}),status=()=>panel.getByText('सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।',{exact:false}).waitFor();
 const checkKeyboardRefresh=async(expectedReads)=>{
  const before=reads.length;
  let started,release;
  const observed=new Promise(resolve=>{started=resolve;});
  const ready=new Promise(resolve=>{release=resolve;});
  holdRead={started,ready};
  try{
   await refresh.focus();
   await page.keyboard.press('Enter');
   await panel.getByText('सर्वर से नया रिकॉर्ड खुल रहा है…',{exact:true}).waitFor({timeout:5000});
   await observed;
   assert(await refresh.evaluate(button=>document.activeElement===button),'refresh must retain keyboard focus while loading');
   assert.equal(await refresh.getAttribute('aria-disabled'),'true');
   await page.keyboard.press('Space');
   assert.equal(reads.length,before+1);
  }finally{release();}
  await status();
  assert.equal(await refresh.getAttribute('aria-disabled'),null);
  assert(await refresh.evaluate(button=>document.activeElement===button));
  assert.equal(reads.length,before+expectedReads);
 };
 const open=async route=>{await page.goto(base+'#'+route);await page.reload();};
 const click=async(op,action)=>{const c=card(op);await c.locator('[name=confirmed]').check();await c.getByRole('button',{name:action}).click();};
 await open('/workspace/seller/orders');await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(reads.length,0);assert.equal(mutations.length,0);
 enabled=true;await page.reload();await status();await card('ACCEPT').waitFor();assert.equal(await cards.count(),2);
 // Actually offline browser, not just simulated event. Detached old form cannot send.
 await page.evaluate(()=>window.oldStaffForm=document.querySelector('[data-commercial-operation=ACCEPT] form'));
 const n=reads.length;await ctx.setOffline(true);await cards.waitFor({state:'detached'});assert.equal(await panel.getByText('Private synthetic ACCEPT',{exact:true}).count(),0);assert.equal(await refresh.isDisabled(),true);
 await page.evaluate(()=>window.oldStaffForm.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true})));assert.equal(mutations.length,0);assert.equal(reads.length,n);
 await ctx.setOffline(false);await panel.getByText(/फिर ऑनलाइन हैं/).waitFor();assert.equal(await cards.count(),0);assert.equal(reads.length,n);
 await checkKeyboardRefresh(2);await card('ACCEPT').waitFor();drop='ACCEPT';await click('ACCEPT','ऑर्डर स्वीकार करें');await card('ACCEPT').getByText(/सर्वर की पुष्टि नहीं मिली/).waitFor();assert.equal(mutations.length,1);
 const first=mutations[0].key;await refresh.click();await status();await card('ACCEPT').waitFor();assert.equal(mutations.length,1);assert.equal(await card('ACCEPT').locator('[name=confirmed]').isChecked(),false);
 keepAcceptListed=true;
 await click('ACCEPT','ऑर्डर स्वीकार करें');
 const acceptReadback=panel.getByText('सर्वर ने ऑर्डर की मंज़ूरी की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।',{exact:true});
 await acceptReadback.waitFor({timeout:3500});
 assert.equal(await card('ACCEPT').locator('form').count(),0);
 assert.equal(mutations.length,2);assert.equal(mutations[1].key,first);
 show.ACCEPT=false;keepAcceptListed=false;
 await refresh.click();await card('ACCEPT').waitFor({state:'detached'});
 show.ACCEPT=true;
 await refresh.click();await acceptReadback.waitFor();
 assert.equal(await card('ACCEPT').locator('form').count(),0);
 assert.equal(mutations.length,2);
 show.ACCEPT=false;
 await refresh.click();await card('ACCEPT').waitFor({state:'detached'});
 console.log('PASS acknowledged seller approval stays read-only when its stale row stays or returns',width);
 // Separately authorized pack uses exact same ID after lost ACK/read-only refresh.
 await card('PACK').waitFor();assert.equal(await card('PACK').locator('[name=evidence]').count(),0);drop='PACK';await click('PACK','पैकिंग दर्ज करें');await card('PACK').getByText(/सर्वर की पुष्टि नहीं मिली/).waitFor();assert.equal(mutations.length,3);await refresh.click();await status();assert.equal(mutations.length,3);keepPackListed=true;
 let packStarted,releasePack;
 const packObserved=new Promise(resolve=>{packStarted=resolve;});
 const packWaiting=new Promise(resolve=>{releasePack=resolve;});
 hold={op:'PACK',seen:packStarted,wait:packWaiting};
 try{
  await card('PACK').locator('[name=confirmed]').check();
  await card('PACK').getByRole('button',{name:'पैकिंग दर्ज करें'}).focus();
  await page.keyboard.press('Enter');
  await packObserved;
  assert.equal(await refresh.evaluate(button=>document.activeElement===button),true,'packing must retain a reachable keyboard target');
  await card('PACK').getByText('पैकिंग का रिकॉर्ड सर्वर से जाँच रहे हैं…',{exact:true}).waitFor({timeout:4000});
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  await page.keyboard.press('Enter');
  assert.equal(mutations.length,4);
 }finally{releasePack();}
 const packReadback=panel.getByText('सर्वर ने पैकिंग की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।',{exact:true});
 await packReadback.waitFor();
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
 assert.equal(await card('PACK').locator('form').count(),0);
 assert.equal(await card('PACK').getByText('इस ऑर्डर की पैकिंग की पुष्टि मिल चुकी है। इसे फिर दर्ज न करें।',{exact:true}).count(),1);
 await refresh.click();await packReadback.waitFor();
 assert.equal(await card('PACK').getByRole('button',{name:'पैकिंग दर्ज करें'}).count(),0);
 assert.equal(mutations.length,4);assert.equal(mutations[2].key,mutations[3].key);
 show.PACK=false;
 await refresh.click();await card('PACK').waitFor({state:'detached'});
 show.PACK=true;
 await refresh.click();await packReadback.waitFor();
 assert.equal(await card('PACK').locator('form').count(),0);
 assert.equal(mutations.length,4);
 show.PACK=false;keepPackListed=false;
 // A delayed seller approval read can regress farther back than the packing queue.
 data.ACCEPT[0]=P;show.ACCEPT=true;
 await refresh.click();
 try{
  await card('ACCEPT').waitFor();
  assert.equal(await card('ACCEPT').locator('form').count(),0);
  await packReadback.waitFor({timeout:3000});
  assert.equal(await card('ACCEPT').getByText('इस ऑर्डर की पैकिंग की पुष्टि मिल चुकी है। इसे फिर दर्ज न करें।',{exact:true}).count(),1);
  assert.equal(await card('ACCEPT').getByRole('button',{name:'ऑर्डर स्वीकार करें'}).count(),0);
  assert.equal(mutations.length,4);
 }finally{data.ACCEPT[0]=A;show.ACCEPT=false;}
 console.log('PASS acknowledged seller packing does not become writable when an old queue row stays or returns',width);
 // Exact same-ID explicit online HANDOVER replay, proof never retained.
 actor=C;await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await open('/workspace/franchise/pickup-proof');await status();await checkKeyboardRefresh(1);await card('HANDOVER').waitFor();drop='HANDOVER';await card('HANDOVER').locator('[name=proof]').fill(proof);await click('HANDOVER','सामान सौंपना दर्ज करें');await card('HANDOVER').getByText(/सर्वर की पुष्टि नहीं मिली/).waitFor();assert.equal(await card('HANDOVER').locator('[name=proof]').inputValue(),'');assert.equal(mutations.length,5);
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true,'uncertain handover must focus the queue refresh');
 assert.equal(await card('HANDOVER').locator('button[type=submit]').isDisabled(),true);
 // The refreshed server list omits a held order. Its absence cannot confirm handover.
 show.HANDOVER=false;
 await refresh.press('Enter');await status();
 assert.equal(await card('HANDOVER').count(),0);
 assert.equal(await panel.getByText('काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।',{exact:true}).count(),0);
 assert.equal(mutations.length,5);
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
 // A changed work row cannot reuse a request for the earlier physical handover.
 show.HANDOVER=true;
 handoverQuantity=2;
 await refresh.press('Enter');await status();
 const changedWork=card('HANDOVER');
 await changedWork.getByText('ऑर्डर का विवरण बदल गया है। पहले भेजे गए अनुरोध की स्थिति जाँचें। ग्राहक से प्रमाण फिर न माँगें।',{exact:true}).waitFor({timeout:3000});
 assert.equal(await changedWork.locator('form,[name=proof]').count(),0);
 assert.equal(mutations.length,5);
 handoverQuantity=1;
 handoverParcelCheck=true;
 await refresh.press('Enter');await status();
 assert.match(await changedWork.innerText(),/ग्राहक से प्रमाण फिर न माँगें/,'a new parcel check cannot replace an unresolved handover request');
 assert.equal(await changedWork.locator('form,[name=proof]').count(),0);
 assert.equal(mutations.length,5);
 handoverParcelCheck=false;
 console.log('PASS uncertain handover does not permit a retry against changed work details or parcel rules',width);
 // A separately verified eligible row may explicitly retry the original request.
 await refresh.press('Enter');await status();assert.equal(mutations.length,5);
 await card('HANDOVER').locator('[name=proof]').fill(proof);
 console.log('PASS uncertain handover focuses refresh and a missing row does not allow resubmission or imply completion',width);
 keepHandoverListed=true;
 await click('HANDOVER','सामान सौंपना दर्ज करें');
 const handoverReadback=panel.getByText('सर्वर ने सामान सौंपने की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।',{exact:true});
 await handoverReadback.waitFor();
 assert.equal(await card('HANDOVER').locator('form,[name=proof]').count(),0);
 assert.equal(await card('HANDOVER').getByText('इस ऑर्डर का सामान सौंपने की पुष्टि मिल चुकी है। ग्राहक का प्रमाण फिर न माँगें।',{exact:true}).count(),1);
 await refresh.click();await handoverReadback.waitFor();
 assert.equal(await card('HANDOVER').locator('[name=proof]').count(),0);
 assert.equal(mutations.length,6);assert.equal(mutations[4].key,mutations[5].key);
 show.HANDOVER=false;
 await refresh.click();await card('HANDOVER').waitFor({state:'detached'});
 show.HANDOVER=true;
 await refresh.click();await handoverReadback.waitFor();
 assert.equal(await card('HANDOVER').locator('form,[name=proof]').count(),0);
 assert.equal(mutations.length,6);
 keepHandoverListed=false;
 console.log('PASS acknowledged handover stays read-only without re-requesting proof on a delayed queue',width);
 // Another order: an unapproved counter can read the hold but cannot submit proof.
 data.HANDOVER[0]=H2;show.HANDOVER=true;
 trainingStatus='REVIEW_REQUIRED';
 const handover=card('HANDOVER');
 const trainingHold=handover.getByText(/प्रशिक्षण की अलग मंज़ूरी चाहिए/);
 await refresh.click();
 await trainingHold.waitFor();
 assert.equal(await handover.locator('form').count(),0);

 trainingStatus='VERIFIED';
 await refresh.click();
 await handover.locator('[name=proof]').fill(proof);
 trainingStatus='REVIEW_REQUIRED';
 await click('HANDOVER','सामान सौंपना दर्ज करें');
 await trainingHold.waitFor();
 assert.equal(await handover.locator('form').count(),0);
 assert.equal(mutations.length,6,'revocation after the queue read must prevent a handover write');

 trainingStatus='VERIFIED';
 await refresh.click();
 await handover.locator('[name=proof]').fill(proof);
 handoverQuantity=2;
 await click('HANDOVER','सामान सौंपना दर्ज करें');
 await panel.getByText('ऑर्डर का विवरण बदल गया है। सामान सौंपना दर्ज नहीं हुआ। नया विवरण फिर मिलाएँ।',{exact:true}).waitFor();
 assert.equal(await handover.locator('dd').nth(1).textContent(),'2');
 assert.equal(await handover.locator('[name=proof]').inputValue(),'');
 assert.equal(await handover.locator('[name=confirmed]').isChecked(),false);
 assert.equal(mutations.length,6,'changed quantity must require a fresh physical confirmation');
 console.log('PASS counter handover stops on changed quantity and requires fresh confirmation',width);
 // Different order, same exact actor handover; lose connection while request in flight.
 data.HANDOVER[0]=H2;show.HANDOVER=true;await refresh.click();await status();await card('HANDOVER').waitFor();let seen,release;const observed=new Promise(r=>seen=r),wait=new Promise(r=>release=r);hold={op:'HANDOVER',seen,wait};await card('HANDOVER').locator('[name=proof]').fill(proof);await click('HANDOVER','सामान सौंपना दर्ज करें');await observed;assert.equal(mutations.length,7);
 await card('HANDOVER').getByText('सामान सौंपने का रिकॉर्ड सर्वर से जाँच रहे हैं…',{exact:true}).waitFor({timeout:4000});
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
 assert.equal(await card('HANDOVER').locator('[name=proof]').inputValue(),'');
 await ctx.setOffline(true);await cards.waitFor({state:'detached'});assert.equal(await panel.locator('[name=proof]').count(),0);assert.equal(await panel.getByText('Private synthetic HANDOVER',{exact:true}).count(),0);
 release();await ctx.setOffline(false);await panel.getByText(/फिर ऑनलाइन हैं/).waitFor();assert.equal(await panel.getByText('काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।').count(),0);
 await refresh.click();await status();assert.equal(await cards.count(),0);assert.equal(mutations.length,7);
 // Account change before delayed read/response cannot resurrect previous rows.
 actor=X;await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await open('/workspace/franchise/pickup-proof');await status();assert.equal(await cards.count(),0);assert.equal(await panel.getByText('Private synthetic HANDOVER',{exact:true}).count(),0);assert.equal(mutations.length,7);
 // Exercise the real seller component with isolated, mutable owner queues.
 await page.evaluate(async ({seller,entry})=>{
  const {mountCityCommercialOperations}=await import('/gramsetu/marketplace/city-commercial-operations.js');
  const target=document.createElement('section');target.id='qa-decisions';document.body.prepend(target);
  const qa=window.decisionQA={writes:[],entry,reads:0,rows:[entry]};
  qa.mount=()=>{
   qa.actor=seller;qa.panel?.dispose();
   qa.panel=mountCityCommercialOperations(target,'seller','orders',{
    enabled:true,mode:'test',reviewedTestOperations:['ACCEPT'],getSession:async()=>({user:{id:seller}}),
    callRpc:async(name,args)=>{
     if(name==='list_my_city_commercial_operations_work'){
      qa.reads++;
      if(qa.hold){qa.hold=false;await new Promise(resolve=>{qa.release=resolve;});}
      if(qa.fail)throw Error('synthetic unavailable');
      return {actor_id:qa.actor,mode:'test',operation:'ACCEPT',rows:qa.rows};
     }
     qa.writes.push(name);return args.p_order_id;
    },
    declineTestOrder:async args=>{
     qa.writes.push('decline');return {orderId:args.orderId,status:'SELLER_REJECTED',releasedQuantity:entry.quantity};
    }
   });
  };
 },{seller:S,entry:row('ACCEPT')});
 const decisions=page.locator('#qa-decisions');
 for(const invalid of ['2026-02-30T10:00:00Z','2025-02-29T10:00:00Z','2026-12-24','2026-12-24T24:00:00Z',
   '2026-12-24T10:00:00+14:01','2026-12-24T10:00:00.0000001Z','array-id']){
  await page.evaluate(invalid=>{
   const q=decisionQA;
   q.rows=[invalid==='array-id'?{...q.entry,order_id:[q.entry.order_id]}:{...q.entry,opens_at:invalid}];q.mount();
  },invalid);
  await page.waitForFunction(()=>!document.querySelector('#qa-decisions [aria-disabled=true]'));
  assert.equal(await decisions.getByRole('checkbox').count(),0,invalid);
 }
 for(const decline of [false,true]){
  const action=decisions.getByRole('button',{name:decline?'ऑर्डर अस्वीकार करें':'ऑर्डर स्वीकार करें',exact:true});
  for(const event of ['pagehide','visibilitychange']){
   await page.evaluate(()=>{
    const q=decisionQA;q.fail=false;q.rows=[{...q.entry,opens_at:'2024-02-29T12:00:00+05:30'}];q.writes=[];q.mount();
   });
   await action.waitFor({timeout:4000});
   await page.evaluate(()=>{decisionQA.hold=true;decisionQA.release=null;});
   const confirm=decisions.getByRole('checkbox').nth(decline?1:0);
   await confirm.check();await action.press('Enter');
   await page.waitForFunction(()=>!!decisionQA.release,null,{timeout:4000});
   await page.evaluate(async event=>{
    if(event==='pagehide'){
     window.dispatchEvent(new Event(event));window.dispatchEvent(new Event('pageshow'));
    }else{
     Object.defineProperty(document,'hidden',{configurable:true,value:true});
     document.dispatchEvent(new Event(event));delete document.hidden;document.dispatchEvent(new Event(event));
    }
    decisionQA.release();
    await new Promise(resolve=>setTimeout(resolve,0));
   },event);
   assert.deepEqual(await page.evaluate(()=>decisionQA.writes),[],event);
   assert.equal(await action.count(),0);
   const reads=await page.evaluate(()=>decisionQA.reads);
   await decisions.locator('[data-commercial-refresh]').press('Enter');await action.waitFor({timeout:4000});
   assert.equal(await confirm.isChecked(),false);
   assert.equal(await page.evaluate(()=>decisionQA.reads),reads+1);
   await confirm.check();await action.press('Enter');
   await page.waitForFunction(()=>decisionQA.writes.length===1);
   assert((await page.evaluate(()=>decisionQA.reads))>=reads+2);
  }
  for(const patch of [{quantity:2},{location_name:'Moved'},{product_name_snapshot:'Other'},
   {opens_at:'2026-12-24T00:00:00.000001Z'},{verification_status:'CHECKOUT_REVIEW_REQUIRED'},'missing','failed','foreign','duplicate','mutated','valid']){
   await page.evaluate(()=>{const q=decisionQA;q.fail=false;q.rows=[{...q.entry}];q.writes=[];q.mount();});
   await action.waitFor({timeout:4000});
   await page.evaluate(patch=>{
    const q=decisionQA;q.fail=patch==='failed';
    if(patch==='mutated'){q.rows[0].quantity++;return;}
    if(patch==='foreign')q.actor=q.entry.order_id;
    if(patch==='duplicate'){q.rows.push({...q.entry});return;}
    q.rows=patch==='missing'?[]:[{...q.entry,...(typeof patch==='object'?patch:{})}];
   },patch);
   await decisions.getByRole('checkbox').nth(decline?1:0).check();
   await action.press('Enter');
   await page.waitForFunction(()=>decisionQA.writes.length||document.getElementById('qa-decisions').innerText.includes('निर्णय नहीं भेजा'),null,{timeout:4000});
   assert.deepEqual(await page.evaluate(()=>decisionQA.writes),patch==='valid'?[decline?'decline':methods.ACCEPT]:[],JSON.stringify(patch));
  }
 }
 await page.evaluate(()=>decisionQA.panel.dispose());
 console.log('PASS seller first accept/decline checks fresh queue before dispatch',width);
 assert.deepEqual(errors,[]);await ctx.close();console.log('PASS actual rich seller ACCEPT/PACK and franchise HANDOVER: offline DOM purge, explicit refresh, exact same-ID retry, no late false success/account disclosure, training revoked before submit',width);
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});try{for(const width of [1440,390,320])await run(browser,width);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
