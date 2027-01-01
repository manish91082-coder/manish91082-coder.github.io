'use strict';
// Exercise both synthetic roles on the exact composed browser; no network, sessions, or native data.
const fs=require('node:fs'), assert=require('node:assert/strict'), {EventEmitter}=require('node:events');
const src=fs.readFileSync(0,'utf8');
const begin=src.indexOf('function observeNewRequests(');
const end=src.indexOf("      if(secondWidthDiagnostic==='reload')console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_CONSENT_VERIFIED');",begin);
assert.ok(begin>=0&&end>begin);
const Factory=new Function('page','cat','assert','console','setTimeout','clearTimeout',src.slice(begin,end)+'\n gate.assertClean(); } finally {gate.close();} }; return verify;');
const ReloadFactory=new Function('page','cat','assert','console','setTimeout','clearTimeout',src.slice(begin,end)+'\n gate.assertClean(); } finally {gate.close();} }; secondWidthDiagnostic="reload"; return verify;');
const cases=new Map([
 ['valid',null],['duplicate','DUPLICATE_REQUEST'],['http','HTTP_FAILURE'],
 ['requestfailed','REQUEST_FAILED'],['matcherthrow','MATCHER_THROW'],
 ['no-request','TIMEOUT_NO_REQUEST'],['no-response','TIMEOUT_WAIT_RESPONSE'],
 ['no-body','TIMEOUT_WAIT_BODY'],['body','CAPTURED_BODY_OR_DECODE'],
 ['decode','CAPTURED_BODY_OR_DECODE'],['trigger','TRIGGER_REJECTED'],
]);
const origin='http://127.0.0.1:18000', prefix='JOINED_DIAG_STAGE PRODUCER_GATE_';
async function control(mode,expected,permission,reload=true) {
 const page=new EventEmitter();page.url=()=>origin;let expire,cleared=false;const logs=[];
 const verify=(reload?ReloadFactory:Factory)(page,{draft:'SYNTHETIC'},assert,{error:s=>logs.push(s)},(fn,ms)=>{assert.equal(ms,30000);expire=fn;return 1},h=>{assert.equal(h,1);cleared=true});
 const req=p=>({method:()=> 'POST',url:()=>origin+'/api/gramsetu/ops/private/'+(p?'read_my_city_commercial_catalogue_permissions':'list_my_city_commercial_catalogue_work'),postDataJSON:()=>p?{p_draft:'SYNTHETIC'}:{p_limit:30}});
 const value=p=>p?{draft_id:'SYNTHETIC',can_producer_confirm:true}:[{draft_id:'SYNTHETIC',producer_confirmed:true}];
 const target=req(permission),other=req(!permission),make=(r,v)=>({request:()=>r,ok:()=>true,text:async()=>JSON.stringify({value:v})});
 let release; const delayedBody=new Promise(r=>release=r);const response=make(target,value(permission));
 if(mode==='http')response.ok=()=>false;
 if(mode==='no-body')response.text=()=>delayedBody;
 if(mode==='body')response.text=async()=>{throw Error('DO_NOT_EMIT_BODY_PRIVATE')};
 if(mode==='decode')response.text=async()=>'{DO_NOT_EMIT_RAW_PAYLOAD';
 if(mode==='matcherthrow')target.postDataJSON=()=>{throw Error('DO_NOT_EMIT_MATCHER_PRIVATE')};
 const result=verify(async()=>{
  page.emit('request',other);page.emit('response',make(other,value(!permission)));
  if(mode==='trigger')throw Error('DO_NOT_EMIT_TRIGGER_PRIVATE');
  if(mode==='no-request')return;
  page.emit('request',target);
  if(mode==='duplicate')page.emit('request',req(permission));
  if(mode==='requestfailed'){page.emit('requestfailed',target);return}
  if(mode!=='no-response')page.emit('response',response);
 }).then(()=>({ok:true}),()=>({ok:false}));
 if(['no-request','no-response','no-body'].includes(mode)){await new Promise(r=>setImmediate(r));expire()}
 const outcome=await result;
 assert.equal(outcome.ok,mode==='valid',mode);
 assert.equal(cleared,true);
 assert.equal(page.listenerCount('request')+page.listenerCount('response')+page.listenerCount('requestfailed'),0);
 const markers=logs.filter(s=>s.startsWith(prefix));
 if(expected&&reload){const marker=prefix+(mode==='trigger'?'TRIGGER_REJECTED':(permission?'PERMISSION_':'LISTING_')+expected);assert.ok(markers.includes(marker));}
 else assert.deepEqual(markers,[]);
 assert.ok(!logs.some(s=>s.includes('DO_NOT_EMIT_')));
 release(JSON.stringify({value:value(permission)}));
 await new Promise(r=>setImmediate(r));
}
(async()=>{
 for(const permission of [true,false])for(const [k,v] of cases)await control(k,v,permission);
 for(const permission of [true,false])for(const [k,v] of cases)await control(k,v,permission,false);
 // Direct observer control: diagnostic callback exception cannot alter an accepted result or error identity.
 const observer=new Function(src.slice(begin,src.indexOf('    const permissionRead',begin))+'\nreturn observeNewRequests;')();
 for(const readReject of [false,true]){
  const page=new EventEmitter(), req={}, original=Error('synthetic only');let reports=[];
  const gate=observer(page,{permission:r=>r===req},{read:async()=>{if(readReject)throw original;return 42;},onFailure:(name,code)=>{reports.push([name,code]);throw Error('diagnostic callback failure')}});
  page.emit('request',req);page.emit('response',{request:()=>req,ok:()=>true});
  try{if(readReject){await assert.rejects(gate.results.permission,e=>e===original);assert.deepEqual(reports,[['permission','READ_THROW']]);}
  else {assert.equal(await gate.results.permission,42);gate.assertClean();assert.deepEqual(reports,[]);}}
  finally{gate.close();}
  assert.equal(page.listenerCount('request')+page.listenerCount('response')+page.listenerCount('requestfailed'),0);
 }
 console.log('PASS 44 exact composed gate controls (reload and non-reload, both roles); 2 callback/error-identity controls');
})().catch(()=>{console.error('PRODUCER_GATE_CONTROL_FAILED');process.exitCode=1});
