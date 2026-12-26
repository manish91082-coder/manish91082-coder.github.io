/*
 * Exact protected operational synthetic City acceptance (3dd6c3e).
 * Default/required mode is receipt-replay; an explicitly approved fresh-checkout
 * mode may write one bound test order on the exact isolated child only.
 * Never use on main/production/old pilot. No external provider calls.
 */
const assert = require("node:assert/strict");
const { isDeepStrictEqual } = require("node:util");
const { getJobIdentity } = require("./city-preview-oidc-smoke.cjs");
const sourceSha = "3dd6c3e74beb1d75baafa6bc36fa8c0524abae5d";
const operationalEndpoint = "ep-odd-darkness-bihiu2ot";
const database = "gramsetu_stock_test_72fa50c13be8";
const region = "c-5.ap-southeast-1.aws.neon.tech";
const marketplace = "/gramsetu/marketplace/";
const expectedAuth = `https://${operationalEndpoint}.neonauth.${region}/${database}/auth`;
const expectedData = `https://${operationalEndpoint}.apirest.${region}/${database}/rest/v1`;
const host = /^gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\.vercel\.app$/u;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const emailPattern = /^[^@\s]+@example\.test$/iu;
const keyPattern = /^[A-Za-z0-9_-]{1,96}$/u;
const actorNames = ["BUYER","OTHER_BUYER","SELLER","VERIFIER","OPS","COUNTER"];
const assetOrigins = new Set(["https://esm.sh","https://fonts.googleapis.com","https://fonts.gstatic.com"]);
const authReads = new Set(["get-session","token","token/anonymous"]);
const baseBindings = ["CITY_QA_OPERATIONAL_ORIGIN","CITY_QA_AUTH_URL","CITY_QA_DATA_URL","CITY_QA_OPERATIONAL_FIXTURE_JSON",
  "CITY_QA_OPERATIONAL_MODE", ...actorNames.flatMap(x=>[`CITY_QA_${x}_EMAIL`,`CITY_QA_${x}_PASSWORD`])];

function exactKeys(value,keys) {
  return value && typeof value==="object" && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
}
function stringId(value){return typeof value==="string" && uuid.test(value);}
function money(value){return Number.isFinite(value) && value>=0 && value<=9999999.99 && Math.abs(value*100-Math.round(value*100))<1e-6;}
function readConfig(env) {
  const missing=baseBindings.filter(key=>!env[key]?.trim());
  if(missing.length) throw new Error("Missing protected bindings: "+missing.join(", "));
  const originUrl=new URL(env.CITY_QA_OPERATIONAL_ORIGIN);
  assert(originUrl.protocol==="https:" && host.test(originUrl.hostname) && originUrl.origin===env.CITY_QA_OPERATIONAL_ORIGIN);
  assert(env.CITY_QA_AUTH_URL===expectedAuth && env.CITY_QA_DATA_URL===expectedData);
  const mode=env.CITY_QA_OPERATIONAL_MODE;
  assert(["receipt-replay","fresh-checkout"].includes(mode));
  const fixture=JSON.parse(env.CITY_QA_OPERATIONAL_FIXTURE_JSON);
  assert(exactKeys(fixture,["version","sourceSha","origin","actorIds","intakeId","draftId","revision","locationId",
    "listingId","skuId","skuCode","handoffId","pickupApprovalId","pickupSlotId","inboundReceiptId",
    "orderId","requestId","handoverId","unitPrice","grandTotal","quantity","packQuantity","packUnit","guestDivisions","allowNewCheckout"]));
  assert(fixture.version==="gramsetu-city-operational-qa/1" && fixture.sourceSha===sourceSha && fixture.origin===originUrl.origin);
  assert(exactKeys(fixture.actorIds,actorNames));
  assert(actorNames.every(role=>stringId(fixture.actorIds[role])) && new Set(Object.values(fixture.actorIds)).size===actorNames.length);
  assert(["intakeId","draftId","locationId","listingId","skuId","handoffId","pickupApprovalId","pickupSlotId","inboundReceiptId",
    "requestId","handoverId"].every(key=>stringId(fixture[key])));
  assert(Number.isInteger(fixture.revision)&&fixture.revision>0&&keyPattern.test(fixture.skuCode)&&fixture.skuCode.startsWith("TEST-CITY-"));
  assert(Number.isInteger(fixture.quantity)&&fixture.quantity>0&&fixture.quantity<=20);
  assert(Number.isInteger(fixture.packQuantity)&&fixture.packQuantity>0&&["piece","set"].includes(fixture.packUnit));
  assert(money(fixture.unitPrice)&&fixture.unitPrice>0&&money(fixture.grandTotal)&&fixture.grandTotal>=fixture.unitPrice*fixture.quantity);
  assert(Array.isArray(fixture.guestDivisions)&&fixture.guestDivisions.length>=1&&fixture.guestDivisions.length<=3&&
    new Set(fixture.guestDivisions).size===fixture.guestDivisions.length&&fixture.guestDivisions.includes("arts-crafts")&&
    fixture.guestDivisions.every(d=>["village-origin","local-food","arts-crafts"].includes(d)));
  assert(mode==="receipt-replay" ? stringId(fixture.orderId)&&fixture.allowNewCheckout===false :
    fixture.orderId===null&&fixture.allowNewCheckout===true&&env.CITY_QA_OPERATIONAL_ALLOW_FRESH_CHECKOUT==="true");
  const actors=Object.fromEntries(actorNames.map(name=>[name,{role:name,id:fixture.actorIds[name],
    email:env[`CITY_QA_${name}_EMAIL`],password:env[`CITY_QA_${name}_PASSWORD`]}]));
  assert(actorNames.every(name=>emailPattern.test(actors[name].email)&&actors[name].password.length>=10));
  assert(new Set(actorNames.map(name=>actors[name].email.toLowerCase())).size===actorNames.length);
  return {origin:originUrl.origin,auth:expectedAuth,data:expectedData,mode,fixture,actors};
}
function endpoint(url,root) {
  const base=new URL(root);
  const prefix=base.pathname+"/";
  return url.origin===base.origin&&url.pathname.startsWith(prefix)?url.pathname.slice(prefix.length):null;
}
function safeLimit(body,limit) {
  return exactKeys(body,[]) || exactKeys(body,["p_limit"])&&Number.isInteger(body.p_limit)&&body.p_limit>0&&body.p_limit<=limit;
}
function noArgs(body){return exactKeys(body,[]);}
function readAllowed(name,body,role,run) {
  const f=run.fixture, order=run.orderId;
  if(name==="list_franchise_p0_catalogue")return noArgs(body);
  if(role==="GUEST")return false;
  if(["BUYER","OTHER_BUYER"].includes(role)){
    if(name==="read_my_franchise_p0_buyer")return noArgs(body);
    if(name==="list_my_franchise_p0_orders")return safeLimit(body,20);
    if(name==="read_my_franchise_p0_receipt")return stringId(order)&&exactKeys(body,["p_order_id"])&&body.p_order_id===order;
    if(name==="read_franchise_p0_seller_work")return role==="OTHER_BUYER"&&stringId(order)&&exactKeys(body,["p_order_id"])&&body.p_order_id===order;
    if(name==="read_franchise_sandbox_pickup_work")return role==="OTHER_BUYER"&&stringId(order)&&exactKeys(body,["p_order_id","p_workspace"])&&body.p_order_id===order&&body.p_workspace==="COUNTER";
    if(role==="BUYER"&&run.mode==="fresh-checkout"){
      if(name==="read_franchise_p0_pack")return exactKeys(body,["p_handoff_id"])&&body.p_handoff_id===f.handoffId;
      if(name==="read_my_reviewed_franchise_pickup")return exactKeys(body,["p_handoff_id","p_slot_id","p_quantity"])&&body.p_handoff_id===f.handoffId&&body.p_slot_id===f.pickupSlotId&&body.p_quantity===f.quantity;
      if(name==="list_my_reviewed_franchise_pickups")return exactKeys(body,["p_handoff_id","p_quantity"])&&body.p_handoff_id===f.handoffId&&body.p_quantity===f.quantity;
      if(name==="read_my_p0_hosted_pickup_proof")return stringId(order)&&exactKeys(body,["p_order_id"])&&body.p_order_id===order;
    }
  }
  if(["SELLER","VERIFIER","OPS"].includes(role)&&name==="list_my_listing_draft_sites")return exactKeys(body,["p_capability"])&&body.p_capability===(role==="SELLER"?"AUTHOR":"REVIEWER");
  if(["SELLER","VERIFIER","OPS"].includes(role)&&name==="list_city_p0_test_variant_evidence_queue")return safeLimit(body,20);
  if(["VERIFIER","OPS"].includes(role)&&name==="list_city_p0_test_reviewed_variant_queue")return safeLimit(body,20);
  if(["VERIFIER","OPS"].includes(role)&&name==="list_franchise_p0_intake_queue")return noArgs(body);
  if(["SELLER","VERIFIER","OPS"].includes(role)&&name==="list_city_p0_test_inbound_work")return exactKeys(body,["p_role"])&&body.p_role===(role==="SELLER"?"SELLER":"VERIFIER");
  if(role==="SELLER"){
    if(name==="read_my_franchise_p0_intake")return exactKeys(body,["p_role"])&&body.p_role==="SELLER";
    if(name==="read_my_city_p0_seller_admission")return noArgs(body);
    if(name==="list_franchise_p0_seller_queue")return noArgs(body);
    if(name==="read_franchise_p0_seller_work")return stringId(order)&&exactKeys(body,["p_order_id"])&&body.p_order_id===order;
  }
  if(role==="COUNTER"){
    if(name==="read_my_franchise_p0_intake")return exactKeys(body,["p_role"])&&body.p_role==="FRANCHISE";
    if(name==="read_franchise_sandbox_pickup_work")return stringId(order)&&exactKeys(body,["p_order_id","p_workspace"])&&body.p_order_id===order&&body.p_workspace==="COUNTER";
  }
  return false;
}
function writeAllowed(name,body,role,run,state) {
  if(run.mode!=="fresh-checkout"||!run.fixture.allowNewCheckout||!state.nextWrite)return false;
  const allowed={
    BUYER:["submit_my_franchise_p0_pickup","record_my_p0_hosted_test_tender"],
    SELLER:["decide_franchise_p0_order","pack_franchise_sandbox_pickup"],
    COUNTER:["handover_franchise_sandbox_pickup"]
  };
  if(!allowed[role]?.includes(name)||state.nextWrite.name!==name||!isDeepStrictEqual(body,state.nextWrite.args))return false;
  if(name==="submit_my_franchise_p0_pickup"){
    const f=run.fixture,q=body?.p_reviewed_quote,p=body?.p_reviewed_pack;
    return (run.orderId===null||isDeepStrictEqual(body,run.submittedCommand))&&
      exactKeys(body,["p_handoff_id","p_request_id","p_pickup_approval_id","p_reviewed_quote","p_reviewed_pack","p_confirmed"])&&
      body.p_handoff_id===f.handoffId&&body.p_request_id===f.requestId&&body.p_pickup_approval_id===f.pickupApprovalId&&body.p_confirmed===true&&
      q?.listing_id===f.listingId&&q.product_sku_id===f.skuId&&q.pickup_approval_id===f.pickupApprovalId&&q.pickup_slot_id===f.pickupSlotId&&
      Number(q.quantity)===f.quantity&&Number(q.unit_price)===f.unitPrice&&Number(q.grand_total)===f.grandTotal&&q.currency==="INR"&&
      p?.sku_code===f.skuCode&&Number(p.net_quantity)===f.packQuantity&&p.quantity_unit===f.packUnit;
  }
  if(!stringId(run.orderId)||body.p_order_id!==run.orderId)return false;
  if(name==="decide_franchise_p0_order")return exactKeys(body,["p_order_id","p_decision"])&&body.p_decision==="ACCEPT";
  if(name==="handover_franchise_sandbox_pickup")return exactKeys(body,["p_order_id","p_handover_id","p_proof_sha256"])&&body.p_handover_id===run.fixture.handoverId&&/^[a-f0-9]{64}$/u.test(body.p_proof_sha256);
  return exactKeys(body,["p_order_id"]);
}
function classify(request,actor,run,state) {
  const url=new URL(request.url());
  const method=request.method();
  const safe=method==="GET"||method==="HEAD";
  if(url.origin===run.origin)return safe&&url.pathname.startsWith(marketplace)?"preview":"deny";
  if(assetOrigins.has(url.origin))return safe?"asset":"deny";
  const authPath=endpoint(url,run.auth);
  if(authPath!==null){
    if(authReads.has(authPath)&&(safe||method==="OPTIONS"))return "auth";
    if(actor.role!=="GUEST"&&authPath==="sign-out"&&(method==="POST"||method==="OPTIONS"))return "auth";
    if(actor.role!=="GUEST"&&authPath==="sign-in/email"){
      if(method==="OPTIONS")return "auth";
      if(method!=="POST")return "deny";
      const body=request.postDataJSON();
      if(body?.email===actor.email&&body?.password===actor.password)return "auth";
    }
    return "deny";
  }
  const dataPath=endpoint(url,run.data);
  if(dataPath?.startsWith("rpc/")&&(method==="POST"||method==="OPTIONS")){
    const name=dataPath.slice(4);
    // OPTIONS only carries no payload; exact role/name preflight, payload is
    // rechecked on every POST. No generic write permission is granted.
    if(method==="OPTIONS"){
      const readable=["list_franchise_p0_catalogue","read_my_franchise_p0_buyer","list_my_franchise_p0_orders","read_my_franchise_p0_receipt",
        "read_franchise_p0_seller_work","read_franchise_sandbox_pickup_work","read_franchise_p0_pack","read_my_reviewed_franchise_pickup",
        "list_my_reviewed_franchise_pickups","read_my_p0_hosted_pickup_proof","list_my_listing_draft_sites",
        "list_city_p0_test_variant_evidence_queue","list_city_p0_test_reviewed_variant_queue","list_franchise_p0_intake_queue",
        "list_city_p0_test_inbound_work","read_my_franchise_p0_intake","read_my_city_p0_seller_admission","list_franchise_p0_seller_queue"];
      return (actor.role==="GUEST"?name==="list_franchise_p0_catalogue":readable.includes(name)||
        run.mode==="fresh-checkout"&&state.nextWrite?.name===name)?"data":"deny";
    }
    const body=request.postDataJSON()??{};
    if(readAllowed(name,body,actor.role,run)||writeAllowed(name,body,actor.role,run,state))return "data";
  }
  return "deny";
}
async function installRoutes(context,actor,run,state,identity){
  await context.route("**/*",async route=>{
    try{
      const request=route.request();
      const kind=classify(request,actor,run,state);
      if(kind==="deny"){
        const url=new URL(request.url());
        if(url.hostname.endsWith(".neon.tech")||!["GET","HEAD"].includes(request.method()))state.scopeFailure=true;
        return await route.abort();
      }
      if(kind==="asset")return await route.continue();
      const response=await route.fetch({
        ...(kind==="preview"&&{headers:{...request.headers(),"x-vercel-trusted-oidc-idp-token":identity}}),
        maxRedirects:0,timeout:15000
      });
      if(response.status()>=300&&response.status()<400&&response.status()!==304){
        state.scopeFailure=true;return await route.abort();
      }
      await route.fulfill({response});
    }catch{await route.abort().catch(()=>{});}
  });
}
async function preflight(run,identity){
  const headers={"x-vercel-trusted-oidc-idp-token":identity};
  const load=path=>fetch(run.origin+marketplace+path,{headers,redirect:"error",signal:AbortSignal.timeout(15000)});
  const metadata=await load("city-tester-build.json");
  assert(metadata.ok);
  const build=await metadata.json();
  assert(build.sourceSha===sourceSha&&build.origin===run.origin&&build.enrolment==="managed"&&build.operationalMvp===true);
  const module=await load("backend.js");
  assert(module.ok);
  const text=await module.text();
  assert(Buffer.byteLength(text)<200000);
  assert(text.includes(`const HOSTED_P0_CONFIG = ${JSON.stringify({authUrl:run.auth,dataApiUrl:run.data})};`));
  assert(text.includes(`const DEPLOYED_STAGING_ORIGIN = ${JSON.stringify(run.origin)};`));
  assert(text.includes("const AUTH_URL = null;")&&text.includes("const DATA_API_URL = null;")&&text.includes("const HOSTED_GAON_CONFIG = null;"));
}
async function newActor(browser,run,role,identity){
  const actor=role==="GUEST"?{role:"GUEST"}:run.actors[role];
  const state={scopeFailure:false,nextWrite:null,signedIn:false};
  const context=await browser.newContext({serviceWorkers:"block"});
  await installRoutes(context,actor,run,state,identity);
  const page=await context.newPage();
  page.setDefaultTimeout(18000);
  return {actor,state,context,page};
}
async function login(session,run){
  const {page,actor}=session;
  await page.goto(run.origin+marketplace+"#/apply/producer");
  const login=page.locator("[data-gs-staging-login]");
  await login.waitFor({state:"visible"});
  assert.equal(await page.locator("[data-gs-staging-signup]").count(),0);
  await login.locator("[name=email]").fill(actor.email);
  await login.locator("[name=password]").fill(actor.password);
  await login.getByRole("button",{name:"Login",exact:true}).click();
  await page.locator("[data-gs-staging-session]").filter({hasText:actor.email}).waitFor({state:"visible"});
  await checkSession(session);
  session.state.signedIn=true;
}
async function checkSession({page,actor,state}){
  const observed=await page.evaluate(async()=>{
    const {getStagingSession}=await import("./backend.js");
    const session=await getStagingSession(true);
    return session?.user?.id??null;
  });
  assert.equal(observed,actor.id);
  assert.equal(state.scopeFailure,false);
}
async function rpc(session,name,args={},write=false){
  const {page,state}=session;
  if(write){
    await checkSession(session);
    assert.equal(state.nextWrite,null);
    state.nextWrite={name,args};
  }
  try{
    // Use the deployed application's native auth/data SDK; no elevated tokens
    // and no direct SQL, provider or external API calls.
    const result=await page.evaluate(async ({name,args})=>{
      try {
        const {callHostedP0Rpc}=await import("./backend.js");
        return {ok:true,value:await callHostedP0Rpc(name,args)};
      }catch(error){return {ok:false,code:error?.code??null,status:error?.status??null};}
    },{name,args});
    assert.equal(state.scopeFailure,false);
    return result;
  }finally{if(write)state.nextWrite=null;}
}
async function ok(session,name,args={},write=false){
  const result=await rpc(session,name,args,write);
  assert(result.ok===true);
  return result.value;
}
async function denied(session,name,args){
  const result=await rpc(session,name,args);
  assert(result.ok===false&&result.code==="42501");
}
function rowExactly(rows,key,id){assert(Array.isArray(rows));const matches=rows.filter(x=>x?.[key]===id);assert.equal(matches.length,1);return matches[0];}
function checkVariant(row,f){
  assert(row.listing_id===f.listingId&&row.sku_id===f.skuId&&row.status==="PUBLISHED"&&stringId(row.submission_id));
  assert(Number(row.unit_price)===f.unitPrice&&Number(row.pack_snapshot?.pack_quantity)===f.packQuantity&&row.pack_snapshot?.pack_unit===f.packUnit);
  assert(exactKeys(row.evidence,["origin_ref","specification_ref","compliance_ref","media_ref","rights_ref","handling_ref"]));
  assert(Object.values(row.evidence).every(x=>/^QA-[A-Za-z0-9_-]{3,75}$/u.test(x))&&row.evidence.specification_ref===row.specification_ref);
  assert(!row.can_submit&&!row.can_publish&&!row.can_review);
}
function checkInbound(work,f,actor,role){
  assert(work.synthetic_only===true&&work.actor_id===actor.id&&work.role===role);
  const row=rowExactly(work.receipts,"receipt_id",f.inboundReceiptId);
  assert(row.listing_id===f.listingId&&row.location_id===f.locationId&&["ACCEPTED","PARTIAL_ACCEPTED"].includes(row.disposition)&&
    Number(row.accepted_quantity)>=f.quantity&&row.can_inspect===false);
}
async function guest(browser,run,identity){
  const s=await newActor(browser,run,"GUEST",identity);
  try{
    await s.page.goto(run.origin+marketplace+"#/");
    await s.page.locator("[data-p0-catalogue] section").first().waitFor();
    const cards=await ok(s,"list_franchise_p0_catalogue");
    assert(Array.isArray(cards));
    for(const division of run.fixture.guestDivisions)assert(cards.some(c=>c.division===division));
    const candidate=cards.flatMap(c=>[c,...(c.variants??[])]).find(c=>c.handoff_id===run.fixture.handoffId);
    assert(candidate?.sku_code===run.fixture.skuCode&&Number(candidate.unit_price)===run.fixture.unitPrice&&Number(candidate.net_quantity)===run.fixture.packQuantity);
    assert.equal(new URL(s.page.url()).origin,run.origin);
    assert.equal(s.state.scopeFailure,false);
  }finally{await s.context.close();}
}
async function readLineage(sessions,run){
  const f=run.fixture,seller=sessions.SELLER,reviewer=sessions.VERIFIER,ops=sessions.OPS;
  const own=await ok(seller,"read_my_city_p0_seller_admission");
  assert(own?.intake_id===f.intakeId&&own.synthetic_only===true&&own.intake_status==="APPROVED_IN_PRINCIPLE"&&own.organisation_status==="VERIFIED"&&own.seller_status==="VERIFIED"&&own.membership_status==="ACTIVE");
  assert(rowExactly(await ok(seller,"list_my_listing_draft_sites",{p_capability:"AUTHOR"}),"location_id",f.locationId));
  checkVariant(rowExactly(await ok(seller,"list_city_p0_test_variant_evidence_queue",{p_limit:20}),"listing_id",f.listingId),f);
  checkVariant(rowExactly(await ok(reviewer,"list_city_p0_test_variant_evidence_queue",{p_limit:20}),"listing_id",f.listingId),f);
  assert(rowExactly(await ok(reviewer,"list_my_listing_draft_sites",{p_capability:"REVIEWER"}),"location_id",f.locationId));
  checkInbound(await ok(seller,"list_city_p0_test_inbound_work",{p_role:"SELLER"}),f,seller.actor,"SELLER");
  checkInbound(await ok(reviewer,"list_city_p0_test_inbound_work",{p_role:"VERIFIER"}),f,reviewer.actor,"VERIFIER");
  const intake=rowExactly(await ok(ops,"list_franchise_p0_intake_queue"),"intake_id",f.intakeId);
  assert(intake.role==="SELLER"&&intake.status==="APPROVED_IN_PRINCIPLE"&&intake.admission_state==="ADMITTED"&&intake.site_state==="SITE_ACTIVE"&&!intake.can_admit&&!intake.can_approve_site);
  const draft=rowExactly(await ok(ops,"list_city_p0_test_reviewed_variant_queue",{p_limit:20}),"draft_id",f.draftId);
  const variant=rowExactly(draft.variants,"listing_id",f.listingId);
  assert(draft.revision===f.revision&&variant.sku_id===f.skuId&&Number(variant.pack_quantity)===f.packQuantity&&variant.pack_unit===f.packUnit);
  checkVariant(rowExactly(await ok(ops,"list_city_p0_test_variant_evidence_queue",{p_limit:20}),"listing_id",f.listingId),f);
  // DOM evidence for the actual role dashboards, separate from the SDK reads.
  await seller.page.goto(run.origin+marketplace+"#/workspace/seller/products");
  await seller.page.locator("[data-gs-city-variant-evidence-fixture]").getByText("लिस्टिंग कोड: "+f.listingId,{exact:true}).waitFor();
  await seller.page.goto(run.origin+marketplace+"#/workspace/seller/inventory");
  await seller.page.locator(`[data-gs-city-inbound-fixture] [data-receipt-id="${f.inboundReceiptId}"]`).waitFor();
  await ops.page.goto(run.origin+marketplace+"#/workspace/ops/verification");
  await ops.page.locator("[data-p0-intake-queue] li").filter({hasText:f.intakeId}).waitFor();
  await reviewer.page.goto(run.origin+marketplace+"#/workspace/ops/verification");
  await reviewer.page.locator(`[data-gs-city-inbound-fixture] [data-receipt-id="${f.inboundReceiptId}"]`).waitFor();
  for(const s of [seller,ops,reviewer])assert.equal(s.state.scopeFailure,false);
}
function assertReceipt(receipt,run){
  const f=run.fixture;
  assert(receipt?.order_id===run.orderId&&receipt.status==="DELIVERED"&&receipt.currency==="INR"&&Number(receipt.quantity)===f.quantity&&Number(receipt.grand_total)===f.grandTotal&&
    receipt.pack?.sku_code===f.skuCode&&Number(receipt.pack.net_quantity)===f.packQuantity&&receipt.pack.quantity_unit===f.packUnit);
}
async function verifyReceipt(sessions,run){
  const {BUYER:buyer,OTHER_BUYER:other,SELLER:seller,COUNTER:counter}=sessions;
  const f=run.fixture,order=run.orderId;
  const receipt=await ok(buyer,"read_my_franchise_p0_receipt",{p_order_id:order});
  assertReceipt(receipt,run);
  assert.equal(await ok(other,"read_my_franchise_p0_receipt",{p_order_id:order}),null);
  await denied(other,"read_franchise_p0_seller_work",{p_order_id:order});
  await denied(other,"read_franchise_sandbox_pickup_work",{p_order_id:order,p_workspace:"COUNTER"});
  const sw=await ok(seller,"read_franchise_p0_seller_work",{p_order_id:order});
  const cw=await ok(counter,"read_franchise_sandbox_pickup_work",{p_order_id:order,p_workspace:"COUNTER"});
  assert(sw.order_id===order&&sw.status==="DELIVERED"&&sw.accepted===true&&Number(sw.quantity)===f.quantity&&!sw.can_pack);
  assert(cw.order_id===order&&cw.status==="DELIVERED"&&Number(cw.quantity)===f.quantity&&!cw.can_handover);
  await buyer.page.goto(run.origin+marketplace+"#/workspace/customer/orders");
  const card=buyer.page.locator("[data-gs-franchise-orders-fixture] [data-order-list] > section").filter({
    has:buyer.page.getByText(order,{exact:true})
  });
  const open=async()=>{
    await card.getByRole("button",{name:"परीक्षण रसीद देखें",exact:true}).click();
    await card.getByRole("region",{name:"शहर पिकअप की परीक्षण रसीद",exact:true}).getByText("परीक्षण रसीद / वैध प्राधिकरण नहीं",{exact:true}).waitFor();
    assertReceipt(await ok(buyer,"read_my_franchise_p0_receipt",{p_order_id:order}),run);
  };
  await open();
  await buyer.page.reload();
  await checkSession(buyer);
  await open();
  await other.page.goto(run.origin+marketplace+"#/workspace/customer/orders");
  const panel=other.page.locator("[data-gs-franchise-orders-fixture]");
  await panel.waitFor();
  await panel.getByText(/इस खाते में कोई परीक्षण ऑर्डर नहीं है|पहले परीक्षण खरीदार पंजीकरण करें/u).or(panel.locator("[data-order-list] > section").first()).waitFor();
  assert.equal(await panel.getByText(order,{exact:true}).count(),0);
}
async function freshCheckout(sessions,run){
  const {BUYER:buyer,SELLER:seller,COUNTER:counter}=sessions;
  const f=run.fixture;
  assert(await ok(buyer,"read_my_franchise_p0_buyer"));
  const previous=await ok(buyer,"list_my_franchise_p0_orders",{p_limit:20});
  assert(Array.isArray(previous)&&previous.length<20);
  // Do not blindly submit after a failed previous run. An existing order for
  // this synthetic SKU must be explicitly checked/replayed, not duplicated.
  assert(!previous.some(row=>row.pack?.sku_code===f.skuCode));
  const quote=await ok(buyer,"read_my_reviewed_franchise_pickup",{p_handoff_id:f.handoffId,p_slot_id:f.pickupSlotId,p_quantity:f.quantity});
  const pack=await ok(buyer,"read_franchise_p0_pack",{p_handoff_id:f.handoffId});
  assert(quote.listing_id===f.listingId&&quote.product_sku_id===f.skuId&&quote.pickup_approval_id===f.pickupApprovalId&&quote.pickup_slot_id===f.pickupSlotId&&
    Number(quote.quantity)===f.quantity&&Number(quote.unit_price)===f.unitPrice&&Number(quote.grand_total)===f.grandTotal&&quote.currency==="INR");
  assert(pack.sku_code===f.skuCode&&Number(pack.net_quantity)===f.packQuantity&&pack.quantity_unit===f.packUnit);
  const args={p_handoff_id:f.handoffId,p_request_id:f.requestId,p_pickup_approval_id:f.pickupApprovalId,p_reviewed_quote:quote,p_reviewed_pack:pack,p_confirmed:true};
  const order=await ok(buyer,"submit_my_franchise_p0_pickup",args,true);
  assert(stringId(order));run.orderId=order;
  // Only the original submitted payload can replay after the known order ID.
  run.submittedCommand=args;
  assert.equal(await ok(buyer,"submit_my_franchise_p0_pickup",args,true),order);
  let work=await ok(seller,"read_franchise_p0_seller_work",{p_order_id:order});
  assert(work.order_id===order&&work.can_decide===true&&work.status==="ORDER_CREATED");
  assert.equal(await ok(seller,"decide_franchise_p0_order",{p_order_id:order,p_decision:"ACCEPT"},true),order);
  const payment=await ok(buyer,"record_my_p0_hosted_test_tender",{p_order_id:order},true);
  assert(stringId(payment));
  assert.equal(await ok(buyer,"record_my_p0_hosted_test_tender",{p_order_id:order},true),payment);
  work=await ok(seller,"read_franchise_p0_seller_work",{p_order_id:order});
  assert(work.status==="PAYMENT_PENDING"&&work.accepted===true&&work.can_pack===true);
  assert.equal(await ok(seller,"pack_franchise_sandbox_pickup",{p_order_id:order},true),order);
  const proof=await ok(buyer,"read_my_p0_hosted_pickup_proof",{p_order_id:order});
  assert(typeof proof==="string"&&/^[a-f0-9]{64}$/u.test(proof));
  const counterWork=await ok(counter,"read_franchise_sandbox_pickup_work",{p_order_id:order,p_workspace:"COUNTER"});
  assert(counterWork.order_id===order&&counterWork.status==="PACKED"&&counterWork.can_handover===true);
  const handoverArgs={p_order_id:order,p_handover_id:f.handoverId,p_proof_sha256:proof};
  assert.equal(await ok(counter,"handover_franchise_sandbox_pickup",handoverArgs,true),f.handoverId);
  assert.equal(await ok(counter,"handover_franchise_sandbox_pickup",handoverArgs,true),f.handoverId);
  const orderRows=await ok(buyer,"list_my_franchise_p0_orders",{p_limit:20});
  assert.equal(orderRows.filter(row=>row.pack?.sku_code===f.skuCode).length,1);
}
async function signOut(s,run){
  await s.page.goto(run.origin+marketplace+"#/apply/producer");
  const signedIn=s.page.locator("[data-gs-staging-session]").filter({hasText:s.actor.email});
  await signedIn.waitFor({state:"visible"});
  await s.page.locator("[data-gs-staging-signout]").click();
  await s.page.locator("[data-gs-staging-session]").filter({hasText:/^अभी sign in नहीं है$/u}).waitFor();
  const uid=await s.page.evaluate(async()=>(await (await import("./backend.js")).getStagingSession(true))?.user?.id??null);
  assert.equal(uid,null);
  s.state.signedIn=false;
}
async function main(){
  let run,browser;const sessions={};let stage="protected configuration";
  try{
    run=readConfig(process.env);run.orderId=run.fixture.orderId;
    stage="exact source and isolated endpoint preflight";
    const identity=await getJobIdentity();
    await preflight(run,identity);
    browser=await require("playwright").chromium.launch();
    stage="guest catalogue";
    await guest(browser,run,identity);
    stage="managed synthetic role authentication";
    for(const role of actorNames){sessions[role]=await newActor(browser,run,role,identity);await login(sessions[role],run);}
    stage="seller/reviewer/operations and accepted-inbound lineage";
    await readLineage(sessions,run);
    if(run.mode==="fresh-checkout"){stage="bounded synthetic buyer/seller/counter checkout";await freshCheckout(sessions,run);}
    stage="buyer receipt/reload and seller/counter/other-buyer scope";
    await verifyReceipt(sessions,run);
    stage="managed sign-out";
    for(const role of actorNames){await signOut(sessions[role],run);assert.equal(sessions[role].state.scopeFailure,false);}
    console.log("PASS exact City operational protected build "+sourceSha+
      "; guest divisions checked "+run.fixture.guestDivisions.length+
      "; managed role lineage and accepted inbound; "+(run.mode==="receipt-replay"?"existing owner receipt reopened; zero checkout writes":"one isolated synthetic order and exact retries")+
      "; unrelated buyer denied. Direct custody/provider database internals and public naked-URL release not proved by this browser run.");
  }catch(error){
    // Never log a raw SDK, browser, network or assertion error: it may include
    // account credentials, endpoint paths, proof, session headers or records.
    const safeMissing=typeof error?.message==="string"&&error.message.startsWith("Missing protected bindings:")?error.message:null;
    console.error(safeMissing??("Protected City operational QA did not complete at: "+stage+". No PASS; do not blind-retry a failed write."));
    process.exitCode=1;
  }finally{
    for(const session of Object.values(sessions)){
      if(session.state.signedIn)await signOut(session,run).catch(()=>{});
      await session.context.close().catch(()=>{});
    }
    if(browser)await browser.close().catch(()=>{});
  }
}
module.exports={readConfig,classify,readAllowed,writeAllowed,sourceSha,expectedAuth,expectedData};
if(require.main===module)main();
