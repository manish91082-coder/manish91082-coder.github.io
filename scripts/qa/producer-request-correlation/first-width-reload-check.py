from hashlib import sha256
from pathlib import Path
import runpy
import subprocess
import sys
qa = Path(__file__).resolve().parent
sys.path.insert(0, str(qa))
source = runpy.run_path(str(qa / 'gate-diagnostic-check.py'))['ns']['actual']
if sha256(source.encode()).hexdigest() != '50d4041ba9a09bcf29bbe226461b65f8910f75482f09476197674519c474b6de':
    raise ValueError('FIRST_RELOAD_SOURCE_DRIFT')
test = (qa / 'gate-diagnostic-test.cjs').read_text()
anchor = 'secondWidthDiagnostic="reload"; return verify;'
if test.count(anchor) != 1:
    raise ValueError('FIRST_RELOAD_FACTORY_DRIFT')
test = test.replace(anchor, 'return trigger=>verify(trigger,true);')
subprocess.run(['node','--disable-proto=throw','-e',test],input=source,text=True,check=True)
# Extract executable lines in source order. Preserve their conditions verbatim.
lines = [line.strip() for line in source.splitlines()
         if 'await verify(()=>link.click())' in line
         or 'await verify(()=>page.reload(),' in line
         or "if(width===1440)secondWidthDiagnostic=" in line]
if len(lines) < 3 or sum('await verify' in line for line in lines) != 2:
    raise ValueError('CALL_SITE_DRIFT')
js = """
const assert=require('node:assert/strict');
(async()=>{
for(const width of [390,1440]){
 let secondWidthDiagnostic=null;
 const seen=[];
 const link={click:()=> 'click'},page={reload:()=> 'reload'};
 const verify=async(action, flag=false)=>seen.push([await action(),flag,secondWidthDiagnostic]);
""" + '\n'.join(lines) + """
 assert.equal(seen.length,2);
 assert.deepEqual(seen.map(x=>x.slice(0,2)),[['click',false],['reload',width===390]]);
 assert.equal(seen[1][2],width===1440?'reload':null);
 assert.notEqual(seen[0][2],'reload');
}
console.log('PASS actual composed call sites: 390/1440 click and reload');
})().catch(()=>{console.error('CALL_SITE_CONTROL_FAILED');process.exitCode=1});
"""
subprocess.run(['node','--disable-proto=throw','-e',js],check=True)
