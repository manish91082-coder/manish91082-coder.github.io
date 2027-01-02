#!/usr/bin/env python3
"""Offline structural stage verification, no actual deploy/authority."""
import argparse, hashlib,json,pathlib,shutil,subprocess,tempfile
p=argparse.ArgumentParser();p.add_argument('--bootstrap',required=True);p.add_argument('--app',required=True);p.add_argument('--packages',required=True);p.add_argument('--closed',required=True);p.add_argument('--archive',required=True);p.add_argument('--stage',required=True);a=p.parse_args()
boot=pathlib.Path(a.bootstrap).resolve();stage=pathlib.Path(a.stage).resolve();src=stage/'private-review-source'
def h(b):return hashlib.sha256(b).hexdigest()
raw=(stage/'NONDEPLOYABLE-STRUCTURAL-REVIEW.json').read_bytes();m=json.loads(raw)
assert set(x.name for x in stage.iterdir())=={'private-review-source','NONDEPLOYABLE-STRUCTURAL-REVIEW.json'}
assert all(m[k] is False for k in ('deployable','staging_ready','production_ready','independent_admission_verified','dependencies_installed','platform_config_created')) and m['public_static_files']==0
files={str(x.relative_to(src)):x for x in src.rglob('*') if x.is_file()}
assert set(files)==set(m['files']) and len(files)==339
for n,x in files.items():
 assert not x.is_symlink() and h(x.read_bytes())==m['files'][n]['sha256'] and x.stat().st_size==m['files'][n]['size']
assert not any(x.is_symlink() for x in src.rglob('*'))
assert not (src/'node_modules').exists()
print('PASS every staged private file hash; 339 exact, no deploy config/node_modules/public tree')
imports=[n for n,x in m['files'].items() if x['class']=='RUNTIME_IMPORT']
assert len(imports)==53
for n in imports:subprocess.run(['node','--check',str(src/n)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
print('PASS 53 actual runtime source syntax checks')
manifest=h((boot/'SHA256SUMS').read_bytes())
def cmd(out,**updates):
 v={'--application-repo':a.app,'--package-repo':a.packages,'--closed-dir':a.closed,'--closed-archive':a.archive,'--out':str(out),'--bootstrap-manifest-sha':manifest};v.update(updates)
 return ['node',str(boot/'stage-private-function.mjs'),'--review-only',*[item for k,w in v.items() for item in (k,w)]]
def deny(label,args,out=None):
 r=subprocess.run(args,capture_output=True);assert r.returncode!=0 and b'GS_PRIVATE_STRUCTURAL_STAGE_DENIED' in r.stderr
 if out:assert not out.exists()
 print('PASS denied '+label)
with tempfile.TemporaryDirectory(prefix='gs-structural-stage-tests-') as td:
 d=pathlib.Path(td)
 other=d/'repeat'
 subprocess.run(cmd(other),check=True,stdout=subprocess.DEVNULL)
 assert (other/'NONDEPLOYABLE-STRUCTURAL-REVIEW.json').read_bytes()==raw
 print('PASS deterministic repeated structural marker')
 deny('deploy mode',cmd(d/'deploy')[:2]+['--deploy']+cmd(d/'deploy')[3:],d/'deploy')
 deny('wrong bootstrap manifest',cmd(d/'wrongmanifest',**{'--bootstrap-manifest-sha':'0'*64}),d/'wrongmanifest')
 deny('wrong application snapshot',cmd(d/'wrongapp',**{'--application-repo':a.packages}),d/'wrongapp')
 deny('wrong package snapshot',cmd(d/'wrongpkg',**{'--package-repo':a.app}),d/'wrongpkg')
 deny('wrong closed archive',cmd(d/'wrongzip',**{'--closed-archive':str(stage/'NONDEPLOYABLE-STRUCTURAL-REVIEW.json')}),d/'wrongzip')
 deny('existing output',cmd(other))
 cl=d/'closed';shutil.copytree(a.closed,cl)
 (cl/'rich-city-build.js').write_bytes(b'export const RICH_CITY_BUILD={enabled:true};\n')
 deny('tampered closed asset',cmd(d/'changedclosed',**{'--closed-dir':str(cl)}),d/'changedclosed')
 shutil.copyfile(pathlib.Path(a.closed)/'rich-city-build.js',cl/'rich-city-build.js')
 (cl/'rich-city-build.js').unlink();(cl/'rich-city-build.js').symlink_to(pathlib.Path(a.closed).resolve()/'rich-city-build.js')
 deny('closed asset symlink',cmd(d/'symlink',**{'--closed-dir':str(cl)}),d/'symlink')
 bad=d/'modified-bootstrap';shutil.copytree(boot,bad)
 (bad/'runtime-inventory.json').write_text('{}')
 args=cmd(d/'badboot');args[1]=str(bad/'stage-private-function.mjs');deny('bootstrap inventory tamper',args,d/'badboot')
print('PASS all actual structural materialization negatives; no deployment output')
