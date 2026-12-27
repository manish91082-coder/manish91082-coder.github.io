import test from 'node:test';import assert from 'node:assert/strict';
import {createDashboardSummary} from '../dashboard-readonly-summary.mjs';
const actor='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',draft='00000000-0000-4000-8000-000000000003';
function setup({role='PRODUCER',revoked=false,swap=false,foreign=false,missing=[],staleAfter=false,pickupCoverage}={}){
 let epoch='1',calls=[],activationReads=0;const summary=createDashboardSummary({getCurrent:()=>({actor,sessionEpoch:epoch}),enabledRoute:n=>!missing.includes(n),rpc:async(n,a)=>{
 calls.push(n);if(n==='read_my_city_commercial_actor_activations'){activationReads++;return [{role,activation_id:actor,capability_current:!revoked&&!(staleAfter&&activationReads>1),...(pickupCoverage?{pickup_coverage:pickupCoverage}: {})}];}
 if(n==='read_my_city_commercial_enrollments')return [{role,policy_current:true,private_evidence_current:true,review_attested:true,membership_status:'ACTIVE',intake_status:'APPROVED',private_secret:'never'}];
 if(n==='list_my_city_commercial_catalogue_work'){if(swap)epoch='2';return [{draft_id:draft,product_name:'QA cloth',producer_confirmed:false,sale_ready:false,private_secret:'never'}];}
 if(n==='read_my_city_commercial_catalogue_permissions')return {draft_id:draft,can_producer_confirm:!foreign};
 if(n==='list_my_city_commercial_stock_dashboard')return {actor_id:foreign?other:actor,mode:'test',lots:[{product_name:'QA cloth',lot_status:'AVAILABLE',reviewable_available_quantity:2,active_held_quantity:1,view_scope:'CUSTODY',private_secret:'never'}],dispatch:[],receive:[]};
 if(n==='list_my_city_commercial_operations_work')return {actor_id:actor,mode:'test',operation:a.p_operation,rows:[]};
 if(n==='read_my_city_commercial_delivery_status')return [{admission_current:!revoked,coverage:[{district:'Ujjain',pincode:'456001',daily_capacity:3,status:'REVIEWED_PENDING_ROUTE'},{district:'other',pincode:'456002',status:'REVIEW_REQUIRED'}],home_delivery_active:false}];
 throw Error('unexpected '+n);}});return {summary,calls};
}
test('producer supply uses fresh per-draft permission and no raw order or private data',async()=>{const x=setup();const v=await x.summary('/workspace/producer/orders');assert.equal(v.panels.supply.rows[0].productName,'QA cloth');assert.equal(v.panels.supply.rows[0].saleReady,false);assert.ok(!JSON.stringify(v).includes('never'));assert.equal(x.calls.filter(n=>n==='read_my_city_commercial_actor_activations').length,2);assert.equal((await setup({foreign:true}).summary('/workspace/producer/orders')).panels.supply.rows.length,0);});
test('stale role/session and missing permissions fail closed',async()=>{const x=setup({revoked:true});assert.equal((await x.summary('/workspace/producer/overview')).status,'CAPABILITY_REVIEW_REQUIRED');assert.ok(!x.calls.includes('list_my_city_commercial_catalogue_work'));assert.equal((await setup({swap:true}).summary('/workspace/producer/orders')).status,'SESSION_CHANGED');assert.deepEqual((await setup({staleAfter:true}).summary('/workspace/producer/overview')).panels,{});});
test('seller/counter only exact scoped output; missing route not represented as zero',async()=>{const x=setup({role:'SELLER'});let v=await x.summary('/workspace/seller/overview');assert.equal(v.panels.stock.rows[0].available,2);assert.ok(!JSON.stringify(v).includes('never'));v=await setup({role:'SELLER',foreign:true}).summary('/workspace/seller/overview');assert.equal(v.panels.stock.status,'REVIEW_REQUIRED');v=await setup({role:'FRANCHISE',missing:['list_my_city_commercial_stock_dashboard']}).summary('/workspace/franchise/overview');assert.equal(v.panels.stock.status,'REVIEW_REQUIRED');v=await setup({role:'FRANCHISE'}).summary('/workspace/franchise/territories');assert.equal(v.panels.coverage.status,'EXACT_SERVICE_AREA_PROJECTION_NOT_ADMITTED');});
test('partner own current reviewed coverage is not delivery activation',async()=>{const v=await setup({role:'DELIVERY'}).summary('/workspace/partner/coverage');assert.equal(v.panels.coverage.rows.length,1);assert.equal(v.panels.coverage.rows[0].homeDeliveryActive,false);assert.equal((await setup({revoked:true}).summary('/workspace/partner/overview')).panels.coverage.rows.length,0);});

test('0232 reviewed own pickup coverage exact, no exclusivity or stock claim',async()=>{
 const c={status:'CURRENT_SCOPED_PICKUP_REVIEW',limited:false,exclusive:false,home_delivery_active:false,stock_or_slot_reserved:false,rows:[{district:'Ujjain',pincode:'456001',route_status:'REVIEWED_PICKUP_ROUTE',offer_check:'SALE_OR_STOCK_REVIEW_REQUIRED'}]};
 const v=await setup({role:'FRANCHISE',pickupCoverage:c}).summary('/workspace/franchise/territories');
 assert.equal(v.panels.coverage.rows[0].pincode,'456001');assert.equal(v.panels.coverage.rows[0].offerCheck,'SALE_OR_STOCK_REVIEW_REQUIRED');assert.equal(v.panels.coverage.exclusive,false);assert.equal(v.panels.coverage.stockOrSlotReserved,false);
 assert.equal((await setup({role:'SELLER',pickupCoverage:{...c,exclusive:true}}).summary('/workspace/seller/service-area')).status,'REVIEW_REQUIRED');
 assert.equal((await setup({role:'SELLER',pickupCoverage:{...c,rows:[]}}).summary('/workspace/seller/service-area')).panels.coverage.status,'CURRENT_SCOPED_PICKUP_REVIEW');
 assert.deepEqual((await setup({role:'SELLER',pickupCoverage:c,staleAfter:true}).summary('/workspace/seller/service-area')).panels,{});
});
