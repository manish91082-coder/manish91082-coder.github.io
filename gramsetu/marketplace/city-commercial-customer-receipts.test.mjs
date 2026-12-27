import test from 'node:test';import assert from 'node:assert/strict';
import {validReceiptRows,validCustomerReceipt,receiptText,customerReceiptsEnabled} from './city-commercial-customer-receipts.js';
const id='cc000000-0000-0000-0000-000000000000',order='dd000000-0000-0000-0000-000000000000',date='2026-12-23T00:00:00Z';
const row={orderId:order,orderNumber:'QA-ORDER',productName:'कला',createdAt:date,mode:'test'};
const r={id,orderId:order,documentNumber:'QA-RECEIPT-'+id,orderNumber:row.orderNumber,mode:'test',journey:'HOME',productName:row.productName,sku:'QA-1',sellerName:'TEST SELLER',quantity:2,unitMinor:500,subtotalMinor:1000,taxMinor:100,fulfilmentMinor:200,captureMinor:1300,currency:'INR',capturedAt:date,issuedAt:date,method:'ONLINE',taxInvoice:false,testOnly:true};
test('receipt exact original arithmetic and honest mark',()=>{assert(validReceiptRows([row],'test'));assert(validCustomerReceipt(r,row,'test'));assert(receiptText(r).includes('टैक्स इनवॉइस नहीं'));assert(receiptText(r).includes('वास्तविक पैसा नहीं'));});
test('fail closed wrong amount, mode, role and hidden IDs',()=>{assert(!validCustomerReceipt({...r,captureMinor:1299},row,'test'));assert(!validCustomerReceipt({...r,providerPaymentId:'pay_secret'},row,'test'));assert(!validCustomerReceipt({...r,taxInvoice:true},row,'test'));assert(!validCustomerReceipt({...r,method:'TEST_CENTER_CASH'},row,'test'));assert(!validReceiptRows([row,row],'test'));assert(!validReceiptRows([row],'live'));assert(!customerReceiptsEnabled('seller','orders',{enabled:true,customerReceiptsEnabled:true,mode:'test',getSession(){},callRpc(){}}));});
test('receipt timestamps require a real calendar date and explicit offset',()=>{
 for(const bad of ['2026-12-23','2026-12-23T00:00:00','2026-02-29T00:00:00Z','2026-12-23T24:00:00Z']){
  assert.equal(validReceiptRows([{...row,createdAt:bad}],'test'),false,bad);
  assert.equal(validCustomerReceipt({...r,capturedAt:bad},row,'test'),false,bad);
  assert.equal(validCustomerReceipt({...r,issuedAt:bad},row,'test'),false,bad);
 }
 const equivalent={...r,capturedAt:'2026-12-23T05:30:00.000000+05:30',issuedAt:'2026-12-23T05:30:00.000000+05:30'};
 assert(validCustomerReceipt(equivalent,row,'test'));
 assert.equal(receiptText(equivalent),receiptText(r));
 assert(validReceiptRows([{...row,createdAt:'2028-02-29T05:30:00.123456+05:30'}],'test'));
 assert(!validCustomerReceipt({...equivalent,issuedAt:'2026-12-23T05:29:59+05:30'},row,'test'));
});

test('receipt list rejects conflicting rows for the same UUID in different case',()=>{
 const duplicate={...row,orderId:row.orderId.toUpperCase(),orderNumber:'QA-OTHER'};
 assert(validReceiptRows([duplicate],'test'));
 assert.equal(validReceiptRows([row,duplicate],'test'),false);
 assert(validReceiptRows([row,{...duplicate,orderId:id}],'test'));
});

test('E07 binds order creation, capture and receipt issuance at PostgreSQL precision',()=>{
 const orderTime='2026-12-23T05:30:00.123455+05:30';
 const paid='2026-12-23T00:00:00.123456Z';
 const before='2026-12-23T00:00:00.123454Z';
 const after='2026-12-22T19:00:00.123457-05:00';
 for(const method of ['ONLINE','TEST_CENTER_CASH']){
  const receipt={...r,journey:'PICKUP',method,capturedAt:paid,issuedAt:after};
  const listed={...row,createdAt:orderTime};
  assert(validCustomerReceipt(receipt,listed,'test'));
  assert(!validCustomerReceipt({...receipt,issuedAt:orderTime},listed,'test'),'issuance precedes capture');
  assert(!validCustomerReceipt({...receipt,capturedAt:before},listed,'test'),'capture precedes order');
  assert(!validCustomerReceipt(receipt,{...listed,createdAt:after},'test'));
  assert(!validCustomerReceipt(receipt,{...listed,mode:'live'},'test'));
  assert(!validCustomerReceipt(receipt,{...listed,createdAt:'invalid'},'test'));
  assert(validCustomerReceipt({...receipt,capturedAt:orderTime,issuedAt:orderTime},listed,'test'));
  assert(validCustomerReceipt({...receipt,capturedAt:'2026-12-23T00:00:00.1Z',issuedAt:'2026-12-23T00:00:00.100000Z'},row,'test'));
 }
});
