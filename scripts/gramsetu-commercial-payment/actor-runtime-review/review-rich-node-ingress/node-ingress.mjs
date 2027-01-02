// Reviewed Node HTTPS ingress; actual host admission is the supplied exact
// signed dispatcher, never an HTTP header supplied by a client.
// Default closed; no network listener, certificate, host or deployment here.
const deny=(res,status=403)=>{if(res.destroyed||res.headersSent){res.destroy();return}res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','content-security-policy':"default-src 'none'; frame-ancestors 'none'",'x-content-type-options':'nosniff','connection':'close'});res.end('{"error":"request_unavailable"}')};
const need=x=>{if(!x)throw Error('ingress_denied')};
const blocked=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','content-length']);
const allowed=new Set(['accept','accept-language','content-type','content-encoding','origin','referer','cookie','authorization','sec-fetch-dest','sec-fetch-mode','sec-fetch-site','x-gramsetu-expected-actor','x-razorpay-signature','x-razorpay-event-id']);
const single=new Set(['host','content-length','transfer-encoding','content-type','content-encoding','origin','cookie','authorization','x-gramsetu-expected-actor','x-razorpay-signature','x-razorpay-event-id','connection']);
function headersOf(req){need(req.rawHeaders.length<=192&&req.rawHeaders.reduce((n,v)=>n+Buffer.byteLength(v),0)<=16384);const h=new Headers(),seen=new Set();const connection=req.headers.connection;need(connection===undefined||connection.split(',').every(v=>['close','keep-alive'].includes(v.trim().toLowerCase())));for(let i=0;i<req.rawHeaders.length;i+=2){const name=req.rawHeaders[i].toLowerCase(),v=req.rawHeaders[i+1];need(!single.has(name)||!seen.has(name));seen.add(name);if(allowed.has(name)&&!blocked.has(name))h.append(name,v)}return h}
function bodyLimit(path){return path==='/api/gramsetu/payment/webhook'?262144:path.startsWith('/api/gramsetu/auth/')?8192:path==='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_page'?2048:16384}
async function bodyOf(req,signal,cap){const len=req.headers['content-length'],te=req.headers['transfer-encoding'];need(!(len!==undefined&&te!==undefined)&&(!te||te==='chunked')&&(!len||/^\d+$/.test(len)&&Number(len)<=cap));let size=0;const parts=[];for await(const chunk of req){need(!signal.aborted);const b=Buffer.from(chunk);size+=b.length;need(size<=cap);parts.push(b)}need(!signal.aborted&&(len===undefined||Number(len)===size));return Buffer.concat(parts)}
async function boundedResponse(r,signal,max){need(r instanceof Response);const len=r.headers.get('content-length');need(len===null||/^\d+$/.test(len)&&Number(len)<=max);if(!r.body)return Buffer.alloc(0);const reader=r.body.getReader();const cancel=()=>void reader.cancel().catch(()=>{});signal.addEventListener('abort',cancel,{once:true});const parts=[];let size=0;try{for(;;){need(!signal.aborted);const x=await reader.read();need(!signal.aborted);if(x.done)break;size+=x.value.byteLength;need(size<=max);parts.push(Buffer.from(x.value))}}finally{signal.removeEventListener('abort',cancel);if(signal.aborted||size>max)cancel();reader.releaseLock()}return Buffer.concat(parts)}
export function createRichNodeHttpsIngress({enabled=false,origin,dispatch,requestDeadlineMs=15000,maxResponseBytes=5*1024*1024}={}){
 if(enabled!==true)return (_req,res)=>deny(res,503);
 const u=new URL(origin);need(u.protocol==='https:'&&u.origin===origin&&!u.username&&!u.password&&typeof dispatch==='function'&&Number.isSafeInteger(requestDeadlineMs)&&requestDeadlineMs>=1&&requestDeadlineMs<=15000&&Number.isSafeInteger(maxResponseBytes)&&maxResponseBytes>=1&&maxResponseBytes<=5*1024*1024);
 return async(req,res)=>{const c=new AbortController();let timer,done;const stop=()=>{c.abort();done?.(null)};const disconnected=()=>{if(!res.writableEnded)stop()};req.once('aborted',stop);res.once('close',disconnected);try{
  // Terminated TLS must use the actual socket or a separate reviewed platform adapter.
  // Never trust forwarded protocol, host, user, identity or authorization metadata.
  need(req.socket.encrypted===true&&req.headers.host===u.host&&typeof req.url==='string'&&req.url.length<=2048&&req.url.startsWith('/')&&!req.url.startsWith('//')&&!/[\x00-\x20#\\]/.test(req.url)&&['GET','POST'].includes(req.method));
  const input=new URL(req.url,origin);need(input.origin===origin&&!input.username&&!input.password&&!input.hash&&input.pathname+input.search===req.url&&!input.pathname.includes('%'));
  const h=headersOf(req);const result=await Promise.race([new Promise(r=>{done=r;timer=setTimeout(stop,requestDeadlineMs)}),(async()=>{
   const cap=bodyLimit(input.pathname);let body;if(req.method==='POST'){body=await bodyOf(req,c.signal,cap)}else need(!req.headers['transfer-encoding']&&(!req.headers['content-length']||req.headers['content-length']==='0'));
   need(!c.signal.aborted);const request=new Request(input.href,{method:req.method,headers:h,body,signal:c.signal});const response=await dispatch(request);need(!c.signal.aborted);
   const bytes=await boundedResponse(response,c.signal,maxResponseBytes);need(!c.signal.aborted);return {response,bytes}
  })()]);
  if(!result||c.signal.aborted){deny(res,504);return}
  const {response,bytes}=result;const out={};for(const [name,value]of response.headers){if(!blocked.has(name)&&name!=='set-cookie')out[name]=value}
  const cookies=response.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;
  out['content-length']=String(bytes.length);out['cache-control']='private, no-store';out['x-content-type-options']='nosniff';res.writeHead(response.status,out);res.end(bytes);
 }catch{deny(res,c.signal.aborted?504:403)}finally{clearTimeout(timer);req.removeListener('aborted',stop);res.removeListener('close',disconnected)}
 };
}
