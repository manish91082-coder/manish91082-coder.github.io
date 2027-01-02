/** LOCAL synthetic gate only; independent process, epoch-specific public keys. */
import {DatabaseSync} from 'node:sqlite';
import {verify,createPublicKey,createPrivateKey,sign} from 'node:crypto';
import {createLocalAuthorityV3} from './witness/authority-v3.mjs';
import {digest,exact,dual,publicKeys,base64,need,H,N} from './witness/broker-contract.mjs';
import {digest as identityHash} from './canonical/contract.mjs';
import {seal,same} from './witness/state-v3.mjs';
let authority,db,keys,canonicalFile,highwaterFile,ackDb,ackKey,id,clock;
process.on('message',m=>{
 if(m.initialize){const {clockMs,epochBinding,canonicalPath,highwaterPath,ackPath,ackPrivateKey,canonicalIdentity,...config}=m.initialize;
  const {binding,signatures}=epochBinding;
  need(exact(binding,['serviceId','scopeId','epochs'])&&binding.serviceId===config.serviceId&&binding.scopeId===config.scopeId&&exact(binding.epochs,['1','2'])&&[1,2].every(e=>exact(binding.epochs[e],['broker','tech','operations'])));
  dual(publicKeys(config.reviewPublicKeys),signatures,'GS-LOCAL-EPOCH-WORKLOAD-BINDING-v1',binding);
  keys=Object.fromEntries([1,2].map(e=>[e,Object.fromEntries(Object.entries(binding.epochs[e]).map(([r,p])=>[r,createPublicKey(p)]))]));
  need(Object.values(keys).flatMap(x=>Object.values(x)).every(k=>k.asymmetricKeyType==='ed25519'));
  need(new Set(Object.values(keys).flatMap(x=>Object.values(x)).map(k=>digest(k.export({type:'spki',format:'pem'}).toString()))).size===6);
  authority=createLocalAuthorityV3({...config,clock:()=>clockMs});db=new DatabaseSync(config.databasePath,{readOnly:true});canonicalFile=canonicalPath;highwaterFile=highwaterPath;ackDb=new DatabaseSync(ackPath);ackDb.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS ack(effect_id TEXT PRIMARY KEY,body TEXT NOT NULL);CREATE TRIGGER IF NOT EXISTS ack_no_update BEFORE UPDATE ON ack BEGIN SELECT RAISE(ABORT,'immutable ack'); END;CREATE TRIGGER IF NOT EXISTS ack_no_delete BEFORE DELETE ON ack BEGIN SELECT RAISE(ABORT,'immutable ack'); END;`);ackKey=createPrivateKey(ackPrivateKey);need(ackKey.asymmetricKeyType==='ed25519'&&![config.brokerPublicKey,...Object.values(config.signerPublicKeys),...Object.values(config.reviewPublicKeys),createPublicKey(config.authorityPrivateKey).export({type:'spki',format:'pem'}).toString(),...Object.values(binding.epochs).flatMap(x=>Object.values(x))].some(x=>createPublicKey(x).export({type:'spki',format:'der'}).equals(createPublicKey(ackKey).export({type:'spki',format:'der'})))&&canonicalIdentity.sourceSha==='32eb5ea742fea20f67d64b7e671113a88f49d222'&&canonicalIdentity.deploymentId.startsWith('dpl_LOCAL'));id=identityHash(canonicalIdentity);clock=()=>clockMs;process.send({ready:true});return
 }
 try{
  if(m.finalize){
   const q=m.finalize,cur=db.prepare('SELECT epoch,value FROM lease WHERE id=1').get();
   need(exact(q,['epoch','caller','requestId','action','command','nonce'])&&q.caller==='broker'&&N.test(q.requestId)&&N.test(q.nonce)&&q.epoch===cur.epoch&&['ACK','READ_ACK'].includes(q.action)&&keys[q.epoch]?.broker&&verify(null,Buffer.from('GS-LOCAL-FINAL-ACK-REQUEST-v1|'+digest(q)),keys[q.epoch].broker,base64(m.signature,64)));
   const c=q.command,o=c.operation,h=digest(c);need(c.epoch===cur.epoch&&c.lease===cur.value&&N.test(c.transitionId)&&c.signatures===null&&o.kind==='PREPARE'&&o.purpose==='ENROLLMENT'&&o.nonceSha256===digest(q.nonce)&&H.test(o.grantSha256)&&clock()<o.expiresAtMs);
   const t=db.prepare('SELECT * FROM terminals WHERE id=?').get(c.transitionId),state=JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body);
   need(t&&t.caller==='broker'&&t.status==='COMMITTED'&&t.request_digest===h&&same(JSON.parse(t.seal),c.after)&&same(seal(state),c.after)&&!db.prepare('SELECT 1 FROM intent').get());
   // All exact actual canonical rows are checked by the independent worker, not supplied by caller.
   const canonical=new DatabaseSync(canonicalFile,{readOnly:true}),highwater=new DatabaseSync(highwaterFile,{readOnly:true});try{canonical.exec('BEGIN');const e=canonical.prepare('SELECT * FROM witnessed_test_grant_effect WHERE id=? AND effect_id=?').get(id,c.transitionId),g=canonical.prepare('SELECT nonce FROM grant_use WHERE id=? AND grant_hash=?').get(id,o.grantSha256),n=canonical.prepare('SELECT kind,revision,expires,body_digest FROM nonce WHERE id=? AND nonce=?').get(id,q.nonce),a=canonical.prepare('SELECT revision,enabled,expires FROM admission WHERE id=?').get(id);
   need(e&&e.epoch===cur.epoch&&e.lease_sha256===digest(cur.value)&&e.command_sha256===h&&same(JSON.parse(e.command_json),c)&&e.nonce===q.nonce&&e.input_sha256===o.inputSha256&&e.receipt_sha256===o.receiptSha256&&e.grant_sha256===o.grantSha256&&g?.nonce===q.nonce&&n?.kind==='ENROLLMENT'&&n.body_digest===o.receiptSha256&&n.expires>clock()&&a?.enabled===1&&a.revision===n.revision&&a.revision===highwater.prepare('SELECT revision FROM highwater WHERE id=?').get(id)?.revision&&a.expires>clock());canonical.exec('COMMIT')}finally{canonical.close();highwater.close()}
   const body={status:'ACKNOWLEDGED',effectId:c.transitionId,commandSha256:h,epoch:cur.epoch,receiptSha256:o.receiptSha256};
   ackDb.exec('BEGIN IMMEDIATE');try{const existing=ackDb.prepare('SELECT body FROM ack WHERE effect_id=?').get(c.transitionId);if(existing)need(same(JSON.parse(existing.body),body));else{need(q.action==='ACK'&&ackDb.prepare('SELECT count(*) AS n FROM ack').get().n<20000);ackDb.prepare('INSERT INTO ack VALUES(?,?)').run(c.transitionId,JSON.stringify(body))}ackDb.exec('COMMIT')}catch(err){ackDb.exec('ROLLBACK');throw err}
   const proof={requestSha256:digest(q),...body},signature=sign(null,Buffer.from('GS-LOCAL-FINAL-ACK-REPLY-v1|'+digest(proof)),ackKey).toString('base64url');if(!m.drop)process.send({id:m.id,value:{proof,signature}});return
  }
  const {epoch,caller,envelopeSha256}=m.proof;const current=db.prepare('SELECT epoch FROM lease WHERE id=1').get();
  need(exact(m.proof,['epoch','caller','envelopeSha256'])&&current.epoch===epoch&&caller===m.envelope.request.caller&&digest(m.envelope)===envelopeSha256&&keys[epoch]?.[caller]);
  need(verify(null,Buffer.from('GS-LOCAL-EPOCH-WORKLOAD-REQUEST-v1|'+digest(m.proof)),keys[epoch][caller],base64(m.signature,64)));
  const x=authority.handle(m.envelope);if(!m.drop)process.send({id:m.id,value:x})
 }catch{process.send({id:m.id,denied:true})}
});
