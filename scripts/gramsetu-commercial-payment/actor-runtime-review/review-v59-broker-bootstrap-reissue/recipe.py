#!/usr/bin/env python3
"""Prepare first-party broker source-only review candidate; inspect bootstrap blockers.
Never creates runtime key, store, signer, host, network, active packet or deployment.
"""
import argparse, importlib.util, json, pathlib, re, sys
sys.dont_write_bytecode=True
PRE_SHA='b8a7b9b8c013ace2115b52dcaf9be0724e2dc1eae975bbe8cf40be759c606dad'
HARDENED='scripts/gramsetu-commercial-payment/actor-runtime-review/review-c27-private-host-ci/broker-hardened'
HARDENED_SHA='65070bc0e100c8b0adf4543814bb2bdd784ba724cef46b876670fd7cbe4efcfe'
FILES=('broker-server.mjs','contract.mjs','rate-worker.mjs','store.mjs')
PINS={
 'broker-server.mjs':'98717529d3b0e1514e4d5c2917ff0e8b1f26224ec01db84f7ef8ff34422499b9',
 'contract.mjs':'101a338e663370aadc894d53a7a74ab9f72e7fca13c988c3b67ab739e6724431',
 'rate-worker.mjs':'d66927be894f57552634dd0fcb4107878ffd1761c31c7708b7689c9f1f457a14',
 'store.mjs':'ff335ce0f260deabae8f877390d4729efbb8dc93d5be631a213518af55ddcbed',
}
BOOT_PINS={'server-entry.mjs':'167c216a1d5db7d3c1b1b3da49a1b29b7fdf72cd03d6897a6224c8fa01a47b82','stage-private-function.mjs':'966e3f10ed3ed5240876ff9797b4d9ffc03255b578637fb64ef69261f8248970'}
def load_preflight(p):
    import hashlib
    p=pathlib.Path(p).resolve()
    if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest()!=PRE_SHA:raise ValueError('preflight source drift')
    spec=importlib.util.spec_from_file_location('reviewed_closure',p);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
def canonical(m,v):return (json.dumps(v,sort_keys=True,indent=2)+'\n').encode()
def identity(g,arch,group):
    return {'group':group,'source_sha':g.sha,'source_tree':g.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256']}
def build_broker(m,g,arch,out):
    rows=g.package(HARDENED,HARDENED_SHA)
    m.need(all(rows.get(f)==h for f,h in PINS.items()),'current hardened broker bytes mismatch')
    root=pathlib.Path(out)
    m.need(not root.exists() and root.resolve()!=g.repo and g.repo not in root.resolve().parents,'private new source output required')
    content={f:g.read(HARDENED+'/'+f) for f in FILES}
    # These exact hardened source modules remain local-only. No source string replacement.
    m.need(b'local===true' in content['store.mjs'] and b'LOCAL' in content['contract.mjs'],'nonlocal gate missing')
    content['REVIEW-IDENTITY.json']=canonical(m,identity(g,arch,'first-party-broker'))
    current_pins={HARDENED+'/SHA256SUMS':HARDENED_SHA,**{HARDENED+'/'+f:h for f,h in PINS.items()},m.PACK:g.digest(m.PACK),m.ALLOW:g.digest(m.ALLOW)}
    content['SOURCE-PINS.sha256']=''.join(h+'  '+p+'\n' for p,h in sorted(current_pins.items())).encode()
    content['README.md']=b'''# First-party broker V5.9 source candidate only
The four runtime source modules are exact unchanged hardened locally reviewed reference bytes. This package identity is bound to the specified original marketplace source and closed archive; it is not an independent host or runtime role approval. Actual nonlocal broker/signer stores deny construction; local test SQLite highwater is not external durable authority. No active packet, signer/store keys, host, workload identity, provider, credentials, bootstrap or deployment. Before composition, independently verify new real observer, signers and non-co-restorable monotonic highwater, role/issuer/route/manifest bindings and actual current source. No default-on activation or source-hash substitution.
'''
    manifest=''.join(m.digest(b)+'  '+p+'\n' for p,b in sorted(content.items())).encode()
    root.mkdir(parents=True)
    for p,b in sorted(content.items()): (root/p).write_bytes(b)
    (root/'SHA256SUMS').write_bytes(manifest)
    return {'candidate_manifest_sha256':m.digest(manifest),'candidate_members':len(content),'source_identity':identity(g,arch,'first-party-broker'),'actual_nonlocal_admission':False}
def check_broker(m,g,arch,root):
    root=pathlib.Path(root); m.need(root.is_dir() and not root.is_symlink(),'candidate directory denied')
    raw=(root/'SHA256SUMS').read_bytes(); rows=m.checksum_rows(raw)
    expected=set(FILES)|{'REVIEW-IDENTITY.json','SOURCE-PINS.sha256','README.md'}
    m.need(set(rows)==expected and {p.name for p in root.iterdir()}==expected|{'SHA256SUMS'},'candidate extra/missing member')
    for n,h in rows.items():
        p=root/n;m.need(p.is_file() and not p.is_symlink() and m.digest(p.read_bytes())==h,'candidate byte drift')
    m.need(m.json_read((root/'REVIEW-IDENTITY.json').read_bytes())==identity(g,arch,'first-party-broker'),'candidate source identity mismatch')
    m.need(all(rows[f]==PINS[f] for f in FILES),'runtime source drift')
    pins=m.checksum_rows((root/'SOURCE-PINS.sha256').read_bytes())
    expected_pins={HARDENED+'/SHA256SUMS':HARDENED_SHA,**{HARDENED+'/'+f:h for f,h in PINS.items()},m.PACK:g.digest(m.PACK),m.ALLOW:g.digest(m.ALLOW)}
    m.need(pins==expected_pins and all(g.digest(p)==h for p,h in pins.items()),'canonical source pin drift')
    return m.digest(raw)
def bootstrap_plan(m,g,arch,receipt=None,pg=None):
    name,h=m.GROUPS['protected-bootstrap']; old=m.FROZEN+name
    rows=g.package(old,h);m.need(all(rows.get(n)==v for n,v in BOOT_PINS.items()),'historical bootstrap drift')
    result={'version':'GS_V59_PROTECTED_BOOTSTRAP_REISSUE_INPUTS_V1','identity':identity(g,arch,'protected-bootstrap'),
        'old_bootstrap_reference_only':{'group':name,'manifest_sha256':h,'entrypoint_pins':BOOT_PINS},
        'required_source_siblings':sorted(set(m.GROUPS)-{'protected-bootstrap'}),
        'verified_candidate_source_siblings':None,'staging_ready':False,'deployment_ready':False,'independent_admission_verified':False,
        'required_fresh_source_inputs':[
        'current independently reviewed rich-dispatcher and vercel-enrollment-payment exact fresh manifest digests and new source paths',
        'fresh enrollment-pg, payment-pg, vercel-payment, vercel-payment-pg and first-party-broker exact manifests and roles',
        'new current private server import/runtime dependency closure and complete inventory, not old 672-file inventory',
        'independently reviewed exact method/path manifest, raw ingress and source-bound current role/operation gates; no promotion of dormant .invalid flags',
        'current protected entry source diff independently reviewed from prior v2 packet and hard deadline; verify exact source/archive/issuer/host bindings and preserve strict denial/unknown readback'
        ],
        'required_external_authority':['actual protected immutable deployment, issuer/JWKS and isolation observations','independent Tech/Ops signers and exact approved source/route/role scope','actual durable broker, external rollback-resistant highwater, current observer and rate/nonce/consumption state','restricted isolated DB roles and actual managed synthetic sessions','separate genuine provider TEST merchant approval']}
    if receipt is not None:
        # Verify seven fresh sibling manifests in a separate source snapshot.
        # No bootstrap package is created, and no independent authority inferred.
        keys={'version','source_sha','source_tree','archive_sha256','closed_manifest_sha256','package_source_sha','package_source_tree','packages'}
        m.need(isinstance(receipt,dict) and set(receipt)==keys and receipt['version']=='GS_V59_PROTECTED_BOOTSTRAP_INPUT_REVIEW_V1','bootstrap receipt schema denied')
        m.need(receipt['source_sha']==g.sha and receipt['source_tree']==g.tree and receipt['archive_sha256']==arch['archive_sha256'] and receipt['closed_manifest_sha256']==arch['closed_manifest_sha256'],'bootstrap receipt source/archive mismatch')
        m.need(pg is not None and pg.sha!=g.sha and receipt['package_source_sha']==pg.sha and receipt['package_source_tree']==pg.tree,'bootstrap candidate snapshot mismatch')
        packs=receipt['packages'];m.need(isinstance(packs,dict) and set(packs)==set(m.GROUPS)-{'protected-bootstrap'},'seven fresh source siblings required')
        seen=set();verified={};old_hashes={h for _,h in m.GROUPS.values()}
        for group,item in sorted(packs.items()):
            m.need(isinstance(item,dict) and set(item)=={'root','manifest_sha256'},'bootstrap sibling schema denied')
            root,h=item['root'],item['manifest_sha256']
            m.need(m.path_ok(root) and root.startswith(m.AR+'review-') and root.count('/')==3 and 'c27' not in root.split('/')[-1] and root not in seen and isinstance(h,str) and m.SHA.fullmatch(h) and h not in old_hashes,'old/duplicate sibling denied')
            seen.add(root); entries=pg.package(root,h)
            actual={n[len(root)+1:] for n in pg.entries if n.startswith(root+'/')}
            m.need(actual==set(entries)|{'SHA256SUMS'} and 'REVIEW-IDENTITY.json' in entries and m.REQUIRED_ENTRYPOINTS[group]<=set(entries),'fresh sibling inventory incomplete')
            m.need(m.json_read(pg.read(root+'/REVIEW-IDENTITY.json'))==identity(g,arch,group),'fresh sibling identity mismatch')
            m.need(all(len(pg.read(root+'/'+p))>0 for p in m.REQUIRED_ENTRYPOINTS[group]),'empty sibling entrypoint')
            verified[group]={'root':root,'manifest_sha256':h,'members':len(entries)}
        result['verified_candidate_source_siblings']=verified
    result['state']='BLOCKED_7_FRESH_SIBLINGS_AND_CURRENT_BOOTSTRAP_REVIEW' if receipt is None else 'SIBLING_BYTES_ONLY_VERIFIED_BOOTSTRAP_REVIEW_AND_ADMISSION_PENDING'
    return result
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--preflight',required=True);p.add_argument('--repo',required=True);p.add_argument('--sha',required=True);p.add_argument('--broker-out');p.add_argument('--bootstrap-receipt');p.add_argument('--package-repo');p.add_argument('--package-sha');a=p.parse_args()
    m=load_preflight(a.preflight);g=m.Git(a.repo,a.sha);arch,_=m.build_closed(g)
    m.need(bool(a.bootstrap_receipt)==bool(a.package_repo)==bool(a.package_sha),'complete separate package receipt required')
    receipt=m.json_read(pathlib.Path(a.bootstrap_receipt).read_bytes()) if a.bootstrap_receipt else None
    pg=m.Git(a.package_repo,a.package_sha) if receipt else None
    boot=bootstrap_plan(m,g,arch,receipt,pg);broker=None
    if a.broker_out:
        broker=build_broker(m,g,arch,a.broker_out);m.need(check_broker(m,g,arch,a.broker_out)==broker['candidate_manifest_sha256'],'candidate verification failed')
    print(json.dumps({'broker':broker,'bootstrap':boot},sort_keys=True,indent=2))
if __name__=='__main__':main()
