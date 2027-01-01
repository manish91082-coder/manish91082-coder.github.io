"""Offline tests against both complete compositions and the actual readback block."""
import ast
import runpy
import subprocess
import sys
from runner import HERE, OLD, NEW, ANCHOR, INSERT, MARK, LABELS, READ, VALUE, prepare


def need(ok):
    if not ok:
        raise ValueError('C10_CHECK_FAILED')


folder = HERE.parent / 'producer-response-capture'
sys.path.insert(0, str(folder))
prior = runpy.run_path(str(folder/'check.py'))
base, source = prepare()
need(source.replace(INSERT+ANCHOR, ANCHOR, 1).replace(LABELS+MARK, MARK, 1)==base)
ns = dict(prior['ns'])
nodes = [f for f in ast.parse(source).body if isinstance(f, ast.FunctionDef) and f.name in ('instrument_reload_readback','summarize')]
exec(compile(ast.Module(nodes, []),'<pure-c10>','exec'), ns)
original = prior['c8']['baseline']['prior']['old']
browser = ns['instrument_reload_readback'](original)
need(browser.count(NEW)==1 and browser.replace(NEW, OLD)==prior['browser'])
try:
    ns['instrument_reload_readback'](original.replace('rows=(await listing.json()).value','rows=undefined'))
except ValueError:
    pass
else:
    raise ValueError('C10_DRIFT_ACCEPTED')
out = ns['summarize'](['JOINED_DIAG_STAGE '+label for label in (READ,VALUE,'PRIVATE_SENTINEL')])
need(all(label+':1' in out[0] for label in (READ,VALUE)) and 'PRIVATE_SENTINEL' not in str(out))
subprocess.run(['node','--check'], input=browser, text=True,check=True)
block=browser[browser.index('      const capture ='):].split('throw error; }',1)[0]+'throw error; }'
matrix="""
const assert=require('node:assert/strict');
async function test(mode,order,secondWidthDiagnostic){
 const cat={draft:'test'}, err=Error(), calls=[0,0], pending=[], log=[];
 const console={error:x=>log.push(x)};
 const response=i=>({json:async()=>{
  calls[i]++;
  if(i===0)return {value:{draft_id:cat.draft,can_producer_confirm:true}};
  if(mode==='reject')throw err;
  if(mode==='null')return null;
  if(mode==='getter')return {get value(){throw err}};
  if(mode==='absent')return {};
  return {value:[{draft_id:cat.draft,producer_confirmed:true}]};
 }});
 const wait=i=>new Promise(resolve=>pending[i]=()=>resolve(response(i)));
 const permissionRead=()=>wait(0), catalogueRead=()=>wait(1);
 const trigger=async()=>{pending[order]();await Promise.resolve();pending[1-order]();};
 let failure;
 try{BLOCK}catch(e){failure=e;}
 assert.deepEqual(calls,[1,1]);assert.equal(Boolean(failure),mode!=='valid');
 if(mode==='reject'||mode==='getter')assert.equal(failure,err);
 const expected={reject:'LISTING_JSON_READ',null:'LISTING_ENVELOPE_VALUE',getter:'LISTING_ENVELOPE_VALUE',absent:'FILTER_ROWS'};
 assert.deepEqual(log.filter(x=>x.includes('NATIVE_FAILED_')),mode==='valid'?[]:['JOINED_DIAG_STAGE NATIVE_FAILED_'+expected[mode]]);
}
(async()=>{for(const m of ['valid','reject','null','getter','absent'])for(const o of [0,1])for(const a of [null,'click','reload'])await test(m,o,a)})().catch(()=>{process.exitCode=1});
"""
subprocess.run(['node','--unhandled-rejections=strict'],input=matrix.replace('BLOCK',block),text=True,check=True)
print('PASS 30 listing cases, prior composition/browser inverses, drift rejection and sanitized summary')
