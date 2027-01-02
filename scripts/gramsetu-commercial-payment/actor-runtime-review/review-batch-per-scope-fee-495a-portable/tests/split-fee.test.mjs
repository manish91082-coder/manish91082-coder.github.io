/** Actual pure current parser, synthetic fixture exactly shaped and priced like
 * immutable canonical 0246 scope pair; no database, host, signer or money. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixedBatchQuotes,reviewFixedBatchReceipt} from '../source-overlay/gramsetu/marketplace/rich-batch-action-test.mjs';
import {currentBatchStatus} from '../source-overlay/gramsetu/marketplace/rich-batch-current-status-test.mjs';
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const p={scopeA:id(1),scopeB:id(2),slotA:id(3),slotB:id(4),batchRequest:id(5)};
const orderA=id(6),orderB=id(7),sellerA=id(8),sellerB=id(9);
const quote=(i,fee)=>({currency:'INR',offer_scope_id:[p.scopeA,p.scopeB][i],pickup_slot_id:[p.slotA,p.slotB][i],quantity:1,total_minor:3000,pickup_fee_minor:fee,unit_price_minor:3000-fee,subtotal_minor:3000-fee,tax_minor:0,seller_of_record_id:[sellerA,sellerB][i],seller_name:'TEST seller '+i,product_name:'TEST product'});
const quotes=(a=500,b=0)=>[quote(0,a),quote(1,b)];
const receipt=(a=500,b=0,totalFee=a+b)=>({batch_id:id(10),batch_request_id:p.batchRequest,currency:'INR',mode:'test',order_count:2,payment_model:'SEPARATE_CANONICAL_ORDER_PAYMENTS',total_minor:6000,total_pickup_fee_minor:totalFee,orders:[{offer_scope_id:p.scopeA,pickup_slot_id:p.slotA,order_id:orderA,seller_id:sellerA,total_minor:3000,pickup_fee_minor:a,separate_payment_obligation:true},{offer_scope_id:p.scopeB,pickup_slot_id:p.slotB,order_id:orderB,seller_id:sellerB,total_minor:3000,pickup_fee_minor:b,separate_payment_obligation:true}]});
const statuses=b=>[{order_id:orderA,mode:'test',currency:'INR',seller_of_record_id:sellerA,amount_minor:3000,order_status:'SELLER_ACCEPTED',payment_status:'NOT_STARTED'},{order_id:orderB,mode:'test',currency:'INR',seller_of_record_id:sellerB,amount_minor:3000,order_status:b,payment_status:'NOT_STARTED'}];
const denied=f=>assert.throws(f,/BATCH_SCOPE_CLOSED/);
test('exact 0246 synthetic scope A ₹30 including ₹5; B ₹30 fee zero',()=>assert.deepEqual(reviewFixedBatchQuotes(quotes(),p),quotes()));
test('swap fees with each quote and total independently balanced: denied',()=>denied(()=>reviewFixedBatchQuotes(quotes(0,500),p)));
test('both fee ₹5 or both fee zero: denied',()=>{denied(()=>reviewFixedBatchQuotes(quotes(500,500),p));denied(()=>reviewFixedBatchQuotes(quotes(0,0),p));});
test('misallocate ₹4/₹1 while preserving total ₹5: denied',()=>denied(()=>reviewFixedBatchQuotes(quotes(400,100),p)));
test('malformed quote totals, seller identity and slot stay denied',()=>{let q=quotes();q[0].subtotal_minor--;denied(()=>reviewFixedBatchQuotes(q,p));q=quotes();q[1].seller_of_record_id=sellerA;denied(()=>reviewFixedBatchQuotes(q,p));q=quotes();q[1].pickup_slot_id=p.slotA;denied(()=>reviewFixedBatchQuotes(q,p));});
test('exact native-shaped receipt original ₹60 / original aggregate ₹5',()=>{const r=receipt();assert.equal(reviewFixedBatchReceipt(r,p).a.pickup_fee_minor,500);assert.equal(reviewFixedBatchReceipt(r,p).b.pickup_fee_minor,0);assert.equal(r.total_minor,6000);assert.equal(r.total_pickup_fee_minor,500);});
test('receipt allows canonical sort by scope, not arbitrary ordinal',()=>{const r=receipt();r.orders.reverse();assert.equal(reviewFixedBatchReceipt(r,p).a.order_id,orderA);});
test('receipt swapped or redistributed fee with aggregate still ₹5: denied',()=>{denied(()=>reviewFixedBatchReceipt(receipt(0,500),p));denied(()=>reviewFixedBatchReceipt(receipt(400,100),p));});
test('receipt aggregate ₹10, even correct per-scope rows: denied',()=>denied(()=>reviewFixedBatchReceipt(receipt(500,0,1000),p)));
test('receipt duplicate, wrong slots, merged obligation remain denied',()=>{let r=receipt();r.orders[1].order_id=orderA;denied(()=>reviewFixedBatchReceipt(r,p));r=receipt();r.orders[1].pickup_slot_id=p.slotA;denied(()=>reviewFixedBatchReceipt(r,p));r=receipt();r.orders[1].separate_payment_obligation=false;denied(()=>reviewFixedBatchReceipt(r,p));});
test('current native-shaped status pending sibling fee zero then declined: no fee shift or payment authority',()=>{const r=receipt();reviewFixedBatchReceipt(r,p);const initial=currentBatchStatus(r,statuses('ORDER_CREATED'));assert.equal(initial.originalMinor,6000);assert.equal(initial.remainingMinor,6000);assert.equal(initial.remainingFeeMinor,500);assert.equal(initial.approvedMinor,3000);assert.equal(initial.pendingMinor,3000);const current=currentBatchStatus(r,statuses('SELLER_REJECTED'));assert.equal(current.originalMinor,6000);assert.equal(current.remainingMinor,3000);assert.equal(current.approvedMinor,3000);assert.equal(current.declinedMinor,3000);assert.equal(current.remainingFeeMinor,500);assert.equal(current.paymentAuthority,false);});
