// Controlled local typed Fetch handler; exact separate TEST status and claim.
// No provider, generic RPC, single aggregate charge, or production mount.
import {createHash,sign,verify} from 'node:crypto';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/,exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const ORIGIN='https://gs-mixed-payable.invalid',PREFIX='/api/gramsetu/local-test/mixed-payable/',SOURCE='ccbef46f28315c0eec73a9c640e77781ff9c5298';
const hash=x=>createHash('sha256').update(x).digest('hex'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
async function input(r){if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||'')||r.headers.has('authorization')||r.headers.has('forwarded')||r.headers.has('x-forwarded-for')||!r.body)throw Error('body denied');const rd=r.body.getReader(),p=[];let n=0;try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;if(n>8192){await rd.cancel();throw Error('body denied')}p.push(Buffer.from(value));}}finally{rd.releaseLock()}if(!n)throw Error('body denied');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(p,n)));}
export function createLocalMixedPayableHandler({enabled=false,admission:a,privateKey,publicKey,auth,nativePort,clock=Date.now,loseAckOrder}={}){
 if(!enabled)return async()=>json({error:'closed'},503);
 if(!exact(a,['mode','origin','sourceSha','routeManifestSha256','overlaySha','reviewSha256','owner','other','groupRequest','pickupOrder','homeOrder','validUntilMs'])||a.mode!=='test'||a.origin!==ORIGIN||a.sourceSha!==SOURCE||![a.routeManifestSha256,a.overlaySha,a.reviewSha256].every(v=>H.test(v))||![a.owner,a.other,a.groupRequest,a.pickupOrder,a.homeOrder].every(v=>U.test(v))||a.owner===a.other||a.pickupOrder===a.homeOrder||a.validUntilMs<=clock()||a.validUntilMs>clock()+300000||!privateKey||!publicKey||typeof auth?.currentSession!=='function'||!['admit','status','claim'].every(op=>typeof nativePort?.[op]==='function'))throw Error('mixed payable closed');
 const attempted=new Set(),projections=new Map(),counts=new Map();let ownerSession=null;
 async function session(r){const s=await auth.currentSession(r);if(!s||s.userId!==r.headers.get('x-gramsetu-expected-actor')||![a.owner,a.other].includes(s.userId)||!s.sessionId||clock()>=a.validUntilMs)throw Error('session denied');return {actor:s.userId,sid:hash(s.sessionId)};}
 function capFor(s,op){const p={version:'GS_MIXED_PAYABLE_UI_CAP_V1',mode:'test',actor:s.actor,session:s.sid,role:'BUYER',path:'/workspace/customer/orders',origin:a.origin,sourceSha:a.sourceSha,routeManifestSha256:a.routeManifestSha256,reviewSha256:a.reviewSha256,overlaySha:a.overlaySha,operation:op,expiresAtMs:Math.min(a.validUntilMs,clock()+180000)},payload=JSON.stringify(p);return {payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64url')};}
 function checkCap(cap,s){if(!exact(cap,['payload','signature'])||typeof cap.payload!=='string'||cap.payload.length>2500||typeof cap.signature!=='string'||!verify(null,Buffer.from(cap.payload),publicKey,Buffer.from(cap.signature,'base64url')))throw Error('cap denied');const p=JSON.parse(cap.payload);if(p.actor!==s.actor||p.session!==s.sid||p.expiresAtMs<=clock()||p.expiresAtMs>a.validUntilMs||!['CLAIM','READ'].includes(p.operation)||p.sourceSha!==a.sourceSha||p.routeManifestSha256!==a.routeManifestSha256||p.overlaySha!==a.overlaySha||p.reviewSha256!==a.reviewSha256||p.origin!==ORIGIN)throw Error('cap denied');return p;}
 return async r=>{try{
  const u=new URL(r.url);if(u.origin!==ORIGIN||u.search||r.method!=='POST'||!u.pathname.startsWith(PREFIX)||r.headers.get('origin')!==ORIGIN||r.headers.get('sec-fetch-site')!=='same-origin')return json({error:'denied'},403);
  const op=u.pathname.slice(PREFIX.length);if(!['AUTHORIZE','STATUS','CLAIM'].includes(op))return json({error:'denied'},404);
  const s=await session(r),count=counts.get(s.sid)||0;if(count>=30)return json({error:'bounded'},429);counts.set(s.sid,count+1);const b=await input(r);
  if(op==='AUTHORIZE'){
   if(!exact(b,['path'])||b.path!=='/workspace/customer/orders')return json({error:'denied'},403);
   if(s.actor===a.owner&&ownerSession===null)ownerSession=s.sid;
   const kind=s.actor===a.owner&&s.sid===ownerSession?'CLAIM':'READ';
   if(!await nativePort.admit({actor:s.actor,sid:s.sid,operation:kind}))return json({error:'denied'},403);
   return json(capFor(s,kind));
  }
  const c=checkCap(b?.cap,s);
  if(op==='STATUS'){
   if(!exact(b,['cap','groupRequest'])||b.groupRequest!==a.groupRequest)return json({error:'denied'},403);
   const projection=await nativePort.status({actor:s.actor,sid:s.sid,groupRequest:b.groupRequest}),fresh=await session(r);if(fresh.actor!==s.actor||fresh.sid!==s.sid)return json({error:'denied'},403);
   const statusDigest=hash(canonical(projection));projections.set(s.sid,{projection,statusDigest});return json({projection,statusDigest});
  }
  if(op==='CLAIM'){
   const v=projections.get(s.sid);
   if(!exact(b,['cap','groupRequest','orderId','amountMinor','statusDigest','requestId','confirmed'])||c.operation!=='CLAIM'||s.actor!==a.owner||s.sid!==ownerSession||b.groupRequest!==a.groupRequest||![a.pickupOrder,a.homeOrder].includes(b.orderId)||attempted.has(b.orderId)||b.confirmed!==true||!U.test(b.requestId)||!Number.isSafeInteger(b.amountMinor)||!v||v.statusDigest!==b.statusDigest)return json({error:'denied'},403);
   const line=v.projection.lines?.find(x=>x.orderId===b.orderId);if(!line||line.state!=='AWAITING_SEPARATE_CONFIRMATION'||line.newPaymentAllowed!==true||line.payableMinor!==b.amountMinor)return json({error:'denied'},403);
   attempted.add(b.orderId);projections.delete(s.sid); // no repeat, require new status for siblings
   try{
    const value=await nativePort.claim({actor:s.actor,sid:s.sid,args:{groupRequest:b.groupRequest,orderId:b.orderId,amountMinor:b.amountMinor,requestId:b.requestId,confirmed:true,statusDigest:b.statusDigest}});
    const again=await session(r);if(again.actor!==s.actor||again.sid!==s.sid||b.orderId===loseAckOrder)return json({error:'OUTCOME_UNKNOWN_STATUS_ONLY'},503);
    if(!exact(value,['status','orderId','amountMinor','mode'])||value.status!=='TEST_STATUS_CHECK_REQUIRED'||value.orderId!==b.orderId||value.amountMinor!==b.amountMinor||value.mode!=='test')return json({error:'OUTCOME_UNKNOWN_STATUS_ONLY'},503);
    return json(value);
   }catch{return json({error:'OUTCOME_UNKNOWN_STATUS_ONLY'},503)}
  }
 }catch{return json({error:'denied'},403)}return json({error:'denied'},403)};
}
