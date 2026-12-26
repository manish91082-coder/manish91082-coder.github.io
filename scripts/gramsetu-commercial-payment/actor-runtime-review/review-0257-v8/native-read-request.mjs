import assert from 'node:assert/strict';import {createInterface} from 'node:readline';import {createScopedPickupReads} from './pickup-read-http.mjs';
const input=createInterface({input:process.stdin})[Symbol.asyncIterator](),next=async()=>JSON.parse((await input.next()).value),send=v=>process.stdout.write(JSON.stringify(v)+'\n');
const f=await next();let opened=0,reads=0,disposed=false;
const query=async(sql,args=[])=>{send({kind:'sql',sql,args});const r=await next();if(r.error)throw Object.assign(Error('DENIED'),{code:r.error});return {rows:[{value:r.value}]};};
const req=(op=f.op,args=f.args,actor=f.actor,site='same-origin')=>new Request(f.profile.origin+(op==='SLOTS'?'/api/gramsetu/rpc/private/list_my_city_commercial_pickup_slots':'/api/gramsetu/aftercare/private/list_my_city_commercial_operations_work'),{method:'POST',headers:{origin:f.profile.origin,'sec-fetch-site':site,'content-type':'application/json','x-gramsetu-expected-actor':actor},body:JSON.stringify(args)});
const cfg={enabled:true,profile:f.profile,profileSha:f.profileSha,scope:{profileSha:f.profileSha,sourceSha:f.profile.source_sha,origin:f.profile.origin,deploymentId:f.profile.deployment_id,archiveSha256:f.profile.archive_sha256,pin:'456001'},proofKeys:Object.fromEntries(Object.entries(f.keys).map(([k,v])=>[k,Buffer.from(v,'hex')])),connect:async op=>{assert.equal(op,f.op);opened++;return {query,dispose:async()=>{if(!disposed){disposed=true;send({kind:'dispose'});await next()}}}},hostAdmission:{enabled:true,admit:async()=>true,verify:async()=>true},currentSession:async()=>({userId:f.actor,sessionId:f.session+(f.rotate&&++reads>1?'-rotated':''),expiresAtMs:Date.now()+60000}),limitGlobal:async()=>true,limitActor:async()=>true};
const h=createScopedPickupReads(cfg);
try{
 assert.equal((await createScopedPickupReads()(req())).status,503);assert.equal((await h(req(f.op,f.args,f.actor,'same-site'))).status,403);
 assert.equal((await h(req(f.op,f.args,'00000000-0000-0000-0000-000000000000'))).status,401);
 const bad=f.op==='SLOTS'?{p_scope:'00000000-0000-0000-0000-000000000000'}:{p_operation:'PACK',p_limit:20};assert.equal((await h(req(f.op,bad))).status,400);assert.equal(opened,0);reads=0;
 const response=await h(req()),b=await response.json();assert.equal(response.status,f.expected);send({kind:'result',value:b.value,status:response.status,opened});
}catch{send({kind:'failure'});process.exitCode=1}
