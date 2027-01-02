"""Exact E04 local TEST reissue preparation only; no native execution."""
import argparse,hashlib,json,zipfile
from pathlib import Path
def h(b):return hashlib.sha256(b).hexdigest()
def need(x,s):
    if not x:raise ValueError(s)
ap=argparse.ArgumentParser()
ap.add_argument('--proven-package',required=True,type=Path)
ap.add_argument('--proven-sha',required=True)
ap.add_argument('--source-root',required=True,type=Path)
ap.add_argument('--source-sha',required=True)
ap.add_argument('--archive',required=True,type=Path)
ap.add_argument('--archive-sha',required=True)
ap.add_argument('--manifest-sha',required=True)
ap.add_argument('--out',required=True,type=Path)
a=ap.parse_args();p=a.proven_package
need(len(a.source_sha)==40 and all(c in '0123456789abcdef' for c in a.source_sha),'source identity invalid')
need(not a.out.exists(),'new owned output required')
need(h((p/'SHA256SUMS').read_bytes())==a.proven_sha,'proven package manifest mismatch')
for line in (p/'SHA256SUMS').read_text().splitlines():
    digest,name=line.split('  ',1);need(h((p/name).read_bytes())==digest,'proven file mismatch '+name)
# A different source pin is NOT silently updated: inspect/review first.
for line in (p/'SOURCE-PINS.sha256').read_text().splitlines():
    digest,name=line.split('  ',1);need(h((a.source_root/name).read_bytes())==digest,'reviewed source changed; new independent review required '+name)
need(h(a.archive.read_bytes())==a.archive_sha,'archive mismatch')
with zipfile.ZipFile(a.archive) as z:
    prefix='gramsetu/marketplace/'
    raw=z.read(prefix+'review-manifest.json')
    need(h(raw)==a.manifest_sha,'manifest mismatch')
    m=json.loads(raw)
    need(m['source_sha']==a.source_sha and m['production_ready'] is False and m['deployable'] is False and m['mode']=='DEFAULT_CLOSED_REVIEW','not exact closed archive')
    need(len(z.namelist())==len(m['files'])+1 and len(set(z.namelist()))==len(z.namelist()),'archive inventory mismatch')
    for n,d in m['files'].items():need(h(z.read(prefix+n))==d,'asset hash mismatch '+n)
    for n,d in m['source_files'].items():need(h((a.source_root/prefix/n).read_bytes())==d,'source hash mismatch '+n)
a.out.mkdir(parents=True)
pairs=[('ad4e7b2f806f6db841d63d480755aba113a35d11',a.source_sha),('4dcf59a8416754f0a94634df9c2148475e9e1911d63563e2b72c76db636435c9',a.archive_sha),('bec837059ff03db85d83548ba103d04d4c08cbc4cd5e7f3150bb561ed9f69d6c',a.manifest_sha)]
for n in ['runner.patch','signed-fixture-current.patch','browser.cjs','native_browser.py','SOURCE-PINS.sha256']:
    s=(p/n).read_text()
    if n in ('signed-fixture-current.patch','browser.cjs'):
        for old,new in pairs:s=s.replace(old,new)
    (a.out/n).write_text(s)
pins={'status':'UNEXECUTED_REISSUE','source':a.source_sha,'archive':a.archive_sha,'manifest':a.manifest_sha,'files':{f.name:h(f.read_bytes()) for f in sorted(a.out.iterdir())}}
(a.out/'REBIND-PINS.json').write_text(json.dumps(pins,indent=2)+'\n')
print(json.dumps(pins,indent=2))
