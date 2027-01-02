// Exact 0235 owner-only reviewed address projection. TEST read only; no
// home activation, booking, editing, provider calls, or local persistence.
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/;
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const offsetOK=x=>Number.isInteger(x)&&x>=0&&x<=1000&&x%20===0,need=v=>{if(!v)throw Error('GS_SAVED_ADDRESS_CLOSED');};
export function validateSavedAddressPage(v,offset){
 need(offsetOK(offset)&&exact(v,['testOnly','rows','nextOffset','homeBookingEnabled'])&&v.testOnly===true&&v.homeBookingEnabled===false&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(r=>exact(r,['label','district','pincode','confirmed','reviewCurrent'])&&typeof r.label==='string'&&/^GS-ADR-[A-F0-9]{12}$/.test(r.label||'')&&typeof r.district==='string'&&r.district.trim().length>=1&&r.district.length<=100&&typeof r.pincode==='string'&&/^[1-9][0-9]{5}$/.test(r.pincode||'')&&typeof r.confirmed==='boolean'&&typeof r.reviewCurrent==='boolean')&&new Set(v.rows.map(r=>r.label)).size===v.rows.length&&(v.nextOffset===null||v.nextOffset===offset+20&&offsetOK(v.nextOffset)&&v.rows.length===20));return v;
}
export async function createSavedAddressClient({build,approval,actor,getSession,origin=location.origin,fetchImpl=fetch}={}){
 need(build?.mode==='test'&&build.origin===origin&&COMMIT.test(build.sourceSha)&&SHA.test(build.routeManifestSha256)&&origin.startsWith('https://')&&exact(approval,['version','manifestJson','manifestSha256'])&&approval.version==='GS_RICH_SAVED_ADDRESS_UI_V1'&&SHA.test(approval.manifestSha256)&&typeof approval.manifestJson==='string'&&approval.manifestJson.length<=12000&&UUID.test(actor)&&typeof getSession==='function');
 const computed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(approval.manifestJson))),x=>x.toString(16).padStart(2,'0')).join('');need(computed===approval.manifestSha256);
 const m=JSON.parse(approval.manifestJson);need(exact(m,['version','mode','origin','sourceSha','routeManifestSha256','hostReviewSha256','aclSha256','route'])&&m.version==='GS_SAVED_ADDRESS_ROUTE_V1'&&m.mode==='test'&&m.origin===origin&&m.sourceSha===build.sourceSha&&m.routeManifestSha256===build.routeManifestSha256&&SHA.test(m.hostReviewSha256)&&m.aclSha256==='424ae7f48436918ac3ace0f4c02968d503b40748588580f3832e09a9940bf236'&&m.route==='/api/gramsetu/saved-addresses/list');
 const endpoint=origin+m.route;
 return async args=>{
  need(exact(args,['offset'])&&offsetOK(args.offset));need((await getSession())?.user?.id===actor);
  const res=await fetchImpl(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});
  need(res.ok&&res.url===endpoint&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(res.headers.get('content-type')||'')&&res.body);
  const reader=res.body.getReader(),pieces=[];let size=0;try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();throw Error('GS_SAVED_ADDRESS_SIZE');}pieces.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let i=0;for(const piece of pieces){bytes.set(piece,i);i+=piece.length;}const page=validateSavedAddressPage(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),args.offset);
  need((await getSession())?.user?.id===actor);return page;
 };
}
const n=(tag,t)=>{const a=document.createElement(tag);if(t!=null)a.textContent=String(t);return a;};
export function mountSavedAddressSummary(target,{readPage,isCurrent,pendingDraftSeparate=false}){
 need(typeof readPage==='function'&&typeof isCurrent==='function');let disposed=false,epoch=0,offset=0,next=null;
 const intro=n('p','केवल अपने खाते में दर्ज पता समीक्षा का जिला और पिन। जिला नाम उपयोगकर्ता द्वारा दर्ज किया गया है; भौगोलिक सत्यापन नहीं। पूरा पता, प्राप्तकर्ता या फ़ोन नहीं दिखाए जाते। '+(pendingDraftSeparate?'इस जाँचे रिकॉर्ड में संपादन और नई पुष्टि बंद हैं; अलग लंबित ड्राफ्ट जाँचा पता नहीं है। होम बुकिंग बंद है।':'नया पता, बदलाव, पुष्टि और होम बुकिंग इस परीक्षण में बंद हैं।'));
 const status=n('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const cards=n('section'),prev=n('button','पिछला पेज'),more=n('button','और रिकॉर्ड देखें'),refresh=n('button','स्थिति फिर जाँचें');for(const b of [prev,more,refresh]){b.type='button';b.className='gs-action';}target.replaceChildren(intro,status,cards,prev,more,refresh);
 async function load(newOffset){const v=++epoch;cards.replaceChildren();status.textContent='निजी समीक्षा स्थिति जाँची जा रही है।';prev.disabled=more.disabled=refresh.disabled=true;const live=()=>!disposed&&target.isConnected&&v===epoch&&isCurrent();
 try{const page=validateSavedAddressPage(await readPage({offset:newOffset}),newOffset);if(!live())return;offset=newOffset;next=page.nextOffset;
 if(page.rows.length===0)cards.append(n('p','इस सीमित जाँचे रिकॉर्ड में कोई पता समीक्षा नहीं मिली।'));for(const row of page.rows){const card=n('article');card.className='gs-card';card.append(n('h2','दर्ज किया गया जिला: '+row.district+' · पिन: '+row.pincode),n('p',row.confirmed?'पहले की पुष्टि दर्ज है।':'पुष्टि दर्ज नहीं है।'),n('p',row.reviewCurrent?'इस सर्वर पढ़ने के समय स्वतंत्र समीक्षा वर्तमान है।':'इस सर्वर पढ़ने के समय स्वतंत्र समीक्षा वर्तमान नहीं या फिर जाँच जरूरी।'));cards.append(card);}
 status.textContent='अपने खाते की नियंत्रित परीक्षण पता समीक्षा जाँची गई। होम बुकिंग सक्रिय नहीं है।';
 }catch{if(live()){offset=newOffset;cards.replaceChildren();next=null;status.textContent='अधिकृत पता समीक्षा की वर्तमान पुष्टि नहीं मिली।';}}
 finally{if(live()){prev.disabled=offset===0;more.disabled=next===null;refresh.disabled=false;}}}
 prev.onclick=()=>{if(offset>0)void load(offset-20);};more.onclick=()=>{if(next!==null)void load(next);};refresh.onclick=()=>void load(offset);void load(0);return{dispose(){disposed=true;epoch++;target.replaceChildren();}};
}
