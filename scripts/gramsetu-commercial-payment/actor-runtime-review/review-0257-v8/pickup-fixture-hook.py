"""Actual 0231 signed fixture + separately reviewed 0256 hardened core + 0257
claimless scoped reads, no remote state. Fixture transformation in memory only."""
import pathlib,hashlib,sys,os
P=pathlib.Path(__file__).resolve().parent
base=P.parent/'review-0256-hardened/native-core-hook.py';old=base.read_bytes()
# Exact current hardened core fixture hook; reviewed source independent.
assert hashlib.sha256(old).hexdigest()== 'f0439edb82a4f8887ff934954ec6a2ea2b55195dae74da95d4157447edbda4ae'
s=old.decode()
inject=r'''
# Insert two individually signed, read-only role lanes into synthetic profile.
needle="lane_actor={A:[buyer,applicant,outsider]"
assert s.count(needle)==1
s=s.replace(needle,"lane_actor={'gs_test_pickup_slot_read':[buyer,ids['other_user'],applicant],'gs_test_pickup_accept_read':[applicant,buyer,ids['other_user']],A:[buyer,applicant,outsider]")
needle="all_keys={**ops_keys,**live_keys,"
assert s.count(needle)==1
s=s.replace(needle,"pickup_read_keys={k:secrets.token_bytes(32) for k in ('gs_test_pickup_slot_read','gs_test_pickup_accept_read')}\n all_keys={**pickup_read_keys,**ops_keys,**live_keys,")
needle="def opstage(user,lane,route,args,role=None,policy=None,aux=None,expect=None):"
assert s.count(needle)==1
s=s.replace(needle,pickup_helpers+'\n '+needle)
needle="quote=yield corestage(customer,c,'read_my_city_commercial_pickup_quote'"
assert s.count(needle)==1
s=s.replace(needle,"pickup_read_checks('SLOTS',customer,seller,scope,slot,lot)\n  "+needle)
needle="yield corestage(seller,s,'accept_city_commercial_pickup_order'"
assert s.count(needle)==1
s=s.replace(needle,"pickup_read_checks('ACCEPT',seller,other,scope,slot,lot,order)\n  "+needle)
needle="order=UUID(str(order))\n  mock_pay.update"
assert s.count(needle)==1
s=s.replace(needle,"assert pickup_read_call('ACCEPT',seller,'current-'+str(seller),scope,slot,200)['rows']==[]\n  "+needle)
'''
helpers=r'''
 def pickup_read_admit(op,actor,session,scope,slot,wrong=False):
  lane='gs_test_pickup_slot_read' if op=='SLOTS' else 'gs_test_pickup_accept_read'
  sid=digest(session);expires=int(time.time())+120
  msg='|'.join(['GS-TEST-PICKUP-READ-ADMISSION-v1',profile_sha,lane,str(actor),sid,str(scope),'456001',str(slot),str(expires)])
  db.execute('INSERT INTO gramsetu_pickup_read_private.admissions VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',profile_id,lane,actor,sid,scope,'456001',slot,expires,'0'*64 if wrong else hmac.new(auth_keys[0],msg.encode(),'sha256').hexdigest(),hmac.new(auth_keys[1],msg.encode(),'sha256').hexdigest())
 def pickup_read_call(op,actor,session,scope,slot,expected,rotate=False):
  lane='gs_test_pickup_slot_read' if op=='SLOTS' else 'gs_test_pickup_accept_read'
  args={'p_scope':str(scope)} if op=='SLOTS' else {'p_operation':'ACCEPT','p_limit':20}
  admin();prior=val("SELECT current_setting('request.jwt.claim.sub',true)")
  proc=subprocess.Popen(['node',str(PICKUP_PATH/'native-read-request.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
  send(dict(profile=profile,profileSha=profile_sha,actor=str(actor),op=op,args=args,session=session,expected=expected,rotate=rotate,keys={'SLOTS':pickup_read_keys['gs_test_pickup_slot_read'].hex(),'ACCEPT':pickup_read_keys['gs_test_pickup_accept_read'].hex()}))
  started=False;committed=False
  try:
    while True:
      r=json.loads(proc.stdout.readline())
      if r['kind']=='sql':
        sql=r['sql'];a=r['args']
        if sql=='BEGIN':
          assert not started;db.execute('SAVEPOINT pickup_read');db.execute('SET SESSION AUTHORIZATION '+lane);started=True;send({'value':None});continue
        assert started and not committed
        if sql=='COMMIT':
          assert expected==200;admin();db.execute('RELEASE SAVEPOINT pickup_read');committed=True;send({'value':None});continue
        if sql.startswith('SET LOCAL '):
          assert sql in ["SET LOCAL statement_timeout = '4000ms'","SET LOCAL lock_timeout = '1500ms'","SET LOCAL idle_in_transaction_session_timeout = '5000ms'"];db.execute(sql);send({'value':None});continue
        assert sql.startswith('SELECT gramsetu_pickup_read_runtime.') and sql.endswith(' AS value')
        try:send({'value':db.execute(sql,a).fetchone()[0]})
        except DBError as e:send({'error':e.sqlstate})
      elif r['kind']=='dispose':
        if started and not committed:db.execute('ROLLBACK TO SAVEPOINT pickup_read');db.execute('RELEASE SAVEPOINT pickup_read');admin()
        send({'value':None})
      elif r['kind']=='result':
        assert started and committed==(expected==200);return r.get('value')
      else:raise AssertionError('pickup read assembly failed '+op)
  finally:
    proc.stdin.close();assert proc.wait()==0;admin();assert val("SELECT current_setting('request.jwt.claim.sub',true)")==prior
 def pickup_read_checks(op,actor,other,scope,slot,lot,order=None):
  lane='gs_test_pickup_slot_read' if op=='SLOTS' else 'gs_test_pickup_accept_read'
  db.execute("INSERT INTO gramsetu_pickup_read_private.keys VALUES(%s,%s,decode(%s,'hex'))",profile_id,lane,pickup_read_keys[lane].hex())
  session='current-'+str(actor);pickup_read_admit(op,actor,session,scope,slot);pickup_read_admit(op,other,'foreign-'+str(other),scope,slot);pickup_read_admit(op,actor,'bad-'+str(actor),scope,slot,wrong=True)
  before=val('SELECT count(*) FROM marketplace.orders');stock=val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)
  out=pickup_read_call(op,actor,session,scope,slot,200)
  if op=='SLOTS':assert len(out)==1 and out[0]['slot_id']==str(slot)
  else:assert len(out['rows'])==1 and out['rows'][0]['order_id']==str(order) and out['rows'][0]['verification_status']=='CHECKOUT_VERIFIED'
  assert pickup_read_call(op,actor,'unapproved-'+str(actor),scope,slot,403) is None
  assert pickup_read_call(op,actor,'bad-'+str(actor),scope,slot,403) is None
  assert pickup_read_call(op,other,'foreign-'+str(other),scope,slot,403) is None
  assert pickup_read_call(op,actor,session,scope,slot,503,rotate=True) is None
  db.execute('SAVEPOINT read_revocation')
  db.execute('INSERT INTO gramsetu_pickup_read_private.revocations(profile_id,lane,actor_id,session_sha) VALUES(%s,%s,%s,%s)',profile_id,lane,actor,digest(session))
  assert pickup_read_call(op,actor,session,scope,slot,403) is None
  db.execute('ROLLBACK TO SAVEPOINT read_revocation');db.execute('RELEASE SAVEPOINT read_revocation')
  if op=='SLOTS':
    db.execute('SAVEPOINT slot_closed');db.execute("UPDATE marketplace.assisted_pickup_slots SET slot_status='CLOSED' WHERE id=%s",slot);assert pickup_read_call(op,actor,session,scope,slot,200)==[];db.execute('ROLLBACK TO SAVEPOINT slot_closed');db.execute('RELEASE SAVEPOINT slot_closed')
  assert pickup_read_call(op,actor,session,scope,slot,200)==out and val('SELECT count(*) FROM marketplace.orders')==before and val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==stock
  print('PASS actual claimless signed HTTP '+op+' projection, session/dual review/revoke denial and invariant stock/orders',file=sys.stderr,flush=True)
'''
# preserve original 0256 hook; inject before final exec and supply private path.
s=s.replace("ns={'__file__':str(S),'__name__':'__main__','P':P}", "ns={'__file__':str(S),'__name__':'__main__','P':P,'PICKUP_PATH':PICKUP_PATH}")
mark="exec(compile(s,'exact-0231-with-http-core-boundary','exec'),ns)"
assert s.count(mark)==1
s=s.replace(mark,inject+'\n'+("compile(s,'exact-0231-with-http-core-boundary','exec');print('PASS exact fixture hook syntax');raise SystemExit(0)" if os.environ.get('GS_0257_SOURCE_ONLY')=='1' else mark))
ns={'__file__':str(base),'__name__':'__main__','PICKUP_PATH':P,'pickup_helpers':helpers}
exec(compile(s,'exact-0256-hardened-with-0257-reads','exec'),ns)
