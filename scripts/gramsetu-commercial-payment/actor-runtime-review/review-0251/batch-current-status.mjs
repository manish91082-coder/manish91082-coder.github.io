// Detached TEST-only narrow E05 projection from one immutable canonical batch receipt
// + fresh authorized buyer order list. No operation, payment or auth authority.
const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999999;
const state=new Set(['ORDER_CREATED','SELLER_ACCEPTED','SELLER_REJECTED']);
const fail=()=>{throw new Error('E05_CURRENT_STATUS_UNAVAILABLE')};
export function currentBatchStatus(receipt,rows){
 if(!receipt||receipt.mode!=='test'||receipt.currency!=='INR'||receipt.payment_model!=='SEPARATE_CANONICAL_ORDER_PAYMENTS'
 ||!id.test(receipt.batch_id)||!id.test(receipt.batch_request_id)||!Array.isArray(receipt.orders)||receipt.orders.length!==receipt.order_count
 ||!Number.isInteger(receipt.order_count)||receipt.order_count<1||receipt.order_count>12||!Array.isArray(rows)||rows.length>50
 ||!Number.isSafeInteger(receipt.total_minor)||!Number.isSafeInteger(receipt.total_pickup_fee_minor))fail();
 const ids=new Set(),live=new Map();
 for(const row of rows){if(!row||!id.test(row.order_id)||live.has(row.order_id))fail();live.set(row.order_id,row);}
 const lines=receipt.orders.map(item=>{
  if(!item||!id.test(item.order_id)||ids.has(item.order_id)||!id.test(item.seller_id)||!amount(item.total_minor)
     ||!amount(item.pickup_fee_minor)||item.pickup_fee_minor>item.total_minor||item.separate_payment_obligation!==true)fail();
  ids.add(item.order_id);
  const r=live.get(item.order_id);
  if(!r||r.mode!=='test'||r.currency!=='INR'||r.seller_of_record_id!==item.seller_id||r.amount_minor!==item.total_minor||!state.has(r.order_status)||r.payment_status!=='NOT_STARTED')fail();
  return {orderId:r.order_id,state:r.order_status,originalMinor:item.total_minor,remainingMinor:r.order_status==='SELLER_REJECTED'?0:item.total_minor,
   acceptedMinor:r.order_status==='SELLER_ACCEPTED'?item.total_minor:0,
   remainingFeeMinor:r.order_status==='SELLER_REJECTED'?0:item.pickup_fee_minor};
 });
 const sum=k=>lines.reduce((s,r)=>s+r[k],0);
 if(sum('originalMinor')!==receipt.total_minor||receipt.orders.reduce((s,r)=>s+r.pickup_fee_minor,0)!==receipt.total_pickup_fee_minor)fail();
 const remaining=sum('remainingMinor'),approved=sum('acceptedMinor'),fees=sum('remainingFeeMinor');
 return Object.freeze({mode:'test',batchId:receipt.batch_id,originalMinor:receipt.total_minor,remainingMinor:remaining,approvedMinor:approved,remainingFeeMinor:fees,
  pendingMinor:remaining-approved,declinedMinor:receipt.total_minor-remaining,lines:Object.freeze(lines.map(Object.freeze)),paymentAuthority:false});
}
export function renderCurrentBatchStatus(target,value){
 target.replaceChildren();
 const money=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
 const add=(key,text)=>{const p=document.createElement('p');p.dataset.batchStatus=key;p.textContent=text;target.append(p);};
 if(!value){add('unavailable','थैले की वर्तमान स्थिति उपलब्ध नहीं है। दोबारा जाँचें।');return;}
 add('original','मूल दर्ज थैला: '+money(value.originalMinor));
 add('remaining','अभी शेष ऑर्डर की राशि: '+money(value.remainingMinor));
 add('approved','विक्रेता से स्वीकृत ऑर्डर की राशि: '+money(value.approvedMinor));
 add('pending','मंज़ूरी बाकी: '+money(value.pendingMinor));
 add('declined','मना किए गए ऑर्डर की मूल राशि: '+money(value.declinedMinor)+' · देय नहीं');
 add('fee','शेष ऑर्डर का केंद्र शुल्क: '+money(value.remainingFeeMinor));
 add('payment','प्रत्येक स्वीकृत ऑर्डर का भुगतान अलग है। यह स्थिति भुगतान की अनुमति नहीं देती।');
}
