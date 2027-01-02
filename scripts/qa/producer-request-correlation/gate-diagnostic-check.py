"""Verify fixed, private-safe second-width diagnostic outcomes in the exact composed TEST source."""
from pathlib import Path
import ast
import runpy
import subprocess
import sys
HERE=Path(__file__).resolve().parent
if str(HERE) not in sys.path: sys.path.insert(0,str(HERE))
def need(v):
    if not v:raise ValueError('PRODUCER_GATE_DIAGNOSTIC_CHECK_FAILED')
# Reuse the complete existing predecessor/source-inverse/actual composer checks.
ns=runpy.run_path(str(HERE/'check.py'))
subprocess.run(['node','--disable-proto=throw',str(HERE/'gate-diagnostic-test.cjs')],input=ns['actual'],text=True,check=True)
functions=[n for n in ast.parse(ns['src']).body if isinstance(n,ast.FunctionDef) and n.name=='summarize']
need(len(functions)==1)
summary={}
exec(compile(ast.Module(functions,[]),'<fixed-marker-summary>','exec'),summary)
labels=tuple('PRODUCER_GATE_'+name+'_'+code for name in ('PERMISSION','LISTING') for code in
    ('DUPLICATE_REQUEST','MATCHER_THROW','HTTP_FAILURE','REQUEST_FAILED','READ_THROW','TIMEOUT_NO_REQUEST',
     'TIMEOUT_WAIT_RESPONSE','TIMEOUT_WAIT_BODY','CAPTURED_BODY_OR_DECODE'))+('PRODUCER_GATE_TRIGGER_REJECTED',)
lines=['JOINED_DIAG_STAGE '+label for label in labels]
output=summary['summarize'](lines*3+['JOINED_DIAG_STAGE PRODUCER_GATE_PERMISSION_FAKE_SECRET','DO_NOT_EMIT_RAW_PAYLOAD'])
need(all(label+':2' in output[0] for label in labels))
need(all('FAKE_SECRET' not in v and 'RAW_PAYLOAD' not in v for v in output))
print('PASS 19 fixed labels, capped counts and unknown/raw-text rejection')
