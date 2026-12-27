// Actual Chromium rendering with intercepted synthetic RPC. No hosted or native claim.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-original-counter.invalid',base=origin+'/gramsetu/marketplace/';
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',C=id(1),X=id(2),O=id(3),B=id(4),D=id(5),sourceSha='a'.repeat(40),proof='b'.repeat(64);
const sha=x=>createHash('sha256').update(x).digest('hex'),methods={stock:'list_my_city_commercial_stock_dashboard',queue:'list_my_city_commercial_operations_work',handover:'handover_city_commercial_pickup',receiptList:'list_my_city_commercial_customer_receipt_orders',receipt:'read_my_city_commercial_customer_receipt'};
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const originals=[['/workspace/franchise/operations','/workspace/franchise/pickup-proof'],['/workspace/partner/tasks','/workspace/partner/pickup-proof'],['/workspace/partner/deliveries','/workspace/partner/pickup-proof']];
async function run(browser,width,commitOnLost){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=C,stock=true,read=false,write=false,delivered=false;const calls=[],errors=[];
 const now=Date.now(),time=new Date(now).toISOString();
 const opensAt=new Date(now-60000).toISOString(),closesAt=new Date(now+600000).toISOString();
 const receiptIdentity={orderId:O,orderNumber:'QA-ONLY-ORDER',productName:'QA Ujjain item',mode:'test'};
 const receiptRow={...receiptIdentity,createdAt:time};
 const receipt={id:D,...receiptIdentity,taxInvoice:false,testOnly:true,documentNumber:'QA-RECEIPT-'+D,sku:'QA-SKU',sellerName:'QA seller',journey:'PICKUP',currency:'INR',method:'ONLINE',quantity:1,unitMinor:2500,subtotalMinor:2500,taxMinor:100,fulfilmentMinor:0,captureMinor:2600,capturedAt:time,issuedAt:time};
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();
  const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
  if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);
   if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});
   if(h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);
   const n=u.pathname.split('/').at(-1),a=q.postDataJSON();assert.equal(q.method(),'POST');calls.push({n,actor,a});
   if(n===methods.stock){assert(stock);assert.deepEqual(a,{p_limit:20});assert.equal(u.pathname,'/api/gramsetu/ops/private/'+n);return json({value:{mode:'test',actor_id:actor,lots:[],dispatch:[],receive:[],history:[]}});}
   if(n===methods.queue){assert(read);assert.equal(u.pathname,'/api/gramsetu/aftercare/private/'+n);assert.deepEqual(a,{p_operation:'HANDOVER',p_limit:20});return json({value:{operation:'HANDOVER',mode:'test',actor_id:actor,rows:actor===C&&!delivered?[{order_id:O,order_number:'QA-ONLY-ORDER',product_name_snapshot:'QA Ujjain item',location_name:'QA Ujjain counter',quantity:1,order_status:'PACKED',verification_status:'PAYMENT_AND_SCOPE_VERIFIED',opens_at:opensAt,closes_at:closesAt}]:[]}});}
   if(n===methods.handover){assert(write&&actor===C&&!delivered);assert.equal(u.pathname,'/api/gramsetu/aftercare/private/'+n);assert.deepEqual(Object.keys(a).sort(),['p_confirmed','p_handover_id','p_order_id','p_raw_proof']);assert.equal(a.p_order_id,O);assert.equal(a.p_raw_proof,proof);assert.equal(a.p_confirmed,true);const attempts=calls.filter(x=>x.n===methods.handover);
    if(attempts.length===1){delivered=commitOnLost;return json({code:'ACK_LOST'},503);}
    assert.deepEqual(a,attempts[0].a);delivered=true;return json({value:{order_id:O,handover_recorded:true,handover_id:a.p_handover_id}});}
   if(n===methods.receiptList){assert.deepEqual(a,{p_limit:20});return json({value:actor===B&&delivered?[receiptRow]:[]});}
   if(n===methods.receipt){assert.equal(actor,B);assert(delivered);assert.deepEqual(a,{p_order:O});return json({value:receipt});}
   throw Error('unexpected '+n);
  }
  const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
  if(rel==='rich-city-build.js'){
   const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'c'.repeat(64),routes:{guest:[],private:[],operations:stock?[methods.stock]:[],auth:['session'],payment:[],packet:[],aftercare:read?[methods.queue,methods.receiptList,methods.receipt,...(write?[methods.handover]:[])]:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),cfg={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},stockUi=stock?{version:'GS_RICH_CATALOGUE_STOCK_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'d'.repeat(64),groups:['stockRead']}:null,care=read?{version:'GS_RICH_AFTERCARE_UI_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'e'.repeat(64),groups:['counterRead','receipt',...(write?['counterProof']:[])]}:null;
   return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(cfg)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD='+JSON.stringify(stockUi)+';export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD='+JSON.stringify(care)+';export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});
  }
  const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),link=panel.getByRole('link',{name:'आवंटित केंद्र पिकअप काम जाँचें'});p.on('pageerror',e=>errors.push(e.message));
 async function go(route){await p.goto(base+'#'+route);await p.reload();}
 for(const [route] of originals){await go(route);await panel.getByText('सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।').waitFor();await panel.getByText('केंद्र पिकअप की अलग सेवा अभी उपलब्ध नहीं है।').waitFor();assert.equal(await link.count(),0);assert.equal(await panel.locator('form').count(),0);}
 assert(calls.every(x=>x.n===methods.stock));
 read=true;
 for(const [route,target] of originals){await go(route);await panel.getByText('सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।').waitFor();assert.equal(await link.getAttribute('href'),'#'+target);assert.equal(await panel.locator('input[name=proof]').count(),0);}
 assert(calls.every(x=>x.n===methods.stock)); // no auto pickup reads/write
 // Exact independent counter read can exist without a stock grant.
 stock=false;await go(originals[0][0]);await link.waitFor();assert.equal(await panel.locator('[data-commercial-stock-refresh]').count(),0);await link.click();await panel.getByText('सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।').waitFor();await panel.getByText('QA Ujjain item').waitFor();assert.equal(await panel.locator('input[name=proof]').count(),0);
 // Only a separately admitted write group exposes the existing canonical proof form.
 write=true;await go(originals[2][0]);await link.click();
 const form=panel.locator('form'),proofInput=form.locator('input[name=proof]'),confirm=form.locator('input[name=confirmed]');
 const submit=form.getByRole('button',{name:'सामान सौंपना दर्ज करें'});
 const attempts=()=>calls.filter(x=>x.n===methods.handover);
 async function sendProof(){await proofInput.fill(proof);await confirm.check();await submit.click();}
 await proofInput.waitFor();
 assert.equal(await proofInput.getAttribute('type'),'password');
 await sendProof();
 await form.getByText(/सर्वर की पुष्टि नहीं मिली/).waitFor();
 assert.equal(await proofInput.inputValue(),'');
 assert.equal(await confirm.isChecked(),false);
 assert.equal(await submit.isDisabled(),true);
 await form.dispatchEvent('submit');
 assert.equal(attempts().length,1);

 await panel.getByRole('button',{name:'काम फिर देखें'}).click();
 if(commitOnLost){
  await panel.getByText('इस काम के लिए अभी कोई अधिकृत ऑर्डर नहीं।').waitFor();
  assert.equal(attempts().length,1);
  assert.equal(await panel.getByText('काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।').count(),0);
 }else{
  await proofInput.waitFor();
  assert.equal(await submit.isEnabled(),true);
  assert.equal(await confirm.isChecked(),false);
  await sendProof();
  await panel.getByText('काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।').waitFor();
  assert.equal(attempts().length,2);
 }
 assert.equal(await form.count(),0);
 assert(!(await panel.innerText()).includes(proof));
 const sent=attempts().length;
 actor=X;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await go(originals[1][0]);await link.click();await panel.getByText('इस काम के लिए अभी कोई अधिकृत ऑर्डर नहीं।').waitFor();assert.equal(await panel.locator('form').count(),0);assert(!(await panel.innerText()).includes('QA-ONLY-ORDER'));assert.equal(attempts().length,sent);

 actor=B;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
 await go('/workspace/customer/receipts');
 const openReceipt=panel.getByRole('button',{name:'पावती खोलें'});
 const refreshReceipt=panel.getByRole('button',{name:'पावती सूची फिर देखें'});
 // The order and payment share a millisecond. Issuance precedes capture by 1 µs.
 receipt.capturedAt=time.replace('Z','002Z');
 receipt.issuedAt=time.replace('Z','001Z');
 await openReceipt.press('Enter');
 await panel.getByText('पावती सत्यापित नहीं हुई।',{exact:false}).waitFor();
 assert.equal(await panel.locator('pre').count(),0);
 assert.equal(await panel.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).count(),0);
 assert(await refreshReceipt.evaluate(button=>button===document.activeElement));
 receipt.issuedAt=time.replace('Z','003Z');
 await refreshReceipt.press('Enter');
 await openReceipt.press('Enter');
 await panel.locator('pre').getByText(/QA-RECEIPT-/).waitFor();
 actor=X;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
 await go('/workspace/customer/receipts');
 await panel.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').waitFor();
 assert.equal(await panel.locator('pre').count(),0);
 assert.equal(attempts().length,sent);
 actor=C;
 await go('/workspace/partner/tasks/suffix');await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await link.count(),0);
 read=false;write=false;await go(originals[0][0]);await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await link.count(),0);assert.deepEqual(errors,[]);
 await ctx.close();console.log('PASS assigned counter lost acknowledgement requires fresh work, exact retry or no retry, owner-only receipt',width,commitOnLost?'committed':'uncommitted');
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w,w===390);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
