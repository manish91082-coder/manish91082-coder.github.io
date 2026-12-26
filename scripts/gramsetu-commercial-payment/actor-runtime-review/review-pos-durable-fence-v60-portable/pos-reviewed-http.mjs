// Local native bridge only, existing canonical managed-cookie verifier injected;
// no actual hosted identity/roles/provider or generic route.
import{createHash,sign,verify}from'node:crypto';
const ORIGIN='https://gs-pos-reviewed.invalid',P='/api/gramsetu/local-test/pos-reviewed/',U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[a-f0-9]{64}$/,exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x)),hash=x=>createHash('sha256').update(x).digest('hex'),json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private,no-store'}});
export function createLocalPosReviewedHandler({enabled=false,a,auth,key,publicKey,nativePort,fence,clock=Date.now}={}){
 if(!enabled)return async()=>json({error:'closed'},503);
 if(!a||a.origin!==ORIGIN||!U.test(a.ops)||!U.test(a.operator)||!U.test(a.other)||!U.test(a.packetId)||!U.test(a.allotmentId)||!H.test(a.routeManifestSha256)||!H.test(a.reviewSha256)||a.validUntilMs<=clock()||!key||!publicKey||!auth?.currentSession||!nativePort?.admit||!nativePort?.list||!nativePort?.close||!fence?.matches(a))throw Error('closed configuration');
 let writeSession=null;const admitted=new Map();
 const session=async r=>{const s=await auth.currentSession(r);if(!s||s.userId!==r.headers.get('x-gramsetu-expected-actor')||![a.ops,a.operator,a.other].includes(s.userId)||!s.sessionId||s.expiresAtMs<=clock()||clock()>=a.validUntilMs)throw Error('denied');return {actor:s.userId,sid:hash(s.sessionId)}};
 function cap(s,path,nonce,role,readbackOnly){const c={version:'GS_POS_REVIEW_CAP_V1',mode:'test',actor:s.actor,role,path,origin:a.origin,sourceSha:a.sourceSha,routeManifestSha256:a.routeManifestSha256,reviewSha256:a.reviewSha256,allotmentId:a.allotmentId,packetId:role==='OPS'&&!readbackOnly?a.packetId:null,sessionGeneration:s.sid,readbackOnly,nonce,expiresAtMs:a.validUntilMs},payload=JSON.stringify(c);return {payload,signature:sign(null,Buffer.from(payload),key).toString('hex')};}
 function check(c,s){if(!exact(c,['payload','signature'])||typeof c.payload!=='string'||c.payload.length>3000||!/^[0-9a-f]{128}$/.test(c.signature||'')||!verify(null,Buffer.from(c.payload),publicKey,Buffer.from(c.signature,'hex')))throw Error('denied');const v=JSON.parse(c.payload),p=admitted.get(s.sid);if(!p||v.actor!==s.actor||v.sessionGeneration!==s.sid||v.expiresAtMs<=clock()||v.sourceSha!==a.sourceSha||v.routeManifestSha256!==a.routeManifestSha256||v.reviewSha256!==a.reviewSha256||v.path!==p.path||v.role!==p.role||v.readbackOnly!==p.readbackOnly||v.allotmentId!==a.allotmentId||v.packetId!==(p.role==='OPS'&&!p.readbackOnly?a.packetId:null))throw Error('denied');return v;}
 return async r=>{let dispatched=false;try{const u=new URL(r.url);if(u.origin!==ORIGIN||u.search||r.method!=='POST'||!u.pathname.startsWith(P)||r.headers.get('origin')!==ORIGIN||r.headers.get('sec-fetch-site')!=='same-origin'||r.headers.has('authorization')||r.headers.has('forwarded')||r.headers.has('x-forwarded-for')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||''))return json({error:'denied'},403);
  const op=u.pathname.slice(P.length);if(!['AUTHORIZE','LIST','CLOSE'].includes(op))return json({error:'denied'},404);
  const s=await session(r),rd=r.body.getReader(),chunks=[];let n=0;try{for(;;){const q=await rd.read();if(q.done)break;n+=q.value.length;if(n>8192){await rd.cancel();throw Error('size')}chunks.push(Buffer.from(q.value))}}finally{rd.releaseLock()}const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,n)));
  if(op==='AUTHORIZE'){
   if(!exact(b,['path','nonce'])||!H.test(b.nonce||''))return json({error:'denied'},403);
   const role=s.actor===a.ops?'OPS':'SELLER';if(b.path!==(role==='OPS'?'/workspace/ops/verification':'/workspace/franchise/operations'))return json({error:'denied'},403);
   if(role==='OPS'&&writeSession===null)writeSession=s.sid;
   const readbackOnly=role==='SELLER'||s.sid!==writeSession||fence.attempted(s),kind=readbackOnly?'READ':'CLOSE';
   const p=admitted.get(s.sid);if(p&&(p.actor!==s.actor||p.path!==b.path||p.role!==role||p.readbackOnly&&!readbackOnly)||(!p||p.readbackOnly!==readbackOnly)&&!await nativePort.admit({actor:s.actor,sid:s.sid,role,operation:kind}))return json({error:'denied'},403);
   admitted.set(s.sid,{actor:s.actor,path:b.path,role,readbackOnly});
   return json(cap(s,b.path,b.nonce,role,readbackOnly));
  }
  const c=check(b?.capability,s);
  if(op==='LIST'){if(!exact(b,['capability']))return json({error:'denied'},403);const v=await nativePort.list({actor:s.actor,sid:s.sid});const fresh=await session(r);if(fresh.actor!==s.actor||fresh.sid!==s.sid)return json({error:'denied'},403);if(c.role==='OPS'&&fence.attempted(s)){if(!Array.isArray(v?.rows))throw Error('denied');return json({...v,rows:v.rows.map(row=>({...row,packet:null}))});}return json(v);}
  if(!exact(b,['capability','packetId','confirmed'])||c.role!=='OPS'||c.readbackOnly||b.packetId!==a.packetId||b.confirmed!==true)return json({error:'denied'},403);
  const args={packetId:b.packetId,confirmed:true};dispatched=true;const claim=await fence.claim(s,args);if(claim.dispatchAllowed!==true)return json({error:'OUTCOME_UNKNOWN_STATUS_ONLY'},503);dispatched=true;const checked=await session(r);if(checked.sid!==s.sid||checked.actor!==s.actor)throw Error('unknown');const result=await nativePort.close({actor:s.actor,sid:s.sid,args,nativeNonce:claim.nativeNonce}); const fresh=await session(r);if(fresh.sid!==s.sid||fresh.actor!==s.actor||result?.status!=='CLOSE_RECORDED_STATUS_ONLY')throw Error('unknown');
  // Deliberate test-only post-commit acknowledgement loss, never repeat.
  return json({error:'OUTCOME_UNKNOWN_STATUS_ONLY'},503);
 }catch{return dispatched?json({error:'OUTCOME_UNKNOWN_STATUS_ONLY'},503):json({error:'denied'},403)}};
}
