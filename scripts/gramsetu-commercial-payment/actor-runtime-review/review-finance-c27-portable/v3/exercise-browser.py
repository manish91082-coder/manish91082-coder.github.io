import os,sys,time,hashlib,hmac,json,uuid,importlib.util
from pathlib import Path
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb
P=Path(__file__).resolve().parent
R=P.parent/'gramsetu-city-mvp-work/scripts/gramsetu-commercial-payment/actor-runtime-review/0246-postgres17-contention.py'
ns={'__file__':str(R),'__name__':'reviewed_prior'}
exec(compile(R.read_bytes(),str(R),'exec'),ns)
source_plan=ns['source_plan'];pinned=ns['pinned'];connect=ns['connect']
sys.path.insert(0,str(P.parent/'gs-dom-source-904/scripts'))
import gramsetu_city_commercial_business_chain_test as old
sha=lambda x:hashlib.sha256(x).hexdigest()
uid=uuid.uuid4
H=lambda k,v:hmac.new(k,v.encode(),hashlib.sha256).hexdigest()
def one(db,s,*a): return db.execute(s,a).fetchone()[0]
class Stop(Exception):pass
def exercise(db,order,pay,buyer,contract):
    assert contract['model']=='INDEPENDENT_SELLER_ONLINE'
    fin,ops=contract['finance'],contract['ops']
    assert fin!=ops
    db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub','',true)")
    for u in (fin,ops):
        db.execute('UPDATE neon_auth."user" SET "emailVerified"=true,email=%s WHERE id=%s',('qa-'+str(u)+'@example.invalid',u))
        assert one(db,'SELECT gramsetu_test_private.synthetic_actor_current(%s)',u)
    # Historical trusted synthetic packet input only. No deployed writer.
    utr=sha(uid().bytes); fee=125 if os.getenv('GS_SETTLEMENT_ALT_FEE')=='1' else 100; net=3000-fee-18
    packet=one(db,"""INSERT INTO marketplace.city_commercial_settlement_review_packets(merchant_account_id,provider_settlement_ref,bank_account_sha,provider_report_sha,bank_statement_sha,bank_line_sha,provider_utr_sha,bank_utr_sha,net_minor,bank_credit_minor,period_closed_at,bank_credit_at,lines,finance_actor,ops_actor,private_evidence_reference,evidence_sha,reviewed_at,valid_until)
    VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id""",contract['merchant'],'setl_QA'+uid().hex,contract['bank'],sha(uid().bytes),sha(uid().bytes),sha(uid().bytes),utr,utr,net,net,Jsonb([{'orderId':str(order),'providerPaymentId':pay,'providerFeeMinor':fee,'providerFeeTaxMinor':18}]),fin,ops,uid(),sha(uid().bytes))
    fkey,okey,rkey,akey=[os.urandom(32) for _ in range(4)]
    fs,osess=sha(uid().bytes),sha(uid().bytes);expiry=int(time.time())+600
    dbname=one(db,'SELECT current_database()')
    base='|'.join(map(str,('GS-FINANCE-CANDIDATE-904-v1',dbname,packet,order,fin,ops,fs,osess,sha(fkey),sha(okey),expiry)))
    db.execute("INSERT INTO gs_settlement_candidate_private.scope VALUES(%s,%s,%s,%s,%s,%s,decode(%s,'hex'),decode(%s,'hex'),decode(%s,'hex'),decode(%s,'hex'),%s,%s,%s)",(packet,order,fin,ops,fs,osess,fkey.hex(),okey.hex(),rkey.hex(),akey.hex(),H(rkey,base),H(akey,base),expiry))
    def act(role,op,actor=None,session=None,pk=None,ordid=None,expired=False,mac=None):
        f=role=='gs_test_settle_finance'; a=actor or (fin if f else ops); ses=session or (fs if f else osess); key=fkey if f else okey
        db.execute(sql.SQL('SET SESSION AUTHORIZATION {}').format(sql.Identifier(role)))
        try:
            challenge=one(db,'SELECT gs_settlement_candidate_runtime.challenge()'); till=int(time.time())+15 if not expired else int(time.time())-1
            msg='|'.join(map(str,(base,role,challenge['xid'],challenge['pid'],a,ses,op,'true',till)))
            return one(db,'SELECT gs_settlement_candidate_runtime.apply_exact(%s,%s,%s,%s,%s,true,%s,%s)',pk or packet,ordid or order,a,ses,op,till,mac or H(key,msg))
        finally:
            if db.info.transaction_status!=psycopg.pq.TransactionStatus.INERROR:
                db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    def deny(*args,**kwargs):
        with db.transaction(force_rollback=True):
            try:act(*args,**kwargs)
            except psycopg.Error as e:assert e.sqlstate in ('42501','55000'),(e.sqlstate,str(e))
            else:raise AssertionError('expected denial')
        db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
        assert one(db,'SELECT current_user')=='postgres' and one(db,'SELECT session_user')=='postgres'
    def snap():
        return one(db,"""SELECT jsonb_build_array(
        (SELECT count(*) FROM marketplace.city_commercial_settlement_batches),
        (SELECT count(*) FROM marketplace.city_commercial_settlement_allocations),
        (SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations),
        (SELECT count(*) FROM marketplace.city_commercial_settlement_postings),
        (SELECT count(*) FROM marketplace.payments),
        (SELECT count(*) FROM marketplace.commercial_capture_journal),
        (SELECT count(*) FROM marketplace.refunds),
        (SELECT count(*) FROM marketplace.inventory_movements),
        (SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s))""",order)
    F='gs_test_settle_finance';O='gs_test_settle_ops'
    before=snap()
    assert act(F,'LIST')['rows'][0]['state']=='READY_FOR_FINANCE'
    deny(O,'PREPARE');deny(F,'CONFIRM');deny(F,'PREPARE',actor=buyer);deny(F,'PREPARE',session='f'*64)
    deny(F,'PREPARE',pk=uid());deny(F,'PREPARE',ordid=uid());deny(F,'PREPARE',expired=True);deny(F,'PREPARE',mac='0'*64);deny(O,'CONFIRM')
    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO gs_settlement_candidate_private.revocations VALUES(%s)',(packet,));deny(F,'PREPARE')
    assert snap()==before
    with db.transaction(force_rollback=True):
        import importlib
        dom=importlib.import_module('finance-dom')
        def stage():
            batch=one(db,'SELECT batch_id FROM marketplace.city_commercial_settlement_review_packet_bindings WHERE packet_id=%s',packet)
            db.execute("INSERT INTO marketplace.city_commercial_settlement_ops_review_packets(batch_id,ops_actor,private_evidence_reference,independent_evidence_sha,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')",(batch,ops,uid(),sha(uid().bytes)))
        review=act(F,'LIST')['rows'][0]
        dom.run_browser(fin,ops,buyer,packet,order,fs,osess,act,stage,review)
        batch=one(db,'SELECT batch_id FROM marketplace.city_commercial_settlement_review_packet_bindings WHERE packet_id=%s',packet)
        assert one(db,'SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=%s',batch)==1
        assert one(db,"SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
        assert one(db,"SELECT sum(amount_minor) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='MERCHANT_BANK_REVIEWED_CLEARING'",batch)==net
        after=snap();assert after[:3]==[before[i]+1 for i in range(3)] and after[4:]==before[4:]
    assert snap()==before
    print('PASS browser mutation linked to actual signed SQL postings, rollback exact')
    with db.transaction(force_rollback=True):
        batch=act(F,'PREPARE'); assert act(F,'PREPARE')==batch
        assert act(O,'LIST')['rows'][0]['state']=='AWAITING_INDEPENDENT_REVIEW'
        deny(O,'CONFIRM')
        db.execute("""INSERT INTO marketplace.city_commercial_settlement_ops_review_packets(batch_id,ops_actor,private_evidence_reference,independent_evidence_sha,valid_until)
        VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')""",(batch,ops,uid(),sha(uid().bytes)))
        assert act(O,'LIST')['rows'][0]['state']=='READY_FOR_OPS'
        assert act(O,'CONFIRM')==batch;assert act(O,'CONFIRM')==batch
        assert act(F,'LIST')['rows'][0]['state']=='REVIEWED_STATEMENT_MATCH'
        assert one(db,'SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=%s',batch)==1
        assert one(db,"SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
        assert one(db,"SELECT sum(amount_minor) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='MERCHANT_BANK_REVIEWED_CLEARING'",batch)==net
        assert one(db,'SELECT seller_payable_minor FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s',order)==contract['unit']-500
        after=snap();assert after[0:3]==[before[i]+1 for i in range(3)] and after[4:]==before[4:]
        print('PASS signed Finance prepare and separate Ops confirm on same delivered order, balanced computed net minor, one allocation/confirmation, same-proof idempotency; no payout')
    assert snap()==before
    print('PASS wrong role, actor, packet, order, session, expired, revoked, MAC, pre-prepare confirm denied; full nested rollback')
    raise Stop
_contract_factory=old.settlement_contract_fixture
_paid_delivery=old.settle_fixture_paid_delivery
contracts={}
def contract_factory(db,scope,finance,ops):
    c=_contract_factory(db,scope,finance,ops);contracts[scope]=c;return c
def paid_delivery(db,fixture):
    pay=_paid_delivery(db,fixture)
    scope=one(db,'SELECT offer_scope_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',fixture['order'])
    exercise(db,fixture['order'],pay,fixture['buyer'],contracts[scope])
    return pay
old.settlement_contract_fixture=contract_factory
old.settle_fixture_paid_delivery=paid_delivery
if os.getenv('GS_SETTLEMENT_PGLITE_ONLY')=='1':
    sys.path.insert(0,str(R.parent))
    from review_bridge import DB as Bridge
    from review_local_errors import DBError,Jsonb as LocalJsonb
    class Adapter(Bridge):
        failed=False
        @property
        def info(self):
            class I: pass
            x=I();x.transaction_status=psycopg.pq.TransactionStatus.INERROR if self.failed else psycopg.pq.TransactionStatus.INTRANS;return x
        def execute(self,query,args=(),**kw):
            if not isinstance(query,str):query=query.as_string()
            translated=tuple(LocalJsonb(x.obj) if isinstance(x,Jsonb) else chr(92)+'x'+x.hex() if isinstance(x,bytes) else x for x in args)
            try:
                result=super().execute(query,translated);self.failed=False;return result
            except DBError as e:
                self.failed=True
                err=type('LocalEngineSQLState',(psycopg.Error,),{'sqlstate':e.sqlstate})(str(e));raise err from e
    db=Adapter()
    try:
        try:old.exercise_city_commercial_business_chain(db)
        except Stop:pass
        else:raise AssertionError('positive branch not exercised')
        assert one(db,'SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations')==0
        assert one(db,'SELECT count(*) FROM gs_settlement_candidate_private.scope')==0
        print('PASS PGlite historical synthetic fixture rollback and zero retained settlement admission')
    finally:db.close()
    sys.exit(0)
socket=Path(sys.argv[1]);assert socket.parent.name.startswith('gs-settlement-native.') and socket.parent.parent==Path('/tmp')
dbname='gramsetu_stock_test_'+uid().hex[:12]
with connect(socket,'postgres') as admin:
    assert one(admin,'SELECT inet_server_addr() IS NULL') and one(admin,"SHOW listen_addresses")=='' and one(admin,'SELECT count(*) FROM pg_database WHERE NOT datistemplate')==1
    admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(dbname)))
    try:
        with connect(socket,dbname) as owner:
            owner.execute("""CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;""",prepare=False)
            for path,digest in source_plan():owner.execute(pinned(path,digest),prepare=False)
            owner.execute((P/'candidate-core.sql').read_text(),prepare=False)
            print('PASS native PG17 exact migration and settlement candidate compilation',flush=True)
            try:old.exercise_city_commercial_business_chain(owner)
            except Stop:pass
            else:raise AssertionError('positive branch not exercised')
            assert one(owner,'SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations')==0
            assert one(owner,'SELECT count(*) FROM gs_settlement_candidate_private.scope')==0
            print('PASS historical synthetic fixture rollback and zero retained settlement admission')
    finally:admin.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(dbname)))
