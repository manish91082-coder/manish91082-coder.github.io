import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCommercialPostgresLedgerPort} from './postgres-port.mjs';
test('committed SQL port parameterizes all input, no arbitrary query or early success',async()=>{
 const calls=[],ctx={provider:'RAZORPAY',mode:'test',accountId:'acc_QA'};
 const port=createCommercialPostgresLedgerPort({runCommitted:async(sql,args)=>{calls.push({sql,args});return {rows:[{value:{result:'COMMITTED'}}]};}});
 const attack="evt_x');DROP SCHEMA marketplace;--";
 await port.authorize({...ctx,operation:'START'});
 await port.claimIntent({...ctx,userId:'u',orderId:'o'});
 await port.completeIntent({...ctx,paymentId:'p',claimId:'c',providerOrderId:'order_QA',providerOrderStatus:'created',receipt:'r'});
 await port.markAmbiguous({...ctx,paymentId:'p',claimId:'c',providerOrderId:null});
 await port.findBuyerIntent({...ctx,userId:'u',orderId:'o'});
 await port.findProviderIntent({...ctx,providerOrderId:'order_QA'});
 await port.findRefundBinding({...ctx,paymentId:'p',providerRefundId:'rfnd_QA'});
 await port.recordEvidence({...ctx,kind:'PAYMENT_FETCH',providerEventId:attack,digest:'a',canonicalPaymentId:'p',canonicalOrderId:'o',data:{captured:true}});
 assert.equal(calls.length,8);
 assert.ok(calls.every(c=>/^SELECT marketplace\.commercial_gateway_[a-z_]+\(/.test(c.sql)&&!c.sql.includes(attack)));
 assert.deepEqual(calls.at(-1).args,['acc_QA','test','PAYMENT_FETCH',attack,'a','p','o','{"captured":true}']);
 assert.throws(()=>port.authorize({...ctx,mode:'invalid',operation:'START'}),/scope_invalid/);
 assert.equal(calls.length,8);
});
test('null read allowed; malformed or rejected transaction never acknowledged',async()=>{
 const ctx={provider:'RAZORPAY',mode:'test',accountId:'acc_QA'};
 const readport=createCommercialPostgresLedgerPort({runCommitted:async()=>({rows:[{value:null}]})});
 assert.equal(await readport.findProviderIntent({...ctx,providerOrderId:'order_QA'}),null);
 await assert.rejects(readport.authorize({...ctx,operation:'START'}),/value_invalid/);
 const broken=createCommercialPostgresLedgerPort({runCommitted:async()=>{throw Error('commit failed');}});
 await assert.rejects(broken.recordEvidence({...ctx,kind:'PROVIDER_REVIEW',providerEventId:'evt_QA',digest:'a',data:{event:'settlement.processed'}}),/commit failed/);
});
