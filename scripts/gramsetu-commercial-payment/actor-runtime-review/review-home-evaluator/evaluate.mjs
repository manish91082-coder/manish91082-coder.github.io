// Local IPC harness only: real canonical DB transaction is driven by reviewed Python fixture.
// No HTTP listener, issuer token, stable signing secret, DB grant or deployable host.
import {createInterface} from 'node:readline';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createHomeStatusHandler,homeStatusApprovalMessage} from '../review-home-ui/home-status-server.mjs';
const lines=createInterface({input:process.stdin,terminal:false})[Symbol.asyncIterator]();
const read=async()=>{const x=await lines.next();if(x.done)throw Error('fixture ended');return JSON.parse(x.value);};
const write=x=>process.stdout.write(JSON.stringify(x)+'\n');
const cfg=await read(),digest=x=>createHash('sha256').update(x).digest('hex');
const role=cfg.role,scope0={...cfg.actual,mode:'test',actor:cfg.actor,session:cfg.session,generation:cfg.generation,order:cfg.order,role,issuedAtMs:Date.now()-10,expiresAtMs:Date.now()+60000};
assert.deepEqual(Object.keys(cfg).sort(),['actor','actual','generation','order','otherOrder','role','session','signerIds','status'].sort());assert.equal(cfg.signerIds.length,2);assert.notEqual(...cfg.signerIds);
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519');
const keys={TECH:tech.publicKey.export({type:'spki',format:'pem'}),OPS:ops.publicKey.export({type:'spki',format:'pem'})};
const approvals=s=>({TECH:sign(null,homeStatusApprovalMessage(s),tech.privateKey).toString('base64'),OPS:sign(null,homeStatusApprovalMessage(s),ops.privateKey).toString('base64')});
async function callback(op,args){write({op,args});const res=await read();assert.equal(res.op,op);return res.data;}
const req=()=>new Request(cfg.actual.origin+'/api/gramsetu/home-status/read',{method:'POST',body:'{}',headers:{Origin:cfg.actual.origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'}});
const normal={actor:cfg.actor,session:cfg.session,generation:cfg.generation,role,revoked:false};
async function scenario(name,{scope=scope0,pre={},post={},expiry=false}={}){
 let n=0,reads=0,clock=scope.issuedAtMs+10;
 const handler=createHomeStatusHandler({scope,approvals:approvals(scope),keys,actual:cfg.actual,clock:()=>clock,
  authenticate:async()=>{const stage=++n===1?'pre':'post';return callback('auth',{stage,role:scope.role,actor:scope.actor,session:scope.session,generation:scope.generation,view:{...normal,...(stage==='pre'?pre:post)}});},
  readCanonical:async a=>{reads++;const data=await callback('canonical',{actor:a.actor,role:a.role,order:a.order,session:a.session,generation:a.generation});if(expiry)clock=scope.expiresAtMs;return data;}});
 const response=await handler(req()),data=await response.json();if(name==='assigned'){
  assert.equal(response.status,200);assert.deepEqual(Object.keys(data).sort(),['asOf','readOnly','role','scope','status','testOnly'].sort());assert.equal(data.status,cfg.status);assert.equal(data.role,role);assert.equal(data.scope,'ONE_ASSIGNED_HOME_ORDER');assert.equal(reads,1);assert.equal(n,2);
 }else{assert.equal(response.status,403,name);assert.deepEqual(data,{error:'GS_HOME_READ_CLOSED'});if(name.startsWith('pre'))assert.equal(reads,0);}
 write({op:'result',args:{name,status:response.status,reads,authChecks:n}});
}
await scenario('assigned');
if(cfg.status==='FAILED_HELD'){
 await scenario('wrong_assignment',{scope:{...scope0,order:cfg.otherOrder}});
 await scenario('wrong_role',{scope:{...scope0,role:role==='BUYER'?'SELLER':'BUYER'},pre:{role:role==='BUYER'?'SELLER':'BUYER'},post:{role:role==='BUYER'?'SELLER':'BUYER'}});
 await scenario('pre_generation',{pre:{generation:cfg.generation+1}});
 await scenario('post_generation',{post:{generation:cfg.generation+1}});
 await scenario('pre_revocation',{pre:{revoked:true}});
 await scenario('post_revocation',{post:{revoked:true}});
 await scenario('pre_session',{pre:{session:cfg.otherOrder}});
 await scenario('post_session',{post:{session:cfg.otherOrder}});
 await scenario('post_expiry',{expiry:true});
}
write({op:'done'});process.exit(0);
