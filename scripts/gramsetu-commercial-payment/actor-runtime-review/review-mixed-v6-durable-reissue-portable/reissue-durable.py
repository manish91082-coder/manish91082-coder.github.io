"""Derive UNEXECUTED local TEST durable fixture for exact independently reviewed successor.
No host, credentials, source edits, runtime enablement or evidence relabel.
Run with Python3 in CI; output directory must be new.
"""
import argparse,hashlib,json,re,subprocess,zipfile
from pathlib import Path,PurePosixPath

p=argparse.ArgumentParser()
for name in ('package','repo','source','tree','archive','archive-sha','manifest-sha','out','extract'):
 p.add_argument('--'+name,required=True)
a=p.parse_args();base=Path(a.package);repo=Path(a.repo);archive=Path(a.archive);out=Path(a.out);extract=Path(a.extract)
sha=lambda b:hashlib.sha256(b).hexdigest()
oldSource='77813e1d35cb6e5778e09ac3d8d9ad3f3db41d6d';oldArchive='6ced5b2a80d0218f4acd178ebc5949be728751160d4608f672840cebc6b3fedf';oldManifest='bcf1dc33bc532455bf284603085c06bc9a1927534c5665d4aefa271a1c163ec2';oldRoute='d7b4bdda79a9dd450e780d1f11964a58a76b7801782dcecc52cba5b466e2482a'
packageSha='892c1b66ff4b9ff666ef0758ef721fca7f2e72468660df2e9b9285f1031d88d5';uiSha='36109c6f48fa10eb9d4a96341ca8f94a33b7cfd3de5543d99b9a1b9d74c794f1';buildSha='a9f4a98531d8ea8e912f6e75ea535d2df963a12745bc805add8f3d95d6e38aa3';shellSha='e119d7d3aee00ed969b255e338849d4b64ad709e7daaa7716f40034abf2e9c65'
files=['SQL.json','fence.mjs','mixed-native-quote-reserve.sql','mixed-native-v2-original.mjs','mixed-native-v2.mjs','native-transport-review.py','native-worker-original.mjs','native-worker.mjs','rich-mixed-native-v2.mjs','rich-v3-browser.py','verify-native.mjs']
def git(*args):return subprocess.check_output(['git','-C',str(repo),*args])
def name_ok(n):
 q=PurePosixPath(n);return isinstance(n,str) and n and q.as_posix()==n and not q.is_absolute() and not any(x in ('','.','..') for x in q.parts) and '\\' not in n
def digest(v):return sha(json.dumps(v,sort_keys=True,separators=(',',':')).encode())
assert not out.exists() and not extract.exists() and out.resolve()!=extract.resolve()
assert not out.resolve().is_relative_to(extract.resolve()) and not extract.resolve().is_relative_to(out.resolve())
rawsum=(base/'SHA256SUMS').read_bytes();assert sha(rawsum)==packageSha
pins={}
for ln in rawsum.decode().splitlines():
 h,n=ln.split('  ',1);assert '/' not in n and n not in pins and re.fullmatch('[a-f0-9]{64}',h);assert sha((base/n).read_bytes())==h,n;pins[n]=h
assert set(pins)==set(files)|{'README.md'} and pins['rich-mixed-native-v2.mjs']==uiSha
assert re.fullmatch('[0-9a-f]{40}',a.source) and re.fullmatch('[0-9a-f]{40}',a.tree) and re.fullmatch('[0-9a-f]{64}',a.archive_sha) and re.fullmatch('[0-9a-f]{64}',a.manifest_sha)
assert a.source!=oldSource and a.archive_sha!=oldArchive and a.manifest_sha!=oldManifest
assert git('cat-file','-t',a.source).strip()==b'commit' and git('rev-parse',a.source+'^{tree}').decode().strip()==a.tree
assert sha(archive.read_bytes())==a.archive_sha
prefix='gramsetu/marketplace/'
with zipfile.ZipFile(archive) as z:
 raw=z.read(prefix+'review-manifest.json');assert sha(raw)==a.manifest_sha;m=json.loads(raw)
 assert m['source_sha']==a.source and m['version']=='GS_RICH_CLOSED_REVIEW_V6_0' and m['mode']=='DEFAULT_CLOSED_REVIEW'
 for k in ('deployable','production_ready','external_connections_allowed','server_runtime_included','private_visual_supplement_included'):assert m[k] is False,k
 assert len(m['files'])==len(m['source_files'])==152 and len(z.namelist())==153
 assert len(set(z.namelist()))==153 and set(z.namelist())=={prefix+n for n in m['files']}|{prefix+'review-manifest.json'}
 assert set(m['files'])^set(m['source_files'])=={'index.html','rich-city-index.html'}
 for n,h in m['files'].items():
  assert name_ok(n) and re.fullmatch('[a-f0-9]{64}',h) and sha(z.read(prefix+n))==h,n
 for n,h in m['source_files'].items():
  assert name_ok(n) and re.fullmatch('[a-f0-9]{64}',h) and sha(git('show',a.source+':'+prefix+n))==h,n
 for n in set(m['files'])&set(m['source_files']):assert m['files'][n]==m['source_files'][n],n
 for n,h in [('rich-mixed-native-v2.mjs',uiSha),('rich-city-build.js',buildSha),('rich-city-shell.js',shellSha)]:assert m['files'][n]==m['source_files'][n]==h,n
 build=z.read(prefix+'rich-city-build.js').decode();shell=z.read(prefix+'rich-city-shell.js').decode()
 flags=[ln for ln in build.splitlines() if ln.startswith('export ')]
 assert len(flags)==41 and len(set(flags))==41 and all(re.fullmatch(r'export const RICH_CITY_[A-Z0-9_]+\s*=\s*null;',ln) for ln in flags)
 assert 'export const RICH_CITY_MIXED_NATIVE_V2_UI_BUILD=null;' in flags and "['RICH_CITY_MIXED_NATIVE_V2_UI_BUILD','https://gs-mixed-native.invalid',['/workspace/customer/cart','/workspace/customer/orders'],mountMixedNativeV2]" in shell
 # Exact canonical source now embeds the reviewed product module (not overlay).
 assert z.read(prefix+'rich-mixed-native-v2.mjs')==(base/'rich-mixed-native-v2.mjs').read_bytes()
 registry={'archiveSha256':oldArchive,'mode':'test','mounted':False,'operations':['QUOTE','RESERVE','GROUP_STATUS','LINE_STATUS'],'presentation':'GS_MIXED_BAG_QUOTE_REVIEW_V1','sourceSha':oldSource,'version':'GS_MIXED_NATIVE_SCOPE_LOCAL_V3'}
 assert digest(registry)==oldRoute;registry.update(sourceSha=a.source,archiveSha256=a.archive_sha);route=digest(registry)
 # Bind only exact known historical pin positions, not arbitrary source strings.
 replacements={oldSource:a.source,oldArchive:a.archive_sha,oldManifest:a.manifest_sha,oldRoute:route}
 rebound={'fence.mjs':(1,1,0,1),'mixed-native-quote-reserve.sql':(1,1,0,1),'mixed-native-v2-original.mjs':(1,1,0,1),'mixed-native-v2.mjs':(1,1,0,1),'native-transport-review.py':(1,1,1,1)}
 derived={}
 for n in files:
  s=(base/n).read_text();counts=tuple(s.count(k) for k in replacements);assert counts==rebound.get(n,(0,0,0,0)),(n,counts)
  for k,v in replacements.items():s=s.replace(k,v)
  if n=='rich-v3-browser.py':
   # Reissue uses actual exact product archive module, never an overlay substitute.
   line="  if rel=='rich-mixed-native-v2.mjs':return r.fulfill(content_type='text/javascript',body=(Path(__file__).parent/'rich-mixed-native-v2.mjs').read_bytes())"
   assert s.count(line)==1;s=s.replace(line,"  if rel=='rich-mixed-native-v2.mjs':assert (self.closed/rel).read_bytes()==(Path(__file__).parent/rel).read_bytes()")
  target='native-review.py' if n=='native-transport-review.py' else n;derived[target]=s.encode()
 derived['ROUTE-REGISTRY.json']=(json.dumps(registry,sort_keys=True,separators=(',',':'))+'\n').encode()
 out.mkdir(parents=True,exist_ok=False);extract.mkdir(parents=True,exist_ok=False)
 for name,b in derived.items():(out/name).write_bytes(b)
 for n in list(m['files'])+['review-manifest.json']:
  dst=extract/n;dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(z.read(prefix+n))
 record={'state':'UNEXECUTED_REISSUE','origin_package_manifest':packageSha,'source':a.source,'tree':a.tree,'archive':a.archive_sha,'manifest':a.manifest_sha,'route':route,'uiModule':uiSha,'build':buildSha,'shell':shellSha,'null_flags':41,'source_files':152,'archive_files':153,'files':{n:sha(b) for n,b in sorted(derived.items())}}
 (out/'REBIND-PINS.json').write_text(json.dumps(record,indent=2,sort_keys=True)+'\n');print(json.dumps(record,indent=2,sort_keys=True))
