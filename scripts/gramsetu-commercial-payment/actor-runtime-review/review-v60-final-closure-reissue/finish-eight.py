#!/usr/bin/env python3
"""Finish eighth V6 source-only bootstrap/structural stage from exact seven-source receipt."""
import argparse, difflib, importlib.util, json, os, pathlib, re, subprocess, sys, zipfile
sys.dont_write_bytecode=True
os.environ['GIT_NO_LAZY_FETCH']='1'
SEVEN_RECIPE='856659e6b1a8743222586ed15ae9a64beaf835df6d6936a9eb32fdfded5fef42'
PLANNER='761d830f8c21c433e612bfb13eb6b30540332c58c34fa71336e6b1b2b94af2b5'
OLD_ENTRY='6cc1fb3d4d522dbf514af084a2fee3c1fa3eba19f7b5537a4dda020d73c9da9a'
OLD_STAGE='ce08957cf11b15178df650e6b42983205de6bcd0637f6b3f0c47318a97fffb93'
OLD_SEVEN='d503f9df88fdb98b037b1f49a3c27263cf083d38';OLD_SEVEN_TREE='7afa79ea16a715b21b8bc8e6fb1e44981b15931d'
AR='scripts/gramsetu-commercial-payment/actor-runtime-review/'
def load(p,pin,name):
 import hashlib
 p=pathlib.Path(p).resolve();assert hashlib.sha256(p.read_bytes()).hexdigest()==pin
 sp=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
def once(m,s,a,b):m.need(s.count(a)==1,'exact prior semantic anchor changed');return s.replace(a,b,1)
def verify_receipt(m,r,g,arch,pg,receipt,groups):
 keys={'version','source_sha','source_tree','archive_sha256','closed_manifest_sha256','package_source_sha','package_source_tree','packages'}
 version='GS_V60_PROTECTED_SOURCE_REISSUE_REVIEW_V1' if 'protected-bootstrap' in groups else 'GS_V60_PROTECTED_BOOTSTRAP_INPUT_REVIEW_V1'
 m.need(isinstance(receipt,dict) and set(receipt)==keys and receipt['version']==version,'source receipt schema mismatch')
 m.need(receipt['source_sha']==g.sha and receipt['source_tree']==g.tree and receipt['archive_sha256']==arch['archive_sha256'] and receipt['closed_manifest_sha256']==arch['closed_manifest_sha256'] and receipt['package_source_sha']==pg.sha and receipt['package_source_tree']==pg.tree and pg.sha!=g.sha,'receipt identity mismatch')
 packs=receipt['packages'];m.need(set(packs)==set(groups),'source group closure mismatch')
 out={}
 for group,v in sorted(packs.items()):
  root=v['root'];h=v['manifest_sha256']
  m.need(root==AR+r.package_path(group) and h!=r.GROUPS[group][1],'old/wrong package identity')
  rows=pg.package(root,h);m.need({p[len(root)+1:] for p in pg.entries if p.startswith(root+'/')}==set(rows)|{'SHA256SUMS'},'package closure extras')
  m.need('REVIEW-IDENTITY.json' in rows and m.REQUIRED_ENTRYPOINTS[group]<=set(rows),'source required entrypoint missing')
  m.need(m.json_read(pg.read(root+'/REVIEW-IDENTITY.json'))==r.receipt_identity(g,arch,group),'source package identity mismatch')
  out[group]={'root':root,'manifest_sha256':h,'verified_members':len(rows)}
 return out
def generate_entry(m,r,g,arch,pg,verified,old):
 raw=old['protected-bootstrap']['server-entry.mjs'];m.need(m.digest(raw)==OLD_ENTRY,'old entry drift')
 s=raw.decode();lines=s.splitlines()
 olda=[x for x in lines if x.startswith('const SOURCE=')];oldb=[x for x in lines if x.startswith('const SOURCE_TREE=')]
 m.need(len(olda)==len(oldb)==1 and r.OLD_SOURCE in olda[0] and r.OLD_ARCHIVE in oldb[0],'old entry constant anchor')
 d=verified['rich-dispatcher'];c=verified['vercel-enrollment-payment']
 binder=pg.read(d['root']+'/host-binder/rich-reviewed-host-binding.mjs').decode()
 comp=pg.read(c['root']+'/composition.mjs').decode()
 m.need('export async function prepareRichTestArtifact(' in binder and "SOURCE='"+g.sha+"'" in binder and arch['closed_manifest_sha256'] in binder,'fresh binder source/export absent')
 m.need('names.length===41' in comp and "['RICH_CITY_BUILD','RICH_CITY_OPS_UI_BUILD'].includes(n)?v!=='null':v==='null'" in comp,'active protected flags changed')
 a=f"const SOURCE='{g.sha}',AR='{AR}',COMPOSITION='{c['manifest_sha256']}',HOST='{d['manifest_sha256']}',CLOSED_MANIFEST='{arch['closed_manifest_sha256']}';"
 p={k:{'root':v['root'],'manifest_sha256':v['manifest_sha256']} for k,v in sorted(verified.items())}
 b=f"const SOURCE_TREE='{g.tree}',ARCHIVE='{arch['archive_sha256']}',SOURCE_PACKAGES=Object.freeze("+json.dumps(p,sort_keys=True,separators=(',',':'))+");"
 oldc=[x for x in lines if 'await verifySourcePackages(root);const hh=' in x]
 m.need(len(oldc)==1,'old actual source-package gate anchor')
 cnew=" await verifySourcePackages(root);const hh=resolve(root,"+json.dumps(d['root'])+"),comp=resolve(root,"+json.dumps(c['root'])+");await verifiedPackage(hh,HOST);await verifiedPackage(comp,COMPOSITION);"
 s=once(m,s,olda[0],a);s=once(m,s,oldb[0],b);s=once(m,s,oldc[0],cnew)
 rev=once(m,s,cnew,oldc[0]);rev=once(m,rev,b,oldb[0]);rev=once(m,rev,a,olda[0]);m.need(rev.encode()==raw,'unreviewed entry delta')
 report={'identity':r.receipt_identity(g,arch,'protected-bootstrap'),'source_entry_sha256':m.digest(s.encode()),'package_source_sha':pg.sha,'package_source_tree':pg.tree,'verified_seven_source_manifests':verified,'deployment_ready':False,'independent_admission_verified':False}
 return s.encode(),report
def generate_stage(m,r,g,arch,pg,entry,inv_bytes,old,inv):
 raw=old['protected-bootstrap']['stage-private-function.mjs'];m.need(m.digest(raw)==OLD_STAGE,'old stage source drift');s=raw.decode()
 mapping=[(r.OLD_INVENTORY,m.digest(inv_bytes)),(r.OLD_SOURCE,g.sha),(r.OLD_TREE,g.tree),(OLD_SEVEN,pg.sha),(OLD_SEVEN_TREE,pg.tree),(r.OLD_ARCHIVE,arch['archive_sha256']),(r.OLD_CLOSED,arch['closed_manifest_sha256']),(OLD_ENTRY,m.digest(entry)),('review-protected-bootstrap-v59/server-entry.mjs','review-protected-bootstrap-v60/server-entry.mjs'),('GS_V59_PRIVATE_STRUCTURAL_RUNTIME_INVENTORY_V1','GS_V60_PRIVATE_STRUCTURAL_RUNTIME_INVENTORY_V1'),('GS_RICH_CLOSED_REVIEW_V5_9','GS_RICH_CLOSED_REVIEW_V6_0'),('GS_V59_NONDEPLOYABLE_STRUCTURAL_STAGE_V1','GS_V60_NONDEPLOYABLE_STRUCTURAL_STAGE_V1'),("Object.keys(cm.source_files).length===150&&Object.keys(cm.files).length===150","Object.keys(cm.source_files).length===152&&Object.keys(cm.files).length===152"),('names.length===151','names.length===153'),('lines.length===39&&new Set(lines).size===39','lines.length===41&&new Set(lines).size===41'),('RICH_CITY_[A-Z_]+','RICH_CITY_[A-Z0-9_]+'),('Object.keys(inv.files).length===181','Object.keys(inv.files).length==='+str(len(inv['files'])))]
 for a,b in mapping:
  if a!=b:s=once(m,s,a,b)
 # Original source-only mode, manifest and authority gates intact.
 m.need("mode==='--review-only'" in s and 'platform_config_created:false' in s and 'independent_admission_verified:false' in s and 'deployable:false' in s,'structural only gate changed')
 return s.encode()
def main():
 p=argparse.ArgumentParser(description=__doc__)
 for n in ('seven-recipe','preflight','planner','repo','sha','old-package-repo','seven-repo','seven-sha','receipt','archive','out'):p.add_argument('--'+n,required=True)
 a=p.parse_args();r=load(a.seven_recipe,SEVEN_RECIPE,'seven');m=r.load_preflight(a.preflight);pl=load(a.planner,PLANNER,'old_planner')
 g=m.Git(a.repo,a.sha);pg=m.Git(a.seven_repo,a.seven_sha);oldpg=m.Git(a.old_package_repo,r.OLD_PACKAGE);old=r.read_old(m,oldpg)
 receipt=m.json_read(pathlib.Path(a.receipt).read_bytes());m.need(receipt.get('version')=='GS_V60_PROTECTED_BOOTSTRAP_INPUT_REVIEW_V1','seven receipt version mismatch')
 zpath=pathlib.Path(a.archive);arch={'archive_sha256':m.digest(zpath.read_bytes()),'closed_manifest_sha256':receipt['closed_manifest_sha256']}
 with zipfile.ZipFile(zpath) as z:
  raw=z.read('gramsetu/marketplace/review-manifest.json');v=m.json_read(raw)
  m.need(m.digest(raw)==arch['closed_manifest_sha256'] and v['source_sha']==g.sha and v['version']=='GS_RICH_CLOSED_REVIEW_V6_0' and len(v['files'])==len(v['source_files'])==152 and len(z.namelist())==153 and all(v[k] is False for k in ('deployable','production_ready','external_connections_allowed','server_runtime_included','private_visual_supplement_included')),'V6 exact closed archive mismatch')
  for n,h in v['files'].items():m.need(m.digest(z.read('gramsetu/marketplace/'+n))==h,'closed archive member drift')
  for n,h in v['source_files'].items():m.need(g.digest('gramsetu/marketplace/'+n)==h,'closed source mismatch')
  m.need(len(r.flags(z.read('gramsetu/marketplace/rich-city-build.js')))==41,'closed flag count mismatch')
 verified=verify_receipt(m,r,g,arch,pg,receipt,r.ORDER)
 entry,entry_report=generate_entry(m,r,g,arch,pg,verified,old)
 # Reuse exact proven planner graph, with only V6 source-tool paths and closed
 # identity/count/version metadata changed. Active canonical dynamic roots unchanged.
 m.PACK=r.PACK;m.ALLOW=r.ALLOW
 inv=pl.plan(m,g,pg,receipt,entry_report,entry,arch)
 inv.update(version='GS_V60_PRIVATE_STRUCTURAL_RUNTIME_INVENTORY_V1',closed_source_files=152,closed_archive_members=153)
 inv_bytes=r.encoded(inv);stage=generate_stage(m,r,g,arch,pg,entry,inv_bytes,old,inv)
 out=pathlib.Path(a.out).resolve();m.need(not out.exists() and all(not out.is_relative_to(x) for x in (g.repo,pg.repo,oldpg.repo)),'new separate output required');out.mkdir()
 repo=out/'eight-source-snapshot';repo.mkdir()
 for group,v in verified.items():
  root=v['root'];rows=m.checksum_rows(pg.read(root+'/SHA256SUMS'))
  for n in list(rows)+['SHA256SUMS']:
   p=repo/root/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(pg.read(root+'/'+n))
 root=repo/AR/r.package_path('protected-bootstrap');root.mkdir()
 fs={'server-entry.mjs':entry,'stage-private-function.mjs':stage,'runtime-inventory.json':inv_bytes,'REVIEW-IDENTITY.json':r.encoded(r.receipt_identity(g,arch,'protected-bootstrap')),'README.md':b'# V6.0 review-only protected source candidate. Structural stage is explicitly nondeployable, source identity only; no real host/keys/authority, nonlocal broker remains closed. No real data, payment or deployment.\n'}
 for n,b in fs.items():(root/n).write_bytes(b)
 manifest=''.join(m.digest(b)+'  '+n+'\n' for n,b in sorted(fs.items())).encode();(root/'SHA256SUMS').write_bytes(manifest)
 def git(*args):return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.DEVNULL).decode().strip()
 git('init','-q');git('config','core.hooksPath','/dev/null');git('config','commit.gpgsign','false');git('config','user.name','Source Review Snapshot');git('config','user.email','review@example.invalid');git('add','.')
 subprocess.run(['git','-C',str(repo),'commit','-qm','V6.0 eight source-only package candidates'],env={**os.environ,'GIT_AUTHOR_DATE':'2026-12-25T21:00:00Z','GIT_COMMITTER_DATE':'2026-12-25T21:00:00Z'},check=True)
 fullsha=git('rev-parse','HEAD');fulltree=git('rev-parse','HEAD^{tree}')
 full={**receipt,'version':'GS_V60_PROTECTED_SOURCE_REISSUE_REVIEW_V1','package_source_sha':fullsha,'package_source_tree':fulltree,'packages':{**receipt['packages'],'protected-bootstrap':{'root':AR+r.package_path('protected-bootstrap'),'manifest_sha256':m.digest(manifest)}}}
 fullpg=m.Git(repo,fullsha);verified8=verify_receipt(m,r,g,arch,fullpg,full,r.GROUPS)
 (out/'EIGHT-SOURCE-RECEIPT.json').write_bytes(r.encoded(full));(out/'ENTRY-REVIEW.json').write_bytes(r.encoded(entry_report))
 report={'version':'GS_V60_STRUCTURAL_SOURCE_REISSUE_V1','source_sha':g.sha,'source_tree':g.tree,'seven_package_sha':pg.sha,'seven_package_tree':pg.tree,'eight_package_sha':fullsha,'eight_package_tree':fulltree,**arch,'entry_sha256':m.digest(entry),'stage_sha256':m.digest(stage),'runtime_inventory_sha256':m.digest(inv_bytes),'runtime_inventory_files':len(inv['files']),'bootstrap_manifest_sha256':m.digest(manifest),'verified_eight_source_packages':verified8,'status':'UNEXECUTED_OFFLINE_STAGE_AND_LOCAL_REPLAY_REQUIRED','deployment_ready':False,'independent_admission_verified':False}
 (out/'REISSUE-REPORT.json').write_bytes(r.encoded(report));print(json.dumps(report,sort_keys=True,indent=2))
if __name__=='__main__':main()
