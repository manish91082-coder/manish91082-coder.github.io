// Independent TEST-only, read-only, exact build/pane/path capability; no generic network RPC.
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[0-9a-f]{64}$/;
const exact=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export const scopes=Object.freeze({
 '/workspace/customer/orders':{home:['customer','orders','BUYER'],returns:['customer','orders','BUYER']},
 '/workspace/seller/orders':{home:['seller','orders','SELLER'],returns:['seller','orders','SELLER']},
 '/workspace/delivery/deliveries':{home:['delivery','deliveries','COURIER']},
 '/workspace/partner/deliveries':{home:['partner','deliveries','COURIER'],returns:['franchise','operations','CENTER']},
 // Distinct signed path, never an alias of another delivery/counter capability.
 '/workspace/partner/tasks':{home:['partner','tasks','COURIER']},
 '/workspace/franchise/operations':{returns:['franchise','operations','CENTER']}
});
const fail=()=>{throw Error('GS_HOME_SCOPE_CLOSED')};
const bytes=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
export function reviewHomeApproval(build,a,origin){
 try{
 const m=JSON.parse(build.routeManifestJson);
 return exact(a,['version','mode','sourceSha','routeManifestSha256','reviewSha256','origin','publicKey','scopes'])&&a.version==='GS_RICH_HOME_READ_V1'&&a.mode==='test'&&build.mode==='test'&&a.sourceSha===build.sourceSha&&a.routeManifestSha256===build.routeManifestSha256&&H.test(a.reviewSha256)&&a.origin===origin&&origin.startsWith('https://')&&bytes(a.publicKey).length===32&&m.audience==='full_synthetic'&&Array.isArray(a.scopes)&&new Set(a.scopes).size===a.scopes.length&&a.scopes.every(x=>{const [p,k,...r]=x.split('|');return !r.length&&!!scopes[p]?.[k];})?a:null;
 }catch{return null;}
}
export function exactHomeReadProjection(v,pane,actor,role){
 if(!exact(v,pane==='home'?['mode','actor_id','role','rows']:['mode','actorId','role','rows'])||v.mode!=='test'||v.role!==role||(pane==='home'?v.actor_id:v.actorId)!==actor||!Array.isArray(v.rows)||v.rows.length>20)return false;
 const home=['order_id','product_name','quantity','total_minor','order_status','payment_status','action','eligible_until','opens_at','closes_at'];
 const ret=['orderId','productName','orderQuantity','deliveredAt','returnId','returnQuantity','returnReason','returnStatus','refundStatus','refundAmountMinor','returnDeadline','changeMindDeadline','action','packet','testOnly'];
 return v.rows.every(x=>x?.action==='NONE'&&(pane==='home'?(exact(x,home)||exact(x,[...home,'recovery_status'])):exact(x,ret)&&x.packet===null));
}
export async function createHomeScopedPane({build,approval,path,pane,actor,getSession,isCurrent,origin=location.origin,fetchImpl=fetch,clock=Date.now}){
 const a=reviewHomeApproval(build,approval,origin),s=scopes[path]?.[pane];
 if(!a||!s||!a.scopes.includes(path+'|'+pane)||!U.test(actor||''))fail();
 const fresh=async()=>{if(!isCurrent()||(await getSession(true))?.user?.id!==actor)fail();};
 const request=async(op,body)=>{
 await fresh();const url=origin+'/api/gramsetu/test/home-read/'+op;const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok||r.redirected||r.url!==url||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||''))fail();const v=await r.json();await fresh();return v;
 };
 const cap=await request('authorize',{path,pane});
 if(!exact(cap,['payload','signature'])||typeof cap.payload!=='string'||cap.payload.length>2000||typeof cap.signature!=='string')fail();
 const key=await crypto.subtle.importKey('raw',bytes(a.publicKey),{name:'Ed25519'},false,['verify']);
 if(!await crypto.subtle.verify('Ed25519',key,bytes(cap.signature),new TextEncoder().encode(cap.payload)))fail();
 const p=JSON.parse(cap.payload);
 if(!exact(p,['version','mode','testOnly','readOnly','actor','path','pane','role','origin','sourceSha','routeManifestSha256','expiresAtMs','nonce'])||p.version!=='GS_HOME_CAP_V1'||p.mode!=='test'||p.testOnly!==true||p.readOnly!==true||p.actor!==actor||p.path!==path||p.pane!==pane||p.role!==s[2]||p.origin!==origin||p.sourceSha!==a.sourceSha||p.routeManifestSha256!==a.routeManifestSha256||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock()||p.expiresAtMs>clock()+60000||!U.test(p.nonce))fail();
 const readName=pane==='home'?'list_my_city_commercial_home_work':'list_my_city_commercial_home_return_work';
 return Object.freeze({role:s[0],tab:s[1],config:Object.freeze({enabled:true,mode:'test',homeTestEnabled:true,homeAftercareTestEnabled:pane==='returns',richHomeReadOnly:true,getSession:async()=>{await fresh();return {user:{id:actor}};},callRpc:async(name,args)=>{
 if(name!==readName||!exact(args,['p_role','p_limit'])||args.p_role!==p.role||args.p_limit!==20||p.expiresAtMs<=clock())fail();
 const v=await request(pane==='home'?'work':'returns',{cap});if(p.expiresAtMs<=clock())fail();
 // Closed projection: reject any action rather than manufacture a safe row.
 if(!exactHomeReadProjection(v,pane,actor,p.role))fail();return v;
 }})});
}
