import unittest,importlib.util,csv,hashlib
from pathlib import Path
s=importlib.util.spec_from_file_location('check',Path(__file__).with_name('verify-evidence.py'))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
h='a'*64
def report():
 b={'source_sha':'a'*40,'package_sha256':h,'migration_manifest_sha256':h,'fixture_sha256':h,'actor_scope_sha256':h,'deployment_id':'synthetic','origin':'https://synthetic.invalid'}
 root=Path(__file__).resolve().parent
 result={}
 digests={}
 for layer,file,key in [('decisions','DECISION-117.csv','decision_id'),('dashboards','DASHBOARD-47.csv','original_tab')]:
  p=root/file;digests[layer]=hashlib.sha256(p.read_bytes()).hexdigest()
  with p.open(encoding='utf-8-sig',newline='') as f: result[layer]=[{'id':x[key],'state':'PENDING','blocker':'not run'}for x in csv.DictReader(f)]
 benchmark=root/'snapshots/BENCHMARK-57-INDEX.csv'
 digests['benchmarks']=hashlib.sha256(benchmark.read_bytes()).hexdigest()
 with benchmark.open(encoding='utf-8-sig',newline='') as f:
  result['benchmarks']=[{'id':x['benchmark_id'],'classification':x['classification'],'state':'PENDING','activated':False,'reason':'not reviewed'} for x in csv.DictReader(f)]
 return dict(mode='SYNTHETIC_QA',production_ready=False,actual_money_moved=False,real_records_mutated=False,build=b,coverage_source_sha256=digests,**result,cases=[{'id':f'E{i:02}','state':'PENDING','blocker':'not run'}for i in range(1,16)])
class Test(unittest.TestCase):
 def test_pending(self):self.assertEqual(len(m.check(report())),179)
 def test_missing(self):
  r=report();r['decisions'].pop()
  with self.assertRaises(ValueError):m.check(r)
 def test_unsafe(self):
  r=report();r['actual_money_moved']=True
  with self.assertRaises(ValueError):m.check(r)
 def test_cross_build(self):
  r=report();r['cases'][0].update(state='PASS',source_sha='b'*40,package_sha256=h)
  with self.assertRaises(ValueError):m.check(r)
 def test_dashboard_alias_not_exact(self):
  r=report();r['dashboards'][0]['id']='customer/not-original'
  with self.assertRaises(ValueError):m.check(r)
 def test_trace_pass_with_pending_case(self):
  r=report();r['decisions'][0].update(state='PASS',cases=['E01'],artifact_sha256=h)
  with self.assertRaises(ValueError):m.check(r)
 def test_faked_pass(self):
  r=report();r['cases'][0].update(state='PASS',source_sha='a'*40,package_sha256=h)
  with self.assertRaises(KeyError):m.check(r)
 def test_missing_benchmark(self):
  r=report();r['benchmarks'].pop()
  with self.assertRaises(ValueError):m.check(r)
 def test_duplicate_benchmark(self):
  r=report();r['benchmarks'][0]=r['benchmarks'][1].copy()
  with self.assertRaises(ValueError):m.check(r)
 def test_reclassified_benchmark(self):
  r=report();r['benchmarks'][1]['classification']='APPROVED_RULE_OVERLAP_ONLY'
  with self.assertRaises(ValueError):m.check(r)
 def test_activated_benchmark(self):
  r=report();r['benchmarks'][0]['activated']=True
  with self.assertRaises(ValueError):m.check(r)
 def test_benchmark_digest_mismatch(self):
  r=report();r['coverage_source_sha256']['benchmarks']=h
  with self.assertRaises(ValueError):m.check(r)
 def test_overlap_pending_decision(self):
  r=report();r['benchmarks'][0].update(state='APPROVED_OVERLAP_VERIFIED',approved_decisions=['07','09','55'],artifact_sha256=h)
  with self.assertRaises(ValueError):m.check(r)
 def test_trial_only_cannot_be_promoted(self):
  r=report();r['benchmarks'][1].update(state='APPROVED_OVERLAP_VERIFIED',approved_decisions=[],artifact_sha256=h)
  with self.assertRaises(ValueError):m.check(r)
 def test_optional_review_not_mandatory_gate(self):
  r=report();r['benchmarks'][1]['state']='TRIAL_ONLY';r['benchmarks'][8]['state']='DEFERRED_REVIEW'
  self.assertEqual(len(m.check(r)),179)
 def test_verified_overlap_requires_all_approved_decisions(self):
  r=report()
  c=r['cases'][0]
  c.update(state='PASS',source_sha='a'*40,package_sha256=h,
           response_state='CONFIRMED',ui_sha256=h,intent_sha256=h,
           db_before_sha256=h,db_after_sha256=h,acl_sha256=h)
  for x in r['decisions']:
   if x['id'] in {'07','09','55'}:x.update(state='PASS',cases=['E01'],artifact_sha256=h)
  r['benchmarks'][0].update(state='APPROVED_OVERLAP_VERIFIED',approved_decisions=['07','09','55'],artifact_sha256=h)
  self.assertEqual(len(m.check(r)),175)
  r['benchmarks'][0]['approved_decisions'].pop()
  with self.assertRaises(ValueError):m.check(r)
 def test_approved_overlap_not_deferred(self):
  r=report();r['benchmarks'][0]['state']='DEFERRED_REVIEW'
  with self.assertRaises(ValueError):m.check(r)
if __name__=='__main__':unittest.main()
