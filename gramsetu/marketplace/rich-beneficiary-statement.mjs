// 0229 immutable beneficiary statement presentation. Caller supplies exact
// reviewed actor/role-bound reader; component never contacts an endpoint.
const n=(tag,t)=>{const a=document.createElement(tag);if(t!=null)a.textContent=String(t);return a;};
const kinds={SELLER:'SELLER_PAYABLE',FRANCHISE:'FRANCHISE_SELLER_PAYABLE',COUNTER:'COUNTER_PAYABLE',PRODUCER:'PRODUCER_NO_DIRECT_ALLOCATION',FINANCE:'FINANCE_ASSIGNED_ORDER'};
const status={AWAITING_ALLOCATION:'आवंटन अभी बाकी',AWAITING_OPS_CONFIRMATION:'संचालन पुष्टि बाकी — अंतिम देय नहीं',REVIEWED_STATEMENT_MATCH:'जाँचे विवरण से मेल — भुगतान नहीं',HISTORICAL_REVIEW_REQUIRED:'पुराना विवरण — नई जाँच बाकी',NO_DIRECT_PRODUCER_ALLOCATION:'इस ऑर्डर में उत्पादक को सीधा आवंटन नहीं',RECORDED_PAID_TITLE:'दर्ज थोक स्वामित्व के अलग भुगतान प्रमाण',HISTORICAL_EVIDENCE_REVOKED:'पुराना थोक प्रमाण — अब वर्तमान नहीं'};
const base=['label','kind','state','amountMinor','currency','reviewCurrent','paidBySystem'],finance=['capturedMinor','refundedMinor','providerFeeMinor','providerFeeTaxMinor','sellerPayableMinor','counterPayableMinor','commissionPayableMinor','merchantServicePayableMinor','taxLiabilityMinor'];
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x)),minor=x=>Number.isSafeInteger(x)&&x>=0;
const rupees=new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'});
function money(minorUnits){
 if(minorUnits===null)return 'राशि उपलब्ध नहीं / लागू नहीं';
 const paise=BigInt(minorUnits);
 const fraction=String(paise%100n).padStart(2,'0');
 return rupees.formatToParts(paise/100n).map(part=>part.type==='fraction'?fraction:part.value).join('');
}
const offsetOK=x=>Number.isInteger(x)&&x>=0&&x<=1000&&x%20===0;
export function validateStatementPage(v,role,offset){
 if(!Object.hasOwn(kinds,role)||!offsetOK(offset)||!exact(v,['testOnly','scope','rows','nextOffset','wholesale','wholesaleTruncated','payoutsEnabled'])||v.testOnly!==true||v.scope!=='PICKUP_AND_EXACT_WHOLESALE'||v.payoutsEnabled!==false||!Array.isArray(v.rows)||v.rows.length>20||!Array.isArray(v.wholesale)||v.wholesale.length>20||typeof v.wholesaleTruncated!=='boolean'||!(v.nextOffset===null||v.nextOffset===offset+20&&offsetOK(v.nextOffset)))throw Error('STATEMENT_INVALID');
 for(const r of v.rows){if(!exact(r,role==='FINANCE'?[...base,...finance]:base)||!/^GS-ST-[A-F0-9]{12}$/.test(r.label)||r.kind!==kinds[role]||r.currency!=='INR'||r.paidBySystem!==false||r.reviewCurrent!==(r.state==='REVIEWED_STATEMENT_MATCH'))throw Error('STATEMENT_INVALID');
 if(role==='PRODUCER'){if(r.state!=='NO_DIRECT_PRODUCER_ALLOCATION'||r.amountMinor!==null)throw Error('STATEMENT_INVALID');}
 else if(r.state==='AWAITING_ALLOCATION'){if(role==='FINANCE'||r.amountMinor!==null)throw Error('STATEMENT_INVALID');}
 else if(!['AWAITING_OPS_CONFIRMATION','REVIEWED_STATEMENT_MATCH','HISTORICAL_REVIEW_REQUIRED'].includes(r.state)||!minor(r.amountMinor))throw Error('STATEMENT_INVALID');
 if(role==='FINANCE'&&(!finance.every(k=>minor(r[k]))||r.capturedMinor-r.refundedMinor-r.providerFeeMinor-r.providerFeeTaxMinor!==r.amountMinor||['sellerPayableMinor','counterPayableMinor','commissionPayableMinor','merchantServicePayableMinor','taxLiabilityMinor'].reduce((a,k)=>a+r[k],0)!==r.amountMinor))throw Error('STATEMENT_INVALID');}
 if(new Set(v.rows.map(r=>r.label)).size!==v.rows.length)throw Error('STATEMENT_INVALID');
 if(offset!==0||!['SELLER','FRANCHISE'].includes(role)){if(v.wholesale.length||v.wholesaleTruncated)throw Error('STATEMENT_INVALID');}
 else if(v.wholesale.some(w=>!exact(w,['label','kind','state','amountMinor','currency','paidBySystem'])||!/^GS-WH-[A-F0-9]{12}$/.test(w.label)||w.kind!==(role==='SELLER'?'SUPPLIER_PAID_EVIDENCE':'FRANCHISE_PURCHASE_EVIDENCE')||!['RECORDED_PAID_TITLE','HISTORICAL_EVIDENCE_REVOKED'].includes(w.state)||!minor(w.amountMinor)||w.amountMinor<=0||w.currency!=='INR'||w.paidBySystem!==false)||new Set(v.wholesale.map(w=>w.label)).size!==v.wholesale.length)throw Error('STATEMENT_INVALID');
 return v;
}
const cadenceLabel={NEXT_BUSINESS_DAY:'अगला कार्यदिवस',WEEKLY:'साप्ताहिक विकल्प'};
const payoutStateLabel={
 AWAITING_MATCH:'मिलान की पुष्टि बाकी है।',
 NOT_ELIGIBLE:'इस रिकॉर्ड की राशि अभी भुगतान के लिए पात्र नहीं है।',
 CALENDAR_UNCONFIRMED:'कार्यदिवस का कैलेंडर अधूरा है। तारीख की पुष्टि बाकी है।'
};
const displayDate=new Intl.DateTimeFormat('hi-IN',{dateStyle:'long',timeZone:'UTC'});
function validatePayoutSchedule(value){
 if(!exact(value,['state','cadence','plannedDate','payoutStatus','testOnly'])||
    typeof value.state!=='string'||(value.cadence!==null&&typeof value.cadence!=='string')||
    value.testOnly!==true||value.payoutStatus!=='NOT_PAID_BY_THIS_SYSTEM')throw Error('PAYOUT_SCHEDULE_INVALID');
 if(value.state==='PLANNED'){
  if(!Object.hasOwn(cadenceLabel,value.cadence)||typeof value.plannedDate!=='string'||
     !/^\d{4}-\d{2}-\d{2}$/.test(value.plannedDate))throw Error('PAYOUT_SCHEDULE_INVALID');
  const date=new Date(value.plannedDate+'T00:00:00Z');
  if(!Number.isFinite(date.valueOf())||date.toISOString().slice(0,10)!==value.plannedDate)throw Error('PAYOUT_SCHEDULE_INVALID');
 }else if(!Object.hasOwn(payoutStateLabel,value.state)||value.plannedDate!==null||
    !(value.state==='CALENDAR_UNCONFIRMED'?Object.hasOwn(cadenceLabel,value.cadence):value.cadence===null)){
  throw Error('PAYOUT_SCHEDULE_INVALID');
 }
 return value;
}

export function mountRichBeneficiaryStatement(target,{role,readPage,isCurrent,readPayoutSchedule}){
 if(!Object.hasOwn(kinds,role)||typeof readPage!=='function'||typeof isCurrent!=='function')throw Error('STATEMENT_BINDING_REQUIRED');
 let disposed=false,busy=false,epoch=0,offset=0,next=null;
 const intro=n('p',role==='PRODUCER'?'उत्पादक का सीधा खुदरा आवंटन अलग स्वीकृति के बिना नहीं है। इसे शून्य कमाई न समझें।':role==='COUNTER'?'केवल अधिकृत स्थानीय केंद्र का खुदरा आवंटन; यह डिलीवरी की कमाई नहीं है।':'अपने अधिकृत नियंत्रित परीक्षण का निजी वित्त विवरण।');
 const statusLine=n('p');statusLine.setAttribute('role','status');statusLine.setAttribute('aria-live','polite');const cards=n('section'),prev=n('button','पिछला पेज'),more=n('button','और रिकॉर्ड देखें'),refresh=n('button','स्थिति फिर जाँचें');for(const b of [prev,more,refresh]){b.type='button';b.className='gs-action';}target.replaceChildren(intro,statusLine,cards,prev,more,refresh);
 const renderRows=(title,rows,wholesale)=>{const card=n('section');card.className='gs-card';card.append(n('h2',title));if(!rows.length)card.append(n('p','इस सीमित जाँचे विवरण में कोई रिकॉर्ड नहीं।'));for(const row of rows){const article=n('article');article.append(n('h3',row.label),n('p',status[row.state]),n('p',money(row.amountMinor)));if(role==='FINANCE'&&!wholesale){const dl=n('dl'),labels=['संग्रह','रिफंड','प्रदाता शुल्क','प्रदाता शुल्क कर','विक्रेता देय','केंद्र देय','कमीशन देय','व्यापारी सेवा देय','कर देय'];finance.forEach((key,i)=>dl.append(n('dt',labels[i]),n('dd',money(row[key]))));article.append(dl);}
 if(role==='SELLER'&&!wholesale&&row.reviewCurrent&&typeof readPayoutSchedule==='function')mountSchedule(article,row.label);
 card.append(article);}return card;};
 function mountSchedule(article,label){
  const check=n('button','टेस्ट भुगतान की संभावित तारीख देखें'),line=n('p');
  check.type='button';check.className='gs-action';line.setAttribute('role','status');
  article.append(check,line);
  const v=epoch;
  const current=()=>!disposed&&epoch===v&&article.isConnected&&isCurrent();
  check.onclick=async()=>{
   if(check.getAttribute('aria-disabled')==='true'||!current())return;
   check.setAttribute('aria-disabled','true');line.textContent='संभावित तारीख जाँच रहे हैं।';
   try{
    const value=validatePayoutSchedule(await readPayoutSchedule({label}));
    if(!current())return;
    if(value.state==='PLANNED'){
     const date=n('time',displayDate.format(new Date(value.plannedDate+'T00:00:00Z')));
     date.dateTime=value.plannedDate;
     line.replaceChildren(cadenceLabel[value.cadence]+' · संभावित तारीख ',date,'। इस सिस्टम ने भुगतान नहीं भेजा है।');
    }else line.textContent=payoutStateLabel[value.state];
   }catch{
    if(current())line.textContent='संभावित तारीख सत्यापित नहीं हुई।';
   }finally{
    if(current())check.removeAttribute('aria-disabled');
    else line.replaceChildren();
   }
  };
 }
 const navigation=[prev,more,refresh];
 async function load(newOffset){
 if(disposed||busy)return;
 busy=true;offset=newOffset;const v=++epoch;
 cards.replaceChildren();statusLine.textContent='अधिकृत विवरण जाँच रहे हैं।';
 for(const control of navigation)control.setAttribute('aria-disabled','true');
 const live=()=>!disposed&&target.isConnected&&epoch===v&&isCurrent();
 try{const page=validateStatementPage(await readPage({offset:newOffset}),role,newOffset);if(!live())return;next=page.nextOffset;
 cards.append(renderRows(role==='PRODUCER'?'सीधे उत्पादक आवंटन की स्थिति':'खुदरा पिकअप आवंटन / देय विवरण',page.rows,false));
 if(newOffset===0&&['SELLER','FRANCHISE'].includes(role)){cards.append(n('p','नीचे का थोक प्रमाण खुदरा देय से अलग है। इसे जोड़कर नया देय या भुगतान न मानें।'),renderRows('अलग थोक साक्ष्य — नया भुगतान नहीं',page.wholesale,true));if(page.wholesaleTruncated)cards.append(n('p','थोक विवरण सीमित है; और रिकॉर्ड संभव हैं।'));}
 statusLine.textContent='वर्तमान अधिकृत परीक्षण विवरण जाँचा गया। कोई भुगतान या निकासी विकल्प नहीं।';
 }catch{if(live()){cards.replaceChildren();next=null;statusLine.textContent='अधिकृत वित्त विवरण की वर्तमान पुष्टि नहीं मिली। इसे शून्य देय न मानें।';}}
 finally{
  busy=false;
  if(live()){
   const focused=document.activeElement;
   for(const control of navigation)control.removeAttribute('aria-disabled');
   prev.disabled=offset===0;more.disabled=next===null;
   if((focused===prev&&prev.disabled)||(focused===more&&more.disabled))refresh.focus();
  }
 }}
 prev.onclick=()=>{if(offset>0)void load(offset-20);};more.onclick=()=>{if(next!==null)void load(next);};refresh.onclick=()=>void load(offset);void load(0);return{dispose(){disposed=true;epoch++;target.replaceChildren();}};
}
