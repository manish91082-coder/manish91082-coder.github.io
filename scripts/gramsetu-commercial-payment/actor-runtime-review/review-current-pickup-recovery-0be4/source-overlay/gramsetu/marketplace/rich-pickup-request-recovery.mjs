/** Detached local TEST, read-only exact request recovery. No generic RPC or
 * storage, mutation, retries, or implicit activation. The server independently
 * verifies per-request signed scope; the UI signature does not grant DB access. */
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[0-9a-f]{64}$/,S=/^[0-9a-f]{40}$/;
const route='/api/gramsetu/recovery/pickup/by-request',brand=new WeakSet();
const need=x=>{if(!x)throw Error('GS_PICKUP_RECOVERY_CLOSED')};
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join('|')===[...k].sort().join('|');
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const bytes=x=>new TextEncoder().encode(x),digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(x))),n=>n.toString(16).padStart(2,'0')).join('');
const decode=(x,n)=>{need(typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x));const v=Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(x.length/4)*4,'=')),c=>c.charCodeAt(0));need(v.length===n&&btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')===x);return v;};
const keys=['version','mode','origin','sourceSha','routeManifestSha256','reviewSha256','actor','route','issuedAtMs','expiresAtMs','reviewerKeys'];
const states=new Set(['ORDER_CREATED','PAYMENT_PENDING','COD_REVIEW','CONFIRMED','SELLER_ACCEPTED','PICKING','PACKED','PARTNER_ACCEPTED','DISPATCHED','DELIVERED','SELLER_REJECTED','PAYMENT_FAILED','CANCEL_REQUESTED','CANCELLED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED']);
const amount=n=>Number.isSafeInteger(n)&&n>=100&&n<=999999999999;
export const isPickupRequestRecoveryClient=value=>brand.has(value);
export async function createPickupRequestRecoveryClient({build,approval,actor,getSession,isCurrent,origin=globalThis.location?.origin,fetchImpl=globalThis.fetch,clock=Date.now}={}){
 need(exact(approval,[...keys,'signatures'])&&exact(approval.reviewerKeys,['TECH','OPS'])&&exact(approval.signatures,['TECH','OPS'])&&approval.version==='GS_RICH_PICKUP_REQUEST_RECOVERY_UI_V1'&&approval.mode==='test'&&approval.origin===origin&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)&&approval.sourceSha===build?.sourceSha&&S.test(approval.sourceSha)&&approval.routeManifestSha256===build?.routeManifestSha256&&H.test(approval.routeManifestSha256)&&H.test(approval.reviewSha256)&&approval.actor===actor&&U.test(actor)&&approval.route===route&&build.mode==='test'&&build.rpcMode==='same_origin_village_city_v8'&&build.origin===origin&&typeof getSession==='function'&&typeof isCurrent==='function'&&typeof fetchImpl==='function');
 const m=JSON.parse(build.routeManifestJson);need(m.version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&m.audience==='full_synthetic'&&m.routes.private.includes('list_my_city_commercial_orders')&&m.routes.auth.includes('session')&&await digest(build.routeManifestJson)===approval.routeManifestSha256);
 const a=structuredClone(approval);need(Number.isSafeInteger(a.issuedAtMs)&&Number.isSafeInteger(a.expiresAtMs)&&a.expiresAtMs>a.issuedAtMs&&a.expiresAtMs-a.issuedAtMs<=300000&&a.issuedAtMs<=clock()&&clock()<a.expiresAtMs&&a.reviewerKeys.TECH!==a.reviewerKeys.OPS);
 const payload=Object.fromEntries(keys.map(k=>[k,a[k]])),message=bytes('GS-RICH-PICKUP-RECOVERY-UI-v1|'+await digest(canonical(payload)));
 for(const role of ['TECH','OPS']){const key=await crypto.subtle.importKey('raw',decode(a.reviewerKeys[role],32),{name:'Ed25519'},false,['verify']);need(await crypto.subtle.verify('Ed25519',key,decode(a.signatures[role],64),message));}
 const current=async()=>{need(isCurrent()&&globalThis.navigator?.onLine!==false&&!globalThis.document?.hidden&&a.issuedAtMs<=clock()&&clock()<a.expiresAtMs&&(await getSession())?.user?.id===actor&&isCurrent()&&globalThis.navigator?.onLine!==false&&!globalThis.document?.hidden&&clock()<a.expiresAtMs);};
 await current();
 const read=async(requestId)=>{need(typeof requestId==='string'&&U.test(requestId));await current();
  const url=origin+route,r=await fetchImpl(url,{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify({requestId})});
  const cl=r.headers.get('content-length');need(r.status===200&&!r.redirected&&r.url===url&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||'')&&(cl===null||/^\d+$/.test(cl)&&Number(cl)<=2048)&&r.body);
  const reader=r.body.getReader(),parts=[];let n=0;try{for(;;){const{done,value}=await reader.read();if(done)break;need(value instanceof Uint8Array&&(n+=value.length)<=2048);parts.push(value);}}catch(e){void reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  need(n>0&&(cl===null||Number(cl)===n));const all=new Uint8Array(n);let at=0;for(const p of parts){all.set(p,at);at+=p.length;}const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));need(v?.requestId===requestId&&v.retryAllowed===false);
  if(v.status==='NO_MATCH')need(exact(v,['status','requestId','retryAllowed']));else need(exact(v,['status','requestId','retryAllowed','orderId','orderStatus','amountMinor','currency','mode'])&&v.status==='FOUND'&&U.test(v.orderId)&&states.has(v.orderStatus)&&amount(v.amountMinor)&&v.currency==='INR'&&v.mode==='test');
  await current();return Object.freeze(v);
 };
 const client=Object.freeze({actor,read});brand.add(client);return client;
}
