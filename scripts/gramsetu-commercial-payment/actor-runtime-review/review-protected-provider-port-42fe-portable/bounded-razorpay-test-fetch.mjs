/** Server-only optional TEST transport guard. Not a merchant/admission issuer.
 * Call only behind independent canonical payment/role/launch gates.
 * No import-time configuration, network, live key, retry, or activation. */
import {timingSafeEqual} from 'node:crypto';
const BASE='https://api.razorpay.com/v1';
const MAX=512*1024, BODY_MAX=1024, DEFAULT_DEADLINE=8000;
const pay='pay_[A-Za-z0-9]{1,100}',order='order_[A-Za-z0-9]{1,100}',refund='rfnd_[A-Za-z0-9]{1,100}';
const reads=new RegExp('^/(?:payments/'+pay+'(?:/refunds/'+refund+')?|refunds/'+refund+'|orders/'+order+'(?:/payments)?)$');
const refundPost=new RegExp('^/payments/'+pay+'/refund$');
export const MAX_PROVIDER_JSON_BYTES=MAX;
const deny=()=>{throw Error('GS_TEST_PROVIDER_TRANSPORT_CLOSED')};
const need=c=>{if(!c)deny()};
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const amount=n=>Number.isSafeInteger(n)&&n>=1;
const same=(left,right)=>typeof left==='string'&&Buffer.byteLength(left)===Buffer.byteLength(right)&&timingSafeEqual(Buffer.from(left),Buffer.from(right));
function reviewedRequest(url,options,authorization){
 need(typeof url==='string'&&url.length<=512&&url.startsWith(BASE+'/')&&!/[\\%?#\s]/.test(url)&&new URL(url).href===url);
 need(options&&Object.getPrototypeOf(options)===Object.prototype&&Object.keys(options).every(k=>['method','headers','body','redirect','signal','cache'].includes(k))&&options.redirect==='error'&&options.signal instanceof AbortSignal&&!options.signal.aborted);
 // Existing strict protected TEST issuer already supplies this exact no-store
 // and identity-encoding pair. Accept that pair only; never forward others.
 const protectedPort=Object.hasOwn(options,'cache');
 need(protectedPort?(options.cache==='no-store'&&options.headers?.['Accept-Encoding']==='identity'):!Object.hasOwn(options.headers??{},'Accept-Encoding'));
 const path=url.slice(BASE.length),method=options.method,post=method==='POST';
 need(method==='GET'?reads.test(path):post&&(path==='/orders'||refundPost.test(path)));
 need(exact(options.headers,[...['Authorization','Accept'],...(post?['Content-Type']:[]),...(protectedPort?['Accept-Encoding']:[])])&&same(options.headers.Authorization,authorization)&&options.headers.Accept==='application/json'&&(!post||options.headers['Content-Type']==='application/json'));
 let body;
 if(post){
  need(typeof options.body==='string'&&Buffer.byteLength(options.body)<=BODY_MAX);
  body=JSON.parse(options.body);
  if(path==='/orders')need(exact(body,['amount','currency','receipt','partial_payment'])&&amount(body.amount)&&body.amount>=100&&body.currency==='INR'&&/^gs_[a-f0-9]{36}$/.test(body.receipt)&&body.partial_payment===false);
  else need(exact(body,['amount','speed','receipt'])&&amount(body.amount)&&body.speed==='normal'&&/^gr_[a-f0-9]{36}$/.test(body.receipt));
  // Canonical reserialization eliminates duplicate/ambiguous JSON keys in input.
  need(JSON.stringify(body)===options.body);
 }else need(options.body===undefined);
 return {method,body:post?options.body:undefined,signal:options.signal};
}
function approvedHeaders(r,url){
 need(r instanceof Response&&r.ok&&r.status>=200&&r.status<300&&!r.redirected&&r.url===url&&r.body);
 const ct=r.headers.get('content-type');
 need(typeof ct==='string'&&/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(ct));
 const enc=r.headers.get('content-encoding');need(enc===null||enc==='identity');
 const len=r.headers.get('content-length');
 need(len===null||/^(?:0|[1-9][0-9]{0,6})$/.test(len)&&Number(len)>0&&Number(len)<=MAX);
 return len===null?null:Number(len);
}
async function boundedResponse(r,url,signal){
 let reader,size=0;const parts=[];
 const cancel=()=>{try{void (reader?reader.cancel():r?.body?.cancel())?.catch(()=>{})}catch{}};
 try{
  const len=approvedHeaders(r,url);
  reader=r.body.getReader();
  signal.addEventListener('abort',cancel,{once:true});
  need(!signal.aborted);
  for(;;){
   const v=await reader.read();need(!signal.aborted);
   if(v.done)break;
   need(v.value instanceof Uint8Array);size+=v.value.byteLength;need(size<=MAX);parts.push(Buffer.from(v.value));
  }
  need(size>0&&(len===null||len===size));
  const bytes=Buffer.concat(parts,size),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),entity=JSON.parse(text);
  need(entity!==null&&typeof entity==='object'&&!Array.isArray(entity));
  return new Response(bytes,{status:r.status,headers:{'content-type':'application/json; charset=utf-8','content-length':String(size),'cache-control':'no-store'}});
 }catch(e){cancel();throw e}
 finally{signal.removeEventListener('abort',cancel);try{reader?.releaseLock()}catch{}}
}
/** Explicit opt-in plus TEST credentials. Caller config and canonical gates are
 * separate. fetchImpl is a trusted server port, not request input. Tests must
 * inject an in-process synthetic response (no actual provider network). */
export function createBoundedRazorpayTestFetch({enabled=false,mode='off',keyId,keySecret,fetchImpl=globalThis.fetch,deadlineMs=DEFAULT_DEADLINE}={}){
 if(enabled!==true||mode!=='test')return async()=>deny();
 need(typeof keyId==='string'&&/^rzp_test_[A-Za-z0-9]{4,91}$/.test(keyId)&&typeof keySecret==='string'&&keySecret.length>=16&&keySecret.length<=4096&&typeof fetchImpl==='function'&&Number.isSafeInteger(deadlineMs)&&deadlineMs>=1&&deadlineMs<=DEFAULT_DEADLINE);
 const authorization='Basic '+Buffer.from(keyId+':'+keySecret,'utf8').toString('base64');
 return async(url,options)=>{
  let timer,stop,r,settled=false;const c=new AbortController();
  try{
   const req=reviewedRequest(url,options,authorization);
   const deadline=new Promise((_,reject)=>{stop=()=>{c.abort();reject(Error('GS_TEST_PROVIDER_TRANSPORT_CLOSED'))};timer=setTimeout(stop,deadlineMs);req.signal.addEventListener('abort',stop,{once:true})});
   const call=(async()=>{
    need(!c.signal.aborted&&!req.signal.aborted);
    r=await fetchImpl(url,{method:req.method,headers:{Authorization:authorization,Accept:'application/json','Accept-Encoding':'identity',...(req.method==='POST'?{'Content-Type':'application/json'}:{})},body:req.body,redirect:'error',cache:'no-store',signal:c.signal});
    if(c.signal.aborted){try{void r?.body?.cancel()?.catch(()=>{})}catch{};deny()}
    return await boundedResponse(r,url,c.signal);
   })();
   const answer=await Promise.race([deadline,call]);need(!c.signal.aborted&&!req.signal.aborted);settled=true;return answer;
  }catch(_){c.abort();deny()}
  finally{clearTimeout(timer);if(stop)options?.signal?.removeEventListener?.('abort',stop);if(!settled){try{void r?.body?.cancel()?.catch(()=>{})}catch{}}}
 };
}
