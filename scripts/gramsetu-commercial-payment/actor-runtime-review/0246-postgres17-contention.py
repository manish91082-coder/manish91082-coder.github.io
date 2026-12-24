"""One actual PostgreSQL17 contention case, disposable Unix socket only. No network/host/prod."""
from pathlib import Path
import hashlib, hmac, json, os, re, stat, sys, threading, time, types
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor
import psycopg
from psycopg import sql

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
BASELINE_SHA='c27335e2dd0a4f88341c8015e51904dda4bc1cb781a2929623df84d7c3c00290'
PRIOR_RUNNER_SHA='9e3cf0b79c131d814b3d90c5120d79f87e39bf26a1684eed5e9b310beafb61a4'
SOURCE_0246_SHA='638eb9bd5180c746295f9892eb3d20b695de9f231a311f151f9225397202adeb'
ACTOR_FIXTURE_SHA='2d992870887b59134809c81ab1b96af1b777f8e8b1707ab7d27778576e8e3509'
BATCH_FIXTURE_SHA='4d89aedb568867275e96d56e2027c61496a688475e02aa9278e8a9444bc8cfbb'
ROLE='gs_test_seller_decline'
sha=lambda b:hashlib.sha256(b).hexdigest()
def pinned(path,expected):
    b=path.read_bytes();assert sha(b)==expected, f'source SHA mismatch: {path.name}'
    return b.decode('utf8')
def source_plan():
    baseline=json.loads(pinned(HERE/'baseline-sha256.json',BASELINE_SHA))
    assert baseline['commit']=='7b8e179e8fdbce47b08e1633dc6b1db4e3424154' and len(baseline['files'])==132
    base=ROOT/'gramsetu/marketplace/db'
    result=[]
    for f in baseline['files']:
        assert re.fullmatch(r'(?:[a-zA-Z0-9_-]+/)*[0-9]{4}_[a-zA-Z0-9_-]+\.sql',f['path'])
        result.append((base/f['path'],f['sha256']))
    prior=pinned(HERE/'0246-runner.mjs',PRIOR_RUNNER_SHA)
    match=re.search(r'const exactPrior=(\{[^\n]*\});',prior);assert match
    m=json.loads(match.group(1));assert len(m)==41
    ordered=sorted(m.items(),key=lambda x:Path(x[0]).name)
    for i,(relative,expected) in enumerate(ordered,205):
        assert re.fullmatch(r'(?:increment-[0-9-]+/)?[0-9]{4}_[a-zA-Z0-9_-]+\.sql',relative)
        assert int(Path(relative).name[:4])==i
        result.append((HERE/relative,expected))
    result.append((HERE/'0246_city_seller_decline_test.sql',SOURCE_0246_SHA))
    return result

def setup_fixture():
    # Only exact already-reviewed synthetic fixtures reused. The two explicit
    # transaction boundaries become COMMIT solely inside fresh disposable DB,
    # because competing PG sessions must see fixture rows. All other nested
    # rollback negatives remain unchanged. No persistent or actual user data.
    actor=pinned(HERE/'gramsetu_city_commercial_fixture.py',ACTOR_FIXTURE_SHA)
    assert actor.count('with db.transaction(force_rollback=True):')==1
    actor=actor.replace('with db.transaction(force_rollback=True):','with db.transaction():').replace('from review_local_errors import Jsonb','from psycopg.types.json import Jsonb')
    module=types.ModuleType('gramsetu_city_commercial_fixture')
    module.__file__=str(HERE/'gramsetu_city_commercial_fixture.py')
    exec(compile(actor,module.__file__,'exec'),module.__dict__)
    sys.modules[module.__name__]=module
    batch=pinned(HERE/'0246-fixture.py',BATCH_FIXTURE_SHA)
    batch=batch.replace('from review_local_errors import DBError,Jsonb','from psycopg import Error as DBError\nfrom psycopg.types.json import Jsonb')
    marker='        # 0246 local independently signed, owner-only grants in nested rollback;'
    assert batch.count(marker)==1
    before,after=batch.split(marker,1)
    assert after.count('            gb=grant(b,staff,member,franchise,scope_f,slot2)')==1
    after=after.split('            gb=grant(b,staff,member,franchise,scope_f,slot2)',1)[0]
    assert after.count('        with db.transaction(force_rollback=True):')>=1
    after=after.replace('        with db.transaction(force_rollback=True):','        with db.transaction():',1)
    batch=before+marker+after+'''            gb=grant(b,staff,member,franchise,scope_f,slot2)
            return {"a":a,"b":b,"grant":gb,"actor":staff,"key":key,"session":sess,
                    "slot_a":slot,"slot_b":slot2,"lot_a":lot,"lot_b":child,
                    "hold_a":val("SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",(a,)),
                    "hold_b":val("SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",(b,))}
'''
    namespace={}
    exec(compile(batch,'reviewed 0246 fixture with local disposable committed boundary','exec'),namespace)
    return namespace['exercise_city_commercial_pickup_batch']

def connect(socket,dbname):
    assert dbname=='postgres' or re.fullmatch(r'gramsetu_stock_test_[a-f0-9]{12}',dbname)
    return psycopg.connect(host=str(socket),port=5432,user='postgres',dbname=dbname,
        connect_timeout=3,sslmode='disable',password='',passfile='/dev/null',autocommit=True,options='-c statement_timeout=12000 -c lock_timeout=7000 -c idle_in_transaction_session_timeout=15000')

def one(c,s,*params):return c.execute(s,params).fetchone()[0]
def snapshot(c,f):
    v=lambda s,*a:one(c,s,*a)
    result={}
    for k in ('a','b'):
        result[k]={
            'status':v('SELECT order_status FROM marketplace.orders WHERE id=%s',f[k]),
            'hold':c.execute('SELECT released_at IS NOT NULL,consumed_at IS NOT NULL FROM marketplace.stock_reservations WHERE id=%s',(f['hold_'+k],)).fetchone(),
            'lot':v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',f['lot_'+k]),
            'slot':v('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',f['slot_'+k]),
            'release_count':v("SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type='STOCK_RESERVATION' AND reference_id=%s AND movement_type='RELEASE'",f['hold_'+k]),
            'assignment':v('SELECT a.assignment_status FROM marketplace.assisted_pickup_plans p JOIN marketplace.partner_assignments a ON a.id=p.pickup_assignment_id WHERE p.stock_reservation_id=%s AND a.order_id=%s',f['hold_'+k],f[k]),
            'decline_event_count':v("SELECT count(*) FROM marketplace.order_events WHERE order_id=%s AND previous_status='ORDER_CREATED' AND next_status='SELLER_REJECTED' AND event_note='CITY_COMMERCIAL_SELLER_DECLINED'",f[k]),
            'decision':c.execute('SELECT grant_id,actor_id,request_id,hold_id,slot_id,session_sha,reason,quantity FROM gramsetu_decline_private.decisions WHERE order_id=%s',(f[k],)).fetchone(),
        }
    result['finance']=tuple(v('SELECT count(*) FROM marketplace.'+t) for t in ('payments','commercial_payment_intents','commercial_capture_journal','commercial_provider_evidence'))
    result['decisions']=v('SELECT count(*) FROM gramsetu_decline_private.decisions')
    return result

def decline(c,dbname,f,request,started=None):
    c.execute('SET SESSION AUTHORIZATION '+ROLE)
    ch=one(c,'SELECT gramsetu_decline_runtime.challenge(%s)',f['grant'])
    pid=one(c,'SELECT pg_backend_pid()');xid=one(c,'SELECT pg_current_xact_id()::text')
    assert ch['pid']==pid and ch['xid']==xid
    expiry=int(time.time())+18
    msg='|'.join(map(str,['GS-TEST-SELLER-DECLINE-v1',dbname,ROLE,f['grant'],ch['review_sha'],ch['key_sha'],ch['xid'],ch['pid'],f['actor'],f['b'],request,'SELLER_DECLINED',f['session'],expiry])).encode()
    mac=hmac.new(f['key'],msg,'sha256').hexdigest()
    if started:started.set()
    return one(c,'SELECT gramsetu_decline_runtime.decline(%s,%s,%s,%s,%s,%s,%s,%s)',f['grant'],f['actor'],f['b'],request,'SELLER_DECLINED',f['session'],expiry,mac),(xid,pid)

def contention(socket,dbname,owner,f):
    before=snapshot(owner,f);assert before['a']['status']=='SELLER_ACCEPTED' and before['b']['status']=='ORDER_CREATED'
    assert before['a']['hold']==(False,False) and before['b']['hold']==(False,False)
    assert before['a']['lot']==before['b']['lot']==before['a']['slot']==before['b']['slot']==0
    assert before['decisions']==0 and before['finance']==(0,0,0,0)
    assert before['a']['assignment'] in ('ACCEPTED','ASSIGNED') and before['b']['assignment'] in ('ACCEPTED','ASSIGNED')
    assert before['a']['decline_event_count']==before['b']['decline_event_count']==0 and before['a']['decision'] is None and before['b']['decision'] is None
    request=uuid4();started=threading.Event()
    with connect(socket,dbname) as a,connect(socket,dbname) as b,ThreadPoolExecutor(max_workers=1) as pool:
        pa,pb=one(a,'SELECT pg_backend_pid()'),one(b,'SELECT pg_backend_pid()')
        assert pa!=pb
        a.execute('BEGIN');a.execute("SET LOCAL statement_timeout='8s'");a.execute("SET LOCAL lock_timeout='6s'")
        try:
            result_a,proof_a=decline(a,dbname,f,request);assert result_a['status']=='SELLER_REJECTED' and proof_a[1]==pa
            # Independent owner snapshot must not see any A uncommitted mutation.
            assert snapshot(owner,f)==before
            def worker():
                b.execute('BEGIN');b.execute("SET LOCAL statement_timeout='8s'");b.execute("SET LOCAL lock_timeout='6s'")
                try:
                    result=decline(b,dbname,f,request,started)
                    b.execute('COMMIT');return result
                except BaseException:
                    b.execute('ROLLBACK');raise
            future=pool.submit(worker)
            assert started.wait(2.5),'worker did not reach exact decline statement'
            until=time.monotonic()+3
            blocked=False
            while time.monotonic()<until:
                if future.done():raise AssertionError('second transaction finished without observed waiting')
                blockers=one(owner,'SELECT pg_blocking_pids(%s)',pb)
                if pa in blockers:blocked=True;break
                time.sleep(.05)
            assert blocked,'exact first backend was not observed blocking second'
            # A rollback, not commit: B must do the canonical release once.
            a.execute('ROLLBACK')
            result_b,proof_b=future.result(timeout=6)
            assert result_b==result_a and proof_b[1]==pb and proof_a[0]!=proof_b[0]
            print('PASS real PostgreSQL two distinct backends, pg_blocking_pids proved exact contention, A rollback and B same request committed')
        finally:
            if a.info.transaction_status!=psycopg.pq.TransactionStatus.IDLE:a.execute('ROLLBACK')
        after=snapshot(owner,f)
        assert after['a']==before['a']
        assert after['b']=={'status':'SELLER_REJECTED','hold':(True,False),'lot':1,'slot':1,'release_count':1,'assignment':'CANCELLED','decline_event_count':1,
            'decision':(f['grant'],f['actor'],request,f['hold_b'],f['slot_b'],f['session'],'SELLER_DECLINED',1)}
        assert after['finance']==before['finance'] and after['decisions']==1
        # A third fresh backend exact replay cannot emit another release or journal.
        with connect(socket,dbname) as replay:
            with replay.transaction():
                replay_result,proof_replay=decline(replay,dbname,f,request)
                assert replay_result==result_b and proof_replay[0] not in (proof_a[0],proof_b[0]) and proof_replay[1] not in (pa,pb)
        assert snapshot(owner,f)==after
        print('PASS exact challenge XID/PID per distinct backend, one B immutable decision/actor/request/hold/session, one decline event and B assignment cancelled/stock/slot release, accepted sibling unchanged, no financial changes, fresh replay inert')

def main():
    # Only script-created disposable database on isolated local socket.
    if len(sys.argv)==2 and sys.argv[1]=='--validate-source-only':
        for path,digest in source_plan():pinned(path,digest)
        setup_fixture()
        print('PASS exact source manifest and syntax transformations only (no database)')
        return
    assert len(sys.argv)==2,'explicit Unix socket path required'
    socket=Path(sys.argv[1])
    assert socket.is_absolute() and socket.name=='socket' and socket.parent.name.startswith('gramsetu-pg17-0246.') and socket==socket.resolve() and socket.parent.parent==Path('/tmp')
    assert stat.S_ISSOCK((socket/'.s.PGSQL.5432').stat().st_mode)
    dbname='gramsetu_stock_test_'+uuid4().hex[:12];created=False
    with connect(socket,'postgres') as admin:
        assert one(admin,'SELECT current_setting(\'server_version_num\')')=='170012'
        assert one(admin,"SHOW listen_addresses")==''
        assert one(admin,'SELECT inet_server_addr() IS NULL') is True
        assert one(admin,'SELECT current_user')=='postgres'
        assert one(admin,"SELECT to_regnamespace('marketplace') IS NULL") is True
        assert one(admin,"SELECT count(*) FROM pg_database WHERE NOT datistemplate")==1
        assert one(admin,"SELECT count(*) FROM pg_roles WHERE rolname IN('authenticated','anonymous','gs_test_seller_decline')")==0
        assert '/socket' in one(admin,'SHOW unix_socket_directories').split(',') or '/socket' in [x.strip() for x in one(admin,'SHOW unix_socket_directories').split(',')]
        try:
            admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(dbname)));created=True
            with connect(socket,dbname) as owner:
                owner.execute("""CREATE ROLE authenticated NOLOGIN; CREATE ROLE anonymous NOLOGIN;
                  CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);
                  CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;""",prepare=False)
                for path,digest in source_plan():
                    try:owner.execute(pinned(path,digest),prepare=False)
                    except psycopg.Error as exc:raise RuntimeError(f'real PG exact migration compatibility failed {path.name}, SQLSTATE {exc.sqlstate}') from None
                print('PASS PostgreSQL17.12 exact 132 foundational + 41 reviewed + 0246 SQL source replay')
                assert one(owner,"SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()") is False
                assert one(owner,'SELECT rolcanlogin FROM pg_roles WHERE rolname=%s',ROLE) is False
                f=setup_fixture()(owner)
                assert one(owner,'SELECT count(*) FROM gramsetu_test_private.profiles')==0
                contention(socket,dbname,owner,f)
        finally:
            if created:admin.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(dbname)))
    print('PASS isolated disposable database dropped; no hosted or real payment evidence')
if __name__=='__main__':main()
