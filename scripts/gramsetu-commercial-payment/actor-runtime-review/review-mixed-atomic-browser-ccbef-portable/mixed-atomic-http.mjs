// Narrow actual local TEST Fetch handler. No generic SQL/RPC or payment.
// Host composition must independently authorize exact fixture, never enable live.
import {createHash,sign,verify} from 'node:crypto';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/;
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const hash=x=>createHash('sha256').update(x).digest('hex'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
const ORIGIN='https://gs-mixed-atomic.invalid',PREFIX='/api/gramsetu/local-test/mixed-atomic/',SOURCE='ccbef46f28315c0eec73a9c640e77781ff9c5298';
async function smallInput(req){
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||req.headers.has('authorization')||req.headers.has('x-forwarded-for')||req.headers.has('forwarded')||!req.body)throw Error('body denied');
 const reader=req.body.getReader(),parts=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>16384){await reader.cancel();throw Error('body denied')}parts.push(Buffer.from(value));}}finally{reader.releaseLock()}
 if(!n)throw Error('body denied');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,n)));
}
export function createLocalMixedAtomicHandler({enabled=false,admission,privateKey,publicKey,auth,nativePort,clock=Date.now,loseAck=false}={}){
 if(!enabled)return async()=>json({error:'closed'},503);
 const a=admission;
 if(!exact(a,['mode','origin','sourceSha','routeManifestSha256','overlaySha','reviewSha256','owner','other','groupRequest','pickup','home','validUntilMs'])||a.mode!=='test'||a.origin!==ORIGIN||a.sourceSha!==SOURCE||![a.routeManifestSha256,a.overlaySha,a.reviewSha256].every(v=>H.test(v))||![a.owner,a.other,a.groupRequest].every(v=>U.test(v))||a.owner===a.other||a.validUntilMs<=clock()||a.validUntilMs>clock()+300000||!privateKey||!publicKey||typeof auth?.currentSession!=='function'||!['quote','submit','read','admit'].every(op=>typeof nativePort?.[op]==='function'))throw Error('mixed closed configuration');
 if(![a.pickup,a.home].every(x=>exact(x,['scope','slot','quantity'])&&U.test(x.scope)&&U.test(x.slot)&&x.quantity===1))throw Error('mixed scope');
 let submitAttempted=false,quoteRecord=null;const requests=new Map();
 const session=async(req)=>{
  const s=await auth.currentSession(req);if(!s||s.userId!==req.headers.get('x-gramsetu-expected-actor')||![a.owner,a.other].includes(s.userId)||!s.sessionId||clock()>=a.validUntilMs)throw Error('session denied');
  return {actor:s.userId,sid:hash(s.sessionId)};
 };
 function capFor(s,path,op){
  const p={version:'GS_MIXED_ATOMIC_UI_CAP_V1',mode:'test',actor:s.actor,session:s.sid,role:'BUYER',path,origin:a.origin,sourceSha:a.sourceSha,routeManifestSha256:a.routeManifestSha256,reviewSha256:a.reviewSha256,overlaySha:a.overlaySha,operation:op,expiresAtMs:Math.min(a.validUntilMs,clock()+180000)};
  if(op==='SUBMIT')Object.assign(p,{groupRequest:a.groupRequest,pickup:a.pickup,home:a.home});
  const payload=JSON.stringify(p);return {payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64url')};
 }
 function checkedCap(cap,s,op){
  if(!exact(cap,['payload','signature'])||typeof cap.payload!=='string'||cap.payload.length>2500||typeof cap.signature!=='string'||!verify(null,Buffer.from(cap.payload),publicKey,Buffer.from(cap.signature,'base64url')))throw Error('cap denied');
  const p=JSON.parse(cap.payload);
  if(p.actor!==s.actor||p.session!==s.sid||p.expiresAtMs<=clock()||p.expiresAtMs>a.validUntilMs||p.operation!==op||p.sourceSha!==a.sourceSha||p.routeManifestSha256!==a.routeManifestSha256||p.overlaySha!==a.overlaySha||p.reviewSha256!==a.reviewSha256||p.origin!==ORIGIN)throw Error('cap denied');
  return p;
 }
 return async req=>{
  try{
   const u=new URL(req.url);if(u.origin!==ORIGIN||u.search||req.method!=='POST'||!u.pathname.startsWith(PREFIX)||req.headers.get('origin')!==ORIGIN||req.headers.get('sec-fetch-site')!=='same-origin')return json({error:'denied'},403);
   const op=u.pathname.slice(PREFIX.length);if(!['AUTHORIZE','QUOTE','SUBMIT','READ'].includes(op))return json({error:'denied'},404);
   const s=await session(req),count=requests.get(s.sid)||0;if(count>=20)return json({error:'bounded'},429);requests.set(s.sid,count+1);const b=await smallInput(req);
   if(op==='AUTHORIZE'){
    if(!exact(b,['path'])||!['/workspace/customer/cart','/workspace/customer/orders'].includes(b.path))return json({error:'denied'},403);
    const kind=b.path.endsWith('/cart')?'SUBMIT':'READ';if(kind==='SUBMIT'&&(s.actor!==a.owner||submitAttempted))return json({error:'denied'},403);
    if(!await nativePort.admit({actor:s.actor,sid:s.sid,operation:kind}))return json({error:'denied'},403);
    return json(capFor(s,b.path,kind));
   }
   const mode=op==='READ'?'READ':'SUBMIT';checkedCap(b?.cap,s,mode);
   if(op==='QUOTE'){
    if(!exact(b,['cap'])||s.actor!==a.owner||submitAttempted)return json({error:'denied'},403);
    const q=await nativePort.quote({actor:s.actor,sid:s.sid});
    const fresh=await session(req);if(fresh.sid!==s.sid||fresh.actor!==s.actor)return json({error:'denied'},403);
    const reviewDigest=hash(canonical(q));quoteRecord={sid:s.sid,reviewDigest,quote:q};return json({quote:q,reviewDigest});
   }
   if(op==='SUBMIT'){
    if(!exact(b,['cap','groupRequest','reviewDigest','pickup','home','confirmed'])||s.actor!==a.owner||submitAttempted||b.groupRequest!==a.groupRequest||b.confirmed!==true||!quoteRecord||quoteRecord.sid!==s.sid||quoteRecord.reviewDigest!==b.reviewDigest||Date.parse(quoteRecord.quote.reviewUntil)<=clock())return json({error:'denied'},403);
    if(![b.pickup,b.home].every(x=>exact(x,['requestId','proofSha256','confirmed'])&&U.test(x.requestId)&&H.test(x.proofSha256)&&x.confirmed===true)||b.pickup.requestId===b.home.requestId||b.pickup.proofSha256===b.home.proofSha256)return json({error:'denied'},403);
    // Once a potential commit begins, never retry it at HTTP or UI level.
    submitAttempted=true;
    try{
      const v=await nativePort.submit({actor:s.actor,sid:s.sid,args:{groupRequest:b.groupRequest,reviewDigest:b.reviewDigest,pickup:b.pickup,home:b.home,confirmed:true}});
      const again=await session(req);if(again.actor!==s.actor||again.sid!==s.sid||loseAck)return json({error:'OUTCOME_UNKNOWN_READBACK_REQUIRED'},503);
      return json(v);
    }catch{return json({error:'OUTCOME_UNKNOWN_READBACK_REQUIRED'},503)}
   }
   if(op==='READ'){
    if(!exact(b,['cap','groupRequest'])||!U.test(b.groupRequest)||b.groupRequest!==a.groupRequest)return json({error:'denied'},403);
    const v=await nativePort.read({actor:s.actor,sid:s.sid,groupRequest:b.groupRequest});
    const again=await session(req);if(again.actor!==s.actor||again.sid!==s.sid)return json({error:'denied'},403);
    return json(v);
   }
  }catch{return json({error:'denied'},403)}
  return json({error:'denied'},403);
 };
}
