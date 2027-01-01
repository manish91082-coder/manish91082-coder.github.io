"""Test the exact composed producer-orders browser and reverse the C13 additions."""
import ast
from hashlib import sha256
import runpy
import subprocess
import sys
import runner

sys.modules.pop('runner')
prior = runpy.run_path(str(runner.PRIOR/'check.py'))
ns = dict(prior['ns'])
src = runner.prepare()
nodes = [n for n in ast.parse(src).body if isinstance(n, ast.FunctionDef) and n.name=='instrument_reload_readback']
exec(compile(ast.Module(nodes, []), '<synthetic-only>', 'exec'), ns)
actual = ns['instrument_reload_readback'](prior['prior']['prior']['original'])
restored = actual
for old,new in reversed(runner.changes()):
    runner.require(restored.count(new)==1)
    restored = restored.replace(new, old, 1)
runner.require(restored == prior['actual'])
subprocess.run(['node','--check'],input=actual,text=True,check=True)
subprocess.run(['node',str(runner.HERE/'binding-test.cjs')],input=actual,text=True,check=True)
print('C13_BROWSER_SHA256',sha256(actual.encode()).hexdigest())
