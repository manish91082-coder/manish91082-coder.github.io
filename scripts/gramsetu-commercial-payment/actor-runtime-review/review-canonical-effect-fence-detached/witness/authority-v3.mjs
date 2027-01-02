import {DatabaseSync} from 'node:sqlite';
import {createPublicKey,createPrivateKey,sign,verify,randomBytes} from 'node:crypto';
import {lstatSync,realpathSync,openSync,closeSync} from 'node:fs';
import {dirname,isAbsolute} from 'node:path';
import {need,exact,H,N,digest,publicKeys,dual,base64} from './broker-contract.mjs';
import {D,roles,seal,same,delta,controlDelta} from './state-v3.mjs';
const checkId=x=>typeof x==='string'&&/^gs-local-[a-z0-9-]{4,64}$/.test(x);
const key=x=>{const k=createPublicKey(x);need(k.asymmetricKeyType==='ed25519');return k};
const kd=k=>digest(k.export({format:'pem',type:'spki'}).toString());
function privateDb(path){need(isAbsolute(path)&&realpathSync(dirname(path))===dirname(path));const d=lstatSync(dirname(path));need(d.isDirectory()&&d.uid===process.getuid()&&(d.mode&0o077)===0);try{const f=openSync(path,'wx',0o600);closeSync(f)}catch(e){if(e.code!=='EEXIST')throw e}for(const p of [path,path+'-wal',path+'-shm',path+'-journal']){try{const v=lstatSync(p);need(v.isFile()&&!v.isSymbolicLink()&&v.nlink===1&&v.uid===process.getuid()&&(v.mode&0o077)===0&&realpathSync(p)===p)}catch(e){if(p===path||e.code!=='ENOENT')throw e}}return new DatabaseSync(path)}
export function createLocalAuthorityV3({enabled=false,local=false,databasePath,serviceId,scopeId,brokerPublicKey,signerPublicKeys,authorityPrivateKey,reviewPublicKeys,initialLease,clock=Date.now,cap=20000,rate=500}={}){
 need(enabled&&local===true&&checkId(serviceId)&&H.test(scopeId)&&N.test(initialLease)&&typeof clock==='function'&&Number.isSafeInteger(cap)&&cap>=1&&cap<=20000&&Number.isSafeInteger(rate)&&rate>=1&&rate<=500);
 const b=key(brokerPublicKey),signers=publicKeys(signerPublicKeys),reviews=publicKeys(reviewPublicKeys),a=createPrivateKey(authorityPrivateKey),ap=createPublicKey(a);need(a.asymmetricKeyType==='ed25519'&&new Set([b,signers.tech,signers.operations,reviews.tech,reviews.operations,ap].map(kd)).size===6);
 const db=privateDb(databasePath);db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA busy_timeout=300;CREATE TABLE IF NOT EXISTS binding(id INTEGER PRIMARY KEY CHECK(id=1),digest TEXT NOT NULL);CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS terminals(id TEXT PRIMARY KEY,caller TEXT NOT NULL,request_digest TEXT NOT NULL,status TEXT NOT NULL,seal TEXT);CREATE TABLE IF NOT EXISTS lease(id INTEGER PRIMARY KEY CHECK(id=1),epoch INTEGER NOT NULL,value TEXT NOT NULL);CREATE TABLE IF NOT EXISTS leases(value TEXT PRIMARY KEY,epoch INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS intent(id INTEGER PRIMARY KEY CHECK(id=1),caller TEXT NOT NULL,command TEXT NOT NULL);CREATE TABLE IF NOT EXISTS cutovers(id TEXT PRIMARY KEY,digest TEXT NOT NULL,result TEXT NOT NULL);`);
 const bind=digest({serviceId,scopeId,cap,rate,initialLease,broker:kd(b),signers:Object.values(signers).map(kd),reviews:Object.values(reviews).map(kd),authority:kd(ap)});
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const r=f();db.exec('COMMIT');return r}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}};
 try{tx(()=>{db.prepare('INSERT OR IGNORE INTO binding VALUES(1,?)').run(bind);need(db.prepare('SELECT digest FROM binding WHERE id=1').get().digest===bind);if(!db.prepare('SELECT 1 FROM lease').get()){db.prepare('INSERT INTO lease VALUES(1,1,?)').run(initialLease);db.prepare('INSERT INTO leases VALUES(?,1)').run(initialLease)}})}catch(e){db.close();throw e}
 const current=()=>{const row=db.prepare('SELECT body FROM state WHERE id=1').get();return row?JSON.parse(row.body):null};
 const put=s=>db.prepare('INSERT INTO state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(JSON.stringify(s));
 const terminal=(id,caller,h,status,s)=>db.prepare('INSERT INTO terminals VALUES(?,?,?,?,?)').run(id,caller,h,status,s?JSON.stringify(s):null);
 const read=(id,caller,h)=>{const r=db.prepare('SELECT * FROM terminals WHERE id=?').get(id);if(!r)return null;need(r.caller===caller&&r.request_digest===h);return {status:r.status,transitionId:id,transitionSha256:h,seal:r.seal?JSON.parse(r.seal):null}};
 const authorize=(r,sig)=>{need(exact(r,['version','serviceId','scopeId','caller','requestId','issuedAtMs','purpose','input'])&&r.version===D&&r.serviceId===serviceId&&r.scopeId===scopeId&&roles.includes(r.caller)&&N.test(r.requestId)&&Number.isSafeInteger(r.issuedAtMs)&&r.issuedAtMs<=clock()&&clock()-r.issuedAtMs<=5000);need(verify(null,Buffer.from(D+'|request|'+digest(r)),r.caller==='broker'?b:signers[r.caller],base64(sig,64)))};
 const lease=()=>{const x=db.prepare('SELECT epoch,value FROM lease WHERE id=1').get();return {epoch:x.epoch,lease:x.value}};
 const active=()=>{const x=db.prepare('SELECT caller,command FROM intent WHERE id=1').get();return x?{caller:x.caller,command:JSON.parse(x.command)}:null};
 const summary=x=>x?{caller:x.caller,transitionId:x.command.transitionId,transitionSha256:digest(x.command)}:null;
 const observation=()=>{const s=current();return {status:'CURRENT',...lease(),active:summary(active()),seal:s?seal(s):null}};
 const checked=(r,i)=>{
  need(exact(i,['transitionId','before','after','operation','signatures','epoch','lease'])&&N.test(i.transitionId)&&same({epoch:i.epoch,lease:i.lease},lease()));
  const s=current();need(same(s?seal(s):null,i.before));let next;
  if(i.signatures!==null){need(r.caller==='broker');dual(reviews,i.signatures,D+'|control',{serviceId,scopeId,transitionId:i.transitionId,before:i.before,after:i.after,operation:i.operation,epoch:i.epoch,lease:i.lease});next=controlDelta(s,i.operation,cap)}
  else next=delta(s,r.caller,i.operation,clock(),cap,rate);
  need(same(seal(next),i.after));return next
 };
 const command=(r,i,execute)=>tx(()=>{
  need(exact(i,['transitionId','before','after','operation','signatures','epoch','lease'])&&N.test(i.transitionId));const h=digest(i),existing=read(i.transitionId,r.caller,h);
  // Terminal history can be read independently, but never reused as current lease authorization.
  need(same({epoch:i.epoch,lease:i.lease},lease()));if(existing)return existing;
  const x=active(),m=summary(x),wanted={caller:r.caller,transitionId:i.transitionId,transitionSha256:h};
  if(execute){need(same(m,wanted));const next=checked(r,i),after=seal(next);put(next);terminal(i.transitionId,r.caller,h,'COMMITTED',after);db.prepare('DELETE FROM intent WHERE id=1').run();return read(i.transitionId,r.caller,h)}
  checked(r,i);if(x)need(same(m,wanted));else db.prepare('INSERT INTO intent VALUES(1,?,?)').run(r.caller,JSON.stringify(i));
  return {status:'REGISTERED',transitionId:i.transitionId,transitionSha256:h,seal:i.before}
 });
 const reconcile=(r,i,cancel)=>tx(()=>{
  need(exact(i,cancel?['transitionId','transitionSha256','epoch','lease']:['transitionId','transitionSha256'])&&N.test(i.transitionId)&&H.test(i.transitionSha256));if(cancel)need(same({epoch:i.epoch,lease:i.lease},lease()));let x=read(i.transitionId,r.caller,i.transitionSha256);if(x)return x;
  const a=active(),m=summary(a),wanted={caller:r.caller,transitionId:i.transitionId,transitionSha256:i.transitionSha256};
  if(!cancel)return {status:same(m,wanted)?'REGISTERED':'NOT_FOUND_NONTERMINAL',transitionId:i.transitionId,transitionSha256:i.transitionSha256,seal:null};
  need(!a||same(m,wanted));need(db.prepare("SELECT count(*) AS n FROM terminals WHERE status='CANCELLED'").get().n<20000);
  terminal(i.transitionId,r.caller,i.transitionSha256,'CANCELLED',null);if(a)db.prepare('DELETE FROM intent WHERE id=1').run();return read(i.transitionId,r.caller,i.transitionSha256)
 });
 const cutoff=(r,i)=>tx(()=>{
  need(r.caller==='broker'&&exact(i,['proofId','before','newLease','signatures'])&&N.test(i.proofId)&&N.test(i.newLease));
  const data={serviceId,scopeId,proofId:i.proofId,before:i.before,newLease:i.newLease};dual(reviews,i.signatures,D+'|cutoff',data);
  const h=digest(data),old=db.prepare('SELECT digest,result FROM cutovers WHERE id=?').get(i.proofId);if(old){need(old.digest===h);return JSON.parse(old.result)}
  const before=observation();need(same(before,i.before)&&before.epoch<20000&&!db.prepare('SELECT 1 FROM leases WHERE value=?').get(i.newLease));
  const a=before.active;if(a){
   // One separately reserved cancellation slot per monotonic cutoff, bounded by 20k epochs.
   terminal(a.transitionId,a.caller,a.transitionSha256,'CANCELLED',null);db.prepare('DELETE FROM intent WHERE id=1').run()
  }
  db.prepare('UPDATE lease SET epoch=epoch+1,value=? WHERE id=1').run(i.newLease);db.prepare('INSERT INTO leases VALUES(?,?)').run(i.newLease,before.epoch+1);
  const result={status:'CUTOFF',proofId:i.proofId,proofSha256:h,before,after:observation(),drained:a};
  db.prepare('INSERT INTO cutovers VALUES(?,?,?)').run(i.proofId,h,JSON.stringify(result));return result
 });
 const readCutoff=(r,i)=>{need(r.caller==='broker'&&exact(i,['proofId','proofSha256'])&&N.test(i.proofId)&&H.test(i.proofSha256));const old=db.prepare('SELECT digest,result FROM cutovers WHERE id=?').get(i.proofId);need(old&&old.digest===i.proofSha256);return JSON.parse(old.result)};
 const handle=({request:r,signature}={})=>{authorize(r,signature);let result;
  if(r.purpose==='CURRENT'){need(exact(r.input,[]));result=observation()}
  else if(r.purpose==='REGISTER'||r.purpose==='EXECUTE')result=command(r,r.input,r.purpose==='EXECUTE');
  else if(r.purpose==='CUTOFF')result=cutoff(r,r.input);else if(r.purpose==='READ_CUTOFF')result=readCutoff(r,r.input);
  else if(r.purpose==='READBACK'||r.purpose==='CANCEL')result=reconcile(r,r.input,r.purpose==='CANCEL');
  else need(false);
  const proof={version:D,serviceId,scopeId,requestSha256:digest(r),issuedAtMs:clock(),expiresAtMs:clock()+5000,result};
  return {proof,signature:sign(null,Buffer.from(D+'|evidence|'+digest(proof)),a).toString('base64url')}
 };
 return Object.freeze({handle,close:()=>db.close()})
}
export function createLocalAuthorityClientV3({enabled=false,local=false,serviceId,scopeId,caller,privateKey,authorityPublicKey,transport,clock=Date.now,deadlineMs=500}={}){
 need(enabled&&local===true&&checkId(serviceId)&&H.test(scopeId)&&roles.includes(caller)&&typeof transport==='function'&&Number.isSafeInteger(deadlineMs)&&deadlineMs>=20&&deadlineMs<=1000);
 const k=createPrivateKey(privateKey),pub=key(authorityPublicKey);need(k.asymmetricKeyType==='ed25519'&&kd(createPublicKey(k))!==kd(pub));
 const call=async(purpose,input)=>{const r={version:D,serviceId,scopeId,caller,requestId:randomBytes(24).toString('hex'),issuedAtMs:clock(),purpose,input},envelope={request:r,signature:sign(null,Buffer.from(D+'|request|'+digest(r)),k).toString('base64url')},ctrl=new AbortController;let timer;
 try{const x=await Promise.race([transport(envelope,ctrl.signal),new Promise((_,rej)=>timer=setTimeout(()=>{ctrl.abort();rej(Error('deadline'))},deadlineMs))]);need(exact(x,['proof','signature'])&&exact(x.proof,['version','serviceId','scopeId','requestSha256','issuedAtMs','expiresAtMs','result'])&&x.proof.version===D&&x.proof.serviceId===serviceId&&x.proof.scopeId===scopeId&&x.proof.requestSha256===digest(r)&&x.proof.issuedAtMs<=clock()&&clock()<x.proof.expiresAtMs&&x.proof.expiresAtMs-x.proof.issuedAtMs<=5000&&verify(null,Buffer.from(D+'|evidence|'+digest(x.proof)),pub,base64(x.signature,64)));return x.proof.result}catch{throw Error('GS_WITNESS_UNAVAILABLE_OR_UNKNOWN')}finally{clearTimeout(timer);ctrl.abort()}};
 return Object.freeze({caller,current:()=>call('CURRENT',{}),register:i=>call('REGISTER',i),execute:i=>call('EXECUTE',i),cutoff:i=>call('CUTOFF',i),readCutoff:(proofId,proofSha256)=>call('READ_CUTOFF',{proofId,proofSha256}),readback:(transitionId,transitionSha256)=>call('READBACK',{transitionId,transitionSha256}),cancel:(transitionId,transitionSha256,epoch,lease)=>call('CANCEL',{transitionId,transitionSha256,epoch,lease})})
}
