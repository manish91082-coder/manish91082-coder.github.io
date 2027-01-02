import test from 'node:test';import assert from 'node:assert/strict';
import {createDashboardSummary} from '../dashboard-readonly-summary.mjs';
const actor='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',draft='00000000-0000-4000-8000-000000000003';
function setup({role='PRODUCER',revoked=false,swap=false,foreign=false,missing=[],staleAfter=false,supplyRows}={}){
 let epoch='1',calls=[],activationReads=0;const summary=createDashboardSummary({getCurrent:()=>({actor,sessionEpoch:epoch}),enabledRoute:n=>!missing.includes(n),rpc:async(n,a)=>{
 calls.push(n);if(n==='read_my_city_commercial_actor_activations'){activationReads++;return [{role,activation_id:actor,capability_current:!revoked&&!(staleAfter&&activationReads>1)}];}
 if(n==='read_my_city_commercial_enrollments')return [{role,policy_current:true,private_evidence_current:true,review_attested:true,membership_status:'ACTIVE',intake_status:'APPROVED',private_secret:'never'}];
 if(n==='list_my_city_commercial_catalogue_work'){if(swap)epoch='2';return supplyRows ?? [{draft_id:draft,product_name:'QA cloth',producer_confirmed:false,sale_ready:false,private_secret:'never'}];}
 if(n==='read_my_city_commercial_catalogue_permissions')return {draft_id:draft,can_producer_confirm:!foreign};
 if(n==='list_my_city_commercial_stock_dashboard')return {actor_id:foreign?other:actor,mode:'test',lots:[{product_name:'QA cloth',lot_status:'AVAILABLE',recorded_available_quantity:2,reviewable_available_quantity:2,active_held_quantity:1,view_scope:'CUSTODY',private_secret:'never'}],dispatch:[],receive:[]};
 if(n==='list_my_city_commercial_operations_work')return {actor_id:actor,mode:'test',operation:a.p_operation,rows:[]};
 if(n==='read_my_city_commercial_delivery_status')return [{enrollment_id:draft,admission_id:other,intake_status:'APPROVED_IN_PRINCIPLE',transport_mode:'BICYCLE',max_load_grams:8000,max_daily_deliveries:3,admission_current:!revoked,coverage:[{district:'Ujjain',pincode:'456001',daily_capacity:3,status:'REVIEWED_PENDING_ROUTE'},{district:'other',pincode:'456002',status:'REVIEW_REQUIRED'}],home_delivery_active:false}];
 throw Error('unexpected '+n);}});return {summary,calls};
}
test('producer supply uses fresh per-draft permission and no raw order or private data',async()=>{const x=setup();const v=await x.summary('/workspace/producer/orders');assert.equal(v.panels.supply.rows[0].productName,'QA cloth');assert.equal(v.panels.supply.rows[0].saleReady,false);assert.ok(!JSON.stringify(v).includes('never'));assert.equal(x.calls.filter(n=>n==='read_my_city_commercial_actor_activations').length,2);assert.equal((await setup({foreign:true}).summary('/workspace/producer/orders')).panels.supply.rows.length,0);});
test('stale role/session and missing permissions fail closed',async()=>{const x=setup({revoked:true});assert.equal((await x.summary('/workspace/producer/overview')).status,'CAPABILITY_REVIEW_REQUIRED');assert.ok(!x.calls.includes('list_my_city_commercial_catalogue_work'));assert.equal((await setup({swap:true}).summary('/workspace/producer/orders')).status,'SESSION_CHANGED');assert.deepEqual((await setup({staleAfter:true}).summary('/workspace/producer/overview')).panels,{});});
test('seller/counter only exact scoped output; missing route not represented as zero',async()=>{const x=setup({role:'SELLER'});let v=await x.summary('/workspace/seller/overview');assert.equal(v.panels.stock.rows[0].available,2);assert.ok(!JSON.stringify(v).includes('never'));v=await setup({role:'SELLER',foreign:true}).summary('/workspace/seller/overview');assert.equal(v.panels.stock.status,'REVIEW_REQUIRED');v=await setup({role:'FRANCHISE',missing:['list_my_city_commercial_stock_dashboard']}).summary('/workspace/franchise/overview');assert.equal(v.panels.stock.status,'REVIEW_REQUIRED');v=await setup({role:'FRANCHISE'}).summary('/workspace/franchise/territories');assert.equal(v.panels.coverage.status,'EXACT_SERVICE_AREA_PROJECTION_NOT_ADMITTED');});
test('partner own current reviewed coverage is not delivery activation',async()=>{const v=await setup({role:'DELIVERY'}).summary('/workspace/partner/coverage');assert.equal(v.panels.coverage.rows.length,1);assert.equal(v.panels.coverage.rows[0].homeDeliveryActive,false);assert.equal((await setup({revoked:true}).summary('/workspace/partner/overview')).panels.coverage.rows.length,0);});

test('seller expiry panel uses the admitted read and drops stale session and role results',async()=>{
 const name='list_my_city_seller_compliance_expiries';
 const row={sku_code:'QA-1',product_name:'कपड़ा',seller_name:'परीक्षण विक्रेता',compliance_type:'QA_ART_REVIEW',valid_until:'2026-12-31',private_secret:'never'};
 const run=async({admitted=true,mode='current',role='SELLER'}={})=>{
  let current=actor,checks=0,reads=0;
  const read=createDashboardSummary({
   getCurrent:()=>({actor:current,sessionEpoch:'1'}),
   enabledRoute:method=>method!==name||admitted,
   rpc:async(method,args)=>{
    if(method==='read_my_city_commercial_actor_activations')return [{role,activation_id:actor,capability_current:++checks===1||mode!=='revoked'}];
    if(method==='read_my_city_commercial_enrollments')return [];
    if(method!==name)throw Error('unavailable');
    assert.deepEqual(args,{p_limit:20});
    reads++;
    if(mode==='switch')current=other;
    if(mode==='error')throw Error('read failed');
    return [mode==='bad-date'?{...row,valid_until:'2026-02-31'}:row];
   },
  });
  const result=await read('/workspace/'+(role==='SELLER'?'seller':'franchise')+'/overview');
  return {result,reads};
 };
 const current=await run();
 assert.equal(current.reads,1);
 assert.deepEqual(current.result.panels.compliance.rows,[{productName:'कपड़ा',sellerName:'परीक्षण विक्रेता',skuCode:'QA-1',documentType:'QA_ART_REVIEW',validUntil:'2026-12-31'}]);
 for(const args of [{admitted:false},{role:'FRANCHISE'}]){
  const {reads,result}=await run(args);
  assert.equal(reads,0);
  assert.equal(result.panels.compliance,undefined);
 }
 for(const mode of ['bad-date','error'])assert.deepEqual((await run({mode})).result.panels.compliance,{status:'REVIEW_REQUIRED',rows:[]});
 const switched=(await run({mode:'switch'})).result;
 assert.equal(switched.status,'SESSION_CHANGED');
 assert.deepEqual(switched.panels,{});
 const revoked=(await run({mode:'revoked'})).result;
 assert.equal(revoked.status,'CAPABILITY_REVIEW_REQUIRED');
 assert.deepEqual(revoked.panels,{});
});

test('delivery capacity is per admission and only current PINs consume it',async()=>{
 const pin={district:'Ujjain',pincode:'456001',daily_capacity:2,status:'REVIEWED_PENDING_ROUTE'};
 const next={...pin,pincode:'456002',daily_capacity:1};
 const entry={enrollment_id:draft,admission_id:other,admission_current:true,intake_status:'APPROVED_IN_PRINCIPLE',
  transport_mode:'BICYCLE',max_load_grams:8000,max_daily_deliveries:3,home_delivery_active:false,coverage:[pin,next]};
 async function read(...entries){
  const summary=createDashboardSummary({getCurrent:()=>({actor,sessionEpoch:'1'}),enabledRoute:n=>n==='read_my_city_commercial_delivery_status',rpc:async()=>entries});
  return (await summary('/workspace/partner/coverage')).panels.coverage;
 }
 const deny=async(...entries)=>assert.deepEqual(await read(...entries),{status:'REVIEW_REQUIRED',rows:[]});
 await deny({...entry,coverage:[pin,{...next,daily_capacity:2}]});
 for(const change of [{daily_capacity:0},{daily_capacity:null},{daily_capacity:0.5},{daily_capacity:'1'},{district:'Other'},
  {pincode:456002},{pincode:'056002'},{pincode:pin.pincode},{status:['REVIEWED_PENDING_ROUTE']}]){
  await deny({...entry,coverage:[pin,{...next,...change}]});
 }
 for(const change of [{admission_id:null},{enrollment_id:[draft]},{admission_current:1},{home_delivery_active:true},
  {intake_status:'PENDING'},{transport_mode:'ANY'},{max_load_grams:0},{max_daily_deliveries:501},{max_daily_deliveries:'3'}])await deny({...entry,...change});
 await deny(entry,{...entry,enrollment_id:actor});
 await deny(entry,{...entry,admission_id:actor});
 const current=await read({...entry,coverage:[pin,{...pin,status:'REVIEW_REQUIRED'},next]});
 assert.deepEqual(current.rows.map(r=>r.dailyCapacity),[2,1]);
 assert.equal(JSON.stringify(current).includes(other),false);
 assert.equal((await read(entry,{...entry,enrollment_id:actor,admission_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})).rows.length,4);
});

test('producer supply rejects malformed consent or repeated drafts before reading permissions', async () => {
  const id = 'abcdefab-1234-4567-8000-abcdefabcdef';
  const row = {draft_id:id, product_name:'QA cloth', producer_confirmed:false};
  const malformed = [null,undefined,0,'false',{}].map(value => [{...row,producer_confirmed:value}]);
  for (const supplyRows of [...malformed,[row,row],[row,{...row,draft_id:id.toUpperCase()}]]) {
    const {summary,calls} = setup({supplyRows});
    const result = await summary('/workspace/producer/orders');
    assert.deepEqual(result.panels.supply,{status:'REVIEW_REQUIRED',rows:[]});
    assert.equal(calls.includes('read_my_city_commercial_catalogue_permissions'),false);
  }
});
test('producer supply distinguishes empty work and both confirmed consent states', async () => {
  const empty = await setup({supplyRows:[]}).summary('/workspace/producer/orders');
  assert.deepEqual(empty.panels.supply,{status:'CURRENT_SCOPED_READ',rows:[],bounded:false});
  for(const [value,label] of [[true,'CONFIRMED'],[false,'AWAITING_PRODUCER']]){
    const {summary,calls} = setup({supplyRows:[{draft_id:draft,producer_confirmed:value}]});
    const result = await summary('/workspace/producer/orders');
    assert.equal(result.panels.supply.rows[0].supplyConsent,label);
    assert.equal(calls.filter(name=>name==='read_my_city_commercial_catalogue_permissions').length,1);
    assert.equal(result.panels.supply.rows[0].saleReady,false);
  }
});
