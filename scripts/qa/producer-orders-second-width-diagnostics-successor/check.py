"""Exact source-only C5 check; never executes the driver or browser."""
import ast,hashlib,re,subprocess,sys
from pathlib import Path
from caller import programs,pinned,C4_STAGE
from stage5 import C5_STAGES,instrument_second_width
from build import derive

folder=Path(__file__).resolve().parent;root=folder.parents[2]
def require(value,label):
    if not value: raise ValueError(label)
driver,base,c3,prior,result=programs(folder)
helper=(folder/'stage5.py').read_text()
addition=''.join("        ('"+s+"', 'JOINED_DIAG_STAGE "+s+"'),\n" for s in C5_STAGES)
inverse=result.replace('\n'+helper+'\n\ndef replay(work, sha):','\ndef replay(work, sha):',1).replace(addition,'',1).replace('    files["browser.cjs"] = instrument_second_width(instrument_producer_orders(instrument_browser(files["browser.cjs"])))\n','    files["browser.cjs"] = instrument_producer_orders(instrument_browser(files["browser.cjs"]))\n',1)
require(inverse==prior,'C5 exact Python inverse')
for t,s in ((prior+' ',helper),(prior,helper+' ')):
    try:derive(t,s)
    except ValueError:pass
    else:raise ValueError('C5 source/helper drift admitted')
# Pure existing composition only; do not execute any runner, browser or I/O operation.
parsed=ast.parse(base);fn=next(n for n in parsed.body if isinstance(n,ast.FunctionDef) and n.name=='producer_orders_review');ns={'require':require};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<pure-producer-helper>','exec'),ns)
fixture=root/'scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e09-c13-portable-v2';files={p.name:p.read_text() for p in [*fixture.glob('*.py'),fixture/'browser.cjs']};ns.update(files=files,hashlib=hashlib,sha='a'*40,archive='b'*64,manifest='c'*64)
start=base.index('    browser = files["browser.cjs"]');end=base.index('    files["commerce_stage.py"] += SUPPORT',base.index('PASS original Ops published catalogue readback ',start));exec('if True:\n'+base[start:end],ns)
c3=pinned(folder.parent/'producer-orders-diagnostics-successor/diagnostics.py','73f503e0e3e083778f22e09922de1ab6a33d237b8977ce3ab9685f15e7758f8b')
c4=pinned(folder.parent/'producer-orders-stage-diagnostics-successor/stage4.py',C4_STAGE)
old=c4['instrument_producer_orders'](c3['instrument_browser'](ns['files']['browser.cjs']))
require(hashlib.sha256(old.encode()).hexdigest()=='b0a7e39bd568b17c84ad723130ce9c2104880601f166511d649e87d4c606e5e1','C4 actual pure browser pin')
new=instrument_second_width(old)
require(hashlib.sha256(new.encode()).hexdigest()=='15d5352b2323954c53c8d70c86bf09b85f230dda92cca76aaca56939d569ff47','C5 actual pure browser pin')
subprocess.run(['node','--check'],input=new,text=True,check=True)
pat=r"^[ \t]*(?:if\(width===1440\)|if\(secondWidthDiagnostic==='(?:click|reload)'\))console\.error\('JOINED_DIAG_STAGE (PRODUCER_ORDERS_SECOND_WIDTH_[A-Z_]+)'\);\n"
found=re.findall(pat,new,re.M);inv=re.sub(pat,'',new,flags=re.M)
inv=re.sub(r"^[ \t]*(?:let secondWidthDiagnostic=null;|if\(width===1440\)secondWidthDiagnostic='(?:click|reload)';)\n",'',inv,flags=re.M)
require(len(found)==20 and set(found)==set(C5_STAGES) and inv==old,'C5 exact browser inverse')
try:instrument_second_width(old.replace('    const verify=async trigger=>{','    missing_anchor;',1))
except ValueError:pass
else:raise ValueError('C5 browser anchor drift admitted')
fn=next(n for n in ast.parse(result).body if isinstance(n,ast.FunctionDef) and n.name=='summarize');ns={};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<pure-summary>','exec'),ns)
secret='SYNTHETIC_PRIVATE_SENTINEL';stages=C5_STAGES+('PRODUCER_ORDERS_FIRST_WIDTH_START',)
out=ns['summarize'](['JOINED_DIAG_STAGE '+s for s in stages]+['JOINED_DIAG_STAGE '+stages[0]]*3+['JOINED_DIAG_STAGE '+secret,'JOINED_DIAG_STAGE '+stages[1]+' '+secret,'JOINED_DIAG_CHILD_ERROR '+secret])
require(secret not in '\n'.join(out) and all(s+':'+('2' if s==stages[0] else '1') in out[0] for s in stages) and out[1]=='JOINED_DIAGNOSTIC_ERROR_CLASSES UNKNOWN','C5 fixed sanitized marker controls')
print('PASS C5 exact composed source and browser inverse, source/helper/anchor drift, 20 fixed markers, bounded sanitized output and syntax; native/browser NOT_RUN')
