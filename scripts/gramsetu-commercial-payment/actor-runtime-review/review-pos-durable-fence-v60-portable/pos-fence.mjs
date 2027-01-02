/** Exact local TEST POS issuer operation. Durable store primitive derived from
 * independent reviewed mixed issuer fence; no mixed scope, provider, generic SQL or live gate. */
import{DatabaseSync}from'node:sqlite';
import{createHash,createPublicKey,verify,randomUUID}from'node:crypto';
import{openSync,closeSync,lstatSync,realpathSync,existsSync,writeFileSync,readFileSync,fsyncSync}from'node:fs';
import{dirname,isAbsolute}from'node:path';
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[a-f0-9]{64}$/,S=/^[a-f0-9]{40}$/;
const need=x=>{if(!x)throw Error('GS_POS_FENCE_CLOSED')},exact=(o,k)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const canonical=x=>x===null||['string','boolean'].includes(typeof x)||Number.isSafeInteger(x)?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&Object.getPrototypeOf(x)===Object.prototype?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':(()=>{throw Error('GS_POS_FENCE_SHAPE')})();
export const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');
const sha=x=>createHash('sha256').update(x).digest('hex');
const key=x=>{const k=createPublicKey(x);need(k.asymmetricKeyType==='ed25519');return k};
function privateDb(path,initialize,identity){
 need(typeof path==='string'&&isAbsolute(path)&&path===dirname(path)+'/fence.sqlite'&&/^\/tmp\/gs-pos-fence-[a-zA-Z0-9]+$/.test(dirname(path)));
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

const fields=['version','mode','operation','sourceSha','archiveSha256','routeManifestSha256','uiReviewSha256','nativeReviewSha256','origin','database','actor','allotmentId','packetId','packetSha256','closeId','evidenceSha256','allocated','recorded','counted','storeId','validFromMs','validUntilMs'];
const domain='GS-POS-ISSUER-FENCE-REVIEW-v1';
const bounded=async(fn,ms=2000)=>{let timer;const a=new AbortController();try{return await Promise.race([Promise.resolve().then(()=>fn(a.signal)),new Promise((_,reject)=>{timer=setTimeout(()=>{a.abort();reject(Error('GS_POS_FENCE_CLOSED'))},ms)})])}finally{clearTimeout(timer)}};
const status=()=>Object.freeze({dispatchAllowed:false,retryAllowed:false,status:'STATUS_ONLY'});
export function createPosIssuerFence({enabled=false,localTest=false,databasePath,initialize=false,review,reviewPublicKeys,reviewSignatures,verifyCurrent,clock=Date.now}={}){
 if(enabled!==true||localTest!==true)return null;
 need(exact(review,fields)&&review.version==='GS_POS_ISSUER_FENCE_REVIEW_V1'&&review.mode==='test'&&review.operation==='CLOSE'&&review.origin==='https://gs-pos-reviewed.invalid'&&S.test(review.sourceSha)&&['archiveSha256','routeManifestSha256','uiReviewSha256','nativeReviewSha256','packetSha256','evidenceSha256'].every(k=>H.test(review[k]))&&['actor','allotmentId','packetId','closeId','storeId'].every(k=>U.test(review[k]))&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(review.database)&&['allocated','recorded','counted'].every(k=>Number.isSafeInteger(review[k])&&review[k]>=0)&&review.allocated===review.recorded+review.counted&&review.allocated>0&&Number.isSafeInteger(review.validFromMs)&&Number.isSafeInteger(review.validUntilMs)&&review.validFromMs<=clock()&&clock()<review.validUntilMs&&review.validUntilMs-review.validFromMs<=300000&&typeof verifyCurrent==='function');
 need(exact(reviewPublicKeys,['tech','operations'])&&exact(reviewSignatures,['tech','operations']));
 const tech=key(reviewPublicKeys.tech),ops=key(reviewPublicKeys.operations),der=k=>k.export({format:'der',type:'spki'});need(!der(tech).equals(der(ops)));
 const message=Buffer.from(domain+'|'+digest(review));
 for(const [k,v]of [[tech,reviewSignatures.tech],[ops,reviewSignatures.operations]])need(typeof v==='string'&&/^[a-f0-9]{128}$/.test(v)&&verify(null,message,k,Buffer.from(v,'hex')));
 review=Object.freeze(structuredClone(review));const reviewSha=digest(review);
 // Never rotate store identity when review expires, reauthenticates or packet
 // changes. Scope denial occurs at review/claim; same store always remembers
 // prior allotment closure attempts. Separate store namespace from MIXED.
 const identity=digest({namespace:'POS_CLOSE_V1',sourceSha:review.sourceSha,archiveSha256:review.archiveSha256,origin:review.origin,database:review.database,storeId:review.storeId,techKeySha:sha(der(tech)),opsKeySha:sha(der(ops))});
 const db=privateDb(databasePath,initialize,identity);let closed=false;
 try{
  if(initialize){db.exec("BEGIN IMMEDIATE; CREATE TABLE meta(id TEXT PRIMARY KEY,identity TEXT NOT NULL) STRICT; CREATE TABLE attempts(allotment_id TEXT PRIMARY KEY,packet_id TEXT UNIQUE NOT NULL,actor TEXT NOT NULL,session_sha TEXT NOT NULL,review_sha TEXT NOT NULL,packet_sha TEXT NOT NULL,evidence_sha TEXT NOT NULL,consent_sha TEXT NOT NULL,native_nonce TEXT UNIQUE NOT NULL,created_ms INTEGER NOT NULL) STRICT; CREATE TRIGGER attempts_no_edit BEFORE UPDATE ON attempts BEGIN SELECT RAISE(ABORT,'immutable'); END; CREATE TRIGGER attempts_no_delete BEFORE DELETE ON attempts BEGIN SELECT RAISE(ABORT,'immutable'); END;");db.prepare('INSERT INTO meta VALUES(?,?)').run(review.storeId,identity);db.exec('COMMIT');}
  const meta=db.prepare('SELECT id,identity FROM meta').all();need(meta.length===1&&meta[0].id===review.storeId&&meta[0].identity===identity);
 }catch(e){try{db.exec('ROLLBACK')}catch{}db.close();throw Error('GS_POS_FENCE_CLOSED')}
 const current=()=>need(!closed&&Number.isSafeInteger(clock())&&review.validFromMs<=clock()&&clock()<review.validUntilMs);
 const find=db.prepare('SELECT allotment_id FROM attempts WHERE allotment_id=?');
 const tx=fn=>{current();db.exec('BEGIN IMMEDIATE');try{const v=fn();current();db.exec('COMMIT');return v}catch(e){try{db.exec('ROLLBACK')}catch{}throw Error('GS_POS_FENCE_CLOSED')}};
 const validate=s=>{current();need(exact(s,['actor','sid'])&&s.actor===review.actor&&H.test(s.sid));};
 return Object.freeze({
  matches(a){return a&&a.sourceSha===review.sourceSha&&a.routeManifestSha256===review.routeManifestSha256&&a.reviewSha256===review.uiReviewSha256&&a.origin===review.origin&&a.ops===review.actor&&a.allotmentId===review.allotmentId&&a.packetId===review.packetId&&a.validUntilMs===review.validUntilMs;},
  attempted(s){validate(s);return tx(()=>Boolean(find.get(review.allotmentId)))},
  async claim(s,args){
   validate(s);need(exact(args,['packetId','confirmed'])&&args.packetId===review.packetId&&args.confirmed===true);
   s=structuredClone(s);args=structuredClone(args);
   if(tx(()=>Boolean(find.get(review.allotmentId))))return status();
   need(await bounded(signal=>verifyCurrent({review:structuredClone(review),session:structuredClone(s),args:structuredClone(args)},{signal}))===true);
   validate(s);return tx(()=>{if(find.get(review.allotmentId))return status();const nativeNonce=randomUUID();
    need(db.prepare('INSERT INTO attempts VALUES(?,?,?,?,?,?,?,?,?,?)').run(review.allotmentId,review.packetId,s.actor,s.sid,reviewSha,review.packetSha256,review.evidenceSha256,digest(args),nativeNonce,clock()).changes===1);
    return Object.freeze({dispatchAllowed:true,retryAllowed:false,status:'CLAIMED_UNKNOWN',nativeNonce})});
  },
  close(){if(!closed){closed=true;db.close()}}
 });
}
