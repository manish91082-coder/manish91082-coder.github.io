"""Exact 0231 fixture: nested multi-order canonical request recovery proof.
No prior migration, role, driver or source changed. All provisional rows rolled back.
"""
import os,sys,json,hashlib,pathlib,subprocess
P=pathlib.Path(__file__).resolve().parent
S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
sys.path.insert(0,str(S.parent.parent))
s=b.decode()
assert s.count('7b8e179e8fdbce47b08e1633dc6b1db4e3424154')==1
s=s.replace('7b8e179e8fdbce47b08e1633dc6b1db4e3424154','9e09d43b3932da65853ca69e2947e06b1b4fbe9f')
needle='lane_actor={A:[buyer,applicant,outsider]';assert s.count(needle)==1
s=s.replace(needle,"lane_actor={'gs_test_pickup_request_read':[buyer,ids['other_user']],A:[buyer,applicant,outsider]")
needle='all_keys={**ops_keys,**live_keys,';assert s.count(needle)==1
s=s.replace(needle,"request_read_key=secrets.token_bytes(32)\n all_keys={'gs_test_pickup_request_read':request_read_key,**ops_keys,**live_keys,")
hook=r'''
def fetch_recovery_branch(user,args):
 admin();reset_proof();assert user==buyer
 lane='gs_test_pickup_request_read';core='gs_live_customer_rpc';other=ids['other_user']
 tracked=('orders','payments','stock_reservations','inventory_movements','commercial_capture_journal','commercial_refund_journal','city_commercial_checkout_orders','assisted_pickup_plans')
 def snap():return (tuple(val('SELECT count(*) FROM marketplace.'+t) for t in tracked),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot))
 before=snap()
 orderA,reqA=db.execute('SELECT o.id,c.request_id FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE b.user_id=%s AND c.offer_scope_id=%s',user,scope).fetchone()
 db.execute('SAVEPOINT exact_recovery_branch')
 proc=None;started=False
 try:
  def cancel(who,order):
   result=actor_rpc(who,core,'request_my_city_commercial_cancel',dict(p_order=order,p_request=uuid4(),p_reason='OTHER',p_confirmed=True));assert result=='CANCELLED'
  def submit(who,rid):
   q=actor_rpc(who,core,'read_my_city_commercial_pickup_quote',dict(p_scope=scope,p_slot=slot,p_quantity=1));assert q['total_minor']==3000
   return UUID(str(actor_rpc(who,core,'submit_my_city_commercial_pickup',dict(p_request_id=rid,p_scope=scope,p_slot=slot,p_quantity=1,p_reviewed_quote=q,p_proof_sha256=digest('local recovery '+str(uuid4())),p_confirmed=True))))
  # These separate real canonical fixture creations are not recovery retries.
  cancel(user,orderA);reqB=uuid4();orderB=submit(user,reqB);cancel(user,orderB)
  orderC=submit(other,reqA);cancel(other,orderC);reqD=uuid4();orderD=submit(other,reqD)
  assert len({orderA,orderB,orderC,orderD})==4
  assert val('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE request_id=%s',reqA)==2
  assert val('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE offer_scope_id=%s',scope)==4
  assert val("SELECT count(*) FROM marketplace.orders WHERE id IN (%s,%s,%s) AND order_status='CANCELLED'",orderA,orderB,orderC)==3
  assert val("SELECT order_status FROM marketplace.orders WHERE id=%s",orderD)=='ORDER_CREATED'
  branch=snap()
  ownerSession='recovery-owner-'+str(uuid4());otherSession='recovery-other-'+str(uuid4());missing,badMac,expiredAdmission=uuid4(),uuid4(),uuid4()
  db.execute("INSERT INTO gramsetu_request_read_private.keys VALUES(%s,decode(%s,'hex'))",profile_id,request_read_key.hex())
  def admit(actor,session,request,bad=False,expired=False):
   sid=digest(session);expiry=int(time.time())+(-1 if expired else 600)
   msg='|'.join(['GS-TEST-PICKUP-REQUEST-ADMISSION-v1',profile_sha,str(actor),sid,str(request),str(expiry)])
   mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in auth_keys]
   if bad:mac[0]='0'*64
   db.execute('INSERT INTO gramsetu_request_read_private.admissions VALUES(%s,%s,%s,%s,%s,%s,%s)',profile_id,actor,sid,request,expiry,*mac)
  for request in (reqA,reqB,reqD,missing):admit(user,ownerSession,request)
  for request in (reqA,reqB,reqD):admit(other,otherSession,request)
  admit(user,ownerSession,badMac,bad=True);admit(user,ownerSession,expiredAdmission,expired=True)
  proc=subprocess.Popen(['node',os.environ['GS_FETCH_NATIVE_DRIVER']],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
  send(dict(profile=profile,profileSha=profile_sha,owner=str(user),other=str(other),outsider=str(outsider),ownerSession=ownerSession,otherSession=otherSession,key=request_read_key.hex(),reqA=str(reqA),reqB=str(reqB),reqD=str(reqD),orderA=str(orderA),orderB=str(orderB),orderC=str(orderC),orderD=str(orderD),missing=str(missing),badMac=str(badMac),expiredAdmission=str(expiredAdmission)))
  opened=0;committed=0;rolled=0;queried=0
  allowed={'SELECT gramsetu_request_read_runtime.challenge() AS value':0,'SELECT gramsetu_request_read_runtime.read_scoped($1::uuid,$2::text,$3::uuid,$4::bigint,$5::text) AS value':5}
  settings=["SET LOCAL statement_timeout = '4000ms'","SET LOCAL lock_timeout = '1500ms'","SET LOCAL idle_in_transaction_session_timeout = '5000ms'"]
  while True:
   r=json.loads(proc.stdout.readline());kind=r['kind']
   if kind=='sql':
    sql=r['sql'];a=r['args'];assert isinstance(a,list)
    if sql=='BEGIN':
     assert not started and not a;admin();db.execute('SAVEPOINT exact_recovery_read');db.execute('SET SESSION AUTHORIZATION '+lane);started=True;opened+=1
     assert val('SELECT session_user')==lane and val('SELECT current_user')==lane
     assert val("SELECT count(*) FROM pg_class q JOIN pg_namespace n ON n.oid=q.relnamespace WHERE n.nspname IN ('marketplace','gramsetu_test_private','gramsetu_request_read_private') AND q.relkind IN ('r','p','v','m') AND has_schema_privilege(session_user,n.oid,'USAGE') AND has_table_privilege(session_user,q.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')")==0
     sigs=sorted(db.execute("SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(session_user,n.oid,'USAGE') AND has_function_privilege(session_user,p.oid,'EXECUTE')").rows)
     got=[x[0].replace(', ',',') for x in sigs];assert hashlib.sha256(json.dumps(got,separators=(',',':')).encode()).hexdigest()==profile['lanes'][lane]['allowlist_sha256']
     send({'value':None});continue
    assert started
    if sql=='COMMIT':
     assert not a;admin();db.execute('RELEASE SAVEPOINT exact_recovery_read');started=False;committed+=1;send({'value':None});continue
    if sql in settings:assert not a;db.execute(sql);send({'value':None});continue
    assert sql in allowed and len(a)==allowed[sql]
    if '.read_scoped(' in sql:queried+=1
    try:send({'value':db.execute(sql,a).fetchone()[0]})
    except DBError as e:send({'error':e.sqlstate})
   elif kind=='dispose':
    if started:db.execute('ROLLBACK TO SAVEPOINT exact_recovery_read');db.execute('RELEASE SAVEPOINT exact_recovery_read');admin();started=False;rolled+=1
    send({'value':None})
   elif kind=='revoke':
    assert not started;admin();db.execute('INSERT INTO gramsetu_request_read_private.revocations(profile_id,actor_id,session_sha,request_id) VALUES(%s,%s,%s,%s)',profile_id,user,digest(ownerSession),reqA);send({'ready':True})
   elif kind=='result':
    assert not started and (opened,committed,rolled,queried)==(13,8,5,13) and r['opens']==opened and r['disposes']==opened;break
   else:raise AssertionError('native recovery driver failed')
  proc.stdin.close();assert proc.wait(timeout=10)==0;proc=None;admin();assert snap()==branch
  print('PASS 4 actual canonical orders (same request ID across two buyers), 8 scoped read commits +5 denials/rollback, exact owner and no mutation during recovery',file=sys.stderr,flush=True)
 finally:
  if proc:
   proc.stdin.close()
   if proc.poll() is None:proc.terminate();proc.wait(timeout=10)
  if started:db.execute('ROLLBACK TO SAVEPOINT exact_recovery_read');db.execute('RELEASE SAVEPOINT exact_recovery_read')
  db.execute('ROLLBACK TO SAVEPOINT exact_recovery_branch');db.execute('RELEASE SAVEPOINT exact_recovery_branch');admin();reset_proof()
 assert snap()==before and val('SELECT order_status FROM marketplace.orders WHERE id=%s',orderA)=='ORDER_CREATED'
 print('PASS recovery branch rollback restores original order/stock/slot/ledger; unchanged original fixture continues',file=sys.stderr,flush=True)
 return actor_rpc(user,core,'list_my_city_commercial_orders',args)
'''
needle='def reset():';assert s.count(needle)==1;s=s.replace(needle,hook+'\n'+needle)
needle="elif stage['lane']=='core':v=actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])";assert s.count(needle)==1
s=s.replace(needle,"elif stage['lane']=='core':v=fetch_recovery_branch(user,stage['args']) if stage['name']=='list_my_city_commercial_orders' and user==buyer else actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])")
s=s.replace("print('LOCAL_0231_DIAGNOSTIC',type(e).__name__,str(e),file=sys.stderr,flush=True)","print('LOCAL_NATIVE_RECOVERY_DIAGNOSTIC',type(e).__name__,file=sys.stderr,flush=True);__import__('traceback').print_tb(e.__traceback__,file=sys.stderr)")
ns={'__file__':str(S),'__name__':'__main__'}
exec(compile(s,'exact-0231-native-request-recovery','exec'),ns)
