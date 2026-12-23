import copy
import hashlib
import tempfile
import unittest
from datetime import datetime,timezone,timedelta
from pathlib import Path
from check_gramsetu_city_commercial_readiness import assess, fingerprint, SOFTWARE, EXTERNAL, METHOD_GATES

class CityReadiness(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.now=datetime(2026,12,23,16,0,tzinfo=timezone.utc)
  self.candidate={'mode':'CITY_COMMERCIAL_CANDIDATE','commit':'a'*40,'deployment':'dpl_TestFixture','scope':[{'pin':'456001','journey':'CITY_FRANCHISE','service':'PICKUP','category':'MP_ART_HANDLOOM','payment_method':'ONLINE','daily_limit':10}]}
  self.roster={'tech-id':{'role':'TECH'},'ops-id':{'role':'OPERATIONS'},'owner-id':{'role':'OWNER'}}
  self.p={'candidate':self.candidate,'evidence':[],'approvals':[]}
  for k,layer in SOFTWARE.items():self.add(k,layer)
 def tearDown(self):self.temp.cleanup()
 def file(self,kind):
  name=kind+'.json';data=('synthetic test fixture only: '+kind).encode();(self.root/name).write_bytes(data);return {'reference':name,'sha256':hashlib.sha256(data).hexdigest()}
 def add(self,kind,layer):self.p['evidence'].append({'kind':kind,'layer':layer,'result':'PASS','candidate_fingerprint':fingerprint(self.candidate),'completed_at':(self.now-timedelta(minutes=5)).isoformat(),**self.file(kind)})
 def complete(self):
  for k,layer in {**EXTERNAL,**METHOD_GATES['ONLINE']}.items():self.add(k,layer)
  for role,person in [('TECH','tech-id'),('OPERATIONS','ops-id'),('OWNER','owner-id')]:self.p['approvals'].append({'role':role,'reviewer_id':person,'candidate_fingerprint':fingerprint(self.candidate),'evidence_fingerprint':fingerprint(self.p['evidence']),'approved_at':(self.now-timedelta(minutes=1)).isoformat(),'decision':'APPROVED',**self.file('REVIEW-'+role)})
 def result(self,packet=None):return assess(packet or self.p,self.roster,'a'*40,'dpl_TestFixture',self.root,self.now)
 def test_software_then_external(self):
  r=self.result();self.assertEqual(r['status'],'SOFTWARE_PACKET_COMPLETE_EXTERNAL_GATES_PENDING');self.assertIn('MISSING:ACTUAL_PROVIDER_SANDBOX',r['external_issues']);self.assertFalse(r['production_ready']);self.assertFalse(r['release_authorized'])
 def test_full_still_no_authority(self):
  self.complete();r=self.result();self.assertEqual(r['status'],'PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW');self.assertFalse(r['production_ready']);self.assertFalse(r['release_authorized']);self.assertEqual(r['external_issues'],[])
 def test_mock_cannot_substitute_provider_or_field(self):
  self.complete();self.p['evidence'][-1]['layer']='MOCK_PROVIDER';self.assertNotEqual(self.result()['status'],'PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW')
  for e in self.p['evidence']:
   if e['kind']=='REAL_FIELD_REHEARSAL':e['layer']='BROWSER_AUTOMATED'
  self.assertIn('MISSING:REAL_FIELD_REHEARSAL',self.result()['external_issues'])
 def test_exact_sha_deployment_fingerprint(self):
  self.complete();self.p['candidate']['commit']='b'*40;self.assertIn('EXACT_COMMIT_REQUIRED',self.result()['software_issues']);self.assertIn('MISSING:NATIVE_DATABASE',self.result()['software_issues'])
  self.p['candidate']['deployment']='dpl_Other';self.assertIn('EXACT_DEPLOYMENT_REQUIRED',self.result()['software_issues'])
 def test_modified_evidence_denied(self):
  self.complete();(self.root/'NATIVE_DATABASE.json').write_text('changed');self.assertIn('MISSING:NATIVE_DATABASE',self.result()['software_issues'])
 def test_traversal_and_symlink_denied(self):
  self.p['evidence'][0]['reference']='../NATIVE_DATABASE.json';self.assertIn('MISSING:NATIVE_DATABASE',self.result()['software_issues']);self.p['evidence'][0]['reference']='link.json';(self.root/'link.json').symlink_to(self.root/'NATIVE_DATABASE.json');self.assertIn('MISSING:NATIVE_DATABASE',self.result()['software_issues'])
 def test_reused_file_or_digest_denied(self):
  self.p['evidence'][1].update({k:self.p['evidence'][0][k] for k in ('reference','sha256')});self.assertIn('MISSING:BROWSER_DESKTOP_MOBILE',self.result()['software_issues'])
 def test_same_person_or_early_owner_rejected(self):
  self.complete();self.p['approvals'][1]['reviewer_id']='tech-id';self.assertIn('MISSING_APPROVAL:OPERATIONS',self.result()['external_issues']);self.assertIn('MISSING_APPROVAL:OWNER',self.result()['external_issues'])
 def test_changed_scope_and_duplicate(self):
  self.complete();self.candidate['scope'].append(copy.deepcopy(self.candidate['scope'][0]));self.assertIn('DUPLICATE_CITY_SCOPE_ROW',self.result()['software_issues']);self.assertIn('MISSING:NATIVE_DATABASE',self.result()['software_issues'])
 def test_future_evidence(self):
  self.p['evidence'][0]['completed_at']=(self.now+timedelta(hours=1)).isoformat();self.assertIn('MISSING:NATIVE_DATABASE',self.result()['software_issues'])
 def test_city_scope_cannot_waive_original(self):
  self.candidate['scope'][0]['journey']='GAON_SAATHI';self.assertIn('INVALID_CITY_SCOPE_ROW',self.result()['software_issues'])

if __name__=='__main__': unittest.main()
