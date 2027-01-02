import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash,createHmac} from 'node:crypto';
import {createOfferPreviewReader,createOfferPreviewHandler,offerPreviewAclSha256,offerPreviewPinDigest,allowedOfferPreviewSQL} from './offer-box-preview.mjs';
const h=x=>createHash('sha256').update(x).digest('hex'),u=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),key=Buffer.alloc(32,0x99),clock=()=>1700000000000;
const pin={testProfileSha256:h('profile'),lane:'gs_test_commercial_offer_preview',keyId:'qa-preview-key',transportReviewSha256:h('transport'),roleReviewSha256:h('role'),allowlistSha256:offerPreviewAclSha256,origin:'https://protected.example.invalid'};
const actor={userId:u(1),sessionId:'verified_dummy_session',expiresAtMs:clock()+60000},scope={userId:actor.userId,sessionSha256:h(actor.sessionId),action:'LIST'};
const base={productName:'QA Ujjain product',quantity:1,unitMinor:2500,taxMinor:0,pickupMinor:500,totalMinor:3000,currency:'INR'};
const offer={handle:h('offer'),quoteHash:h('quote'),kind:'OFFER',category:'WEEKEND',title:'QA funding',components:[base],baseMinor:3000,discountMinor:500,gramsetuMinor:300,sellerMinor:200,previewMinor:2500,currency:'INR',checkoutAllowed:false,state:'PREVIEW_ONLY'};
const box={...offer,handle:h('box'),quoteHash:h('box quote'),kind:'BOX',category:'LOCAL',title:'QA local box',components:[base,{...base,productName:'QA distinct product',unitMinor:1500,totalMinor:2000}],baseMinor:5000,discountMinor:0,gramsetuMinor:0,sellerMinor:0,previewMinor:5000};
const result={testOnly:true,base,offers:[offer,box],selected:null,checkoutAllowed:false};
const out={authorized:true,...scope,result};
function native({override={},input=scope,res=out,unknown=false}={}){
 let disposed=0,calls=[];const connect=async({lane})=>{assert.equal(lane,pin.lane);return{dispose(){disposed++},async query(sql,args){assert.ok(allowedOfferPreviewSQL.includes(sql));calls.push(sql);
  if(sql.includes('.challenge()'))return {rows:[{value:{test_profile_sha256:pin.testProfileSha256,lane,key_id:pin.keyId,transport_review_sha256:pin.transportReviewSha256,role_review_sha256:pin.roleReviewSha256,allowlist_sha256:pin.allowlistSha256,xid:'1234',pid:5678,...override}}]};
  if(sql.includes('.review_cart(')){const expiry=1700000015,msg=['GS-TEST-CART-PREVIEW-v1',pin.testProfileSha256,lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,'1234',5678,input.sessionSha256,input.userId,input.action,input.handle??'-',input.quoteHash??'-',expiry].join('|');assert.deepEqual(args,[input.userId,input.sessionSha256,input.action,input.handle??null,input.quoteHash??null,expiry,createHmac('sha256',key).update(msg).digest('hex')]);return {rows:[{value:res}]};}
  if(sql==='COMMIT'&&unknown)throw Error('unknown');return{rows:[]};
 }}};
 return {reader:createOfferPreviewReader({enabled:true,pin,reviewPin:offerPreviewPinDigest(pin),proofKey:key,connect,clock}),calls,get disposed(){return disposed}};
}
test('exact signed TEST preview list and explicit apply, no implicit selection or checkout',async()=>{
 assert.equal(offerPreviewAclSha256,'ccd00021699839ac7c32a1ad22b3a70b7cd792ca774b5b102f0a90576f1daf41');
 const n=native();assert.deepEqual(await n.reader({...scope,signal:new AbortController().signal}),out);assert.equal(n.calls.length,7);
 const pick={...scope,action:'APPLY',handle:box.handle,quoteHash:box.quoteHash};
 const chosen={authorized:true,userId:scope.userId,sessionSha256:scope.sessionSha256,action:'APPLY',result:{...result,selected:box}};
 const a=native({input:pick,res:chosen});assert.deepEqual(await a.reader({...pick,signal:new AbortController().signal}),chosen);
 assert.equal(await createOfferPreviewReader()({}),null);
});
test('unexpected checkout capability, forged amount/payer/component sum, selection, profile, provider ID or commit denied',async()=>{
 for(const res of [{...result,checkoutAllowed:true},{...result,offers:[{...offer,checkoutAllowed:true}]},{...result,selected:offer},{...result,offers:[{...offer,sellerMinor:199}]},{...result,offers:[{...box,baseMinor:4999,previewMinor:4999}]},{...result,offers:[{...box,providerOrderId:'order_FAKE'}]}]){
  const n=native({res:{...out,result:res}});assert.equal(await n.reader({...scope,signal:new AbortController().signal}),null);
 }
 for(const opts of [{override:{test_profile_sha256:h('wrong')}},{unknown:true}]){const n=native(opts);assert.equal(await n.reader({...scope,signal:new AbortController().signal}),null);assert.ok(n.calls.filter(x=>x==='COMMIT').length<=1);}
});
function req({body={},headers={}}={}){return new Request(pin.origin+'/preview',{method:'POST',headers:{origin:pin.origin,'content-type':'application/json','x-gramsetu-expected-actor':actor.userId,...headers},body:JSON.stringify(body)});}
test('same-origin user explicitly confirms offer preview selection, no automatic selection',async()=>{
 const n=native();const host=createOfferPreviewHandler({enabled:true,pin,currentSession:async()=>actor,readPreview:n.reader,limitRequest:async()=>true,clock});let r=await host(req());assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal((await r.json()).selected,null);
 const picked={...scope,action:'APPLY',handle:offer.handle,quoteHash:offer.quoteHash},chosen={authorized:true,userId:scope.userId,sessionSha256:scope.sessionSha256,action:'APPLY',result:{...result,selected:offer}};
 const a=native({input:picked,res:chosen});const apply=createOfferPreviewHandler({enabled:true,pin,currentSession:async()=>actor,readPreview:a.reader,action:'APPLY',limitRequest:async()=>true,clock});
 assert.equal((await apply(req({body:{handle:offer.handle,quoteHash:offer.quoteHash,confirmed:false}}))).status,403);
 assert.equal((await apply(req({body:{handle:offer.handle,quoteHash:offer.quoteHash,confirmed:true}}))).status,200);
 assert.equal((await createOfferPreviewHandler()(req())).status,503);
});
test('cross-origin, forged actor, bearer, browser money fields and session change denied',async()=>{
 let reads=0;const host=createOfferPreviewHandler({enabled:true,pin,currentSession:async()=>actor,readPreview:async()=>{reads++;return out},limitRequest:async()=>true,clock});
 for(const r of [req({headers:{origin:'https://evil.invalid'}}),req({headers:{authorization:'Bearer dummy'}}),req({headers:{'x-gramsetu-expected-actor':u(3)}}),req({body:{discountMinor:500}}),req({body:{offerId:u(2)}})])assert.equal((await host(r)).status,403);
 assert.equal(reads,0);
 for(const fresh of [null,{...actor,sessionId:'replacement_session'},{...actor,userId:u(9)},{...actor,expiresAtMs:clock()}]){let i=0;const h=createOfferPreviewHandler({enabled:true,pin,currentSession:async()=>i++===0?actor:fresh,readPreview:async()=>out,limitRequest:async()=>true,clock});assert.equal((await h(req())).status,403);}
});

test('campaign quote must match exact current cart anchor on LIST and APPLY, including the handler boundary',async()=>{
 const reordered=Object.fromEntries(Object.entries(base).reverse());
 const keyOrderOnly={...offer,components:[reordered]};
 assert.deepEqual(await native({res:{...out,result:{...result,offers:[keyOrderOnly]}}}).reader({...scope,signal:new AbortController().signal}),{...out,result:{...result,offers:[keyOrderOnly]}});
 for(const component of [{...base,productName:'different SKU label'},{...base,unitMinor:2400,taxMinor:100},{...base,pickupMinor:400,taxMinor:100},{...base,unitMinor:2600,totalMinor:3100}]){
  const mismatch={...offer,components:[component],baseMinor:component.totalMinor,previewMinor:component.totalMinor-offer.discountMinor};
  const bad={...result,offers:[mismatch],selected:null};
  const n=native({res:{...out,result:bad}});
  assert.equal(await n.reader({...scope,signal:new AbortController().signal}),null);
  assert.equal(n.calls.includes('COMMIT'),false);
  const host=createOfferPreviewHandler({enabled:true,pin,currentSession:async()=>actor,readPreview:async()=>({...out,result:bad}),limitRequest:async()=>true,clock});
  assert.equal((await host(req())).status,403);
  const pick={...scope,action:'APPLY',handle:mismatch.handle,quoteHash:mismatch.quoteHash},chosen={authorized:true,...pick,result:{...bad,selected:mismatch}};
  delete chosen.handle;delete chosen.quoteHash;
  const a=native({input:pick,res:chosen});
  assert.equal(await a.reader({...pick,signal:new AbortController().signal}),null);
  const apply=createOfferPreviewHandler({enabled:true,pin,currentSession:async()=>actor,readPreview:async()=>chosen,action:'APPLY',limitRequest:async()=>true,clock});
  assert.equal((await apply(req({body:{handle:offer.handle,quoteHash:offer.quoteHash,confirmed:true}}))).status,403);
 }
 // Boxes are distinct compositions, not campaign discounts: preserve valid box-only preview.
 assert.deepEqual(await native({res:{...out,result:{...result,offers:[box]}}}).reader({...scope,signal:new AbortController().signal}),{...out,result:{...result,offers:[box]}});
});
