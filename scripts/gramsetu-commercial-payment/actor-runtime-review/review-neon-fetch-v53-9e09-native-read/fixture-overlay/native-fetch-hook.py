"""Exact signed 0231 disposable fixture with ONLY owner-list stage replaced.
All other canonical stages untouched; native bridge accepts fixed read only.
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
def fetch_owner_read(user,args):
 admin();reset_proof()
 assert user==buyer and args=={'p_limit':20}
 lane='gs_live_customer_rpc'
 order=val("SELECT o.id FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE b.user_id=%s",user)
 before=tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('orders','payments','stock_reservations','inventory_movements','commercial_capture_journal','commercial_refund_journal'))
 proc=subprocess.Popen(['node',os.environ['GS_FETCH_NATIVE_DRIVER']],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
 def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
 send(dict(profile=profile,profileSha=profile_sha,actor=str(user),other=str(ids['other_user']),order=str(order),keys={'customer':live_keys[lane].hex(),'seller':live_keys['gs_live_seller_rpc'].hex()}))
 started=False;opened=0;committed=0;rolled=0;readQueries=0
 allowed={'SELECT gramsetu_actor_runtime.challenge() AS value':0,'SELECT gramsetu_actor_runtime.bind_actor($1::uuid,$2::text,$3::text,$4::text,$5::uuid,$6::text,$7::bigint,$8::text) AS value':8,'SELECT gramsetu_actor_runtime.list_my_city_commercial_orders($1::integer) AS value':1,'SELECT gramsetu_actor_runtime.confirm_actor() AS value':0}
 settings=["SET LOCAL statement_timeout = '4000ms'","SET LOCAL lock_timeout = '1500ms'","SET LOCAL idle_in_transaction_session_timeout = '5000ms'"]
 try:
  while True:
   r=json.loads(proc.stdout.readline());kind=r['kind']
   if kind=='sql':
    sql=r['sql'];a=r['args'];assert isinstance(a,list)
    if sql=='BEGIN':
     assert not started and not a
     admin();reset_proof();db.execute('SAVEPOINT exact_native_fetch_read');db.execute('SET SESSION AUTHORIZATION '+lane);started=True;opened+=1
     assert val('SELECT session_user')==lane and val('SELECT current_user')==lane
     assert val("SELECT count(*) FROM pg_class q JOIN pg_namespace n ON n.oid=q.relnamespace WHERE n.nspname IN ('marketplace','gramsetu_test_private','gramsetu_actor_private') AND q.relkind IN ('r','p','v','m') AND has_schema_privilege(session_user,n.oid,'USAGE') AND has_table_privilege(session_user,q.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')")==0
     # Exact callable SQL role surface verified independently from restricted role.
     sigs=sorted(db.execute("SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(session_user,n.oid,'USAGE') AND has_function_privilege(session_user,p.oid,'EXECUTE')").rows)
     got=[x[0].replace(', ',',') for x in sigs];assert hashlib.sha256(json.dumps(got,separators=(',',':')).encode()).hexdigest()==profile['lanes'][lane]['allowlist_sha256']
     send({'value':None});continue
    assert started
    if sql=='COMMIT':
     assert not a;admin();db.execute('RELEASE SAVEPOINT exact_native_fetch_read');reset_proof();started=False;committed+=1;send({'value':None});continue
    if sql in settings:
     assert not a;db.execute(sql);send({'value':None});continue
    assert sql in allowed and len(a)==allowed[sql]
    if '.list_my_city_commercial_orders(' in sql:assert a==[20];readQueries+=1
    try: send({'value':db.execute(sql,a).fetchone()[0]})
    except DBError as e:send({'error':e.sqlstate})
   elif kind=='dispose':
    if started:
     db.execute('ROLLBACK TO SAVEPOINT exact_native_fetch_read');db.execute('RELEASE SAVEPOINT exact_native_fetch_read');admin();reset_proof();started=False;rolled+=1
    send({'value':None})
   elif kind=='result':
    assert not started and (opened,committed,rolled,readQueries)==(3,2,1,3)
    assert r['opens']==opened and r['disposed']==opened and isinstance(r['value'],list) and len(r['value'])==1 and r['value'][0]['order_id']==str(order)
    rows=r['value'];break
   else:raise AssertionError('native fetch driver failed')
 finally:
  proc.stdin.close();assert proc.wait(timeout=10)==0
  if started:db.execute('ROLLBACK TO SAVEPOINT exact_native_fetch_read');db.execute('RELEASE SAVEPOINT exact_native_fetch_read')
  admin();reset_proof()
 assert tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('orders','payments','stock_reservations','inventory_movements','commercial_capture_journal','commercial_refund_journal'))==before
 print('PASS exact 9e09 native Fetch owner and other scoped SQL; three restricted role reads, two commits and one session-rotation rollback; commerce before/after counts identical',file=sys.stderr,flush=True)
 return rows
'''
needle='def reset():';assert s.count(needle)==1;s=s.replace(needle,hook+'\n'+needle)
needle="elif stage['lane']=='core':v=actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])"
assert s.count(needle)==1
s=s.replace(needle,"elif stage['lane']=='core':v=fetch_owner_read(user,stage['args']) if stage['name']=='list_my_city_commercial_orders' and user==buyer else actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])")
s=s.replace("print('LOCAL_0231_DIAGNOSTIC',type(e).__name__,str(e),file=sys.stderr,flush=True)","print('LOCAL_NATIVE_FETCH_DIAGNOSTIC',type(e).__name__,file=sys.stderr,flush=True);__import__('traceback').print_tb(e.__traceback__,file=sys.stderr)")
ns={'__file__':str(S),'__name__':'__main__'}
exec(compile(s,'exact-0231-native-fetch-owner-read','exec'),ns)
