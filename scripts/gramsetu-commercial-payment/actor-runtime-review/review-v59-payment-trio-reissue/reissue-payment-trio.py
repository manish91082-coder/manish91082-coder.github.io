#!/usr/bin/env python3
"""Reissue source-only payment candidates and byte-identity metadata; no authority."""
from pathlib import Path,PurePosixPath
from hashlib import sha256
import argparse,subprocess,re,json,zipfile,tempfile,difflib
AR='scripts/gramsetu-commercial-payment/actor-runtime-review/'
OLD='c27ff918b2b34c17dae3c031d73fb3840ea9b86b'
OLDZIP='be6ed17bbcf0639eee76f3484a4e42bce04c55d4d6a1c4155d97156b78127085'
OLDMAN='e827a0bc9efccdca245c07bcf05cc3433f987f3b9fb1b0452d11cf13b10d4f17'
OLDDISP='a91ab47e7a8370066c0218b827ba6a9f20213a998b4e8a5e3c06dae680e89229'
INGRESS='748b111adfdaff24e37144f9d53c8a62d26a91349257361dc55ccc5121996b45'
OLDPAY='463e2894523ec5757e08a7a5875870c85412d9e7bbf27f7e9b87449d3e4ba659'
OLDPG='b82000af9752dff9cb9214ae81c7ed3d8290a6be112fadf87dc76a8573c7d940'
FROZEN=AR+'review-c27-private-host-ci/frozen-c27-host/'
HIST={'review-vercel-payment-c27':OLDPAY,'review-payment-pg-c27':OLDPG,'review-vercel-payment-pg-c27':'8e33b55f935082155372ff2aae0d7dad21de817277f96b4b60b891115797060a'}
DISPOLD='review-rich-dispatcher-enrollment-c27-closed';DISP='review-rich-dispatcher-enrollment-v59-closed'
def h(b):return sha256(b).hexdigest()
def need(x,msg):
 if not x:raise ValueError(msg)
def entries(data):
 result={}
 for row in data.decode().splitlines():
  m=re.fullmatch(r'([a-f0-9]{64})  ([A-Za-z0-9_.\-/]+)',row)
  need(m and not m[2].startswith('/') and all(x not in ('','.','..') for x in m[2].split('/')) and m[2] not in result,'manifest entry invalid')
  result[m[2]]=m[1]
 need(result,'empty manifest')
 return result
def seal(d):
 b=''.join(f'{h(p.read_bytes())}  {p.name}\n' for p in sorted(d.iterdir()) if p.is_file() and p.name!='SHA256SUMS').encode()
 (d/'SHA256SUMS').write_bytes(b);return h(b)
def subst(text,bindings):
 # Replacement is restricted to independently audited exact identity/path constants.
 for old,new in bindings.items():text=text.replace(old,new)
 return text
def run(a):
 repo=Path(a.repo).resolve();out=Path(a.output).resolve();disp=Path(a.dispatcher).resolve()
 for x,n in ((a.source_sha,40),(a.source_tree,40),(a.archive_sha,64),(a.manifest_sha,64),(a.dispatcher_sha,64)):need(re.fullmatch(f'[a-f0-9]{{{n}}}',x),'exact identity required')
 git=lambda *parts:subprocess.check_output(['git','-C',str(repo),*parts])
 need(git('rev-parse',a.source_sha+'^{commit}').decode().strip()==a.source_sha and git('rev-parse',a.source_sha+'^{tree}').decode().strip()==a.source_tree,'source/tree mismatch')
 blob=lambda p:git('show',a.source_sha+':'+p)
 need(not out.exists() and disp.name==DISP,'new output and exact dispatcher name required')
 # Rebuild actual exact current bundle from committed packager, no arbitrary archive authority.
 with tempfile.TemporaryDirectory(prefix='gs-payment-rebind-') as t:
  t=Path(t)
  for n in ('package_gramsetu_rich_city_closed_v5_9.py','rich-city-closed-source-allowlist-v5-9.json'):(t/n).write_bytes(blob('scripts/'+n))
  z=t/'review.zip';subprocess.check_call(['python3',str(t/'package_gramsetu_rich_city_closed_v5_9.py'),'--repo',str(repo),'--sha',a.source_sha,'--out',str(z)],stdout=subprocess.DEVNULL)
  need(h(z.read_bytes())==a.archive_sha,'closed archive mismatch')
  with zipfile.ZipFile(z) as f:
   raw=f.read('gramsetu/marketplace/review-manifest.json');m=json.loads(raw)
   need(h(raw)==a.manifest_sha and m['source_sha']==a.source_sha and m['version']=='GS_RICH_CLOSED_REVIEW_V5_9' and not m['deployable'] and not m['server_runtime_included'] and len(m['source_files'])==150 and len(m['files'])==150 and len(f.namelist())==151,'archive manifest mismatch')
 # Dispatcher package is external independently inspected SOURCE candidate (not signed release).
 # Check every manifested file in its exact folder and required source/archive identity.
 dm=(disp/'SHA256SUMS').read_bytes();need(h(dm)==a.dispatcher_sha and a.dispatcher_sha!=OLDDISP,'dispatcher manifest mismatch or historical')
 de=entries(dm)
 for p,expect in de.items():
  f=disp/p;need(f.is_file() and not f.is_symlink() and f.resolve().is_relative_to(disp) and h(f.read_bytes())==expect,'dispatcher member mismatch '+p)
 need('rich-test-host-dispatcher.mjs' in de and 'host-binder/rich-reviewed-host-binding.mjs' in de and 'REVIEW-IDENTITY.json' in de,'dispatcher entries missing')
 identity=lambda group:{'group':group,'source_sha':a.source_sha,'source_tree':a.source_tree,'archive_sha256':a.archive_sha,'closed_manifest_sha256':a.manifest_sha}
 need(json.loads((disp/'REVIEW-IDENTITY.json').read_bytes())==identity('rich-dispatcher'),'dispatcher identity metadata mismatch')
 need(a.source_sha in (disp/'rich-test-host-dispatcher.mjs').read_text() and a.source_sha in (disp/'host-binder/rich-reviewed-host-binding.mjs').read_text(),'dispatcher source not exact')
 need(a.manifest_sha in (disp/'host-binder/rich-reviewed-host-binding.mjs').read_text(),'dispatcher closed manifest pin absent')
 # Byte identity check for unchanged canonical source and original package bytes.
 packages={}
 for old,expected in HIST.items():
  src=FROZEN+old+'/'
  raw=blob(src+'SHA256SUMS');need(h(raw)==expected,'historical package changed')
  fs={p:blob(src+p) for p in entries(raw)}
  need(all(h(fs[p])==v for p,v in entries(raw).items()),'historical member changed')
  for p,expected_pin in entries(fs['SOURCE-PINS.sha256']).items():
   if p in (AR+DISPOLD+'/SHA256SUMS',AR+'review-vercel-payment-c27/SHA256SUMS'):continue
   need(h(blob(p))==expected_pin,'direct canonical source changed; independent review required: '+p)
  packages[old]=fs
 # Source-only reissue; five-field byte identity metadata, not a signed approval receipt.
 out.mkdir(parents=True)
 vals={OLD:a.source_sha,OLDZIP:a.archive_sha,OLDMAN:a.manifest_sha,OLDDISP:a.dispatcher_sha,DISPOLD:DISP}
 manifests={}
 for old in ('review-vercel-payment-c27','review-payment-pg-c27','review-vercel-payment-pg-c27'):
  new=old.replace('-c27','-v59');d=out/new;d.mkdir();fs=packages[old]
  pins=fs['SOURCE-PINS.sha256'].decode();pinbindings={**vals}
  if old=='review-payment-pg-c27':pinbindings.update({OLDPAY:manifests['review-vercel-payment-v59'],'review-vercel-payment-c27':'review-vercel-payment-v59'})
  newpins=subst(pins,pinbindings).encode()
  b={**vals,h(fs['SOURCE-PINS.sha256']):h(newpins),**{x:x.replace('-c27','-v59') for x in HIST}}
  if 'review-vercel-payment-v59' in manifests:b[OLDPAY]=manifests['review-vercel-payment-v59']
  if 'review-payment-pg-v59' in manifests:b[OLDPG]=manifests['review-payment-pg-v59']
  for p,data in fs.items():
   if p in ('README.md','SOURCE-PINS.sha256','payment-admission-overlay.patch'):continue
   if p in ('adapter.mjs','payment-admission.mjs','test.mjs','native-acl.mjs','run-review.sh'):
    txt=subst(data.decode(),b).replace('exact extracted 904','exact extracted V5.9').replace('exact 904','exact V5.9').replace('current 904','current V5.9').replace('exact904','exact V5.9')
    (d/p).write_text(txt)
   else:(d/p).write_bytes(data)
  (d/'SOURCE-PINS.sha256').write_bytes(newpins)
  (d/'README.md').write_text(f'# {new} source-only reissue candidate\nSource {a.source_sha}; tree {a.source_tree}; closed archive {a.archive_sha}; closed manifest {a.manifest_sha}; reviewed dispatcher source package {a.dispatcher_sha}; old unmodified base {HIST[old]}.\nOnly exact identity/path constants rebound; unchanged canonical payment/SQL/role proof pins. External authority, managed session and actual provider remain unavailable. Five-field REVIEW-IDENTITY is byte identity only, not approval; no deployment. Local test fixtures only; execute original checked run-review.sh with exact archive/source and pinned dependencies.\n')
  if old=='review-vercel-payment-pg-c27':
   base=(out/'review-vercel-payment-v59'/'payment-admission.mjs').read_text().splitlines(keepends=True);target=(d/'payment-admission.mjs').read_text().splitlines(keepends=True)
   (d/'payment-admission-overlay.patch').write_text(''.join(difflib.unified_diff(base,target,'payment-admission-base.mjs','payment-admission-pg.mjs')))
  # Exact package closure constraints: no old source, archive or dispatcher digest in active entrypoints/tests.
  for p in d.glob('*.mjs'):
   need(not any(x in p.read_text() for x in (OLD,OLDZIP,OLDDISP,DISPOLD)),'old runtime identity remains '+p.name)
  group=new.removeprefix('review-').removesuffix('-v59')
  (d/'REVIEW-IDENTITY.json').write_text(json.dumps(identity(group),sort_keys=True,indent=2)+'\n')
  manifests[new]=seal(d)
 (out/'CANDIDATE-SOURCE-RECEIPT.json').write_text(json.dumps({'classification':'SOURCE_ONLY_UNREVIEWED_REISSUE_CANDIDATES','source_sha':a.source_sha,'source_tree':a.source_tree,'archive_sha256':a.archive_sha,'manifest_sha256':a.manifest_sha,'dispatcher_manifest_sha256':a.dispatcher_sha,'packages':manifests,'production_ready':False,'approved':False,'independent_admission_verified':False},indent=2)+'\n')
 print(json.dumps(manifests,sort_keys=True))
if __name__=='__main__':
 ap=argparse.ArgumentParser()
 for name in ('repo','source-sha','source-tree','archive-sha','manifest-sha','dispatcher','dispatcher-sha','output'):ap.add_argument('--'+name,required=True)
 run(ap.parse_args())
