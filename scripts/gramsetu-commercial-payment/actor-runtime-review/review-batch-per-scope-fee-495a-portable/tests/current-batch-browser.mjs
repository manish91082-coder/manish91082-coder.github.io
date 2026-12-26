/** Intercepted exact 495a rich shell + narrowly corrected split-fee module; no real provider, DB,
 * real user or external calls. Native V4 is separately reviewed fixture only. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';import{execFileSync}from'node:child_process';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {createRequire} from 'node:module';import {dirname,join,resolve} from 'node:path';import {fileURLToPath}from'node:url';
const here=dirname(fileURLToPath(import.meta.url)),pkg=resolve(here,'..'),repo=process.env.GS_BASE_REPO||resolve(pkg,'../gramsetu-city-mvp-work');
const sha=process.env.GS_BASE_SHA||'495a7d2b622a55a288cae5de72e938b6a914b343',origin='https://gs-current-batch.invalid',prefix='/gramsetu/marketplace/';
assert.match(sha,/^[a-f0-9]{40}$/);assert.equal(execFileSync('git',['-C',repo,'rev-parse',sha],{encoding:'utf8'}).trim(),sha);
const {chromium}=createRequire(join(repo,'gramsetu/marketplace/e2e/package.json'))('playwright'),hash=x=>createHash('sha256').update(x).digest('hex');
const dir=process.env.GS_RUNTIME_ROOT||join(pkg,'source-overlay/gramsetu/marketplace'),overlay=new Map();
overlay.set('rich-city-shell.js',execFileSync('git',['-C',repo,'show',sha+':gramsetu/marketplace/rich-city-shell.js']));overlay.set('rich-batch-action-test.mjs',await readFile(join(dir,'rich-batch-action-test.mjs')));
assert.equal(hash(overlay.get('rich-batch-action-test.mjs')),'03981594bbbebcf20a7d37f9779f8fdfea9029e6722ab541b1004534e6ad52de','reviewed batch action module changed');
assert.match(overlay.get('rich-city-shell.js').toString(),/if\(\['\/workspace\/customer\/cart','\/workspace\/customer\/orders','\/workspace\/seller\/orders','\/workspace\/franchise\/pickup-proof'\]\.includes\(p\)&&localBuild\.RICH_CITY_BATCH_TEST_UI_BUILD&&active\(\)\)\{/);

const tracked=new Set(execFileSync('git',['-C',repo,'ls-tree','-r','--name-only',sha,'gramsetu/marketplace'],{encoding:'utf8',maxBuffer:16e6}).trim().split('\n'));
const source=new Map(),gitRead=n=>{
 const f='gramsetu/marketplace/'+n;if(!tracked.has(f))return null;
 if(!source.has(n))source.set(n,execFileSync('git',['-C',repo,'show',sha+':'+f],{maxBuffer:20e6}));return source.get(n);
};
const runtime=hash(Buffer.concat([...overlay.values(),gitRead('rich-city-build.js'),gitRead('rich-batch-current-status-test.mjs')]));
const manifest={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha:sha,audience:'full_synthetic',reviewSha256:runtime,routes:{guest:[],private:[],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}};
const json=JSON.stringify(manifest),cfg={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha:sha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:json,routeManifestSha256:hash(json)};
const id=n=>'11111111-1111-4111-8111-'+n.toString().padStart(12,'0'),A=id(1),B=id(2),batch=id(3),sa=id(4),sb=id(5),slota=id(6),slotb=id(7),sellerA=id(8),sellerB=id(9),buyer=id(10),seller=id(11),counter=id(12),receiptId=id(13);
const mime=n=>n.endsWith('.html')?'text/html; charset=utf-8':/\.m?js$/.test(n)?'text/javascript':n.endsWith('.css')?'text/css':n.endsWith('.json')?'application/json':n.endsWith('.svg')?'image/svg+xml':'application/octet-stream';
function batchData(amount=3000,fee=500,wrongSlot=false,wrongSeller=false,acceptedOrder=A,feeB=0,feeAggregate=fee+feeB){
 const items=[{order_id:A,offer_scope_id:sa,pickup_slot_id:wrongSlot?slotb:slota,seller_id:sellerA,total_minor:amount,pickup_fee_minor:fee,separate_payment_obligation:true},{order_id:B,offer_scope_id:sb,pickup_slot_id:slotb,seller_id:wrongSeller?sellerA:sellerB,total_minor:3000,pickup_fee_minor:feeB,separate_payment_obligation:true}];
 return {receipt:{mode:'test',currency:'INR',payment_model:'SEPARATE_CANONICAL_ORDER_PAYMENTS',batch_id:id(14),batch_request_id:batch,order_count:2,total_minor:amount+3000,total_pickup_fee_minor:feeAggregate,orders:items},orders:items.map(x=>({order_id:x.order_id,mode:'test',currency:'INR',seller_of_record_id:x.seller_id,amount_minor:x.total_minor,order_status:x.order_id===acceptedOrder?'SELLER_ACCEPTED':'SELLER_REJECTED',payment_status:'NOT_STARTED'}))};
}
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-background-networking']});
async function scenario({op='PAY_CONFIRM',width=390,closed=false,mismatch=false,wrongSlot=false,wrongSeller=false,wrongActor=false,wrongAccepted=false,wrongReview=false,wrongReceipt=false,wrongReceiptFee=false,wrongFeeSwap=false,wrongFeeExtra=false,wrongFeeAggregate=false,uncertain=false}={}){
 const role=['PACK','ACCEPT'].includes(op)?'SELLER':op==='HANDOVER'?'COUNTER':'BUYER',actor=role==='COUNTER'?counter:role==='SELLER'?seller:buyer,path=op==='HANDOVER'?'/workspace/franchise/pickup-proof':role==='SELLER'?'/workspace/seller/orders':'/workspace/customer/orders';
 const kp=generateKeyPairSync('ed25519'),approval={version:'GS_RICH_BATCH_TEST_V1',mode:'test',sourceSha:sha,routeManifestSha256:cfg.routeManifestSha256,origin,reviewSha256:wrongReview?'f'.repeat(64):runtime,publicKey:Buffer.from(kp.publicKey.export({format:'jwk'}).x,'base64url').toString('base64')};
 const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'}),calls=[],errors=[];let recoveryRequest=null,recoveryDigest=null;page.on('pageerror',e=>errors.push(e.name));let cap;
 try{
 await page.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();const reply=(v,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
  if(u.pathname.startsWith(prefix)&&q.method()==='GET'){
   const n=u.pathname.slice(prefix.length)||'index.html';
   if(n.includes('..')||!/^[-A-Za-z0-9_./]+$/.test(n))return route.fulfill({status:404});
   let bytes=n==='index.html'?gitRead('rich-city-index.html'):overlay.get(n)||gitRead(n);if(!bytes)return route.fulfill({status:404});
   if(n==='index.html')bytes=Buffer.from(bytes.toString().replace(/<link rel="preconnect"[^>]*>/g,''));
   if(n==='rich-city-build.js'){
    let code=bytes.toString().replace('export const RICH_CITY_BUILD=null;','export const RICH_CITY_BUILD='+JSON.stringify(cfg)+';');
    if(!closed)code=code.replace('export const RICH_CITY_BATCH_TEST_UI_BUILD=null;','export const RICH_CITY_BATCH_TEST_UI_BUILD='+JSON.stringify(approval)+';');bytes=Buffer.from(code);
   }
   return route.fulfill({status:200,contentType:mime(n),body:bytes});
  }
  if(u.pathname==='/api/gramsetu/auth/session'&&q.method()==='POST')return reply({userId:actor,expiresAtMs:Date.now()+120000});
  if(u.pathname.startsWith('/api/gramsetu/local-test/batch/')&&q.method()==='POST'){
   const method=u.pathname.split('/').at(-1),v=q.postDataJSON();assert.equal(q.headers()['x-gramsetu-expected-actor'],actor);calls.push([method,v]);
   if(method==='AUTHORIZE'){
    assert.deepEqual(v,{path});const payload=JSON.stringify({version:'GS_PICKUP_BATCH_CAP_V1',mode:'test',actor:wrongActor?id(99):actor,session:'d'.repeat(64),profile:id(18),role,path,sourceSha:sha,routeManifestSha256:cfg.routeManifestSha256,origin,batchRequest:batch,scopeA:sa,slotA:slota,scopeB:sb,slotB:slotb,order:A,operation:op,expiresAtMs:Date.now()+90000});cap={payload,signature:sign(null,Buffer.from(payload),kp.privateKey).toString('base64')};return reply(cap);
   }
   assert.deepEqual(v.cap,cap);
   if(method==='READ')return reply(op==='PAY_CONFIRM'?batchData(mismatch?3100:3000,wrongFeeSwap?0:500,wrongSlot,wrongSeller,wrongAccepted?B:A,wrongFeeSwap||wrongFeeExtra?500:0,wrongFeeAggregate||wrongFeeExtra?1000:500):op==='RECOVER'?{order_id:A,order_status:'PACKED',payment_status:'CAPTURED',proof_reissue_possible:true,amount_minor:mismatch?3100:3000,mode:'test'}:{order:A,status:op==='PACK'?'PAYMENT_PENDING':'PACKED',amount_minor:mismatch?3100:3000,quantity:1,mode:'test'});
   if(method==='CONFIRM_PAYMENT'){assert.deepEqual(v.args,{confirmed:true,order:A,amountMinor:3000});return uncertain?reply({},503):reply({order:A,amountMinor:3000,status:'CONFIRMED_TEST_ONLY'});}
   if(method==='PACK'||method==='HANDOVER'){assert.equal(v.args.confirmed,true);assert.equal(v.args[method==='PACK'?'evidence':'rawProof'],'c'.repeat(64));return reply({order_id:A,[method==='PACK'?'pack_recorded':'handover_recorded']:true});}
   if(method==='AUTHORIZE_REISSUE'){assert.equal(v.args.order,A);assert.equal(v.args.confirmed,true);assert.equal(v.args.email,'fixture-buyer@example.invalid');if(v.args.password==='bad-test')return reply({approved:false});assert.equal(v.args.password,'synthetic-password-only');recoveryRequest=v.args.request;return reply({approved:true,order:A,request:recoveryRequest});}
   if(method==='REISSUE'){assert.deepEqual(Object.keys(v.args).sort(),['confirmed','hash','request']);assert.equal(v.args.request,recoveryRequest);assert.equal(v.args.confirmed,true);assert.match(v.args.hash,/^[a-f0-9]{64}$/);recoveryDigest=v.args.hash;return reply(A);}
   if(method==='RECEIPT')return reply({id:receiptId,orderId:A,mode:'test',testOnly:true,taxInvoice:false,method:'ONLINE',captureMinor:mismatch?3100:3000,currency:'INR',documentNumber:wrongReceipt?'QA-RECEIPT-'+id(99):'QA-RECEIPT-'+receiptId,quantity:1,unitMinor:2500,subtotalMinor:2500,taxMinor:0,fulfilmentMinor:wrongReceiptFee?400:500});
   throw Error('unexpected exact local method '+method);
  }
  return route.fulfill({status:403});
 });
 await page.goto(origin+prefix+'#'+path);await page.waitForFunction(()=>!!window.__gsRichCityShell);await page.waitForLoadState('networkidle');
 const pane=page.locator('[data-rich-batch-test=true]');
 if(closed||mismatch||wrongSlot||wrongSeller||wrongActor||wrongAccepted||wrongReview||wrongReceipt||wrongReceiptFee||wrongFeeSwap||wrongFeeExtra||wrongFeeAggregate){
  await page.waitForTimeout(350);assert.equal(await pane.count(),0);assert.ok(!calls.some(x=>!['AUTHORIZE','READ','RECEIPT'].includes(x[0])));if(closed||wrongReview)assert.equal(calls.length,0);
 }else{
  await pane.waitFor();if(op==='RECEIPT'){await pane.getByText('मूल टेस्ट भुगतान पावती',{exact:true}).waitFor();assert.match(await pane.textContent(),/₹30\.00/);assert.equal(await pane.getByRole('button').count(),0);}
  else if(op==='RECOVER'){
   const b=pane.getByRole('button',{name:'सुरक्षित नया टेस्ट प्रमाण माँगें'});await b.waitFor();assert.equal(await pane.locator('output').count(),0);
   await pane.getByLabel('खाते का टेस्ट ईमेल').fill('fixture-buyer@example.invalid');await pane.getByLabel('टेस्ट पासवर्ड फिर भरें').fill('bad-test');await pane.getByRole('checkbox').check();await b.click();await pane.getByText('टेस्ट पहचान फिर जाँचें।').waitFor();assert.equal(calls.filter(x=>x[0]==='REISSUE').length,0);
   await pane.getByLabel('टेस्ट पासवर्ड फिर भरें').fill('synthetic-password-only');await pane.getByRole('checkbox').check();await b.click();await pane.getByText(/नया टेस्ट प्रमाण दर्ज है/).waitFor();
   assert.equal(await pane.locator('output').count(),0);assert.equal(calls.filter(x=>x[0]==='REISSUE').length,1);
   await pane.getByRole('button',{name:'मेरा एकबारगी नया टेस्ट प्रमाण दिखाएँ'}).click();const raw=await pane.locator('output').textContent();assert.match(raw,/^[0-9a-f]{64}$/);assert.equal(hash(raw),recoveryDigest);assert.ok(!JSON.stringify(calls).includes(raw));
   await page.goto(origin+prefix+'#/');await page.waitForTimeout(250);assert.equal(await page.locator('output[aria-label="नया एकबारगी टेस्ट प्रमाण"]').count(),0);
  }
  else{
   const name=op==='PACK'?'टेस्ट पैकिंग दर्ज करें':op==='HANDOVER'?'टेस्ट सामान सौंपना दर्ज करें':'केवल स्वीकृत ₹30.00 टेस्ट पुष्टि',button=pane.getByRole('button',{name,exact:true});
   await button.waitFor();if(op==='PACK'||op==='HANDOVER')await pane.getByLabel(op==='PACK'?'टेस्ट पैकिंग प्रमाण SHA-256':'ग्राहक से मिला नया 64-अक्षर प्रमाण').fill('c'.repeat(64));
   const action=op==='PAY_CONFIRM'?'CONFIRM_PAYMENT':op;await button.click();assert.equal(calls.filter(x=>x[0]===action).length,0);
   await pane.getByRole('checkbox').check();await button.click();
   await pane.getByText(uncertain?/स्थिति अनिश्चित/:op==='PACK'?/टेस्ट पैकिंग सर्वर/:op==='HANDOVER'?/टेस्ट सामान सौंपना सर्वर/:/स्वीकृत टेस्ट पुष्टि दर्ज/).waitFor();
   assert.equal(calls.filter(x=>x[0]===action).length,1);assert.equal(await pane.getByRole('button',{name,exact:true}).count(),0);
  }
 }
 assert.deepEqual(errors,[]);console.log('PASS exact current rich batch',JSON.stringify({op,width,closed,mismatch,wrongSlot,wrongSeller,wrongActor,wrongAccepted,wrongReview,wrongReceipt,wrongReceiptFee,wrongFeeSwap,wrongFeeExtra,wrongFeeAggregate,uncertain}),calls.map(x=>x[0]).join(','));
 }finally{await page.close();}
}
try{
 await scenario({closed:true});await scenario({op:'PAY_CONFIRM',width:1440});await scenario({mismatch:true});await scenario({wrongSlot:true});await scenario({wrongSeller:true});await scenario({wrongAccepted:true});await scenario({wrongFeeSwap:true});await scenario({wrongFeeExtra:true});await scenario({wrongFeeAggregate:true});await scenario({wrongReview:true});await scenario({uncertain:true});
 await scenario({op:'RECEIPT'});await scenario({op:'RECEIPT',wrongReceipt:true});await scenario({op:'RECEIPT',wrongReceiptFee:true});
 await scenario({op:'PACK'});await scenario({op:'PACK',mismatch:true});await scenario({op:'HANDOVER'});await scenario({op:'HANDOVER',wrongActor:true});await scenario({op:'RECOVER'});await scenario({op:'RECOVER',mismatch:true});
}finally{await browser.close();}
