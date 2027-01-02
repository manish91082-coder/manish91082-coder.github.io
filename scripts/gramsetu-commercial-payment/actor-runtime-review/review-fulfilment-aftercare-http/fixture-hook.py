"""Join exact signed 0231+0256+0257 fixture; existing independent grants only."""
import pathlib,hashlib,os
P=pathlib.Path(__file__).resolve().parent
base=P.parent/'review-0257/pickup-fixture-hook.py';b=base.read_bytes()
assert hashlib.sha256(b).hexdigest()=='efaca2104769427edec65e14f3f071f35bb05c451b6509baf7927e9bd072dd8a'
s=b.decode()
extra=r'''
needle='def worker(role,query,*args):'
assert s.count(needle)==1
s=s.replace(needle,aftercare_helpers+'\n'+needle)
needle="elif stage['lane']=='aftercare':v=typed_aftercare(user,stage,req['sessionSha'])"
assert s.count(needle)==1
s=s.replace(needle,"elif stage['lane']=='aftercare':v=assembled_aftercare(user,stage,req['sessionSha']) if stage['name'] in ASSEMBLED_AFTERCARE else typed_aftercare(user,stage,req['sessionSha'])")
'''
helper=r'''
ASSEMBLED_AFTERCARE={'list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt','list_my_city_commercial_return_work','read_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return','list_my_city_commercial_operations_work','pack_city_commercial_pickup','handover_city_commercial_pickup'}
def assembled_aftercare(user,stage,sid):
 name,ln,args=stage['name'],stage['dbLane'],stage['args']
 assert name in ASSEMBLED_AFTERCARE and ln in aftercare_manifest[name]['lanes']
 admin();reset()
 # Existing fixture reviewer issues exact grant independently. HTTP adapter
 # only consumes this pre-existing grant; no general-purpose grant issuer.
 gid=grant(user,ln,name,args,policy=scope,evidence=stage.get('reviewEvidence'))
 sc,until=db.execute("SELECT scope_sha256,floor(extract(epoch from valid_until)*1000)::bigint FROM gramsetu_ops_private.operation_grants WHERE id=%s",gid).fetchone()
 def call(expected,rotate=False):
  proc=subprocess.Popen(['node',str(AFTERCARE_PATH/'native-request.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
  send(dict(profile=profile,profileSha=profile_sha,actor=str(user),lane=ln,name=name,args=args,session='aftercare-'+str(user),argsSha=digest(jsoncanon(args)),grantId=gid,scopeSha=sc,validUntilMs=until,expected=expected,rotate=rotate,keys={l:ops_keys[l].hex() for l in (AB,AS,AC)}))
  started=False;committed=False
  try:
   while True:
    r=json.loads(proc.stdout.readline())
    if r['kind']=='sql':
     sql=r['sql'];a=r['args']
     if sql=='BEGIN':
      assert not started;db.execute('SAVEPOINT aftercare_http');db.execute('SET SESSION AUTHORIZATION '+ln);started=True;send({'value':None});continue
     assert started and not committed
     if sql=='COMMIT':
      assert expected==200;admin();db.execute('RELEASE SAVEPOINT aftercare_http');committed=True;send({'value':None});continue
     if sql.startswith('SET LOCAL '):
      assert sql in ["SET LOCAL statement_timeout = '4000ms'","SET LOCAL lock_timeout = '1500ms'","SET LOCAL idle_in_transaction_session_timeout = '5000ms'"];db.execute(sql);send({'value':None});continue
     assert sql.startswith('SELECT gramsetu_ops_runtime.') and sql.endswith(' AS value')
     try:send({'value':db.execute(sql,a).fetchone()[0]})
     except DBError as e:send({'error':e.sqlstate})
    elif r['kind']=='dispose':
     if started and not committed:db.execute('ROLLBACK TO SAVEPOINT aftercare_http');db.execute('RELEASE SAVEPOINT aftercare_http');admin()
     send({'value':None})
    elif r['kind']=='result':
     assert committed==(expected==200);return r.get('value')
    else:raise AssertionError('aftercare HTTP failed '+name)
  finally:proc.stdin.close();assert proc.wait()==0;admin();reset()
 if not stage.get('expect') and name in ('read_my_city_commercial_customer_receipt','approve_city_commercial_return','receive_city_commercial_return','pack_city_commercial_pickup','handover_city_commercial_pickup'):
  before=tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['city_commercial_customer_receipts','city_commercial_return_reviews','return_receipts','inventory_lots','city_commercial_pickup_pack_evidence','assisted_pickup_handovers'])
  assert call(503,True) is None
  assert tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['city_commercial_customer_receipts','city_commercial_return_reviews','return_receipts','inventory_lots','city_commercial_pickup_pack_evidence','assisted_pickup_handovers'])==before
 v=call(403 if stage.get('expect') else 200)
 print('PASS actual pre-issued-grant HTTP '+name,file=sys.stderr,flush=True)
 if not stage.get('expect') and name in ('approve_city_commercial_return','receive_city_commercial_return','read_my_city_commercial_customer_receipt','pack_city_commercial_pickup','handover_city_commercial_pickup'):
  before=tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['city_commercial_customer_receipts','city_commercial_return_reviews','return_receipts','inventory_lots','city_commercial_pickup_pack_evidence','assisted_pickup_handovers'])
  assert call(200)==v
  assert tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['city_commercial_customer_receipts','city_commercial_return_reviews','return_receipts','inventory_lots','city_commercial_pickup_pack_evidence','assisted_pickup_handovers'])==before
 return {'denied':True} if stage.get('expect') else v
'''
# Introduce additional exact fixture substitution into the pre-existing
# 0257 source transformation; no fixture bytes are rewritten on disk.
marker="'''\nhelpers=r'''"
assert s.count(marker)==1;s=s.replace(marker,extra+'\n'+marker)
old="ns={'__file__':str(base),'__name__':'__main__','PICKUP_PATH':P,'pickup_helpers':helpers}"
new="ns={'__file__':str(base),'__name__':'__main__','PICKUP_PATH':P,'pickup_helpers':helpers,'aftercare_helpers':AFTERCARE_HELPERS,'AFTERCARE_PATH':AFTERCARE_PATH}"
assert s.count(old)==1;s=s.replace(old,new)
old="\"ns={'__file__':str(S),'__name__':'__main__','P':P,'PICKUP_PATH':PICKUP_PATH}\""
new="\"ns={'__file__':str(S),'__name__':'__main__','P':P,'PICKUP_PATH':PICKUP_PATH,'AFTERCARE_PATH':AFTERCARE_PATH}\""
assert s.count(old)==1;s=s.replace(old,new)
ns={'__file__':str(base),'__name__':'__main__','AFTERCARE_HELPERS':helper,'AFTERCARE_PATH':P}
exec(compile(s,'exact-0257-plus-aftercare-http','exec'),ns)
