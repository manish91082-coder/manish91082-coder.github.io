/** Local-only commissioning harness. Provider transport is pure memory; global fetch denied. */
import assert from 'node:assert/strict';import {createHash,createHmac} from 'node:crypto';
import {createInterface} from 'node:readline';
import {resolve,dirname} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const runtime=process.env.GS_PAYMENT_RUNTIME_DIR||resolve(here,'../../gramsetu-commercial-payment');
const buyerProof=process.env.GS_PAYMENT_BUYER_PROOF||resolve(runtime,'payment-buyer-preflight.mjs');
const refundProof=process.env.GS_REFUND_STATUS_PROOF||resolve(runtime,'refund-status-read.mjs');
const load=p=>import(pathToFileURL(p).href);
const {createCommercialPaymentHandler}=await load(resolve(runtime,'runtime.mjs'));
const {createCommercialPostgresLedgerPort}=await load(resolve(runtime,'postgres-port.mjs'));
const {createCommercialRefundWorker,createCommercialRefundPostgresPort}=await load(resolve(runtime,'refund-worker.mjs'));
const {createPickupAftercareRecovery}=await load(resolve(runtime,'aftercare-recovery.mjs'));
const {createPaymentBuyerPreflightAuthorize,paymentPreflightPinDigest,paymentPreflightAclSha256}=await load(buyerProof);
const {createRefundStatusReader,createRefundStatusHandler,refundStatusPinDigest,refundStatusAclSha256}=await load(refundProof);
const {createRefundDiscoveryReader,createRefundDiscoveryHandler,refundDiscoveryPinDigest}=await load(process.env.GS_REFUND_DISCOVERY_PROOF||resolve(runtime,'refund-status-discovery.mjs'));
globalThis.fetch=async()=>{throw Error('network disabled')};
const rl=createInterface({input:process.stdin});const it=rl[Symbol.asyncIterator]();
const next=async()=>JSON.parse((await it.next()).value),send=v=>process.stdout.write(JSON.stringify(v)+'\n'),cfg=await next();
const rpc=async (lane,sql,args=[])=>{send({kind:'sql',lane,sql,args});const r=await next();if(r.error)throw Error(r.error);return r.value;};
const connect=async({lane})=>({query:(sql,args)=>rpc(lane,sql,args),dispose:()=>rpc(lane,'DISPOSE')});
const hash=s=>createHash('sha256').update(s).digest('hex'),dig=(prefix,s)=>hash(prefix+s);
const keySecret='LOCAL_MOCK_KEY_SECRET_ONLY_0217',webhookSecret='LOCAL_MOCK_WEBHOOK_ONLY_0217',keyId='rzp_test_LOCALMOCKONLY';
const config={mode:'test',allowTest:true,allowRefunds:true,accountId:cfg.account,keySecret,webhookSecret,keyId};
const paymentPort=createCommercialPostgresLedgerPort({runCommitted:(sql,args)=>rpc('gramsetu_commercial_payment_runtime',sql,args)});
const paymentPin=cfg.pins.gs_payment_buyer_preflight,refundPin=cfg.pins.gs_refund_status_read,discoveryPin=cfg.pins.gs_refund_status_discovery;
const authorizeBuyer=createPaymentBuyerPreflightAuthorize({enabled:true,pin:paymentPin,reviewPin:paymentPreflightPinDigest(paymentPin),proofKey:Buffer.alloc(32,0x22),connect});
const readStatus=createRefundStatusReader({enabled:true,pin:refundPin,reviewPin:refundStatusPinDigest(refundPin),proofKey:Buffer.alloc(32,0x33),connect});
const readDiscovery=createRefundDiscoveryReader({enabled:true,pin:discoveryPin,reviewPin:refundDiscoveryPinDigest(discoveryPin),proofKey:Buffer.alloc(32,0x44),connect});
const payOrigin='https://'+paymentPin.hostname,refundOrigin='https://'+refundPin.hostname;
let actor=cfg.buyer,sessionId='local_synthetic_session',state='captured',posts=0,refundPosts=0,reads=0,remoteOrder=cfg.providerOrder?{id:cfg.providerOrder}:null,refundRemote=null,failGet=false,failPost=cfg.mode==='ambiguous',failRefundPost=false;
const failedPaymentId='pay_LocalMockFailed0217',providerPaymentId='pay_LocalMock0217',providerOrderId='order_LocalMock0217',providerRefundId='rfnd_LocalMock0217';
const currentSession=async()=>({userId:actor,sessionId,expiresAtMs:Date.now()+60000});
const fetchImpl=async(url,init)=>{
 const u=new URL(url);assert.equal(u.origin,'https://api.razorpay.com');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Basic '+Buffer.from(keyId+':'+keySecret).toString('base64'));
 if(init.method==='POST'&&u.pathname==='/v1/orders'){
  posts++;const b=JSON.parse(init.body);assert.deepEqual([b.amount,b.currency,b.partial_payment],[3000,'INR',false]);
  remoteOrder={entity:'order',id:providerOrderId,amount:b.amount,currency:b.currency,receipt:b.receipt,status:'created',amount_paid:0,amount_due:b.amount,partial_payment:false};
  if(failPost)throw Error('synthetic post accepted then lost response');return Response.json(remoteOrder);
 }
 if(init.method==='GET'&&[('/v1/payments/'+providerPaymentId),('/v1/payments/'+failedPaymentId)].includes(u.pathname)){
  reads++;if(failGet)throw Error('synthetic GET unavailable');
  const failed=u.pathname.endsWith('/'+failedPaymentId);return Response.json({entity:'payment',id:failed?failedPaymentId:providerPaymentId,order_id:remoteOrder.id,amount:3000,currency:'INR',status:failed?'failed':state,captured:!failed&&state==='captured',amount_refunded:!failed&&refundRemote?.status==='processed'?2500:0});
 }
 if(init.method==='POST'&&u.pathname==='/v1/payments/'+providerPaymentId+'/refund'){
  refundPosts++;const b=JSON.parse(init.body);assert.equal(b.amount,2500);
  refundRemote={entity:'refund',id:providerRefundId,payment_id:providerPaymentId,amount:b.amount,currency:'INR',receipt:b.receipt,status:'pending'};
  if(failRefundPost)throw Error('synthetic refund accepted then lost response');return Response.json(refundRemote);
 }
 if(init.method==='GET'&&[('/v1/payments/'+providerPaymentId+'/refunds/'+providerRefundId),('/v1/refunds/'+providerRefundId)].includes(u.pathname)){reads++;assert.ok(refundRemote);return Response.json(refundRemote);}
 throw Error('unreviewed fake provider path '+init.method+' '+u.pathname);
};
const payment=createCommercialPaymentHandler({enabled:true,principalMode:'same_origin_server',config,store:paymentPort,fetchImpl,currentSession,authorizeBuyer,allowedOrigin:payOrigin,limitRequest:async()=>({allowed:true})});
const request=(part,body={orderId:cfg.order})=>payment(new Request(payOrigin+'/api/gramsetu/payment/'+part,{method:'POST',headers:{origin:payOrigin,'content-type':'application/json','x-gramsetu-expected-actor':actor},body:JSON.stringify(body)}));
const mac=(s,key)=>createHmac('sha256',key).update(s).digest('hex');
const web=async(id,valid=true,event='payment.captured',paymentRef=providerPaymentId)=>{const bytes=JSON.stringify({entity:'event',account_id:cfg.account,event,payload:{payment:{entity:{id:paymentRef,order_id:remoteOrder.id}}}});return payment(new Request(payOrigin+'/api/gramsetu/payment/webhook',{method:'POST',headers:{'content-type':'application/json','x-razorpay-signature':valid?mac(bytes,webhookSecret):'0'.repeat(64),'x-razorpay-event-id':id},body:bytes}));};
const expect=async(p,status)=>{const r=await p;assert.equal(r.status,status,JSON.stringify(await r.clone().json()));return r.json()};
try{
 if(['payment','ambiguous'].includes(cfg.mode)){
  actor=cfg.other;await expect(request('session'),404);assert.equal(posts,0);actor=cfg.buyer;
  if(cfg.mode==='ambiguous'){
   await expect(request('session'),503);await expect(request('session'),404);const s=await expect(request('status'),200);assert.equal(s.status,'REVIEW');assert.equal(posts,1);send({kind:'result',ok:true,status:'AMBIGUOUS',posts});process.exit(0);
  }
  const first=await expect(request('session'),200),again=await expect(request('session'),200);assert.deepEqual(first,again);assert.equal(posts,1);
  assert.equal(first.checkout.amountMinor,3000);assert.equal(first.checkout.providerOrderId,providerOrderId);
  const before=await expect(request('status'),200);assert.equal(before.status,'PENDING');
  if(cfg.stopTest){await rpc('fixture','SALES_STOP',[cfg.merchant,cfg.scope,cfg.order]);await expect(request('session'),404);assert.equal(posts,1);assert.equal((await expect(request('status'),200)).status,'PENDING');}
  const body={orderId:cfg.order,providerOrderId,providerPaymentId,signature:mac(providerOrderId+'|'+providerPaymentId,keySecret)};
  const preReads=reads;await expect(request('checkout',{...body,signature:'0'.repeat(64)}),401);assert.equal(reads,preReads);
  await expect(web('evt_BAD_SIG',false),401);assert.equal(reads,preReads);
  failGet=true;await expect(request('checkout',body),503);assert.equal((await expect(request('status'),200)).status,'PENDING');failGet=false;
  await expect(web('evt_LOCALMOCK_FAILED',true,'payment.failed',failedPaymentId),200);assert.equal((await expect(request('status'),200)).status,'PENDING');if(cfg.stopTest)await expect(request('session'),404);else assert.deepEqual(await expect(request('session'),200),first);assert.equal(posts,1);
  await expect(web('evt_LOCALMOCK_CAPTURE'),200);await expect(web('evt_LOCALMOCK_CAPTURE'),200);
  assert.equal((await expect(request('checkout',body),200)).status,'CAPTURED');assert.equal((await expect(request('status'),200)).status,'CAPTURED');
  await expect(request('session'),404);assert.equal(posts,1);
  actor=cfg.other;await expect(request('status'),404);actor=cfg.buyer;
  send({kind:'result',ok:true,status:'CAPTURED',providerPaymentId,providerOrderId,posts,reads});
 }else if(cfg.mode==='refund'){
  assert.equal(remoteOrder.id,providerOrderId);const worker=createCommercialRefundWorker({config,store:createCommercialRefundPostgresPort({runCommitted:(s,a)=>rpc('gramsetu_commercial_refund_worker',s,a)}),fetchImpl});
  const ownerHandler=createRefundStatusHandler({enabled:true,pin:refundPin,currentSession,readStatus,allowedOrigin:refundOrigin,limitRequest:async()=>true});
  const financeHandler=createRefundStatusHandler({enabled:true,pin:refundPin,currentSession,readStatus,allowedOrigin:refundOrigin,limitRequest:async()=>true,role:'FINANCE_STATUS'});
  const discovery=(role='OWNER',action='LIST')=>createRefundDiscoveryHandler({enabled:true,pin:discoveryPin,currentSession,readDiscovery,role,action,allowedOrigin:refundOrigin,limitRequest:async()=>true});
  const dreq=(handler,body)=>handler(new Request(refundOrigin+'/refund/discovery',{method:'POST',headers:{origin:refundOrigin,'content-type':'application/json','x-gramsetu-expected-actor':actor},body:JSON.stringify(body)}));
  const rq=(handler=ownerHandler)=>handler(new Request(refundOrigin+'/refund/status',{method:'POST',headers:{origin:refundOrigin,'content-type':'application/json'},body:JSON.stringify({orderId:cfg.order,refundId:cfg.refund})}));
  assert.equal((await expect(rq(),200)).state,'APPROVED');
  const ownerList=discovery(),ownerRead=discovery('OWNER','READ'),financeList=discovery('FINANCE_STATUS'),financeRead=discovery('FINANCE_STATUS','READ');
  const a=await expect(dreq(ownerList,{offset:0}),200);assert.equal(a.rows.length,1);const handle=a.rows[0].handle;assert.equal(a.rows[0].state,'APPROVED');assert.equal((await expect(dreq(ownerRead,{offset:0,handle}),200)).handle,handle);
  actor=cfg.other;await expect(dreq(ownerList,{offset:0}),403);await expect(dreq(ownerRead,{offset:0,handle}),403);await expect(rq(),403);actor=cfg.finance;assert.equal((await expect(rq(financeHandler),200)).state,'APPROVED');const f=await expect(dreq(financeList,{offset:0}),200);const fhandle=f.rows[0].handle;assert.notEqual(fhandle,handle);await expect(dreq(financeRead,{offset:0,handle}),403);assert.equal((await expect(dreq(financeRead,{offset:0,handle:fhandle}),200)).state,'APPROVED');actor=cfg.buyer;
  failRefundPost=true;await assert.rejects(worker.issue({refundId:cfg.refund}),/commercial_refund_reconciliation_required/);
  assert.equal((await worker.issue({refundId:cfg.refund})).state,'REVIEW');assert.equal(refundPosts,1);
  failRefundPost=false;assert.equal((await worker.reconcile({refundId:cfg.refund,providerRefundId})).state,'PROCESSING');assert.equal((await expect(rq(),200)).state,'BOUND');
  const job=await rpc('fixture','RECOVERY_PACKET',[cfg.refund,cfg.account,'test']);assert.equal(job.refundId,cfg.refund);
  const recovery=createPickupAftercareRecovery({config:{...config,allowRead:true,allowEvidenceCommit:false},runCommitted:(s,a)=>rpc('gramsetu_commercial_aftercare_recovery',s,a),fetchImpl});
  assert.equal((await recovery.verify(job)).state,'PROCESSING');refundRemote.status='processed';
  const readOnly=await recovery.verify(job);assert.equal(readOnly.state,'VERIFIED_PROVIDER_ONLY');assert.equal(readOnly.committed,false);assert.equal((await expect(rq(),200)).state,'BOUND');
  const commit=createPickupAftercareRecovery({config:{...config,allowRead:true,allowEvidenceCommit:true},runCommitted:(s,a)=>rpc('gramsetu_commercial_aftercare_recovery',s,a),fetchImpl});
  assert.equal((await commit.reconcile(job)).state,'REFUNDED');assert.equal((await commit.reconcile(job)).state,'REFUNDED');
  const result=await expect(rq(),200);assert.equal(result.state,'REFUNDED');assert.equal(result.recordedRefundMinor,2500);assert.equal(refundPosts,1);const after=await expect(dreq(ownerRead,{offset:0,handle}),200);assert.equal(after.state,'REFUNDED');assert.equal(after.recordedRefundMinor,2500);
  sessionId='changed_test_session';await expect(dreq(ownerRead,{offset:0,handle}),403);sessionId='local_synthetic_session';
  actor=cfg.finance;assert.deepEqual(await expect(rq(financeHandler),200),result);actor=cfg.other;await expect(rq(),403);
  send({kind:'result',ok:true,status:'REFUNDED',providerRefundId,refundPosts,reads});
 }else throw Error('unknown synthetic commissioning mode');
}catch(e){send({kind:'result',ok:false,error:e.stack});process.exitCode=1;}finally{rl.close();}
