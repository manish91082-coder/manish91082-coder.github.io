#!/usr/bin/env python3
"""Build REVIEW-ONLY current protected entry from verified exact seven sibling inputs.
No stage-private-function, runtime inventory, deploy, credentials, authority or remote.
"""
import argparse, difflib, importlib.util, json, pathlib, sys
sys.dont_write_bytecode=True
RECIPE_SHA='6d07f728b66a30060e601f931108f81d61a95dbe93bdee3e23863f51fb372752'
def load_recipe(p):
    import hashlib
    p=pathlib.Path(p).resolve()
    if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest()!=RECIPE_SHA:raise ValueError('reissue recipe source drift')
    spec=importlib.util.spec_from_file_location('reviewed_recipe',p);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
def once(m,s,a,b):
    m.need(s.count(a)==1,'source anchor drift');return s.replace(a,b,1)
def derive(m,r,g,arch,receipt,pg,out):
    plan=r.bootstrap_plan(m,g,arch,receipt,pg);verified=plan['verified_candidate_source_siblings']
    m.need(isinstance(verified,dict) and len(verified)==7,'independently prepared source sibling bytes required')
    # This is an entry source delta only. Actual protected runtime/source-closure
    # review and independent admission still mandatory; no stage packager emitted.
    old=m.FROZEN+m.GROUPS['protected-bootstrap'][0]+'/server-entry.mjs'
    b=g.read(old);m.need(m.digest(b)==r.BOOT_PINS['server-entry.mjs'],'historical entry pin drift')
    s=b.decode()
    d=verified['rich-dispatcher'];c=verified['vercel-enrollment-payment']
    # Check the actual expected import entrypoints and source identity in the
    # independently prepared sibling files, not just spreadsheet labels.
    binder=pg.read(d['root']+'/host-binder/rich-reviewed-host-binding.mjs').decode()
    composition=pg.read(c['root']+'/composition.mjs').decode()
    m.need('export async function prepareRichTestArtifact(' in binder and ("SOURCE='"+g.sha+"'") in binder and arch['closed_manifest_sha256'] in binder,'current binder export or identity drift')
    m.need('createProtectedVercelEnrollmentPaymentHandler' in composition and 'createLocalVercelEnrollmentPaymentHandler' in composition,'current composition exports missing')
    # Fixed known historic literal is checked once; replace only immutable
    # identity constants and specifically imported current sibling paths.
    oldline="const SOURCE='c27ff918b2b34c17dae3c031d73fb3840ea9b86b',AR='scripts/gramsetu-commercial-payment/actor-runtime-review/',COMPOSITION='c3a3666649df1db3fa8de159a9f4cee324d570b8a0918a9da191f05877b3db1b',HOST='a91ab47e7a8370066c0218b827ba6a9f20213a998b4e8a5e3c06dae680e89229',CLOSED_MANIFEST='90b644181ea53ed3aaf084c8c96726bbc8aa7f3b4bcf327e7608ab45a18f1674';"
    newline=f"const SOURCE='{g.sha}',AR='{m.AR}',COMPOSITION='{c['manifest_sha256']}',HOST='{d['manifest_sha256']}',CLOSED_MANIFEST='{arch['closed_manifest_sha256']}';"
    mapping={group:{'root':v['root'],'manifest_sha256':v['manifest_sha256']} for group,v in sorted(verified.items())}
    newline+=f"\nconst SOURCE_TREE='{g.tree}',ARCHIVE='{arch['archive_sha256']}',SOURCE_PACKAGES=Object.freeze("+json.dumps(mapping,sort_keys=True,separators=(',',':'))+");"
    s=once(m,s,oldline,newline)
    add="""// Byte verification only; never provides independent deployment admission.
export async function verifySourcePackages(root){
 const base=await realpath(root);need(base===resolve(root));
 for(const [group,pkg] of Object.entries(SOURCE_PACKAGES)){
  const dir=resolve(base,pkg.root);need(dir.startsWith(base+'/')&&await realpath(dir)===dir);
  await verifiedPackage(dir,pkg.manifest_sha256);
  const f=resolve(dir,'REVIEW-IDENTITY.json');need(await realpath(f)===f);
  const id=JSON.parse((await readFile(f)).toString('utf8'));
  need(exact(id,['group','source_sha','source_tree','archive_sha256','closed_manifest_sha256'])&&id.group===group&&id.source_sha===SOURCE&&id.source_tree===SOURCE_TREE&&id.archive_sha256===ARCHIVE&&id.closed_manifest_sha256===CLOSED_MANIFEST);
 }
 return true;
}
"""
    s=once(m,s,"async function boundedJson(r,signal,max){",add+"async function boundedJson(r,signal,max){")
    original=" const hh=resolve(root,AR+'review-rich-dispatcher-enrollment-c27-closed'),comp=resolve(root,AR+'review-vercel-enrollment-payment-c27');await verifiedPackage(hh,HOST);await verifiedPackage(comp,COMPOSITION);"
    current=" await verifySourcePackages(root);const hh=resolve(root,"+json.dumps(d['root'])+"),comp=resolve(root,"+json.dumps(c['root'])+");await verifiedPackage(hh,HOST);await verifiedPackage(comp,COMPOSITION);"
    s=once(m,s,original,current)
    # All other source code including exact method/path allowlist, OIDC,
    # packet signatures, typed adapters and deadline is byte-identical.
    reverse=once(m,s,current,original);reverse=once(m,reverse,add+'async function boundedJson(r,signal,max){','async function boundedJson(r,signal,max){');reverse=once(m,reverse,newline,oldline)
    m.need(reverse.encode()==b,'non-reviewed source changes')
    root=pathlib.Path(out);m.need(not root.exists() and g.repo not in root.resolve().parents and root.resolve()!=g.repo and pg.repo not in root.resolve().parents and root.resolve()!=pg.repo,'private new entry output required')
    root.mkdir(parents=True)
    (root/'server-entry.mjs').write_bytes(s.encode())
    diff=''.join(difflib.unified_diff(b.decode().splitlines(keepends=True),s.splitlines(keepends=True),fromfile='historical-c27/server-entry.mjs',tofile='review-current/server-entry.mjs'))
    (root/'REVIEWED-ENTRY.diff').write_text(diff)
    report={'identity':r.identity(g,arch,'protected-bootstrap'),'source_entry_sha256':m.digest(s.encode()),'historical_entry_sha256':m.digest(b),'entry_diff_sha256':m.digest(diff.encode()),'package_source_sha':pg.sha,'package_source_tree':pg.tree,'verified_seven_source_manifests':verified,'stage_private_function_created':False,'runtime_inventory_created':False,'independent_admission_verified':False,'deployment_ready':False,'state':'CURRENT_ENTRY_SOURCE_DELTA_ONLY_PENDING_RUNTIME_CLOSURE_AND_INDEPENDENT_REVIEW'}
    (root/'ENTRY-REVIEW.json').write_bytes(r.canonical(m,report))
    return report
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--recipe',required=True);p.add_argument('--preflight',required=True);p.add_argument('--repo',required=True);p.add_argument('--sha',required=True);p.add_argument('--receipt',required=True);p.add_argument('--package-repo',required=True);p.add_argument('--package-sha',required=True);p.add_argument('--out',required=True);a=p.parse_args()
    r=load_recipe(a.recipe);m=r.load_preflight(a.preflight);g=m.Git(a.repo,a.sha);arch,_=m.build_closed(g);pg=m.Git(a.package_repo,a.package_sha)
    report=derive(m,r,g,arch,m.json_read(pathlib.Path(a.receipt).read_bytes()),pg,a.out);print(json.dumps(report,sort_keys=True,indent=2))
if __name__=='__main__':main()
