// Detached TEST-only encrypted pending address service. NOT a route or canonical address writer.
import {createCipheriv,createHmac,createHash,randomBytes} from 'node:crypto';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/, SHA=/^[a-f0-9]{64}$/;
const synt=/^QA TEST [A-Z0-9 -]{1,60}$/;
const textOK=x=>typeof x==='string'&&synt.test(x);
const match=(re,v)=>typeof v==='string'&&re.test(v);
const hex=b=>b.toString('hex'), hash=b=>hex(createHash('sha256').update(b).digest());
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const need=x=>{if(!x)throw Error('GS_TEST_ADDRESS_DENIED')};
const hmac=(k,s)=>hex(createHmac('sha256',k).update(s).digest());
const canon=v=>JSON.stringify(Array.isArray(v)?v.map(c=>typeof c==='object'&&c!==null?JSON.parse(canon(c)):c):Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]&&typeof v[k]==='object'?JSON.parse(canon(v[k])):v[k]])));
const scopeOK=s=>exact(s,['actor','sessionSha256','profileId','profileSha256','expiresAt','buyerCurrent','synthetic'])&&match(UUID,s.actor)&&match(SHA,s.sessionSha256)&&match(UUID,s.profileId)&&match(SHA,s.profileSha256)&&Number.isSafeInteger(s.expiresAt)&&s.buyerCurrent===true&&s.synthetic===true;
const same=(a,b)=>['actor','sessionSha256','profileId','profileSha256'].every(k=>a[k]===b[k]);
export function createPendingAddressService({enabled=false,mode,key,keyId,keySha256,proofKeySha256,readActor,applyAtomic,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 need(mode==='test'&&Buffer.isBuffer(key)&&key.length===32&&/^[A-Za-z0-9_-]{8,64}$/.test(keyId||'')&&SHA.test(keySha256||'')&&hash(key)===keySha256&&SHA.test(proofKeySha256||'')&&proofKeySha256!==keySha256&&typeof readActor==='function'&&typeof applyAtomic==='function');
 key=Buffer.from(key);
 const encryptionKey=createHmac('sha256',key).update('GS-TEST-ADDRESS-ENCRYPTION-v1').digest();
 const fingerprintKey=createHmac('sha256',key).update('GS-TEST-ADDRESS-FINGERPRINT-v1').digest();
 return async ({expectedActor,input,signal}={})=>{
  let attempted=false;
  try{
   need(signal instanceof AbortSignal&&!signal.aborted&&match(UUID,expectedActor)&&input&&['SUBMIT','REVOKE'].includes(input.action));
   const keys=['action','draftId','requestId','expectedRevision','confirmed'];
   need(exact(input,input.action==='SUBMIT'?[...keys,'fields']:keys)&&match(UUID,input.draftId)&&match(UUID,input.requestId)&&Number.isInteger(input.expectedRevision)&&input.expectedRevision>=0&&input.expectedRevision<100&&input.confirmed===true);
   if(input.action==='REVOKE')need(input.expectedRevision>0);
   if(input.action==='SUBMIT'){
    const f=input.fields;
    need(exact(f,['recipient','phone','line','locality','district','state','pincode'])&&textOK(f.recipient)&&textOK(f.line)&&textOK(f.locality)&&f.phone==='0000000000'&&f.district==='Ujjain'&&f.state==='Madhya Pradesh'&&f.pincode==='456001');
   }
   input=Object.freeze({...input,...(input.action==='SUBMIT'?{fields:Object.freeze({...input.fields})}:{})});
   const rawScope=await readActor({signal});need(scopeOK(rawScope));const scope=Object.freeze({...rawScope});need(scope.actor===expectedActor&&scope.expiresAt>clock()&&!signal.aborted);
   const base={profileId:scope.profileId,profileSha256:scope.profileSha256,actor:scope.actor,draftId:input.draftId,revision:input.expectedRevision+1,keyId,purpose:'GS-TEST-PENDING-ADDRESS-v1'};
   const fingerprint=hmac(fingerprintKey,canon({...base,action:input.action,requestId:input.requestId,fields:input.action==='SUBMIT'?input.fields:null}));
   let envelope=null;
   if(input.action==='SUBMIT'){
    const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',encryptionKey,iv);
    c.setAAD(Buffer.from(canon(base)));
    const ciphertext=Buffer.concat([c.update(Buffer.from(canon(input.fields))),c.final()]);
    envelope=Object.freeze({version:1,keyId,iv:hex(iv),tag:hex(c.getAuthTag()),ciphertext:hex(ciphertext)});
   }
   const fresh=await readActor({signal});need(scopeOK(fresh)&&same(scope,fresh)&&fresh.expiresAt>clock()&&!signal.aborted);
   // applyAtomic is NOT implemented or granted by this module. A separately reviewed
   // DB lane MUST enforce current signed actor/session/profile and request idempotency,
   // owner CAS, append-only revision, and independent review/booking separation in one transaction.
   attempted=true;
   const out=await applyAtomic(Object.freeze({profileId:scope.profileId,profileSha256:scope.profileSha256,actor:scope.actor,sessionSha256:scope.sessionSha256,expiresAt:Math.min(scope.expiresAt,fresh.expiresAt),draftId:input.draftId,requestId:input.requestId,expectedRevision:input.expectedRevision,action:input.action,confirmed:true,fingerprint,envelope}),{signal});
   const after=await readActor({signal});
   need(scopeOK(after)&&same(scope,after)&&after.expiresAt>clock()&&!signal.aborted);
   need(exact(out,['draftId','requestId','revision','status','testOnly','homeBookingEnabled'])&&out.draftId===input.draftId&&out.requestId===input.requestId&&out.revision===input.expectedRevision+1&&out.status===(input.action==='SUBMIT'?'PENDING_INDEPENDENT_REVIEW':'REVOKED_PENDING_DRAFT')&&out.testOnly===true&&out.homeBookingEnabled===false);
   return out;
  }catch{return attempted?Object.freeze({status:'OUTCOME_UNKNOWN',testOnly:true,homeBookingEnabled:false}):null;}
 };
}
