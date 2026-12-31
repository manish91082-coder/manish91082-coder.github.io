"""Source-only diagnostic checks. No native child, actual browser or external call."""
import ast, hashlib, subprocess
from pathlib import Path
from caller import programs
from diagnostics import summarize, instrument_browser
from transform import transform

folder = Path(__file__).resolve().parent
root = folder.parents[2]
def require(value, label):
    if not value:
        raise ValueError(label)

driver, old, candidate = programs(folder)
helper = (folder / 'diagnostics.py').read_text()
inverse = candidate.replace('\n'+helper+'\n\ndef replay(work, sha):','\ndef replay(work, sha):',1).replace('    files["browser.cjs"] = instrument_browser(files["browser.cjs"])\n','',1).replace('\n    if result.returncode:\n        for diagnostic in summarize(lines):\n            print(diagnostic, flush=True)','',1)
require(inverse == old, 'diagnostic source inverse differed')
for text, source in ((old+' ',helper),(old,helper+' ')):
    try: transform(text,source)
    except ValueError: pass
    else: raise ValueError('diagnostic drift admitted')
secret='SYNTHETIC_PRIVATE_SENTINEL'
require(summarize([])==('JOINED_DIAGNOSTIC_MARKERS NONE','JOINED_DIAGNOSTIC_ERROR_CLASSES UNKNOWN','JOINED_DIAGNOSTIC_SCAN COMPLETE'),'empty diagnostics')
output=summarize(['JOINED_DIAG_STAGE POST_DOCS_START']*3+['JOINED_DIAG_CHILD_ERROR TimeoutError','AssertionError: '+secret,'JOINED_DIAG_STAGE '+secret,'JOINED_DIAG_CHILD_ERROR '+secret,'ignored JOINED_DIAG_STAGE DELIVERY_REVOKE_READBACK'])
require(output[0]=='JOINED_DIAGNOSTIC_MARKERS POST_DOCS_START:2' and output[1]=='JOINED_DIAGNOSTIC_ERROR_CLASSES AssertionError,BROWSER_TimeoutError' and secret not in '\n'.join(output),'bounded sanitized output')
require(summarize(['noise']*30000+['JOINED_DIAG_STAGE POST_DOCS_START'])[2]=='JOINED_DIAGNOSTIC_SCAN TRUNCATED','scan bound')
# Compose only the existing pure browser text transformations through the last route additions.
parsed=ast.parse(old);fn=next(n for n in parsed.body if isinstance(n,ast.FunctionDef) and n.name=='producer_orders_review')
ns={'require':require};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<pure-producer-helper>','exec'),ns)
fixture=root/'scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e09-c13-portable-v2'
files={p.name:p.read_text() for p in [*fixture.glob('*.py'),fixture/'browser.cjs']}
ns.update(files=files,hashlib=hashlib,sha='a'*40,archive='b'*64,manifest='c'*64)
start=old.index('    browser = files["browser.cjs"]');end=old.index('    files["commerce_stage.py"] += SUPPORT',old.index('PASS original Ops published catalogue readback ',start))
exec('if True:\n'+old[start:end],ns)
source=ns['files']['browser.cjs'];rendered=instrument_browser(source)
subprocess.run(['node','--check'],input=rendered,text=True,check=True)
trimmed='\n'.join(l for l in rendered.split('\n') if not l.startswith("  console.error('JOINED_DIAG_STAGE "))
added="let observedName;try{observedName=e?.name}catch{}const name=typeof observedName==='string'&&['AssertionError','TimeoutError','TypeError','ReferenceError','SyntaxError','RangeError','Error'].includes(observedName)?observedName:'UNKNOWN';console.error('JOINED_DIAG_CHILD_ERROR '+name);"
require(trimmed.replace(added,'',1)==source and rendered.count("console.error('JOINED_DIAG_STAGE ")==6,'exact browser inverse')
try: instrument_browser(source.replace('  const c=await cb(\'catalogue_setup\',{});','  removed;',1))
except ValueError: pass
else: raise ValueError('missing diagnostic anchor admitted')
# Execute only the actual inserted catch block against synthetic getters; original exit is mocked.
js="""const fs=require('node:fs'),assert=require('node:assert/strict');const s=fs.readFileSync(0,'utf8'),b='})().catch(e=>{',i=s.lastIndexOf(b);assert(i>=0);const body=s.slice(i+b.length,s.indexOf('});',i+b.length));assert(body.endsWith('console.error(e.message);process.exit(1)'));const report=new Function('e','console','process',body);function run(e){const calls=[],exits=[];report(e,{error:v=>calls.push(v)},{exit:v=>exits.push(v)});assert.deepEqual(exits,[1]);assert.deepEqual(calls.slice(1),['synthetic message']);return calls[0]};let n=0;const secret='SYNTHETIC_PRIVATE_SENTINEL';assert.equal(run({get name(){return ++n===1?'TimeoutError':secret},message:'synthetic message'}),'JOINED_DIAG_CHILD_ERROR TimeoutError');assert.equal(n,1);n=0;assert.equal(run({get name(){return ++n===1?secret:'Error'},message:'synthetic message'}),'JOINED_DIAG_CHILD_ERROR UNKNOWN');assert.equal(n,1);n=0;assert.equal(run({get name(){n++;throw Error(secret)},message:'synthetic message'}),'JOINED_DIAG_CHILD_ERROR UNKNOWN');assert.equal(n,1);assert.equal(run({name:new String('Error'),message:'synthetic message'}),'JOINED_DIAG_CHILD_ERROR UNKNOWN');assert.equal(run({name:'AssertionError',message:'synthetic message'}),'JOINED_DIAG_CHILD_ERROR AssertionError');"""
subprocess.run(['node','-e',js],input=rendered,text=True,check=True)
print('PASS exact diagnostic composition/inverse, source drift, bounded sanitized controls, six additive stage markers, actual catch getter controls 5/5 and prior source retained; native/browser NOT_RUN')
