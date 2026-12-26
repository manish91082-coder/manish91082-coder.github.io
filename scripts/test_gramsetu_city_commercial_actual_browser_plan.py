import unittest
from gramsetu_city_commercial_actual_browser_test import plan, require_disposable_fixture, scoped_rpc, read_body, CSP, JoinedFixtureServer, READ_SECONDS
from psycopg.pq import TransactionStatus
from types import SimpleNamespace
from contextlib import contextmanager
import io
from uuid import uuid4
def uid():return str(uuid4())
class ActualBridgePlan(unittest.TestCase):
 def setUp(self):
  a,b=uid(),uid();self.bag={"user":uid(),"slots":{a:uid(),b:uid()},"terms":{a:"QA",b:"QA"}}
  self.cat={k:uid() for k in ("seller","other","location","source","family","policy")}
 def test_bag_guest_and_two_exact_entries(self):
  name,actor,guest,values=plan("bag",{"name":"list_city_commercial_pickup_offers","args":{"p_pin":"456001","p_limit":12}},self.bag)
  self.assertTrue(guest);self.assertEqual(values,("456001",12))
  entries=[dict(request_id=uid(),offer_scope_id=sc,pickup_slot_id=sl,quantity=1,reviewed_quote={},proof_sha256="a"*64) for sc,sl in self.bag["slots"].items()]
  args=dict(p_batch_request_id=uid(),p_entries=entries,p_confirmed=True)
  self.assertFalse(plan("bag",{"name":"submit_my_city_commercial_pickup_batch","args":args},self.bag)[2])
  for bad in [dict(args,p_entries=[entries[0],entries[0]]),dict(args,p_entries=[dict(entries[0],pickup_slot_id=uid()),entries[1]]),dict(args,p_confirmed=False),dict(args,p_entries=[dict(entries[0],quantity=True),entries[1]])]:
   with self.assertRaises(ValueError):plan("bag",{"name":"submit_my_city_commercial_pickup_batch","args":bad},self.bag)
 def test_cat_two_exact_rows_and_foreign_read_only(self):
  f=self.cat;args=dict(p_draft=uid(),p_policy=f["policy"],p_location=f["location"],p_family=f["family"],p_producer_site=f["source"],p_name="QA actual one",p_variant="blue",p_quantity=2,p_unit="piece",p_materials="wood",p_activity="MADE",p_price_minor=3025,p_confirmed=True)
  request={"actor":f["seller"],"name":"submit_city_commercial_catalogue_draft","args":args}
  self.assertEqual(plan("catalogue",request,f)[1],f["seller"])
  self.assertEqual(plan("catalogue",{"actor":f["other"],"name":"read_my_city_commercial_catalogue_context","args":{"p_category":"ART","p_search":"","p_limit":30}},f)[1],f["other"])
  for bad in [dict(request,actor=f["other"]),dict(request,args=dict(args,p_family=uid())),dict(request,args=dict(args,p_price_minor=1)),dict(request,args=dict(args,p_name="other")),dict(request,name="publish_city_commercial_catalogue")]:
   with self.assertRaises(ValueError):plan("catalogue",bad,f)
 def test_no_generic_rpc_or_actor_injection(self):
  for bad in [{"name":"DROP TABLE","args":{}},{"name":"list_city_commercial_pickup_offers","args":{"p_pin":"456002","p_limit":12}},{"name":"list_my_city_commercial_orders","args":{"p_limit":50},"actor":uid()}]:
   with self.assertRaises(ValueError):plan("bag",bad,self.bag)
class FakeDb:
 def __init__(self,status=TransactionStatus.INTRANS,database="gramsetu_stock_test_918273645abc",local=True,listen="",role=True,claims=None):
  self.info=SimpleNamespace(transaction_status=status);self.database=database;self.local=local;self.listen=listen;self.owner=role;self.calls=[];self.gucs={"request.jwt.claim.sub":None,"request.jwt.claims":claims,"statement_timeout":"0","lock_timeout":"0"};self.observed=None
 @contextmanager
 def transaction(self):
  before=dict(self.gucs);owner=self.owner
  try:yield
  except BaseException:self.gucs=before;self.owner=owner;raise
 def execute(self,sql,args=()):
  self.calls.append((sql,args))
  if sql=="SELECT current_database()":row=(self.database,)
  elif sql=="SELECT inet_server_addr() IS NULL":row=(self.local,)
  elif sql=="SHOW listen_addresses":row=(self.listen,)
  elif sql=="SELECT current_user=session_user":row=(self.owner,)
  elif sql=="SELECT current_setting(%s,true)":row=(self.gucs[args[0]],)
  elif sql=="SELECT set_config(%s,%s,true)":self.gucs[args[0]]=args[1];row=(args[1],)
  elif sql=="SELECT auth.uid()::text":
   import json
   row=(self.gucs["request.jwt.claim.sub"] or (json.loads(self.gucs["request.jwt.claims"] or "{}").get("sub")),)
  elif sql.startswith("SET LOCAL ROLE "):self.owner=False;row=None
  elif sql=="RESET ROLE":self.owner=True;row=None
  elif sql.startswith("SELECT marketplace."):self.observed=(dict(self.gucs),self.owner);row=(["synthetic"],)
  else:raise AssertionError(sql)
  return SimpleNamespace(fetchone=lambda:row)
class ActualBridgeHardening(unittest.TestCase):
 def test_local_native_existing_transaction_only(self):
  require_disposable_fixture(FakeDb())
  for bad in [FakeDb(status=TransactionStatus.IDLE),FakeDb(status=TransactionStatus.INERROR),FakeDb(local=False),FakeDb(listen="127.0.0.1"),FakeDb(database="production")]:
   with self.assertRaises(RuntimeError):require_disposable_fixture(bad)
  idle=FakeDb(status=TransactionStatus.IDLE)
  with self.assertRaises(RuntimeError):require_disposable_fixture(idle)
  self.assertEqual(idle.calls,[])
 def test_guest_clears_both_identity_claims_and_restores_prior(self):
  prior=uid();actor=uid();db=FakeDb(claims='{"sub":"'+prior+'"}')
  self.assertEqual(scoped_rpc(db,"list_city_commercial_pickup_offers",actor,True,("456001",12)),["synthetic"])
  observed,owner=db.observed;self.assertFalse(owner);self.assertEqual(observed["request.jwt.claim.sub"],"");self.assertEqual(observed["request.jwt.claims"],"")
  self.assertEqual(observed["statement_timeout"],"5000");self.assertEqual(observed["lock_timeout"],"1000")
  self.assertEqual(db.gucs["request.jwt.claims"],'{"sub":"'+prior+'"}');self.assertEqual(db.gucs["request.jwt.claim.sub"],"");self.assertEqual(db.gucs["statement_timeout"],"0");self.assertTrue(db.owner)
  self.assertEqual(scoped_rpc(db,"list_my_city_commercial_orders",actor,False,(50,)),["synthetic"])
  self.assertEqual(db.observed[0]["request.jwt.claim.sub"],actor);self.assertEqual(db.observed[0]["request.jwt.claims"],"");self.assertTrue(db.owner)
  for name,guest in [("list_my_city_commercial_orders",True),("other",False)]:
   with self.assertRaises(ValueError):scoped_rpc(db,name,actor,guest,(50,))
  with self.assertRaises(RuntimeError):scoped_rpc(FakeDb(role=False),"list_my_city_commercial_orders",actor,False,(50,))
 def test_finite_body_and_joined_workers(self):
  class Sock:
   def __init__(self):self.deadlines=[]
   def settimeout(self,x):self.deadlines.append(x)
  sock=Sock();self.assertEqual(read_body(io.BytesIO(b"abc"),sock,3,clock=lambda:0),b"abc")
  self.assertTrue(all(0<x<=READ_SECONDS for x in sock.deadlines))
  with self.assertRaises(ValueError):read_body(io.BytesIO(b"ab"),sock,3,clock=lambda:0)
  times=iter([0,READ_SECONDS+1])
  with self.assertRaises(TimeoutError):read_body(io.BytesIO(b"abc"),sock,3,clock=lambda:next(times))
  self.assertFalse(JoinedFixtureServer.daemon_threads);self.assertTrue(JoinedFixtureServer.block_on_close)
  self.assertIn("default-src 'none'",CSP);self.assertIn("script-src 'self'",CSP);self.assertIn("connect-src 'self'",CSP)
class AcceptedBuyerReadOnlyPlan(unittest.TestCase):
 def test_exact_pinned_actor_and_no_other_method(self):
  f={"actor":uid(),"order":uid(),"owner":True}
  request={"name":"list_my_city_commercial_orders","args":{"p_limit":20}}
  self.assertEqual(plan("accepted_buyer",request,f),("list_my_city_commercial_orders",f["actor"],False,(20,)))
  other={**f,"actor":uid(),"owner":False}
  self.assertEqual(plan("accepted_buyer",request,other)[1],other["actor"])
  for bad in [{**request,"actor":other["actor"]},{**request,"args":{"p_limit":50}},{**request,"args":{"p_limit":20,"order":f["order"]}},{"name":"accept_city_commercial_pickup_order","args":{}},{"name":"request_my_city_commercial_cancel","args":{}}]:
   with self.assertRaises(ValueError):plan("accepted_buyer",bad,f)
  for bad in [{**f,"actor":"wrong"},{**f,"owner":"true"},{**f,"other":uid()}]:
   with self.assertRaises(ValueError):plan("accepted_buyer",request,bad)
class CancelBuyerPlan(unittest.TestCase):
 def test_cancel_exact_confirmed_order_and_fixed_actor(self):
  f={"actor":uid(),"order":uid(),"phase":"CANCEL"};a={"p_order":f["order"],"p_request":uid(),"p_reason":"CHANGED_MIND","p_confirmed":True}
  req={"name":"request_my_city_commercial_cancel","args":a}
  self.assertEqual(plan("cancel_buyer",req,f),(req["name"],f["actor"],False,tuple(a.values())))
  other={**f,"actor":uid(),"phase":"DENY"}
  self.assertEqual(plan("cancel_buyer",req,other)[1],other["actor"])
  for bad in [{**req,"actor":other["actor"]},{**req,"args":dict(a,p_order=uid())},{**req,"args":dict(a,p_confirmed=False)},{**req,"args":dict(a,p_confirmed=1)},{**req,"args":dict(a,p_reason="OTHER")},{**req,"args":dict(a,p_request="invalid")},{"name":"commercial_gateway_claim_intent","args":{}}]:
   with self.assertRaises(ValueError):plan("cancel_buyer",bad,f)
  with self.assertRaises(ValueError):plan("cancel_buyer",req,{**f,"phase":"READ"})
  with self.assertRaises(ValueError):plan("cancel_buyer",{"name":"read_my_city_commercial_cancel","args":{"p_order":uid()}},f)
  self.assertEqual(plan("cancel_buyer",{"name":"read_my_city_commercial_cancel","args":{"p_order":f["order"]}},{**f,"phase":"READ"})[3],(f["order"],))
if __name__=="__main__":unittest.main()
