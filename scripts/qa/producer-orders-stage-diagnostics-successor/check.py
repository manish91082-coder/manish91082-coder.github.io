"""Exact source-only C4 diagnostic checks; never executes the driver/browser."""
import ast,hashlib,re,subprocess
from pathlib import Path
from caller import programs,pinned
from stage4 import STAGES,instrument_producer_orders
from build import derive

folder=Path(__file__).resolve().parent;root=folder.parents[2]
def require(value,label):
    if not value: raise ValueError(label)
driver,base,prior,result=programs(folder)
helper=(folder/'stage4.py').read_text()
addition=''.join("        ('"+s+"', 'JOINED_DIAG_STAGE "+s+"'),\n" for s in STAGES)
inverse=result.replace('\n'+helper+'\n\ndef replay(work, sha):','\ndef replay(work, sha):',1).replace(addition,'',1).replace('    files["browser.cjs"] = instrument_producer_orders(instrument_browser(files["browser.cjs"]))','    files["browser.cjs"] = instrument_browser(files["browser.cjs"])',1)
require(inverse==prior,'C4 exact Python inverse')
for t,s in ((prior+' ',helper),(prior,helper+' ')):
    try:derive(t,s)
    except ValueError:pass
    else:raise ValueError('C4 source/helper drift admitted')
# Execute only pure text composition, not the runner or a browser.
parsed=ast.parse(base);fn=next(n for n in parsed.body if isinstance(n,ast.FunctionDef) and n.name=='producer_orders_review');ns={'require':require};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<pure-producer-helper>','exec'),ns)
fixture=root/'scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e09-c13-portable-v2';files={p.name:p.read_text() for p in [*fixture.glob('*.py'),fixture/'browser.cjs']};ns.update(files=files,hashlib=hashlib,sha='a'*40,archive='b'*64,manifest='c'*64)
start=base.index('    browser = files["browser.cjs"]');end=base.index('    files["commerce_stage.py"] += SUPPORT',base.index('PASS original Ops published catalogue readback ',start));exec('if True:\n'+base[start:end],ns)
c3=pinned(folder.parent/'producer-orders-diagnostics-successor/diagnostics.py','73f503e0e3e083778f22e09922de1ab6a33d237b8977ce3ab9685f15e7758f8b');old=c3['instrument_browser'](ns['files']['browser.cjs']);new=instrument_producer_orders(old);subprocess.run(['node','--check'],input=new,text=True,check=True)
pat=re.compile(r'^\s*(?:if\(width===390\))?console\.error\(\'JOINED_DIAG_STAGE (PRODUCER_ORDERS_[A-Z_]+)\'\);\n',re.M);found=pat.findall(new)
require(len(found)==14 and set(found)==set(STAGES) and pat.sub('',new)==old,'C4 exact browser inverse')
try:instrument_producer_orders(old.replace('    assert.equal(actionRole,null);','    missing_anchor;',1))
except ValueError:pass
else:raise ValueError('C4 browser anchor drift admitted')
# Check the actual final summary's exact fixed-stage handling, no child execution.
fn=next(n for n in ast.parse(result).body if isinstance(n,ast.FunctionDef) and n.name=='summarize');ns={};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<pure-summary>','exec'),ns);secret='SYNTHETIC_PRIVATE_SENTINEL';out=ns['summarize'](['JOINED_DIAG_STAGE '+s for s in STAGES]+['JOINED_DIAG_STAGE '+STAGES[0]]*3+['JOINED_DIAG_STAGE '+secret,'JOINED_DIAG_STAGE '+STAGES[1]+' '+secret,'JOINED_DIAG_CHILD_ERROR '+secret])
require(secret not in '\n'.join(out) and all(s+':'+('2' if s==STAGES[0] else '1') in out[0] for s in STAGES) and out[1]=='JOINED_DIAGNOSTIC_ERROR_CLASSES UNKNOWN','C4 bounded sanitized marker controls')
print('PASS C4 exact composed source and browser inverse, source/helper/anchor drift, 14 fixed markers, bounded sanitized output and syntax; native/browser NOT_RUN')
