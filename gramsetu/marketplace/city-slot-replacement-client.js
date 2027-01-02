/** Detached protected local TEST slot-change client. No generic RPC, live payment,
 * storage, or fallback. An independent signed build approval is mandatory. */
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[a-f0-9]{64}$/,S=/^[a-f0-9]{40}$/;
const exact=(v,ks)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const need=x=>{if(!x)throw Error('GS_SLOT_CHANGE_CLOSED')},online=()=>globalThis.navigator?.onLine!==false;
const callPath='/api/gramsetu/slot-replacement/';
const approvalKeys=['version','mode','origin','sourceSha','routeManifestSha256','reviewSha256'];
export async function createSlotReplacementClient({build,approval,actor,getSession,origin=globalThis.location?.origin,fetchImpl=globalThis.fetch}={}){
 need(exact(approval,approvalKeys)&&approval.version==='GS_RICH_SLOT_REPLACEMENT_UI_V1'&&approval.mode==='test'&&approval.origin===origin&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)&&approval.sourceSha===build?.sourceSha&&S.test(approval.sourceSha)&&approval.routeManifestSha256===build?.routeManifestSha256&&H.test(approval.routeManifestSha256)&&H.test(approval.reviewSha256)&&build.mode==='test'&&build.origin===origin&&JSON.parse(build.routeManifestJson).audience==='full_synthetic'&&U.test(actor)&&typeof getSession==='function'&&typeof fetchImpl==='function');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(build.routeManifestJson))),b=>b.toString(16).padStart(2,'0')).join('');need(digest===approval.routeManifestSha256);
 const current=async()=>{need(online()&&(await getSession())?.user?.id===actor&&online());};
 await current();
 const approved=a=>exact(a,['orderId','packetId','requestId','quote','confirmed'])&&U.test(a.orderId)&&U.test(a.packetId)&&U.test(a.requestId)&&a.confirmed===true&&a.quote&&Object.getPrototypeOf(a.quote)===Object.prototype;
 async function result(r){
  const cl=r.headers.get('content-length');need(r.ok&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||'')&&(cl===null||/^\d+$/.test(cl)&&Number(cl)<=16384)&&r.body);
  const reader=r.body.getReader(),parts=[];let n=0;try{for(;;){const{done,value}=await reader.read();if(done)break;need(value instanceof Uint8Array&&(n+=value.length)<=16384);parts.push(value)}}catch(e){void reader.cancel().catch(()=>{});throw e}finally{reader.releaseLock()}
  need(n>0&&(cl===null||Number(cl)===n));const all=new Uint8Array(n);let offset=0;for(const p of parts){all.set(p,offset);offset+=p.length}
  const j=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));need(exact(j,['value']));return j.value;
 }
 async function run(op,a){
  need(op==='read'?exact(a,['orderId'])&&U.test(a.orderId):op==='apply'&&approved(a));const text=JSON.stringify(a);need(new TextEncoder().encode(text).length<=16384);
  await current();const r=await fetchImpl(origin+callPath+op,{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:text});
  const v=await result(r);await current();need(v?.orderId===a.orderId);
  if(v.status==='PROFILE_REVIEW_REQUIRED')need(exact(v,['status','orderId','slotId','paymentAllowed'])&&U.test(v.slotId)&&v.paymentAllowed===false&&(op==='read'||v.slotId===a.quote.pickup_slot_id));
  else{need(op==='read');if(v.status==='AVAILABLE')need(exact(v,['status','orderId','packetId','requestId','quote','terms','paymentAllowed'])&&U.test(v.packetId)&&U.test(v.requestId)&&v.quote&&Object.getPrototypeOf(v.quote)===Object.prototype&&typeof v.terms==='string'&&new TextEncoder().encode(v.terms).length<=4096&&v.paymentAllowed===true);else need(exact(v,['status','orderId','paymentAllowed'])&&(['UNAVAILABLE','NOT_APPLICABLE'].includes(v.status)&&v.paymentAllowed===true||v.status==='BLOCKED'&&v.paymentAllowed===false))}
  return Object.freeze(v);
 }
 return Object.freeze({slotReplacementEnabled:true,readSlotReplacement:async a=>run('read',a),applySlotReplacement:async a=>run('apply',a)});
}
