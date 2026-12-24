import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,createHmac} from 'node:crypto';
import {createCommercialPaymentHandler} from './runtime.mjs';
import {PaymentContractError} from './razorpay.mjs';
const buyer='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const orderId='33333333-3333-4333-8333-333333333333',paymentId='44444444-4444-4444-8444-444444444444',claimId='55555555-5555-4555-8555-555555555555';
const origin='https://payment.example.invalid',prefix=origin+'/api/gramsetu/payment/';
const buyerToken='dummy-buyer-token-valid',otherToken='dummy-other-token-valid';
const config={mode:'test',allowTest:true,keyId:'rzp_test_DUMMY',keySecret:'dummy-only-key-secret',webhookSecret:'dummy-only-webhook-secret',accountId:'acc_MOCK'};
const ctx={provider:'RAZORPAY',mode:'test',accountId:config.accountId};
const hmac=(raw,key)=>createHmac('sha256',key).update(raw).digest('hex');
const providerOrderId='order_MOCK',providerPaymentId='pay_MOCK';
function setup({enabled=true,ambiguous=false,commitFail=false,limited=false,cookieMode=false,proofDenied=false,proofMismatch=false}={}){
 let binding=null,posts=0,fetches=0,evidence=0,status='PENDING',auths=0,active=true,sessionId='session-qa',forceActor=null,onProvider=()=>{},onStatus=()=>{},proofs=[],proofActive=!proofDenied,onProof=()=>{};
 const store={
  async authorize(){return {...ctx,allowed:true,durable:true,canonicalLedger:true,merchantVerified:true,salesEnabled:true};},
  async claimIntent(o){if(o.userId!==buyer||o.orderId!==orderId)throw new PaymentContractError('wrong_owner',403);
   if(binding)return {...binding};
   binding={...ctx,buyerUserId:buyer,orderId,paymentId,claimId,currency:'INR',amountMinor:1200,state:'WORKING'};
   return {...binding,state:'CLAIMED'};},
  async completeIntent(o){binding={...binding,providerOrderId:o.providerOrderId,providerOrderStatus:o.providerOrderStatus,state:'OPEN'};return binding;},
  async markAmbiguous(){binding.state='REVIEW';status='REVIEW';},
  async findBuyerIntent(o){return o.userId===buyer&&o.orderId===orderId?binding:null;},
  async findProviderIntent(o){return o.providerOrderId===binding?.providerOrderId?binding:null;},
  async findRefundBinding(){return null;},
  async recordEvidence(o){assert.equal(o.canonicalPaymentId,paymentId);assert.ok(!JSON.stringify(o).includes('sensitive-email'));
   if(commitFail)throw Error('private db connection failure');
   if(evidence)return {result:'DUPLICATE'};evidence++;status='CAPTURED';return {result:'COMMITTED'};},
  async buyerStatus(o){onStatus();return o.userId===buyer&&o.orderId===orderId&&binding?{orderId,buyerUserId:buyer,amountMinor:1200,currency:'INR',status,privateField:'never returned'}:null;}
 };
 const handler=createCommercialPaymentHandler({enabled,config,store,allowedOrigin:origin,clock:()=>1000,
  limitRequest:async()=>({allowed:!limited}),
  ...(cookieMode?{principalMode:'same_origin_server',
   currentSession:async req=>{auths++;return active&&req.headers.get('cookie')==='qa-session=opaque-reviewed'?{userId:forceActor||buyer,sessionId,expiresAtMs:2000}:null;},
   authorizeBuyer:async ({signal,...scope})=>{assert.ok(signal instanceof AbortSignal);assert.equal(scope.sessionSha256,createHash('sha256').update(sessionId).digest('hex'));assert.deepEqual(Object.keys(scope).sort(),['accountId','mode','operation','orderId','provider','sessionSha256','userId']);proofs.push(scope);onProof(scope);
    return {...scope,authorized:proofActive&&scope.userId===buyer&&scope.orderId===orderId,...(proofMismatch?{accountId:'acc_WRONG'}:{})};}
  }:{}),
  verifySession:async({accessToken})=>{auths++;return active&&[buyerToken,otherToken].includes(accessToken)?{verified:true,active:true,userId:forceActor||(accessToken===buyerToken?buyer:other),sessionId,expiresAtMs:2000}:null;},
  fetchImpl:async(url,o)=>{fetches++;onProvider(o.method);if(o.method==='POST'){posts++;if(ambiguous)throw Error('fake timeout');const b=JSON.parse(o.body);
   return {ok:true,json:async()=>({entity:'order',id:providerOrderId,status:'created',amount:b.amount,amount_due:b.amount,amount_paid:0,currency:'INR',receipt:b.receipt,partial_payment:false})};}
   return {ok:true,json:async()=>({entity:'payment',id:providerPaymentId,order_id:providerOrderId,amount:1200,currency:'INR',status:'captured',captured:true,amount_refunded:0,email:'sensitive-email'})};}});
 const request=(route,body={orderId},headers={},url=prefix+route,method='POST')=>handler(new Request(url,{method,headers:{origin,...(cookieMode?{cookie:'qa-session=opaque-reviewed','x-gramsetu-expected-actor':buyer}:{authorization:'Bearer '+buyerToken}),'content-type':'application/json',...headers},body:method==='POST'?typeof body==='string'?body:JSON.stringify(body):undefined}));
 const cb={orderId,providerOrderId,providerPaymentId,signature:hmac(providerOrderId+'|'+providerPaymentId,config.keySecret)};
 const event=JSON.stringify({entity:'event',account_id:config.accountId,event:'payment.captured',payload:{payment:{entity:{id:providerPaymentId,order_id:providerOrderId}}}});
 const webhook=(body=event,signature=hmac(body,config.webhookSecret))=>handler(new Request(prefix+'webhook',{method:'POST',headers:{'content-type':'application/json','x-razorpay-signature':signature,'x-razorpay-event-id':'evt_1'},body}));
 return {request,webhook,event,cb,revoke:()=>active=false,restore:()=>active=true,replaceSession:()=>sessionId='replacement-qa',replaceActor:()=>forceActor=other,duringProvider:f=>onProvider=f,duringStatus:f=>onStatus=f,proofs,revokeProof:()=>proofActive=false,duringProof:f=>onProof=f,counts:()=>({posts,fetches,evidence,auths})};
}
test('default off, no auth or calls',async()=>{const x=setup({enabled:false}),r=await x.request('session');assert.equal(r.status,503);assert.deepEqual(x.counts(),{posts:0,fetches:0,evidence:0,auths:0});});
test('only exact origin and verified bearer; body user or price rejected; no calls',async()=>{const x=setup();
 assert.equal((await x.request('session',{orderId},{origin:'https://evil.example.invalid'})).status,403);
 assert.equal((await x.request('session',{orderId},{authorization:'',cookie:'session=fake'})).status,401);
 assert.equal((await x.request('session',{orderId},{authorization:'Bearer forged-tokennnnn'})).status,401);
 assert.equal((await x.request('session',{orderId,userId:buyer})).status,400);
 assert.equal((await x.request('session',{orderId,amount:1})).status,400);
 assert.equal((await x.request('session',{orderId},{'sec-fetch-site':'cross-site'})).status,403);
 assert.equal(x.counts().fetches,0);});
test('router content and length limits, no query strings, unsupported method',async()=>{const x=setup();
 assert.equal((await x.request('session',{orderId},{'content-type':'text/plain'})).status,415);
 assert.equal((await x.request('session','x'.repeat(17000))).status,413);
 assert.equal((await x.request('session',{orderId},{'content-length':'100000'})).status,413);
 assert.equal((await x.request('session',{orderId},{'content-encoding':'gzip'})).status,415);
 assert.equal((await x.request('session',{orderId},{},prefix+'session?token=SECRET')).status,404);
 assert.equal((await x.request('session',null,{},prefix+'session','GET')).status,405);
 assert.equal(x.counts().fetches,0);});
test('foreign buyer cannot start or see existing session, other hostname denied',async()=>{const x=setup(),headers={authorization:'Bearer '+otherToken};
 assert.equal((await x.request('session',{orderId},headers)).status,404);
 assert.equal((await x.request('session',{orderId},{},'https://other.example.invalid/api/gramsetu/payment/session')).status,403);
 assert.equal((await x.request('session')).status,200);
 assert.equal((await x.request('status',{orderId},headers)).status,404);
 assert.equal((await x.request('checkout',x.cb,headers)).status,409); // no intent found, never fetched
 assert.equal(x.counts().fetches,1);});
test('checkout public fields, repeated session one POST, canonical status no private field',async()=>{const x=setup(),r=await x.request('session');
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store, private');
 assert.deepEqual(await r.json(),{orderId,checkout:{keyId:config.keyId,providerOrderId,amountMinor:1200,currency:'INR',mode:'test'}});
 assert.equal((await x.request('session')).status,200);assert.equal(x.counts().posts,1);
 let s=await x.request('status');assert.deepEqual(await s.json(),{orderId,status:'PENDING',amountMinor:1200,currency:'INR'});
 let bad=await x.request('checkout',{...x.cb,signature:'0'.repeat(64)});assert.equal(bad.status,401);assert.equal(x.counts().evidence,0);
 s=await x.request('checkout',x.cb);assert.deepEqual(await s.json(),{orderId,status:'CAPTURED',amountMinor:1200,currency:'INR'});
 assert.equal(x.counts().evidence,1);});
test('webhook exact byte HMAC, durable ack only, duplicate safe',async()=>{const x=setup();await x.request('session');
 assert.equal((await x.webhook(x.event+' ',hmac(x.event,config.webhookSecret))).status,401);
 assert.equal(x.counts().evidence,0);const r=await x.webhook();assert.deepEqual(await r.json(),{received:true});
 assert.equal((await x.webhook()).status,200);assert.equal(x.counts().evidence,1);});
test('ambiguous start no second POST, no sensitive errors, review status',async()=>{const x=setup({ambiguous:true});
 const r=await x.request('session');assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'payment_creation_review_required'});
 assert.equal((await x.request('session')).status,409);assert.equal(x.counts().posts,1);
 assert.equal((await (await x.request('status')).json()).status,'REVIEW');});
test('failed durable evidence does not acknowledge or return paid',async()=>{const x=setup({commitFail:true});await x.request('session');
 let r=await x.webhook();assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'payment_unavailable'});
 r=await x.request('checkout',x.cb);assert.equal(r.status,503);
 assert.equal((await (await x.request('status')).json()).status,'PENDING');});
test('rate limit fails closed before auth/provider',async()=>{const x=setup({limited:true});assert.equal((await x.request('session')).status,429);assert.equal((await x.webhook()).status,429);assert.deepEqual(x.counts(),{posts:0,fetches:0,evidence:0,auths:0});});

test('revoked session during provider POST must withhold checkout; durable intent retained',async()=>{
 const x=setup();x.duringProvider(method=>{if(method==='POST')x.revoke();});
 const r=await x.request('session');assert.equal(r.status,401);assert.equal((await r.json()).checkout,undefined);
 assert.equal(x.counts().posts,1);x.restore();x.duringProvider(()=>{});
 assert.equal((await x.request('status')).status,200);assert.equal((await x.request('session')).status,200);assert.equal(x.counts().posts,1);
});
test('same actor session replacement during provider GET withholds result, canonical evidence retained',async()=>{
 const x=setup();await x.request('session');x.duringProvider(method=>{if(method==='GET')x.replaceSession();});
 const r=await x.request('checkout',x.cb);assert.equal(r.status,401);assert.equal((await r.json()).status,undefined);
 assert.equal(x.counts().evidence,1);x.duringProvider(()=>{});
 assert.equal((await (await x.request('status')).json()).status,'CAPTURED');
});
test('different actor during status read cannot receive previous owner payment status',async()=>{
 const x=setup();await x.request('session');x.duringStatus(()=>x.replaceActor());
 const r=await x.request('status');assert.equal(r.status,401);assert.equal((await r.json()).amountMinor,undefined);
});

test('tokenless mode disabled by default; missing typed proof cannot activate',async()=>{
 const x=setup({enabled:false,cookieMode:true});assert.equal((await x.request('session')).status,503);assert.deepEqual(x.proofs,[]);
 assert.throws(()=>createCommercialPaymentHandler({enabled:true,config,principalMode:'same_origin_server',currentSession:async()=>null,limitRequest:async()=>({allowed:true}),allowedOrigin:origin,store:{buyerStatus:async()=>null}}),/private_runtime_configuration_invalid/);
});
test('tokenless cookie requires exact origin, freshly verified actor, no browser bearer, typed exact scope',async()=>{
 const x=setup({cookieMode:true});
 assert.equal((await x.request('session',{orderId},{origin:'https://evil.invalid'})).status,403);
 assert.equal((await x.request('session',{orderId},{'sec-fetch-site':'cross-site'})).status,403);
 assert.equal((await x.request('session',{orderId},{authorization:'Bearer '+buyerToken})).status,401);
 assert.equal((await x.request('session',{orderId},{cookie:'qa-session=wrong'})).status,401);
 assert.equal((await x.request('session',{orderId},{'x-gramsetu-expected-actor':other})).status,401);
 assert.equal((await x.request('session',{orderId,userId:buyer})).status,400);
 assert.equal((await x.request('session',{orderId:other})).status,404);
 assert.equal(x.counts().posts,0);
 for(const option of [{proofDenied:true},{proofMismatch:true}]){
  const y=setup({cookieMode:true,...option});assert.equal((await y.request('session')).status,404);assert.equal(y.counts().posts,0);
 }
 const r=await x.request('session');assert.equal(r.status,200);assert.equal((await r.json()).checkout.providerOrderId,providerOrderId);
 assert.equal((await x.request('session')).status,200);assert.equal(x.counts().posts,1);
 assert.ok(x.proofs.every(p=>p.provider==='RAZORPAY'&&p.mode==='test'&&p.accountId===ctx.accountId));
});
test('tokenless in-flight actor/review change withholds private result, committed provider evidence stays',async()=>{
 const x=setup({cookieMode:true});x.duringProvider(method=>{if(method==='POST')x.revokeProof();});
 let r=await x.request('session');assert.equal(r.status,404);assert.equal((await r.json()).checkout,undefined);assert.equal(x.counts().posts,1);
 // A separate signed webhook remains authoritative, independent of buyer session/proof.
 x.revoke();x.duringProvider(()=>{});
 assert.equal((await x.webhook()).status,200);assert.equal(x.counts().evidence,1);
 assert.equal((await x.request('status')).status,401);
 const y=setup({cookieMode:true});await y.request('session');y.duringProvider(method=>{if(method==='GET')y.replaceSession();});
 r=await y.request('checkout',y.cb);assert.equal(r.status,401);assert.equal((await r.json()).amountMinor,undefined);
 assert.equal(y.counts().evidence,1);y.duringProvider(()=>{});
 assert.equal((await (await y.request('status')).json()).status,'CAPTURED');
});

test('lost authoritative payment fetch is not a capture, later signed GET reconciles without new payment POST',async()=>{
 const x=setup({cookieMode:true});await x.request('session');
 x.duringProvider(method=>{if(method==='GET')throw Error('synthetic authoritative read timeout');});
 let r=await x.request('checkout',x.cb);assert.equal(r.status,503);assert.equal(x.counts().evidence,0);assert.equal(x.counts().posts,1);
 assert.equal((await (await x.request('status')).json()).status,'PENDING');
 x.duringProvider(()=>{});r=await x.webhook();assert.equal(r.status,200);
 assert.equal((await (await x.request('status')).json()).status,'CAPTURED');
 assert.equal((await x.request('checkout',x.cb)).status,200);
 assert.equal(x.counts().posts,1);assert.equal(x.counts().evidence,1);
});
test('actor changes during typed scope proof: reject before provider or intent claim',async()=>{
 const x=setup({cookieMode:true});x.duringProof(()=>x.replaceActor());
 const r=await x.request('session');assert.equal(r.status,401);assert.equal(x.counts().posts,0);assert.equal(x.counts().fetches,0);
});
