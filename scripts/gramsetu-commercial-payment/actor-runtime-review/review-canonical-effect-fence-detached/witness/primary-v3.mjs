import {DatabaseSync} from 'node:sqlite';import {randomBytes} from 'node:crypto';
import {need,digest,H,N} from './broker-contract.mjs';import {D,roles,seal,same,delta,controlDelta} from './state-v3.mjs';
const id=()=>randomBytes(24).toString('hex');
export function createLocalWitnessedPrimaryV3({enabled=false,local=false,databasePath,clients,serviceId,scopeId,initialLease,clock=Date.now,cap=20000,rate=500}={}){
 need(enabled&&local===true&&H.test(scopeId)&&N.test(initialLease)&&roles.every(r=>clients?.[r]?.caller===r));
 const db=new DatabaseSync(databasePath);db.exec('PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA busy_timeout=250;CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS pending(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS lease(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL)');let startupApproved=!db.prepare('SELECT 1 FROM lease').get();db.prepare('INSERT OR IGNORE INTO lease VALUES(1,?)').run(JSON.stringify({epoch:1,lease:initialLease}));
 const row=t=>{const x=db.prepare('SELECT body FROM '+t+' WHERE id=1').get();return x?JSON.parse(x.body):null};
 const snapshot=()=>{const s=row('state');return s?seal(s):null};
 const pending=()=>row('pending');
 const localLease=()=>row('lease');const matchLease=r=>same({epoch:r.epoch,lease:r.lease},localLease());
 const current=async()=>{need(startupApproved&&!pending());const s=snapshot(),r=await clients.broker.current();need(r.status==='CURRENT'&&r.active===null&&matchLease(r)&&same(r.seal,s));return s};
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const x=f();db.exec('COMMIT');return x}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}};
 const put=s=>db.prepare('INSERT INTO state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(JSON.stringify(s));
 let inflight=false;
 const guarded=async f=>{need(!inflight);inflight=true;try{return await f()}finally{inflight=false}};
 const finalize=async(p,r)=>{
  need(r.transitionId===p.command.transitionId&&r.transitionSha256===digest(p.command)&&['COMMITTED','CANCELLED'].includes(r.status));
  const expected=r.status==='COMMITTED'?p.command.after:p.command.before;
  need(r.status==='COMMITTED'?same(r.seal,expected):r.seal===null);
  const observed=await clients.broker.current();need(observed.status==='CURRENT'&&observed.active===null&&matchLease(observed)&&same(observed.seal,expected));
  tx(()=>{need(same(pending(),p));const local=snapshot();if(r.status==='COMMITTED'){need(same(local,p.command.before)||same(local,expected));if(!same(local,expected))put(p.next)}else need(same(local,p.command.before))});
  // Keep the durable pending row even after local commit until a fresh signed
  // current response matches. Reconciliation handles both local phases.
  const check=await clients.broker.current();need(check.status==='CURRENT'&&check.active===null&&matchLease(check)&&same(check.seal,expected));
  tx(()=>{need(same(pending(),p)&&same(snapshot(),expected));db.prepare('DELETE FROM pending WHERE id=1').run()});
  return {status:r.status,seal:expected,transitionId:p.command.transitionId,transitionSha256:digest(p.command)}
 };
 const unknown=p=>Object.assign(Error('GS_PRIMARY_PENDING_TERMINAL_RECONCILIATION_REQUIRED'),{transitionId:p.command.transitionId,transitionSha256:digest(p.command)});
 const run=(caller,operation,signaturesFor)=>guarded(async()=>{
  const before=await current(),s=row('state');need(roles.includes(caller));
  const next=signaturesFor?controlDelta(s,operation,cap):delta(s,caller,operation,clock(),cap,rate),after=seal(next),transitionId=id();
  const l=localLease();const command={transitionId,before,after,operation,...l,signatures:signaturesFor?signaturesFor({serviceId,scopeId,transitionId,before,after,operation,...l}):null};
  const p={caller,command,next};tx(()=>{need(!pending()&&same(snapshot(),before));db.prepare('INSERT INTO pending VALUES(1,?)').run(JSON.stringify(p))});
  try{const registered=await clients[caller].register(command);need(registered.status==='REGISTERED'&&registered.transitionId===transitionId&&registered.transitionSha256===digest(command));return await finalize(p,await clients[caller].execute(command))}catch{throw unknown(p)}
 });
 const reconcile=()=>guarded(async()=>{
  const p=pending();need(p);const c=clients[p.caller],h=digest(p.command);
  try{let r=await c.readback(p.command.transitionId,h);if(['NOT_FOUND_NONTERMINAL','REGISTERED'].includes(r.status))r=await c.cancel(p.command.transitionId,h,p.command.epoch,p.command.lease);return await finalize(p,r)}catch{throw unknown(p)}
 });
 const adopt=(proofId,proofSha256)=>guarded(async()=>{
  const receipt=await clients.broker.readCutoff(proofId,proofSha256),r=await clients.broker.current(),l=localLease(),p=pending();
  need(receipt.status==='CUTOFF'&&receipt.proofId===proofId&&receipt.proofSha256===proofSha256&&same({epoch:receipt.before.epoch,lease:receipt.before.lease},l)&&receipt.after.epoch===l.epoch+1&&same(r,receipt.after)&&r.active===null&&same(snapshot(),r.seal));
  // Pending may be absent in a pre-registration backup. If it exists, only the exact drained or terminal-cancelled command is discardable.
  if(p){const x=await clients[p.caller].readback(p.command.transitionId,digest(p.command));need(x.status==='CANCELLED'&&x.transitionId===p.command.transitionId&&x.transitionSha256===digest(p.command)&&same(snapshot(),p.command.before))}
  tx(()=>{need(same(localLease(),l)&&same(pending(),p)&&same(snapshot(),r.seal));db.prepare('UPDATE lease SET body=? WHERE id=1').run(JSON.stringify({epoch:r.epoch,lease:r.lease}));if(p)db.prepare('DELETE FROM pending WHERE id=1').run()});startupApproved=true;return current()
 });
 return Object.freeze({snapshot,adopt,pending:()=>{const p=pending();return p?{transitionId:p.command.transitionId,transitionSha256:digest(p.command)}:null},assertCurrent:current,control:(o,s)=>run('broker',o,s),mutate:(caller,o)=>run(caller,o),reconcile,close:()=>db.close()})
}
