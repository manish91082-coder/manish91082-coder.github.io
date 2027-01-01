"""Exercise the actual composed readback block without a browser or database."""
import ast
import runpy
import subprocess
import sys
from caller import PRIOR, OPS, browser_edits, edit, program

sys.path.insert(0, str(PRIOR))
sys.modules.pop("caller")
prior = runpy.run_path(str(PRIOR / 'check.py'))
_, base, result, changes = program()
inverse = result
for old, new in reversed(changes):
    inverse = edit(inverse, new, old)
assert inverse == base
ns = {}
funcs = [n for n in ast.parse(result).body if isinstance(n, ast.FunctionDef) and n.name in ('instrument_reload_readback','summarize')]
exec(compile(ast.Module(body=funcs,type_ignores=[]), '<pure>', 'exec'), ns)
ns['C6_STAGES'] = prior['C6_STAGES']
ns['C6_OLD'] = prior['C6_OLD']
ns['C6_SPLIT'] = prior['C6_SPLIT']
browser = ns['instrument_reload_readback'](prior['old'])
subprocess.run(['node','--check'],input=browser,text=True,check=True)
inverse = browser
for old,new in reversed(browser_edits()):
    inverse = edit(inverse,new,old)
assert inverse == prior['new']
block = browser[browser.index('      let nativeFailure;'):].split('throw error; }',1)[0]+'throw error; }'
labels = ['NATIVE_FAILED_'+k for k,_ in OPS]
import json
matrix = """
const assert=require('node:assert/strict');
async function run(i,secondWidthDiagnostic){
 const cat={draft:'synthetic'}, p={draft_id:i===2?'other':cat.draft,can_producer_confirm:i!==3};
 const row={draft_id:i===6?'other':cat.draft,producer_confirmed:i!==7};
 const permission={json:async()=>{if(i===0)throw Error('SENTINEL');return {value:p}}};
 const listing={json:async()=>{if(i===1)throw Error('SENTINEL');return {value:i===4?null:i===5?[]:[row]}}};
 BODY
}
(async()=>{for(const action of [null,'click','reload'])for(let i=-1;i<8;i++){
 const lines=[]; console.error=x=>lines.push(x);
 if(i<0)await run(i,action);else await assert.rejects(run(i,action));
 assert.deepEqual(lines.filter(x=>x.includes('NATIVE_FAILED')),i<0?[]:['JOINED_DIAG_STAGE '+LABELS[i]]);
}})().catch(()=>{process.exitCode=1});
"""
subprocess.run(['node'],input=matrix.replace('BODY',block).replace('LABELS',json.dumps(labels)),text=True,check=True)
out=ns['summarize'](['JOINED_DIAG_STAGE '+x for x in labels]+['JOINED_DIAG_STAGE SENTINEL'])
assert all(x+':1' in out[0] for x in labels) and 'SENTINEL' not in str(out)
print('PASS 27 synthetic cases, two exact inverses, fixed summary and Node syntax')
