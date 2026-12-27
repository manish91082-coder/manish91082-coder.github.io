/** Detached V8 dedicated 0227 delivery + V7 typed TEST aftercare + opaque refund status rich Village→City browser bridge for separate prelaunch ops namespace. No direct Auth/Data API
 * SDK, no provider token in browser, no fetch fallback or generic RPC path.
 * This revision intentionally admits controlled TEST manifests only. LIVE
 * transport remains a separate signed release and cannot be switched on here.
 */
import {GUEST,PRIVATE,AUTH,PAYMENT,GROUPS,APPROVED_SYNTHETIC_CHECKOUT_ROUTES} from './route-inventory.mjs';import {ARG_SHAPES} from './route-arg-shapes.mjs';import {OPS_ARG_SHAPES,DELIVERY_OPS,MAKE_TO_ORDER_OPS,SHORTAGE_OPS,COUNTER_ASSIST_OPS,STOCK_INTEREST_OPS,BUY_AGAIN_OP,LOCALITY_REVIEW_OPS} from './ops-route-arg-shapes-0227.mjs';import {AFTERCARE_ARG_SHAPES} from './aftercare-route-arg-shapes-0223.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/;
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;const exact=(v,k)=>plain(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const assert=(v,code='GS_TRANSPORT_CLOSED')=>{if(!v)throw Error(code);};const bytes=v=>new TextEncoder().encode(v);const hash=async v=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',v)),b=>b.toString(16).padStart(2,'0')).join('');
const safeText=(v,max=8192)=>typeof v==='string'&&bytes(v).length<=max&&!v.includes('\0')&&new TextDecoder('utf-8',{fatal:true}).decode(bytes(v))===v;
function checkJson(v,depth=0,seen=new Set()){
 assert(depth<=12,'GS_BODY_INVALID');if(v===null||typeof v==='boolean')return;if(typeof v==='number'){assert(Number.isSafeInteger(v),'GS_BODY_INVALID');return;}if(typeof v==='string'){assert(safeText(v),'GS_BODY_INVALID');return;}
 assert((plain(v)||Array.isArray(v))&&!seen.has(v),'GS_BODY_INVALID');seen.add(v);
 if(Array.isArray(v)){assert(v.length<=100&&Object.keys(v).length===v.length,'GS_BODY_INVALID');for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));assert(d&&Object.hasOwn(d,'value'),'GS_BODY_INVALID');checkJson(d.value,depth+1,seen);}}
 else{assert(Object.keys(v).length<=80,'GS_BODY_INVALID');for(const k of Reflect.ownKeys(v)){const d=Object.getOwnPropertyDescriptor(v,k);assert(typeof k==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(k)&&!['__proto__','constructor','prototype','toJSON'].includes(k)&&d.enumerable&&Object.hasOwn(d,'value'),'GS_BODY_INVALID');checkJson(d.value,depth+1,seen);}}
 seen.delete(v);
}
const foodLabelRoute='read_city_food_pack_label';
function argBody(name,args,operational=false,aftercare=false){
 if(name===foodLabelRoute){
  assert(!operational&&!aftercare&&exact(args,['p_scope','p_revision'])&&typeof args.p_scope==='string'&&UUID.test(args.p_scope)&&Number.isSafeInteger(args.p_revision)&&args.p_revision>0,'GS_ARGUMENTS_INVALID');
  return JSON.stringify(args);
 }
 const shapes=aftercare?AFTERCARE_ARG_SHAPES:operational?OPS_ARG_SHAPES:ARG_SHAPES;assert(plain(args)&&Object.hasOwn(shapes,name),'GS_ARGUMENTS_INVALID');checkJson(args);const schema=shapes[name];assert(Object.keys(args).every(k=>schema.some(p=>p.name===k))&&schema.every(p=>p.optional||Object.hasOwn(args,p.name)),'GS_ARGUMENTS_INVALID');
 for(const p of schema){if(!Object.hasOwn(args,p.name))continue;const v=args[p.name];if(v===null){/* nullable business semantics independently enforced by server */continue;}const ok=p.type==='uuid'?typeof v==='string'&&UUID.test(v):p.type==='uuid[]'?Array.isArray(v)&&v.every(x=>typeof x==='string'&&UUID.test(x)):p.type==='integer'?Number.isSafeInteger(v):p.type==='bigint'?Number.isSafeInteger(v)||typeof v==='string'&&/^-?\d{1,19}$/.test(v):p.type==='numeric'?Number.isSafeInteger(v)||typeof v==='string'&&/^-?\d{1,12}(?:\.\d{1,6})?$/.test(v):p.type==='text'?safeText(v):p.type==='boolean'?typeof v==='boolean':p.type==='jsonb'?plain(v)||Array.isArray(v):false;assert(ok,'GS_ARGUMENTS_INVALID');}
 if(Object.values(COUNTER_ASSIST_OPS).includes(name)){
  const {start,read,submit}=COUNTER_ASSIST_OPS;
  assert(operational&&schema.every(p=>args[p.name]!==null),'GS_COUNTER_ASSIST_SCOPE');
  if(name===read)assert(['BUYER','COUNTER'].includes(args.p_role),'GS_COUNTER_ASSIST_SCOPE');
  else assert(args.p_confirmed===true,'GS_COUNTER_ASSIST_SCOPE');
  if(name===start)assert(plain(args.p_reviewed_quote)&&args.p_quantity>=1&&args.p_quantity<=100,'GS_COUNTER_ASSIST_SCOPE');
  if(name===submit)assert(plain(args.p_reviewed_quote)&&SHA.test(args.p_proof_sha256),'GS_COUNTER_ASSIST_SCOPE');
 }
 if(Object.values(LOCALITY_REVIEW_OPS).includes(name)){
  assert(operational&&schema.every(p=>args[p.name]!==null),'GS_LOCALITY_SCOPE');
  if(name!==LOCALITY_REVIEW_OPS.read)assert(args.p_confirmed===true,'GS_LOCALITY_SCOPE');
 }
 if(name===BUY_AGAIN_OP)assert(operational&&typeof args.p_order==='string','GS_BUY_AGAIN_SCOPE');
 if(name===STOCK_INTEREST_OPS.list){
  assert(operational&&typeof args.p_pin==='string'&&/^[1-9][0-9]{5}$/.test(args.p_pin)&&
   Number.isInteger(args.p_limit)&&args.p_limit>=1&&args.p_limit<=20,'GS_STOCK_INTEREST_SCOPE');
 }
 if(name===STOCK_INTEREST_OPS.review){
  assert(operational&&typeof args.p_scope==='string'&&typeof args.p_follow==='boolean'&&
   args.p_notice_version==='GRAMSETU-CITY-TEST-COMMERCIAL-STOCK-INTEREST-1.0'&&typeof args.p_expected_actor==='string','GS_STOCK_INTEREST_SCOPE');
 }
 if(name===SHORTAGE_OPS.list){
  assert(operational&&['BUYER','FINANCE'].includes(args.p_role)&&Number.isInteger(args.p_limit)&&args.p_limit>=1&&args.p_limit<=30,'GS_SHORTAGE_SCOPE');
 }
 if(name===SHORTAGE_OPS.choose){
  assert(operational&&typeof args.p_order==='string'&&typeof args.p_request==='string'&&
   ['WAIT_FOR_FULL_ORDER','REFUND_REVIEW'].includes(args.p_choice)&&args.p_confirmed===true,'GS_SHORTAGE_SCOPE');
 }
 if(Object.values(MAKE_TO_ORDER_OPS).includes(name)){
  const {options,history,enquiry,estimate}=MAKE_TO_ORDER_OPS;
  const between=(v,max)=>Number.isInteger(v)&&v>0&&v<=max;
  assert(operational&&schema.every(p=>args[p.name]!==null),'GS_MAKE_TO_ORDER_SCOPE');
  if(name===options||name===history)assert(between(args.p_limit,30)&&(name===options||['BUYER','SELLER'].includes(args.p_role)),'GS_MAKE_TO_ORDER_SCOPE');
  if(name===enquiry)assert(args.p_confirmed===true&&between(args.p_quantity,100),'GS_MAKE_TO_ORDER_SCOPE');
  if(name===estimate)assert(args.p_confirmed===true&&between(args.p_total_minor,99999999999)&&between(args.p_lead_days,180)&&
   /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(args.p_valid_until)&&Number.isFinite(Date.parse(args.p_valid_until)),'GS_MAKE_TO_ORDER_SCOPE');
 }
 if(name==='confirm_city_test_pickup_parcels'){
  const {p_order_id,p_request_id,p_operation,p_parcel_ids,p_counted_units,p_seal_status,p_pack_evidence_sha256,p_pickup_proof,p_confirmed}=args;
  assert(operational&&typeof p_order_id==='string'&&typeof p_request_id==='string'&&p_confirmed===true&&
   Array.isArray(p_parcel_ids)&&p_parcel_ids.every(id=>typeof id==='string'&&/^[A-Z0-9][A-Z0-9-]{0,39}$/.test(id))&&
   new Set(p_parcel_ids).size===p_parcel_ids.length&&Number.isInteger(p_counted_units)&&p_counted_units>=0&&p_counted_units<=100&&
   ['INTACT','BROKEN','MISSING'].includes(p_seal_status)&&
   (p_operation==='PACK'&&typeof p_pack_evidence_sha256==='string'&&SHA.test(p_pack_evidence_sha256)&&p_pickup_proof===null||
    p_operation==='HANDOVER'&&p_pack_evidence_sha256===null&&typeof p_pickup_proof==='string'&&SHA.test(p_pickup_proof)),
   'GS_PARCEL_SCOPE');
 }
 if(name==='read_my_verified_pickup_rating_panel')assert(operational&&typeof args.p_order_id==='string','GS_RATING_SCOPE');
 if(name==='record_my_verified_pickup_rating'){
  assert(operational&&typeof args.p_order_line_id==='string'&&['PRODUCT','PICKUP_SERVICE'].includes(args.p_aspect)&&
   Number.isSafeInteger(args.p_score)&&args.p_score>=1&&args.p_score<=5&&typeof args.p_text_confirmed==='boolean'&&
   (args.p_text===null||typeof args.p_text==='string'&&args.p_text.trim().length>0&&args.p_text.length<=1000&&args.p_text_confirmed),'GS_RATING_SCOPE');
 }
 // Delivery must use separately reviewed exact 0227 wrappers, never generic submit.
 if(name==='submit_city_commercial_enrollment')assert(args.p_role!=='DELIVERY','GS_DELIVERY_DEDICATED_REQUIRED');
 if(DELIVERY_OPS.includes(name)){
  assert(operational&&schema.every(p=>args[p.name]!==null),'GS_DELIVERY_SCOPE');
  if(name==='submit_city_commercial_delivery_enrollment')assert(SHA.test(args.p_terms_sha256)&&SHA.test(args.p_privacy_sha256)&&plain(args.p_payload)&&plain(args.p_consent)&&args.p_confirmed===true,'GS_DELIVERY_SCOPE');
  if(name==='approve_my_city_commercial_delivery_assignment')assert(args.p_confirmed===true,'GS_DELIVERY_SCOPE');
 }
 const body=JSON.stringify(args);assert(bytes(body).length<=16384,'GS_ARGUMENTS_INVALID');return body;
}
const safeOrigin=x=>{try{const u=new URL(x);return u.protocol==='https:'&&u.origin===x&&!u.username&&!u.password;}catch{return false;}};
export const PHYSICAL_PACKET_OPS=Object.freeze(['receive_city_commercial_source_inventory','inspect_city_commercial_source_inventory','dispatch_city_inventory_custody','receive_city_inventory_custody']);
const blocked=new Set([...PHYSICAL_PACKET_OPS,'resolve_my_reviewed_packet_action']);
const known={guest:new Set([...GUEST,foodLabelRoute]),private:new Set(PRIVATE.filter(n=>!blocked.has(n)&&!Object.hasOwn(AFTERCARE_ARG_SHAPES,n))),operations:new Set([...Object.keys(OPS_ARG_SHAPES).filter(n=>!blocked.has(n)),'list_my_reviewed_packet_actions']),auth:new Set(AUTH),payment:new Set(PAYMENT),packet:new Set(['action']),aftercare:new Set(Object.keys(AFTERCARE_ARG_SHAPES)),refundStatus:new Set(['owner-list','owner-read','finance-list','finance-read'])};
export async function createVillageCityBrowserBridge({config,origin=globalThis.location?.origin,fetchImpl=globalThis.fetch,clock=Date.now,onIdentityChange=()=>{}}={}){
 // Only explicit new config; no legacy `same_origin_server`, no test→live flip.
 assert(exact(config,['enabled','rpcMode','mode','origin','sourceSha','authUrl','routeManifestJson','routeManifestSha256'])&&config.enabled===true&&config.rpcMode==='same_origin_village_city_v8'&&config.mode==='test'&&safeOrigin(origin)&&config.origin===origin&&COMMIT.test(config.sourceSha)&&config.authUrl===origin+'/api/gramsetu/auth'&&safeText(config.routeManifestJson,65536)&&SHA.test(config.routeManifestSha256)&&typeof fetchImpl==='function'&&typeof onIdentityChange==='function');
 assert(await hash(bytes(config.routeManifestJson))===config.routeManifestSha256,'GS_MANIFEST_HASH_MISMATCH');const m=JSON.parse(config.routeManifestJson);
 assert(exact(m,['version','mode','origin','sourceSha','audience','reviewSha256','routes','offerArtifacts'])&&m.version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&m.mode===config.mode&&m.origin===origin&&m.sourceSha===config.sourceSha&&['controlled_review','full_synthetic'].includes(m.audience)&&SHA.test(m.reviewSha256)&&exact(m.routes,['guest','private','operations','auth','payment','packet','aftercare','refundStatus'])&&plain(m.offerArtifacts));
 for(const lane of Object.keys(known)){const names=m.routes[lane];assert(Array.isArray(names)&&names.length<=known[lane].size&&new Set(names).size===names.length&&names.every(n=>known[lane].has(n)));if(m.audience==='controlled_review')assert(['operations','packet','aftercare','refundStatus'].includes(lane)?names.length===0:names.every(n=>APPROVED_SYNTHETIC_CHECKOUT_ROUTES[lane].includes(n)));
  if(m.audience==='full_synthetic'&&lane==='private')assert(names.every(n=>!Object.hasOwn(OPS_ARG_SHAPES,n)));}
 assert(m.routes.packet.includes('action')===m.routes.operations.includes('list_my_reviewed_packet_actions'));
 for(const role of ['owner','finance'])assert(m.routes.refundStatus.includes(role+'-list')===m.routes.refundStatus.includes(role+'-read'));
 assert(m.routes.auth.includes('session')&&!m.routes.private.some(n=>m.routes.operations.includes(n)));for(const [id,a] of Object.entries(m.offerArtifacts))assert(UUID.test(id)&&exact(a,['revision','sha256'])&&Number.isSafeInteger(a.revision)&&a.revision>0&&SHA.test(a.sha256));
 const enabled=Object.fromEntries(Object.entries(m.routes).map(([k,v])=>[k,new Set(v)]));const tokenSet=new WeakSet();let actor=null,epoch=0,seq=0,applied=0,authBusy=false,audience='unavailable',freshQueue=Promise.resolve();
 function invalidate(next=null,reason){actor=next;epoch++;try{onIdentityChange(Object.freeze(reason?{actor,epoch,reason}:{actor,epoch}));}catch{}return epoch;}
 function enabledRoute(lane,name){return Object.hasOwn(enabled,lane)&&enabled[lane].has(name);}
 async function fetchRoute(path,text,{guest=false,who=null,timeout=12000,method='POST'}={}){
  const url=origin+path,signal=AbortSignal.timeout(timeout);const response=await fetchImpl(url,{method,credentials:guest?'omit':'same-origin',redirect:'error',cache:'no-store',mode:'same-origin',signal,headers:{...(method==='POST'?{'Content-Type':'application/json'}:{}),...(who?{'X-GramSetu-Expected-Actor':who}:{})},...(method==='POST'?{body:text}:{})});assert(response&&!response.redirected&&response.url===url,'GS_RESPONSE_INVALID');return response;
 }
 async function readBytes(r,max){const cl=r.headers.get('content-length');assert((cl===null||/^\d+$/.test(cl)&&Number(cl)<=max)&&r.body,'GS_RESPONSE_INVALID');const reader=r.body.getReader(),parts=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error('GS_RESPONSE_INVALID');}parts.push(value);}}finally{reader.releaseLock();}assert(cl===null||n===Number(cl),'GS_RESPONSE_INVALID');const out=new Uint8Array(n);let off=0;for(const a of parts){out.set(a,off);off+=a.byteLength;}return out;}
 async function readJson(r,max=65536){assert(/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||''),'GS_RESPONSE_INVALID');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBytes(r,max)));}
 // Each check still fetches a current managed session independently. Serialize
 // checks to preserve same-actor ordering, never coalesce/cache. Capture epoch
 // BEFORE enqueue; a queued old-account check cannot act after an auth change.
 function fresh(){
  const startEpoch=epoch;
  const run=freshQueue.then(()=>{assert(startEpoch===epoch,'GS_STALE_SESSION');return freshNow(startEpoch);});
  freshQueue=run.catch(()=>{});return run;
 }
 async function freshNow(startEpoch){
  const serial=++seq;try{const r=await fetchRoute('/api/gramsetu/auth/session','{}',{timeout:5000});const v=await readJson(r,4096);assert(serial>=applied&&startEpoch===epoch,'GS_STALE_SESSION');applied=serial;
   if(r.status===401){if(m.audience==='controlled_review'&&!r.headers.has('www-authenticate')&&exact(v,['code'])&&v.code==='CONTROLLED_TEST_ACCOUNT_REQUIRED'){if(actor!==null)invalidate();audience='public';return null;}if(exact(v,['error'])&&v.error==='authentication_required'||exact(v,['code'])&&v.code==='AUTH_REQUIRED'){if(actor!==null)invalidate();audience='protected';return null;}throw Error('GS_AUTH_UNAVAILABLE');}
   assert(r.ok&&exact(v,['userId','expiresAtMs'])&&UUID.test(v.userId)&&Number.isFinite(v.expiresAtMs)&&v.expiresAtMs>clock(),'GS_SESSION_INVALID');if(actor!==v.userId)invalidate(v.userId);audience='protected';return {userId:actor,expiresAtMs:v.expiresAtMs,epoch};
  }catch(e){if(serial>=applied&&startEpoch===epoch){applied=serial;invalidate();audience='unavailable';}throw Error('GS_AUTH_UNAVAILABLE');}
 }
 async function getSession(){const s=await fresh();return s?Object.freeze({user:Object.freeze({id:s.userId})}):null;}
 async function captureAction(expectedActor){assert(UUID.test(expectedActor||'')&&!authBusy,'GS_ACTOR_REQUIRED');const s=await fresh();assert(s?.userId===expectedActor&&s.epoch===epoch,'GS_ACCOUNT_CHANGED');const token=Object.freeze({actor:s.userId,epoch:s.epoch});tokenSet.add(token);return token;}
 function validateAction(t){assert(t&&tokenSet.has(t)&&t.actor===actor&&t.epoch===epoch&&audience==='protected'&&!authBusy,'GS_ACCOUNT_CHANGED');}
 async function confirmAction(t){validateAction(t);const s=await fresh();assert(s?.userId===t.actor&&s.epoch===t.epoch,'GS_ACCOUNT_CHANGED');validateAction(t);}
 async function callRpc(name,args={},token){
  assert(name!=='list_my_reviewed_packet_actions'&&!blocked.has(name),'GS_ROUTE_CLOSED');const guest=enabledRoute('guest',name),operational=enabledRoute('operations',name),aftercare=enabledRoute('aftercare',name);assert(guest||operational||aftercare||enabledRoute('private',name),'GS_ROUTE_CLOSED');const text=argBody(name,args,operational,aftercare);
  if(name===STOCK_INTEREST_OPS.review)assert(args.p_expected_actor===token?.actor,'GS_ACCOUNT_CHANGED');
  if(!guest)await confirmAction(token);
  const r=await fetchRoute(aftercare?'/api/gramsetu/aftercare/private/'+name:operational?'/api/gramsetu/ops/private/'+name:'/api/gramsetu/rpc/'+(guest?'guest/':'private/')+name,text,{guest,who:guest?null:token.actor});
  if(!r.ok){if(!guest&&(r.status===401||r.status===403)){invalidate(null,'private_request_denied');audience='unavailable';}throw Error(r.status===503?'GS_READBACK_REQUIRED':'GS_REQUEST_DENIED');}
  const v=await readJson(r,98304);assert(exact(v,['value']),'GS_RESPONSE_INVALID');if(!guest)await confirmAction(token);return v.value;
 }
 async function listApprovedStockPackets(args,t){
  assert(enabledRoute('operations','list_my_reviewed_packet_actions')&&enabledRoute('packet','action')&&exact(args,['p_limit'])&&Number.isInteger(args.p_limit)&&args.p_limit>=1&&args.p_limit<=30,'GS_PACKET_CLOSED');
  await confirmAction(t);const r=await fetchRoute('/api/gramsetu/ops/private/list_my_reviewed_packet_actions',JSON.stringify(args),{who:t.actor});
  assert(r.ok,'GS_PACKET_UNAVAILABLE');const v=await readJson(r,32768);assert(exact(v,['value'])&&Array.isArray(v.value)&&v.value.length<=args.p_limit,'GS_PACKET_INVALID');
  const keys=['action_handle','operation','label_hi','planned_quantity','accepted_quantity','site_label_hi','expires_at','status'];
  const qty=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000;
  assert(v.value.every(x=>exact(x,keys)&&UUID.test(x.action_handle)&&PHYSICAL_PACKET_OPS.includes(x.operation)&&safeText(x.label_hi,240)&&safeText(x.site_label_hi,240)&&qty(x.planned_quantity)&&(x.accepted_quantity===null||qty(x.accepted_quantity))&&safeText(x.expires_at,128)&&Number.isFinite(Date.parse(x.expires_at))&&['PENDING','ALREADY_APPLIED'].includes(x.status))&&new Set(v.value.map(x=>x.action_handle)).size===v.value.length,'GS_PACKET_INVALID');
  await confirmAction(t);return Object.freeze(v.value.map(x=>Object.freeze({...x})));
 }
 async function actApprovedStockPacket(args,t){
  assert(enabledRoute('packet','action')&&exact(args,['p_handle','p_confirmed'])&&UUID.test(args.p_handle)&&args.p_confirmed===true,'GS_PACKET_CLOSED');
  await confirmAction(t);const r=await fetchRoute('/api/gramsetu/ops/packet-action',JSON.stringify(args),{who:t.actor});assert(r.ok,'GS_PACKET_READBACK_REQUIRED');const v=await readJson(r,4096);assert(exact(v,['value'])&&exact(v.value,['status'])&&['APPLIED','ALREADY_APPLIED'].includes(v.value.status),'GS_PACKET_INVALID');await confirmAction(t);return Object.freeze({...v.value});
 }
 const refundOffset=x=>Number.isInteger(x)&&x>=0&&x<=1000&&x%20===0;
 const refundRow=x=>exact(x,['handle','orderLabel','state','amountMinor','recordedRefundMinor','currency','kind','canonicalRecorded'])&&SHA.test(x.handle||'')&&/^GS-REF-[A-F0-9]{12}$/.test(x.orderLabel||'')&&['APPROVED','WORKING','REVIEW','BOUND','REFUNDED'].includes(x.state)&&Number.isSafeInteger(x.amountMinor)&&x.amountMinor>0&&x.currency==='INR'&&['RETURN','CANCELLATION'].includes(x.kind)&&x.recordedRefundMinor===(x.state==='REFUNDED'?x.amountMinor:0)&&x.canonicalRecorded===(x.state==='REFUNDED');
 async function refundStatus(role,action,args,t){
  const key=role+'-'+action;assert(enabledRoute('refundStatus',key)&&exact(args,action==='list'?['offset']:['offset','handle'])&&refundOffset(args.offset)&&(action==='list'||SHA.test(args.handle||'')),'GS_REFUND_STATUS_CLOSED');
  await confirmAction(t);const r=await fetchRoute('/api/gramsetu/refund-status/'+role+'/'+action,JSON.stringify(args),{who:t.actor});assert(r.ok,'GS_REFUND_STATUS_UNAVAILABLE');
  const v=await readJson(r,32768);
  if(action==='read')assert(refundRow(v)&&v.handle===args.handle,'GS_REFUND_STATUS_INVALID');
  else assert(exact(v,['rows','nextOffset'])&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(refundRow)&&new Set(v.rows.map(x=>x.handle)).size===v.rows.length&&(v.nextOffset===null||v.nextOffset===args.offset+20&&refundOffset(v.nextOffset)),'GS_REFUND_STATUS_INVALID');
  await confirmAction(t);return action==='read'?Object.freeze({...v}):Object.freeze({rows:Object.freeze(v.rows.map(x=>Object.freeze({...x}))),nextOffset:v.nextOffset});
 }
 function bindView(t){validateAction(t);return Object.freeze({listMyRefundStatuses:args=>refundStatus('owner','list',args,t),readMyRefundStatus:args=>refundStatus('owner','read',args,t),listFinanceRefundStatuses:args=>refundStatus('finance','list',args,t),readFinanceRefundStatus:args=>refundStatus('finance','read',args,t),listApprovedStockPackets:args=>listApprovedStockPackets(args,t),actApprovedStockPacket:args=>actApprovedStockPacket(args,t),getSession:async()=>{await confirmAction(t);return Object.freeze({user:Object.freeze({id:t.actor})});},callRpc:(name,args={})=>callRpc(name,args,t),paymentRpc:(path,args)=>paymentRpc(path,args,t),authorizeProofReissue:args=>authorizeProofReissue(args,t)});}
 async function authPost(path,args,expected){assert(enabledRoute('auth',path)&&!authBusy&&audience==='protected','GS_AUTH_CLOSED');checkJson(args);assert(['signin','logout'].includes(path)||actor===null,'GS_AUTH_CLOSED');authBusy=true;if(['signin','logout','reset/confirm'].includes(path))invalidate();try{const r=await fetchRoute('/api/gramsetu/auth/'+path,JSON.stringify(args),{timeout:12000});const v=await readJson(r,4096);assert(r.ok&&exact(v,[expected])&&v[expected]===true,'GS_AUTH_UNAVAILABLE');return v;}finally{authBusy=false;}}
 const email=x=>safeText(x,254)&&/^\S+@\S+\.\S+$/.test(x),pw=x=>safeText(x,512)&&x.length>=1,otp=x=>typeof x==='string'&&/^\d{6}$/.test(x);
 async function signIn(e,p){assert(email(e)&&pw(p),'GS_AUTH_INVALID');await authPost('signin',{email:e.trim(),password:p},'signedIn');return getSession();}
 async function signOut(){return authPost('logout',{},'signedOut');}
 async function signUp(e,p,n){assert(email(e)&&pw(p)&&p.length>=12&&p.length<=128&&safeText(n,120)&&n.trim().length>=2,'GS_AUTH_INVALID');return authPost('signup',{email:e.trim(),password:p,name:n.trim()},'requested');}
 async function verifyEmail(e,c){assert(email(e)&&otp(c),'GS_AUTH_INVALID');return authPost('verify-email',{email:e.trim(),otp:c},'verified');}
 async function resendVerification(e){assert(email(e),'GS_AUTH_INVALID');return authPost('verify-email/send',{email:e.trim()},'requested');}
 async function requestPasswordReset(e){assert(email(e),'GS_AUTH_INVALID');return authPost('reset/send',{email:e.trim()},'requested');}
 async function confirmPasswordReset(e,c,p){assert(email(e)&&otp(c)&&pw(p)&&p.length>=12&&p.length<=128,'GS_AUTH_INVALID');return authPost('reset/confirm',{email:e.trim(),otp:c,password:p},'reset');}
 async function authorizeProofReissue(args,t){assert(enabledRoute('auth','pickup-reauth')&&exact(args,['orderId','requestId','email','password'])&&UUID.test(args.orderId)&&UUID.test(args.requestId)&&email(args.email)&&pw(args.password),'GS_REAUTH_CLOSED');await confirmAction(t);const r=await fetchRoute('/api/gramsetu/auth/pickup-reauth',JSON.stringify(args),{who:t.actor});const v=await readJson(r,4096);assert(r.ok&&exact(v,['approved','orderId','requestId'])&&v.approved===true&&v.orderId===args.orderId&&v.requestId===args.requestId,'GS_REAUTH_UNAVAILABLE');await confirmAction(t);return v;}
 async function paymentRpc(path,args,t){assert(enabledRoute('payment',path)&&plain(args),'GS_PAYMENT_CLOSED');const allowed=path==='checkout'?['orderId','providerOrderId','providerPaymentId','signature']:['orderId'];assert(exact(args,allowed)&&UUID.test(args.orderId),'GS_PAYMENT_INVALID');if(path==='checkout')assert(/^order_[A-Za-z0-9]{1,100}$/.test(args.providerOrderId)&&/^pay_[A-Za-z0-9]{1,100}$/.test(args.providerPaymentId)&&SHA.test(args.signature),'GS_PAYMENT_INVALID');await confirmAction(t);const r=await fetchRoute('/api/gramsetu/payment/'+path,JSON.stringify(args),{who:t.actor});assert(r.ok,'GS_PAYMENT_READBACK_REQUIRED');const v=await readJson(r,32768);await confirmAction(t);return v;}
 async function getAudience(){try{await fresh();return audience;}catch{return 'unavailable';}}
 async function loadApprovedOfferTerms({scopeId,revision,sha256}){const a=m.offerArtifacts[scopeId];assert(a&&a.revision===revision&&a.sha256===sha256&&SHA.test(sha256),'GS_TERMS_UNAPPROVED');const r=await fetchRoute('/gramsetu/marketplace/commercial-artifacts/'+sha256+'.txt','',{method:'GET'});assert(r.ok,'GS_TERMS_UNAVAILABLE');const b=await readBytes(r,256000);assert(await hash(b)===sha256,'GS_TERMS_DIGEST_MISMATCH');return new TextDecoder('utf-8',{fatal:true}).decode(b);}
 const groupEnabled=name=>Object.hasOwn(GROUPS,name)&&GROUPS[name].every(r=>enabledRoute('private',r)||enabledRoute('operations',r)||enabledRoute('aftercare',r));
 return Object.freeze({enabled:true,mode:m.mode,serverCheckoutOnly:m.audience==='controlled_review',getSession,getAudience,detectCityReviewAudience:getAudience,captureAction,bindView,enabledRoute,groupEnabled,callRpc,signIn,signOut,signUp,verifyEmail,resendVerification,requestPasswordReset,confirmPasswordReset,signupEnabled:()=>['signup','verify-email','verify-email/send'].every(x=>enabledRoute('auth',x)),passwordResetEnabled:()=>['reset/send','reset/confirm'].every(x=>enabledRoute('auth',x)),loadApprovedOfferTerms,paymentRpc,authorizeProofReissue});
}
