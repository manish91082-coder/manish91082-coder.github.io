"""Exact signed 0231 disposable fixture with ONLY buyer submit stage replaced.
Prior native Fetch read proof is untouched. No caller-selected raw SQL.
"""
import os,sys,json,hashlib,pathlib,subprocess
P=pathlib.Path(__file__).resolve().parent
S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
sys.path.insert(0,str(S.parent.parent))
s=b.decode()
assert s.count('7b8e179e8fdbce47b08e1633dc6b1db4e3424154')==1
s=s.replace('7b8e179e8fdbce47b08e1633dc6b1db4e3424154','9e09d43b3932da65853ca69e2947e06b1b4fbe9f')
hook=r'''
def fetch_buyer_submit(user,args):
 admin();reset_proof()
 assert user==buyer and args['p_confirmed'] is True and args['p_quantity']==1
 lane='gs_live_customer_rpc'
 tables=('orders','payments','stock_reservations','inventory_movements','commercial_capture_journal','commercial_refund_journal','city_commercial_checkout_orders','assisted_pickup_plans')
 def snap():
  return (tuple(val('SELECT count(*) FROM marketplace.'+t) for t in tables),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot))
 before=snap()
 proc=subprocess.Popen(['node',os.environ['GS_FETCH_NATIVE_DRIVER']],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
 def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
 send(dict(profile=profile,profileSha=profile_sha,actor=str(user),other=str(ids['other_user']),args=args,keys={'customer':live_keys[lane].hex(),'seller':live_keys['gs_live_seller_rpc'].hex()}))
 started=False;opened=0;committed=0;rolled=0;lost=0;probe=False;probe_done=False;quoteQueries=0;submitQueries=0;readQueries=0
 allowed={'SELECT gramsetu_actor_runtime.challenge() AS value':0,'SELECT gramsetu_actor_runtime.bind_actor($1::uuid,$2::text,$3::text,$4::text,$5::uuid,$6::text,$7::bigint,$8::text) AS value':8,'SELECT gramsetu_actor_runtime.list_my_city_commercial_orders($1::integer) AS value':1,'SELECT gramsetu_actor_runtime.read_my_city_commercial_pickup_quote($1::uuid,$2::uuid,$3::integer) AS value':3,'SELECT gramsetu_actor_runtime.submit_my_city_commercial_pickup($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::jsonb,$6::text,$7::boolean) AS value':7,'SELECT gramsetu_actor_runtime.confirm_actor() AS value':0}
 settings=["SET LOCAL statement_timeout = '4000ms'","SET LOCAL lock_timeout = '1500ms'","SET LOCAL idle_in_transaction_session_timeout = '5000ms'"]
 try:
  while True:
   r=json.loads(proc.stdout.readline());kind=r['kind']
   if kind=='sql':
    sql=r['sql'];a=r['args'];assert isinstance(a,list)
    if sql=='BEGIN':
     assert not started and not a
     admin();reset_proof();db.execute('SAVEPOINT exact_native_fetch_write');db.execute('SET SESSION AUTHORIZATION '+lane);started=True;opened+=1
     assert val('SELECT session_user')==lane and val('SELECT current_user')==lane
     assert val("SELECT count(*) FROM pg_class q JOIN pg_namespace n ON n.oid=q.relnamespace WHERE n.nspname IN ('marketplace','gramsetu_test_private','gramsetu_actor_private') AND q.relkind IN ('r','p','v','m') AND has_schema_privilege(session_user,n.oid,'USAGE') AND has_table_privilege(session_user,q.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')")==0
     sigs=sorted(db.execute("SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(session_user,n.oid,'USAGE') AND has_function_privilege(session_user,p.oid,'EXECUTE')").rows)
     got=[x[0].replace(', ',',') for x in sigs];assert hashlib.sha256(json.dumps(got,separators=(',',':')).encode()).hexdigest()==profile['lanes'][lane]['allowlist_sha256']
     send({'value':None});continue
    assert started
    if sql=='COMMIT':
     assert not a;admin();db.execute('RELEASE SAVEPOINT exact_native_fetch_write');reset_proof();started=False;committed+=1
     if r.get('dropAck'):
      assert probe and lost==0;lost+=1;send({'error':'08006'})
     else:send({'value':None})
     continue
    if sql in settings:
     assert not a;db.execute(sql);send({'value':None});continue
    assert sql in allowed and len(a)==allowed[sql]
    if '.list_my_city_commercial_orders(' in sql:assert a==[20];readQueries+=1
    if '.read_my_city_commercial_pickup_quote(' in sql:assert a==[str(args['p_scope']),str(args['p_slot']),1];quoteQueries+=1
    if '.submit_my_city_commercial_pickup(' in sql:
     assert a[:4]==[str(args['p_request_id']),str(args['p_scope']),str(args['p_slot']),1] and a[5:]==[args['p_proof_sha256'],True];submitQueries+=1
    try: send({'value':db.execute(sql,a).fetchone()[0]})
    except DBError as e:send({'error':e.sqlstate})
   elif kind=='dispose':
    if started:
     db.execute('ROLLBACK TO SAVEPOINT exact_native_fetch_write');db.execute('RELEASE SAVEPOINT exact_native_fetch_write');admin();reset_proof();started=False;rolled+=1
    send({'value':None})
   elif kind=='probe_start':
    assert not started and not probe and not probe_done and snap()==before and rolled==2
    db.execute('SAVEPOINT exact_native_fetch_unknown_probe');probe=True;send({'ready':True})
   elif kind=='probe_rollback':
    assert probe and not started and lost==1
    assert val('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',UUID(r['order']))==1
    after=snap();assert after[0][0]==before[0][0]+1 and after[0][2]==before[0][2]+1 and after[1]==before[1]-1 and after[2]==before[2]-1
    db.execute('ROLLBACK TO SAVEPOINT exact_native_fetch_unknown_probe');db.execute('RELEASE SAVEPOINT exact_native_fetch_unknown_probe');admin();reset_proof();probe=False;probe_done=True
    assert snap()==before;send({'ready':True})
   elif kind=='result':
    assert not started and not probe and probe_done and lost==1 and (opened,committed,rolled,quoteQueries,submitQueries,readQueries)==(10,8,2,1,5,4)
    assert r['opens']==opened and r['disposed']==opened and isinstance(r['value'],str)
    order=r['value'];break
   else:raise AssertionError('native fetch driver failed')
 finally:
  proc.stdin.close();assert proc.wait(timeout=10)==0
  if started:db.execute('ROLLBACK TO SAVEPOINT exact_native_fetch_write');db.execute('RELEASE SAVEPOINT exact_native_fetch_write')
  if probe:db.execute('ROLLBACK TO SAVEPOINT exact_native_fetch_unknown_probe');db.execute('RELEASE SAVEPOINT exact_native_fetch_unknown_probe')
  admin();reset_proof()
 after=snap();assert after[0][0]==before[0][0]+1 and after[0][2]==before[0][2]+1 and after[0][6]==before[0][6]+1 and after[0][7]==before[0][7]+1 and after[1]==before[1]-1 and after[2]==before[2]-1
 assert after[0][1]==before[0][1] and after[0][4:6]==before[0][4:6]
 assert val('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s AND request_id=%s',UUID(order),args['p_request_id'])==1
 print('PASS exact 9e09 native Fetch confirmed quote/order once and known-result replay, distinct UNKNOWN readback probe rolled back; role and row/stock/slot/payment invariants',file=sys.stderr,flush=True)
 return order
'''
needle='def reset():';assert s.count(needle)==1;s=s.replace(needle,hook+'\n'+needle)
needle="elif stage['lane']=='core':v=actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])"
assert s.count(needle)==1
s=s.replace(needle,"elif stage['lane']=='core':v=fetch_buyer_submit(user,stage['args']) if stage['name']=='submit_my_city_commercial_pickup' and user==buyer else actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])")
s=s.replace("print('LOCAL_0231_DIAGNOSTIC',type(e).__name__,str(e),file=sys.stderr,flush=True)","print('LOCAL_NATIVE_FETCH_DIAGNOSTIC',type(e).__name__,file=sys.stderr,flush=True);__import__('traceback').print_tb(e.__traceback__,file=sys.stderr)")
ns={'__file__':str(S),'__name__':'__main__'}
exec(compile(s,'exact-0231-native-fetch-buyer-write','exec'),ns)
