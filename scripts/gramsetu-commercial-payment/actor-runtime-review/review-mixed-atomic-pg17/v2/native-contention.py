"""Exact historical private mixed SQL: real PG17 transaction contention only."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4
from secrets import token_bytes
from hmac import new as hmac_new
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
import argparse, json, re, stat, types, sys, threading, time, ast
HERE=Path(__file__).resolve().parent
A='scripts/gramsetu-commercial-payment/actor-runtime-review'
H='review-mixed-atomic-ccbef-portable/'
SOURCE='ccbef46f28315c0eec73a9c640e77781ff9c5298'
ARCHIVE='52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1'
MANIFEST='30d559e0a9fb780142e922dd046021737f5f72f54ee3e9431f6f665702d52915'
ORIGIN='https://gs-mixed-atomic.invalid'
def digest(x):return sha256(x.encode()).hexdigest()
def pinned(path,h):
 b=path.read_bytes();assert sha256(b).hexdigest()==h,path.name
 return b.decode()
def pinlist():
 return {k:v for v,k in (line.split() for line in (HERE/'SOURCE-PINS.sha256').read_text().splitlines())}
def prepare_source(root):
 pins=pinlist()
 def src(n):return pinned(root/A/n,pins[n])
 for n in pins:src(n)
 base=json.loads(src('baseline-sha256.json'));assert base['commit']=='7b8e179e8fdbce47b08e1633dc6b1db4e3424154' and len(base['files'])==132
 plan=[(f['path'],pinned(root/'gramsetu/marketplace/db'/f['path'],f['sha256'])) for f in base['files']]
 prior=json.loads(re.search(r'const exactPrior=(\{[^\n]*\});',src(H+'verify-native.mjs')).group(1));assert len(prior)==41
 for k,v in sorted(prior.items(),key=lambda x:Path(x[0]).name):plan.append((k,pinned(root/A/k,v)))
 for n in ('0246_city_seller_decline_test.sql','review-0247/0247_city_home_recovery_work_projection.sql',H+'mixed-atomic-test.sql'):plan.append((n,src(n)))
 assert len(plan)==176
 def adapt(s):return s.replace('from review_local_errors import DBError,Jsonb','from psycopg import Error as DBError\nfrom psycopg.types.json import Jsonb').replace('from review_local_errors import DBError','from psycopg import Error as DBError').replace('from review_local_errors import Jsonb','from psycopg.types.json import Jsonb')
 def before(s,m):assert s.count(m)==1,m;return s.split(m)[0]
 fixtures={}
 actor=src('gramsetu_city_commercial_fixture.py')
 assert actor.count('with db.transaction(force_rollback=True):')==1
 fixtures['gramsetu_city_commercial_fixture']=adapt(actor.replace('with db.transaction(force_rollback=True):','with db.transaction():'))
 # The retained franchise prefix still imports the disclosure helper even
 # though the historical browser call is explicitly skipped. Its nested
 # receipt import and return/refund helper's nested release/health imports
 # must resolve from independently pinned exact source, not ambient sys.path.
 for n,path in (
  ('gramsetu_city_commercial_live_receipt_readback_test','increment-0213-0214/gramsetu_city_commercial_live_receipt_readback_test.py'),
  ('gramsetu_city_commercial_public_disclosure_test','increment-0213-0214/gramsetu_city_commercial_public_disclosure_test.py'),
  ('gramsetu_city_commercial_home_release_test','increment-0219/gramsetu_city_commercial_home_release_test.py'),
  ('gramsetu_city_commercial_ops_health_test','increment-0213-0214/gramsetu_city_commercial_ops_health_test.py'),
  ('gramsetu_city_commercial_settlement_test','increment-0213-0214/gramsetu_city_commercial_settlement_test.py'),
  ('gramsetu_city_commercial_home_return_refund_test','increment-0213-0214/gramsetu_city_commercial_home_return_refund_test.py')):
  fixtures[n]=adapt(src(path))
 home=src('increment-0213-0214/gramsetu_city_commercial_home_checkout_test.py')
 mark="trusted();run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=true WHERE id=%s',contract)"
 assert home.count(mark)==1
 fixtures['gramsetu_city_commercial_home_checkout_test']=adapt(home.split(mark)[0]+mark+"\n    return dict(f,contract=contract)\n")
 quote=src('increment-0213-0214/gramsetu_city_commercial_home_quote_test.py')
 quote=quote.replace('from gramsetu_city_commercial_home_reservation_test import exercise_city_commercial_home_reservation\n','')
 quote=before(quote,'    with db.transaction(force_rollback=True):\n        exercise_city_commercial_home_reservation')
 fixtures['gramsetu_city_commercial_home_quote_test']=adapt(quote+"    return exercise_city_commercial_home_checkout(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f['lot'],pickup_scope=f['retail_offer'],pickup_lot=f['foreign_lot']))\n")
 fr=before(src('increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py'),'        with db.transaction(force_rollback=True):\n            exercise_city_commercial_home_quote')
 fixtures['franchise_prepared']=adapt(fr+"        return exercise_city_commercial_home_quote(db,dict(buyer=buyer,other=other,customer=customer,verifier=verifier,ops=ops,source_site=fs,offer=scope,lot=lot,foreign_lot=child,retail_offer=scope_f))\n")
 validate_fixture_imports(fixtures)
 return plan,fixtures
def validate_fixture_imports(fixtures):
 assert len(fixtures)==10
 for n,code in fixtures.items():
  compile(code,n,'exec')
  tree=ast.parse(code)
  # Check nested imports as well as top-level imports, including def bodies.
  for node in ast.walk(tree):
   if isinstance(node,ast.ImportFrom):
    assert node.level==0,(n,'unexpected relative import')
    names=[node.module or '']
   elif isinstance(node,ast.Import):names=[x.name for x in node.names]
   else:continue
   for module in names:
    if module.startswith(('gramsetu_','review_local_')):assert module in fixtures,(n,'unpinned local import',module)
    else:assert module.split('.')[0] in {'hashlib','uuid','secrets','contextlib','re','json','time','psycopg'},(n,'unreviewed import',module)
  assert not any(isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id in {'__import__','eval','exec'} for node in ast.walk(tree)),(n,'dynamic import/eval denied')
def load_fixture_modules(fixtures):
 for name,code in fixtures.items():
  m=types.ModuleType(name);m.__file__=str(HERE/(name+'.py'));exec(compile(code,name,'exec'),m.__dict__);sys.modules[name]=m
 return sys.modules['franchise_prepared']
def install_fixtures(c,fixtures):
 return load_fixture_modules(fixtures).exercise_city_commercial_franchise_owned_retail(c)
def one(c,s,*a):return c.execute(s,a).fetchone()[0]
def connect(sock,db):
 assert db=='postgres' or re.fullmatch(r'gramsetu_stock_test_[a-f0-9]{12}',db)
 return psycopg.connect(host=str(sock),port=5432,user='postgres',dbname=db,connect_timeout=3,sslmode='disable',password='',passfile='/dev/null',autocommit=True,options='-c statement_timeout=12000 -c lock_timeout=3000 -c idle_in_transaction_session_timeout=15000')
def trusted_actor(c,u):
 c.execute("SET LOCAL ROLE authenticated")
 one(c,"SELECT set_config('request.jwt.claim.sub',%s,true)",str(u))
def snap(c):
 tables=['marketplace.orders','marketplace.order_lines','marketplace.order_events','marketplace.stock_reservations','marketplace.inventory_lots','marketplace.assisted_pickup_slots','marketplace.assisted_pickup_slot_holds','marketplace.assisted_pickup_plans','marketplace.fulfilment_slot_capacity','marketplace.fulfilment_slot_holds','marketplace.payments','marketplace.payment_events','marketplace.city_commercial_checkout_orders','marketplace.city_commercial_pickup_batches','marketplace.city_commercial_pickup_batch_orders','marketplace.city_commercial_home_checkout_orders','marketplace.partner_assignments','marketplace.inventory_movements','marketplace.audit_events','marketplace.commercial_payment_intents','marketplace.commercial_capture_journal','marketplace.refunds','gs_mixed_atomic_private.groups','gs_mixed_atomic_private.used_nonce']
 return {t:one(c,"SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]'::jsonb) FROM "+t+' x') for t in tables}
def get_quotes(c,f):
 with c.transaction():
  trusted_actor(c,f['buyer'])
  return (one(c,'SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',f['pickup_scope'],f['pickup_slot']),one(c,'SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',f['scope'],f['slot'],f['addr']))
def request(f,pq,hq):
 return {'groupRequest':str(uuid4()),'pickupBatchRequest':str(uuid4()),'confirmed':True,
 'pickup':{'request_id':str(uuid4()),'offer_scope_id':str(f['pickup_scope']),'pickup_slot_id':str(f['pickup_slot']),'quantity':1,'reviewed_quote':deepcopy(pq),'proof_sha256':digest(str(uuid4())),'confirmed':True},
 'home':{'request_id':str(uuid4()),'scope_id':str(f['scope']),'slot_id':str(f['slot']),'contract_id':str(f['contract']),'address_review_id':str(f['addr']),'quantity':1,'reviewed_quote':deepcopy(hq),'proof_sha256':digest(str(uuid4())),'confirmed':True}}
def issue(c,f,a,op='SUBMIT',u=None):
 keys=['id','actor','session','operation','group','pickup_batch','pickup_scope','pickup_slot','home_scope','home_slot','home_contract','home_address','consent','source','archive','manifest','origin','db','reviewer','approver','expiry']
 p=dict(id=uuid4(),actor=u or f['buyer'],session=digest(str(uuid4())),operation=op,group=a['groupRequest'],pickup_batch=a['pickupBatchRequest'],pickup_scope=f['pickup_scope'],pickup_slot=f['pickup_slot'],home_scope=f['scope'],home_slot=f['slot'],home_contract=f['contract'],home_address=f['addr'],consent=digest(one(c,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(a))),source=SOURCE,archive=ARCHIVE,manifest=MANIFEST,origin=ORIGIN,db=one(c,'SELECT current_database()'),reviewer=f['verifier'],approver=f['ops'],expiry=int(time.time())+240,key=token_bytes(32),rk=token_bytes(32),ak=token_bytes(32))
 msg='|'.join(map(str,['GS-MIXED-ATOMIC-PROFILE-v1',*[p[k] for k in keys],sha256(p['key']).hexdigest()])).encode()
 macs=[hmac_new(p[k],msg,'sha256').hexdigest() for k in ('rk','ak')]
 c.execute('INSERT INTO gs_mixed_atomic_private.profile VALUES('+','.join(['%s']*len(keys))+',decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',(*[p[k] for k in keys],p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*macs))
 return p
def call(c,p,a,nonce=None):
 d=digest(one(c,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(a)))
 c.execute('SET LOCAL SESSION AUTHORIZATION gs_test_mixed_checkout')
 ch=one(c,'SELECT gs_mixed_atomic_runtime.challenge(%s)',p['id'])
 assert (ch['source'],ch['archive'],ch['manifest'],ch['actor'],ch['session'],ch['operation'])==(SOURCE,ARCHIVE,MANIFEST,str(p['actor']),p['session'],p['operation'])
 n=nonce or uuid4();exp=int(time.time())+15
 v=['GS-MIXED-ATOMIC-CALL-v1',p['id'],p['actor'],p['session'],SOURCE,ARCHIVE,MANIFEST,ORIGIN,p['db'],ch['xid'],ch['pid'],p['operation'],d,n,exp]
 mac=hmac_new(p['key'],'|'.join(map(str,v)).encode(),'sha256').hexdigest()
 result=one(c,'SELECT gs_mixed_atomic_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],p['actor'],p['session'],p['operation'],Jsonb(a),n,exp,mac)
 c.execute('RESET SESSION AUTHORIZATION')
 return result
def denied(c,fn,code):
 try:
  with c.transaction():fn()
 except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,code);return e.diag.message_primary
 raise AssertionError('unexpected success '+code)
def second_lane_failure(c,p,r):
 with c.transaction(force_rollback=True):
  c.execute("""CREATE FUNCTION gs_mixed_atomic_private.fixture_second_lane_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches b JOIN marketplace.city_commercial_pickup_batch_orders x ON x.batch_id=b.id JOIN marketplace.city_commercial_checkout_orders z ON z.order_id=x.order_id JOIN marketplace.stock_reservations h ON h.id=z.stock_reservation_id WHERE b.customer_profile_id=NEW.customer_profile_id AND h.released_at IS NULL AND h.consumed_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations h WHERE h.id=NEW.stock_reservation_id AND h.released_at IS NULL AND h.consumed_at IS NULL) THEN RAISE EXCEPTION 'fixture did not reach both holds' USING ERRCODE='P0002'; END IF;
  RAISE EXCEPTION 'fixture deliberate second HOME failure after both holds' USING ERRCODE='P0001'; END $$""")
  c.execute('CREATE TRIGGER mixed_fixture_fail_second BEFORE INSERT ON marketplace.city_commercial_home_checkout_orders FOR EACH ROW EXECUTE FUNCTION gs_mixed_atomic_private.fixture_second_lane_failure()')
  msg=denied(c,lambda:call(c,p,r),'P0001');assert 'after both holds' in msg
def contention(sock,db,obs,first,second,expected,blocking,label):
 with connect(sock,db) as a,connect(sock,db) as b,ThreadPoolExecutor(max_workers=1) as pool:
  pa,pb=one(a,'SELECT pg_backend_pid()'),one(b,'SELECT pg_backend_pid()');assert len({pa,pb,one(obs,'SELECT pg_backend_pid()')})==3
  a.execute('BEGIN');first_result=first(a);started=threading.Event()
  def worker():
   b.execute('BEGIN');b.execute("SET LOCAL lock_timeout='1500ms'")
   try:started.set();second(b);b.execute('ROLLBACK');return 'UNEXPECTED_OK'
   except psycopg.Error as e:b.execute('ROLLBACK');return e.sqlstate
  fut=pool.submit(worker)
  try:
   assert started.wait(2)
   if blocking:
    deadline=time.monotonic()+1.2;seen=False
    while time.monotonic()<deadline:
     if pa in one(obs,'SELECT pg_blocking_pids(%s)',pb):seen=True;break
     assert not fut.done(),label+' early completion'
     time.sleep(.02)
    assert seen,label+' missing actual blocked backend'
   assert fut.result(timeout=5)==expected,label
   a.execute('ROLLBACK');print('PASS native actual concurrent '+label+' -> '+expected+'; first rolled back')
   return first_result
  finally:
   if a.info.transaction_status!=psycopg.pq.TransactionStatus.IDLE:a.execute('ROLLBACK')
def run_case(sock,db,c,f):
 f['pickup_slot']=one(c,"""SELECT s.id FROM marketplace.assisted_pickup_slots s JOIN marketplace.partner_pickup_site_approvals a ON a.pickup_location_id=s.pickup_location_id JOIN marketplace.city_commercial_offer_scopes x ON x.pickup_approval_id=a.id WHERE x.id=%s AND s.slot_status='OPEN' AND marketplace.pickup_public_remaining(s)>0 ORDER BY s.id LIMIT 1""",f['pickup_scope'])
 assert f['pickup_slot'] and f['pickup_lot']!=f['lot']
 assert one(c,'SELECT count(DISTINCT organisation_id) FROM marketplace.inventory_lots WHERE id=ANY(%s)',[f['pickup_lot'],f['lot']])==2
 assert one(c,'SELECT count(*) FROM marketplace.inventory_lots WHERE id=ANY(%s) AND quantity_available=1',[f['pickup_lot'],f['lot']])==2
 pq,hq=get_quotes(c,f);assert pq['total_minor']==3000 and hq['total_minor']==3200
 r=request(f,pq,hq);p=issue(c,f,r)
 # Foreign, separately registered buyer gets a genuine own canonical quote.
 with c.transaction():
  trusted_actor(c,f['other'])
  rival_quote=one(c,'SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',f['pickup_scope'],f['pickup_slot'])
 assert rival_quote['total_minor']==3000
 # Second buyer also has its own independently reviewed, confirmed synthetic
 # address; never reuse the first buyer's protected HOME address.
 other_customer=one(c,'SELECT id FROM marketplace.customer_profiles WHERE user_id=%s',f['other'])
 address=one(c,"INSERT INTO marketplace.customer_addresses(customer_profile_id,recipient_name,phone_ciphertext,address_line_ciphertext,district,state,pincode) VALUES(%s,'QA synthetic rival recipient','QA-CIPHERTEXT-ONLY','QA-CIPHERTEXT-ONLY','Ujjain','Madhya Pradesh','456001') RETURNING id",other_customer)
 addr_hash=one(c,'SELECT marketplace.city_commercial_home_address_digest(%s)',address)
 other_addr=one(c,"INSERT INTO marketplace.city_commercial_home_address_reviews(address_id,customer_profile_id,address_snapshot_sha256,private_evidence_reference,address_assurance_sha256,reviewer_id,reviewed_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '12 hours') RETURNING id",address,other_customer,addr_hash,uuid4(),digest('synthetic rival address assurance'),f['verifier'])
 with c.transaction():
  trusted_actor(c,f['other'])
  one(c,'SELECT marketplace.confirm_my_city_commercial_home_address(%s,%s,true)',other_addr,uuid4())
  other_hq=one(c,'SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',f['scope'],f['slot'],other_addr)
 assert other_hq['total_minor']==3200
 ent=dict(r['pickup']);ent.pop('confirmed');ent.update(request_id=str(uuid4()),reviewed_quote=rival_quote,proof_sha256=digest(str(uuid4())))
 def rival_pick(x):
  trusted_actor(x,f['other']);return one(x,'SELECT marketplace.submit_my_city_commercial_pickup_batch(%s,%s::jsonb,true)',uuid4(),Jsonb([ent]))
 def rival_home(x):
  trusted_actor(x,f['other']);return one(x,'SELECT marketplace.submit_my_city_commercial_home_checkout(%s,%s,%s,1,%s::jsonb,%s,true)',uuid4(),f['contract'],other_addr,Jsonb(other_hq),digest(str(uuid4())))
 def mixed(x):return call(x,p,r)
 def held(x):
  v=mixed(x);assert v['status']=='TWO_CANONICAL_ORDERS_RECORDED' and v['paymentInitiated'] is False
  return v
 before=snap(c)
 second_lane_failure(c,p,r);assert snap(c)==before
 print('PASS native deliberate second-lane failure, exact row rollback after both holds')
 # Rival canonical batch holds physical stock and slot; mixed NOWAIT rejects.
 contention(sock,db,c,rival_pick,mixed,'55P03',False,'rival pickup batch wins vs mixed')
 assert snap(c)==before
 # Mixed owns both lots/slots, canonical rival waits and times out; rollback restores all.
 contention(sock,db,c,held,rival_pick,'55P03',True,'mixed wins vs rival pickup batch')
 assert snap(c)==before
 # Independent backend same signed group cannot produce second order while first holds buyer lock.
 contention(sock,db,c,held,mixed,'55P03',False,'mixed simultaneous identical request')
 assert snap(c)==before
 # Rival actual canonical HOME holds its own address/order/stock/slot, not a mock.
 contention(sock,db,c,rival_home,mixed,'55P03',False,'rival HOME checkout wins vs mixed')
 assert snap(c)==before
 contention(sock,db,c,held,rival_home,'55P03',True,'mixed wins vs rival HOME checkout')
 assert snap(c)==before
 # HOME exact lot lock contender, distinct backend and native NOWAIT bound.
 def lock_home(x):
  assert one(x,'SELECT id FROM marketplace.inventory_lots WHERE id=%s FOR UPDATE',f['lot'])==f['lot']
 contention(sock,db,c,lock_home,mixed,'55P03',False,'HOME physical lot held vs mixed')
 assert snap(c)==before
 # Explicit synthetic rerun after known rollback, not automatic retry. Durable committed receipt.
 with connect(sock,db) as x:
  with x.transaction():receipt=held(x)
 assert receipt['totalMinor']==6200 and receipt['pickupOrderId']!=receipt['homeOrderId']
 after=snap(c);assert len(after['marketplace.orders'])==2 and len(after['marketplace.stock_reservations'])==2 and len(after['gs_mixed_atomic_private.groups'])==1
 assert len(after['marketplace.payments'])==len(after['marketplace.payment_events'])==0
 assert one(c,'SELECT count(*) FROM marketplace.inventory_lots WHERE id=ANY(%s) AND quantity_available=0',[f['pickup_lot'],f['lot']])==2
 assert one(c,'SELECT count(*) FROM marketplace.stock_reservations WHERE inventory_lot_id=ANY(%s) AND released_at IS NULL AND consumed_at IS NULL',[f['pickup_lot'],f['lot']])==2
 pr=issue(c,f,r,'READ');foreign=issue(c,f,r,'READ',f['other']);assert pr['session']!=p['session']
 with connect(sock,db) as x:
  with x.transaction():assert call(x,pr,{'groupRequest':r['groupRequest']})==receipt
  with x.transaction():assert call(x,foreign,{'groupRequest':r['groupRequest']})=={'groupRequest':r['groupRequest'],'status':'NO_MATCH','retryAllowed':False}
  with x.transaction():assert call(x,p,r)==receipt
 after_replay=snap(c);assert {k:v for k,v in after_replay.items() if not k.endswith('used_nonce')}=={k:v for k,v in after.items() if not k.endswith('used_nonce')}
 for t in ('marketplace.commercial_capture_journal','marketplace.refunds','marketplace.commercial_payment_intents','marketplace.city_commercial_live_launch_releases'):
  assert one(c,'SELECT count(*) FROM '+t)==0
 assert one(c,"SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()") is False
 print('PASS committed two distinct legal sellers/lots, fresh backend exact owner receipt/replay, foreign NO_MATCH, zero charge/payment/refund')
def main():
 a=argparse.ArgumentParser();a.add_argument('--source-root',type=Path,required=True);a.add_argument('--socket',type=Path);a.add_argument('--validate-source-only',action='store_true');args=a.parse_args()
 plan,fixtures=prepare_source(args.source_root.resolve())
 if args.validate_source_only:print('PASS exact176 SQL (132+43+1), ten fixture modules and all nested import closure; native PG17 not run');return
 global psycopg,Jsonb
 import psycopg
 from psycopg.types.json import Jsonb
 sock=args.socket;assert sock and sock.is_absolute() and sock==sock.resolve() and sock.name=='socket' and sock.parent.parent==Path('/tmp') and sock.parent.name.startswith('gs-mixed-pg17.') and stat.S_ISSOCK((sock/'.s.PGSQL.5432').stat().st_mode)
 db='gramsetu_stock_test_'+uuid4().hex[:12]
 with connect(sock,'postgres') as admin:
  assert one(admin,'SHOW server_version_num')=='170012' and one(admin,'SHOW listen_addresses')=='' and one(admin,'SELECT inet_server_addr() IS NULL') and one(admin,'SELECT current_user')=='postgres'
  assert set(x.strip() for x in one(admin,'SHOW unix_socket_directories').split(','))=={'/var/run/postgresql','/socket'}
  assert one(admin,"SELECT count(*) FROM pg_database WHERE datname NOT IN ('postgres','template0','template1')")==0 and one(admin,"SELECT to_regnamespace('marketplace') IS NULL")
  assert one(admin,"SELECT count(*) FROM pg_roles WHERE rolname IN ('authenticated','anonymous','gs_test_mixed_checkout')")==0
  admin.execute('CREATE DATABASE '+db)
  try:
   with connect(sock,db) as c:
    c.execute("""CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;""",prepare=False)
    before=None
    for n,s in plan:
     if n.endswith('mixed-atomic-test.sql'):
      before=(one(c,"SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),p.proacl::text) ORDER BY p.oid::regprocedure::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace'"),one(c,"SELECT jsonb_agg(to_jsonb(x) ORDER BY tablename,policyname) FROM pg_policies x WHERE schemaname='marketplace'"))
     try:c.execute(s,prepare=False)
     except psycopg.Error as e:raise RuntimeError('migration '+Path(n).name+' '+str(e.sqlstate)) from None
    assert before==(one(c,"SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),p.proacl::text) ORDER BY p.oid::regprocedure::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace'"),one(c,"SELECT jsonb_agg(to_jsonb(x) ORDER BY tablename,policyname) FROM pg_policies x WHERE schemaname='marketplace'"))
    assert one(c,"SELECT count(*) FROM gs_mixed_atomic_private.profile")==0
    assert not one(c,"SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='gs_test_mixed_checkout'")
    assert not one(c,"SELECT has_schema_privilege('authenticated','gs_mixed_atomic_runtime','USAGE')")
    assert not one(c,"SELECT has_function_privilege('gs_test_mixed_checkout','marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean)','EXECUTE')")
    assert not one(c,"SELECT has_function_privilege('gs_test_mixed_checkout','marketplace.submit_my_city_commercial_home_checkout(uuid,uuid,uuid,integer,jsonb,text,boolean)','EXECUTE')")
    assert not one(c,"SELECT has_table_privilege('gs_test_mixed_checkout','gs_mixed_atomic_private.groups','SELECT,INSERT,UPDATE,DELETE')")

    remain=one(c,"SELECT extract(epoch FROM (((date_trunc('day',clock_timestamp() AT TIME ZONE 'Asia/Kolkata')+interval '1 day') AT TIME ZONE 'Asia/Kolkata')-clock_timestamp()))")
    if remain<300:time.sleep(float(remain)+2)
    f=install_fixtures(c,fixtures);assert one(c,'SELECT count(*) FROM marketplace.orders')==0
    print('PASS actual PG17.12 exact canonical source and independently owned real fixture; no changed marketplace function/RLS')
    run_case(sock,db,c,f)
  finally:admin.execute('DROP DATABASE '+db+' WITH (FORCE)');assert one(admin,'SELECT count(*) FROM pg_database WHERE datname=%s',db)==0
 print('PASS disposable DB dropped; no provider or live')
if __name__=='__main__':
 try:main()
 except Exception as e:print('MIXED_NATIVE_CONTENTION_FAILURE',type(e).__name__,getattr(e,'sqlstate','') or '',str(e).splitlines()[0][:200]);raise SystemExit(1)
