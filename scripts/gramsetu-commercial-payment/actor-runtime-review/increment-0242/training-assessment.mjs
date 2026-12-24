/** Default-closed signed TEST-only training. Only explicit owner training writes; no commerce methods. */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_test_training_assessment',SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const challenge='SELECT gramsetu_training_runtime.challenge() AS value',list='SELECT gramsetu_training_runtime.assess($1::uuid,$2::text,$3::text,$4::text,$5::integer,$6::text,$7::integer[],$8::uuid,$9::bigint,$10::text) AS value';
const settings=['SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000'];
export const allowedTrainingSQL=Object.freeze(['BEGIN','COMMIT',...settings,challenge,list]);
const hash=x=>createHash('sha256').update(x).digest('hex');
export const trainingAclSha256=hash(JSON.stringify(['gramsetu_training_runtime.assess(uuid,text,text,text,integer,text,integer[],uuid,bigint,text)','gramsetu_training_runtime.challenge()']));
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('training_read_denied')};
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const trainingPinDigest=x=>hash(JSON.stringify(canon(x)));
const pinKeys=['testProfileSha256','lane','keyId','transportReviewSha256','roleReviewSha256','allowlistSha256','origin'];
const version='GS_ROLE_PRACTICE_HI_V1_DRAFT',scopeKeys=['userId','sessionSha256','role','action','offset','requestId'];
const roleOK=x=>['PARTNER','FRANCHISE'].includes(x),actionOK=x=>['LIST','SUBMIT'].includes(x),write=x=>x==='SUBMIT',offsetOK=n=>Number.isInteger(n)&&n>=0&&n<=1000&&n%20===0,answersOK=x=>Array.isArray(x)&&x.length===8&&Object.keys(x).length===8&&x.every(n=>Number.isInteger(n)&&n>=0&&n<=2);
function receiptOK(r,role){return exact(r,['label','total','score','criticalMissed','outcome','official','authorizesWork'])&&/^GS-TRN-[A-F0-9]{12}$/.test(r.label||'')&&r.total===8&&Number.isInteger(r.score)&&r.score>=0&&r.score<=8&&Number.isInteger(r.criticalMissed)&&r.criticalMissed>=0&&r.criticalMissed<=Math.min(8-r.score,role==='PARTNER'?7:6)&&r.outcome===(r.score>=7&&r.criticalMissed===0?'PRACTICE_THRESHOLD_MET':'PRACTICE_AGAIN')&&r.official===false&&r.authorizesWork===false;}
function resultOK(v,s){return exact(v,['testOnly','role','version','rows','nextOffset','submitted','official','authorizesWork'])&&v.testOnly===true&&v.role===s.role&&v.version===version&&v.official===false&&v.authorizesWork===false&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(r=>receiptOK(r,s.role))&&new Set(v.rows.map(r=>r.label)).size===v.rows.length&&(v.nextOffset===null||v.nextOffset===s.offset+20&&offsetOK(v.nextOffset)&&v.rows.length===20)&&(write(s.action)?receiptOK(v.submitted,s.role):v.submitted===null);}
export function createTrainingReader({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 need(exact(pin,pinKeys)&&SHA.test(reviewPin||'')&&trainingPinDigest(pin)===reviewPin&&pin.lane===lane&&pin.allowlistSha256===trainingAclSha256&&[pin.testProfileSha256,pin.transportReviewSha256,pin.roleReviewSha256].every(x=>SHA.test(x||''))&&/^[A-Za-z0-9_-]{8,64}$/.test(pin.keyId||'')&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://')&&Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');
 pin=Object.freeze({...pin});proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{};need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,write(scope.action)?[...scopeKeys,'version','answers']:scopeKeys)&&UUID.test(scope.userId||'')&&SHA.test(scope.sessionSha256||'')&&roleOK(scope.role)&&actionOK(scope.action)&&offsetOK(scope.offset)&&(write(scope.action)?scope.offset===0&&scope.version===version&&answersOK(scope.answers)&&UUID.test(scope.requestId||''):scope.requestId===null));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function');
   const q=async(sql,args=[])=>{need(!signal.aborted&&allowedTrainingSQL.includes(sql));return c.query(sql,args,{signal})};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
   await q('BEGIN');for(const x of settings)await q(x);
   const ch=one(await q(challenge));need(exact(ch,['test_profile_sha256','lane','key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','xid','pid'])&&ch.test_profile_sha256===pin.testProfileSha256&&ch.lane===lane&&ch.key_id===pin.keyId&&ch.transport_review_sha256===pin.transportReviewSha256&&ch.role_review_sha256===pin.roleReviewSha256&&ch.allowlist_sha256===pin.allowlistSha256&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15;
   const msg=['GS-TEST-TRAINING-v1',pin.testProfileSha256,lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,scope.role,scope.action,scope.offset,scope.version??'-',scope.answers?.join(',')??'-',scope.requestId??'-',expiry].join('|'),mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const result=one(await q(list,[scope.userId,scope.sessionSha256,scope.role,scope.action,scope.offset,scope.version??null,scope.answers??null,scope.requestId,expiry,mac]));
   need(exact(result,['authorized',...scopeKeys,'result'])&&result.authorized===true&&scopeKeys.every(k=>result[k]===scope[k])&&resultOK(result.result,scope)&&expiry>Math.floor(clock()/1000));
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return result;
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
export function createTrainingHandler({enabled=false,pin,currentSession,readTraining,role,action='LIST',limitRequest,clock=Date.now}={}){
 const output=(status,v)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
 const no=()=>output(403,{error:'training_unavailable'});
 if(enabled!==true)return async()=>output(503,{error:'training_disabled'});
 need(roleOK(role)&&actionOK(action)&&typeof currentSession==='function'&&typeof readTraining==='function'&&typeof limitRequest==='function'&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://'));
 const principal=async req=>{const p=await currentSession(req);need(p&&p.userId===req.headers.get('x-gramsetu-expected-actor')&&UUID.test(p.userId||'')&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock());return {userId:p.userId,sessionSha256:hash(p.sessionId)}};
 return async req=>{
  try{
   if(!(req instanceof Request)||req.method!=='POST'||new URL(req.url).origin!==pin.origin||new URL(req.url).pathname!==('/api/gramsetu/training/'+role.toLowerCase()+'/'+action.toLowerCase())||new URL(req.url).search||req.headers.get('origin')!==pin.origin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||''))return no();
   const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>512))return no();
   if(!req.body)return no();const reader=req.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return no();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   need(n===null||Number(n)===size);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   need(exact(body,write(action)?['version','answers','confirmed','requestId']:['offset'])&&(write(action)?body.version===version&&answersOK(body.answers)&&UUID.test(body.requestId||'')&&body.confirmed===true:offsetOK(body.offset))&&await limitRequest(req)===true);const p=await principal(req),scope={...p,role,action,offset:write(action)?0:body.offset,requestId:write(action)?body.requestId:null,...(write(action)?{version:body.version,answers:body.answers}:{})};
   const result=await readTraining({...scope,signal:req.signal});need(result?.authorized===true&&scopeKeys.every(k=>scope[k]===result[k])&&resultOK(result.result,scope)&&!req.signal.aborted);
   const fresh=await principal(req);need(fresh.userId===p.userId&&fresh.sessionSha256===p.sessionSha256&&!req.signal.aborted);return output(200,result.result);
  }catch{return no();}
 };
}
