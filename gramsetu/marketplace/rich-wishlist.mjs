// 0237 exact buyer-only TEST reference wishlist; no stock, price, cart,
// checkout, seller action, arbitrary SKU, auto-save or local persistence.
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/;
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x)),need=v=>{if(!v)throw Error('GS_WISHLIST_CLOSED');};
const actions=['list','add','remove'];
const rowOK=(v,saved)=>exact(v,['handle','productName','saved','reviewCurrent'])&&SHA.test(v.handle||'')&&typeof v.productName==='string'&&v.productName.trim().length>=1&&v.productName.length<=150&&typeof v.saved==='boolean'&&(saved===null||v.saved===saved)&&typeof v.reviewCurrent==='boolean';
export function validateWishlist(v){need(exact(v,['testOnly','candidate','rows','checkoutAllowed'])&&v.testOnly===true&&v.checkoutAllowed===false&&Array.isArray(v.rows)&&v.rows.length<=1&&v.rows.every(r=>rowOK(r,true))&&(v.candidate===null||rowOK(v.candidate,null)&&v.candidate.reviewCurrent===true));const row=v.rows[0];need(v.candidate===null?!row||row.reviewCurrent===false:!row?v.candidate.saved===false:v.candidate.saved===true&&row.reviewCurrent===true&&row.handle===v.candidate.handle&&row.productName===v.candidate.productName);return v;}
export async function createWishlistClient({build,approval,actor,getSession,origin=location.origin,fetchImpl=fetch}={}){
 need(build?.mode==='test'&&build.origin===origin&&COMMIT.test(build.sourceSha)&&SHA.test(build.routeManifestSha256)&&origin.startsWith('https://')&&exact(approval,['version','manifestJson','manifestSha256'])&&approval.version==='GS_RICH_WISHLIST_UI_V1'&&SHA.test(approval.manifestSha256)&&typeof approval.manifestJson==='string'&&approval.manifestJson.length<=12000&&UUID.test(actor)&&typeof getSession==='function');
 const computed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(approval.manifestJson))),x=>x.toString(16).padStart(2,'0')).join('');need(computed===approval.manifestSha256);
 const m=JSON.parse(approval.manifestJson);need(exact(m,['version','mode','origin','sourceSha','routeManifestSha256','hostReviewSha256','aclSha256','actions'])&&m.version==='GS_WISHLIST_ROUTE_V1'&&m.mode==='test'&&m.origin===origin&&m.sourceSha===build.sourceSha&&m.routeManifestSha256===build.routeManifestSha256&&SHA.test(m.hostReviewSha256)&&m.aclSha256==='bf1c010cc34c1b22de9be70382b66835ccd6eb0ee7bbaff5a0fa7cbe406da0bc'&&Array.isArray(m.actions)&&new Set(m.actions).size===m.actions.length&&m.actions.every(a=>actions.includes(a))&&m.actions.includes('list'));
 const actionSet=new Set(m.actions);
 async function call(action,args){need(actionSet.has(action)&&(action==='list'?exact(args,[]):exact(args,['handle','confirmed','requestId'])&&SHA.test(args.handle)&&UUID.test(args.requestId)&&args.confirmed===true));need((await getSession())?.user?.id===actor);
  const endpoint=origin+'/api/gramsetu/wishlist/'+action,res=await fetchImpl(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});
  need(res.ok&&res.url===endpoint&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(res.headers.get('content-type')||'')&&res.body);
  const reader=res.body.getReader(),pieces=[];let size=0;try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();throw Error('GS_WISHLIST_SIZE');}pieces.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let i=0;for(const piece of pieces){bytes.set(piece,i);i+=piece.length;}const page=validateWishlist(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));need((await getSession())?.user?.id===actor);return page;
 }
 return Object.freeze({list:()=>call('list',{}),add:actionSet.has('add')?args=>call('add',args):null,remove:actionSet.has('remove')?args=>call('remove',args):null});
}
const n=(tag,t)=>{const e=document.createElement(tag);if(t!=null)e.textContent=String(t);return e;};
export function mountRichWishlist(target,{client,isCurrent}){
 need(typeof client?.list==='function'&&typeof isCurrent==='function');let disposed=false,epoch=0,pending=null,busy=false;
 const intro=n('p','केवल इस स्वीकृत परीक्षण प्रोफ़ाइल के एक उत्पाद संदर्भ को अपने खाते में पसंद के रूप में रख सकते हैं। यह सभी कैटलॉग उत्पादों की पसंद सूची नहीं है। भाव, स्टॉक, खरीद या थैले में जोड़ना यहाँ सक्रिय नहीं है।');
 const status=n('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.tabIndex=-1;const cards=n('section'),refresh=n('button','सूची फिर जाँचें');refresh.type='button';refresh.className='gs-action';target.replaceChildren(intro,status,cards,refresh);
 const live=v=>!disposed&&target.isConnected&&v===epoch&&isCurrent();
 function setBusy(value){
  busy=value;
  if(value)refresh.setAttribute('aria-disabled','true');
  else refresh.removeAttribute('aria-disabled');
 }
 function clearCards(){
  if(cards.contains(document.activeElement))status.focus();
  cards.replaceChildren();
 }
 const desired=(page,p)=>p.action==='add'?page.rows.some(r=>r.handle===p.handle):!page.rows.some(r=>r.handle===p.handle);
 const eligible=(page,action,item)=>action==='add'?page.candidate?.handle===item.handle&&page.candidate?.productName===item.productName&&page.candidate.reviewCurrent===true&&page.candidate.saved===false:page.rows.some(r=>r.handle===item.handle&&r.productName===item.productName);
 function render(page,v){
  if(!live(v))return;clearCards();if(pending&&desired(page,pending))pending=null;
  const row=page.rows[0],item=row||page.candidate;if(!item){cards.append(n('p','इस परीक्षण में अभी कोई सहेजा हुआ या वर्तमान पसंद संदर्भ उपलब्ध नहीं।'));status.textContent='अपने खाते की सूची सर्वर से जाँची गई।';return;}
  const card=n('article');card.className='gs-card';card.append(n('h2',item.productName),n('p',row?'अपने खाते की पसंद में सहेजा है।':'वर्तमान जाँचा उत्पाद संदर्भ। अभी पसंद में नहीं है।'),n('p',item.reviewCurrent?'इस सर्वर पढ़ने के समय संदर्भ समीक्षा वर्तमान।':'पुराना संदर्भ; वर्तमान समीक्षा नहीं। इसे पसंद सूची से हटा सकते हैं।'));cards.append(card);
  const action=row?'remove':'add',method=client[action];
  if(typeof method==='function'&&(!pending||pending.handle===item.handle&&pending.action===action)){
   const form=n('form'),check=n('input'),label=n('label',action==='add'?'मैं सिर्फ यह उत्पाद संदर्भ अपनी निजी पसंद सूची में रखना चाहता/चाहती हूँ।':'मैं यह उत्पाद संदर्भ अपनी निजी पसंद सूची से हटाना चाहता/चाहती हूँ।'),button=n('button',action==='add'?'पसंद में रखें':'पसंद से हटाएँ');check.type='checkbox';check.required=true;label.prepend(check);button.type='submit';button.className='gs-action';form.append(label,button);card.append(form);
   form.onsubmit=async e=>{e.preventDefault();if(!check.checked||busy||!live(v))return;setBusy(true);button.setAttribute('aria-disabled','true');status.textContent='पसंद का अनुरोध जाँचा जा रहा है।';
    try{const prior=validateWishlist(await client.list());if(!live(v))return;if(pending&&desired(prior,pending)){pending=null;render(prior,v);return;}
     if(!eligible(prior,action,item))throw Error('STALE_REFERENCE');pending??={action,handle:item.handle,requestId:crypto.randomUUID()};if(pending.action!==action||pending.handle!==item.handle)throw Error('PENDING_CONFLICT');
     const result=validateWishlist(await method({handle:item.handle,confirmed:true,requestId:pending.requestId}));if(!live(v))return;
     // A response to the write is not a fresh readback. Recheck canonical
     // owner list, preserve request ID through any unknown outcome.
     const after=validateWishlist(await client.list());if(!live(v))return;if(!desired(after,pending))throw Error('READBACK_REQUIRED');pending=null;render(after,v);
    }catch{if(live(v)){status.textContent='काम का परिणाम स्पष्ट नहीं। पहले सूची फिर जाँचें। स्वतः दोबारा नहीं भेजा जाएगा।';clearCards();}}
    finally{if(live(v)){setBusy(false);button.removeAttribute('aria-disabled');}}};
  }else if(pending)card.append(n('p','पिछली पुष्टि की स्थिति पहले स्पष्ट करें; नया काम अभी बंद है।'));
  else card.append(n('p','यह कार्रवाई वर्तमान स्वीकृत परीक्षण में उपलब्ध नहीं।'));
  status.textContent=pending?'पिछले अनुरोध की जाँच बाकी। केवल उसी काम की स्पष्ट फिर पुष्टि कर सकते हैं।':'अपने खाते की सूची सर्वर से जाँची गई।';
 }
 async function load(){if(busy)return;const v=++epoch;status.textContent='अपनी निजी पसंद सूची जाँची जा रही है।';clearCards();setBusy(true);
 try{const page=validateWishlist(await client.list());if(live(v))render(page,v);}catch{if(live(v)){clearCards();status.textContent='अधिकृत पसंद सूची की वर्तमान पुष्टि नहीं मिली।';}}finally{if(live(v))setBusy(false);}}
 refresh.onclick=()=>void load();void load();return{dispose(){disposed=true;epoch++;pending=null;target.replaceChildren();}};
}
