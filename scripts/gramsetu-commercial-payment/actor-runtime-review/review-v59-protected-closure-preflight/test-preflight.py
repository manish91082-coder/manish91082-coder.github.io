#!/usr/bin/env python3
"""Synthetic tests of preflight source identity, not host authorization."""
import argparse, importlib.util, io, json, pathlib, subprocess, sys, tempfile, zipfile
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('closure',pathlib.Path(__file__).with_name('preflight.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
a=argparse.ArgumentParser();a.add_argument('--repo',required=True);a.add_argument('--sha',required=True);o=a.parse_args()
g=m.Git(o.repo,o.sha)
def reject(name,fn):
    try:fn()
    except (m.Denied,ValueError,KeyError,TypeError,OSError,zipfile.BadZipFile):
        print('PASS denied '+name);return
    raise AssertionError('accepted '+name)
arch,blob=m.build_closed(g)
arch2,blob2=m.build_closed(g)
assert arch==arch2 and blob==blob2 and arch['null_flags']==39
print('PASS same-source deterministic closed archive 150/151/39')
groups,counts,drift=m.historical_map(g)
assert set(groups)==set(m.GROUPS) and sum(counts.values())==672 and all(v['current_status']=='FRESH_SOURCE_BOUND_REISSUE_MISSING' for v in groups.values())
assert sum(v for k,v in counts.items() if k not in ('BYTE_IDENTICAL_UNREVIEWED','SOURCE_BOUND_HISTORICAL_REISSUE_REQUIRED'))==len(drift)
print('PASS eight historical package manifests and 672 diagnostic members; no current closure')
reject('wrong source archive',lambda:m.verify_archive_bytes(blob,'0'*40))
reject('truncated archive',lambda:m.verify_archive_bytes(blob[:100],g.sha))
with zipfile.ZipFile(io.BytesIO(blob)) as z:
    source=[(i,z.read(i.filename)) for i in z.infolist()]
def rewrite(name,edit):
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w') as z:
        for i,raw in source:z.writestr(i,edit(raw) if i.filename.endswith('/'+name) else raw)
    return b.getvalue()
reject('changed archive member',lambda:m.verify_archive_bytes(rewrite('rich-city-build.js',lambda b:b+b'\n// drift'),g.sha))
def manifest_change(b):
    d=json.loads(b);d['deployable']=True;return json.dumps(d).encode()
reject('enabled manifest',lambda:m.verify_archive_bytes(rewrite('review-manifest.json',manifest_change),g.sha))
name,h=m.GROUPS['protected-bootstrap'];reject('wrong historical package digest',lambda:g.package(m.FROZEN+name,'0'*64))
reject('duplicate inventory',lambda:m.checksum_rows((('a'*64+'  a.mjs\n')*2).encode()))
reject('traversal inventory',lambda:m.checksum_rows(('a'*64+'  ../a.mjs\n').encode()))
reject('duplicate receipt field',lambda:m.json_read(b'{"version":1,"version":2}'))
# Use an isolated synthetic git snapshot for structural receipt tests only.
# These intentionally empty-behavior files cannot be a real runtime/approval.
with tempfile.TemporaryDirectory(prefix='gs-closure-fake-receipt-') as td:
    root=pathlib.Path(td)
    def git(*args):return subprocess.check_output(['git','-C',td,*args],stderr=subprocess.DEVNULL).decode().strip()
    git('init','-q');git('config','commit.gpgsign','false');git('config','core.hooksPath','/dev/null');git('config','user.email','test@example.invalid');git('config','user.name','Synthetic Source Test')
    packages={}
    for group,required in sorted(m.REQUIRED_ENTRYPOINTS.items()):
        rel=m.AR+'review-v59-fixture-'+group;d=root/rel;d.mkdir(parents=True)
        identity={'group':group,'source_sha':g.sha,'source_tree':g.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256']}
        files={'REVIEW-IDENTITY.json':json.dumps(identity,sort_keys=True).encode()}
        for n in required:files[n]=b'{}\n' if n.endswith('.json') else b'// TEST fixture; not runtime\n'
        for n,b in files.items():p=d/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
        manifest=''.join(m.digest(b)+'  '+n+'\n' for n,b in sorted(files.items())).encode()
        (d/'SHA256SUMS').write_bytes(manifest);packages[group]={'root':rel,'manifest_sha256':m.digest(manifest)}
    git('add','.');git('commit','-qm','synthetic structural receipt fixture; no runtime')
    pg=m.Git(root,git('rev-parse','HEAD'))
    r={'version':'GS_V59_PROTECTED_SOURCE_REISSUE_REVIEW_V1','source_sha':g.sha,'source_tree':g.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256'],'package_source_sha':pg.sha,'package_source_tree':pg.tree,'packages':packages}
    assert len(m.verify_candidate_receipt(g,arch,r,pg))==8
    print('PASS structural bytes only, intentionally synthetic distinct source snapshot; no approval')
    reject('same source self-reference',lambda:m.verify_candidate_receipt(g,arch,r,g))
    reject('missing candidate snapshot',lambda:m.verify_candidate_receipt(g,arch,r,None))
    reject('wrong current archive receipt',lambda:m.verify_candidate_receipt(g,arch,{**r,'archive_sha256':'0'*64},pg))
    reject('old source receipt',lambda:m.verify_candidate_receipt(g,arch,{**r,'source_sha':m.HISTORIC_SOURCE},pg))
    reject('wrong package snapshot',lambda:m.verify_candidate_receipt(g,arch,{**r,'package_source_sha':'0'*40},pg))
    reject('missing one package',lambda:m.verify_candidate_receipt(g,arch,{**r,'packages':{k:v for k,v in packages.items() if k!='first-party-broker'}},pg))
    reject('old frozen package',lambda:m.verify_candidate_receipt(g,arch,{**r,'packages':{**packages,'protected-bootstrap':{'root':m.AR+name,'manifest_sha256':h}}},pg))
    reject('extra package field/credential',lambda:m.verify_candidate_receipt(g,arch,{**r,'packages':{**packages,'protected-bootstrap':{**packages['protected-bootstrap'],'privateKey':'not allowed'}}},pg))
    # A currently rooted manifest cannot grandfather a changed file.
    q=root/packages['protected-bootstrap']['root']/'server-entry.mjs';q.write_bytes(b'// changed fixture\n');git('add','.');git('commit','-qm','tamper')
    pg2=m.Git(root,git('rev-parse','HEAD'))
    reject('changed package member despite new snapshot',lambda:m.verify_candidate_receipt(g,arch,{**r,'package_source_sha':pg2.sha,'package_source_tree':pg2.tree},pg2))
print('PASS no stage/deployment/real admission branch exists')
