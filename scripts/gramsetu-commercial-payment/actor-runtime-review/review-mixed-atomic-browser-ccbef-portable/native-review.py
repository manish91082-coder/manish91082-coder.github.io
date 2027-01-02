"""One disposable transaction across existing pickup batch + HOME. No charge."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4,UUID
from secrets import token_bytes
from hmac import new as hmac_new
from copy import deepcopy
import types,sys,time,json,subprocess,os
P=Path(__file__).resolve().parent
for path in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:sys.path.append(str(path))
from review_bridge import DB
from review_local_errors import DBError,Jsonb
SOURCE='ccbef46f28315c0eec73a9c640e77781ff9c5298'; ARCHIVE='52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1'; MANIFEST='30d559e0a9fb780142e922dd046021737f5f72f54ee3e9431f6f665702d52915'
def pinned(p,h):
 b=p.read_bytes();assert sha256(b).hexdigest()==h,p.name;return b.decode()
def digest(v):return sha256(v.encode()).hexdigest()
def exercise_atomic(db,f,contract,hq):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('SET SESSION AUTHORIZATION postgres');run('RESET ROLE')
 def actor(u):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
 buyer,other,rv,ops,pick_scope,home_scope,home_slot,addr=(f[k] for k in ['buyer','other','verifier','ops','pickup_scope','scope','slot','addr'])
 trusted();pickup_slot=one("""SELECT slot.id FROM marketplace.assisted_pickup_slots slot JOIN marketplace.partner_pickup_site_approvals a ON a.pickup_location_id=slot.pickup_location_id JOIN marketplace.city_commercial_offer_scopes x ON x.pickup_approval_id=a.id WHERE x.id=%s AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0 ORDER BY slot.id LIMIT 1""",pick_scope)
 assert pickup_slot
 actor(buyer);pq=one('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',pick_scope,pickup_slot)
 hq=one('SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',home_scope,home_slot,addr)
 assert pq['total_minor']==3000 and hq['total_minor']==3200
 trusted();reviewer=rv;approver=ops;db_name=one('SELECT current_database()')
 assert one("SELECT count(*) FROM gs_mixed_atomic_private.profile")==0
 assert one("SELECT count(*) FROM gs_mixed_atomic_private.groups")==0
 assert not one("SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='gs_test_mixed_checkout'")
 assert not one("SELECT has_function_privilege('gs_test_mixed_checkout','marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean)','EXECUTE')")
 assert not one("SELECT has_function_privilege('gs_test_mixed_checkout','marketplace.submit_my_city_commercial_home_checkout(uuid,uuid,uuid,integer,jsonb,text,boolean)','EXECUTE')")
 assert not one("SELECT has_schema_privilege('authenticated','gs_mixed_atomic_runtime','USAGE')")
 assert not one("SELECT has_table_privilege('gs_test_mixed_checkout','gs_mixed_atomic_private.profile','SELECT,INSERT,UPDATE,DELETE')")
 tables=['marketplace.orders','marketplace.order_lines','marketplace.order_events','marketplace.stock_reservations','marketplace.inventory_lots','marketplace.assisted_pickup_slots','marketplace.assisted_pickup_slot_holds','marketplace.assisted_pickup_plans','marketplace.fulfilment_slot_capacity','marketplace.fulfilment_slot_holds','marketplace.payments','marketplace.payment_events','marketplace.city_commercial_checkout_orders','marketplace.city_commercial_pickup_batches','marketplace.city_commercial_pickup_batch_orders','marketplace.city_commercial_home_checkout_orders','marketplace.partner_assignments','gs_mixed_atomic_private.groups']
 def snap():
  trusted();return {t:one("SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]'::jsonb) FROM "+t+' x') for t in tables}
 def data():
  return {'groupRequest':str(uuid4()),'pickupBatchRequest':str(uuid4()),'confirmed':True,
   'pickup':{'request_id':str(uuid4()),'offer_scope_id':str(pick_scope),'pickup_slot_id':str(pickup_slot),'quantity':1,'reviewed_quote':deepcopy(pq),'proof_sha256':digest(str(uuid4())),'confirmed':True},
   'home':{'request_id':str(uuid4()),'scope_id':str(home_scope),'slot_id':str(home_slot),'contract_id':str(contract),'address_review_id':str(addr),'quantity':1,'reviewed_quote':deepcopy(hq),'proof_sha256':digest(str(uuid4())),'confirmed':True}}
 keys=['id','actor','session','operation','group','pickup_batch','pickup_scope','pickup_slot','home_scope','home_slot','home_contract','home_address','consent','source','archive','manifest','origin','db','reviewer','approver','expiry']
 def issue(a,op='SUBMIT',u=buyer,wrong_review=False,sid=None):
  trusted();p=dict(id=uuid4(),actor=u,session=sid or digest(str(uuid4())),operation=op,group=a['groupRequest'],pickup_batch=a['pickupBatchRequest'],pickup_scope=pick_scope,pickup_slot=pickup_slot,home_scope=home_scope,home_slot=home_slot,home_contract=contract,home_address=addr,consent=digest(one('SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(a))),source=SOURCE,archive=ARCHIVE,manifest=MANIFEST,origin='https://gs-mixed-atomic.invalid',db=db_name,reviewer=reviewer,approver=approver,expiry=int(time.time())+240,key=token_bytes(32),rk=token_bytes(32),ak=token_bytes(32))
  msg='|'.join(map(str,['GS-MIXED-ATOMIC-PROFILE-v1',*[p[k] for k in keys],sha256(p['key']).hexdigest()])).encode();macs=[hmac_new(p[k],msg,'sha256').hexdigest() for k in ['rk','ak']]
  if wrong_review:macs[1]='a'*64
  run('INSERT INTO gs_mixed_atomic_private.profile VALUES('+','.join(['%s']*len(keys))+',decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',*[p[k] for k in keys],p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*macs)
  return p
 def call(p,a,*,bad_actor=False,bad_session=False,bad_mac=False,expired=False,nonce=None,deny=None,op=None):
  trusted();d=digest(one('SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(a)))
  n=nonce or uuid4();exp=int(time.time())+15 if not expired else int(time.time())-1;o=op or p['operation']
  try:
   with db.transaction(force_rollback=deny is not None):
    run('SET SESSION AUTHORIZATION gs_test_mixed_checkout')
    c=one('SELECT gs_mixed_atomic_runtime.challenge(%s)',p['id'])
    assert c['source']==SOURCE and c['archive']==ARCHIVE and c['manifest']==MANIFEST and c['actor']==str(p['actor'])
    vals=['GS-MIXED-ATOMIC-CALL-v1',p['id'],p['actor'],p['session'],SOURCE,ARCHIVE,MANIFEST,p['origin'],p['db'],c['xid'],c['pid'],o,d,n,exp]
    mac=hmac_new(p['key'],'|'.join(map(str,vals)).encode(),'sha256').hexdigest()
    z=one('SELECT gs_mixed_atomic_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],uuid4() if bad_actor else p['actor'],'a'*64 if bad_session else p['session'],o,Jsonb(a),n,exp,'a'*64 if bad_mac else mac)
    if deny:raise AssertionError('unexpected mixed result')
    return z
  except DBError as e:
   if deny is None:raise
   assert e.sqlstate==deny,(e.sqlstate,deny,str(e))
   return str(e)
  finally:trusted()
 def deny_raw(code,sql,*a):
  try:
   with db.transaction(force_rollback=True):one(sql,*a)
  except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
  else:raise AssertionError('unexpected raw success')
 a=data();p=issue(a);before=snap()
 call(p,a,bad_actor=True,deny='42501');call(p,a,bad_session=True,deny='42501');call(p,a,bad_mac=True,deny='42501');call(p,a,expired=True,deny='42501')
 forged=issue(a,wrong_review=True);call(forged,a,deny='42501')
 bad=deepcopy(a);bad['home']['confirmed']=False;call(issue(bad),bad,deny='42501')
 bad=deepcopy(a);bad['pickup']['reviewed_quote']['total_minor']+=1;call(issue(bad),bad,deny='55000')
 bad=deepcopy(a);bad['home']['reviewed_quote']['delivery_fee_minor']+=1;call(issue(bad),bad,deny='55000')
 bad=deepcopy(a);bad['home']['request_id']=bad['pickup']['request_id'];call(issue(bad),bad,deny='22023')
 with db.transaction(force_rollback=True):
  run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=false WHERE id=%s',contract)
  call(p,a,deny='42501')
 with db.transaction(force_rollback=True):
  run("UPDATE marketplace.city_commercial_home_address_reviews SET revoked_at=clock_timestamp() WHERE id=%s",addr)
  call(p,a,deny='55000')
 assert snap()==before
 # Deliberate SECOND canonical write failure AFTER first real pickup batch
 # and its stock hold exist. Trigger only inside this disposable savepoint;
 # proves the wrapper did not split into two independent transactions.
 with db.transaction(force_rollback=True):
  run("""CREATE FUNCTION gs_mixed_atomic_private.fixture_second_lane_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches b JOIN marketplace.city_commercial_pickup_batch_orders x ON x.batch_id=b.id JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=x.order_id JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id WHERE b.customer_profile_id=NEW.customer_profile_id AND h.released_at IS NULL AND h.consumed_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations h WHERE h.id=NEW.stock_reservation_id AND h.released_at IS NULL AND h.consumed_at IS NULL)
  THEN RAISE EXCEPTION 'fixture did not reach both actual reservations' USING ERRCODE='P0002'; END IF;
  RAISE EXCEPTION 'fixture second HOME provenance denied after actual pickup and both holds' USING ERRCODE='P0001';END $$""")
  run("CREATE TRIGGER mixed_fixture_fail_second BEFORE INSERT ON marketplace.city_commercial_home_checkout_orders FOR EACH ROW EXECUTE FUNCTION gs_mixed_atomic_private.fixture_second_lane_failure()")
  error=call(p,a,deny='P0001');assert 'fixture second HOME provenance denied' in error,error
  assert snap()==before
 print('PASS exact mixed second-line failure after actual first pickup + both holds, complete canonical row rollback')

 # Private current rich shell HTTP probe, separate nested rollback preserving
 # original native test. Data are genuine disposable canonical quote/order rows.
 with db.transaction(force_rollback=True):
  bs=snap();ba=data();approved={};submitted=None;original_session=None;canonical_receipt=None;quote_projection=None;quote_sig=None;writes=0;reads=0;process=None
  def canonical(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'))
  try:
   process=subprocess.Popen(['node',str(P/'browser-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
   def send(x):process.stdin.write(json.dumps(x,default=str,ensure_ascii=False)+'\n');process.stdin.flush()
   send({'owner':str(buyer),'other':str(other),'groupRequest':ba['groupRequest'],'pickup':{'scope':str(pick_scope),'slot':str(pickup_slot),'quantity':1},'home':{'scope':str(home_scope),'slot':str(home_slot),'quantity':1}})
   while True:
    line=process.stdout.readline();assert line,'browser process closed before mixed result'
    m=json.loads(line);kind=m['kind']
    if kind=='result':
     assert submitted is not None and canonical_receipt is not None and writes==1 and reads>=2 and m['submits']==1 and m['readSuccess']==True and m['foreignDenied']==True
     assert len(snap()['marketplace.orders'])==len(bs['marketplace.orders'])+2 and len(snap()['marketplace.stock_reservations'])==len(bs['marketplace.stock_reservations'])+2
     assert snap()['marketplace.payments']==bs['marketplace.payments'] and len(snap()['gs_mixed_atomic_private.groups'])==1
     break
    try:
     u=UUID(m['actor']);sid=m['sid'];assert u in (buyer,other) and isinstance(sid,str) and len(sid)==64 and all(x in 'abcdef0123456789' for x in sid)
     if kind=='admit':
      op=m['operation'];assert op in ('SUBMIT','READ') and (op!='SUBMIT' or u==buyer and submitted is None)
      approved[(u,sid)]=op;send({'value':True});continue
     if kind=='quote':
      assert approved.get((u,sid))=='SUBMIT' and u==buyer and submitted is None
      trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u))
      quote_projection=one('SELECT gs_mixed_bag_review.read_quote(%s,%s,1,%s,%s,%s,1)',pick_scope,pickup_slot,home_scope,home_slot,addr)
      actor(buyer);ba['pickup']['reviewed_quote']=one('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',pick_scope,pickup_slot)
      ba['home']['reviewed_quote']=one('SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',home_scope,home_slot,addr)
      trusted();quote_sig=digest(canonical(quote_projection));send({'value':quote_projection});continue
     if kind=='submit':
      assert approved.get((u,sid))=='SUBMIT' and u==buyer and submitted is None and quote_projection is not None
      x=m['args'];assert set(x)=={'groupRequest','reviewDigest','pickup','home','confirmed'} and x['groupRequest']==ba['groupRequest'] and x['reviewDigest']==quote_sig and x['confirmed'] is True
      for mode in ('pickup','home'):
       e=x[mode];assert set(e)=={'requestId','proofSha256','confirmed'} and e['confirmed'] is True and UUID(e['requestId']) and len(e['proofSha256'])==64
       ba[mode]['request_id']=e['requestId'];ba[mode]['proof_sha256']=e['proofSha256']
      assert ba['pickup']['request_id']!=ba['home']['request_id'] and ba['pickup']['proof_sha256']!=ba['home']['proof_sha256']
      writes+=1;original_session=sid;submitted=issue(ba,sid=sid);canonical_receipt=call(submitted,ba)
      assert canonical_receipt['totalMinor']==quote_projection['totalMinor']==6200 and canonical_receipt['pickupFeeMinor']==quote_projection['lines'][0]['feeMinor'] and canonical_receipt['homeFeeMinor']==quote_projection['lines'][1]['feeMinor']
      assert canonical_receipt['paymentInitiated'] is False;send({'value':canonical_receipt});continue
     if kind=='read':
      assert approved.get((u,sid))=='READ' and submitted is not None and sid!=original_session and m['groupRequest']==ba['groupRequest']
      pr=issue(ba,'READ',u=u,sid=sid);v=call(pr,{'groupRequest':ba['groupRequest']});reads+=1
      if u==buyer:assert v==canonical_receipt
      else:assert v=={'groupRequest':ba['groupRequest'],'status':'NO_MATCH','retryAllowed':False}
      send({'value':v});continue
     raise AssertionError('unapproved bridge operation')
    except DBError as e:send({'error':e.sqlstate})
   process.stdin.close();assert process.wait(timeout=15)==0
  finally:
   if process and process.poll() is None:process.terminate();process.wait(timeout=15)
  print('PASS actual closed-shell derivative local TLS typed mixed browser -> single canonical atomic submit -> lost acknowledgement -> fresh owner exact readback, foreign denied, no payment')
 assert snap()==before
 print('PASS actual joined mixed browser fixture full rollback before original native replay')
 # Actual success, exact replay and separate verified owner READ successor.
 before=snap();nonce=uuid4();r=call(p,a,nonce=nonce)
 assert r['mode']=='test' and r['status']=='TWO_CANONICAL_ORDERS_RECORDED' and r['totalMinor']==6200 and r['pickupMinor']==3000 and r['homeMinor']==3200
 assert r['paymentInitiated'] is False and r['separatePaymentsRequired'] is True and r['pickupOrderId']!=r['homeOrderId']
 after=snap();assert len(after['marketplace.orders'])==len(before['marketplace.orders'])+2
 assert len(after['marketplace.stock_reservations'])==len(before['marketplace.stock_reservations'])+2
 assert len(after['marketplace.city_commercial_pickup_batches'])==len(before['marketplace.city_commercial_pickup_batches'])+1
 assert len(after['marketplace.payments'])==len(before['marketplace.payments'])==0
 assert len(after['gs_mixed_atomic_private.groups'])==1
 call(p,a,nonce=nonce,deny='42501');assert call(p,a)==r;assert snap()==after
 bad=deepcopy(a);bad['home']['proof_sha256']=digest('changed');call(issue(bad),bad,deny='22023');assert snap()==after
 read={'groupRequest':a['groupRequest']};pr=issue(a,'READ');assert pr['session']!=p['session'];assert call(pr,read)==r
 call(pr,a,op='SUBMIT',deny='42501')
 assert call(issue(a,'READ',u=other),read)=={'groupRequest':a['groupRequest'],'status':'NO_MATCH','retryAllowed':False}
 run('INSERT INTO gs_mixed_atomic_private.revocations VALUES(%s)',p['id']);call(p,a,deny='42501');assert call(pr,read)==r
 assert snap()==after
 # Separate actual seller acceptance, no charge or capture route.
 po,ho=map(UUID,[r['pickupOrderId'],r['homeOrderId']])
 ps=one("SELECT m.user_id FROM marketplace.orders o JOIN marketplace.organisation_members m ON m.organisation_id=o.seller_organisation_id WHERE o.id=%s AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') AND m.membership_status='ACTIVE' ORDER BY m.user_id LIMIT 1",po)
 hs=one("SELECT m.user_id FROM marketplace.orders o JOIN marketplace.organisation_members m ON m.organisation_id=o.seller_organisation_id WHERE o.id=%s AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') AND m.membership_status='ACTIVE' ORDER BY m.user_id LIMIT 1",ho)
 assert ps!=hs
 accept_p='SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)';accept_h='SELECT marketplace.accept_city_commercial_home_order(%s,%s,true)'
 actor(buyer);deny_raw('42501',accept_p,po,uuid4());deny_raw('42501',accept_h,ho,uuid4())
 actor(ps);assert one(accept_p,po,uuid4())==po;deny_raw('42501',accept_h,ho,uuid4())
 trusted();assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',ho)=='ORDER_CREATED'
 actor(hs);assert one(accept_h,ho,uuid4())==ho;deny_raw('42501',accept_p,po,uuid4());trusted()
 assert one("SELECT count(*) FROM marketplace.orders WHERE id IN(%s,%s) AND order_status='SELLER_ACCEPTED'",po,ho)==2
 assert one('SELECT count(*) FROM marketplace.payments WHERE order_id IN(%s,%s)',po,ho)==0
 assert call(pr,read)==r
 print('PASS actual signed mixed atomic two canonical orders+holds, exact replay/read successor/foreign denial/nonce/revoke; two independent seller accepts, zero payment; total6200')
 actor(buyer)
# Exact existing canonical fixture prefix, no downstream payment operations.
name='gramsetu_city_commercial_home_checkout_test';p=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(p,'0f7538076adf6554b99b383bab911aa64ca49909462b2682578efcde53523a42')
marker="trusted();run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=true WHERE id=%s',contract)"
assert s.count(marker)==1;s=s[:s.index(marker)+len(marker)]+"\n    exercise_atomic(db,f,contract,q)\n"
m=types.ModuleType(name);m.__file__=str(p);m.__dict__.update(exercise_atomic=exercise_atomic);exec(compile(s,'exact-reviewed-home-contract-prefix-mixed-atomic','exec'),m.__dict__);sys.modules[name]=m
name='gramsetu_city_commercial_home_quote_test';p=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(p,'c393d4e22c45ee159f81c349ef7f600988b49ce4c9e345bfcb29712fda421403')
marker="        exercise_city_commercial_home_checkout(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f['lot']))"
assert s.count(marker)==1;s=s[:s.index(marker)]+marker.replace("lot=f['lot']","lot=f['lot'],pickup_scope=f['retail_offer']")+"\n"
m=types.ModuleType(name);m.__file__=str(p);exec(compile(s,'exact-reviewed-home-mixed-context','exec'),m.__dict__);sys.modules[name]=m
p=P.parent/'increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py'
s=pinned(p,'d7959dbafdd74514444c456541b5925aa1609f33de37f0b144c5173aa1f0f13f')
marker='        secrets_by_order={}'
assert s.count(marker)==1;s=s[:s.index(marker)]+"        print('PASS combined mixed order fixture nested rollback; original downstream unrelated payment fixture not executed')\n"
ns={};exec(compile(s,'exact-reviewed-franchise-mixed-atomic-prefix','exec'),ns)
db=DB()
try:
 ns['exercise_city_commercial_franchise_owned_retail'](db)
 for t in ('marketplace.orders','marketplace.stock_reservations','marketplace.payments','marketplace.fulfilment_slot_holds','gs_mixed_atomic_private.groups','gs_mixed_atomic_private.profile','gs_mixed_atomic_private.used_nonce'):
  assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0,t
 print('PASS mixed atomic full disposable rollback')
finally:db.close()
