from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import unittest
from package_gramsetu_city_commercial import package
from bind_gramsetu_protected_commercial import bind
class BindTest(unittest.TestCase):
 def test_exact_test_only(self):
  repo=Path(__file__).resolve().parents[1]
  with TemporaryDirectory() as d:
   root=Path(d);closed=root/'closed';package(repo,closed,'a'*40)
   h=sha256((closed/'commercial-packet.json').read_bytes()).hexdigest()
   origin='https://fixture.invalid'
   pub=dict(origin=origin,authMode='same_origin',authUrl=origin+'/api/gramsetu/auth',anonymousAuthUrl='https://ep-fixture.neonauth.us-east-2.aws.neon.tech/test/auth',dataApiUrl='https://ep-fixture.apirest.us-east-2.aws.neon.tech/test/rest/v1',approvedArtifactHashes=[],enrollmentArtifacts={},offerArtifacts={},supplyArtifacts={})
   with self.assertRaises(ValueError):bind(closed,root/'bad',pub,{},expected_manifest_sha=h)
   with self.assertRaises(ValueError):bind(closed,root/'bad',{**pub,'paymentEnabled':True},{},expected_manifest_sha=h,approved_test=True)
   with self.assertRaises(ValueError):bind(closed,root/'bad',{**pub,'dataApiUrl':pub['dataApiUrl'].replace('ep-fixture','ep-other')},{},expected_manifest_sha=h,approved_test=True)
   out=root/'test';m=bind(closed,out,pub,{},expected_manifest_sha=h,approved_test=True);self.assertEqual(m['mode'],'PROTECTED_TEST');self.assertFalse(m['production_ready']);self.assertIn('"paymentEnabled":false',(out/'gramsetu/marketplace/city-commercial-build.js').read_text())
   clustered={**pub,'anonymousAuthUrl':pub['anonymousAuthUrl'].replace('.us-east-2.','.c-5.ap-southeast-1.'),'dataApiUrl':pub['dataApiUrl'].replace('.us-east-2.','.c-5.ap-southeast-1.')}
   m=bind(closed,root/'clustered',clustered,{},expected_manifest_sha=h,approved_test=True);self.assertEqual(m['mode'],'PROTECTED_TEST')
   for suffix in ('.c-6.ap-southeast-1.','.c-5.us-east-2.','.c-x.ap-southeast-1.','.c-5.extra.ap-southeast-1.'):
    with self.assertRaises(ValueError):bind(closed,root/'bad',{**clustered,'dataApiUrl':clustered['dataApiUrl'].replace('.c-5.ap-southeast-1.',suffix)},{},expected_manifest_sha=h,approved_test=True)
   with self.assertRaises(ValueError):bind(closed,root/'bad',pub,{},expected_manifest_sha='0'*64,approved_test=True)
if __name__=='__main__':unittest.main()
