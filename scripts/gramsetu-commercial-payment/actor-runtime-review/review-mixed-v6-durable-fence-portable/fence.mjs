/** Independent local TEST issuer fence. Source-only; no host/provider or generic SQL. */
import{DatabaseSync}from'node:sqlite';
import{createHash,createPublicKey,verify,randomUUID}from'node:crypto';
import{openSync,closeSync,lstatSync,realpathSync,existsSync,writeFileSync,readFileSync,fsyncSync}from'node:fs';
import{dirname,isAbsolute}from'node:path';
const SOURCE='77813e1d35cb6e5778e09ac3d8d9ad3f3db41d6d',ARCHIVE='6ced5b2a80d0218f4acd178ebc5949be728751160d4608f672840cebc6b3fedf',ROUTE='d7b4bdda79a9dd450e780d1f11964a58a76b7801782dcecc52cba5b466e2482a',ORIGIN='https://gs-mixed-native.invalid';
const H=/^[a-f0-9]{64}$/,U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,need=x=>{if(!x)throw Error('GS_MIXED_FENCE_CLOSED')},exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const canonical=x=>x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x)?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&Object.getPrototypeOf(x)===Object.prototype?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':(()=>{throw Error('GS_MIXED_FENCE_SHAPE')})();
export const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');
const sha=x=>createHash('sha256').update(x).digest('hex');
export const IDENTITY=Object.freeze({mode:'test',sourceSha:SOURCE,archiveSha256:ARCHIVE,nativeRouteSha256:ROUTE,origin:ORIGIN});
const key=x=>{need(typeof x==='string'&&x.startsWith('-----BEGIN PUBLIC KEY-----\n')&&x.endsWith('-----END PUBLIC KEY-----\n'));const k=createPublicKey(x);need(k.asymmetricKeyType==='ed25519');return k};
const sig=x=>{need(typeof x==='string'&&/^[A-Za-z0-9_-]{86}$/.test(x));const b=Buffer.from(x,'base64url');need(b.length===64&&b.toString('base64url')===x);return b};
const pair=keys=>{need(exact(keys,['tech','operations']));const a=key(keys.tech),b=key(keys.operations);need(!a.export({format:'der',type:'spki'}).equals(b.export({format:'der',type:'spki'})));return{tech:a,operations:b}};
function dual(keys,domain,body,signatures){need(exact(signatures,['tech','operations']));const m=Buffer.from(domain+'|'+digest(body));need(verify(null,m,keys.tech,sig(signatures.tech))&&verify(null,m,keys.operations,sig(signatures.operations)))}
const reviewFields=['version',...Object.keys(IDENTITY),'database','deploymentId','richRouteSha256','uiReviewSha256','issuerPublicKey','storeId','validFromMs','validUntilMs'];
const scopeFields=['version','mode','parentSha','sourceSha','archiveSha256','routeManifestSha256','origin','deploymentId','database','actor','sessionSha256','operation','groupRequest','homeContract','homeAddress','lines','validUntil','aclSha','keySha'];
const capFields=['version','mode','actor','sessionSha256','role','path','origin','sourceSha','routeManifestSha256','nativeRouteSha256','reviewSha256','operation','groupRequest','pickup','home','expiresAtMs'];
const lineKeys=['journey','scopeId','sellerId','skuId','lotId','slotId','merchantScopeId','merchantAccountId','providerAccountId','currency','amountMinor','feeMinor','quantity','termsSha256','quoteSha256'];
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=999999999999;
function lineOK(l,i){return exact(l,lineKeys)&&l.journey===(i===0?'PICKUP':'HOME')&&['scopeId','sellerId','skuId','lotId','slotId','merchantScopeId','merchantAccountId'].every(k=>U.test(l[k]||''))&&/^acc_[A-Za-z0-9]{3,100}$/.test(l.providerAccountId||'')&&l.currency==='INR'&&money(l.amountMinor)&&l.amountMinor>=100&&money(l.feeMinor)&&l.feeMinor<=l.amountMinor&&l.quantity===1&&H.test(l.termsSha256||'')&&H.test(l.quoteSha256||'')}
const argsOK=a=>exact(a,['groupRequest','requestId','quoteDigest','pickupConfirmed','homeConfirmed','pickupProofSha256','homeProofSha256'])&&U.test(a.groupRequest||'')&&U.test(a.requestId||'')&&a.groupRequest!==a.requestId&&H.test(a.quoteDigest||'')&&a.pickupConfirmed===true&&a.homeConfirmed===true&&H.test(a.pickupProofSha256||'')&&H.test(a.homeProofSha256||'')&&a.pickupProofSha256!==a.homeProofSha256;
const statusOnly=()=>Object.freeze({status:'STATUS_ONLY',dispatchAllowed:false,retryAllowed:false});
const noMatch=()=>Object.freeze({status:'NO_MATCH',dispatchAllowed:false,retryAllowed:false});
function privateDb(path,initialize,identity){
 need(typeof path==='string'&&isAbsolute(path)&&path===dirname(path)+'/fence.sqlite'&&/^\/tmp\/gs-mixed-fence-[a-zA-Z0-9]+$/.test(dirname(path)));
 const d=lstatSync(dirname(path));need(d.isDirectory()&&!d.isSymbolicLink()&&realpathSync(dirname(path))===dirname(path)&&(d.mode&0o077)===0&&d.uid===process.getuid());
 const marker=dirname(path)+'/fence.initialized';
 if(initialize){
  // One-time marker persists independently of DB presence; a lost DB cannot
  // silently be created empty on restart. Marker-first failure stays closed.
  const m=openSync(marker,'wx',0o600);try{writeFileSync(m,identity+'\n');fsyncSync(m)}finally{closeSync(m)}
  const fd=openSync(path,'wx',0o600);try{fsyncSync(fd)}finally{closeSync(fd)}const dirFd=openSync(dirname(path),'r');try{fsyncSync(dirFd)}finally{closeSync(dirFd)}
 }
 const md=lstatSync(marker);need(md.isFile()&&!md.isSymbolicLink()&&realpathSync(marker)===marker&&(md.mode&0o077)===0&&md.uid===process.getuid()&&readFileSync(marker,'utf8')===identity+'\n'&&existsSync(path));
 const s=lstatSync(path);need(s.isFile()&&!s.isSymbolicLink()&&realpathSync(path)===path&&(s.mode&0o077)===0&&s.uid===process.getuid());
 for(const x of [path+'-wal',path+'-shm',path+'-journal'])if(existsSync(x)){const t=lstatSync(x);need(t.isFile()&&!t.isSymbolicLink()&&realpathSync(x)===x&&(t.mode&0o077)===0&&t.uid===process.getuid());}
 const db=new DatabaseSync(path);db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;');
 return db;
}
const bounded=async(fn,ms=2000)=>{let timer;const a=new AbortController();try{return await Promise.race([Promise.resolve().then(()=>fn(a.signal)),new Promise((_,reject)=>{timer=setTimeout(()=>{a.abort();reject(Error('GS_MIXED_FENCE_CLOSED'))},ms)})])}finally{clearTimeout(timer)}};
const outcomeFields=['version','mode','sourceSha','archiveSha256','nativeRouteSha256','origin','database','deploymentId','actor','groupRequest','requestId','attemptId','claimNonce','scopeSha','sessionSha256','consentSha256','disposition','evidenceSha256','observedAtMs','validUntilMs'];
const successorFields=['version','mode','sourceSha','archiveSha256','nativeRouteSha256','origin','database','deploymentId','actor','groupRequest','priorAttemptId','rollbackDigest','requestId','sessionSha256','scopeSha','consentSha256','capSha256','validFromMs','validUntilMs'];
/* verifyCurrent and verifyTerminal are trusted, narrowly typed external seams.
 * No actual managed auth, native outcome observer or deployment assumed here.
 * Store never dispatches anything itself. Caller may dispatch only once after
 * a newly returned CLAIMED_UNKNOWN receipt. If response/commit is uncertain,
 * never infer permission from a missing status; hold status-only. */
export function createMixedIssuerFence({enabled=false,localTest=false,databasePath,initialize=false,review,reviewPublicKeys,reviewSignatures,verifyCurrent,verifyTerminal,clock=Date.now}={}){
 if(enabled!==true||localTest!==true)return null;
 need(exact(review,reviewFields)&&review.version==='GS_MIXED_ISSUER_FENCE_REVIEW_V1'&&Object.entries(IDENTITY).every(([k,v])=>review[k]===v)&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(review.database||'')&&/^dpl_[A-Za-z0-9]+$/.test(review.deploymentId||'')&&H.test(review.richRouteSha256||'')&&H.test(review.uiReviewSha256||'')&&U.test(review.storeId||'')&&Number.isSafeInteger(review.validFromMs)&&Number.isSafeInteger(review.validUntilMs)&&review.validUntilMs-review.validFromMs<=900000&&review.validFromMs<=clock()&&clock()<review.validUntilMs&&typeof verifyCurrent==='function'&&typeof verifyTerminal==='function');
 const pub=pair(reviewPublicKeys),issuer=key(review.issuerPublicKey);dual(pub,'GS-MIXED-FENCE-REVIEW-v1',review,reviewSignatures);need(![pub.tech,pub.operations].some(k=>k.export({format:'der',type:'spki'}).equals(issuer.export({format:'der',type:'spki'}))));
 review=structuredClone(review);const reviewSha=digest(review),current=()=>need(Number.isSafeInteger(clock())&&review.validFromMs<=clock()&&clock()<review.validUntilMs);
 // Stable store identity excludes review validity/signatures: rotating signed
 // review must not erase existing group attempts. Exact same source/store ID,
 // route/database/issuer public key remains mandatory.
 const storeIdentity=digest({...Object.fromEntries(Object.entries(review).filter(([k])=>!['validFromMs','validUntilMs'].includes(k))),techKeySha:sha(pub.tech.export({format:'der',type:'spki'})),opsKeySha:sha(pub.operations.export({format:'der',type:'spki'}))});
 const db=privateDb(databasePath,initialize,storeIdentity);
 try{
  if(initialize){db.exec('BEGIN IMMEDIATE; CREATE TABLE meta(id TEXT PRIMARY KEY,identity TEXT NOT NULL) STRICT; CREATE TABLE attempts(attempt_id TEXT PRIMARY KEY,actor TEXT NOT NULL,group_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=1),request_id TEXT NOT NULL,session_sha TEXT NOT NULL,scope_sha TEXT NOT NULL,consent_sha TEXT NOT NULL,cap_sha TEXT NOT NULL,claim_nonce TEXT NOT NULL UNIQUE,created_ms INTEGER NOT NULL,review_sha TEXT NOT NULL,UNIQUE(actor,group_id,ordinal),UNIQUE(actor,request_id)) STRICT; CREATE TABLE outcomes(attempt_id TEXT PRIMARY KEY REFERENCES attempts(attempt_id),disposition TEXT NOT NULL CHECK(disposition IN (\'COMMITTED_TERMINAL\',\'ROLLED_BACK_TERMINAL\')),evidence_sha TEXT NOT NULL,outcome_digest TEXT NOT NULL UNIQUE,observed_ms INTEGER NOT NULL) STRICT; CREATE TRIGGER attempts_no_edit BEFORE UPDATE ON attempts BEGIN SELECT RAISE(ABORT,\'immutable\'); END; CREATE TRIGGER attempts_no_delete BEFORE DELETE ON attempts BEGIN SELECT RAISE(ABORT,\'immutable\'); END; CREATE TRIGGER outcomes_no_edit BEFORE UPDATE ON outcomes BEGIN SELECT RAISE(ABORT,\'immutable\'); END; CREATE TRIGGER outcomes_no_delete BEFORE DELETE ON outcomes BEGIN SELECT RAISE(ABORT,\'immutable\'); END;');db.prepare('INSERT INTO meta VALUES(?,?)').run(review.storeId,storeIdentity);db.exec('COMMIT');}
  const meta=db.prepare('SELECT id,identity FROM meta').all();need(meta.length===1&&meta[0].id===review.storeId&&meta[0].identity===storeIdentity);
 }catch(e){try{db.exec('ROLLBACK')}catch{}db.close();throw Error('GS_MIXED_FENCE_CLOSED')}
 let closed=false;
 const latest=db.prepare('SELECT a.*,o.disposition,o.outcome_digest FROM attempts a LEFT JOIN outcomes o USING(attempt_id) WHERE actor=? AND group_id=? ORDER BY ordinal DESC LIMIT 1');
 const findAttempt=db.prepare('SELECT a.*,o.disposition,o.outcome_digest FROM attempts a LEFT JOIN outcomes o USING(attempt_id) WHERE attempt_id=?');
 const insert=db.prepare('INSERT INTO attempts VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
 const addOutcome=db.prepare('INSERT INTO outcomes VALUES(?,?,?,?,?)');
 const tx=fn=>{need(!closed);current();db.exec('BEGIN IMMEDIATE');let committing=false;try{const v=fn();current();committing=true;db.exec('COMMIT');return v}catch(e){try{db.exec('ROLLBACK')}catch{}if(committing)throw Error('GS_MIXED_FENCE_OUTCOME_UNKNOWN');throw e}};
 function localScope(session,e,ops){
  current();need(exact(session,['actor','sid'])&&U.test(session.actor||'')&&H.test(session.sid||'')&&exact(e,['profileId','parentId','scopeSha','scope'])&&U.test(e.profileId||'')&&U.test(e.parentId||'')&&H.test(e.scopeSha||'')&&exact(e.scope,scopeFields)&&digest(e.scope)===e.scopeSha);const s=e.scope;
  need(s.version==='GS_MIXED_NATIVE_EXTENSION_V1'&&s.mode==='test'&&s.sourceSha===SOURCE&&s.archiveSha256===ARCHIVE&&s.routeManifestSha256===ROUTE&&s.origin===ORIGIN&&s.database===review.database&&s.deploymentId===review.deploymentId&&s.actor===session.actor&&s.sessionSha256===session.sid&&ops.includes(s.operation)&&U.test(s.groupRequest||'')&&U.test(s.homeContract||'')&&U.test(s.homeAddress||'')&&H.test(s.parentSha||'')&&H.test(s.keySha||'')&&s.aclSha==='b8e7e0d193023fbeb2ff1fe1e456257b615173e898d9c3df99fd575309495e16'&&Number.isSafeInteger(s.validUntil)&&clock()<s.validUntil*1000&&s.validUntil*1000<=Math.min(clock()+300000,review.validUntilMs)&&Array.isArray(s.lines)&&s.lines.length===2&&s.lines.every(lineOK)&&['scopeId','sellerId','lotId','merchantScopeId','merchantAccountId','providerAccountId'].every(k=>s.lines[0][k]!==s.lines[1][k]));return s;
 }
 async function verified(session,e,ops){localScope(session,e,ops);const a=structuredClone(session),v=structuredClone(e);need(await bounded(signal=>verifyCurrent({session:structuredClone(a),envelope:structuredClone(v)},{signal}))===true);localScope(a,v,ops);return{a,v,s:v.scope}}
 function capCheck(cap,a,s,write){
  need(exact(cap,['payload','signature'])&&typeof cap.payload==='string'&&Buffer.byteLength(cap.payload)<=3000&&verify(null,Buffer.from(cap.payload),issuer,sig(cap.signature)));
  const p=JSON.parse(cap.payload);need(exact(p,capFields)&&p.version==='GS_MIXED_NATIVE_UI_CAP_V2'&&p.mode==='test'&&p.actor===a.actor&&p.sessionSha256===a.sid&&p.groupRequest===s.groupRequest&&p.role==='BUYER'&&p.origin===ORIGIN&&p.sourceSha===SOURCE&&p.routeManifestSha256===review.richRouteSha256&&p.nativeRouteSha256===ROUTE&&p.reviewSha256===review.uiReviewSha256&&Number.isSafeInteger(p.expiresAtMs)&&clock()<p.expiresAtMs&&p.expiresAtMs<=Math.min(clock()+300000,review.validUntilMs)&&((p.operation==='RESERVE'&&p.path==='/workspace/customer/cart')||(p.operation==='READ'&&['/workspace/customer/cart','/workspace/customer/orders'].includes(p.path)))&&(!write||p.operation==='RESERVE')&&[p.pickup,p.home].every((l,i)=>exact(l,['scope','slot','quantity'])&&l.scope===s.lines[i].scopeId&&l.slot===s.lines[i].slotId&&l.quantity===1));return{p,capSha:digest(cap)};
 }
 function successorOK(packet,row,a,v,capSha,args,consent){
  if(!packet||row.disposition!=='ROLLED_BACK_TERMINAL')return false;
  try{need(exact(packet,['body','signatures'])&&exact(packet.body,successorFields));const q=packet.body;need(q.version==='GS_MIXED_FENCE_SUCCESSOR_V1'&&Object.entries(IDENTITY).every(([k,x])=>q[k]===x)&&q.database===review.database&&q.deploymentId===review.deploymentId&&q.actor===a.actor&&q.groupRequest===v.scope.groupRequest&&q.priorAttemptId===row.attempt_id&&q.rollbackDigest===row.outcome_digest&&q.requestId===args.requestId&&q.requestId!==row.request_id&&q.sessionSha256===a.sid&&q.scopeSha===v.scopeSha&&q.consentSha256===consent&&q.capSha256===capSha&&Number.isSafeInteger(q.validFromMs)&&Number.isSafeInteger(q.validUntilMs)&&q.validFromMs<=clock()&&clock()<q.validUntilMs&&q.validUntilMs<=v.scope.validUntil*1000&&q.validUntilMs-q.validFromMs<=120000);dual(pub,'GS-MIXED-FENCE-SUCCESSOR-v1',q,packet.signatures);return true}catch{return false}
 }
 return Object.freeze({
  // Issuer must call before signing a fresh UI cap. Any recorded attempt =>
  // READ_ONLY, even after reviewed rollback; successor admission is separate.
  async authorizeMode({session,envelope}={}){const{a,v,s}=await verified(session,envelope,['QUOTE','RESERVE','GROUP_STATUS','LINE_STATUS']);return tx(()=>{localScope(a,v,['QUOTE','RESERVE','GROUP_STATUS','LINE_STATUS']);const row=latest.get(a.actor,s.groupRequest);return Object.freeze({operation:!row&&['QUOTE','RESERVE'].includes(s.operation)?'RESERVE':'READ',retryAllowed:false})})},
  async claim({session,envelope,cap,args,successor}={}){need(argsOK(args));const{a,v,s}=await verified(session,envelope,['RESERVE']);need(args.groupRequest===s.groupRequest);args=structuredClone(args);need(argsOK(args)&&args.groupRequest===s.groupRequest);cap=structuredClone(cap);if(successor)successor=structuredClone(successor);const consent=digest(args);
   return tx(()=>{localScope(a,v,['RESERVE']);const {capSha}=capCheck(cap,a,s,true);const row=latest.get(a.actor,s.groupRequest);if(row&&!successorOK(successor,row,a,v,capSha,args,consent))return statusOnly();if(!row&&successor)return statusOnly();const attemptId=randomUUID(),claimNonce=randomUUID();insert.run(attemptId,a.actor,s.groupRequest,row?row.ordinal+1:1,args.requestId,a.sid,v.scopeSha,consent,capSha,claimNonce,clock(),reviewSha);
    // Return only after durable COMMIT. Never replay a dispatch token.
    return Object.freeze({status:'CLAIMED_UNKNOWN',attemptId,claimNonce,dispatchAllowed:true,retryAllowed:false})});
  },
  async readStatus({session,envelope,cap}={}){const{a,v,s}=await verified(session,envelope,['GROUP_STATUS','LINE_STATUS']);cap=structuredClone(cap);return tx(()=>{localScope(a,v,['GROUP_STATUS','LINE_STATUS']);capCheck(cap,a,s,false);return latest.get(a.actor,s.groupRequest)?statusOnly():noMatch()})},
  // Private independent reviewer path; not a browser route. NO_MATCH or
  // absence, even if signed, is never terminal rollback proof. An actual
  // authoritative verifier callback is required and fail-closed.
  async recordTerminal({body,signatures}={}){current();need(exact(body,outcomeFields)&&body.version==='GS_MIXED_FENCE_TERMINAL_V1'&&Object.entries(IDENTITY).every(([k,x])=>body[k]===x)&&body.database===review.database&&body.deploymentId===review.deploymentId&&['actor','groupRequest','requestId','attemptId','claimNonce'].every(k=>U.test(body[k]||''))&&['scopeSha','sessionSha256','consentSha256','evidenceSha256'].every(k=>H.test(body[k]||''))&&['COMMITTED_TERMINAL','ROLLED_BACK_TERMINAL'].includes(body.disposition)&&Number.isSafeInteger(body.observedAtMs)&&Number.isSafeInteger(body.validUntilMs)&&body.observedAtMs<=clock()&&clock()<body.validUntilMs&&body.validUntilMs<=review.validUntilMs&&body.validUntilMs-body.observedAtMs<=120000);dual(pub,'GS-MIXED-FENCE-TERMINAL-v1',body,signatures);body=structuredClone(body);const outcomeDigest=digest(body);need(await bounded(signal=>verifyTerminal(structuredClone(body),{signal}))===true);
   return tx(()=>{need(clock()<body.validUntilMs);const row=findAttempt.get(body.attemptId);need(row&&row.actor===body.actor&&row.group_id===body.groupRequest&&row.request_id===body.requestId&&row.claim_nonce===body.claimNonce&&row.scope_sha===body.scopeSha&&row.session_sha===body.sessionSha256&&row.consent_sha===body.consentSha256&&body.observedAtMs>=row.created_ms);
    if(row.disposition){need(row.outcome_digest===outcomeDigest);return statusOnly()}need(addOutcome.run(row.attempt_id,body.disposition,body.evidenceSha256,outcomeDigest,body.observedAtMs).changes===1);return statusOnly()})},
  close(){if(!closed){closed=true;db.close()}}
 });
}
