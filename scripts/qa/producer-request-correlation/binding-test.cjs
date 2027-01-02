'use strict';
// Exercise the request predicates and native read/row assertions extracted from the composed browser.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const src = fs.readFileSync(0, 'utf8');
const begin = src.indexOf('function observeNewRequests(');
const end = src.indexOf("      if(secondWidthDiagnostic==='reload')console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_CONSENT_VERIFIED');", begin);
assert.ok(begin >= 0 && end > begin);
const segment = src.slice(begin, end);
const Factory = new Function('page','cat','assert','console',segment + '\n gate.assertClean(); } finally {gate.close();} }; return verify;');
const origin = 'http://127.0.0.1:18900';
const modes = ['permission-first','listing-first','duplicate','http','permission-body','listing-decode','foreign-origin','wrong-draft','wrong-limit','wrong-method','wrong-row'];
async function test(mode) {
  const page = new EventEmitter();
  page.url = () => origin;
  const labels = [];
  const verify = Factory(page,{draft:'synthetic'},assert,{error:s=>labels.push(s)});
  const uri = '/api/gramsetu/ops/private/';
  const request = (key, foreign=false) => ({
    url:()=> (foreign?'http://localhost:18900':origin)+uri+(key==='p'?'read_my_city_commercial_catalogue_permissions':'list_my_city_commercial_catalogue_work'),
    method:()=> 'POST', postDataJSON:()=>key==='p'?{p_draft:'synthetic'}:{p_limit:30}
  });
  const make = key => key==='p'?{draft_id:'synthetic',can_producer_confirm:true}:[{draft_id:mode==='wrong-row'?'other':'synthetic',producer_confirmed:true}];
  let reads=0;
  const send = (r,key,valid=true) => page.emit('response',{
    request:()=>r, ok:()=>valid, text:async()=>{
      reads++;
      if (key==='p' && mode==='permission-body') throw Error('synthetic only');
      if (key==='l' && mode==='listing-decode') return '{';
      return JSON.stringify({value:make(key)});
    }
  });
  const previous=request('p');
  page.emit('request',previous);
  const trigger = async () => {
    for(const key of mode==='listing-first'?['l','p']:['p','l']) {
      const r=request(key);
      if ((key==='p' && ['foreign-origin','wrong-draft','wrong-method'].includes(mode)) || (key==='l' && mode==='wrong-limit')) {
        const ignored=request(key,mode==='foreign-origin');
        if(mode==='wrong-method') ignored.method=()=>'GET';
        if(mode==='wrong-draft'||mode==='wrong-limit') ignored.postDataJSON=()=>({p_draft:'other',p_limit:10});
        page.emit('request',ignored);send(ignored,key);
      }
      page.emit('request',r);
      if(key==='p') send(previous,'p');
      if(key==='p'&&mode==='duplicate') page.emit('request',request(key));
      send(r,key,!(mode==='http'&&key==='p'));
    }
  };
  const fails=['duplicate','http','permission-body','listing-decode','wrong-row'].includes(mode);
  if(fails) await assert.rejects(verify(trigger));
  else {await verify(trigger);assert.equal(reads,2);}
  if(mode==='permission-body') assert.ok(labels.includes('JOINED_DIAG_STAGE NATIVE_FAILED_PERMISSION_BODY_READ'));
  if(mode==='listing-decode') assert.ok(labels.includes('JOINED_DIAG_STAGE NATIVE_FAILED_LISTING_JSON_DECODE'));
  for(const type of ['request','response','requestfailed']) assert.equal(page.listenerCount(type),0);
}
// Validate the production caller's timer argument and expiration callback on the
// actual composed code. The optional wall-clock pass exercises Node's real timer.
async function timing(mode, wall) {
  let expiry, elapsed = 0, cleared = false, timer;
  const clock = {
    set(fn, ms) {
      assert.equal(ms, 30000);
      expiry = fn;
      timer = wall ? setTimeout(fn, ms) : {};
      return timer;
    },
    clear(handle) {
      assert.equal(handle, timer);
      cleared = true;
      if (wall) clearTimeout(handle);
    },
    async advance(ms) {
      if (wall) await new Promise(resolve => setTimeout(resolve, ms));
      else {
        elapsed += ms;
        if (!cleared && elapsed >= 30000) expiry();
      }
      await new Promise(resolve => setImmediate(resolve));
    }
  };
  const factory = new Function('page','cat','assert','console','setTimeout','clearTimeout',
    segment + '\n gate.assertClean(); } finally {gate.close();} }; return verify;');
  const page = new EventEmitter();
  page.url = () => origin;
  const verify = factory(page,{draft:'synthetic'},assert,{error(){}},clock.set,clock.clear);
  const make = permission => ({
    method: () => 'POST',
    url: () => origin + '/api/gramsetu/ops/private/' + (permission
      ? 'read_my_city_commercial_catalogue_permissions' : 'list_my_city_commercial_catalogue_work'),
    postDataJSON: () => permission ? {p_draft:'synthetic'} : {p_limit:30}
  });
  const p = make(true), l = make(false);
  let release, reads = 0, settled = false;
  const body = new Promise(resolve => {release = resolve;});
  const listing = () => page.emit('response', {request:()=>l,ok:()=>true,text:async()=>{
    reads++; await body;
    return JSON.stringify({value:[{draft_id:'synthetic',producer_confirmed:true}]});
  }});
  const result = verify(async () => {
    page.emit('request',p); page.emit('request',l);
    page.emit('response',{request:()=>p,ok:()=>true,text:async()=>{
      reads++;return JSON.stringify({value:{draft_id:'synthetic',can_producer_confirm:true}});
    }});
    if (mode !== 'delayed-response') listing();
  }).then(()=>({ok:true}),error=>({ok:false,reason:error.message})).finally(()=>{settled=true;});
  await clock.advance(5300);
  assert.equal(settled,false);
  if (mode === 'delayed-response') listing();
  if (mode === 'duplicate-pending') page.emit('request',make(false));
  if (mode === 'timeout') await clock.advance(24700);
  else if (mode !== 'duplicate-pending') release();
  const outcome = await result;
  if (mode === 'timeout') assert.deepEqual(outcome,{ok:false,reason:'matched response timeout'});
  else if (mode === 'duplicate-pending') assert.deepEqual(outcome,{ok:false,reason:'duplicate matched request'});
  else assert.deepEqual(outcome,{ok:true});
  release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,2);
  assert.ok(cleared);
  for (const name of ['request','response','requestfailed']) assert.equal(page.listenerCount(name),0);
}
(async()=>{
  for(const mode of modes) await test(mode);
  const cases=['delayed-response','delayed-body','timeout','duplicate-pending'];
  const wall=process.env.GS_C13_WALL_CLOCK==='1';
  await Promise.all(cases.map(mode=>timing(mode,wall)));
  console.log('C13_BOUND_CALLER_CONTROLS_PASS',modes.length);
  console.log(wall?'C13_REAL_CLOCK_PASS':'C13_DETERMINISTIC_CLOCK_PASS',cases.join(' '));
})().catch(()=>{console.error('C13_BOUND_CALLER_CONTROL_FAILED');process.exitCode=1;});
