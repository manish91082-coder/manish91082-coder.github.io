import{test}from'node:test';import assert from'node:assert/strict';import{createHash,createHmac}from'node:crypto';import{resolve}from'node:path';import{readFile}from'node:fs/promises';import{pathToFileURL}from'node:url';
import{createBoundedRazorpayTestFetch,MAX_PROVIDER_JSON_BYTES}from'./bounded-razorpay-test-fetch.mjs';
const root=process.env.GS_PROVIDER_EXACT_ROOT||new URL('../exact',import.meta.url).pathname;
const gitSha=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
for(const [f,p]of Object.entries({'razorpay.mjs':'cc0ce3a76673bb984bf06719db829fadc82b8485','refund-worker.mjs':'5eef956030adeb7707db8c5d2e94b6a738cb43fc','cancellation-observer.mjs':'03d0ec61fe91493e385455a28414b75884e63a99'}))assert.equal(gitSha(await readFile(resolve(root,f))),p);
const{createCommercialPaymentService}=await import(pathToFileURL(resolve(root,'razorpay.mjs')));
const{createCommercialRefundWorker}=await import(pathToFileURL(resolve(root,'refund-worker.mjs')));
const{createCommercialCancellationObserver}=await import(pathToFileURL(resolve(root,'cancellation-observer.mjs')));
const conf={mode:'test',allowTest:true,allowRefunds:true,allowCancelReview:true,keyId:'rzp_test_FICTITIOUS1',keySecret:'fictitious-single-purpose-key-ONLY',webhookSecret:'fictitious-webhook-key-ONLY',accountId:'acc_FICTITIOUS1'};
const headers={Authorization:'Basic '+Buffer.from(conf.keyId+':'+conf.keySecret).toString('base64'),Accept:'application/json'};
const base='https://api.razorpay.com/v1',pay='pay_FICTITIOUS1',order='order_FICTITIOUS1',refund='rfnd_FICTITIOUS1';
const get=()=>({method:'GET',headers:{...headers},redirect:'error',signal:new AbortController().signal});
const post=body=>({...get(),method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
function response(url,body,head={'content-type':'application/json; charset=UTF-8'},extra={}){
 const r=new Response(body,{status:extra.status??200,headers:head});Object.defineProperty(r,'url',{value:extra.url??url});Object.defineProperty(r,'redirected',{value:extra.redirected??false});return r;
}
const strict=(fetchImpl,deadlineMs=200)=>createBoundedRazorpayTestFetch({enabled:true,...conf,fetchImpl,deadlineMs});
const err={message:'GS_TEST_PROVIDER_TRANSPORT_CLOSED'};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('default closed, live forbidden and TEST-key mismatch never invokes port',async()=>{
 let calls=0;const f=()=>{calls++;throw Error('unexpected')};
 for(const g of [createBoundedRazorpayTestFetch({fetchImpl:f}),createBoundedRazorpayTestFetch({enabled:true,mode:'live',fetchImpl:f})])await assert.rejects(g(base+'/payments/'+pay,get()),err);
 assert.throws(()=>createBoundedRazorpayTestFetch({enabled:true,...conf,keyId:'rzp_live_FICTITIOUS',fetchImpl:f}),err);assert.equal(calls,0)
});
test('fixed routes, exact request methods/body/auth and no forwarded arbitrary options',async()=>{
 let calls=0;const f=strict(async(u,o)=>{calls++;assert.equal(o.redirect,'error');assert.equal(o.headers['Accept-Encoding'],'identity');assert.equal(o.headers.Authorization,headers.Authorization);return response(u,'{"entity":"order"}')});
 const u=base+'/payments/'+pay;
 for(const [url,opt]of [[u+'?x=1',get()],[u+'%2f',get()],['https://evil.invalid/v1/payments/'+pay,get()],[base+'/orders/../payments/'+pay,get()],[base+'/payments/'+pay+'/capture',post({amount:100})],[base+'/settlements',get()],[u,{...get(),method:'DELETE'}],[u,{...get(),headers:{...headers,Authorization:'Basic bad'}}],[u,{...get(),body:'{}'}],[u,{...get(),redirect:'follow'}],[u,{...get(),credentials:'include'}],[base+'/orders',post({amount:100,currency:'USD',receipt:'gs_'+'a'.repeat(36),partial_payment:false})],[base+'/orders',post({amount:100,currency:'INR',receipt:'gs_'+'a'.repeat(36),partial_payment:true})],[base+'/orders',{...post({}),body:'{"amount":100,"amount":101,"currency":"INR","receipt":"gs_'+'a'.repeat(36)+'","partial_payment":false}'}]])await assert.rejects(f(url,opt),err);
 assert.equal(calls,0);
 for(const path of ['/payments/'+pay,'/payments/'+pay+'/refunds/'+refund,'/refunds/'+refund,'/orders/'+order,'/orders/'+order+'/payments'])assert.deepEqual(await(await f(base+path,get())).json(),{entity:'order'});
 assert.deepEqual(await(await f(base+'/orders',post({amount:100,currency:'INR',receipt:'gs_'+'a'.repeat(36),partial_payment:false}))).json(),{entity:'order'});
 await f(base+'/payments/'+pay+'/refund',post({amount:100,speed:'normal',receipt:'gr_'+'b'.repeat(36)}));assert.equal(calls,7)
});
test('invalid type, compressed payload, non-2xx, redirected or wrong URL, invalid UTF8/JSON and declared size deny',async()=>{
 const u=base+'/payments/'+pay;
 for(const g of [
  ()=>response(u,'{}',{'content-type':'text/html'}),
  ()=>response(u,'{}',{'content-type':'application/json','content-encoding':'gzip'}),
  ()=>response(u,'{}',{'content-type':'application/json','content-length':String(MAX_PROVIDER_JSON_BYTES+1)}),
  ()=>response(u,'{}',{'content-type':'application/json','content-length':'3'}),
  ()=>response(u,'[]'),()=>response(u,'null'),()=>response(u,'{"x":'),()=>response(u,new Uint8Array([255])),
  ()=>response(u,'{}',undefined,{status:429}),()=>response(u,'{}',undefined,{redirected:true}),()=>response(u,'{}',undefined,{url:'https://evil.invalid'})
 ])await assert.rejects(strict(g)(u,get()),err)
});
test('oversized stream aborts and cancels, exact bounded matching response accepted',async()=>{
 const u=base+'/payments/'+pay;let canceled=0,pulls=0;
 const f=strict(()=>response(u,new ReadableStream({pull(c){pulls++;c.enqueue(new Uint8Array(65536));},cancel(){canceled++}})));
 await assert.rejects(f(u,get()),err);await wait(0);assert.equal(canceled,1);assert.ok(pulls<12);
 const text=JSON.stringify({v:'x'.repeat(MAX_PROVIDER_JSON_BYTES-8)});assert.equal(text.length,MAX_PROVIDER_JSON_BYTES);
 const good=strict(()=>response(u,text,{'content-type':'application/json','content-length':String(MAX_PROVIDER_JSON_BYTES)}));
 assert.equal((await(await good(u,get())).json()).v.length,MAX_PROVIDER_JSON_BYTES-8)
});
test('deadline includes body stream, dropped fetch and external abort; no retries',async()=>{
 const u=base+'/payments/'+pay;let calls=0,canceled=0,aborted=false;
 const f=strict((url,opt)=>{calls++;opt.signal.addEventListener('abort',()=>aborted=true,{once:true});return response(u,new ReadableStream({pull(){return new Promise(()=>{})},cancel(){canceled++}}))},30);
 await assert.rejects(f(u,get()),err);assert.equal(calls,1);assert.ok(aborted);await wait(0);assert.equal(canceled,1);
 let late=0;const h=strict(()=>{late++;return new Promise(()=>{})},30);await assert.rejects(h(u,get()),err);assert.equal(late,1);
 const c=new AbortController();const g=strict(()=>new Promise(()=>{}),1000);const a=g(u,{...get(),signal:c.signal});c.abort();await assert.rejects(a,err)
});
const uid=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
const IDs={buyer:uid(1),order:uid(2),payment:uid(3),claim:uid(4),refund:uid(5)};
const ctx={provider:'RAZORPAY',mode:'test',accountId:conf.accountId};
test('actual canonical payment service: invalid response after one order POST preserves unknown state; no retry',async()=>{
 let binding=null,posts=0,marks=0,commits=0,records=0;
 const store={authorize:async()=>({...ctx,allowed:true,durable:true,canonicalLedger:true,merchantVerified:true,salesEnabled:true}),
 claimIntent:async()=>binding??(binding={...ctx,orderId:IDs.order,paymentId:IDs.payment,buyerUserId:IDs.buyer,currency:'INR',amountMinor:3000,claimId:IDs.claim,state:'CLAIMED'}),
 completeIntent:async()=>{commits++;throw Error('unexpected')},markAmbiguous:async()=>{marks++;binding={...binding,state:'REVIEW'}},
 findBuyerIntent:async()=>binding,findProviderIntent:async()=>binding,findRefundBinding:async()=>null,recordEvidence:async()=>{records++;return{result:'COMMITTED'}}};
 const svc=createCommercialPaymentService({config:conf,store,fetchImpl:strict((url,o)=>{assert.equal(o.method,'POST');posts++;return response(url,new Uint8Array(MAX_PROVIDER_JSON_BYTES+1),{'content-type':'application/json'})})});
 const arg={principal:{userId:IDs.buyer},orderId:IDs.order};
 await assert.rejects(svc.start(arg),{code:'payment_creation_review_required'});assert.equal(binding.state,'REVIEW');
 await assert.rejects(svc.start(arg),{code:'payment_creation_review_required'});assert.deepEqual({posts,marks,commits,records},{posts:1,marks:1,commits:0,records:0})
});
test('actual canonical payment positive verified fetch + one authoritative observation; malformed next read does not commit',async()=>{
 let b,posts=0,records=0,bad=false;
 const store={authorize:async()=>({...ctx,allowed:true,durable:true,canonicalLedger:true,merchantVerified:true,salesEnabled:true}),
 claimIntent:async()=>b??(b={...ctx,orderId:IDs.order,paymentId:IDs.payment,buyerUserId:IDs.buyer,currency:'INR',amountMinor:3000,claimId:IDs.claim,state:'CLAIMED'}),
 completeIntent:async()=>b={...b,state:'OPEN',providerOrderId:order,providerOrderStatus:'created'},markAmbiguous:async()=>assert.fail('unexpected'),
 findBuyerIntent:async()=>b,findProviderIntent:async()=>b,findRefundBinding:async()=>null,recordEvidence:async(o)=>{records++;assert.equal(o.data.captureCandidate,true);return{result:'COMMITTED'}}};
 const svc=createCommercialPaymentService({config:conf,store,fetchImpl:strict((url,o)=>{
 if(o.method==='POST'){posts++;const body=JSON.parse(o.body);return response(url,JSON.stringify({entity:'order',id:order,amount:3000,amount_paid:0,amount_due:3000,currency:'INR',receipt:body.receipt,status:'created'}))}
 return response(url,bad?'malformed':JSON.stringify({entity:'payment',id:pay,order_id:order,amount:3000,currency:'INR',status:'captured',captured:true,amount_refunded:0}));
 })});
 const arg={principal:{userId:IDs.buyer},orderId:IDs.order};assert.equal((await svc.start(arg)).providerOrderId,order);
 const cb={...arg,providerPaymentId:pay,providerOrderId:order,signature:createHmac('sha256',conf.keySecret).update(order+'|'+pay).digest('hex')};
 assert.equal((await svc.checkout(cb)).result,'COMMITTED');bad=true;await assert.rejects(svc.checkout(cb),{code:'provider_transport_or_response_unconfirmed'});assert.deepEqual({posts,records},{posts:1,records:1})
});
test('actual canonical refund worker: failed body after one POST freezes, GET-only explicit reconciliation confirms exact provider binding',async()=>{
 let state='APPROVED',posts=0,marks=0,records=0,finalized=0,badPost=true,remote=false,boundId=null;
 const baseBinding={refundId:IDs.refund,claimId:IDs.claim,paymentId:IDs.payment,orderId:IDs.order,...ctx,providerPaymentId:pay,providerOrderId:order,currency:'INR',amountMinor:2500,priorRefundedMinor:0,paymentAmountMinor:3000};
 const binding=()=>({...baseBinding,state,providerRefundId:boundId});
 const store={claim:async()=>{if(state==='APPROVED')state='CLAIMED';return binding()},view:async()=>binding(),
 markReview:async()=>{marks++;state='REVIEW'},bind:async(o)=>{assert.equal(o.providerRefundId,refund);boundId=refund;state='BOUND';return binding()},
 recordEvidence:async(o)=>{records++;assert.equal(o.data.refundCandidate,true);state='REFUNDED';return{result:'COMMITTED'}},finalize:async()=>{finalized++;return true}};
 const receipt='gr_'+createHash('sha256').update(IDs.refund).digest('hex').slice(0,36);
 const refundEntity={entity:'refund',id:refund,payment_id:pay,amount:2500,currency:'INR',receipt,status:'processed'};
 const worker=createCommercialRefundWorker({config:conf,store,fetchImpl:strict((url,o)=>{
 if(o.method==='POST'){posts++;remote=true;assert.equal(JSON.parse(o.body).receipt,receipt);return response(url,badPost?'invalid':JSON.stringify(refundEntity))}
 if(url.endsWith('/refunds/'+refund))return response(url,JSON.stringify(refundEntity));
 return response(url,JSON.stringify({entity:'payment',id:pay,order_id:order,amount:3000,currency:'INR',status:'captured',captured:true,amount_refunded:remote?2500:0}));
 })});
 await assert.rejects(worker.issue({refundId:IDs.refund}),{code:'commercial_refund_reconciliation_required'});assert.equal(state,'REVIEW');
 assert.deepEqual(await worker.issue({refundId:IDs.refund}),{state:'REVIEW'});
 assert.deepEqual({posts,marks,records,finalized},{posts:1,marks:1,records:0,finalized:0});
 assert.deepEqual(await worker.reconcile({refundId:IDs.refund,providerRefundId:refund}),{state:'REFUNDED',returnClosed:true});
 assert.deepEqual({posts,marks,records,finalized},{posts:1,marks:1,records:1,finalized:1})
});
test('actual cancellation observer uses bounded GET only, incomplete response never commits or releases',async()=>{
 let commits=0,gets=0,invalid=false;
 const observer=createCommercialCancellationObserver({config:conf,fetchImpl:strict((url,o)=>{gets++;assert.equal(o.method,'GET');
 const data=url.endsWith('/payments')?{entity:'collection',count:1,items:invalid?[]:[{entity:'payment',id:pay,order_id:order,amount:3000,currency:'INR',amount_refunded:3000,status:'refunded',captured:true}]}:{entity:'order',id:order,status:'paid',currency:'INR',amount:3000,amount_paid:3000,amount_due:0,attempts:1};
 return response(url,JSON.stringify(data))}),runCommitted:async(sql,args)=>{commits++;assert.match(sql,/record_cancel_observation/);assert.equal(args[0],IDs.order);return{rows:[{value:uid(6)}]}}});
 assert.deepEqual(await observer({orderId:IDs.order,providerOrderId:order}),{observationId:uid(6),state:'DUAL_REVIEW_REQUIRED'});
 invalid=true;await assert.rejects(observer({orderId:IDs.order,providerOrderId:order}),{code:'commercial_cancel_payment_attempts_incomplete'});assert.equal(commits,1);assert.equal(gets,4)
});
test('protected port accepts only exact no-store plus identity pair; denies partial/modified fields',async()=>{
 const u=base+'/payments/'+pay;let calls=0;
 const f=strict((url,o)=>{calls++;assert.equal(o.cache,'no-store');assert.equal(o.headers['Accept-Encoding'],'identity');return response(url,'{"entity":"payment"}')});
 const secured={...get(),cache:'no-store',headers:{...headers,'Accept-Encoding':'identity'}};
 assert.deepEqual(await(await f(u,secured)).json(),{entity:'payment'});
 for(const bad of [{...secured,cache:'force-cache'},{...secured,headers:{...headers}},{...secured,headers:{...headers,'Accept-Encoding':'gzip'}},{...get(),headers:{...headers,'Accept-Encoding':'identity'}},{...secured,headers:{...secured.headers,'X-Foreign':'no'}}])await assert.rejects(f(u,bad),err);
 assert.equal(calls,1)
});
