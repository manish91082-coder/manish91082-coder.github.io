"""Check fixed-stage classification on the exact composed fixture without native actions."""
import ast
import runpy
import subprocess
import sys
import runner as candidate

folder = candidate.PARENT.parent
sys.path.insert(0,str(folder))
sys.modules.pop('runner')
prior = runpy.run_path(str(folder/'check.py'))
base, result = candidate.prepare()
need = prior['need']
need(result.replace(candidate.INSERT+candidate.ANCHOR,candidate.ANCHOR,1).replace(candidate.LABELS+candidate.MARK,candidate.MARK,1)==base)
ns = dict(prior['ns'])
nodes = [f for f in ast.parse(result).body if isinstance(f,ast.FunctionDef) and f.name in ('instrument_reload_readback','summarize')]
exec(compile(ast.Module(nodes,[]),'<pure-c11>','exec'),ns)
browser = ns['instrument_reload_readback'](prior['original'])
need(browser.count(candidate.NEW)==1 and browser.replace(candidate.NEW,candidate.OLD)==prior['browser'])
out=ns['summarize'](['JOINED_DIAG_STAGE '+x for x in (*candidate.LABEL_NAMES,'PRIVATE_SENTINEL')])
need(all(x+':1' in out[0] for x in candidate.LABEL_NAMES) and 'PRIVATE_SENTINEL' not in str(out))
subprocess.run(['node','--check'],input=browser,text=True,check=True)
block=browser[browser.index(candidate.NEW):].split('throw error; }',1)[0]+'throw error; }'
matrix="""
const assert=require('node:assert/strict'),parse=JSON.parse;
async function test(order,side,mode){
 const secondWidthDiagnostic=null, cat={draft:'test'},calls=[0,0],pending=[],log=[];
 const console={error:x=>log.push(x)}, bodyError=Error();let decodeError,parses=0;
 JSON.parse=text=>{parses++;try{return parse(text)}catch(e){decodeError=e;throw e}};
 const response=i=>({text:async()=>{
  calls[i]++;if(i===side&&mode==='body')throw bodyError;
  if(i===side&&mode==='decode')return '{';
  if(i===side&&mode==='null')return 'null';
  return JSON.stringify({value:i===0?{draft_id:cat.draft,can_producer_confirm:true}:[{draft_id:cat.draft,producer_confirmed:true}]});
 }});
 const wait=i=>new Promise(r=>pending[i]=()=>r(response(i)));
 const permissionRead=()=>wait(0),catalogueRead=()=>wait(1);
 const trigger=async()=>{pending[order]();await Promise.resolve();pending[1-order]();await new Promise(setImmediate);assert.deepEqual(calls,[1,1]);};
 let failure;try{BLOCK}catch(e){failure=e}finally{JSON.parse=parse}
 assert.equal(Boolean(failure),mode!=='ok');assert.deepEqual(calls,[1,1]);assert.equal(parses,mode==='body'?1:2);
 if(mode==='body')assert.equal(failure,bodyError);
 if(mode==='decode')assert.equal(failure,decodeError);
 const role=side===0?'PERMISSION':'LISTING',prefix='JOINED_DIAG_STAGE NATIVE_FAILED_'+role+'_';
 const labels=mode==='ok'?[]:mode==='null'?['ENVELOPE_VALUE']:[mode==='body'?'BODY_READ':'JSON_DECODE','JSON_READ'];
 assert.deepEqual(log.filter(x=>x.includes('NATIVE_FAILED_')),labels.map(x=>prefix+x));
}
(async()=>{for(const order of [0,1])for(const side of [0,1])for(const mode of ['ok','null','body','decode'])await test(order,side,mode)})().catch(()=>{process.exitCode=1});
"""
subprocess.run(['node','--unhandled-rejections=strict'],input=matrix.replace('BLOCK',block),text=True,check=True)
print('PASS 16 C11 cases, exact body and parse counts, error identity, two inverses and sanitized summary')
