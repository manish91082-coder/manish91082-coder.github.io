/** Narrow raw Node IncomingMessage adapter behind independently attested Vercel
 * platform termination. Reuses reviewed direct-ingress limits and raw body
 * shape. Never trusts forwarding headers as authentication or origin. */
import {createPlatformAdmission,isReviewedPlatformAdmission} from './platform-admission.mjs';
const deny=(res,status=403,unknown=false)=>{if(res.destroyed||res.headersSent){res.destroy();return}res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','content-security-policy':"default-src 'none'; frame-ancestors 'none'",'x-content-type-options':'nosniff','connection':'close'});res.end(unknown?'{"code":"OUTCOME_UNKNOWN_READBACK_REQUIRED"}':'{"error":"request_unavailable"}')};
const need=x=>{if(!x)throw Error('GS_INGRESS_DENIED')};
const allowed=new Set(['accept','accept-language','content-type','content-encoding','origin','referer','cookie','sec-fetch-dest','sec-fetch-mode','sec-fetch-site','x-gramsetu-expected-actor','x-razorpay-signature','x-razorpay-event-id']);
const single=new Set(['host','content-length','transfer-encoding','content-type','content-encoding','origin','cookie','authorization','x-gramsetu-expected-actor','x-razorpay-signature','x-razorpay-event-id','connection','x-forwarded-host','x-forwarded-proto','x-forwarded-port','x-vercel-oidc-token']);
const outAllowed=new Set(['content-type','content-language','content-disposition','content-security-policy','x-content-type-options','x-frame-options','referrer-policy','permissions-policy','retry-after']);
const bypass=new Set(['x-vercel-protection-bypass','x-vercel-set-bypass-cookie','x-vercel-trusted-oidc-idp-token','forwarded']);
function headersOf(req,origin){
 need(Array.isArray(req.rawHeaders)&&req.rawHeaders.length%2===0&&req.rawHeaders.length<=192&&req.rawHeaders.reduce((n,v)=>n+Buffer.byteLength(v),0)<=16384);
 const h=new Headers(),seen=new Map(),conn=req.headers.connection;
 need(conn===undefined||typeof conn==='string'&&conn.split(',').every(v=>['close','keep-alive'].includes(v.trim().toLowerCase())));
 for(let i=0;i<req.rawHeaders.length;i+=2){const name=req.rawHeaders[i].toLowerCase(),v=req.rawHeaders[i+1];need(!bypass.has(name)&&(!single.has(name)||!seen.has(name)));seen.set(name,v);if(allowed.has(name))h.append(name,v)}
 // Host and scheme values only check consistency against signed reviewed
 // generated hostname, never determine authority. OIDC is removed from dispatch.
 need(seen.get('host')===origin.host&&req.headers.host===origin.host&&seen.get('x-forwarded-proto')==='https'&&(!seen.has('x-forwarded-host')||seen.get('x-forwarded-host')===origin.host)&&(!seen.has('x-forwarded-port')||seen.get('x-forwarded-port')==='443')&&seen.has('x-vercel-oidc-token')&&!seen.has('authorization'));
 if(seen.has('cookie')){const names=seen.get('cookie').split(';').map(part=>{const eq=part.indexOf('=');need(eq>0);const name=part.slice(0,eq).trim();need(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name));return name});need(new Set(names).size===names.length)}
 if(seen.has('content-encoding'))need(seen.get('content-encoding')==='identity');
 return {h,token:seen.get('x-vercel-oidc-token')};
}
const bodyLimit=path=>path==='/api/gramsetu/payment/webhook'?262144:path.startsWith('/api/gramsetu/auth/')?8192:path==='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_page'?2048:16384;
async function bodyOf(req,signal,cap){
 const len=req.headers['content-length'],te=req.headers['transfer-encoding'];need(req.readableEnded!==true&&req.readable!==false&&!(len!==undefined&&te!==undefined)&&(!te||te==='chunked')&&(len===undefined||/^\d+$/.test(len)&&Number(len)<=cap));
 let size=0;const parts=[];for await(const chunk of req){need(!signal.aborted&&Buffer.isBuffer(chunk));size+=chunk.length;need(size<=cap);parts.push(chunk)}need(!signal.aborted&&(len===undefined||Number(len)===size));return Buffer.concat(parts);
}
async function boundedResponse(r,signal,max){
 need(r instanceof Response&&Number.isInteger(r.status)&&r.status>=200&&r.status<=599&&!(r.status>=300&&r.status<400)&&(!r.headers.has('content-encoding')||r.headers.get('content-encoding')==='identity'));const len=r.headers.get('content-length');need(len===null||/^\d+$/.test(len)&&Number(len)<=max);
 if(!r.body){need(len===null||Number(len)===0);return Buffer.alloc(0)}
 const reader=r.body.getReader(),cancel=()=>void reader.cancel().catch(()=>{});signal.addEventListener('abort',cancel,{once:true});const parts=[];let size=0;
 try{for(;;){need(!signal.aborted);const x=await reader.read();need(!signal.aborted);if(x.done)break;need(x.value instanceof Uint8Array);size+=x.value.byteLength;need(size<=max);parts.push(Buffer.from(x.value))}}finally{signal.removeEventListener('abort',cancel);if(signal.aborted||size>max)cancel();reader.releaseLock()}
 need(len===null||Number(len)===size);return Buffer.concat(parts);
}
function approvedCookie(v){
 if(typeof v!=='string'||Buffer.byteLength(v)>4096||/[\r\n]/.test(v))return false;const [pair,...attrs]=v.split(';').map(x=>x.trim());
 return new Set(attrs.map(x=>x.split('=')[0])).size===attrs.length&&/^__Host-gramsetu_[A-Za-z0-9_]+=[A-Za-z0-9._~%+=\/-]*$/.test(pair)&&attrs.includes('Path=/')&&attrs.includes('Secure')&&attrs.includes('HttpOnly')&&attrs.includes('SameSite=Strict')&&attrs.every(x=>['Path=/','Secure','HttpOnly','SameSite=Strict'].includes(x)||/^Max-Age=\d+$/.test(x));
}
/** Internal exact ingress boundary. The production entry only composes pinned
 * dispatcher through the factory in composition.mjs. No browser side route. */
export function createIngressBoundary({platform,makeDispatch,paths,requestDeadlineMs=15000,maxResponseBytes=4*1024*1024}={}){
 need(isReviewedPlatformAdmission(platform)&&typeof makeDispatch==='function'&&paths instanceof Set&&paths.size>0&&Number.isSafeInteger(requestDeadlineMs)&&requestDeadlineMs>=1&&requestDeadlineMs<=15000&&Number.isSafeInteger(maxResponseBytes)&&maxResponseBytes>=1&&maxResponseBytes<=4*1024*1024);
 const origin=new URL(platform.review.origin),marked=new WeakMap(),routeSet=new Set(paths);
 const verifyProtectedRequest=async(req,{signal}={})=>{const stamp=marked.get(req);return !!stamp&&!signal?.aborted&&!req.signal.aborted&&platform.current()&&stamp.expiresAtMs>platform.now()};
 return Promise.resolve(makeDispatch(verifyProtectedRequest)).then(dispatch=>{
  need(typeof dispatch==='function');
  return async(req,res)=>{
   const c=new AbortController();let timer,done,postDispatched=false;const stop=()=>{c.abort();done?.(null)},disconnected=()=>{if(!res.writableEnded)stop()};
   req.once('aborted',stop);req.once('error',stop);res.once('close',disconnected);
   try{
    const result=await Promise.race([new Promise(r=>{done=r;timer=setTimeout(stop,requestDeadlineMs)}),(async()=>{
     need(typeof req.url==='string'&&req.url.length<=2048&&req.url.startsWith('/')&&!req.url.startsWith('//')&&!/[\x00-\x20#\\?%]/.test(req.url)&&['GET','POST'].includes(req.method));
     const input=new URL(req.url,origin);need(input.origin===origin.origin&&!input.username&&!input.password&&!input.hash&&!input.search&&input.pathname===req.url&&routeSet.has(req.method+' '+input.pathname));
     const {h,token}=headersOf(req,origin);need(!c.signal.aborted&&platform.workload(token));
     const before=await platform.protection('BEFORE',c.signal);need(before&&!c.signal.aborted);
     let body;if(req.method==='POST')body=await bodyOf(req,c.signal,bodyLimit(input.pathname));else need(!req.headers['transfer-encoding']&&(!req.headers['content-length']||req.headers['content-length']==='0'));
     need(!c.signal.aborted&&platform.current()&&before.expiresAtMs>platform.now()&&platform.workload(token));
     const request=new Request(input.href,{method:req.method,headers:h,body,signal:c.signal});
     marked.set(request,{expiresAtMs:before.expiresAtMs});
     let response;try{if(req.method==='POST')postDispatched=true;response=await dispatch(request)}finally{marked.delete(request)}
     need(!c.signal.aborted);const bytes=await boundedResponse(response,c.signal,maxResponseBytes);need(!c.signal.aborted&&platform.workload(token));
     const after=await platform.protection('AFTER',c.signal);need(after&&!c.signal.aborted&&platform.current()&&platform.workload(token));
     const out={};for(const [name,value]of response.headers)if(outAllowed.has(name))out[name]=value;
     const cookies=response.headers.getSetCookie();need(cookies.length<=8&&cookies.every(approvedCookie)&&new Set(cookies.map(x=>x.split('=')[0])).size===cookies.length);if(cookies.length)out['set-cookie']=cookies;
     out['content-length']=String(bytes.length);out['cache-control']='private, no-store';out['x-content-type-options']='nosniff';
     return {status:response.status,bytes,out}
    })()]);
    if(!result||c.signal.aborted){deny(res,postDispatched?503:504,postDispatched);return}
    res.writeHead(result.status,result.out);res.end(result.bytes);
   }catch{deny(res,postDispatched?503:c.signal.aborted?504:403,postDispatched)}finally{clearTimeout(timer);req.removeListener('aborted',stop);req.removeListener('error',stop);res.removeListener('close',disconnected)}
  }
 })
}
export const closedIngress=(_,res)=>deny(res,503);
// Deliberately restricted test seam, never used by actual platform composition.
export async function createLocalVercelIngressFixture({enabled=false,platformOptions,makeDispatch,paths,...limits}={}){
 if(enabled!==true)return closedIngress;
 try{need(platformOptions.review.projectId.startsWith('prj_LOCAL')&&platformOptions.review.ownerId.startsWith('team_LOCAL')&&platformOptions.review.deploymentId.startsWith('dpl_LOCAL'));
 return await createIngressBoundary({platform:createPlatformAdmission(platformOptions),makeDispatch,paths,...limits})}catch{return closedIngress}
}
