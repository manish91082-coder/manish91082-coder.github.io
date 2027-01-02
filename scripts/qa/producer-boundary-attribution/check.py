"""Exact composed synthetic source equivalence, no runtime/remote operations."""
import ast,sys,runpy,subprocess,json
from hashlib import sha256
from c12_compose import *
base,output,insert,labels,t=prepare();need(output.replace(insert+ANCHOR,ANCHOR,1).replace(labels+SUMMARY_MARK,SUMMARY_MARK,1)==base,'INVERSE')
sys.path.insert(0,str(PARENT.parent));prior=runpy.run_path(str(PARENT.parent/'check.py'))
ns=dict(prior['ns']);nodes=[n for n in ast.parse(output).body if isinstance(n,ast.FunctionDef) and n.name in ('instrument_reload_readback','summarize')];exec(compile(ast.Module(nodes,[]),'<c12-composed-source-only>','exec'),ns)
actual=ns['instrument_reload_readback'](prior['prior']['original']);expected=t['instrument'](prior['browser']);need(actual==expected,'REVIEWED_TRANSFORM_EQUIVALENCE')
need(sha256(actual.encode()).hexdigest()=='bce072db64e8e268cb7deafecb61738fdd85cd900df40cfb7d43221a2c0259b6','BROWSER_PIN')
need(t['inverse'](actual)==prior['browser'],'BROWSER_INVERSE')
summary=ns['summarize'](['JOINED_DIAG_STAGE '+x for x in (*t['LABELS'],'RAW_SENTINEL')]);need(all(x+':1' in summary[0] for x in t['LABELS']) and 'RAW_SENTINEL' not in str(summary),'SUMMARY_SCOPE')
subprocess.run(['node','--check'],input=actual,text=True,check=True)
print('C12 COMPOSED PASS',json.dumps({'prior_program':sha256(base.encode()).hexdigest(),'program':sha256(output.encode()).hexdigest(),'browser':sha256(actual.encode()).hexdigest(),'fixed_markers':len(t['LABELS']),'source_only':True,'native_admitted':False}))
