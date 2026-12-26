import {createInterface} from 'node:readline';import assert from 'node:assert/strict';
import {createProtectedTestCore} from './core-test-assembly.mjs';
const input=createInterface({input:process.stdin})[Symbol.asyncIterator](),next=async()=>JSON.parse((await input.next()).value),send=x=>process.stdout.write(JSON.stringify(x)+'\n');
const c=await next();let active=true,opened=0,sessionReads=0,revoked=false;
const query=async(sql,args=[])=>{send({kind:'sql',sql,args});const r=await next();if(r.error)throw Object.assign(Error('SQL denied'),{code:r.error});return {rows:r.value===null&&sql!=='SELECT gramsetu_actor_runtime.confirm_actor() AS value'&&!sql.startsWith('SELECT')?[]:[{value:r.value}]};};
const session=async()=>({userId:c.actor,sessionId:'fixture-'+c.actor+(c.rotate&&++sessionReads>1?'-changed':''),expiresAtMs:Date.now()+60000});
const cfg={enabled:true,profile:c.profile,profileSha:c.profileSha,proofKeys:Object.fromEntries(Object.entries(c.keys).map(([k,v])=>[k,Buffer.from(v,'hex')])),connect:async lane=>{assert.equal(lane,c.lane);opened++;return {query,dispose:async()=>{if(active){active=false;send({kind:'dispose'});await next()}}}},hostScope:{sourceSha:c.profile.source_sha,origin:c.profile.origin,deploymentId:c.profile.deployment_id,archiveSha256:c.profile.archive_sha256,profileSha:c.profileSha},hostAdmission:{enabled:true,admit:async()=>true,verify:async()=>!revoked},currentSession:session,limitGlobal:async()=>true,limitActor:async()=>true};
const request=(name,args,actor=c.actor)=>new Request(c.profile.origin+'/api/gramsetu/rpc/private/'+name,{method:'POST',headers:{origin:c.profile.origin,'content-type':'application/json','sec-fetch-site':'same-origin','x-gramsetu-expected-actor':actor},body:JSON.stringify(args)});
const handler=createProtectedTestCore(cfg);
try{
 assert.equal((await createProtectedTestCore()(request(c.name,c.args))).status,503);
 assert.equal((await handler(request('list_my_city_commercial_pickup_slots',{}))).status,403);
 assert.equal((await handler(request('request_my_city_commercial_return',{}))).status,403);
 assert.equal((await handler(request(c.name,c.args,'00000000-0000-0000-0000-000000000000'))).status,401);assert.equal(opened,0);
 if(c.rotate)sessionReads=0;
 const response=await handler(request(c.name,c.args)),body=await response.json();assert.equal(response.status,c.rotate?503:200);
 assert.equal(opened,1);send({kind:'result',value:body.value,status:response.status});
}catch{send({kind:'failure'});process.exitCode=1}
