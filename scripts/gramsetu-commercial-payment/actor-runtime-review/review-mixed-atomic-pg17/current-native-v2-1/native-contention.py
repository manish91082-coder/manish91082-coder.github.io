"""Exact source059 native mixed V2 PG17 TEST contention; no runtime/provider."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4,UUID
from secrets import token_bytes
from hmac import new as hmac_new
from copy import deepcopy
import argparse,json,re,stat,sys,time,types,runpy,subprocess,os
HERE=Path(__file__).resolve().parent
AR='scripts/gramsetu-commercial-payment/actor-runtime-review'
SOURCE='059632e23da2faede05c0d057bf1ef6523926a1b';TREE='54cf71d8b6fbb27a2cb31dc9dd726a1375bff456'
SOURCE_RECEIPT_SHA='c2e1ac15994b2cda9b4bf57e376f9fe405b419db60208a0bdd851102920a772d';WITNESS='f227555034dafc4f3d25c49238d04cc61f3b030c'
ARCHIVE='ebd38852591f293624f307b9bc15898040b4d4ec0f3877f283edd9d1629bd104';MANIFEST='2c2e583899a01a59f8db5b3df6c424cbed6d3d87eaca129f01f5ec1287e8a007';ROUTE='86df0fd22d2de2a1d998703290cc9720a9a52c72c08bbb14e24872fb531b8835'
HIST='b30c8cf8e54ceb87978306bd0b02f8048ffa388d9183e57c727d4d6ba8546dbe'
NATIVE='92ff70ede412331c12fcdb44f2e07c4354ae3b9e80588475762dbbc11dd69a9f'
SQL='772e7e50535769d5411a154d7b4881f77f1966116968cc047b1df7825ac12f34';FIXTURE='5066ea5a14278d8200f926d20bbfa7e84a15b5977c92d8ea95039b25be04c811'
def H(v):return sha256(v).hexdigest()
def digest(v):return H(v.encode())
def read(p,h):
 b=p.read_bytes();assert H(b)==h,p.name;return b
def checked_package(root,manifest):
 root=root.resolve();b=read(root/'SHA256SUMS',manifest);paths=set()
 for line in b.decode().splitlines():
  m=re.fullmatch(r'([a-f0-9]{64})  ([a-zA-Z0-9_./-]+)',line);assert m and not m[2].startswith('/') and not any(x in ('.','..','') for x in m[2].split('/')) and m[2] not in paths
  f=root/m[2];assert f.is_file() and not f.is_symlink() and f.resolve()==f
  read(f,m[1]);paths.add(m[2])
 assert set(str(p.relative_to(root)) for p in root.rglob('*') if p.is_file() or p.is_symlink())==paths|{'SHA256SUMS'}
def commit_tree(raw):
 header,sep,_=raw.partition(b'\n\n');assert sep and header.startswith(b'tree '),'commit header denied'
 trees=[line[5:].decode('ascii') for line in header.splitlines() if line.startswith(b'tree ')]
 assert trees==[TREE],'exact single tree denied'
 return trees[0]
def git_bytes(root,*args,input=None):
 return subprocess.check_output(['git','--no-replace-objects','-C',str(root),*args],input=input,env={**os.environ,'GIT_NO_LAZY_FETCH':'1'})
def verify_source_receipt(root,raw):
 # The original local-only Git object is independently authenticated from its
 # exact raw bytes. hash-object deliberately does NOT use -w; no object write.
 assert H(raw)==SOURCE_RECEIPT_SHA,'raw source receipt SHA256 mismatch'
 assert git_bytes(root,'hash-object','-t','commit','--stdin',input=raw).decode().strip()==SOURCE,'local source Git object hash mismatch'
 assert commit_tree(raw)==TREE
 # Require actual fetched remote witness, not a generic same-tree fallback or
 # relabel of its different parent/commit metadata as source059.
 assert git_bytes(root,'rev-parse','--verify',WITNESS+'^{commit}').decode().strip()==WITNESS
 witness_raw=git_bytes(root,'cat-file','commit',WITNESS)
 assert git_bytes(root,'hash-object','-t','commit','--stdin',input=witness_raw).decode().strip()==WITNESS
 assert commit_tree(witness_raw)==TREE
 assert git_bytes(root,'rev-parse','--verify',WITNESS+'^{tree}').decode().strip()==TREE
 present=git_bytes(root,'cat-file','--batch-check',input=(SOURCE+'\n').encode()).decode().strip()
 if present==SOURCE+' commit '+str(len(raw)):
  assert git_bytes(root,'cat-file','commit',SOURCE)==raw
  assert git_bytes(root,'rev-parse','--verify',SOURCE+'^{tree}').decode().strip()==TREE
 else:assert present==SOURCE+' missing','unexpected original object lookup result'
 return True
def prepare(root,historical,native):
 verify_source_receipt(root,read(HERE/'SOURCE059.commit',SOURCE_RECEIPT_SHA))
 checked_package(historical,HIST);checked_package(native,NATIVE)
 base=runpy.run_path(str(historical/'native-contention.py'))
 plan,fixtures=base['prepare_source'](root);assert len(plan)==176 and len(fixtures)==10 and plan[-1][0].endswith('mixed-atomic-test.sql')
 # Reuse the exact canonical baseline and real fixture setup; old mixed wrapper
 # is not installed. The new frozen V2 SQL is the sole additional reviewed lane.
 sql=read(native/'mixed-native-quote-reserve.sql',SQL).decode()
 assert all(x in sql for x in (SOURCE,ARCHIVE,ROUTE,"coalesce(p_args->>'orderId','')!~","coalesce(p_args->>'requestId','')!~","jsonb_array_length(line) IS DISTINCT FROM 2","gs_mixed_native_private.assert_current(p_id,p_expiry)"))
 assert sql.count('gs_mixed_native_private.assert_current(p_id,p_expiry)')>=7
 plan[-1]=('mixed-native-quote-reserve.sql',sql)
 raw=read(native/'native-review.py',FIXTURE).decode()
 mark='def exercise_atomic(db,f,contract,hq):';end=' def call(p,args,deny=None,'
 assert raw.count(mark)==raw.count(end)==1
 # Only the source-pinned parent/profile, two exact line and separate signed
 # extension issuance prefix. Actual calls use different psycopg backends below.
 code=raw[raw.index(mark):raw.index(end)]
 code=code.replace(mark,'def prepare_current(db,f,contract,hq):',1)
 code+=" return dict(issue=issue,group=group,parent_id=parent_id,lines=lines,pickup_slot=pickup_slot,pq=pq,hq=hq)\n"
 compile(code,'current-source-parent-fixture','exec')
 return base,plan,fixtures,code
def one(c,s,*a):return c.execute(s,a).fetchone()[0]
def call(c,context,p,a,nonce=None):
 pid,s,key,scope_sha=p
 d=digest(one(c,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(a)))
 c.execute('SET LOCAL SESSION AUTHORIZATION gs_test_mixed_native')
 ch=one(c,'SELECT gs_mixed_native_runtime.challenge(%s)',pid)
 assert ch['profileId']==str(pid) and ch['parentId']==str(context['parent_id']) and ch['scopeSha']==scope_sha
 n=nonce or uuid4();exp=int(time.time())+15
 v=['GS-MIXED-NATIVE-CALL-v1',pid,context['parent_id'],scope_sha,ch['xid'],ch['pid'],s['actor'],s['sessionSha256'],s['operation'],d,n,exp]
 mac=hmac_new(key,'|'.join(map(str,v)).encode(),'sha256').hexdigest()
 result=one(c,'SELECT gs_mixed_native_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',pid,UUID(s['actor']),s['sessionSha256'],s['operation'],Jsonb(a),n,exp,mac)
 c.execute('RESET SESSION AUTHORIZATION')
 return result
def snap(c):
 tables=('marketplace.orders','marketplace.order_lines','marketplace.order_events','marketplace.stock_reservations','marketplace.inventory_lots','marketplace.assisted_pickup_slots','marketplace.assisted_pickup_slot_holds','marketplace.assisted_pickup_plans','marketplace.fulfilment_slot_capacity','marketplace.fulfilment_slot_holds','marketplace.payments','marketplace.payment_events','marketplace.city_commercial_checkout_orders','marketplace.city_commercial_pickup_batches','marketplace.city_commercial_pickup_batch_orders','marketplace.city_commercial_home_checkout_orders','marketplace.partner_assignments','marketplace.inventory_movements','marketplace.audit_events','marketplace.commercial_payment_intents','marketplace.commercial_capture_journal','marketplace.refunds','gs_mixed_native_private.groups','gs_mixed_native_private.quotes','gs_mixed_native_private.calls')
 return {t:one(c,"SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]'::jsonb) FROM "+t+' x') for t in tables}
def rollback_failure(c,context,p,reserve,base):
 with c.transaction(force_rollback=True):
  c.execute("""CREATE FUNCTION gs_mixed_native_private.fixture_pg17_second_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches pb JOIN marketplace.city_commercial_pickup_batch_orders x ON x.batch_id=pb.id JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=x.order_id JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id JOIN marketplace.assisted_pickup_plans pp ON pp.stock_reservation_id=r.id WHERE pb.customer_profile_id=NEW.customer_profile_id AND r.released_at IS NULL AND r.consumed_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations r JOIN marketplace.fulfilment_slot_holds h ON h.stock_reservation_id=r.id WHERE r.id=NEW.stock_reservation_id AND r.released_at IS NULL AND r.consumed_at IS NULL AND h.released_at IS NULL) THEN RAISE EXCEPTION 'fixture both holds missing' USING ERRCODE='P0002'; END IF;
  RAISE EXCEPTION 'fixture second HOME failure after both active holds' USING ERRCODE='P0001';END $$""")
  c.execute('CREATE TRIGGER mixed_native_pg17_second_failure BEFORE INSERT ON marketplace.city_commercial_home_checkout_orders FOR EACH ROW EXECUTE FUNCTION gs_mixed_native_private.fixture_pg17_second_failure()')
  assert 'after both active holds' in base['denied'](c,lambda:call(c,context,p,reserve),'P0001')
def run_case(sock,db,c,f,context,base):
 connect=base['connect'];actor=base['trusted_actor'];denied=base['denied'];race=base['contention'];issue=context['issue'];group=context['group'];pickup_slot=context['pickup_slot']
 assert f['pickup_lot']!=f['lot']
 assert one(c,'SELECT count(DISTINCT organisation_id) FROM marketplace.inventory_lots WHERE id=ANY(%s)',[f['pickup_lot'],f['lot']])==2
 assert one(c,'SELECT count(*) FROM marketplace.inventory_lots WHERE id=ANY(%s) AND quantity_available=1',[f['pickup_lot'],f['lot']])==2
 args={'groupRequest':str(group)}
 def invoke(profile,a):
  with connect(sock,db) as x:
   with x.transaction():return call(x,context,profile,a)
 pq=issue('QUOTE');before=snap(c)
 denied(c,lambda:call(c,context,issue('QUOTE',route=digest('wrong route')),args),'42501')
 denied(c,lambda:call(c,context,issue('QUOTE',expiry=int(time.time())-1),args),'42501')
 assert snap(c)==before
 qt=invoke(pq,args);assert qt['status']=='REVIEW_ONLY' and [x['amountMinor'] for x in qt['lines']]==[3000,3200] and all('providerAccountId' not in x for x in qt['lines'])
 quoted=snap(c);assert {k:v for k,v in before.items() if k not in ('gs_mixed_native_private.quotes','gs_mixed_native_private.calls')}=={k:v for k,v in quoted.items() if k not in ('gs_mixed_native_private.quotes','gs_mixed_native_private.calls')}
 assert len(quoted['gs_mixed_native_private.quotes'])==1
 assert invoke(issue('GROUP_STATUS'),args)=={'status':'NO_MATCH','groupRequest':str(group),'retryAllowed':False}
 reserve=dict(args,requestId=str(uuid4()),quoteDigest=qt['quoteDigest'],pickupConfirmed=True,homeConfirmed=True,pickupProofSha256=digest(str(uuid4())),homeProofSha256=digest(str(uuid4())))
 p=issue('RESERVE')
 # Real foreign buyer owns its own reviewed HOME address. Obtain both canonical
 # rival quotes before contention; neither quote creates a reservation/payment.
 with c.transaction():
  actor(c,f['other']);rival_quote=one(c,'SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',f['pickup_scope'],pickup_slot)
 assert rival_quote['total_minor']==3000
 other_customer=one(c,'SELECT id FROM marketplace.customer_profiles WHERE user_id=%s',f['other'])
 address=one(c,"INSERT INTO marketplace.customer_addresses(customer_profile_id,recipient_name,phone_ciphertext,address_line_ciphertext,district,state,pincode) VALUES(%s,'QA synthetic rival recipient','QA-CIPHERTEXT-ONLY','QA-CIPHERTEXT-ONLY','Ujjain','Madhya Pradesh','456001') RETURNING id",other_customer)
 ah=one(c,'SELECT marketplace.city_commercial_home_address_digest(%s)',address)
 other_addr=one(c,"INSERT INTO marketplace.city_commercial_home_address_reviews(address_id,customer_profile_id,address_snapshot_sha256,private_evidence_reference,address_assurance_sha256,reviewer_id,reviewed_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '12 hours') RETURNING id",address,other_customer,ah,uuid4(),digest('synthetic rival address assurance'),f['verifier'])
 with c.transaction():
  actor(c,f['other']);one(c,'SELECT marketplace.confirm_my_city_commercial_home_address(%s,%s,true)',other_addr,uuid4())
  other_hq=one(c,'SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',f['scope'],f['slot'],other_addr)
 assert other_hq['total_minor']==3200
 ent={'request_id':str(uuid4()),'offer_scope_id':str(f['pickup_scope']),'pickup_slot_id':str(pickup_slot),'quantity':1,'reviewed_quote':rival_quote,'proof_sha256':digest(str(uuid4()))}
 def rival_pick(x):
  actor(x,f['other']);return one(x,'SELECT marketplace.submit_my_city_commercial_pickup_batch(%s,%s::jsonb,true)',uuid4(),Jsonb([ent]))
 def rival_home(x):
  actor(x,f['other']);return one(x,'SELECT marketplace.submit_my_city_commercial_home_checkout(%s,%s,%s,1,%s::jsonb,%s,true)',uuid4(),f['contract'],other_addr,Jsonb(other_hq),digest(str(uuid4())))
 expected={'status':'GROUP_STATUS_REQUIRED','groupRequest':str(group),'requestId':reserve['requestId'],'retryAllowed':False}
 def mixed(x):return call(x,context,p,reserve)
 def held(x):
  v=mixed(x);assert v==expected;return v
 before=snap(c)
 rollback_failure(c,context,p,reserve,base);assert snap(c)==before
 print('PASS native current V2 deliberate HOME second failure after both holds, scoped row rollback')
 for first,second,blocking,label in ((rival_pick,mixed,False,'rival pickup first'),(held,rival_pick,True,'mixed first vs rival pickup'),(rival_home,mixed,False,'rival HOME first'),(held,rival_home,True,'mixed first vs rival HOME'),(held,mixed,False,'same group simultaneous')):
  race(sock,db,c,first,second,'55P03',blocking,'current V2 '+label);assert snap(c)==before
 bad=dict(reserve,requestId=None);denied(c,lambda:call(c,context,p,bad),'42501');assert snap(c)==before
 # Explicit QA retry only after known rollback, not automatic client retry.
 with connect(sock,db) as x:
  with x.transaction():assert held(x)==expected
 committed=snap(c)
 assert len(committed['marketplace.orders'])==2 and len(committed['marketplace.stock_reservations'])==2 and len(committed['gs_mixed_native_private.groups'])==1 and len(committed['gs_mixed_native_private.quotes'])==1
 assert one(c,'SELECT count(*) FROM marketplace.inventory_lots WHERE id=ANY(%s) AND quantity_available=0',[f['pickup_lot'],f['lot']])==2
 assert one(c,'SELECT count(*) FROM marketplace.stock_reservations WHERE inventory_lot_id=ANY(%s) AND released_at IS NULL AND consumed_at IS NULL',[f['pickup_lot'],f['lot']])==2
 st=invoke(issue('GROUP_STATUS',sid=digest('fresh signed session')),args)
 assert st['status']=='GROUP_STATUS_REVIEW_ONLY' and st['aggregateChargeAllowed'] is False and [x['amountMinor'] for x in st['lines']]==[3000,3200] and all(x['orderStatus']=='ORDER_CREATED' and x['newPaymentAllowed'] is False and x['retryAllowed'] is False for x in st['lines'])
 for line in st['lines']:assert invoke(issue('LINE_STATUS'),dict(args,orderId=line['orderId']))['line']==line
 denied(c,lambda:call(c,context,issue('LINE_STATUS'),dict(args,orderId=None)),'42501')
 assert invoke(issue('GROUP_STATUS',actor_id=f['other'],sid=digest('foreign')),args)=={'status':'NO_MATCH','groupRequest':str(group),'retryAllowed':False}
 assert invoke(issue('RESERVE'),reserve)==expected
 after=snap(c);assert {k:v for k,v in committed.items() if not k.endswith('.calls')}=={k:v for k,v in after.items() if not k.endswith('.calls')}
 for t in ('marketplace.payments','marketplace.payment_events','marketplace.commercial_capture_journal','marketplace.refunds','marketplace.commercial_payment_intents','marketplace.city_commercial_live_launch_releases'):
  assert one(c,'SELECT count(*) FROM '+t)==0
 assert one(c,"SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()") is False
 print('PASS current V2 committed quote/reserve two distinct legal sellers/lots, fresh owner/line read, foreign NO_MATCH and exact replay, zero payments')
def canonical(c):
 return (one(c,"SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),p.proacl::text) ORDER BY p.oid::regprocedure::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace'"),one(c,"SELECT jsonb_agg(to_jsonb(x) ORDER BY tablename,policyname) FROM pg_policies x WHERE schemaname='marketplace'"))
def main():
 p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--historical-package',type=Path);p.add_argument('--native-package',type=Path);p.add_argument('--socket',type=Path);p.add_argument('--validate-source-only',action='store_true');a=p.parse_args();root=a.source_root.resolve()
 historical=(a.historical_package or root/AR/'review-mixed-atomic-pg17/v2').resolve();native=(a.native_package or root/AR/'review-mixed-native-059632e-v2').resolve()
 base,plan,fixtures,code=prepare(root,historical,native)
 if a.validate_source_only:print('PASS exact source059 raw commit receipt + fetched f227 tree witness, both frozen package manifests, 176 SQL, ten fixture import closure and exact signed-current-parent prefix; PG17 unexecuted');return
 global psycopg,Jsonb
 import psycopg
 from psycopg.types.json import Jsonb
 base['connect'].__globals__.update(psycopg=psycopg,Jsonb=Jsonb)
 sock=a.socket;assert sock and sock.is_absolute() and sock==sock.resolve() and sock.name=='socket' and sock.parent.parent==Path('/tmp') and sock.parent.name.startswith('gs-mixed-v2-pg17.') and stat.S_ISSOCK((sock/'.s.PGSQL.5432').stat().st_mode)
 db='gramsetu_stock_test_'+uuid4().hex[:12];connect=base['connect']
 with connect(sock,'postgres') as admin:
  assert one(admin,'SHOW server_version_num')=='170012' and one(admin,'SHOW listen_addresses')=='' and one(admin,'SELECT inet_server_addr() IS NULL') and one(admin,'SELECT current_user')=='postgres'
  assert set(x.strip() for x in one(admin,'SHOW unix_socket_directories').split(','))=={'/var/run/postgresql','/socket'}
  assert one(admin,"SELECT count(*) FROM pg_database WHERE datname NOT IN ('postgres','template0','template1')")==0 and one(admin,"SELECT to_regnamespace('marketplace') IS NULL")
  assert one(admin,"SELECT count(*) FROM pg_roles WHERE rolname IN ('authenticated','anonymous','gs_test_mixed_native','gs_test_mixed_checkout')")==0
  admin.execute('CREATE DATABASE '+db)
  try:
   with connect(sock,db) as c:
    c.execute("""CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;""",prepare=False)
    for n,s in plan[:-1]:
     try:c.execute(s,prepare=False)
     except psycopg.Error as e:raise RuntimeError('migration '+Path(n).name+' '+str(e.sqlstate)) from None
    prior=canonical(c);c.execute(plan[-1][1],prepare=False);assert canonical(c)==prior
    assert one(c,'SELECT count(*) FROM gs_mixed_native_private.profiles')==0
    assert not one(c,"SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='gs_test_mixed_native'")
    assert not one(c,"SELECT has_schema_privilege('authenticated','gs_mixed_native_runtime','USAGE')")
    assert not one(c,"SELECT has_function_privilege('gs_test_mixed_native','marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean)','EXECUTE')")
    remain=one(c,"SELECT extract(epoch FROM (((date_trunc('day',clock_timestamp() AT TIME ZONE 'Asia/Kolkata')+interval '1 day') AT TIME ZONE 'Asia/Kolkata')-clock_timestamp()))")
    if remain<300:time.sleep(float(remain)+2)
    f=base['install_fixtures'](c,fixtures);assert one(c,'SELECT count(*) FROM marketplace.orders')==0
    ns=dict(globals());exec(compile(code,'current-source-parent-fixture','exec'),ns)
    with c.transaction():context=ns['prepare_current'](c,f,f['contract'],None)
    assert one(c,'SELECT count(*) FROM marketplace.orders')==0
    print('PASS actual PG17 source059 canonical 175+native V2; current independently signed parent and exact distinct line fixtures committed')
    run_case(sock,db,c,f,context,base)
  finally:admin.execute('DROP DATABASE '+db+' WITH (FORCE)');assert one(admin,'SELECT count(*) FROM pg_database WHERE datname=%s',db)==0
 print('PASS isolated PG17 test DB dropped; no provider or live')
if __name__=='__main__':
 try:main()
 except Exception as e:print('MIXED_CURRENT_V2_PG17_FAILURE',type(e).__name__,getattr(e,'sqlstate','') or '',str(e).splitlines()[0][:200]);raise SystemExit(1)
