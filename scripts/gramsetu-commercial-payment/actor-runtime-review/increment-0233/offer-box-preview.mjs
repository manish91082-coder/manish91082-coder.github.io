/** TEST-only offer/box one-cart preview. Never an executable checkout discount. */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_test_commercial_offer_preview',SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const challenge='SELECT gramsetu_offer_preview_runtime.challenge() AS value',review='SELECT gramsetu_offer_preview_runtime.review_cart($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::bigint,$7::text) AS value';
const settings=['SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000'];
export const allowedOfferPreviewSQL=Object.freeze(['BEGIN','COMMIT',...settings,challenge,review]);
const hash=x=>createHash('sha256').update(x).digest('hex');
export const offerPreviewAclSha256=hash(JSON.stringify(['gramsetu_offer_preview_runtime.challenge()','gramsetu_offer_preview_runtime.review_cart(uuid,text,text,text,text,bigint,text)']));
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('offer_preview_denied')};
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const offerPreviewPinDigest=x=>hash(JSON.stringify(canon(x)));
const pinKeys=['testProfileSha256','lane','keyId','transportReviewSha256','roleReviewSha256','allowlistSha256','origin'];
const scopeKeys=['userId','sessionSha256','action'];
const minor=x=>Number.isSafeInteger(x)&&x>=0;
function componentOK(c){return exact(c,['productName','quantity','unitMinor','taxMinor','pickupMinor','totalMinor','currency'])&&typeof c.productName==='string'&&c.productName.trim().length>0&&c.productName.length<=240&&c.quantity===1&&[c.unitMinor,c.taxMinor,c.pickupMinor,c.totalMinor].every(minor)&&c.unitMinor>0&&c.totalMinor===c.unitMinor+c.taxMinor+c.pickupMinor&&c.currency==='INR';}
function optionOK(v){
 if(!exact(v,['handle','quoteHash','kind','category','title','components','baseMinor','discountMinor','gramsetuMinor','sellerMinor','previewMinor','currency','checkoutAllowed','state'])||!SHA.test(v.handle||'')||!SHA.test(v.quoteHash||'')||typeof v.title!=='string'||v.title.trim().length<1||v.title.length>120||v.currency!=='INR'||v.checkoutAllowed!==false||v.state!=='PREVIEW_ONLY'||!Array.isArray(v.components)||!v.components.every(componentOK)||![v.baseMinor,v.discountMinor,v.gramsetuMinor,v.sellerMinor,v.previewMinor].every(minor)||v.baseMinor!==v.components.reduce((a,c)=>a+c.totalMinor,0)||v.gramsetuMinor+v.sellerMinor!==v.discountMinor||v.previewMinor!==v.baseMinor-v.discountMinor||v.previewMinor<100)return false;
 if(v.kind==='OFFER')return ['FESTIVAL','WEEKEND','MONTHLY_CLEARANCE','YEARLY_CLEARANCE','LOCAL'].includes(v.category)&&v.components.length===1&&v.discountMinor>0&&v.discountMinor<=v.components[0].unitMinor;
 return v.kind==='BOX'&&['BUDGET','LOCAL','EARLY'].includes(v.category)&&v.components.length>=2&&v.components.length<=5&&v.discountMinor===0;
}
function resultOK(v,scope){
 if(!exact(v,['testOnly','base','offers','selected','checkoutAllowed'])||v.testOnly!==true||v.checkoutAllowed!==false||!(v.base===null||componentOK(v.base))||!Array.isArray(v.offers)||v.offers.length>6||!v.offers.every(optionOK)||new Set(v.offers.map(x=>x.handle)).size!==v.offers.length||v.offers.filter(x=>x.kind==='OFFER').length>3||v.offers.filter(x=>x.kind==='BOX').length>3||v.base===null&&v.offers.length!==0)return false;
 // Canonical 0233 SQL emits the same public_quote(q) for the base and every
 // campaign. Reject a misbound quote even when its own discount arithmetic is valid.
 if(v.offers.some(x=>x.kind==='OFFER'&&JSON.stringify(canon(x.components[0]))!==JSON.stringify(canon(v.base))))return false;
 return scope.action==='LIST'?v.selected===null:optionOK(v.selected)&&v.selected.handle===scope.handle&&v.selected.quoteHash===scope.quoteHash&&v.offers.some(x=>JSON.stringify(canon(x))===JSON.stringify(canon(v.selected)));
}
export function createOfferPreviewReader({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 need(exact(pin,pinKeys)&&SHA.test(reviewPin||'')&&offerPreviewPinDigest(pin)===reviewPin&&pin.lane===lane&&pin.allowlistSha256===offerPreviewAclSha256&&[pin.testProfileSha256,pin.transportReviewSha256,pin.roleReviewSha256].every(x=>SHA.test(x||''))&&/^[A-Za-z0-9_-]{8,64}$/.test(pin.keyId||'')&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://')&&Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');
 pin=Object.freeze({...pin});proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{},apply=scope.action==='APPLY';need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,apply?[...scopeKeys,'handle','quoteHash']:scopeKeys)&&['LIST','APPLY'].includes(scope.action)&&UUID.test(scope.userId||'')&&SHA.test(scope.sessionSha256||'')&&(!apply||SHA.test(scope.handle||'')&&SHA.test(scope.quoteHash||'')));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function');
   const q=async(sql,args=[])=>{need(!signal.aborted&&allowedOfferPreviewSQL.includes(sql));return c.query(sql,args,{signal})};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
   await q('BEGIN');for(const x of settings)await q(x);
   const ch=one(await q(challenge));need(exact(ch,['test_profile_sha256','lane','key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','xid','pid'])&&ch.test_profile_sha256===pin.testProfileSha256&&ch.lane===lane&&ch.key_id===pin.keyId&&ch.transport_review_sha256===pin.transportReviewSha256&&ch.role_review_sha256===pin.roleReviewSha256&&ch.allowlist_sha256===pin.allowlistSha256&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15,msg=['GS-TEST-CART-PREVIEW-v1',pin.testProfileSha256,lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,scope.action,scope.handle??'-',scope.quoteHash??'-',expiry].join('|'),mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const result=one(await q(review,[scope.userId,scope.sessionSha256,scope.action,scope.handle??null,scope.quoteHash??null,expiry,mac]));
   need(exact(result,['authorized',...scopeKeys,'result'])&&result.authorized===true&&scopeKeys.every(k=>result[k]===scope[k])&&resultOK(result.result,scope)&&expiry>Math.floor(clock()/1000));
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return result;
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
export function createOfferPreviewHandler({enabled=false,pin,currentSession,readPreview,action='LIST',limitRequest,clock=Date.now}={}){
 const output=(status,v)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
 const no=()=>output(403,{error:'offer_preview_unavailable'});
 if(enabled!==true)return async()=>output(503,{error:'offer_preview_disabled'});
 need(['LIST','APPLY'].includes(action)&&typeof currentSession==='function'&&typeof readPreview==='function'&&typeof limitRequest==='function'&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://'));
 const principal=async req=>{const p=await currentSession(req);need(p&&p.userId===req.headers.get('x-gramsetu-expected-actor')&&UUID.test(p.userId||'')&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock());return {userId:p.userId,sessionSha256:hash(p.sessionId)}};
 return async req=>{
  try{
   if(!(req instanceof Request)||req.method!=='POST'||new URL(req.url).origin!==pin.origin||req.headers.get('origin')!==pin.origin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||''))return no();
   const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>512))return no();
   if(!req.body)return no();const reader=req.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return no();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   need(n===null||Number(n)===size);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   need(exact(body,action==='APPLY'?['handle','quoteHash','confirmed']:[])&&(action==='LIST'||body.confirmed===true&&SHA.test(body.handle||'')&&SHA.test(body.quoteHash||''))&&await limitRequest(req)===true);
   const p=await principal(req),scope={...p,action,...(action==='APPLY'?{handle:body.handle,quoteHash:body.quoteHash}:{})};
   const result=await readPreview({...scope,signal:req.signal});need(result?.authorized===true&&scopeKeys.every(k=>scope[k]===result[k])&&resultOK(result.result,scope)&&!req.signal.aborted);
   const fresh=await principal(req);need(fresh.userId===p.userId&&fresh.sessionSha256===p.sessionSha256&&!req.signal.aborted);return output(200,result.result);
  }catch{return no();}
 };
}
