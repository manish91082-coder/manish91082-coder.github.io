"""Offline attribution, exact inverse and sanitized summary controls."""
import ast
import json
import runpy
import subprocess
import sys
from hashlib import sha256
from compose import PARENT, OLD, NEW, JSON, VALUE, compose, unique


def require(ok):
    if not ok:
        raise ValueError('C8_CHECK_FAILED')


sys.path.insert(0, str(PARENT.parent))
baseline = runpy.run_path(str(PARENT.with_name('check.py')))
base, source, changes = compose()
inverse = source
for old, new in reversed(changes):
    inverse = unique(inverse, new, old)
require(inverse == base)
ns = dict(baseline['ns'])
nodes = [f for f in ast.parse(source).body if isinstance(f, ast.FunctionDef)
         and f.name in ('instrument_reload_readback', 'summarize')]
exec(compile(ast.Module(nodes, []), '<pure-c8>', 'exec'), ns)
browser = ns['instrument_reload_readback'](baseline['prior']['old'])
require(unique(browser, NEW, OLD) == baseline['browser'])
subprocess.run(['node', '--check'], input=browser, text=True, check=True)
block = browser[browser.index('      let nativeFailure;'):].split('throw error; }', 1)[0]+'throw error; }'
matrix = """
const assert=require('node:assert/strict');
(async()=>{
 for(const secondWidthDiagnostic of [null,'click','reload']){
  for(const [name,expected] of Object.entries(CASES)){
   const lines=[], events=[], cat={draft:'test'}, secret=Error('PRIVATE_SENTINEL');
   const console={error:x=>lines.push(x)};
   const permission={json:async()=>{
    events.push('permission');
    if(name==='reject')throw secret;
    if(name==='null')return null;
    if(name==='getter')return {get value(){throw secret}};
    if(name==='missing')return {};
    return {value:{draft_id:'test',can_producer_confirm:true}};
   }};
   const listing={json:async()=>{events.push('listing');return {value:[{draft_id:'test',producer_confirmed:true}]}}};
   let failed=false;
   try{ BLOCK }catch(error){failed=true;if(['reject','getter'].includes(name))assert.equal(error,secret);}
   assert.equal(failed,Boolean(expected));
   assert.deepEqual(lines.filter(x=>x.includes('NATIVE_FAILED')),expected?['JOINED_DIAG_STAGE '+expected]:[]);
   assert.deepEqual(events,['valid','missing'].includes(name)?['permission','listing']:['permission']);
  }
 }
})().catch(()=>{process.exitCode=1});
"""
cases = dict(valid=None, reject=JSON, null=VALUE, getter=VALUE, missing='NATIVE_FAILED_DRAFT_ID')
subprocess.run(['node'], input=matrix.replace('BLOCK',block).replace('CASES',json.dumps(cases)), text=True, check=True)
out = ns['summarize'](['JOINED_DIAG_STAGE '+s for s in (JSON, VALUE, 'PRIVATE_SENTINEL')])
require(all(s+':1' in out[0] for s in (JSON, VALUE)) and 'PRIVATE_SENTINEL' not in str(out))
for changed in (baseline['prior']['old'].replace('const p=(await permission.json()).value,rows=', 'const p=undefined,rows='),):
    try:
        ns['instrument_reload_readback'](changed)
    except ValueError:
        pass
    else:
        raise ValueError('C8_DRIFT_ACCEPTED')
require(sha256(base.encode()).hexdigest() == 'd5219c79a530c717fd81b7a738bc0ec133e0648e2184bc4728b24aeaa4986ad1')
require(sha256(source.encode()).hexdigest() == '4610091824d3d0f89ce58ae062e875254a8fae59939494c61ec467bfb1aa3154')
require(sha256(browser.encode()).hexdigest() == 'e5015dace7d20d088592437efed1071d06eab75a0207adde806a081ef60c293f')
for name,text in [('parent-program',base),('program',source),('browser',browser)]:
    print(name,sha256(text.encode()).hexdigest())
print('PASS 15 C8 controls, Python and browser inverses, Node syntax, sanitized summary')
