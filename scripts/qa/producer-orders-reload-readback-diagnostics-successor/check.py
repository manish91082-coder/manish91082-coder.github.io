"""Exact source-only C6 check; never executes the driver or browser."""
import ast,hashlib,re,subprocess,sys
from pathlib import Path
from caller import programs,pinned
from stage6 import C6_STAGES,C6_OLD,C6_SPLIT,instrument_reload_readback
from build import derive

folder=Path(__file__).resolve().parent;root=folder.parents[2]
def require(value,label):
    if not value: raise ValueError(label)
driver,base,c3,c4,prior,result=programs(folder)
helper=(folder/'stage6.py').read_text()
addition=''.join("        ('"+s+"', 'JOINED_DIAG_STAGE "+s+"'),\n" for s in C6_STAGES)
inverse=result.replace('\n'+helper+'\n\ndef replay(work, sha):','\ndef replay(work, sha):',1).replace(addition,'',1).replace('    files["browser.cjs"] = instrument_reload_readback(instrument_second_width(instrument_producer_orders(instrument_browser(files["browser.cjs"]))))\n','    files["browser.cjs"] = instrument_second_width(instrument_producer_orders(instrument_browser(files["browser.cjs"])))\n',1)
require(inverse==prior,'C6 exact Python inverse')
for t,s in ((prior+' ',helper),(prior,helper+' ')):
    try:derive(t,s)
    except ValueError:pass
    else:raise ValueError('C6 source/helper drift admitted')
# Pure existing composition only; do not execute any runner or browser.
parsed=ast.parse(base);fn=next(n for n in parsed.body if isinstance(n,ast.FunctionDef) and n.name=='producer_orders_review');ns={'require':require};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<pure-producer-helper>','exec'),ns)
fixture=root/'scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e09-c13-portable-v2';files={p.name:p.read_text() for p in [*fixture.glob('*.py'),fixture/'browser.cjs']};ns.update(files=files,hashlib=hashlib,sha='a'*40,archive='b'*64,manifest='c'*64)
start=base.index('    browser = files["browser.cjs"]');end=base.index('    files["commerce_stage.py"] += SUPPORT',base.index('PASS original Ops published catalogue readback ',start));exec('if True:\n'+base[start:end],ns)
c3=pinned(folder.parent/'producer-orders-diagnostics-successor/diagnostics.py','73f503e0e3e083778f22e09922de1ab6a33d237b8977ce3ab9685f15e7758f8b')
c4=pinned(folder.parent/'producer-orders-stage-diagnostics-successor/stage4.py','e0b8ee42314845422bf8c3324d807d1dc15b8a506faf1bc98529c2acdb5b28f6')
c5=pinned(folder.parent/'producer-orders-second-width-diagnostics-successor/stage5.py','6c433a5b8b9a20e88d2cb3d9dd6007e7b6b9e815604c8cb36bfe8c2322ddd5d8')
old=c5['instrument_second_width'](c4['instrument_producer_orders'](c3['instrument_browser'](ns['files']['browser.cjs'])))
require(hashlib.sha256(old.encode()).hexdigest()=='15d5352b2323954c53c8d70c86bf09b85f230dda92cca76aaca56939d569ff47','C5 actual pure browser pin')
new=instrument_reload_readback(old)
require(hashlib.sha256(new.encode()).hexdigest()=='6b1d5ec2716653129b13d46dbd1855e9c78980b8bb7de6acb3267c90924fcabc','C6 actual pure browser pin')
subprocess.run(['node','--check'],input=new,text=True,check=True)
pat=r"^[ \t]*if\(secondWidthDiagnostic==='reload'\)console\.error\('JOINED_DIAG_STAGE ("+'|'.join(C6_STAGES)+r")'\);\n"
found=re.findall(pat,new,re.M);inv=re.sub(pat,'',new,flags=re.M).replace(C6_SPLIT,C6_OLD,1)
require(len(found)==8 and set(found)==set(C6_STAGES) and inv==old,'C6 exact browser inverse')
try:instrument_reload_readback(old.replace(C6_OLD,C6_OLD+C6_OLD,1))
except ValueError:pass
else:raise ValueError('C6 browser anchor drift admitted')
fn=next(n for n in ast.parse(result).body if isinstance(n,ast.FunctionDef) and n.name=='summarize');ns={};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<pure-summary>','exec'),ns)
secret='SYNTHETIC_PRIVATE_SENTINEL';stages=C6_STAGES+('PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_RESPONSES','PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_NATIVE_ROWS','PRODUCER_ORDERS_FIRST_WIDTH_START')
out=ns['summarize'](['JOINED_DIAG_STAGE '+s for s in stages]+['JOINED_DIAG_STAGE '+stages[0]]*3+['JOINED_DIAG_STAGE '+secret,'JOINED_DIAG_STAGE '+stages[1]+' '+secret,'JOINED_DIAG_CHILD_ERROR '+secret])
require(secret not in '\n'.join(out) and all(s+':'+('2' if s==stages[0] else '1') in out[0] for s in stages) and out[1]=='JOINED_DIAGNOSTIC_ERROR_CLASSES UNKNOWN','C6 fixed sanitized marker controls')
print('PASS C6 exact composed source and browser inverse, source/helper/anchor drift, eight fixed markers, bounded sanitized output and syntax; native/browser NOT_RUN')
