#!/usr/bin/env python3
"""Exact V5.9 private structural source inventory planner. No deploy or runtime admission."""
import argparse, hashlib, importlib.util, json, pathlib, posixpath, re, sys
sys.dont_write_bytecode=True
PRE='b8a7b9b8c013ace2115b52dcaf9be0724e2dc1eae975bbe8cf40be759c606dad'
AR='scripts/gramsetu-commercial-payment/actor-runtime-review/'
R='scripts/gramsetu-commercial-payment/'
M='gramsetu/marketplace/'
# Exact verifiedPackage calls in current composition. Entire manifests required
# even when test/README bytes are only integrity attestations, never executed.
LEGACY={
 'review-pg-transport':'65e5bb1655bec0536a15ffea874afba310d02f1d7a8ef3cdfecdd1eef68097c0',
 'review-vercel-protected-ingress-904':'748b111adfdaff24e37144f9d53c8a62d26a91349257361dc55ccc5121996b45',
 'review-vercel-enrollment-904':'01ece9b14faafeccfe06075eebb13f81fe983aef29fbf042c1277c0c4db58c03',
}
# Explicit runtime dynamic roots from canonical source-bound current entry,
# composition, dispatcher, current host binder, enrollment and payment adapters.
# Optional inactive aftercare/support/refund-worker/offer source contracts are
# included only if actively checked by a runtime pin or static import.
ROOTS=(
 R+'reviewed-host-binding.mjs',M+'village-city-browser-bridge-v8.mjs',M+'rich-shell-binding-v8.mjs',M+'operational-artifact-loader.mjs',
 R+'neon-auth.mjs',R+'auth-proxy.mjs',R+'rate-limiter.mjs',R+'runtime.mjs',R+'razorpay.mjs',R+'postgres-port.mjs',
 AR+'review-rich-test-payment-commissioning/rich-test-payment-server.mjs',
 AR+'increment-0226/payment-buyer-preflight.mjs',AR+'increment-0226/refund-status-discovery.mjs',
 AR+'increment-0224-hardening/guest-collection-route.mjs',AR+'increment-0224-hardening/collection-committed-runner.mjs',
 AR+'review-0256-hardened/core-test-assembly.mjs',AR+'review-0256-hardened/pinned-test-driver.mjs',
 AR+'review-0257-v8/pickup-read-http.mjs',AR+'review-0257-v8/pinned-pickup-read-driver.mjs',
 AR+'review-pg-transport/adapter.mjs',AR+'review-pg-transport/strict-pg-client.mjs',
 AR+'live-rpc-contract.mjs',AR+'bounds.mjs',AR+'live-native-driver.mjs',
)
# Only these current sibling SOURCE-PINS are actually read by runtime modules.
ACTIVE_PIN_READERS=('enrollment-pg','payment-pg','vercel-payment','vercel-payment-pg')
# Scope active web entry; broker runtime module files are retained by package
# manifest but never instantiated by web function.
DYNAMIC_SIBLING_ROOTS={
 'rich-dispatcher':('host-binder/rich-reviewed-host-binding.mjs','host-binder/rich-text-deployment.mjs','host-binder/approved-text-handler.mjs','enrollment-http.mjs','pinned-enrollment-driver.mjs','bounds.mjs','live-native-driver.mjs','live-rpc-contract.mjs','refund-discovery-driver.mjs'),
 'vercel-enrollment-payment':('composition.mjs',),
 'enrollment-pg':('adapter.mjs',),
 'payment-pg':('adapter.mjs',),
 'vercel-payment':('payment-admission.mjs',),
 'vercel-payment-pg':('payment-admission.mjs',),
}
STATIC=re.compile(r"""(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"]([^'"\n]+)['"]""")
def load_preflight(p):
    p=pathlib.Path(p).resolve()
    if hashlib.sha256(p.read_bytes()).hexdigest()!=PRE:raise ValueError('preflight pin drift')
    spec=importlib.util.spec_from_file_location('closure',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def plan(m,g,pg,receipt,entry_report,entry_bytes,arch):
    m.need(receipt['source_sha']==g.sha and receipt['source_tree']==g.tree and receipt['archive_sha256']==arch['archive_sha256'] and receipt['closed_manifest_sha256']==arch['closed_manifest_sha256'] and receipt['package_source_sha']==pg.sha and receipt['package_source_tree']==pg.tree,'source receipt mismatch')
    groups=receipt['packages'];m.need(set(groups)==set(m.GROUPS)-{'protected-bootstrap'},'seven sibling group mismatch')
    m.need(entry_report['identity']=={'group':'protected-bootstrap','source_sha':g.sha,'source_tree':g.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256']} and entry_report['package_source_sha']==pg.sha and entry_report['package_source_tree']==pg.tree and m.digest(entry_bytes)==entry_report['source_entry_sha256'] and not entry_report['deployment_ready'],'entry identity denied')
    paths={};runtime=set();external_pins={}
    def add(path,reason,expected=None):
        m.need(m.path_ok(path),'invalid path')
        obj=pg if path in pg.entries else g
        b=obj.read(path);h=m.digest(b);m.need(expected is None or h==expected,'pin mismatch: '+path)
        which='packages' if obj is pg else 'application'
        if path in paths:
            m.need(paths[path]['sha256']==h and paths[path]['source']==which,'path collision')
            paths[path]['reasons'].add(reason)
        else:paths[path]={'sha256':h,'size':len(b),'source':which,'reasons':{reason}}
        return b
    def package(root,h,src,reason):
        rows=src.package(root,h)
        add(root+'/SHA256SUMS',reason,h)
        for p,d in rows.items():add(root+'/'+p,reason,d)
        return rows
    for group,item in sorted(groups.items()):
        root=item['root'];h=item['manifest_sha256'];rows=package(root,h,pg,'SEVEN_PACKAGE_INTEGRITY')
        m.need({n[len(root)+1:] for n in pg.entries if n.startswith(root+'/')}==set(rows)|{'SHA256SUMS'},'unexpected package members')
        m.need(entry_report['verified_seven_source_manifests'][group]['manifest_sha256']==h and entry_report['verified_seven_source_manifests'][group]['root']==root,'entry package map mismatch')
        id=m.json_read(pg.read(root+'/REVIEW-IDENTITY.json'));m.need(id=={'group':group,'source_sha':g.sha,'source_tree':g.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256']},'group identity mismatch')
        if 'SOURCE-PINS.sha256' in rows:
            for p,d in m.checksum_rows(pg.read(root+'/SOURCE-PINS.sha256')).items():
                if group in ACTIVE_PIN_READERS:add(p,'RUNTIME_SOURCE_PIN',d)
                else:
                    obj=pg if p in pg.entries else g
                    m.need(obj.digest(p)==d,'source review metadata pin mismatch')
                    external_pins[p]=d
        for p in DYNAMIC_SIBLING_ROOTS.get(group,()):runtime.add(root+'/'+p)
    for name,h in LEGACY.items():package(AR+name,h,g,'LEGACY_PACKAGE_INTEGRITY')
    for p,h in m.checksum_rows(g.read(AR+'review-pg-transport/SOURCE-PINS.sha256')).items():add(p,'RUNTIME_SOURCE_PIN',h)
    for p in (m.PACK,m.ALLOW):add(p,'HOST_BINDER_RUNTIME_PIN')
    for p in ROOTS:runtime.add(p)
    # Dynamic PIN maps not necessarily imported (e.g. inactive guest/refund)
    # remain byte checked; the explicit roots above intentionally include the
    # current dispatcher unconditional guest and refund discovery modules.
    # Traverse literal static ESM graph only from runtime seeds, not QA fixtures.
    todo=sorted(runtime);seen=set();bare=set();edges=[]
    while todo:
        p=todo.pop()
        if p in seen:continue
        seen.add(p);b=add(p,'RUNTIME_IMPORT')
        for i in STATIC.findall(b.decode()):
            if i.startswith('node:'):continue
            if i.startswith('.'):
                n=posixpath.normpath(posixpath.join(posixpath.dirname(p),i))
                m.need(m.path_ok(n) and n.endswith(('.mjs','.js','.json')),'unexpected runtime import: '+p)
                add(n,'RUNTIME_IMPORT');edges.append([p,n]);todo.append(n)
            else:bare.add(i)
    m.need(bare=={'pg'},'unexpected bare dependency: '+str(sorted(bare)))
    for p,v in paths.items():
        reasons=v['reasons'];v['reasons']=sorted(reasons);v['class']='RUNTIME_IMPORT' if p in seen else 'ATTESTATION_ONLY'
    lockroot=groups['payment-pg']['root']
    for p in ('package.json','package-lock.json'):
        m.need(lockroot+'/'+p in paths,'locked pg manifest absent')
    # Each versioned pg transport package uses the same exact dependency
    # version and lockfile integrity for the entire pg stack, despite names.
    lockpaths=[AR+'review-pg-transport/package-lock.json']+[groups[n]['root']+'/package-lock.json' for n in ('enrollment-pg','payment-pg')]
    locks=[m.json_read((pg if p in pg.entries else g).read(p))['packages'] for p in lockpaths]
    dep=[{k:v for k,v in x.items() if k} for x in locks];m.need(dep[0]==dep[1]==dep[2] and dep[0]['node_modules/pg']['version']=='8.23.1','pg dependency lock drift')
    return {'version':'GS_V59_PRIVATE_STRUCTURAL_RUNTIME_INVENTORY_V1','source_sha':g.sha,'source_tree':g.tree,'package_source_sha':pg.sha,'package_source_tree':pg.tree,'archive_sha256':arch['archive_sha256'],'closed_manifest_sha256':arch['closed_manifest_sha256'],'closed_source_files':150,'closed_archive_members':151,'entry_sha256':m.digest(entry_bytes),'files':dict(sorted(paths.items())),'runtime_import_edges':sorted(edges),'review_metadata_only_external_pins':dict(sorted(external_pins.items())),'package_root_lock_source':lockroot,'bare_dependencies':sorted(bare),'deployable':False,'staging_ready':False,'production_ready':False,'independent_admission_verified':False,'note':'Private structural review only; no deployment config, real credentials, managed identity, authority, node_modules or runtime host. Attestation-only files never executed by stage.'}
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--preflight',required=True);p.add_argument('--repo',required=True);p.add_argument('--sha',required=True);p.add_argument('--package-repo',required=True);p.add_argument('--package-sha',required=True);p.add_argument('--receipt',required=True);p.add_argument('--entry-report',required=True);p.add_argument('--entry',required=True);a=p.parse_args()
    m=load_preflight(a.preflight);g=m.Git(a.repo,a.sha);pg=m.Git(a.package_repo,a.package_sha);arch,_=m.build_closed(g)
    v=plan(m,g,pg,m.json_read(pathlib.Path(a.receipt).read_bytes()),m.json_read(pathlib.Path(a.entry_report).read_bytes()),pathlib.Path(a.entry).read_bytes(),arch)
    print(json.dumps(v,sort_keys=True,indent=2))
if __name__=='__main__':main()
