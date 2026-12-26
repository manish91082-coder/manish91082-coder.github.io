"""Prepare exact reviewed local successor package, never relabel historical evidence."""
import argparse,hashlib,json,re,zipfile,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--repo',required=True);p.add_argument('--source',required=True);p.add_argument('--archive',required=True);p.add_argument('--archive-sha',required=True);p.add_argument('--manifest-sha',required=True);p.add_argument('--out',required=True);a=p.parse_args();r=Path(a.repo);z=Path(a.archive);out=Path(a.out);base=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest();
for line in (base/'SHA256SUMS').read_text().splitlines():
 h,name=line.split('  ',1);assert '/' not in name and sha((base/name).read_bytes())==h,name
oldSource='77813e1d35cb6e5778e09ac3d8d9ad3f3db41d6d';oldArchive='6ced5b2a80d0218f4acd178ebc5949be728751160d4608f672840cebc6b3fedf';oldManifest='bcf1dc33bc532455bf284603085c06bc9a1927534c5665d4aefa271a1c163ec2';oldRoute='d7b4bdda79a9dd450e780d1f11964a58a76b7801782dcecc52cba5b466e2482a';uiSha='e13c88ccf68728a5bf2192d3c18862538105a09a5423b892cafd5fec44c182ec';
assert re.fullmatch('[0-9a-f]{40}',a.source) and re.fullmatch('[0-9a-f]{64}',a.archive_sha) and re.fullmatch('[0-9a-f]{64}',a.manifest_sha);assert sha(z.read_bytes())==a.archive_sha;assert subprocess.check_output(['git','-C',str(r),'cat-file','-t',a.source]).strip()==b'commit'
with zipfile.ZipFile(z) as f:
 prefix='gramsetu/marketplace/';raw=f.read(prefix+'review-manifest.json');assert sha(raw)==a.manifest_sha;m=json.loads(raw);assert m['source_sha']==a.source and m['deployable'] is False and m['production_ready'] is False and m['external_connections_allowed'] is False and m['server_runtime_included'] is False
 assert set(f.namelist())=={prefix+n for n in m['files']}|{prefix+'review-manifest.json'}
 for n,h in m['files'].items():assert sha(f.read(prefix+n))==h,n
 for n,h in m['source_files'].items():assert sha(subprocess.check_output(['git','-C',str(r),'show',a.source+':'+prefix+n]))==h,n
 assert m['files']['rich-mixed-native-v2.mjs']==uiSha and m['source_files']['rich-mixed-native-v2.mjs']==uiSha
 build=f.read(prefix+'rich-city-build.js').decode();shell=f.read(prefix+'rich-city-shell.js').decode();assert 'export const RICH_CITY_MIXED_NATIVE_V2_UI_BUILD=null;' in build and len([ln for ln in build.splitlines() if ln.startswith('export ')])==41 and all(re.fullmatch(r'export const RICH_CITY_[A-Z0-9_]+\s*=\s*null;',ln) for ln in build.splitlines() if ln.startswith('export '));assert "['RICH_CITY_MIXED_NATIVE_V2_UI_BUILD','https://gs-mixed-native.invalid',['/workspace/customer/cart','/workspace/customer/orders'],mountMixedNativeV2]" in shell
v=json.loads((base/'ROUTE-REGISTRY.json').read_text());assert sha(json.dumps(v,sort_keys=True,separators=(',',':')).encode())==oldRoute;v['sourceSha']=a.source;v['archiveSha256']=a.archive_sha;route=sha(json.dumps(v,sort_keys=True,separators=(',',':')).encode());out.mkdir(parents=True,exist_ok=False)
for name in ['mixed-native-quote-reserve.sql','mixed-native-v2.mjs','native-worker.mjs','SQL.json','test.mjs','native-transport-review.py','rich-v3-browser.py','verify-native.mjs']:
 s=(base/name).read_text();s=s.replace(oldSource,a.source).replace(oldArchive,a.archive_sha).replace(oldManifest,a.manifest_sha).replace(oldRoute,route);(out/name).write_text(s)
(out/'ROUTE-REGISTRY.json').write_text(json.dumps(v,sort_keys=True,separators=(',',':'))+'\n');pins={'state':'UNEXECUTED_REISSUE','source':a.source,'archive':a.archive_sha,'manifest':a.manifest_sha,'route':route,'uiModule':uiSha,'files':{x.name:sha(x.read_bytes()) for x in out.iterdir()}};(out/'REBIND-PINS.json').write_text(json.dumps(pins,indent=2,sort_keys=True)+'\n');print(json.dumps(pins,indent=2))
