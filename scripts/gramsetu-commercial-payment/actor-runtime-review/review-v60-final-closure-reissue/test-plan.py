#!/usr/bin/env python3
"""Lightweight source-only bounded delta/semantic checks, no package build."""
import argparse, importlib.util, json, pathlib, sys, zipfile
sys.dont_write_bytecode=True
p=argparse.ArgumentParser()
for n in ('preflight','repo','sha','old-package-repo','old-archive','reviewed-delta'):p.add_argument('--'+n,required=True)
a=p.parse_args()
sp=importlib.util.spec_from_file_location('recipe',pathlib.Path(__file__).with_name('reissue-seven.py'));r=importlib.util.module_from_spec(sp);sp.loader.exec_module(r)
m=r.load_preflight(a.preflight);g=m.Git(a.repo,a.sha);pg=m.Git(a.old_package_repo,r.OLD_PACKAGE)
approved=m.json_read(pathlib.Path(a.reviewed_delta).read_bytes());old,of,nf,report=r.plan(m,g,pg,a.old_archive,approved)
assert report['canonical_runtime_pins_unchanged']==78 and len(of)==39 and len(nf)==41 and nf-of==r.ADD_FLAGS and report['new_flags_remain_null'] and not report['independent_admission_verified']
print('PASS exact final-local application delta, 78 runtime pins, all old eight manifests and 41 flags')
for group,file in [('rich-dispatcher','host-binder/rich-reviewed-host-binding.mjs'),('vercel-enrollment-payment','composition.mjs')]:
 prior=old[group][file].decode();cur=r.replace_flag_list(prior,of,nf,group=='vercel-enrollment-payment')
 # Reverse exact permitted semantic changes and prove all unrelated bytes unchanged.
 rev=cur.replace('RICH_CITY_[A-Z0-9_]+','RICH_CITY_[A-Z_]+',1)
 rev=rev.replace(json.dumps(sorted(nf),separators=(',',':')),json.dumps(sorted(of),separators=(',',':')),1)
 if group=='vercel-enrollment-payment':
  assert "['RICH_CITY_BUILD','RICH_CITY_OPS_UI_BUILD'].includes(n)?v!=='null':v==='null'" in cur
  rev=rev.replace('names.length===41','names.length===39',1)
 assert rev==prior
 print('PASS '+group+' exact semantic parser/list delta, other bytes identical')
def reject(label,fn):
 try:fn()
 except (ValueError,KeyError,TypeError,AssertionError,OSError):print('PASS denied '+label);return
 raise AssertionError('accepted '+label)
reject('unknown module hash',lambda:r.plan(m,g,pg,a.old_archive,{**approved,'closed_source_delta_sha256':{**approved['closed_source_delta_sha256'],'rich-mixed-native-v2.mjs':'0'*64}}))
reject('wrong source identity',lambda:r.plan(m,g,pg,a.old_archive,{**approved,'source_sha':'0'*40}))
reject('unknown tool pin',lambda:r.plan(m,g,pg,a.old_archive,{**approved,'tool_sha256':{**approved['tool_sha256'],r.PACK:'0'*64}}))
reject('unexpected application scope change',lambda:r.plan(m,g,pg,a.old_archive,{**approved,'closed_source_delta_sha256':{**approved['closed_source_delta_sha256'],'unreviewed-module.mjs':'0'*64}}))
reject('unreviewed flag gate',lambda:r.replace_flag_list(old['vercel-enrollment-payment']['composition.mjs'].decode().replace("v==='null'","true"),of,nf,True))
reject('unknown flag syntax or activation',lambda:r.flags(b'export const RICH_CITY_BUILD=true;'))
print('No package reissue or deployment performed')
