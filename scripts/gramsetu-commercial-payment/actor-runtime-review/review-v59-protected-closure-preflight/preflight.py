#!/usr/bin/env python3
"""GramSetu V5.9 protected TEST source closure preflight; never stages/deploys.
No credentials, external connections, runtime grants or admission signatures.
Historical dependency manifests are diagnostic reference, never copied as current inventory.
"""
import argparse, hashlib, json, pathlib, re, subprocess, tempfile, zipfile
from collections import Counter
AR='scripts/gramsetu-commercial-payment/actor-runtime-review/'
FROZEN=AR+'review-c27-private-host-ci/frozen-c27-host/'
PACK='scripts/package_gramsetu_rich_city_closed_v5_9.py'
ALLOW='scripts/rich-city-closed-source-allowlist-v5-9.json'
VERIFY='scripts/verify_gramsetu_reviewed_v5_9_source.py'
INVENTORY='scripts/reviewed-gramsetu-v5-9-source.inventory'
GROUPS={
 'enrollment-pg':('review-enrollment-pg-c27','78c8a555b64465ac3b1227e6bccc7fd15455a5c9bf564a2fc0ffd498cf6f98b6'),
 'first-party-broker':('review-first-party-broker-c27','6f96fc6a18240a99a6ee57049df3bb001e21cbe9e5c0e2a7fb3b0b29bbb35e83'),
 'payment-pg':('review-payment-pg-c27','b82000af9752dff9cb9214ae81c7ed3d8290a6be112fadf87dc76a8573c7d940'),
 'protected-bootstrap':('review-protected-host-bootstrap-c27','56f15b976ca4ecd974bde23b8740960b8e6f6915f0fb89dd995757a100fecd12'),
 'rich-dispatcher':('review-rich-dispatcher-enrollment-c27-closed','a91ab47e7a8370066c0218b827ba6a9f20213a998b4e8a5e3c06dae680e89229'),
 'vercel-enrollment-payment':('review-vercel-enrollment-payment-c27','c3a3666649df1db3fa8de159a9f4cee324d570b8a0918a9da191f05877b3db1b'),
 'vercel-payment':('review-vercel-payment-c27','463e2894523ec5757e08a7a5875870c85412d9e7bbf27f7e9b87449d3e4ba659'),
 'vercel-payment-pg':('review-vercel-payment-pg-c27','8e33b55f935082155372ff2aae0d7dad21de817277f96b4b60b891115797060a'),
}
REQUIRED_ENTRYPOINTS={
 'enrollment-pg':{'adapter.mjs','strict-pg-client.mjs','package.json','package-lock.json'},
 'first-party-broker':{'broker-server.mjs','contract.mjs','rate-worker.mjs','store.mjs'},
 'payment-pg':{'adapter.mjs','native-acl.mjs','strict-pg-client.mjs','package.json','package-lock.json'},
 'protected-bootstrap':{'server-entry.mjs','stage-private-function.mjs'},
 'rich-dispatcher':{'bounds.mjs','enrollment-http.mjs','host-binder/rich-reviewed-host-binding.mjs','live-native-driver.mjs','live-rpc-contract.mjs','pickup-offer-http.mjs','pinned-enrollment-driver.mjs','pinned-pickup-offer-driver.mjs','refund-discovery-driver.mjs'},
 'vercel-enrollment-payment':{'composition.mjs','dispatcher.mjs','enrollment-host-policy.mjs','ingress.mjs','platform-admission.mjs','refund-discovery-driver.mjs'},
 'vercel-payment':{'payment-admission.mjs'},
 'vercel-payment-pg':{'payment-admission.mjs'},
}
HISTORIC_SOURCE='c27ff918b2b34c17dae3c031d73fb3840ea9b86b'
HISTORIC_INVENTORY='73ab39bec9869fdae3596b89ba89cd27c7004201604eeab26e9d1716cfc4e4a1'
SHA=re.compile(r'[a-f0-9]{64}')
PATH=re.compile(r'[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*')
class Denied(ValueError): pass
def need(ok,why):
    if not ok: raise Denied(why)
def digest(b): return hashlib.sha256(b).hexdigest()
def path_ok(s):
    return isinstance(s,str) and PATH.fullmatch(s) and all(x not in ('.','..') for x in s.split('/'))
def json_read(b):
    def unique(pairs):
        d={}
        for k,v in pairs:
            need(k not in d,'duplicate JSON key')
            d[k]=v
        return d
    return json.loads(b,object_pairs_hook=unique)
def checksum_rows(b):
    out={}
    for line in b.decode('utf-8').splitlines():
        m=re.fullmatch(r'([a-f0-9]{64})  (.+)',line)
        need(m and path_ok(m[2]) and m[2] not in out,'invalid checksum inventory')
        out[m[2]]=m[1]
    need(bool(out),'empty checksum inventory')
    return out
class Git:
    def __init__(self,repo,sha):
        self.repo=pathlib.Path(repo).resolve(); self.sha=sha
        need(re.fullmatch(r'[a-f0-9]{40}',sha or ''),'exact commit required')
        need(self.git('rev-parse','--verify',sha+'^{commit}').decode().strip()==sha,'commit mismatch')
        self.tree=self.git('rev-parse',sha+'^{tree}').decode().strip(); self.entries={}; self.cache={}
        for row in self.git('ls-tree','-rz',sha).split(b'\0'):
            if not row: continue
            meta,path=row.split(b'\t',1); mode,typ,oid=meta.decode().split()
            self.entries[path.decode()]=(mode,typ,oid)
    def git(self,*args): return subprocess.check_output(['git','-C',str(self.repo),*args],stderr=subprocess.DEVNULL)
    def read(self,name):
        need(path_ok(name) and name in self.entries,'untracked/missing path')
        mode,typ,oid=self.entries[name]; need(mode in ('100644','100755') and typ=='blob','nonregular source')
        if oid not in self.cache:
            content=self.git('cat-file','blob',oid);need(len(content)<=8*1024*1024,'oversize dependency'); self.cache[oid]=content
        return self.cache[oid]
    def digest(self,name): return digest(self.read(name))
    def match(self,name,expected):
        if name not in self.entries:return {'path':name,'historic_sha256':expected,'status':'MISSING'}
        mode,typ,_=self.entries[name]
        if mode not in ('100644','100755') or typ!='blob':return {'path':name,'historic_sha256':expected,'status':'NONREGULAR'}
        now=self.digest(name)
        return {'path':name,'historic_sha256':expected,'current_sha256':now,'status':'BYTE_IDENTICAL_UNREVIEWED' if now==expected else 'CHANGED_REVIEW_REQUIRED'}
    def package(self,root,manifest_sha):
        need(path_ok(root) and SHA.fullmatch(manifest_sha),'package root or manifest digest invalid')
        p=root+'/SHA256SUMS'; b=self.read(p);need(digest(b)==manifest_sha,'package manifest mismatch')
        rows=checksum_rows(b);need('SHA256SUMS' not in rows,'recursive manifest')
        for path,h in rows.items():need(self.digest(root+'/'+path)==h,'package member mismatch')
        return rows
def verify_archive_bytes(blob,sha,source_files=150,archive_members=151):
    import io
    prefix='gramsetu/marketplace/'
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        names=z.namelist();need(len(names)==archive_members==len(set(names)),'archive size/duplicate')
        need(all(n.startswith(prefix) and re.fullmatch(r'[A-Za-z0-9_.-]+',n[len(prefix):]) for n in names),'archive path denied')
        need(all(i.external_attr>>16==0o100644 and i.file_size<=8*1024*1024 and not i.flag_bits&1 for i in z.infolist()),'archive member mode/size denied')
        raw=z.read(prefix+'review-manifest.json');m=json_read(raw)
        need(m.get('source_sha')==sha and m.get('version')=='GS_RICH_CLOSED_REVIEW_V5_9' and m.get('mode')=='DEFAULT_CLOSED_REVIEW','archive identity denied')
        need(all(m.get(k) is False for k in ('production_ready','deployable','server_runtime_included','external_connections_allowed','private_visual_supplement_included')),'archive not closed')
        need(len(m['source_files'])==source_files and len(m['files'])==source_files and set(names)=={prefix+n for n in m['files']}|{prefix+'review-manifest.json'},'archive manifest inventory mismatch')
        for n,h in m['files'].items():need(SHA.fullmatch(h) and digest(z.read(prefix+n))==h,'archive member digest mismatch')
        rich=z.read(prefix+'rich-city-build.js').decode();decs=re.findall(r'^export const (RICH_CITY_[A-Z_]+)\s*=\s*null;$',rich,re.M)
        code=[l.strip() for l in rich.splitlines() if l.strip() and not l.lstrip().startswith('//')]
        need(len(decs)==len(set(decs))==len(code)==39,'build flags not exactly 39 null declarations')
        return {'archive_sha256':digest(blob),'closed_manifest_sha256':digest(raw),'archive_members':archive_members,'source_files':source_files,'null_flags':len(decs)}
def build_closed(g):
    # Running checkout scripts only if exact committed bytes; no mutable source identity.
    for p in (PACK,ALLOW,VERIFY,INVENTORY):
        current=g.repo/p;need(current.is_file() and not current.is_symlink() and current.read_bytes()==g.read(p),'checkout verifier/packager drift')
    subprocess.run(['python3',str(g.repo/VERIFY),'--repo',str(g.repo),'--sha',g.sha],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    # The existing reviewed builder writes one ephemeral deterministic ZIP, then cleans up.
    with tempfile.TemporaryDirectory(prefix='gs-closure-preflight-') as d:
        out=pathlib.Path(d)/'review.zip'
        stdout=subprocess.check_output(['python3',str(g.repo/PACK),'--repo',str(g.repo),'--sha',g.sha,'--out',str(out)],stderr=subprocess.DEVNULL)
        result=json_read(stdout); blob=out.read_bytes()
        arch=verify_archive_bytes(blob,g.sha); need(result['archive_sha256']==arch['archive_sha256'],'builder digest mismatch')
        return arch,blob
def historical_map(g):
    groups={}; old_names={n for n,h in GROUPS.values()}
    def identify(path,sha):
        parts=path.split('/')
        if path.startswith(AR) and len(parts)>3 and parts[3] in old_names:
            frozen=FROZEN+parts[3]+'/'+ '/'.join(parts[4:])
            need(g.digest(frozen)==sha,'frozen sibling mismatch')
            return {'path':path,'historic_sha256':sha,'status':'SOURCE_BOUND_HISTORICAL_REISSUE_REQUIRED'}
        return g.match(path,sha)
    for group,(name,manifest_sha) in sorted(GROUPS.items()):
        root=FROZEN+name; rows=g.package(root,manifest_sha)
        pins=checksum_rows(g.read(root+'/SOURCE-PINS.sha256')) if 'SOURCE-PINS.sha256' in rows else {}
        groups[group]={'historic_package':name,'historic_manifest_sha256':manifest_sha,'verified_members':len(rows),
            'current_status':'FRESH_SOURCE_BOUND_REISSUE_MISSING','expected_entrypoints':sorted(REQUIRED_ENTRYPOINTS[group]),
            'direct_pins':[identify(p,h) for p,h in sorted(pins.items())]}
    raw=g.read(FROZEN+GROUPS['protected-bootstrap'][0]+'/bundle-source.inventory')
    need(digest(raw)==HISTORIC_INVENTORY,'historical closure inventory drift')
    inv=checksum_rows(raw);need(len(inv)==672,'old inventory count changed')
    items=[identify(p,h) for p,h in sorted(inv.items())]
    counts=Counter(x['status'] for x in items)
    return groups,dict(sorted(counts.items())),[x for x in items if x['status'] not in ('BYTE_IDENTICAL_UNREVIEWED','SOURCE_BOUND_HISTORICAL_REISSUE_REQUIRED')]
def verify_candidate_receipt(g,archive,receipt,package_git):
    # Strict source-only receipt (not an approval, no signatures or secrets allowed).
    keys={'version','source_sha','source_tree','archive_sha256','closed_manifest_sha256','package_source_sha','package_source_tree','packages'}
    need(isinstance(receipt,dict) and set(receipt)==keys and receipt['version']=='GS_V59_PROTECTED_SOURCE_REISSUE_REVIEW_V1','receipt schema denied')
    need(receipt['source_sha']==g.sha and receipt['source_tree']==g.tree and receipt['archive_sha256']==archive['archive_sha256'] and receipt['closed_manifest_sha256']==archive['closed_manifest_sha256'],'receipt source/archive mismatch')
    # Package identity is a separate immutable snapshot: embedded review identity
    # cannot contain its own commit/tree digest (self-referential fixed point).
    need(package_git is not None and package_git.sha!=g.sha and receipt['package_source_sha']==package_git.sha and receipt['package_source_tree']==package_git.tree,'candidate package snapshot mismatch')
    packs=receipt['packages'];need(isinstance(packs,dict) and set(packs)==set(GROUPS),'all eight fresh packages required')
    old_hashes={h for _,h in GROUPS.values()}; seen=set(); results={}
    for group,item in sorted(packs.items()):
        need(isinstance(item,dict) and set(item)=={'root','manifest_sha256'},'candidate package schema denied')
        root,h=item['root'],item['manifest_sha256']
        need(path_ok(root) and root.startswith(AR+'review-') and root.count('/')==3 and not root.endswith('-c27') and 'c27' not in root.split('/')[-1] and root not in seen and isinstance(h,str) and SHA.fullmatch(h) and h not in old_hashes,'old/duplicate/invalid package denied')
        seen.add(root); rows=package_git.package(root,h)
        actual={n[len(root)+1:] for n in package_git.entries if n.startswith(root+'/')}
        need(actual==set(rows)|{'SHA256SUMS'},'candidate extra/missing member')
        # Require explicit current identity in each package. This is review evidence
        # only; asserts no runtime semantic or signer approval.
        need('REVIEW-IDENTITY.json' in rows and REQUIRED_ENTRYPOINTS[group]<=set(rows),'missing package identity/entrypoint')
        need(all(len(package_git.read(root+'/'+p))>0 for p in REQUIRED_ENTRYPOINTS[group]),'empty package entrypoint')
        ident=json_read(package_git.read(root+'/REVIEW-IDENTITY.json'))
        need(ident=={'group':group,'source_sha':g.sha,'source_tree':g.tree,'archive_sha256':archive['archive_sha256'],'closed_manifest_sha256':archive['closed_manifest_sha256']},'package identity mismatch')
        results[group]={'root':root,'manifest_sha256':h,'verified_members':len(rows)}
    return results
def preflight(repo,sha,archive_path=None,receipt_path=None,package_repo=None,package_sha=None):
    g=Git(repo,sha); need(sha!=HISTORIC_SOURCE,'historic source denied')
    archive,blob=build_closed(g)
    if archive_path:
        other=pathlib.Path(archive_path).read_bytes();need(other==blob,'supplied archive differs from exact reconstructed current archive')
    groups,counts,drift=historical_map(g)
    candidate=None
    need(bool(receipt_path)==bool(package_repo)==bool(package_sha),'receipt and separate candidate package snapshot must be supplied together')
    if receipt_path:
        pg=Git(package_repo,package_sha)
        candidate=verify_candidate_receipt(g,archive,json_read(pathlib.Path(receipt_path).read_bytes()),pg)
    return {'version':'GS_V59_PROTECTED_CLOSURE_PREFLIGHT_V1','source_sha':sha,'source_tree':g.tree,'closed_archive':archive,
        'historical_reference_only':{'source_sha':HISTORIC_SOURCE,'inventory_sha256':HISTORIC_INVENTORY,'member_classification_counts':counts,'changed_or_missing_paths':drift},
        'required_packages':groups,'candidate_receipt_verified_bytes_only':candidate,
        'staging_ready':False,'deployment_ready':False,'independent_admission_verified':False,
        'state':'BLOCKED_PENDING_INDEPENDENT_SOURCE_REISSUE_AND_ADMISSION' if candidate is None else 'SOURCE_RECEIPT_BYTES_VERIFIED_NOT_RUNTIME_CLOSURE',
        'missing_external_authority':['immutable observed protected host/issuer/JWKS','independent Tech/Ops current source/route/role approval','durable first-party broker and independent rollback-resistant highwater','actual restricted isolated DB roles and managed synthetic session','genuine provider TEST merchant separately'],
        'note':'No runtime closure or deployment produced. Byte identity is reusable source evidence only; every dependency and actual runtime remains independently reviewed.'}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--repo',required=True);p.add_argument('--sha',required=True);p.add_argument('--archive');p.add_argument('--receipt');p.add_argument('--package-repo');p.add_argument('--package-sha')
    a=p.parse_args()
    try: print(json.dumps(preflight(a.repo,a.sha,a.archive,a.receipt,a.package_repo,a.package_sha),sort_keys=True,indent=2))
    except (Denied,ValueError,KeyError,TypeError,OSError,subprocess.SubprocessError,zipfile.BadZipFile): p.exit(2,'GS_CLOSURE_PREFLIGHT_DENIED\n')
if __name__=='__main__':main()
