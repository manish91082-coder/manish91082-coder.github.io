"""Run exact existing 0231 native service, replacing only five core stage calls
with actual HTTP assembly, restricted local role and savepoint transaction.
Fixture-owned role/session/key provisioning never enters production source."""
import sys,json,hashlib,pathlib,subprocess
from uuid import UUID
P=pathlib.Path(__file__).resolve().parent
S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
sys.path.insert(0,str(S.parent))
s=b.decode()
marker='def reset():'
assert s.count(marker)==1
hook='''
def assembled_core(user,lane,name,args,session_sha=None):
  admin();reset_proof()
  kind='customer' if lane=='gs_live_customer_rpc' else 'seller'
  def call(rotate):
    proc=subprocess.Popen(['node',str(P/'native-request.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def send(v):
      proc.stdin.write(json.dumps(v,default=str)+'\\n');proc.stdin.flush()
    send(dict(profile=profile,profileSha=profile_sha,actor=str(user),lane=kind,keys={'customer':live_keys['gs_live_customer_rpc'].hex(),'seller':live_keys['gs_live_seller_rpc'].hex()},name=name,args=args,rotate=rotate))
    started=False;committed=False
    try:
      while True:
        r=json.loads(proc.stdout.readline())
        if r['kind']=='sql':
          sql=r['sql'];a=r['args']
          if sql=='BEGIN':
            assert not started;db.execute('SAVEPOINT assembled_core');db.execute('SET SESSION AUTHORIZATION '+lane);started=True;send({'value':None});continue
          assert started and not committed
          if sql=='COMMIT':
            assert not rotate;admin();db.execute('RELEASE SAVEPOINT assembled_core');committed=True;send({'value':None});continue
          if sql.startswith('SET LOCAL '):
            assert sql in ["SET LOCAL statement_timeout = '4000ms'","SET LOCAL lock_timeout = '1500ms'","SET LOCAL idle_in_transaction_session_timeout = '5000ms'"];db.execute(sql);send({'value':None});continue
          assert sql.startswith('SELECT gramsetu_actor_runtime.') and sql.endswith(' AS value')
          try:send({'value':db.execute(sql,a).fetchone()[0]})
          except DBError as e:send({'error':e.sqlstate})
        elif r['kind']=='dispose':
          if started and not committed:
            db.execute('ROLLBACK TO SAVEPOINT assembled_core');db.execute('RELEASE SAVEPOINT assembled_core');admin()
          send({'value':None})
        elif r['kind']=='result':
          assert started and committed!=rotate
          return r
        else:raise AssertionError('assembled request failed '+name)
    finally:
      proc.stdin.close();assert proc.wait()==0
      admin();reset_proof()
  # Session rotation on read demonstrates rollback; mutation rollback on submit
  # preserves one exact physical inventory lot and booking.
  if name in ['read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup']:
    before=val('SELECT count(*) FROM marketplace.orders')
    assert call(True)['status']==503
    assert val('SELECT count(*) FROM marketplace.orders')==before
  result=call(False)
  assert result['status']==200
  print('PASS actual HTTP protected TEST core '+name,file=sys.stderr,flush=True)
  if name=='accept_city_commercial_pickup_order':
    db.execute('SAVEPOINT cancel_branch')
    try:
      order=args['p_order_id'];reader={'p_order':order};cancel={'p_order':order,'p_request':uuid4(),'p_reason':'OTHER','p_confirmed':True}
      before=val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)
      assert assembled_core(buyer,'gs_live_customer_rpc','read_my_city_commercial_cancel',reader) is None
      assert assembled_core(buyer,'gs_live_customer_rpc','request_my_city_commercial_cancel',cancel)=='CANCELLED'
      assert assembled_core(buyer,'gs_live_customer_rpc','request_my_city_commercial_cancel',cancel)=='CANCELLED'
      row=assembled_core(buyer,'gs_live_customer_rpc','read_my_city_commercial_cancel',reader);assert row['orderId']==str(order) and row['status']=='CANCELLED'
      assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==before+1
    finally:
      db.execute('ROLLBACK TO SAVEPOINT cancel_branch');db.execute('RELEASE SAVEPOINT cancel_branch');admin();reset_proof()
    assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==before
    print('PASS alternate canonical cancel/replay once and rollback restores original accepted order',file=sys.stderr,flush=True)
  return result['value']
'''
s=s.replace(marker,hook+'\n'+marker)
needle="elif stage['lane']=='core':v=actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])"
assert s.count(needle)==1
s=s.replace(needle,"elif stage['lane']=='core':v=assembled_core(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])")
# External fixture driver must not print internal proof/claims on failures.
s=s.replace("print('LOCAL_0231_DIAGNOSTIC',type(e).__name__,str(e),file=sys.stderr,flush=True)","print('LOCAL_ASSEMBLY_PHASE_FAILED',type(e).__name__,file=sys.stderr,flush=True)")
ns={'__file__':str(S),'__name__':'__main__','P':P}
exec(compile(s,'exact-0231-with-http-core-boundary','exec'),ns)
