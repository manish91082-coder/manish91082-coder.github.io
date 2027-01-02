"""Source-only independent enrollment-PG reissue. No provider, DB or credentials."""
from pathlib import Path
import argparse,hashlib,json,re,shutil,subprocess,zipfile,stat
H=lambda b:hashlib.sha256(b).hexdigest()
OLD='c27ff918b2b34c17dae3c031d73fb3840ea9b86b'
OLD_ARCH='be6ed17bbcf0639eee76f3484a4e42bce04c55d4d6a1c4155d97156b78127085'
OLD_DISP='a91ab47e7a8370066c0218b827ba6a9f20213a998b4e8a5e3c06dae680e89229'
OLD_PG='78c8a555b64465ac3b1227e6bccc7fd15455a5c9bf564a2fc0ffd498cf6f98b6'
PIN_PREFIX='scripts/gramsetu-commercial-payment/actor-runtime-review/'
SIX={'enrollment-http.mjs':'b7aaafba444c9dc3db7bc2992a558fdf9c715f3e7bec4f62d785a1c8e02fd675','pinned-enrollment-driver.mjs':'1234285e56eb7bf31dd17685d74e1e78010402bce086a3e601571f7a194ae5fe','enrollment-routes.json':'6615ddf0b4603724611e0de359ba8ce6089ca73b94677bf8d1d5e4e0a8b8d542','bounds.mjs':'5259399e1056f4dbc4b577c10baa67372e554b963a5ecb08c36c6536affa86ba','live-native-driver.mjs':'e7237e39dc6f2611f3fab761fcfff0aa1c5bfc98a36aed590a3e26a14b9a13e8','live-rpc-contract.mjs':'60aa67a6dc731e0e41013303a703c71a148239fa047f220bb83848d005ed4d8e'}
def sha(x,n=64):return isinstance(x,str) and re.fullmatch('[a-f0-9]{'+str(n)+'}',x)
def regular(root,n):
 assert not n.startswith('/') and not any(x in ('','.','..') for x in n.split('/')) and re.fullmatch(r'[a-zA-Z0-9_./-]+',n)
 p=root/n
 assert p.is_file() and not p.is_symlink() and p.resolve()==p and p.is_relative_to(root),n
 return p.read_bytes()
def verify(root,d):
 assert sha(d);root=root.resolve()
 m=regular(root,'SHA256SUMS');assert H(m)==d
 files={}
 for line in m.decode().splitlines():
  a=re.fullmatch(r'([a-f0-9]{64})  ([a-zA-Z0-9_./-]+)',line);assert a and a[2] not in files
  data=regular(root,a[2]);assert H(data)==a[1],a[2];files[a[2]]=data
 allfiles={str(p.relative_to(root)) for p in root.rglob('*') if p.is_file() or p.is_symlink()}
 assert allfiles==set(files)|{'SHA256SUMS'},'unexpected package members'
 return files,m
def git(root,*args):return subprocess.check_output(['git','-C',str(root),*args])
def gitbytes(root,source,n):
 tree=git(root,'ls-tree',source,'--',n).decode().strip().split('\t');assert len(tree)==2 and tree[1]==n and tree[0].split()[0] in ('100644','100755'),n
 return git(root,'show',source+':'+n)
def sourcecheck(root,source,tree,old):
 assert sha(source,40) and source!=OLD and sha(tree,40)
 assert git(root,'rev-parse','--verify',source+'^{commit}').decode().strip()==source
 assert git(root,'rev-parse',source+'^{tree}').decode().strip()==tree
 assert H(old['SOURCE-PINS.sha256'])=='fc110c9b00b0ed7285dfa14e13222299f53c5b7d005acff171c2680a9d3adbd0'
 lines=old['SOURCE-PINS.sha256'].decode().splitlines();assert len(lines)==9
 for line in lines:
  m=re.fullmatch(r'([a-f0-9]{64})  ([a-zA-Z0-9_./-]+)',line);assert m and m[2].startswith(PIN_PREFIX) and H(gitbytes(root,source,m[2]))==m[1] and H(regular(root,m[2]))==m[1],line
 base=gitbytes(root,source,PIN_PREFIX+'review-pg-transport/strict-pg-client.mjs').decode()
 derived=old['strict-pg-client.mjs']
 base,count=re.subn(r'const ROLE=.*?;\nconst hostRe=',"const ROLE=Object.freeze(['gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc']);\nconst hostRe=",base,flags=re.S);assert count==1
 base,count=re.subn(r'const applicationFor=.*?;\nfunction envNamesAllowed',"const applicationFor=role=>'gramsetu-test-enrollment-grant';\nfunction envNamesAllowed",base,flags=re.S);assert count==1 and base.encode()==derived
 assert H(derived)=='8dbac9d5f24a9cd69f9f34c1a8b26c131319569abaf74555eb92088658172060'
 return 9
def closed(root,source,path,d,md):
 assert sha(d) and sha(md) and H(path.read_bytes())==d and d!=OLD_ARCH
 prefix='gramsetu/marketplace/'
 with zipfile.ZipFile(path) as z:
  names=z.namelist();assert len(names)==len(set(names))==151
  assert all(n.startswith(prefix) and re.fullmatch('[a-zA-Z0-9_.-]+',n[len(prefix):]) and not z.getinfo(n).is_dir() and not stat.S_ISLNK(z.getinfo(n).external_attr>>16) for n in names)
  raw=z.read(prefix+'review-manifest.json');assert H(raw)==md;m=json.loads(raw)
  assert m['source_sha']==source and m['version']=='GS_RICH_CLOSED_REVIEW_V5_9' and m['mode']=='DEFAULT_CLOSED_REVIEW'
  assert all(m[x] is False for x in ('deployable','production_ready','external_connections_allowed','server_runtime_included','private_visual_supplement_included'))
  assert len(m['files'])==len(m['source_files'])==150 and set(names)=={prefix+n for n in m['files']}|{prefix+'review-manifest.json'}
  assert {n for n in m['files'] if n not in m['source_files']}=={'index.html'} and {n for n in m['source_files'] if n not in m['files']}=={'rich-city-index.html'}
  for n,h in m['source_files'].items():assert sha(h) and H(gitbytes(root,source,prefix+n))==h,n
  for n,h in m['files'].items():
   b=z.read(prefix+n);assert sha(h) and H(b)==h,n
   if n!='index.html':assert h==m['source_files'][n],n
  for n,k in [('scripts/package_gramsetu_rich_city_closed_v5_9.py','assembly_tool_sha256'),('scripts/rich-city-closed-source-allowlist-v5-9.json','source_allowlist_sha256')]:assert H(gitbytes(root,source,n))==m[k]
  spec=json.loads(gitbytes(root,source,'scripts/rich-city-closed-source-allowlist-v5-9.json'));assert set(spec['modules'])|set(spec['assets'])==set(m['source_files'])
  html=gitbytes(root,source,prefix+'rich-city-index.html').decode();assert html.count('<head>')==1 and 'http-equiv="Content-Security-Policy"' not in html
  html,removed=re.subn(r'^  <link rel="preconnect" href="https://fonts\.(?:googleapis|gstatic)\.com"(?: crossorigin)?>\n','',html,flags=re.M);assert removed==2
  csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'"
  assert z.read(prefix+'index.html')==html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+csp+'">',1).encode()
  flag=[x.strip() for x in z.read(prefix+'rich-city-build.js').decode().splitlines() if x.strip() and not x.lstrip().startswith('//')]
  assert len(flag)==39 and all(re.fullmatch(r'export const RICH_CITY_[A-Z_]+\s*=\s*null;',x) for x in flag)
 return 150
def exact_json(raw):
 def unique(pairs):
  out={}
  for k,v in pairs:
   assert k not in out,'duplicate identity key';out[k]=v
  return out
 return json.loads(raw,object_pairs_hook=unique)
def engine_check(disp):
 for n,h in SIX.items():assert n in disp and H(disp[n])==h,n
 # With exact six fixed bytes, all relative imports stay inside this set.
 for n in SIX:
  if n.endswith('.mjs'):
   for m in re.finditer(r"from\s*['\"](\./[^'\"]+)['\"]",disp[n].decode()):
    assert m[1][2:] in SIX,(n,m[1])
 routes=json.loads(disp['enrollment-routes.json']);assert len(routes)==13
 acl=json.loads(re.search(r'FULL_ACL=Object.freeze\((\{[^\n]+\})\);',disp['pinned-enrollment-driver.mjs'].decode())[1])
 for k,v in {'gs_ops_applicant_rpc':'cdae86597d01fac52d1177499a64cb43be8a8dbff6cbe1ecf0a2722aebc4f76b','gs_ops_verifier_rpc':'14442927ed3bc2f6c1ac58bdf23cced2017dce1cfdb4d483885320864ab19072','gs_ops_activator_rpc':'048ac9b96eef45c741ff4329cd2037d1d68fee68282b60373dbaf2bca83840e0'}.items():
  assert H(json.dumps(acl[k],separators=(',',':')).encode())==v
  assert all(x.startswith('gramsetu_ops_runtime.') for x in acl[k])
 assert set(acl)=={'gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc'}
 for n,r in routes.items():
  for role in r['lanes']:assert 'gramsetu_ops_runtime.'+n+'('+','.join(x[1] for x in r['params'])+')' in acl[role]
 return 6
def replace_one(text,a,b):assert text.count(a)==1,a;return text.replace(a,b)
def main():
 p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--source-sha',required=True);p.add_argument('--source-tree',required=True);p.add_argument('--historical-pg',type=Path,required=True);p.add_argument('--historical-dispatcher',type=Path,required=True);p.add_argument('--validate-source-only',action='store_true')
 p.add_argument('--archive',type=Path);p.add_argument('--archive-sha');p.add_argument('--closed-manifest-sha');p.add_argument('--dispatcher',type=Path);p.add_argument('--dispatcher-sha');p.add_argument('--output',type=Path)
 a=p.parse_args();root=a.source_root.resolve();old,oldm=verify(a.historical_pg,OLD_PG);old_disp,_=verify(a.historical_dispatcher,OLD_DISP)
 sourcecheck(root,a.source_sha,a.source_tree,old);engine_check(old_disp)
 if a.validate_source_only:print('PASS exact nine current direct source pins, old historical manifests, six unchanged imported engine files, 13 exact routes and three ACL fingerprints, strict role-only derivative. Source-only.');return
 assert all((a.archive,a.archive_sha,a.closed_manifest_sha,a.dispatcher,a.dispatcher_sha,a.output)) and a.dispatcher_sha!=OLD_DISP
 closed(root,a.source_sha,a.archive,a.archive_sha,a.closed_manifest_sha)
 disp,dm=verify(a.dispatcher,a.dispatcher_sha);engine_check(disp);assert all(disp[n]==old_disp[n] for n in SIX)
 identity=dict(group='rich-dispatcher',source_sha=a.source_sha,source_tree=a.source_tree,archive_sha256=a.archive_sha,closed_manifest_sha256=a.closed_manifest_sha)
 assert exact_json(disp['REVIEW-IDENTITY.json'])==identity,'dispatcher exact source identity mismatch'
 # Source-only derivation. This is not a signed host admission; final dispatcher
 # manifest has to be independently reviewed/frozen by the caller.
 out=a.output.resolve();assert not out.exists() and not out.is_relative_to(root)
 out.mkdir(mode=0o700,parents=False)
 for n,b in old.items():
  if n not in ('adapter.mjs','adapter.test.mjs','README.md'):(out/n).write_bytes(b)
 (out/'ORIGIN-C27-SHA256SUMS').write_bytes(oldm);(out/'ORIGIN-C27-README.md').write_bytes(old['README.md'])
 adapter=old['adapter.mjs'].decode()
 for x,y in [(OLD,a.source_sha),(OLD_ARCH,a.archive_sha),(OLD_DISP,a.dispatcher_sha)]:adapter=replace_one(adapter,x,y)
 (out/'adapter.mjs').write_text(adapter)
 tests=old['adapter.test.mjs'].decode()
 tests=replace_one(tests,OLD,a.source_sha);tests=replace_one(tests,OLD_ARCH,a.archive_sha)
 marker=' const connect=await createReviewedEnrollmentPgConnect(options);'
 extra=""" const sourceVariant=async(overrides,packageSha=ENROLLMENT_PACKAGE_SHA256)=>{
 const vp={...profile,...overrides,lanes:{}};
 for(const role of ROLES)vp.lanes[role]={...profile.lanes[role],transport_review_sha256:enrollmentTransportDigest(vp,role,packageSha)};
 const ps=digest(vp),hs={...hostScope,sourceSha:vp.source_sha,archiveSha256:vp.archive_sha256,profileSha:ps,dispatcherPackageSha256:packageSha,enrollmentPackageSha256:packageSha};
 const rv={...review,...hs,rolePins:ROLES.map(role=>({role,transportReviewSha256:vp.lanes[role].transport_review_sha256,aclSha256:vp.lanes[role].allowlist_sha256}))};
 await assert.rejects(createReviewedEnrollmentPgConnect({...options,profile:vp,profileSha:ps,hostScope:hs,review:rv,...signed(rv)}));
 };
 await assert.rejects(createReviewedEnrollmentPgConnect());
 await assert.rejects(createReviewedEnrollmentPgConnect({...options,enabled:false}));
 await sourceVariant({source_sha:'"""+OLD+"""'});
 await sourceVariant({archive_sha256:'"""+OLD_ARCH+"""'});
 await sourceVariant({},'"""+OLD_DISP+"""');
 await assert.rejects(createReviewedEnrollmentPgConnect({...options,hostScope:{...hostScope,origin:'https://other.invalid'}}));
 await assert.rejects(createReviewedEnrollmentPgConnect({...options,hostScope:{...hostScope,deploymentId:'dpl_OTHER'}}));
 await assert.rejects(createReviewedEnrollmentPgConnect({...options,clock:()=>review.validUntilMs}));
"""
 tests=replace_one(tests,marker,extra+marker);(out/'adapter.test.mjs').write_text(tests)
 receipt={'version':'GS_ENROLLMENT_PG_REBIND_SOURCE_ONLY_V1','source_sha':a.source_sha,'source_tree':a.source_tree,'archive_sha256':a.archive_sha,'closed_manifest_sha256':a.closed_manifest_sha,'dispatcher_manifest_sha256':a.dispatcher_sha,'historical_pg_manifest_sha256':OLD_PG,'historical_dispatcher_manifest_sha256':OLD_DISP,'direct_pins':9,'imported_dependency_pins':SIX,'routes':13,'role_acl_count':3,'null_flags':39,'host_admitted':False,'native_pg_qa_status':'UNEXECUTED_REISSUE'}
 (out/'SOURCE-REBIND.json').write_text(json.dumps(receipt,sort_keys=True,indent=2)+'\n')
 (out/'REVIEW-IDENTITY.json').write_text(json.dumps(dict(identity,group='enrollment-pg'),sort_keys=True,indent=2)+'\n')
 (out/'README.md').write_text('Source-only enrollment PG reissue, exact independent input scope in SOURCE-REBIND.json. Historical c27 adapter is unchanged apart from exact source SHA, closed archive SHA and independently reviewed dispatcher manifest SHA; strict pg8.23.1 client, nine direct pin bytes, six imported enrollment modules, three full ACL digests, 13 routes unmodified. No actual host or provider/DB connection, no real authority/keys, no actual PG17 proof; Node synthetic test can be run with GS_SOURCE_ROOT and GS_ENROLLMENT_ROOT exact roots via run-review.sh. Separate independently signed infrastructure admission and real restricted DB role checks remain mandatory. No self-referential identity: inputs are earlier immutable source snapshot and dispatcher package, not this evidence manifest.\n')
 # No secrets, dependencies, logs or unreviewed files included.
 manifest=''.join(H(p.read_bytes())+'  '+str(p.relative_to(out))+'\n' for p in sorted(out.iterdir()))
 (out/'SHA256SUMS').write_text(manifest)
 print('PASS source-only rebind',H(manifest.encode()),'UNEXECUTED_REISSUE')
if __name__=='__main__':main()
