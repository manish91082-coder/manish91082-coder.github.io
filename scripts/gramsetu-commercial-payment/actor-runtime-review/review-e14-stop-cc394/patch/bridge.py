"""Local fixture-only IPC. No arbitrary external inputs; exact fixed SQL names and
roles, operation savepoints nested inside an intentionally rolled-back fixture."""
import os,json,subprocess,re
from pathlib import Path
from uuid import UUID,uuid4
from hashlib import sha256
from review_local_errors import Jsonb
LANES={
 'gs_payment_buyer_preflight':('gramsetu_payment_buyer_runtime',{'challenge','authorize'}),
 'gs_refund_status_discovery':('gramsetu_refund_discovery_runtime',{'challenge','list_status','read_status'}),
 'gs_refund_status_read':('gramsetu_refund_read_runtime',{'challenge','status'}),
 'gramsetu_commercial_payment_runtime':('gramsetu_payment_runtime',{'authorize','claim_intent','complete_intent','mark_ambiguous','buyer_status','find_buyer_intent','find_provider_intent','find_refund_binding','record_evidence'}),
 'gramsetu_commercial_refund_worker':('gramsetu_refund_runtime',{'view','claim','mark_review','bind','record_evidence','finalize'}),
 'gramsetu_commercial_aftercare_recovery':('gramsetu_aftercare_runtime',{'view','bind','record_evidence','finalize','observe'}),
}
def run_commission(db, **config):
    def val(s,args=()):return db.execute(s,args).fetchone()[0]
    def restore():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    def asrole(lane):
        db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
    proc=subprocess.Popen(['node',str(Path(__file__).with_name('commission.mjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
    send(config);active=None
    try:
      for line in proc.stdout:
        q=json.loads(line)
        if q['kind']=='result':
            assert q['ok'],q.get('error');assert active is None
            return q
        assert q['kind']=='sql';lane,sql,args=(q[x] for x in ('lane','sql','args'))
        try:
            if lane=='fixture':
                if sql=='SALES_STOP':
                    assert active is None and config.get('stopTest') and args==[str(config['merchant']),str(config['scope']),str(config['order'])]
                    assert val("SELECT count(*) FROM marketplace.commercial_payment_intents c JOIN marketplace.payments p ON p.id=c.payment_id WHERE p.order_id=%s",(args[2],))==1
                    assert val("SELECT sales_enabled AND verification_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s AND mode='test'",(args[0],)) is True
                    db.execute("UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s AND mode='test'",(args[0],))
                    assert val("SELECT NOT sales_enabled AND verification_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s",(args[0],)) is True
                    assert val("SELECT marketplace.city_commercial_order_payment_eligible(%s)",(args[2],)) is False
                    assert val("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(args[1],)) is False
                    send({'value':{'stopped':True}});continue
                assert active is None and sql=='RECOVERY_PACKET' and len(args)==3 and args[0]==str(config['refund']) and args[1]==config['account'] and args[2]=='test'
                packet=val('SELECT marketplace.city_pickup_aftercare_recovery_packet(%s,%s,%s)',args);assert packet
                send({'value':{'refundId':packet['refundId'],'packetSha256':packet['packetSha256']}});continue
            namespace,names=LANES[lane]
            if sql=='BEGIN':
                assert active is None and lane.startswith('gs_') and not args
                ctx=db.transaction();ctx.__enter__();active=(lane,ctx)
                asrole(lane);send({'value':{'rows':[]}});continue
            if sql=='DISPOSE':
                if active:
                    a,ctx=active;assert a==lane
                    try:ctx.__exit__(RuntimeError,RuntimeError('disposal'),None)
                    finally:active=None;restore()
                send({'value':{'rows':[]}});continue
            if sql=='COMMIT':
                assert active and active[0]==lane and not args
                try:active[1].__exit__(None,None,None)
                finally:active=None;restore()
                send({'value':{'rows':[]}});continue
            if sql in ('SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000'):
                assert active and active[0]==lane and not args
                # Actual local timeout settings; do not carry into unrelated tests.
                db.execute(sql);send({'value':{'rows':[]}});continue
            m=re.fullmatch(r'SELECT '+namespace+r'\.([a-z_]+)\(([a-z0-9$:,_ ]*)\) AS value',sql);assert m and m[1] in names,sql
            if active:
                assert active[0]==lane
                value=val(sql,args)
            else:
                assert not lane.startswith('gs_')
                try:
                    with db.transaction():
                        asrole(lane);value=val(sql,args)
                finally:restore()
            send({'value':{'rows':[{'value':value}]}})
        except Exception as e:
            if active:
                a,ctx=active
                try:ctx.__exit__(type(e),e,e.__traceback__)
                finally:active=None;restore()
            send({'error':str(e)})
      raise AssertionError('commissioning subprocess exited without result')
    finally:
      proc.stdin.close();proc.wait(timeout=10)
      if active:
        active[1].__exit__(RuntimeError,RuntimeError('dispose'),None);restore()
def deliver_after_mock(db,fixture,provider_payment):
    order,buyer,seller,counter,member,counter_member,approval,account,secret=(fixture[k] for k in ('order','buyer','seller','counter','member','counter_member','approval','account','secret'))
    def val(s,args=()):return db.execute(s,args).fetchone()[0]
    def actor(u):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),));db.execute('SET LOCAL ROLE authenticated')
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    assert val('SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=(SELECT id FROM marketplace.payments WHERE order_id=%s)',(order,))==1
    for m,op in ((member,'PACK'),(counter_member,'HANDOVER')):
        db.execute("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(approval,m,op,digest(op)))
    actor(seller);val('SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)',(order,uuid4(),digest('pack')))
    actor(counter);val('SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)',(order,uuid4(),secret))
    db.execute('RESET ROLE')
    assert val('SELECT order_status FROM marketplace.orders WHERE id=%s',(order,))=='DELIVERED'
    return provider_payment
