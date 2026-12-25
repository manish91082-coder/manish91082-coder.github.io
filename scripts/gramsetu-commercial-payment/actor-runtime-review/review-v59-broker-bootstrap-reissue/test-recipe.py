#!/usr/bin/env python3
"""Source-only broker/bootstrap recipe tests. No runtime/store/key/host authority."""
import argparse, importlib.util, json, pathlib, shutil, subprocess, sys, tempfile
sys.dont_write_bytecode=True
sp=importlib.util.spec_from_file_location('recipe',pathlib.Path(__file__).with_name('recipe.py'))
r=importlib.util.module_from_spec(sp);sp.loader.exec_module(r)
p=argparse.ArgumentParser();p.add_argument('--preflight',required=True);p.add_argument('--repo',required=True);p.add_argument('--sha',required=True);p.add_argument('--broker',required=True);a=p.parse_args()
m=r.load_preflight(a.preflight);g=m.Git(a.repo,a.sha);arch,_=m.build_closed(g)
manifest=r.check_broker(m,g,arch,a.broker)
boot=r.bootstrap_plan(m,g,arch)
assert boot['state']=='BLOCKED_7_FRESH_SIBLINGS_AND_CURRENT_BOOTSTRAP_REVIEW' and not boot['deployment_ready'] and not boot['independent_admission_verified']
print('PASS current broker bytes and bootstrap gate')
def reject(label,fn):
    try:fn()
    except (m.Denied,ValueError,KeyError,TypeError,OSError):print('PASS denied '+label);return
    raise AssertionError('accepted '+label)
def rewrite_manifest(d):
    old=m.checksum_rows((d/'SHA256SUMS').read_bytes());(d/'SHA256SUMS').write_bytes(''.join(m.digest((d/n).read_bytes())+'  '+n+'\n' for n in sorted(old)).encode())
with tempfile.TemporaryDirectory(prefix='gs-broker-source-test-') as td:
    root=pathlib.Path(td); rebuilt=root/'rebuilt'
    assert r.build_broker(m,g,arch,rebuilt)['candidate_manifest_sha256']==manifest
    assert r.check_broker(m,g,arch,rebuilt)==manifest
    print('PASS deterministic broker candidate source manifest')
    reject('existing output',lambda:r.build_broker(m,g,arch,rebuilt))
    reject('output inside working source',lambda:r.build_broker(m,g,arch,g.repo/'never-create'))
    for name in ('stale_identity','changed_runtime','source_pin','extra_member','symlink'):
        d=root/name;shutil.copytree(rebuilt,d)
        if name=='stale_identity':
            j=json.loads((d/'REVIEW-IDENTITY.json').read_bytes());j['source_sha']=m.HISTORIC_SOURCE;(d/'REVIEW-IDENTITY.json').write_bytes(r.canonical(m,j));rewrite_manifest(d)
        if name=='changed_runtime':
            q=d/'store.mjs';q.write_bytes(q.read_bytes()+b'\n// drift');rewrite_manifest(d)
        if name=='source_pin':
            q=d/'SOURCE-PINS.sha256';q.write_bytes(q.read_bytes().replace(m.digest(g.read(m.PACK)).encode(),b'0'*64));rewrite_manifest(d)
        if name=='extra_member':(d/'unexpected').write_text('test only')
        if name=='symlink':
            q=d/'contract.mjs';q.unlink();q.symlink_to(rebuilt/'contract.mjs')
        reject(name,lambda:r.check_broker(m,g,arch,d))
    # A separate source snapshot with dummy non-runtime modules is a structural
    # receipt test only. The actual broker source is copied without modification.
    repo=root/'receipt-fixture';repo.mkdir()
    def git(*args):return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.DEVNULL).decode().strip()
    git('init','-q');git('config','commit.gpgsign','false');git('config','core.hooksPath','/dev/null');git('config','user.name','Synthetic Scope Test');git('config','user.email','test@example.invalid')
    packages={}
    for group,required in sorted(m.REQUIRED_ENTRYPOINTS.items()):
        if group=='protected-bootstrap':continue
        rel=m.AR+'review-v59-fixture-'+group;d=repo/rel;d.parent.mkdir(parents=True,exist_ok=True)
        if group=='first-party-broker':
            shutil.copytree(rebuilt,d);digest=m.digest((d/'SHA256SUMS').read_bytes())
        else:
            d.mkdir();files={'REVIEW-IDENTITY.json':r.canonical(m,r.identity(g,arch,group))}
            files.update({n:b'{}\n' if n.endswith('.json') else b'// structural test only, not runtime\n' for n in required})
            for n,b in files.items():q=d/n;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(b)
            raw=''.join(m.digest(b)+'  '+n+'\n' for n,b in sorted(files.items())).encode();(d/'SHA256SUMS').write_bytes(raw);digest=m.digest(raw)
        packages[group]={'root':rel,'manifest_sha256':digest}
    git('add','.');git('commit','-qm','structural test only; no host')
    pg=m.Git(repo,git('rev-parse','HEAD'))
    receipt={'version':'GS_V59_PROTECTED_BOOTSTRAP_INPUT_REVIEW_V1','source_sha':g.sha,'source_tree':g.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256'],'package_source_sha':pg.sha,'package_source_tree':pg.tree,'packages':packages}
    result=r.bootstrap_plan(m,g,arch,receipt,pg)
    assert len(result['verified_candidate_source_siblings'])==7 and not result['staging_ready'] and not result['independent_admission_verified']
    print('PASS structural seven sibling bytes only; bootstrap still blocked')
    reject('unknown receipt fields',lambda:r.bootstrap_plan(m,g,arch,{**receipt,'privateKey':'not authorized'},pg))
    reject('old source receipt',lambda:r.bootstrap_plan(m,g,arch,{**receipt,'source_sha':m.HISTORIC_SOURCE},pg))
    reject('wrong closed archive',lambda:r.bootstrap_plan(m,g,arch,{**receipt,'archive_sha256':'0'*64},pg))
    reject('same original source snapshot',lambda:r.bootstrap_plan(m,g,arch,receipt,g))
    reject('missing sibling',lambda:r.bootstrap_plan(m,g,arch,{**receipt,'packages':{k:v for k,v in packages.items() if k!='payment-pg'}},pg))
    n,h=m.GROUPS['rich-dispatcher'];reject('historical dispatcher transplant',lambda:r.bootstrap_plan(m,g,arch,{**receipt,'packages':{**packages,'rich-dispatcher':{'root':m.AR+n,'manifest_sha256':h}}},pg))
    target=repo/packages['rich-dispatcher']['root']/'bounds.mjs';target.write_bytes(b'// drift\n');git('add','.');git('commit','-qm','tamper test')
    pg2=m.Git(repo,git('rev-parse','HEAD'))
    reject('changed sibling member',lambda:r.bootstrap_plan(m,g,arch,{**receipt,'package_source_sha':pg2.sha,'package_source_tree':pg2.tree},pg2))
print('PASS no real bootstrap output or authority')
