"""Detached exact 0231 signed synthetic fixture with nested V58 browser probe.
No production grants or changes. All state rolled back."""
import os,sys,json,hashlib,pathlib,subprocess
P=pathlib.Path(__file__).resolve().parent
S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
sys.path.insert(0,str(S.parent.parent))
s=b.decode()
assert s.count('7b8e179e8fdbce47b08e1633dc6b1db4e3424154')==1
s=s.replace('7b8e179e8fdbce47b08e1633dc6b1db4e3424154','6eb3f10a0b12686c86c6b6815a8db04aa4592bb6')
needle='lane_actor={A:[buyer,applicant,outsider]';assert s.count(needle)==1
s=s.replace(needle,"lane_actor={'gs_test_pickup_request_read':[buyer,ids['other_user']],A:[buyer,applicant,outsider]")
needle='all_keys={**ops_keys,**live_keys,';assert s.count(needle)==1
s=s.replace(needle,"request_read_key=secrets.token_bytes(32)\n all_keys={'gs_test_pickup_request_read':request_read_key,**ops_keys,**live_keys,")
hook=r'''
def rich_unknown_probe(user,original_args):
 admin();reset_proof();assert user==buyer
 core='gs_live_customer_rpc';readlane='gs_test_pickup_request_read';other=ids['other_user'];supplier=applicant
 tracked=('orders','payments','stock_reservations','inventory_movements','commercial_capture_journal','commercial_refund_journal','commercial_payment_intents','city_commercial_checkout_orders','assisted_pickup_plans')
 def snap():return (tuple(val('SELECT count(*) FROM marketplace.'+t) for t in tracked),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot))
 before=snap();db.execute('SAVEPOINT rich_unknown_probe')
 proc=None;started=False;order=None;request=None;submit_count=0;status_count=0;capture_count=0;reads=0;claims=0
 def safe_session(a):assert isinstance(a,str) and len(a)==64 and all(c in '0123456789abcdef' for c in a);return a
 def who(r):x=UUID(r['actor']);assert x in (user,other);return x
 def exact(v,k):assert set(v)==set(k)
 def idsame(x,y):assert UUID(str(x))==y
 def ts(r,l):return val('SELECT count(*) FROM marketplace.'+l+' WHERE order_id=%s',r)
 try:
  db.execute("INSERT INTO gramsetu_request_read_private.keys VALUES(%s,decode(%s,'hex'))",profile_id,request_read_key.hex())
  # Display-only suggestions are actual verified fixture data: publicly callable
  # catalogue read and the exact already reviewed quote slot. No new signed
  # customer slot-list grant is added by this detached browser harness.
  offers=val("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)")
  offers=[{**x,'mode':'test'} for x in offers if x['id']==str(scope)];assert len(offers)==1
  proc=subprocess.Popen(['node',os.environ['GS_RICH_NATIVE_DRIVER']],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
  send(dict(profile=profile,profileSha=profile_sha,owner=str(user),other=str(other),scope=str(scope),slot=str(slot),offer=offers[0],quote=original_args['p_reviewed_quote'],account=account,recoveryKey=request_read_key.hex()))
  readAllowed={'SELECT gramsetu_request_read_runtime.challenge() AS value':0,'SELECT gramsetu_request_read_runtime.read_scoped($1::uuid,$2::text,$3::uuid,$4::bigint,$5::text) AS value':5}
  settings=["SET LOCAL statement_timeout = '4000ms'","SET LOCAL lock_timeout = '1500ms'","SET LOCAL idle_in_transaction_session_timeout = '5000ms'"]
  paymentAllowed={
   'SELECT gramsetu_payment_runtime.authorize($1::text,$2::text,$3::text) AS value':3,
   'SELECT gramsetu_payment_runtime.claim_intent($1::uuid,$2::uuid,$3::text,$4::text) AS value':4,
   'SELECT gramsetu_payment_runtime.complete_intent($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::text,$7::text) AS value':7,
   'SELECT gramsetu_payment_runtime.mark_ambiguous($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value':5,
   'SELECT gramsetu_payment_runtime.buyer_status($1::uuid,$2::uuid,$3::text,$4::text) AS value':4}
  while True:
   line=proc.stdout.readline();assert line,'browser fixture child closed without result';r=json.loads(line);kind=r['kind']
   try:
    if kind=='core':
     assert not started;name=r['name'];a=r['args'];actor=who(r);sid=safe_session(r['sid'])
     if name=='read_my_city_commercial_pickup_quote':
      exact(a,['p_scope','p_slot','p_quantity']);idsame(a['p_scope'],scope);idsame(a['p_slot'],slot);assert a['p_quantity']==1
     elif name=='submit_my_city_commercial_pickup':
      exact(a,original_args.keys());idsame(a['p_scope'],scope);idsame(a['p_slot'],slot);assert actor==user and submit_count==0 and a['p_quantity']==1 and a['p_confirmed'] is True and a['p_reviewed_quote']==original_args['p_reviewed_quote'] and len(a['p_proof_sha256'])==64
      request=UUID(a['p_request_id']);submit_count+=1
     elif name=='list_my_city_commercial_orders':assert a=={'p_limit':20}
     else:raise AssertionError('non-typed core operation')
     v=actor_rpc(actor,core,name,a,session_sha=sid)
     if name=='submit_my_city_commercial_pickup':
      order=UUID(str(v));assert ts(order,'city_commercial_checkout_orders')==1 and snap()[1:]==(before[1]-1,before[2]-1)
     send({'value':v})
    elif kind=='admit':
     # Only controlled synthetic reviewer harness supplies explicit independent
     # exact request+fresh actor session admission (never a browser API).
     assert not started and request is not None;actor=who(r);sid=safe_session(r['sid']);rid=UUID(r['request']);assert rid==request
     expiry=int(time.time())+180;msg='|'.join(['GS-TEST-PICKUP-REQUEST-ADMISSION-v1',profile_sha,str(actor),sid,str(rid),str(expiry)])
     mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in auth_keys]
     db.execute('INSERT INTO gramsetu_request_read_private.admissions VALUES(%s,%s,%s,%s,%s,%s,%s)',profile_id,actor,sid,rid,expiry,*mac);send({'value':True})
    elif kind=='recovery-sql':
     sql=r['sql'];a=r['args'];assert isinstance(a,list)
     if sql=='BEGIN':
      assert not started and not a;admin();db.execute('SAVEPOINT rich_unknown_recovery');db.execute('SET SESSION AUTHORIZATION '+readlane);started=True;send({'value':None});continue
     assert started
     if sql=='COMMIT':assert not a;admin();db.execute('RELEASE SAVEPOINT rich_unknown_recovery');started=False;send({'value':None});continue
     if sql in settings:assert not a;db.execute(sql);send({'value':None});continue
     assert sql in readAllowed and len(a)==readAllowed[sql]
     if '.read_scoped(' in sql:reads+=1
     send({'value':db.execute(sql,a).fetchone()[0]})
    elif kind=='recovery-dispose':
     if started:db.execute('ROLLBACK TO SAVEPOINT rich_unknown_recovery');db.execute('RELEASE SAVEPOINT rich_unknown_recovery');admin();started=False
     send({'value':None})
    elif kind=='accept':
     assert not started and order is not None and submit_count==1;idsame(r['order'],order)
     v=actor_rpc(supplier,'gs_live_seller_rpc','accept_city_commercial_pickup_order',dict(p_order_id=order,p_request_id=uuid4(),p_confirmed=True));send({'value':v})
    elif kind=='payment-proof':
     assert not started and order is not None;actor=who(r);sid=safe_session(r['sid']);idsame(r['order'],order);op=r['op'];assert op in ('START','STATUS')
     try:v=payment_proof(actor,order,op,sid,expect_denied=actor!=user)
     except DBError:v=None
     send({'value':v})
    elif kind=='payment-sql':
     assert not started and order is not None;sql=r['sql'];a=r['args'];assert sql in paymentAllowed and len(a)==paymentAllowed[sql]
     if '.authorize(' in sql:assert a[:2]==[account,'test'] and a[2]=='START'
     elif '.claim_intent(' in sql:assert a==[str(user),str(order),account,'test'] and claims==0;claims+=1
     elif '.complete_intent(' in sql or '.mark_ambiguous(' in sql:
      idsame(a[0],val('SELECT payment_id FROM marketplace.commercial_payment_intents WHERE order_id=%s',order));assert a[2:4]==[account,'test']
     elif '.buyer_status(' in sql:assert a[0] in (str(user),str(other)) and a[1:]==[str(order),account,'test'];status_count+=1
     send({'value':worker('gramsetu_commercial_payment_runtime',sql,*a)})
    elif kind=='capture':
     assert claims==1 and capture_count==0 and not started;idsame(r['order'],order)
     pay=val('SELECT payment_id FROM marketplace.commercial_payment_intents WHERE order_id=%s',order);po=val('SELECT provider_order_id FROM marketplace.commercial_payment_intents WHERE order_id=%s',order)
     assert po=='order_LOCALV58QA';ev={'providerPaymentId':'pay_LOCALV58QA','providerOrderId':po,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
     v=worker('gramsetu_commercial_payment_runtime','SELECT gramsetu_payment_runtime.record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('local private synthetic capture V58'),pay,order,Jsonb(ev))
     assert v['result']=='COMMITTED';capture_count+=1;send({'value':True})
    elif kind=='revoke':
     assert not started;actor=who(r);sid=safe_session(r['sid']);idsame(r['request'],request)
     db.execute('INSERT INTO gramsetu_request_read_private.revocations(profile_id,actor_id,session_sha,request_id) VALUES(%s,%s,%s,%s)',profile_id,actor,sid,request);send({'value':True})
    elif kind=='result':
     assert not started and (submit_count,claims,capture_count)==(1,1,1) and reads>=3 and status_count>=2 and r['submitCalls']==1 and r['paymentStarts']==1
     assert ts(order,'payments')==1 and ts(order,'commercial_payment_intents')==1 and val('SELECT count(*) FROM marketplace.commercial_capture_journal j JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s',order)==1
     assert snap()[1:]==(before[1]-1,before[2]-1)
     print('PASS current V58 original rich actual native lost order acknowledgement and exact fresh-owner request recovery; payment start lost ACK, read-only status known capture; one order/payment/intent/capture',file=sys.stderr,flush=True)
     break
    else:raise AssertionError('unsupported bridge operation')
   except DBError as e:send({'error':e.sqlstate})
  proc.stdin.close();assert proc.wait(timeout=10)==0;proc=None
 finally:
  if proc:
   proc.stdin.close()
   if proc.poll() is None:proc.terminate();proc.wait(timeout=10)
  if started:db.execute('ROLLBACK TO SAVEPOINT rich_unknown_recovery');db.execute('RELEASE SAVEPOINT rich_unknown_recovery')
  db.execute('ROLLBACK TO SAVEPOINT rich_unknown_probe');db.execute('RELEASE SAVEPOINT rich_unknown_probe');admin();reset_proof()
 assert snap()==before
 print('PASS isolated joined native browser probe rolled back all canonical rows/stock/slot/ledger before original fixture continues',file=sys.stderr,flush=True)
 return actor_rpc(user,core,'submit_my_city_commercial_pickup',original_args)
'''
needle='def reset():';assert s.count(needle)==1;s=s.replace(needle,hook+'\n'+needle)
needle="elif stage['lane']=='core':v=actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])"
assert s.count(needle)==1;s=s.replace(needle,"elif stage['lane']=='core':v=rich_unknown_probe(user,stage['args']) if stage['name']=='submit_my_city_commercial_pickup' and user==buyer else actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])")
needle=" emit({'closed':True,'count':count,'rolledBack':True})";assert s.count(needle)==1
s=s.replace(needle," assert val('SELECT count(*) FROM gramsetu_request_read_private.admissions')==0 and val('SELECT count(*) FROM gramsetu_request_read_private.keys')==0\n"+needle)
s=s.replace("print('LOCAL_0231_DIAGNOSTIC',type(e).__name__,str(e),file=sys.stderr,flush=True)","print('LOCAL_V58_JOINED_DIAGNOSTIC',type(e).__name__,str(e),file=sys.stderr,flush=True);__import__('traceback').print_tb(e.__traceback__,file=sys.stderr)")
ns={'__file__':str(S),'__name__':'__main__'};exec(compile(s,'exact-0231-v58-native-browser-probe','exec'),ns)
