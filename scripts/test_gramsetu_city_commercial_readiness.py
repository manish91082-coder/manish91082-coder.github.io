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
  self.candidate={'mode':'CITY_COMMERCIAL_CANDIDATE','commit':'a'*40,'deployment':'dpl_TestFixture','deployment_provider':'VERCEL','origin':'https://candidate.invalid','scope':[{'pin':'456001','journey':'CITY_FRANCHISE','service':'PICKUP','category':'MP_ART_HANDLOOM','payment_method':'ONLINE','daily_limit':10}]}
  self.roster={'tech-id':{'role':'TECH'},'ops-id':{'role':'OPERATIONS'},'owner-id':{'role':'OWNER'}}
  self.p={'packet_version':2,'candidate':self.candidate,'evidence':[],'scope_evidence':[],'approvals':[]}
  for k,layer in SOFTWARE.items():self.add(k,layer)
  self.add_scope(self.candidate['scope'][0])
 def tearDown(self):self.temp.cleanup()
 def file(self,kind):
  name=kind+'.json';data=('synthetic test fixture only: '+kind).encode();(self.root/name).write_bytes(data);return {'reference':name,'sha256':hashlib.sha256(data).hexdigest()}
 def add(self,kind,layer):self.p['evidence'].append({'kind':kind,'layer':layer,'result':'PASS','candidate_fingerprint':fingerprint(self.candidate),'completed_at':(self.now-timedelta(minutes=5)).isoformat(),**self.file(kind)})
 def add_scope(self,row):
  k=fingerprint(row);self.p["scope_evidence"].append({"scope_fingerprint":k,"candidate_fingerprint":fingerprint(self.candidate),"layer":"HOSTED_SYNTHETIC","result":"PASS","completed_at":(self.now-timedelta(minutes=5)).isoformat(),**self.file("SCOPE-"+k)})
 def complete(self):
  for k,layer in {**EXTERNAL,**METHOD_GATES['ONLINE']}.items():self.add(k,layer)
  for role,person in [('TECH','tech-id'),('OPERATIONS','ops-id'),('OWNER','owner-id')]:self.p['approvals'].append({'role':role,'reviewer_id':person,'candidate_fingerprint':fingerprint(self.candidate),'evidence_fingerprint':fingerprint({'evidence':self.p['evidence'],'scope_evidence':self.p['scope_evidence']}),'approved_at':(self.now-timedelta(minutes=1)).isoformat(),'decision':'APPROVED',**self.file('REVIEW-'+role)})
 def result(self,packet=None):return assess(packet or self.p,self.roster,'a'*40,'dpl_TestFixture',self.root,self.now,'https://candidate.invalid')
 def test_software_then_external(self):
  r=self.result();self.assertEqual(r['status'],'SOFTWARE_PACKET_COMPLETE_EXTERNAL_GATES_PENDING');self.assertIn('MISSING:ACTUAL_PROVIDER_SANDBOX',r['external_issues']);self.assertFalse(r['production_ready']);self.assertFalse(r['release_authorized'])
 def test_full_still_no_authority(self):
  self.complete();r=self.result();self.assertEqual(r['status'],'PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW');self.assertFalse(r['production_ready']);self.assertFalse(r['release_authorized']);self.assertEqual(r['external_issues'],[])
 def test_mock_cannot_substitute_provider_or_field(self):
  self.complete();self.p['evidence'][-1]['layer']='MOCK_PROVIDER';self.assertNotEqual(self.result()['status'],'PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW')
  for e in self.p['evidence']:
   if e['kind']=='REAL_FIELD_REHEARSAL':e['layer']='BROWSER_AUTOMATED'
  self.assertIn('MISSING:REAL_FIELD_REHEARSAL',self.result()['external_issues'])
 def test_local_or_other_hosted_evidence_cannot_replace_release_layers(self):
  self.complete()
  cases=(
   ('HOSTED_CITY_E2E','DISPOSABLE_DATABASE','software_issues'),
   ('HOSTED_CITY_E2E','BROWSER_AUTOMATED','software_issues'),
   ('RELEASE_ROLLBACK','BROWSER_AUTOMATED','software_issues'),
   ('ACTUAL_PROVIDER_SANDBOX','HOSTED_SYNTHETIC','external_issues'),
   ('ACTUAL_DEVICE_ACCESSIBILITY','BROWSER_AUTOMATED','external_issues'),
   ('OPS_RECOVERY_HANDOVER','DISPOSABLE_DATABASE','external_issues'),
  )
  for kind,layer,issue_group in cases:
   with self.subTest(kind=kind,layer=layer):
    packet=copy.deepcopy(self.p)
    row=next(row for row in packet['evidence'] if row['kind']==kind)
    row['layer']=layer
    result=self.result(packet)
    self.assertIn('MISSING:'+kind,result[issue_group])
    self.assertFalse(result['production_ready'])
    self.assertFalse(result['release_authorized'])

 def test_owner_approval_cannot_precede_or_replace_independent_ops_review(self):
  self.complete()
  tech,ops,owner=self.p['approvals']
  packet=copy.deepcopy(self.p)
  packet['approvals']=[tech,owner,ops]
  result=self.result(packet)
  self.assertIn('OWNER_GO_AFTER_REVIEW_REQUIRED',result['external_issues'])
  self.assertIn('MISSING_APPROVAL:OWNER',result['external_issues'])
  self.assertFalse(result['release_authorized'])

  packet=copy.deepcopy(self.p)
  packet['approvals'][1]['reviewer_id']='TECH-ID'
  self.roster['TECH-ID']={'role':'OPERATIONS'}
  result=self.result(packet)
  self.assertIn('INVALID_INDEPENDENT_APPROVAL',result['external_issues'])
  self.assertIn('MISSING_APPROVAL:OPERATIONS',result['external_issues'])
  self.assertIn('MISSING_APPROVAL:OWNER',result['external_issues'])
  self.assertFalse(result['release_authorized'])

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

 def test_generic_cannot_replace_exact_scope(self):
  self.p['scope_evidence']=[];self.assertTrue(any(x.startswith('MISSING_SCOPE_EVIDENCE:') for x in self.result()['software_issues']))
 def test_same_report_and_wrong_scope_layer_rejected(self):
  e=self.p['scope_evidence'][0];e['layer']='BROWSER_AUTOMATED';self.assertTrue(any(x.startswith('WRONG_SCOPE_EVIDENCE_LAYER') for x in self.result()['software_issues']))
  e['layer']='HOSTED_SYNTHETIC';e.update({k:self.p['evidence'][0][k] for k in ('reference','sha256')});self.assertTrue(any(x.startswith('MISSING_OR_DUPLICATE_SCOPE_REPORT') for x in self.result()['software_issues']))
 def test_exact_origin_and_version(self):
  self.p['packet_version']=1;self.assertIn('CURRENT_SCOPE_EVIDENCE_PACKET_REQUIRED',self.result()['software_issues'])
  self.candidate['origin']='https://other.invalid';self.assertIn('EXACT_HOST_ORIGIN_REQUIRED',self.result()['software_issues'])
 def test_neutral_host_id_is_exact(self):
  candidate=copy.deepcopy(self.candidate);candidate.update({'deployment_provider':'CLOUDFLARE_WORKERS','deployment':'cfw_11111111-1111-4111-8111-111111111111'})
  result=assess({'packet_version':2,'candidate':candidate},self.roster,'a'*40,candidate['deployment'],self.root,self.now,candidate['origin'])
  self.assertNotIn('EXACT_DEPLOYMENT_REQUIRED',result['software_issues']);self.assertFalse(result['release_authorized'])
if __name__=='__main__': unittest.main()
