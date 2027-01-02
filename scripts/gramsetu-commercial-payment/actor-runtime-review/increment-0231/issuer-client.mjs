/** Server-only narrow TEST issuer contract. Never expose grant IDs/proof keys to browser.
 * connect: exact independently verified native TLS dedicated issuer lane.
 * currentSession: real managed cookie/JWT verifier; no mock in host.
 */
import {createHash,createHmac} from 'node:crypto';
const check=(x)=>{if(!x)throw Error('ISSUER_CLOSED');},sha=x=>createHash('sha256').update(x).digest('hex'),UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const digest=x=>sha(JSON.stringify(canon(x)));
const issuedTokens=new WeakSet();
export function privateReturnGrant(token,{actor,args,sessionId}){check(issuedTokens.has(token)&&token.actor===actor&&token.operation==='request_my_city_commercial_return'&&token.lane==='gs_ops_aftercare_buyer_rpc'&&token.argsSha===digest(args)&&token.sessionSha===sha(sessionId)&&token.requestId===args.p_return_id);return token;}
export const issuerLane='gs_test_ops_grant_issuer',issuerChallengeSQL='SELECT gramsetu_return_issue_runtime.challenge() AS value',issuerIssueSQL='SELECT gramsetu_return_issue_runtime.issue_return($1::uuid,$2::uuid,$3::text,$4::uuid,$5::text,$6::bigint,$7::text) AS value';
export const issuerAclSha256=digest(['gramsetu_return_issue_runtime.challenge()','gramsetu_return_issue_runtime.issue_return(uuid,uuid,text,uuid,text,bigint,text)']);
const argsFor=p=>({p_order_id:p.orderId,p_return_id:p.requestId,p_quantity:1,p_reason_code:'WRONG_ITEM',p_note:null,p_confirmed:true});
function one(r){check(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value;}
export function createReviewedReturnIssuer({enabled=false,profile,profileSha,proofKey,reviewedPackets,packetsSha,connect,currentSession,clock=Date.now}={}){
 if(enabled!==true)return Object.freeze({prepare:async()=>null,issue:async()=>null});
 check(profile.mode==='test'&&digest(profile)===profileSha&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&profile.valid_until*1000>clock()&&Buffer.isBuffer(proofKey)&&proofKey.length===32&&sha(proofKey)===profile.lanes[issuerLane]?.key_sha256&&profile.lanes[issuerLane].allowlist_sha256===issuerAclSha256&&digest(reviewedPackets)===packetsSha&&Array.isArray(reviewedPackets)&&reviewedPackets.length<=20&&typeof connect==='function'&&typeof currentSession==='function');
 proofKey=Buffer.from(proofKey);profile=structuredClone(profile);const p=profile.lanes[issuerLane];
 const packets=structuredClone(reviewedPackets);for(const x of packets)check(exact(x,['packetId','actor','orderId','requestId','offerScopeId','argsSha','validUntilMs'])&&[x.packetId,x.actor,x.orderId,x.requestId,x.offerScopeId].every(v=>typeof v==='string'&&UUID.test(v))&&p.actors.includes(x.actor)&&profile.lanes.gs_ops_aftercare_buyer_rpc?.actors.includes(x.actor)&&x.offerScopeId===profile.offer_scope_id&&x.argsSha===digest(argsFor(x))&&Number.isSafeInteger(x.validUntilMs)&&x.validUntilMs<=profile.valid_until*1000);
 check(new Set(packets.map(x=>x.packetId)).size===packets.length&&new Set(packets.map(x=>x.requestId)).size===packets.length&&new Set(packets.map(x=>x.actor+':'+x.orderId)).size===packets.length);
 const principal=async(req,expected)=>{const u=new URL(req.url);check(u.origin===profile.origin&&req.method==='POST'&&req.headers.get('origin')===profile.origin&&!req.headers.has('authorization')&&req.headers.get('sec-fetch-site')!=='cross-site'&&req.headers.get('x-gramsetu-expected-actor')===expected);const s=await currentSession(req);check(s?.userId===expected&&typeof s.sessionId==='string'&&s.sessionId.length>=8&&s.expiresAtMs>clock()+1000&&profile.valid_until*1000>clock());return s;};
 const lookup=(actor,order)=>{const x=packets.filter(p=>p.actor===actor&&p.orderId===order&&p.validUntilMs>clock());check(x.length===1);return x[0];};
 return Object.freeze({
  async prepare(req,{actor,orderId}={}){try{check(UUID.test(actor||'')&&UUID.test(orderId||''));const s=await principal(req,actor),x=lookup(actor,orderId),again=await principal(req,actor);check(again.sessionId===s.sessionId);return {requestId:x.requestId};}catch{return null;}},
  // Internal host only after actual user-confirmed typed return. Grant kept private.
  async issue(req,{actor,args}={}){let c,committing=false;try{
   const s=await principal(req,actor);check(exact(args,['p_order_id','p_return_id','p_quantity','p_reason_code','p_note','p_confirmed']));const x=lookup(actor,args.p_order_id);check(digest(args)===x.argsSha&&args.p_return_id===x.requestId&&args.p_confirmed===true);
   c=await connect();await c.query('BEGIN ISOLATION LEVEL READ COMMITTED');const ch=one(await c.query(issuerChallengeSQL));check(exact(ch,['profile_sha256','profile_id','deployment_id','project','branch','database','lane','key_id','allowlist_sha256','xid','pid'])&&ch.profile_sha256===profileSha&&ch.profile_id===profile.profile_id&&ch.deployment_id===profile.deployment_id&&ch.project===profile.project&&ch.branch===profile.branch&&ch.database===profile.database&&ch.lane===issuerLane&&ch.key_id===p.key_id&&ch.allowlist_sha256===p.allowlist_sha256&&/^[1-9][0-9]{0,19}$/.test(ch.xid)&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const sid=sha(s.sessionId),expiry=Math.min(Math.floor(clock()/1000)+15,Math.floor(x.validUntilMs/1000),Math.floor(s.expiresAtMs/1000));check(expiry>Math.floor(clock()/1000));const msg=['GS-TEST-RETURN-ISSUER-v1',profileSha,ch.profile_id,ch.deployment_id,ch.project,ch.branch,ch.database,ch.lane,ch.key_id,ch.allowlist_sha256,ch.xid,ch.pid,sid,actor,x.packetId,x.requestId,x.argsSha,expiry].join('|'),mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const r=one(await c.query(issuerIssueSQL,[x.packetId,actor,sid,x.requestId,x.argsSha,expiry,mac]));check(exact(r,['status','grantId','scopeSha256','requestId'])&&['ISSUED','ALREADY_ISSUED'].includes(r.status)&&UUID.test(r.grantId)&&SHA.test(r.scopeSha256)&&r.requestId===x.requestId);
   const fresh=await principal(req,actor);check(fresh.sessionId===s.sessionId&&expiry>Math.floor(clock()/1000));committing=true;await c.query('COMMIT');const after=await principal(req,actor);check(after.sessionId===s.sessionId);const result=Object.freeze({grantId:r.grantId,scopeSha256:r.scopeSha256,requestId:r.requestId,operation:'request_my_city_commercial_return',lane:'gs_ops_aftercare_buyer_rpc',actor,argsSha:x.argsSha,sessionSha:sid,validUntilMs:x.validUntilMs});issuedTokens.add(result);return result;
  }catch{if(committing)throw Error('OUTCOME_UNKNOWN_READBACK_REQUIRED');return null;}finally{await c?.dispose();}}
 });
}
