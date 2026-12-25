from pathlib import Path
import hashlib,json,sys,zipfile
d=Path(sys.argv[1]); arc=Path(sys.argv[2]); a=d/'source/scripts/gramsetu-commercial-payment/actor-runtime-review'; src=d/'source/gramsetu/marketplace'
h=lambda b:hashlib.sha256(b).hexdigest()
pkg=a/'review-home-cod-signed-39decd-v3-portable'
assert h((pkg/'SHA256SUMS').read_bytes())=='bc7f13e77fcc4bdbb9df148e71d35c4d797a823d8bda290d1991f58ed117e91e'
for line in (pkg/'SHA256SUMS').read_text().splitlines():
 digest,name=line.split('  ',1);assert h((pkg/name).read_bytes())==digest,name
source='6eb3f10a0b12686c86c6b6815a8db04aa4592bb6';archive=h(arc.read_bytes())
with zipfile.ZipFile(arc) as z:
 pre='gramsetu/marketplace/'; mraw=z.read(pre+'review-manifest.json'); m=json.loads(mraw)
 assert m['source_sha']==source and m['production_ready'] is False and m['deployable'] is False and m['mode']=='DEFAULT_CLOSED_REVIEW'
 assert len(z.namelist())==len(set(z.namelist())) and set(z.namelist())=={pre+n for n in m['files']}|{pre+'review-manifest.json'}
 for n,digest in m['files'].items():assert h(z.read(pre+n))==digest
 for n,digest in m['source_files'].items():assert h((src/n).read_bytes())==digest
 # Existing native signed HOME modules are byte-identical to previous proven V3;
 # shell/build advanced with new independently reviewed navigation; no overlays.
 exact={'city-commercial-home.js':'357eb183d89cb316b0e5fb038869a44be89ca6f70b3073ef3e3d0f1ca603a389','rich-home-buyer-write-test.mjs':'c0fc12f78d71ee2562da39d11abaf85d86bf4306f4f3ed75db0b5f7e105be442','rich-home-staff-write-test.mjs':'8e1644b8b4c5b35d23611218cd375b1425461ca9e98428d9e71f3d2822610a9f','rich-home-cod-test.mjs':'839e1c32344402b4724821abe47a8d3b156b1d42447ceb4a2d51aced1d9bf8fa'}
 for n,digest in exact.items():assert h((src/n).read_bytes())==digest and z.read(pre+n)==(src/n).read_bytes(),n
 names=['rich-city-shell.js','rich-city-build.js',*list(exact)[1:]]
 for n in names:assert z.read(pre+n)==(src/n).read_bytes(),n
 runtime=h(b''.join((src/n).read_bytes() for n in names))
 code=(src/'rich-city-build.js').read_text()
 for n in ['RICH_CITY_BUILD','RICH_CITY_HOME_BUYER_WRITE_UI_BUILD','RICH_CITY_HOME_STAFF_WRITE_UI_BUILD','RICH_CITY_HOME_COD_TEST_UI_BUILD']:assert code.count('export const '+n+'=null;')==1,n
 assert all('rich-home-'+t+'-test.mjs' in (src/'rich-city-shell.js').read_text() for t in ['buyer-write','staff-write','cod'])
manifest={'version':'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8','mode':'test','origin':'https://gramsetu-home-fixture.invalid','sourceSha':source,'audience':'full_synthetic','reviewSha256':runtime,'routes':{'guest':[],'private':[],'operations':[],'auth':['session','signin','logout'],'payment':[],'packet':[],'aftercare':[],'refundStatus':[]},'offerArtifacts':{}}
route=h(json.dumps(manifest,separators=(',',':')).encode())
old=['39decd8fe7eca5fa67db680830ea5000cacdbf33','00d7e2c4cdea51c0929092ab1aa041f7694730d58126d3ab9a105626259bbc8d','691cc6d487a8e494cd96bf1b2c1dcd13d252f7e50dadda309114783fce8a4882','0c79a1bd3952e5c7e4dcb36d2ad59579e5bf21cd46d819c4f36dea94bb2269a1','1a7b80764dc362d9cb1092e5f133789106aa865fd9ca69f0989e09b6483c7f7f']
new=[source,archive,runtime,route,h(mraw)]
counts={'browser-home.mjs':[1,0,0,0,1],'cod_intent.py':[1,0,0,0,0],'home-cod-signed.sql':[1,1,1,1,0],'home-signed-buyer.sql':[1,1,1,1,0],'home-signed-staff.sql':[1,1,1,1,0],'native-home-ui.py':[2,3,3,3,0]}
base=pkg/'source-overlay/scripts/gramsetu-commercial-payment/actor-runtime-review/review-0255'
dest=a/'review-0255';dest.mkdir(exist_ok=True)
assert sorted(f.name for f in base.iterdir())==sorted([*counts,'verify.mjs','cod_chain.py','0256_home_cod_test_intent_review.sql','0257_home_cod_test_custody.sql','0258_home_cod_test_daily.sql','0259_home_cod_test_refund_receipt.sql'])
pins={}
for f in sorted(base.iterdir()):
 s=f.read_text();assert [s.count(x) for x in old]==counts.get(f.name,[0]*5),f.name
 for x,y in zip(old,new):s=s.replace(x,y)
 # Historical exact code should only have identity pin replacements.
 assert all(x not in s for x in old)
 (dest/f.name).write_text(s);pins[f.name]=h((dest/f.name).read_bytes())
(d/'REBIND-PINS.json').write_text(json.dumps({'source':source,'archive':archive,'manifest':h(mraw),'runtime':runtime,'route':route,'componentHashes':exact,'reviewFixtureHashes':pins,'status':'UNEXECUTED_REISSUE'},indent=2)+'\n')
print((d/'REBIND-PINS.json').read_text())
