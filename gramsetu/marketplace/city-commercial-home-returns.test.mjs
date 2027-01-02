import test from 'node:test';import assert from 'node:assert/strict';
import {homeReturnEnabled,validHomeReturnRow,validHomeReturnQueue,validHomeReturnOptions} from './city-commercial-home-returns.js';
const O='00000000-0000-4000-a000-000000000001',R='00000000-0000-4000-a000-000000000002',U='00000000-0000-4000-a000-000000000003',P='00000000-0000-4000-a000-000000000004',d='2026-12-23T10:00:00Z',end='2026-12-24T10:00:00Z';
const cfg={enabled:true,homeTestEnabled:true,homeAftercareTestEnabled:true,mode:'test',getSession(){},callRpc(){}};
const buyer={orderId:O,productName:'QA handloom',orderQuantity:1,deliveredAt:d,returnId:null,returnQuantity:null,returnReason:null,returnStatus:'NO_RETURN',refundStatus:'NONE',refundAmountMinor:null,returnDeadline:end,changeMindDeadline:end,action:'REQUEST_RETURN',packet:null,testOnly:true};
const seller={...buyer,returnId:R,returnQuantity:1,returnReason:'WRONG_ITEM',returnStatus:'REQUESTED',refundStatus:'REVIEW_REQUIRED',action:'APPLY_PACKET',packet:{packetId:P,operation:'SELLER_REVIEW',quantity:1,condition:null,amountMinor:null,reviewedAt:d,validUntil:end}};
const finance={...seller,returnStatus:'RECEIVED',packet:{...seller.packet,operation:'FINANCE_REFUND',quantity:null,amountMinor:2500}};
test('test-only explicit config',()=>{assert(homeReturnEnabled('customer','orders',cfg));assert(homeReturnEnabled('seller','returns',cfg));assert(homeReturnEnabled('finance','finance',cfg));assert(!homeReturnEnabled('customer','orders',{...cfg,mode:'live'}));assert(!homeReturnEnabled('customer','orders',{...cfg,homeAftercareTestEnabled:false}));assert(!homeReturnEnabled('seller','public',cfg));});
test('owner and independent scoped packet',()=>{assert(validHomeReturnRow(buyer,'BUYER'));assert(validHomeReturnRow(seller,'SELLER'));assert(validHomeReturnRow(finance,'FINANCE'));assert(!validHomeReturnRow(finance,'SELLER'));assert(!validHomeReturnRow(seller,'BUYER'));assert(!validHomeReturnRow({...seller,packet:{...seller.packet,quantity:2}},'SELLER'));});
test('exact scoped envelope',()=>{const q={mode:'test',actorId:U,role:'BUYER',rows:[buyer]};assert(validHomeReturnQueue(q,'BUYER',U));assert(!validHomeReturnQueue({...q,actorId:O},'BUYER',U));assert(!validHomeReturnQueue({...q,mode:'live'},'BUYER',U));assert(!validHomeReturnQueue({...q,rows:[buyer,buyer]},'BUYER',U));});
test('pending packet does not fabricate refund or evidence approval',()=>{assert(validHomeReturnRow({...finance,action:'AWAITING_PRIVATE_REVIEW',packet:null},'FINANCE'));assert(!validHomeReturnRow({...finance,packet:null},'FINANCE'));assert(!validHomeReturnRow({...finance,packet:{...finance.packet,amountMinor:0}},'FINANCE'));assert(!validHomeReturnRow({...finance,refundStatus:'PAID'},'FINANCE'));});

test('reverse-availability result permits only a zero-fee non-bookable TEST read',()=>{
 const options={eligible:true,centreAvailable:false,homeAvailable:true,buyerCollectionFeeMinor:0,bookingEnabled:false,testOnly:true};
 assert(validHomeReturnOptions(options));
 assert(validHomeReturnOptions({...options,eligible:false,homeAvailable:false}));
 for (const override of [{eligible:false},{bookingEnabled:true},{buyerCollectionFeeMinor:1},{testOnly:false},{address:'unexpected'},{homeAvailable:1}]){
  assert(!validHomeReturnOptions({...options,...override}));
 }
});

test('verified TEST refund requires evidence of the return and recorded amount',()=>{
 const refunded={
  ...buyer,returnId:R,returnQuantity:1,returnReason:'WRONG_ITEM',
  returnStatus:'RECEIVED',refundStatus:'REFUNDED',refundAmountMinor:700,action:'NONE'
 };
 assert(validHomeReturnRow(refunded,'BUYER'));
 const withoutReturn={...buyer,action:'NONE',refundStatus:'REFUNDED',refundAmountMinor:700};
 assert(!validHomeReturnRow(withoutReturn,'BUYER'));
 assert(!validHomeReturnRow({...refunded,refundAmountMinor:null},'BUYER'));
 const queue={mode:'test',role:'BUYER',actorId:U,rows:[withoutReturn]};
 assert(!validHomeReturnQueue(queue,'BUYER',U));
});
