#!/usr/bin/env python3
"""Bounded V6.0 source-only backend reissue from independently reviewed V5.9 closure.
Never deploys, admits a host, generates runtime authority, provisions keys or performs network.
"""
import argparse, hashlib, importlib.util, json, os, pathlib, re, subprocess, sys, tempfile, zipfile
sys.dont_write_bytecode=True
os.environ['GIT_NO_LAZY_FETCH']='1'
PREFLIGHT_SHA='b8a7b9b8c013ace2115b52dcaf9be0724e2dc1eae975bbe8cf40be759c606dad'
OLD_SOURCE='059632e23da2faede05c0d057bf1ef6523926a1b';OLD_TREE='54cf71d8b6fbb27a2cb31dc9dd726a1375bff456'
OLD_ARCHIVE='ebd38852591f293624f307b9bc15898040b4d4ec0f3877f283edd9d1629bd104';OLD_CLOSED='2c2e583899a01a59f8db5b3df6c424cbed6d3d87eaca129f01f5ec1287e8a007'
OLD_PACKAGE='ebb9dca7bea4bee23b6443a78d5501cf9eac9daf';OLD_PACKAGE_TREE='30bafbfc4cde5807acedb5c22bbdb210a97b29e3'
OLD_INVENTORY='80927a4a505faed805c414debf23ceb0e90e5b60a0694ef5f0ff1fbf58718eee'
AR='scripts/gramsetu-commercial-payment/actor-runtime-review/'
OLD_PACK='scripts/package_gramsetu_rich_city_closed_v5_9.py';OLD_ALLOW='scripts/rich-city-closed-source-allowlist-v5-9.json'
PACK='scripts/package_gramsetu_rich_city_closed_v6_0.py';ALLOW='scripts/rich-city-closed-source-allowlist-v6-0.json';VERIFY='scripts/verify_gramsetu_reviewed_v6_0_source.py';INVENTORY='scripts/reviewed-gramsetu-v6-0-source.inventory'
GROUPS={
 'rich-dispatcher':('review-rich-dispatcher-enrollment-v59-closed','b05a38d85c9d6504125e853a87bcaedc77e47fd11f2b14fa130978f5b1524722'),
 'enrollment-pg':('review-enrollment-pg-v59','617f6620169fec2d5376917007510259be21a4f331c0a0abe4a314d06a60774f'),
 'vercel-payment':('review-vercel-payment-v59','49707ae1432345b062656cc40838cda21df7515b0f6ed148d4f76b1059f40359'),
 'payment-pg':('review-payment-pg-v59','646e7153b801e4840d680fff8603648896dff5481f6ff965adb9efa198408c81'),
 'vercel-payment-pg':('review-vercel-payment-pg-v59','36df70e6821b925cd3689b997ca8cc186f30fe35ab34fa79d01e250405777fa4'),
 'vercel-enrollment-payment':('review-vercel-enrollment-payment-v59','d87682bdc53a968c9d3453d3ea23b8a9080f26261cc9a95b21070258c5a3ceb1'),
 'first-party-broker':('review-v59-first-party-broker','22e585954d2c1bd44689f69f740be5a995b84420d1688a7d8ad046f5d1bda19d'),
 'protected-bootstrap':('review-protected-bootstrap-v59','be20fe011a4c28a24f1f72764cca6a135a8e9a8676b6c8a18da6ed00f3f29def'),
}
ORDER=('rich-dispatcher','enrollment-pg','vercel-payment','payment-pg','vercel-payment-pg','vercel-enrollment-payment','first-party-broker')
EXPECTED_CODE_CHANGES={
 'rich-dispatcher':{'browser-support-host.mjs','host-binder/rich-reviewed-host-binding.mjs','rich-test-host-dispatcher.mjs','test.mjs'},
 'enrollment-pg':{'adapter.mjs','adapter.test.mjs'},
 'vercel-payment':{'payment-admission.mjs','test.mjs'},
 'payment-pg':{'adapter.mjs','native-acl.mjs','test.mjs'},
 'vercel-payment-pg':{'payment-admission.mjs','test.mjs','run-review.sh'},
 'vercel-enrollment-payment':{'composition.mjs','dispatcher.mjs','enrollment-host-policy.mjs','test.mjs','run-review.sh'},
 'first-party-broker':set(),
}
ADD_FLAGS={'RICH_CITY_POS_REVIEW_UI_BUILD','RICH_CITY_MIXED_NATIVE_V2_UI_BUILD'}
ADD_MODULES={'rich-pos-reviewed-client.mjs','rich-mixed-native-v2.mjs'}
CHANGED_OLD={'city-commercial-home.js','rich-home-scoped.mjs','rich-city-shell.js','rich-city-build.js'}
EXPECTED_FINAL={
 'city-commercial-home.js':'f8339b7843397456b7db57adb836534f5d6189ec1e75ac1bd261f2445ba67353',
 'rich-home-scoped.mjs':'5bc07eddcb96c501240580d0dbee5ea06ff15783dc59795827267c90d85c9cf2',
 'rich-city-shell.js':'e119d7d3aee00ed969b255e338849d4b64ad709e7daaa7716f40034abf2e9c65',
 'rich-city-build.js':'a9f4a98531d8ea8e912f6e75ea535d2df963a12745bc805add8f3d95d6e38aa3',
 'rich-pos-reviewed-client.mjs':'4dbf335d810f98f264107a714d93df37517d4062e263e1ea4a1e9adb6dafb29b',
 'rich-mixed-native-v2.mjs':'36109c6f48fa10eb9d4a96341ca8f94a33b7cfd3de5543d99b9a1b9d74c794f1',
}
H=lambda b:hashlib.sha256(b).hexdigest()
def need(x,msg):
 if not x:raise ValueError(msg)
def encoded(x):return (json.dumps(x,sort_keys=True,indent=2)+'\n').encode()
def load_preflight(p):
 p=pathlib.Path(p).resolve();need(H(p.read_bytes())==PREFLIGHT_SHA,'prior exact preflight pin mismatch')
 spec=importlib.util.spec_from_file_location('reviewed_preflight',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def flags(b):
 code=[x.strip() for x in b.decode().splitlines() if x.strip() and not x.lstrip().startswith('//')]
 names=[re.fullmatch(r'export const (RICH_CITY_[A-Z0-9_]+)\s*=\s*null;',x) for x in code]
 need(all(names),'not exactly null declarations')
 names=[x[1] for x in names];need(len(names)==len(set(names)),'duplicate flag');return set(names)
def package_path(group):return GROUPS[group][0].replace('v59','v60')
def receipt_identity(g,arch,group):return {'group':group,'source_sha':g.sha,'source_tree':g.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256']}
def read_old(m,pg):
 need(pg.sha==OLD_PACKAGE and pg.tree==OLD_PACKAGE_TREE,'old eight-source snapshot mismatch')
 result={}
 for group,(name,h) in GROUPS.items():
  base=AR+name
  rows=pg.package(base,h)
  need({p[len(base)+1:] for p in pg.entries if p.startswith(base+'/')}==set(rows)|{'SHA256SUMS'},'old exact package complete manifest mismatch')
  fs={p:pg.read(base+'/'+p) for p in rows}
  need(m.json_read(fs['REVIEW-IDENTITY.json'])=={'group':group,'source_sha':OLD_SOURCE,'source_tree':OLD_TREE,'archive_sha256':OLD_ARCHIVE,'closed_manifest_sha256':OLD_CLOSED},'old package source identity mismatch')
  result[group]=fs
 need(H(result['protected-bootstrap']['runtime-inventory.json'])==OLD_INVENTORY,'old structural inventory mismatch')
 return result
def plan(m,g,pg,old_zip,approved,plan_only=False):
 old=read_old(m,pg)
 need(set(approved)=={'version','source_sha','source_tree','closed_source_delta_sha256','tool_sha256'} and approved['version']=='GS_V60_INDEPENDENT_APP_SOURCE_DELTA_REVIEW_V1','independent source delta receipt schema')
 need(approved['source_sha']==g.sha and approved['source_tree']==g.tree,'receipt not exact application')
 need(set(approved['closed_source_delta_sha256'])==ADD_MODULES|CHANGED_OLD and set(approved['tool_sha256'])=={PACK,ALLOW,VERIFY,INVENTORY},'unexpected delta scope')
 for p,h in approved['tool_sha256'].items():need(m.SHA.fullmatch(h) and g.digest(p)==h,'tool source identity mismatch')
 inv=m.json_read(old['protected-bootstrap']['runtime-inventory.json']);canonical={p:v['sha256'] for p,v in inv['files'].items() if v['source']=='application'}
 need(len(canonical)==78 and all(g.digest(p)==h for p,h in canonical.items()),'canonical runtime drift requires independent review')
 need(H(pathlib.Path(old_zip).read_bytes())==OLD_ARCHIVE,'historical archive mismatch')
 with zipfile.ZipFile(old_zip) as z:
  raw=z.read('gramsetu/marketplace/review-manifest.json');need(H(raw)==OLD_CLOSED,'historical archive manifest mismatch')
  oldman=m.json_read(raw);oldflags=flags(z.read('gramsetu/marketplace/rich-city-build.js'))
 spec=m.json_read(g.read(ALLOW));need(spec['version']=='GS_RICH_CLOSED_REVIEW_V6_0' and len(spec['modules'])==138 and len(spec['assets'])==14,'new exact allowlist count')
 expected_names=set(spec['modules'])|set(spec['assets']);need(len(expected_names)==152 and expected_names-set(oldman['source_files'])==ADD_MODULES and not set(oldman['source_files'])-expected_names,'unexpected closed inventory delta')
 actual={name:g.digest('gramsetu/marketplace/'+name) for name in sorted(expected_names)}
 changed={n:h for n,h in actual.items() if oldman['source_files'].get(n)!=h}
 need(set(changed)==ADD_MODULES|CHANGED_OLD and changed==approved['closed_source_delta_sha256'],'unreviewed marketplace source delta')
 # Final durable mixed receipt is independently approved; preview hash is only
 # permitted for lightweight comparison, never actual source package generation.
 expected=EXPECTED_FINAL if not plan_only else {**EXPECTED_FINAL,'rich-mixed-native-v2.mjs':changed['rich-mixed-native-v2.mjs']}
 need(changed==expected and changed['rich-mixed-native-v2.mjs'] in (EXPECTED_FINAL['rich-mixed-native-v2.mjs'],'e13c88ccf68728a5bf2192d3c18862538105a09a5423b892cafd5fec44c182ec'),'unreviewed final durable module or other source drift')
 newflags=flags(g.read('gramsetu/marketplace/rich-city-build.js'))
 need(len(oldflags)==39 and newflags==oldflags|ADD_FLAGS and len(newflags)==41,'flag set/activation changed')
 return old,oldflags,newflags,{'version':'GS_V60_BOUNDED_CLOSURE_DELTA_V1','source_sha':g.sha,'source_tree':g.tree,'canonical_runtime_pins_unchanged':78,'closed_source_delta_sha256':changed,'added_flags':sorted(ADD_FLAGS),'active_protected_synthetic_configs':['RICH_CITY_BUILD','RICH_CITY_OPS_UI_BUILD'],'new_flags_remain_null':True,'new_sources':sorted(ADD_MODULES),'old_package_snapshot':pg.sha,'independent_admission_verified':False,'deployment_ready':False}
def archive(m,g,approved,path):
 # Rebuild once from exact immutable Git blobs in a temporary tool directory.
 with tempfile.TemporaryDirectory(prefix='gs-v60-reissue-archive-') as td:
  r=pathlib.Path(td)
  for n in (PACK,ALLOW):(r/pathlib.Path(n).name).write_bytes(g.read(n))
  z=r/'exact.zip';subprocess.run(['python3',str(r/pathlib.Path(PACK).name),'--repo',str(g.repo),'--sha',g.sha,'--out',str(z)],check=True,stdout=subprocess.DEVNULL)
  b=z.read_bytes()
  if path:need(pathlib.Path(path).read_bytes()==b,'provided archive differs from exact reconstruction')
  with zipfile.ZipFile(z) as f:
   names=f.namelist();raw=f.read('gramsetu/marketplace/review-manifest.json');v=m.json_read(raw)
   need(len(names)==len(set(names))==153 and v['version']=='GS_RICH_CLOSED_REVIEW_V6_0' and v['source_sha']==g.sha and len(v['files'])==len(v['source_files'])==152,'archive identity missing')
   need(all(v[k] is False for k in ('deployable','production_ready','external_connections_allowed','server_runtime_included','private_visual_supplement_included')),'not closed archive')
   need(v['assembly_tool_sha256']==approved['tool_sha256'][PACK] and v['source_allowlist_sha256']==approved['tool_sha256'][ALLOW],'archive tool mismatch')
   need(set(names)=={'gramsetu/marketplace/'+n for n in v['files']}|{'gramsetu/marketplace/review-manifest.json'},'archive members differ')
   for n,h in v['files'].items():need(H(f.read('gramsetu/marketplace/'+n))==h,'archive member drift')
   need(len(flags(f.read('gramsetu/marketplace/rich-city-build.js')))==41,'archive flags drift')
   return {'archive_sha256':H(b),'closed_manifest_sha256':H(raw)},b
def replace_exact(s,a,b,count=None):
 n=s.count(a);need(count is None or n==count,'semantic source anchor changed: '+a[:90]);return s.replace(a,b),n
def replace_flag_list(s,oldflags,newflags,compose=False):
 code=r'RICH_CITY_[A-Z_]+'
 need(s.count(code)==1,'flag parser anchor changed')
 s=s.replace(code,r'RICH_CITY_[A-Z0-9_]+',1)
 orig=json.dumps(sorted(oldflags),separators=(',',':'));new=json.dumps(sorted(newflags),separators=(',',':'))
 s,_=replace_exact(s,orig,new,1)
 if compose:
  s,_=replace_exact(s,'names.length===39','names.length===41',1)
  need("['RICH_CITY_BUILD','RICH_CITY_OPS_UI_BUILD'].includes(n)?v!=='null':v==='null'" in s,'protected active config gate changed')
 return s
def derive(m,g,pg,old,oldflags,newflags,arch,out,plan_report):
 # Fixed source-only transformation, no caller-supplied substitution mapping.
 # Only identities from verified old inputs and exact reissued prior sibling
 # bytes may become replacements. All untouched source files remain identical.
 need(not out.exists() and all(not out.is_relative_to(x) for x in (g.repo,pg.repo)),'fresh separate output required')
 out.mkdir(parents=True);repo=out/'package-snapshot';repo.mkdir();root=repo/AR;root.mkdir(parents=True)
 mapping={OLD_SOURCE:g.sha,OLD_TREE:g.tree,OLD_ARCHIVE:arch['archive_sha256'],OLD_CLOSED:arch['closed_manifest_sha256'],OLD_PACK:PACK,OLD_ALLOW:ALLOW,g.digest(OLD_PACK):g.digest(PACK),g.digest(OLD_ALLOW):g.digest(ALLOW)}
 for group,(name,_) in GROUPS.items():mapping[name]=package_path(group)
 receipt={};report={};newfiles={}
 def rewrite(text,changes):
  # Non-overlapping literal substitutions; single pass avoids recursive digest replacement.
  keys=[k for k,v in changes.items() if k!=v]
  pattern=re.compile('|'.join(re.escape(k) for k in sorted(keys,key=len,reverse=True)))
  counts={}
  def sub(x):k=x[0];counts[k]=counts.get(k,0)+1;return changes[k]
  return pattern.sub(sub,text),counts
 def transform(group,p,data,extra=None):
  t=data.decode();r,counts=rewrite(t,{**mapping,**(extra or {})})
  if group=='rich-dispatcher' and p=='host-binder/rich-reviewed-host-binding.mjs':
   r=replace_flag_list(r,oldflags,newflags)
  if group=='vercel-enrollment-payment' and p=='composition.mjs':
   r=replace_flag_list(r,oldflags,newflags,True)
  if group in ('rich-dispatcher','vercel-enrollment-payment') and p=='test.mjs':
   # Extend existing explicit dormant flags assertion, preserve original tests.
   a="for(const n of ['RICH_CITY_"
   need(a in r,'new dormant-flag test anchor absent')
   # Find exact currently reviewed assertion loop, not a general flag replacement.
   target="for(const n of ['RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD'" if group=='rich-dispatcher' else "for(const n of ['RICH_CITY_MIXED_BAG_REVIEW_TEST_UI_BUILD'"
   insert=target.replace("for(const n of [","for(const n of ['RICH_CITY_POS_REVIEW_UI_BUILD','RICH_CITY_MIXED_NATIVE_V2_UI_BUILD',")
   r,_=replace_exact(r,target,insert,1)
  if p.endswith('.test.mjs') or p=='test.mjs':r=r.replace('V5.9','V6.0')
  result=r.encode()
  if result!=data:
   need(p in EXPECTED_CODE_CHANGES[group],'unexpected source code change requires review: '+group+'/'+p)
   report.setdefault(group,{})[p]={'old_sha256':H(data),'new_sha256':H(result),'identity_path_pin_replacements':counts}
   mapping[H(data)]=H(result)
  return result
 for group in ORDER:
  name=package_path(group);d=root/name;d.mkdir();fs=old[group];result={}
  # Recompute source pins only from observed exact candidate sibling bytes or
  # unchanged canonical application bytes; no caller-controlled hashes.
  oldpins=fs.get('SOURCE-PINS.sha256')
  if oldpins:
   rows=m.checksum_rows(oldpins);pins={}
   for p,h in rows.items():
    newp,_=rewrite(p,mapping)
    if newp.startswith(AR) and newp in newfiles:
     nh=H(newfiles[newp]);need(mapping.get(h,h)==nh,'candidate sibling pin changed without derivation')
    else:
     nh=g.digest(newp)
     need(mapping.get(h,h)==nh,'canonical source pin drift: '+p)
    pins[newp]=nh
   raw=''.join(h+'  '+p+'\n' for p,h in sorted(pins.items())).encode();result['SOURCE-PINS.sha256']=raw
   mapping[H(oldpins)]=H(raw)
   if raw!=oldpins:report.setdefault(group,{})['SOURCE-PINS.sha256']={'old_sha256':H(oldpins),'new_sha256':H(raw),'identity_path_pin_replacements':len(rows)}
  # Package-local digest dependencies before entries that pin them.
  early={'rich-dispatcher':['host-binder/rich-reviewed-host-binding.mjs'],'vercel-enrollment-payment':['enrollment-host-policy.mjs','dispatcher.mjs']} .get(group,[])
  rest=sorted(p for p in fs if p not in early)
  for p in early+rest:
   if p in ('SOURCE-PINS.sha256','REVIEW-IDENTITY.json','README.md','SOURCE-REBIND.json'):continue
   b=fs[p]
   # Existing historical docs, origin manifests and overlay patches retained
   # byte-for-byte as provenance/attestation; no rewrite of historical proof.
   if not p.startswith('ORIGIN-') and p.endswith(('.mjs','.sh')):
    b=transform(group,p,b)
   result[p]=b
  if 'SOURCE-REBIND.json' in fs:
   sr=m.json_read(fs['SOURCE-REBIND.json'])
   sr.update(source_sha=g.sha,source_tree=g.tree,archive_sha256=arch['archive_sha256'],closed_manifest_sha256=arch['closed_manifest_sha256'],dispatcher_manifest_sha256=receipt['rich-dispatcher']['manifest_sha256'],null_flags=41,native_pg_qa_status='UNEXECUTED_REISSUE',host_admitted=False)
   result['SOURCE-REBIND.json']=encoded(sr)
  result['README.md']=(f'# {name} exact source-only V6.0 reissue\nOriginal marketplace {g.sha}; source tree {g.tree}; archive {arch["archive_sha256"]}; closed manifest {arch["closed_manifest_sha256"]}. Previous independently reviewed V5.9 source package {GROUPS[group][1]} retained immutable. Exact identity/path/pin substitutions and bounded 41-null flag compatibility only; existing restricted synthetic role/route configuration unchanged, new POS/mixed dormant. Existing overlay/ORIGIN bytes are historical provenance/attestation; see fresh derivation delta externally. Not host/merchant/DB authority. Local review pending exact final tests; no actual nonlocal broker or provider account.\n').encode()
  result['REVIEW-IDENTITY.json']=encoded(receipt_identity(g,arch,group))
  for p,b in sorted(result.items()):
   q=d/p;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(b);newfiles[AR+name+'/'+p]=b
  raw=''.join(H(b)+'  '+p+'\n' for p,b in sorted(result.items())).encode();(d/'SHA256SUMS').write_bytes(raw);newfiles[AR+name+'/SHA256SUMS']=raw;newh=H(raw)
  mapping[GROUPS[group][1]]=newh
  receipt[group]={'root':AR+name,'manifest_sha256':newh}
 # All seven distinct source identities complete, no stale original runtime
 # source SHA or old package path constants (ORIGIN/explicit tests excluded).
 for group,item in receipt.items():
  for p in (repo/item['root']).rglob('*.mjs'):
   if p.name.startswith('ORIGIN-'):continue
   t=p.read_text();need(OLD_SOURCE not in t and OLD_ARCHIVE not in t and OLD_CLOSED not in t,'stale source-bound current runtime/test')
   # Old group paths must not be used; all new source references separate.
   need(all(n not in t for n,_ in GROUPS.values()),'stale source package path')
 # Distinct immutable local source snapshot, no remote or authority.
 def git(*args):return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.DEVNULL).decode().strip()
 git('init','-q');git('config','core.hooksPath','/dev/null');git('config','commit.gpgsign','false');git('config','user.name','Source Review Snapshot');git('config','user.email','review@example.invalid');git('add','.')
 env={**os.environ,'GIT_AUTHOR_DATE':'2026-12-25T21:00:00Z','GIT_COMMITTER_DATE':'2026-12-25T21:00:00Z'}
 subprocess.run(['git','-C',str(repo),'commit','-qm','Fresh V6.0 seven source-only package candidates'],env=env,check=True)
 package_sha=git('rev-parse','HEAD');tree=git('rev-parse','HEAD^{tree}')
 (out/'SEVEN-SOURCE-RECEIPT.json').write_bytes(encoded({'version':'GS_V60_PROTECTED_BOOTSTRAP_INPUT_REVIEW_V1','source_sha':g.sha,'source_tree':g.tree,**arch,'package_source_sha':package_sha,'package_source_tree':tree,'packages':receipt}))
 (out/'DERIVATION-DELTA.json').write_bytes(encoded({'plan':plan_report,'changed_source_files':report,'package_manifests':receipt,'status':'UNEXECUTED_SOURCE_ONLY_REISSUE','deployment_ready':False,'independent_admission_verified':False}))
 return repo,package_sha,receipt
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--preflight',required=True);p.add_argument('--repo',required=True);p.add_argument('--sha',required=True);p.add_argument('--old-package-repo',required=True);p.add_argument('--old-archive',required=True);p.add_argument('--reviewed-delta',required=True);p.add_argument('--archive');p.add_argument('--out');p.add_argument('--plan-only',action='store_true');a=p.parse_args()
 m=load_preflight(a.preflight);g=m.Git(a.repo,a.sha);pg=m.Git(a.old_package_repo,OLD_PACKAGE);approval=m.json_read(pathlib.Path(a.reviewed_delta).read_bytes())
 old,of,nf,report=plan(m,g,pg,a.old_archive,approval,a.plan_only)
 if a.plan_only:
  need(a.out is None,'plan-only must not create output');print(json.dumps(report,sort_keys=True,indent=2));return
 need(bool(a.out),'new private output required')
 for tool in (PACK,ALLOW,VERIFY,INVENTORY):
  need((g.repo/tool).read_bytes()==g.read(tool),'working final source tool drift')
 subprocess.run(['python3',str(g.repo/VERIFY),'--repo',str(g.repo),'--sha',g.sha],check=True,stdout=subprocess.DEVNULL)
 arch,b=archive(m,g,approval,a.archive);repo,ps,receipt=derive(m,g,pg,old,of,nf,arch,pathlib.Path(a.out).resolve(),report)
 print(json.dumps({'source_sha':g.sha,'package_source_sha':ps,'archive':arch,'packages':receipt,'independent_admission_verified':False,'deployment_ready':False},sort_keys=True,indent=2))
if __name__=='__main__':main()
