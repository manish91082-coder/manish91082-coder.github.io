"""Pure composition and deterministic response-lifetime simulation, no browser."""
import ast
import runpy
import sys
import subprocess
from run import HERE, OLD, NEW, ANCHOR, INSERT, prepare


def need(ok):
    if not ok:
        raise ValueError('C9_CHECK_FAILED')


folder = HERE.parent / 'producer-permission-attribution'
sys.path.insert(0, str(folder))
c8 = runpy.run_path(str(folder / 'check.py'))
prior, result = prepare()
need(result.replace(INSERT + ANCHOR, ANCHOR, 1) == prior)
ns = dict(c8['ns'])
fn = next(f for f in ast.parse(result).body if isinstance(f,ast.FunctionDef) and f.name=='instrument_reload_readback')
exec(compile(ast.Module([fn],[]),'<pure>', 'exec'),ns)
browser = ns[fn.name](c8['baseline']['prior']['old'])
need(browser.count(NEW)==1 and browser.replace(NEW,OLD)==c8['browser'])
subprocess.run(['node','--check'],input=browser,text=True,check=True)
test = """
const assert=require('node:assert/strict');
async function exercise(candidate,mode,order){
 let finish,ready={},expired=false,log=[],reads=[0,0];
 const signals=[0,1].map(i=>new Promise(r=>ready[i]=r));
 const error=Error(), triggerError=Error();
 const read=i=>{log.push(i);if(mode==='match'&&i===0)return Promise.reject(error);
 return signals[i].then(()=>({json:async()=>{reads[i]++;
 if(expired||mode==='parse'+i)throw error;return {value:i};}}));};
 const permissionRead=()=>read(0),catalogueRead=()=>read(1);
 const trigger=()=>{log.push(2);return new Promise((r,j)=>finish=()=>{expired=mode==='expire';mode==='trigger'?j(triggerError):r()});};
 async function old(){OLD_BLOCK
 return [(await permission.json()).value,(await listing.json()).value];}
 async function current(){NEW_BLOCK
 return [(await permission.json()).value,(await listing.json()).value];}
 const settled=(candidate?current():old()).then(value=>({value}),err=>({err}));
 assert.deepEqual(log,[0,1,2]);ready[order]();ready[1-order]();
 await new Promise(setImmediate);
 if(candidate&&mode!=='match')assert.deepEqual(reads,[1,1]);
 if(!candidate)assert.deepEqual(reads,[0,0]);
 finish();const out=await settled;
 if(mode==='trigger')assert.equal(out.err,triggerError);
 else if(mode.startsWith('parse')||mode==='match'||(!candidate&&mode==='expire'))assert.equal(out.err,error);
 else assert.deepEqual(out.value,[0,1]);
 if(candidate&&mode!=='match')assert.deepEqual(reads,[1,1]);
}
(async()=>{for(const c of [true,false])for(const m of ['valid','expire','parse0','parse1','trigger','match'])for(const order of [0,1])await exercise(c,m,order);})().catch(()=>{process.exitCode=1});
"""
subprocess.run(['node','--unhandled-rejections=strict'],input=test.replace('OLD_BLOCK',OLD).replace('NEW_BLOCK',NEW),text=True,check=True)
print('PASS 24 timing/error cases, both exact inverses, browser syntax; no native execution')
