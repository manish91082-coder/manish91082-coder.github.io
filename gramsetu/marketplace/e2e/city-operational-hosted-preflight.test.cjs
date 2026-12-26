const { test }=require("node:test");
const assert=require("node:assert/strict");
const { readConfig,classify,sourceSha,expectedAuth,expectedData }=require("./city-operational-hosted-acceptance.cjs");
const roles=["BUYER","OTHER_BUYER","SELLER","VERIFIER","OPS","COUNTER"];
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function envFixture(){
  const origin="https://gramsetu-marketplace-preview-123456789-manish91082-1603.vercel.app";
  const fixture={version:"gramsetu-city-operational-qa/1",sourceSha,origin,actorIds:Object.fromEntries(roles.map((r,i)=>[r,id(i+1)])),
    intakeId:id(10),draftId:id(11),revision:1,locationId:id(12),listingId:id(13),skuId:id(14),skuCode:"TEST-CITY-"+id(15),
    handoffId:id(16),pickupApprovalId:id(17),pickupSlotId:id(18),inboundReceiptId:id(19),orderId:id(20),
    requestId:id(21),handoverId:id(22),unitPrice:25,grandTotal:30,quantity:1,packQuantity:1,packUnit:"piece",guestDivisions:["arts-crafts"],allowNewCheckout:false};
  const env={CITY_QA_OPERATIONAL_ORIGIN:origin,CITY_QA_AUTH_URL:expectedAuth,CITY_QA_DATA_URL:expectedData,
    CITY_QA_OPERATIONAL_FIXTURE_JSON:JSON.stringify(fixture),CITY_QA_OPERATIONAL_MODE:"receipt-replay"};
  for(const role of roles){env[`CITY_QA_${role}_EMAIL`]=role.toLowerCase()+"@example.test";env[`CITY_QA_${role}_PASSWORD`]="Synthetic-Test-Only-"+role;}
  return {env,fixture};
}
const req=(url,method="POST",body={})=>({url:()=>url,method:()=>method,postDataJSON:()=>body});
const rpc=(run,name,body={})=>req(run.data+"/rpc/"+name,"POST",body);
const state={nextWrite:null};

test("preflight pins isolated child, source, origin and distinct issued accounts",()=>{
  const {env,fixture}=envFixture();const run=readConfig(env);
  assert.equal(run.mode,"receipt-replay");assert.equal(run.fixture.orderId,id(20));
  for(const [key,value] of [["CITY_QA_AUTH_URL",expectedAuth.replace("ep-odd-darkness-bihiu2ot","ep-fragrant-pond-bibg9a5j")],
    ["CITY_QA_DATA_URL",expectedData.replace("ep-odd-darkness-bihiu2ot","ep-orange-bonus-bir238oz")],
    ["CITY_QA_OPERATIONAL_ORIGIN","https://gramsetu-marketplace-preview-manish91082-1603.vercel.app"],
    ["CITY_QA_BUYER_EMAIL","real@company.org"],["CITY_QA_COUNTER_EMAIL",env.CITY_QA_BUYER_EMAIL],["CITY_QA_SELLER_PASSWORD",""]]){
    assert.throws(()=>readConfig({...env,[key]:value}));
  }
  assert.throws(()=>readConfig({...env,CITY_QA_OPERATIONAL_FIXTURE_JSON:JSON.stringify({...fixture,sourceSha:"a".repeat(40)})}));
  assert.throws(()=>readConfig({...env,CITY_QA_OPERATIONAL_FIXTURE_JSON:JSON.stringify({...fixture,actorIds:{...fixture.actorIds,COUNTER:fixture.actorIds.BUYER}})}));
});
test("receipt mode denies all checkout writes and pins target receipt, proof and auth",()=>{
  const {env}=envFixture(),run=readConfig(env);run.orderId=run.fixture.orderId;
  const buyer=run.actors.BUYER,other=run.actors.OTHER_BUYER,guest={role:"GUEST"};
  assert.equal(classify(rpc(run,"list_franchise_p0_catalogue"),guest,run,state),"data");
  assert.equal(classify(rpc(run,"list_my_franchise_p0_orders"),guest,run,state),"deny");
  assert.equal(classify(rpc(run,"read_my_franchise_p0_receipt",{p_order_id:run.orderId}),buyer,run,state),"data");
  assert.equal(classify(rpc(run,"read_my_franchise_p0_receipt",{p_order_id:id(999)}),buyer,run,state),"deny");
  assert.equal(classify(rpc(run,"read_my_franchise_p0_receipt",{p_order_id:run.orderId}),other,run,state),"data");
  for(const method of ["record_my_p0_hosted_test_tender","read_my_p0_hosted_pickup_proof","decide_franchise_p0_order","pack_franchise_sandbox_pickup","handover_franchise_sandbox_pickup","submit_my_franchise_p0_pickup","publish_city_p0_test_variant"]){
    assert.equal(classify(rpc(run,method,{p_order_id:run.orderId}),buyer,run,{nextWrite:{name:method,args:{p_order_id:run.orderId}}}),"deny");
  }
  assert.equal(classify(req(run.auth+"/sign-in/email","POST",{email:buyer.email,password:buyer.password}),buyer,run,state),"auth");
  assert.equal(classify(req(run.auth+"/sign-in/email","POST",{email:other.email,password:buyer.password}),buyer,run,state),"deny");
  assert.equal(classify(req(run.auth+"/sign-up/email","POST",{}),buyer,run,state),"deny");
  assert.equal(classify(req(run.origin+"/gramsetu/marketplace/","GET"),buyer,run,state),"preview");
  assert.equal(classify(req("https://evil.example.test/gramsetu/marketplace/","GET"),buyer,run,state),"deny");
});
test("fresh checkout requires explicit authorization and exact approved command; replay only original payload",()=>{
  const {env,fixture}=envFixture();fixture.orderId=null;fixture.allowNewCheckout=true;
  env.CITY_QA_OPERATIONAL_MODE="fresh-checkout";env.CITY_QA_OPERATIONAL_FIXTURE_JSON=JSON.stringify(fixture);
  assert.throws(()=>readConfig(env));
  env.CITY_QA_OPERATIONAL_ALLOW_FRESH_CHECKOUT="true";
  const run=readConfig(env);run.orderId=null;
  const name="submit_my_franchise_p0_pickup";
  const args={p_handoff_id:fixture.handoffId,p_request_id:fixture.requestId,p_pickup_approval_id:fixture.pickupApprovalId,p_confirmed:true,
    p_reviewed_quote:{listing_id:fixture.listingId,product_sku_id:fixture.skuId,pickup_approval_id:fixture.pickupApprovalId,
      pickup_slot_id:fixture.pickupSlotId,quantity:fixture.quantity,unit_price:fixture.unitPrice,grand_total:fixture.grandTotal,currency:"INR"},
    p_reviewed_pack:{sku_code:fixture.skuCode,net_quantity:fixture.packQuantity,quantity_unit:fixture.packUnit}};
  const expected={nextWrite:{name,args}},buyer=run.actors.BUYER;
  assert.equal(classify(rpc(run,name,args),buyer,run,state),"deny");
  assert.equal(classify(rpc(run,name,args),buyer,run,expected),"data");
  assert.equal(classify(rpc(run,name,args),run.actors.SELLER,run,expected),"deny");
  const wrong={...args,p_reviewed_quote:{...args.p_reviewed_quote,unit_price:1}};
  assert.equal(classify(rpc(run,name,wrong),buyer,run,{nextWrite:{name,args:wrong}}),"deny");
  run.orderId=id(20);run.submittedCommand=args;
  assert.equal(classify(rpc(run,name,args),buyer,run,expected),"data");
  const changed={...args,p_reviewed_quote:{...args.p_reviewed_quote,other:"tamper"}};
  assert.equal(classify(rpc(run,name,changed),buyer,run,{nextWrite:{name,args:changed}}),"deny");
  assert.equal(classify(rpc(run,"handover_franchise_sandbox_pickup",{p_order_id:id(99),p_handover_id:fixture.handoverId,p_proof_sha256:"a".repeat(64)}),
    run.actors.COUNTER,run,{nextWrite:{name:"handover_franchise_sandbox_pickup",args:{p_order_id:id(99),p_handover_id:fixture.handoverId,p_proof_sha256:"a".repeat(64)}}}),"deny");
});
