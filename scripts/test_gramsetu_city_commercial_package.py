from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copyfile
import unittest
from package_gramsetu_city_commercial import package,FILES,SDK,NOTICE
class PackageTests(unittest.TestCase):
 def test_packet_and_reject_tamper(self):
  src=Path(__file__).resolve().parents[1]
  with TemporaryDirectory() as t:
   p=Path(t);repo=p/'source';m=repo/'gramsetu/marketplace';v=repo/'scripts/vendor-neon-browser';m.mkdir(parents=True);v.mkdir(parents=True)
   for n in (*FILES,'city-commercial-index.html'):copyfile(src/'gramsetu/marketplace'/n,m/n)
   for n in (SDK,NOTICE):copyfile(src/'scripts/vendor-neon-browser'/n,v/n)
   out=p/'packet';v1=package(repo,out,'a'*40)
   self.assertEqual(v1['mode'],'CLOSED');self.assertFalse(v1['production_ready']);self.assertFalse(v1['server_runtime_included'])
   self.assertFalse((out/'gramsetu/marketplace/sw.js').exists());self.assertEqual(set(x.name for x in (out/'gramsetu/marketplace').iterdir()),set((*FILES,'index.html',SDK,NOTICE)))
   self.assertNotIn('pickup-ratings-fixture.js',v1['files'])
   self.assertNotIn('pickup-ratings-fixture.js',(out/'gramsetu/marketplace/city-commercial-buyer.js').read_text())
   shape=m/'ops-route-arg-shapes-0227.mjs'
   original=shape.read_text()
   shape.write_text(original+'\nimport "./unexpected-fixture.mjs";\n')
   with self.assertRaisesRegex(ValueError,'non-allowlisted module import'):package(repo,p/'unexpected-module','a'*40)
   shape.write_text(original)
   with self.assertRaises(ValueError):package(repo,out,'a'*40)
   (m/'city-commercial-build.js').write_text('export const CITY_COMMERCIAL_BUILD = {enabled:true};')
   with self.assertRaises(ValueError):package(repo,p/'enabled','a'*40)
   copyfile(src/'gramsetu/marketplace/city-commercial-build.js',m/'city-commercial-build.js')
   (v/SDK).write_text('tampered')
   with self.assertRaises(ValueError):package(repo,p/'bad-sdk','a'*40)
if __name__=='__main__':unittest.main()
