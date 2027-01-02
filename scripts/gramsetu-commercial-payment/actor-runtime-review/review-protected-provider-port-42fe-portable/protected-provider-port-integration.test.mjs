/** Actual frozen protected TEST payment-commissioning and canonical handler.
 * Local-only signed fixture with injected synthetic native roles/provider.
 * No network, host, merchant credentials or actual managed session. */
import{test}from'node:test';import assert from'node:assert/strict';import{createHash,createHmac,generateKeyPairSync,sign,randomUUID}from'node:crypto';import{readFile}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
import{createBoundedRazorpayTestFetch}from'./bounded-razorpay-test-fetch.mjs';
const root=resolve(process.env.GS_SOURCE_ROOT),AR='scripts/gramsetu-commercial-payment/actor-runtime-review/',load=f=>import(pathToFileURL(resolve(root,AR+f)));
const H=x=>createHash('sha256').update(x).digest('hex'),blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const factory='review-vercel-payment-pg-904/payment-admission.mjs',boundary='review-rich-test-payment-commissioning/rich-test-payment-server.mjs';
assert.equal(blob(await readFile(resolve(root,AR+factory))),'858a9c558da3f7db2d9b94621ab47085cbd88f8c');
const{createLocalVercelPaymentFixture,createReviewedVercelPaymentConfig,paymentReviewDigest}=await load(factory);
const{createRichTestPaymentBoundary,approvalDigest}=await load(boundary);
const{paymentPreflightPinDigest,paymentPreflightAclSha256}=await load('increment-0226/payment-buyer-preflight.mjs');
const result=value=>({rows:[{value}]});
const sourceSha='904507184a9e7e62ed56741269e3828c036eaabf',origin='https://gramsetu-local-provider-port.vercel.app',deploymentId='dpl_LOCALPORTTEST',accountId='acc_LOCALPORTTEST',keyId='rzp_test_LOCALPORTTEST',db='gramsetu_stock_test_918273645abc';
const cfg={mode:'test',allowTest:true,allowLive:false,keyId,keySecret:'SYNTHETIC_PORT_TEST_KEY_ONLY',webhookSecret:'SYNTHETIC_PORT_TEST_WEBHOOK_ONLY',accountId};
const orderRef='order_LOCALPORTTEST',payRef='pay_LOCALPORTTEST',refundRef='rfnd_LOCALPORTTEST',amount=3000,refundAmount=1000;
function response(url,value){const res=Response.json(value);Object.defineProperty(res,'url',{value:url});return res}
async function fixture({behavior='normal'}={}){
 const now=Date.now(),buyer=randomUUID(),other=randomUUID(),orderId=randomUUID(),paymentId=randomUUID(),claimId=randomUUID(),refundId=randomUUID(),refundClaim=randomUUID(),merchantId=randomUUID();
 const routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',routes:{payment:['session','checkout','status']}}),routeManifestSha256=H(routeManifestJson);
 const pin={project:'local-fixture',branch:'br-localfixture',database:db,deploymentId,sourceSha,hostname:new URL(origin).hostname,backendBindingSha256:H('backend'),releaseId:null,testOfferScopeId:randomUUID(),mode:'test',accountId,merchantId,keyId:'local-proof-key',lane:'gs_payment_buyer_preflight',transportReviewSha256:H('transport'),roleReviewSha256:H('role'),allowlistSha256:paymentPreflightAclSha256,testProfileSha256:H('profile')};
 const approval={version:'GS_RICH_TEST_PAYMENT_V1',sourceSha,origin,deploymentId,routeManifestSha256,hostReviewSha256:H('host'),merchantReviewSha256:H('merchant'),transportReviewSha256:pin.transportReviewSha256,profileSha256:pin.testProfileSha256,preflightPinSha256:paymentPreflightPinDigest(pin),accountId,keyId,expiresAtMs:now+120000},approvalSha256=approvalDigest(approval);
 const refundApproval={refundId,paymentId,providerPaymentId:payRef,amountMinor:refundAmount,currency:'INR',reviewSha256:H('refund review'),validUntilMs:now+120000};
 const review={version:'GS_VERCEL_TEST_PAYMENT_REVIEW_V1',mode:'test',sourceSha,origin,deploymentId,archiveSha256:'f3811141c2c94d4f6d1b4b40d740f72e7cd7e3e943a9e0aa6d74dea83702d62a',artifactManifestSha256:H('artifact'),dispatcherPackageSha256:'d59d8360ba9db379bf77d74016c72a4f1b251c27d1ff2e09ade9582aabca59ec',ingressPackageSha256:'748b111adfdaff24e37144f9d53c8a62d26a91349257361dc55ccc5121996b45',paymentApprovalSha256:approvalSha256,hostReviewSha256:approval.hostReviewSha256,merchantReviewSha256:approval.merchantReviewSha256,transportReviewSha256:approval.transportReviewSha256,profileSha256:approval.profileSha256,preflightPinSha256:approval.preflightPinSha256,accountId,keyId,merchantId,roleTransportReviews:Object.fromEntries(['payment','rate','preflight','refund'].map(x=>[x,x==='preflight'?pin.transportReviewSha256:H('role '+x)])),refundApprovalSha256:paymentReviewDigest(refundApproval),webhookEndpointReviewSha256:null,validFromMs:now-1000,validUntilMs:now+120000},reviewSha256=paymentReviewDigest(review);
 const pairs=[generateKeyPairSync('ed25519'),generateKeyPairSync('ed25519')],publicKeys={tech:pairs[0].publicKey.export({type:'spki',format:'pem'}).toString(),operations:pairs[1].publicKey.export({type:'spki',format:'pem'}).toString()},sig=(domain,h)=>Object.fromEntries(['tech','operations'].map((r,i)=>[r,sign(null,Buffer.from(domain+'|'+h),pairs[i].privateKey).toString('base64url')]));
 let current=true,actor=buyer,session='synthetic-current-session',state='NEW',paid=false,refundState='APPROVED',remoteRefund=false,posts=0,reads=0,refundPosts=0,records=0,refundRecords=0,marks=0,refundMarks=0,finalizes=0,observed=0;
 const base={provider:'RAZORPAY',mode:'test',accountId,paymentId,claimId,orderId,buyerUserId:buyer,amountMinor:amount,currency:'INR',providerOrderId:orderRef,providerOrderStatus:'created'},rb=()=>({...base,refundId,claimId:refundClaim,providerPaymentId:payRef,providerRefundId:remoteRefund?refundRef:null,amountMinor:refundAmount,paymentAmountMinor:amount,priorRefundedMinor:0,state:refundState});
 const payment=async(sql,args)=>{
  if(sql.includes('.authorize'))return result({allowed:true,provider:'RAZORPAY',mode:'test',accountId,durable:true,canonicalLedger:true,merchantVerified:true,salesEnabled:true});
  if(sql.includes('.claim_intent')){if(state==='NEW'){state='WORKING';return result({...base,state:'CLAIMED'})}return result({...base,state})}
  if(sql.includes('.complete_intent')){state='OPEN';return result({...base,state})}
  if(sql.includes('.mark_ambiguous')){marks++;state='REVIEW';return result(true)}
  if(sql.includes('.find_buyer_intent'))return result({...base,state});
  if(sql.includes('.record_evidence')){records++;paid=true;return result({result:'COMMITTED'})}
  if(sql.includes('.buyer_status'))return result({orderId,buyerUserId:buyer,status:paid?'CAPTURED':'PENDING',amountMinor:amount,currency:'INR'});
  throw Error('unexpected synthetic ledger')
 };
 const refund=async(sql,args)=>{
  if(sql.includes('.claim')){if(refundState==='APPROVED')refundState='CLAIMED';return result(rb())}
  if(sql.includes('.view'))return result(rb());
  if(sql.includes('.mark_review')){refundMarks++;refundState='REVIEW';return result(true)}
  if(sql.includes('.bind')){refundState='BOUND';return result(rb())}
  if(sql.includes('.record_evidence')){refundRecords++;refundState='REFUNDED';return result({result:'COMMITTED'})}
  if(sql.includes('.finalize')){finalizes++;return result(true)}throw Error('unexpected synthetic refund')
 };
 const{testProfileSha256,...canonical}=pin;
 // Exact canonical typed preflight transaction; synthetic SQL rows only.
 const preflight=async()=>({query:async(s,args)=>s.includes('.challenge')?result({...canonical,test_profile_sha256:testProfileSha256,xid:'99',pid:123}):s.includes('.authorize')?result({authorized:args[0]===buyer&&args[2]===orderId,provider:'RAZORPAY',mode:'test',accountId,userId:args[0],sessionSha256:args[1],orderId:args[2],operation:args[3]}):result(true),dispose:async()=>{}});
 const guard=createBoundedRazorpayTestFetch({enabled:true,mode:'test',keyId,keySecret:cfg.keySecret,fetchImpl:async(url,o)=>{
  assert.equal(o.cache,'no-store');assert.equal(o.redirect,'error');assert.equal(o.headers['Accept-Encoding'],'identity');
  if(o.method==='POST'&&url.endsWith('/orders')){posts++;const b=JSON.parse(o.body);if(behavior==='bad-order') {const q=new Response('malformed',{headers:{'content-type':'application/json'}});Object.defineProperty(q,'url',{value:url});return q}return response(url,{entity:'order',id:orderRef,amount,currency:'INR',receipt:b.receipt,status:'created',amount_paid:0,amount_due:amount})}
  if(o.method==='POST'&&url.endsWith('/refund')){refundPosts++;remoteRefund=true;if(behavior==='bad-refund'){const q=new Response('malformed',{headers:{'content-type':'application/json'}});Object.defineProperty(q,'url',{value:url});return q}return response(url,{entity:'refund',id:refundRef,payment_id:payRef,amount:refundAmount,currency:'INR',receipt:JSON.parse(o.body).receipt,status:'processed'})}
  assert.equal(o.method,'GET');reads++;
  if(behavior==='revoke-read')current=false;
  if(behavior==='over-outer-cap'){return response(url,{entity:'payment',padding:'z'.repeat(300000)})}
  if(url.endsWith('/'+refundRef))return response(url,{entity:'refund',id:refundRef,payment_id:payRef,amount:refundAmount,currency:'INR',receipt:'gr_'+H(refundId).slice(0,36),status:'processed'});
  return response(url,{entity:'payment',id:payRef,order_id:orderRef,amount,currency:'INR',status:'captured',captured:true,amount_refunded:remoteRefund?refundAmount:0})
 }});
 const opts={enabled:true,sourceRoot:root,review,reviewSha256,reviewPublicKeys:publicKeys,signatures:sig('GS-VERCEL-TEST-PAYMENT-REVIEW-v1',reviewSha256),readCurrentReview:async c=>{observed++;const at=Date.now(),receipt={version:'GS_VERCEL_TEST_PAYMENT_OBSERVATION_V1',mode:'test',...c,observedAtMs:at,validUntilMs:at+10000,current};return{receipt,signatures:sig('GS-VERCEL-TEST-PAYMENT-OBSERVATION-v1',paymentReviewDigest(receipt))}},approval,approvalSha256,privatePayment:cfg,preflightPin:pin,proofKey:Buffer.alloc(32,7),roleTransports:Object.fromEntries(Object.entries({payment,rate:async()=>result(true),preflight,refund}).map(([k,run])=>[k,{reviewSha256:review.roleTransportReviews[k],run}])),rateLimitHashSecret:'SYNTHETIC_RATE_SECRET_ONLY_0123456789',refundApproval,providerFetch:guard};
 const cap=await createLocalVercelPaymentFixture(opts);assert.equal(cap.enabled,true);
 const handle=await createRichTestPaymentBoundary({...cap.paymentConfig,enabled:true,sourceRoot:root,build:{enabled:true,mode:'test',sourceSha,origin,rpcMode:'same_origin_village_city_v8',authUrl:origin+'/api/gramsetu/auth',routeManifestSha256,routeManifestJson},observedDeploymentId:deploymentId,currentSession:async()=>({userId:actor,sessionId:session,expiresAtMs:Date.now()+60000})});
 const call=async(path,args,expected=buyer)=>{const r=await handle(new Request(origin+'/api/gramsetu/payment/'+path,{method:'POST',headers:{'content-type':'application/json',origin,'sec-fetch-site':'same-origin','x-gramsetu-expected-actor':expected},body:JSON.stringify(args)}));return{status:r.status,body:await r.json()}};
 const cb={orderId,providerPaymentId:payRef,providerOrderId:orderRef,signature:createHmac('sha256',cfg.keySecret).update(orderRef+'|'+payRef).digest('hex')};
 return{opts,cap,call,orderId,refundId,buyer,other,cb,setActor:x=>actor=x,stats:()=>({state,paid,refundState,posts,reads,refundPosts,records,refundRecords,marks,refundMarks,finalizes,observed})};
}
test('nested bounded guard works through actual frozen protected signed payment + canonical cookie preflight; known readback and original-method refund',async()=>{
 const f=await fixture();assert.equal((await createReviewedVercelPaymentConfig(f.opts)).enabled,false);
 f.setActor(f.other);const deny=await f.call('session',{orderId:f.orderId},f.other);assert.notEqual(deny.status,200);assert.equal(f.stats().posts,0);f.setActor(f.buyer);
 const first=await f.call('session',{orderId:f.orderId});assert.equal(first.status,200,JSON.stringify(first));assert.equal(first.body.checkout.amountMinor,3000);
 assert.deepEqual(await f.call('session',{orderId:f.orderId}),first);assert.equal(f.stats().posts,1);
 assert.equal((await f.call('checkout',{...f.cb,signature:'0'.repeat(64)})).status,401);assert.equal(f.stats().reads,0);
 assert.equal((await f.call('checkout',f.cb)).body.status,'CAPTURED');assert.equal((await f.call('status',{orderId:f.orderId})).body.status,'CAPTURED');assert.equal(f.stats().records,1);
 assert.deepEqual(await f.cap.refund.issue({refundId:f.refundId}),{state:'REFUNDED',returnClosed:true});assert.equal(f.stats().refundPosts,1);assert.equal(f.stats().refundRecords,1);
 assert.ok(f.stats().observed>10);assert.equal(f.stats().marks,0);assert.equal(f.stats().refundMarks,0)
});
test('malformed order acknowledgement after actual protected admission never retries, canonical REVIEW is retained',async()=>{
 const f=await fixture({behavior:'bad-order'});const first=await f.call('session',{orderId:f.orderId});assert.equal(first.status,503);
 const second=await f.call('session',{orderId:f.orderId});assert.notEqual(second.status,200);assert.equal(f.stats().state,'REVIEW');assert.equal(f.stats().posts,1);assert.equal(f.stats().marks,1);assert.equal(f.stats().records,0)
});
test('strict protected original 256 KiB outer cap retained even with 512 KiB inner guard; no payment evidence',async()=>{
 const f=await fixture({behavior:'over-outer-cap'});assert.equal((await f.call('session',{orderId:f.orderId})).status,200);
 const x=await f.call('checkout',f.cb);assert.notEqual(x.status,200);assert.equal(f.stats().reads,1);assert.equal(f.stats().records,0);assert.equal(f.stats().paid,false)
});
test('independent observer revocation after provider read withholds outcome and no canonical capture',async()=>{
 const f=await fixture({behavior:'revoke-read'});assert.equal((await f.call('session',{orderId:f.orderId})).status,200);
 const x=await f.call('checkout',f.cb);assert.notEqual(x.status,200);assert.equal(f.stats().records,0);assert.equal(f.stats().paid,false);assert.equal(f.stats().reads,1)
});
test('malformed refund acknowledgement retains REVIEW; explicit exact refund readback GET only',async()=>{
 const f=await fixture({behavior:'bad-refund'});assert.equal((await f.call('session',{orderId:f.orderId})).status,200);assert.equal((await f.call('checkout',f.cb)).body.status,'CAPTURED');
 await assert.rejects(f.cap.refund.issue({refundId:f.refundId}));assert.equal(f.stats().refundState,'REVIEW');assert.deepEqual(await f.cap.refund.issue({refundId:f.refundId}),{state:'REVIEW'});
 assert.deepEqual(await f.cap.refund.reconcile({refundId:f.refundId,providerRefundId:refundRef}),{state:'REFUNDED',returnClosed:true});assert.equal(f.stats().refundPosts,1);assert.equal(f.stats().refundRecords,1);assert.equal(f.stats().refundMarks,1)
});
