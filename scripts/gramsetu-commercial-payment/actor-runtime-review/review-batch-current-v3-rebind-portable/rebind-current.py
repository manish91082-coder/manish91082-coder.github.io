"""Derive only the five isolated harness files from exact fully passed b9c11cf.
No application source changes, network, repo writes, external credentials.
New source identity is UNKNOWN until independent joined test exits zero.
"""
import argparse,hashlib,json,zipfile
from pathlib import Path
def h(b):return hashlib.sha256(b).hexdigest()
def need(x,msg):
    if not x:raise ValueError(msg)
ap=argparse.ArgumentParser()
ap.add_argument('--verified-package',type=Path,required=True)
ap.add_argument('--source-root',type=Path,required=True,help='exact target source, git archive export or read-only canonical copy')
ap.add_argument('--source-sha',required=True)
ap.add_argument('--archive',type=Path,required=True)
ap.add_argument('--archive-sha',required=True)
ap.add_argument('--manifest-sha',required=True)
ap.add_argument('--out',type=Path,required=True,help='new dedicated non-existing output directory, not canonical clone')
a=ap.parse_args()
need(len(a.source_sha)==40 and all(c in '0123456789abcdef' for c in a.source_sha),'invalid exact source SHA')
need(not a.out.exists(),'new output directory required')
src=a.source_root/'gramsetu/marketplace'
p=a.verified_package
need(h((p/'SHA256SUMS').read_bytes())=='3c70b0ccb5e47b3a2a4abc9cd9fa6ca03b384401be4fe052a06faa4ce6f89491','wrong proven harness manifest')
for line in (p/'SHA256SUMS').read_text().splitlines():
    digest,name=line.split('  ',1)
    need(h((p/name).read_bytes())==digest,'proven package mismatch '+name)
need(h(a.archive.read_bytes())==a.archive_sha,'archive digest mismatch')
with zipfile.ZipFile(a.archive) as z:
    prefix='gramsetu/marketplace/'
    raw=z.read(prefix+'review-manifest.json')
    need(h(raw)==a.manifest_sha,'raw manifest mismatch')
    m=json.loads(raw)
    need(m['source_sha']==a.source_sha and m['production_ready'] is False and m['deployable'] is False and m['mode']=='DEFAULT_CLOSED_REVIEW','not exact closed review archive')
    need(len(z.namelist())==len(m['files'])+1 and len(set(z.namelist()))==len(z.namelist()),'archive inventory mismatch')
    for n,d in m['files'].items():need(h(z.read(prefix+n))==d,'archive asset mismatch '+n)
    for n,d in m['source_files'].items():need(h((src/n).read_bytes())==d,'source inventory mismatch '+n)
    names=['rich-city-shell.js','rich-city-build.js','rich-batch-action-test.mjs','rich-batch-current-status-test.mjs','rich-batch-aftercare-review.mjs']
    for n in names:need(z.read(prefix+n)==(src/n).read_bytes(),'critical source bytes mismatch '+n)
need(h((src/'rich-batch-action-test.mjs').read_bytes())=='03981594bbbebcf20a7d37f9779f8fdfea9029e6722ab541b1004534e6ad52de','scoped fee module differs from independently passed source; new review required')
need(h((src/'rich-batch-aftercare-review.mjs').read_bytes())=='7ce5c28460161019a6062cb0e65e68dc151e9b9980a87ce91cc0d1b6abb30477','full V3 module differs from independently passed source; new review required')
ar=a.source_root/'scripts/gramsetu-commercial-payment/actor-runtime-review'
need(h((ar/'0246-fixture.py').read_bytes())=='2840f84cb7cfcb5f224995c3501d9134e3eadba121f1ab44c1646f0e3e856c3a','canonical fixture hash differs')
runtime=h(b''.join((src/n).read_bytes() for n in names))
manifest={'version':'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8','mode':'test','origin':'https://gs-batch-review.invalid','sourceSha':a.source_sha,'audience':'full_synthetic','reviewSha256':runtime,'routes':{'guest':[],'private':[],'operations':[],'auth':['session','signin','logout'],'payment':[],'packet':[],'aftercare':[],'refundStatus':[]},'offerArtifacts':{}}
route=h(json.dumps(manifest,separators=(',',':')).encode())
pairs=[('b9c11cf26ae57739cb928cbacc5754c87ca0b3be',a.source_sha),('94683e2b7876dd2fcfadfebe2118165d0e7246670d8ba4d3e388e9b3f05f14d9',a.archive_sha),('4e20ef16f55de3afa44f9742f86a38ba2fe6199c9a07a8337f184d52a0ad9408',a.manifest_sha),('e492a99d12318a7df1da931169fd393259e648dfc61e32ec70d7d9e8e4b64993',runtime),('84835d37d8525e68ee1eba8cec16c8dd02e32ed7b14953b3c0df1e3fdcb9f409',route)]
rel=Path('scripts/gramsetu-commercial-payment/actor-runtime-review/review-0251')
files=['batch-native.py','batch-rich-browser.mjs','batch-signed-test.sql','current-v3-bridge.py','verify-signed.mjs']
dest=a.out/'source-overlay'/rel
dest.mkdir(parents=True)
for name in files:
    s=(p/'source-overlay'/rel/name).read_text()
    for old,new in pairs:s=s.replace(old,new)
    (dest/name).write_text(s)
pins={'source':a.source_sha,'archive':a.archive_sha,'manifest':a.manifest_sha,'runtime':runtime,'route':route,'status':'UNEXECUTED_REISSUE','files':{name:h((dest/name).read_bytes()) for name in files}}
(a.out/'REBIND-PINS.json').write_text(json.dumps(pins,indent=2)+'\n')
print(json.dumps(pins,indent=2))
