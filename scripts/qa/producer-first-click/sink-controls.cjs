'use strict';
// Exact extracted synthetic fixture gates only; local EventEmitter and fabricated values.
const assert=require('node:assert/strict'),fs=require('node:fs'),{EventEmitter}=require('node:events');
const [base,held,corrected]=JSON.parse(fs.readFileSync(0,'utf8'));
const marker='JOINED_DIAG_STAGE ',ready=marker+'PRODUCER_ORDERS_FIRST_WIDTH_CLICK_OBSERVER_READY';
const rejected=marker+'PRODUCER_GATE_TRIGGER_REJECTED',captured=marker+'PRODUCER_GATE_PERMISSION_CAPTURED_BODY_OR_DECODE';
function factory(src){const begin=src.indexOf('function observeNewRequests('),end=src.indexOf("      if(secondWidthDiagnostic==='reload')console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_CONSENT_VERIFIED');",begin);assert.ok(begin>=0&&end>begin);return new Function('page','cat','assert','console','setTimeout','clearTimeout',src.slice(begin,end)+'\n gate.assertClean(); } finally {gate.close();} }; return verify;')}
const origin='http://127.0.0.1:18000'; // only a string; no network.
const req=(p)=>({method:()=> 'POST',url:()=>origin+'/api/gramsetu/ops/private/'+(p?'read_my_city_commercial_catalogue_permissions':'list_my_city_commercial_catalogue_work'),postDataJSON:()=>p?{p_draft:'SYNTHETIC'}:{p_limit:30}});
const payload=p=>p?{draft_id:'SYNTHETIC',can_producer_confirm:true}:[{draft_id:'SYNTHETIC',producer_confirmed:true}];
const unexpected=[];process.on('unhandledRejection',e=>unexpected.push(e)); // observer promises are already guarded; confirm no new unhandled rejections.
async function run(src,scenario,phase='click'){
 const page=new EventEmitter();page.url=()=>origin;let triggers=0,cleared=0,attempts=0;const logs=[];const sinkError=Error('fabricated diagnostic sink failure'),original=Error('fabricated original failure');
 const target=scenario==='ready'?ready:scenario==='trigger'?rejected:captured;
 const verify=factory(src)(page,{draft:'SYNTHETIC'},assert,{error:s=>{logs.push(s);if(s===target){attempts++;throw sinkError}}},(fn,ms)=>{assert.equal(ms,30000);return 17},h=>{assert.equal(h,17);cleared++});
 let failure=null;try{await verify(async()=>{triggers++;if(scenario==='trigger')throw original;for(const p of [true,false]){const r=req(p);page.emit('request',r);page.emit('response',{request:()=>r,ok:()=>true,text:async()=>{if(p&&scenario==='body')throw original;return JSON.stringify({value:payload(p)})}})}},phase==='reload',phase==='click')}catch(e){failure=e;}
 await new Promise(r=>setImmediate(r));
 assert.equal(cleared,1);assert.equal(page.listenerCount('request')+page.listenerCount('response')+page.listenerCount('requestfailed'),0);assert.equal(attempts,1);
 assert.ok(logs.every(x=>typeof x==='string'&&x.startsWith(marker)&&!x.includes('fabricated')));
 return {failure,original,sinkError,triggers};
}
(async()=>{
 let r=await run(held,'ready');assert.equal(r.triggers,0);assert.equal(r.failure,r.sinkError);
 r=await run(held,'trigger');assert.equal(r.triggers,1);assert.equal(r.failure,r.sinkError);
 r=await run(held,'body');assert.equal(r.triggers,1);assert.equal(r.failure,r.sinkError);
 const heldUnobs=unexpected.length;assert.equal(heldUnobs,0);
 r=await run(corrected,'ready');assert.equal(r.triggers,1);assert.equal(r.failure,null);
 r=await run(corrected,'trigger');assert.equal(r.triggers,1);assert.equal(r.failure,r.original);
 r=await run(corrected,'body');assert.equal(r.triggers,1);assert.equal(r.failure,r.original);
 assert.equal(unexpected.length,heldUnobs);
 // Older reload behavior intentionally unchanged, including diagnostic sink exceptions.
 for(const k of ['trigger','body']){const a=await run(base,k,'reload'),b=await run(corrected,k,'reload');assert.equal(a.failure,a.sinkError);assert.equal(b.failure,b.sinkError);assert.equal(a.triggers,b.triggers)}
 console.log('PASS held baseline 3 exact sink failure reproductions; corrected 3 preserve trigger/original identity/cleanup and add no unhandled rejection; 2 older reload comparisons unchanged');
})().catch(()=>{console.error('SINK_CONTROL_FAILED');process.exitCode=1});
