"""Independent archive verification + immutable source adversarial mutation tests."""
import hashlib,json,os,pathlib,re,subprocess,tempfile,unittest,zipfile
from unittest.mock import patch
import package_gramsetu_rich_city_closed_v6_1 as v5
import package_gramsetu_rich_city_closed_v6_0 as historical
import package_gramsetu_private_visual_v5 as pv
B=pathlib.Path(__file__).resolve().parents[1]
ROOT=pathlib.Path(os.environ.get('GS_REVIEW_REPO',str(B/'snapshot' if (B/'snapshot').is_dir() else B)))
SHA=os.environ.get('GS_REVIEW_SOURCE_SHA') or subprocess.check_output(['git','-C',str(ROOT),'rev-parse','HEAD'],text=True).strip()
def git(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args])
def hx(b):return hashlib.sha256(b).hexdigest()
class Tests(unittest.TestCase):
 def test_exact_flags(self):
  self.assertEqual(len(v5.CLOSED_FLAGS),43)
  self.assertEqual(v5.CLOSED_FLAGS,historical.CLOSED_FLAGS|set(['RICH_CITY_OFFER_PREVIEW_UI_BUILD', 'RICH_CITY_REVERSE_COST_READ_UI_BUILD']))
  good='\n'.join('export const '+n+'=null;' for n in sorted(v5.CLOSED_FLAGS));v5.verify_closed_flags(good)
  for n in v5.CLOSED_FLAGS:
   for bad in [good.replace(n+'=null;',n+'={enabled:true};'),good.replace('export const '+n+'=null;',''),good+'\nexport const '+n+'=null;']:
    with self.assertRaises(ValueError):v5.verify_closed_flags(bad)
  for bad in [good+'\n export const RICH_CITY_EXTRA=null;',good+'\n export const RICH_CITY_UNKNOWN_V9=null;',good+'\nfetch("https://example.invalid")',good+'\nexport const extra=null;']:
   with self.assertRaises(ValueError):v5.verify_closed_flags(bad)
 def test_reproducible_independent_members(self):
  spec=json.loads((v5.HERE/'rich-city-closed-source-allowlist-v6-1.json').read_text())
  prior_path=v5.HERE/'rich-city-closed-source-allowlist-v6-0.json'
  prior=json.loads((prior_path if prior_path.is_file() else B/'HISTORICAL-V6-0-ALLOWLIST.json').read_text())
  diff=set(spec['modules'])-set(prior['modules'])
  self.assertEqual(diff,{'rich-offer-preview.mjs','rich-reverse-cost-read.mjs','city-commercial-stock-interest.js'})
  self.assertFalse(set(prior['modules'])-set(spec['modules']));self.assertEqual(spec['assets'],prior['assets'])
  with tempfile.TemporaryDirectory() as d:
   d=pathlib.Path(d);a=d/'a.zip'; b=d/'b.zip'; p=d/'p.zip';q=d/'q.zip'
   self.assertEqual(v5.build(ROOT,SHA,a),v5.build(ROOT,SHA,b));self.assertEqual(a.read_bytes(),b.read_bytes())
   self.assertEqual(pv.build(ROOT,SHA,p),pv.build(ROOT,SHA,q));self.assertEqual(p.read_bytes(),q.read_bytes())
   pre='gramsetu/marketplace/'
   names=set(spec['modules']+spec['assets']);self.assertEqual(len(names),155)
   with zipfile.ZipFile(a) as z:
    expected={pre+n for n in names-{'rich-city-index.html'}}|{pre+'index.html',pre+'review-manifest.json'}
    self.assertEqual(len(z.namelist()),156);self.assertEqual(set(z.namelist()),expected)
    self.assertTrue(all(i.date_time==(2026,1,1,0,0,0) and i.external_attr>>16==0o100644 for i in z.infolist()))
    manifest=json.loads(z.read(pre+'review-manifest.json'));self.assertEqual(manifest['source_sha'],SHA);self.assertEqual(manifest['version'],'GS_RICH_CLOSED_REVIEW_V6_1')
    self.assertFalse(manifest['deployable']);self.assertFalse(manifest['private_visual_supplement_included']);self.assertFalse(manifest['external_connections_allowed']);self.assertFalse(manifest['server_runtime_included'])
    for n in names:
     data=git(ROOT,'show',SHA+':'+pre+n);self.assertEqual(hx(data),manifest['source_files'][n])
     if n!='rich-city-index.html':self.assertEqual(data,z.read(pre+n))
     else:
      text=data.decode().replace('  <link rel="preconnect" href="https://fonts.googleapis.com">\n','').replace('  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n','')
      expected_html=text.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+v5.CSP+'">',1).encode()
      self.assertEqual(expected_html,z.read(pre+'index.html'))
    self.assertFalse(any(n.endswith(('.webp','.png','.jpg','.sql','.py')) or 'private-visual' in n for n in z.namelist()))
   with zipfile.ZipFile(p) as z:
    manifest=json.loads(z.read('private-visual-review/manifest.json'));self.assertEqual(len(z.namelist()),4);self.assertFalse(manifest['auto_activate']);self.assertFalse(manifest['commercial_clearance'])
    for entry in manifest['assets']:self.assertEqual(z.read(entry['archive_entry']),git(ROOT,'show',SHA+':'+pre+entry['path']))
    self.assertFalse(any(n.endswith(('.js','.html','.css')) for n in z.namelist()))
   for bad in ['HEAD','0'*40]:
    with self.assertRaises((ValueError,subprocess.CalledProcessError)):v5.build(ROOT,bad,d/'bad.zip')
   with self.assertRaises(ValueError):v5.build(ROOT,SHA,a)
   with self.assertRaises(ValueError):historical.build(ROOT,SHA,d/'historical-denied.zip')
 def test_reject_committed_drift(self):
  with tempfile.TemporaryDirectory() as d:
   d=pathlib.Path(d);r=d/'clone';subprocess.run(['git','clone','--quiet','--shared',str(ROOT),str(r)],check=True)
   m=r/'gramsetu/marketplace'
   def mutate(name,text,reason,i):
    git(r,'reset','--hard',SHA)
    p=m/name;p.write_text(text)
    git(r,'add','--',str(p));git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','adversarial detached test')
    with self.assertRaisesRegex(ValueError,reason):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/f'bad{i}.zip')
   original=git(r,'show',SHA+':gramsetu/marketplace/rich-city-build.js').decode()
   shell=git(r,'show',SHA+':gramsetu/marketplace/rich-city-shell.js').decode()
   mutate('rich-city-build.js',original.replace('RICH_CITY_HOME_BUYER_WRITE_UI_BUILD=null','RICH_CITY_HOME_BUYER_WRITE_UI_BUILD=true'),'unexpected rich build code',0)
   mutate('rich-city-build.js',original.replace('RICH_CITY_HOME_STAFF_WRITE_UI_BUILD=null','RICH_CITY_HOME_STAFF_WRITE_UI_BUILD=true'),'unexpected rich build code',5)
   mutate('rich-city-build.js',original.replace('RICH_CITY_HOME_COD_TEST_UI_BUILD=null','RICH_CITY_HOME_COD_TEST_UI_BUILD=true'),'unexpected rich build code',6)
   mutate('rich-city-build.js',original.replace('RICH_CITY_BATCH_TEST_UI_BUILD=null','RICH_CITY_BATCH_TEST_UI_BUILD=true'),'unexpected rich build code',7)
   mutate('rich-city-build.js',original.replace('RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD=null','RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD=true'),'unexpected rich build code',8)
   mutate('rich-city-build.js',original.replace('RICH_CITY_BATCH_FULL_RETURN_UI_BUILD=null','RICH_CITY_BATCH_FULL_RETURN_UI_BUILD=true'),'unexpected rich build code',9)
   mutate('rich-city-build.js',original.replace('RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD=null','RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD=true'),'unexpected rich build code',10)
   mutate('rich-city-build.js',original.replace('RICH_CITY_PENDING_ADDRESS_STATUS_UI_BUILD=null','RICH_CITY_PENDING_ADDRESS_STATUS_UI_BUILD=true'),'unexpected rich build code',11)
   mutate('rich-pending-address-write.mjs',git(r,'show',SHA+':gramsetu/marketplace/rich-pending-address-write.mjs').decode()+'\n// drift','dormant exact reviewed component drift',12)
   mutate('rich-pending-address-status.mjs',git(r,'show',SHA+':gramsetu/marketplace/rich-pending-address-status.mjs').decode()+'\n// drift','dormant exact reviewed component drift',13)
   mutate('rich-city-build.js',original+'\nexport const RICH_CITY_EXTRA=null;','rich build not exactly closed',1)
   mutate('rich-city-shell.js',shell+'\nimport "./never-reviewed.mjs";','unreviewed local import',2)
   mutate('rich-city-shell.js',shell+'\nimport "https://example.invalid/module.js";','unreviewed static module',3)
   mutate('rich-city-shell.js',shell+'\nimport(window.unreviewed);','unreviewed dynamic import',4)
   git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/rich-home-buyer-write-test.mjs');git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing module')
   with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/'missing.zip')
   git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/rich-home-staff-write-test.mjs');git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing staff module')
   with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/'missing-staff.zip')
   git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/rich-home-cod-test.mjs');git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing COD module')
   with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/'missing-cod.zip')
   git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/rich-batch-action-test.mjs');git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing batch action module')
   with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/'missing-batch.zip')
   git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/rich-batch-current-status-test.mjs');git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing batch status module')
   with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/'missing-batch-status.zip')
   git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/rich-pickup-request-recovery.mjs');git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing pickup recovery module')
   with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/'missing-recovery.zip')
   git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/rich-batch-aftercare-review.mjs');git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing batch aftercare module')
   with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/'missing-batch-aftercare.zip')
   mutate('rich-mixed-bag-review.mjs',git(r,'show',SHA+':gramsetu/marketplace/rich-mixed-bag-review.mjs').decode()+'\n// drift','dormant exact reviewed component drift',20)
   mutate('rich-mixed-atomic-test.mjs',git(r,'show',SHA+':gramsetu/marketplace/rich-mixed-atomic-test.mjs').decode()+'\n// drift','dormant exact reviewed component drift',21)
   mutate('rich-mixed-payable-test.mjs',git(r,'show',SHA+':gramsetu/marketplace/rich-mixed-payable-test.mjs').decode()+'\n// drift','dormant exact reviewed component drift',22)
   for n,flag in enumerate(sorted(v5.CLOSED_FLAGS-historical.CLOSED_FLAGS)):
    mutate('rich-city-build.js',original.replace(flag+'=null',flag+'=true'),'unexpected rich build code',30+n)
   for n,name in enumerate(['rich-offer-preview.mjs', 'rich-reverse-cost-read.mjs', 'city-commercial-support.js']+['rich-mixed-native-v2.mjs', 'rich-pos-reviewed-client.mjs']):
    mutate(name,git(r,'show',SHA+':gramsetu/marketplace/'+name).decode()+'\n// drift','dormant exact reviewed component drift',40+n)
   for name in ['rich-offer-preview.mjs', 'rich-reverse-cost-read.mjs']+['rich-mixed-native-v2.mjs', 'rich-pos-reviewed-client.mjs']+['rich-pending-address-write.mjs','rich-pending-address-status.mjs','rich-mixed-bag-review.mjs','rich-mixed-atomic-test.mjs','rich-mixed-payable-test.mjs']:
    git(r,'reset','--hard',SHA);git(r,'rm','--quiet','gramsetu/marketplace/'+name);git(r,'-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','missing address module')
    with self.assertRaisesRegex(ValueError,'missing, nonregular'):v5.build(r,git(r,'rev-parse','HEAD').decode().strip(),d/(name+'.zip'))
if __name__=='__main__':unittest.main()
