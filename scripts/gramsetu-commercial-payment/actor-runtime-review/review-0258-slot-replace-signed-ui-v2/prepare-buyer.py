"""Apply narrow Q90 patch to exact fa9 Q05-v3 buyer source, no canonical edit."""
from pathlib import Path
import hashlib,sys
b=Path(sys.argv[1]).read_bytes();assert hashlib.sha256(b).hexdigest()=='8608011d8f4435a8514c2cf227afbf8b0a1ce785634afa8ce306bedc5f383e01'
s=b.decode()
# Existing Q05 guarded epoch/session/offline paths are inherited exactly.
anchor=" if(!cancelRequests.has(o.order_id)&&['SELLER_ACCEPTED','PAYMENT_PENDING'].includes(o.order_status)"
assert s.count(anchor)==1
panel=r'''
 // Detached review-only Q90. The feature is deliberately unavailable by default
 // and cannot be enabled by query/storage. Current signed review governs payment.
 let slotPaymentAllowed=true;
 if(cfg.mode==='test'&&cfg.slotReplacementEnabled===true&&o.order_status==='SELLER_ACCEPTED'&&o.payment_status==='NOT_STARTED'){
  slotPaymentAllowed=false;
  const box=node('section',null,{'data-city-slot-replacement':'true'});card.append(box);
  box.append(node('h4','केंद्र पर सामान लेने का समय'),node('p',`अभी का समय: ${time(o.opens_at)} से ${time(o.closes_at)}`));
  const hold=node('p','समय और भुगतान की सुरक्षित जाँच जारी है।');box.append(hold);
  let a=null;
  try{if(typeof cfg.readSlotReplacement==='function')a=await cfg.readSlotReplacement({orderId:o.order_id});}catch{}
  if(!valid(e)||await session(e)!==id||offline())return;
  if(a?.orderId===o.order_id&&a.status==='PROFILE_REVIEW_REQUIRED'&&a.paymentAllowed===false&&uuid.test(a.slotId||'')){
   hold.textContent='नया समय सर्वर पर दर्ज है। नए समय की अलग सुरक्षित मंज़ूरी तक भुगतान और सामान सौंपना बंद है।';
  }else if(a?.orderId===o.order_id&&a.status==='AVAILABLE'&&a.paymentAllowed===true&&uuid.test(a.packetId||'')&&uuid.test(a.requestId||'')&&validQuote(a.quote,a.quote?.offer_scope_id,a.quote?.pickup_slot_id,o.quantity)&&uuid.test(a.quote.offer_scope_id||'')&&uuid.test(a.quote.pickup_slot_id||'')&&a.quote.total_minor===o.amount_minor&&a.quote.pickup_site_name===o.pickup_site_name&&typeof a.terms==='string'&&a.terms.length<=4096&&await sha256Text(a.terms)===a.quote.terms_sha256&&typeof cfg.applySlotReplacement==='function'){
   if(!valid(e)||await session(e)!==id||offline())return;
   slotPaymentAllowed=true;hold.textContent='पुराना समय सुरक्षित है। नया समय चुनना वैकल्पिक है।';
   const picked=node('div',null);let choosing=false;
   const choose=button('दूसरा समय देखें',()=>guarded(async x=>{
    if(await session(x)!==id||!valid(x)||offline())return;
    choosing=true;card.querySelector('[data-city-slot-payment]')?.remove();choose.disabled=true;
    const q=a.quote;
    picked.replaceChildren(node('p',`नया समय: ${time(q.opens_at)} से ${time(q.closes_at)}`),node('p','वही केंद्र: '+q.pickup_site_name),node('p',`सामान ${money(q.subtotal_minor)} + कर ${money(q.tax_minor)} + केंद्र ${money(q.pickup_fee_minor)} = ${money(q.total_minor)}`),node('p','पहले का माल, दाम और समय तब तक सुरक्षित हैं जब तक सर्वर नया समय स्वीकार नहीं करता।'),node('h4','मंज़ूर शर्तें'),node('p',a.terms));
    const check=node('input',null,{type:'checkbox'}),label=node('label','मैंने नया समय, वही केंद्र, कुल दाम और शर्तें पढ़कर पुष्टि की।');label.prepend(check);
    const change=button('नए समय की पुष्टि करें',()=>guarded(async y=>{
     if(!choosing||!check.checked){notice('पहले नए समय की पुष्टि करें।');return;}
     if(await session(y)!==id||!valid(y)||offline())return;
     check.disabled=true;change.disabled=true;
     try{
      const result=await cfg.applySlotReplacement({orderId:o.order_id,packetId:a.packetId,requestId:a.requestId,quote:q,confirmed:true});
      if(!valid(y)||await session(y)!==id||offline())return;
      if(result?.status!=='PROFILE_REVIEW_REQUIRED'||result.orderId!==o.order_id||result.slotId!==q.pickup_slot_id||result.paymentAllowed!==false)throw Error('SLOT_REPLACE_UNCERTAIN');
      await renderOrders(y);if(valid(y))notice('नया समय दर्ज है। अलग सुरक्षित मंज़ूरी तक भुगतान न करें।');
     }catch{if(valid(y)){notice('समय बदलने की स्थिति अभी स्पष्ट नहीं है। नया अनुरोध या भुगतान न करें; सर्वर की स्थिति फिर जाँचें।');picked.replaceChildren(button('समय की स्थिति फिर जाँचें',refresh));}}
    }));
    picked.append(label,change,button('पुराना समय जाँचें',refresh));
   }));
   box.append(choose,picked);
  }else if(a?.orderId===o.order_id&&['UNAVAILABLE','NOT_APPLICABLE'].includes(a.status)&&a.paymentAllowed===true){
   slotPaymentAllowed=true;hold.textContent='नया समय उपलब्ध नहीं। पुराना समय सुरक्षित है।';
  }else hold.textContent='नए समय की सुरक्षित स्थिति उपलब्ध नहीं। भुगतान करने से पहले स्थिति फिर जाँचें।';
 }
'''
s=s.replace(anchor,panel+anchor.replace("if(!cancelRequests","if(slotPaymentAllowed&&!cancelRequests"))
# Exact existing payment click path stays guarded. Label its actual button on
# reviewed slot-enabled cards so selecting new time removes it synchronously.
old="card.append(button('सुरक्षित भुगतान खोलें',()=>guarded(async x=>{"
new="card.append(button('सुरक्षित भुगतान खोलें',()=>guarded(async x=>{"
assert s.count(old)==1
# After existing full append, tag only exact actual pay button (not cancellation).
end="else card.append(node('p','भुगतान सेवा अभी सक्रिय नहीं है।'));}"
assert s.count(end)==1
s=s.replace(end,end+"\n if(cfg.mode==='test'&&cfg.slotReplacementEnabled===true){const pay=[...card.querySelectorAll('button')].find(b=>b.textContent==='सुरक्षित भुगतान खोलें');if(pay)pay.setAttribute('data-city-slot-payment','true');}")
Path(sys.argv[2]).write_text(s)
