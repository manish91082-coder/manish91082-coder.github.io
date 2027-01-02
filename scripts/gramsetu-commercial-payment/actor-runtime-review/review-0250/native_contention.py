"""Genuine PG17 two-backend 0248 owner-only scope read/revoke. Fresh isolated socket, no signed issuer."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor
import ast, importlib.util, json, re, stat, sys, threading, time, types
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

HERE=Path(__file__).resolve().parent
P=HERE.parent
def pin(path,digest): 
    data=path.read_bytes()
    assert sha256(data).hexdigest()==digest,path.name
    return data.decode()
SOURCE_0246='c788d3668de2d9001cccbe1606add011606a144f5b7ebc0db0af784587e416a3'
SOURCE_0248_FIXTURE='3fe467bf80f56b4d0c98aaf5c629561c7fbf43ef73c6c29e73e6279b565b1a4d'
SOURCE_0248='5d0aeb10c829f2e775c1ecdce52f495464926ee0653cea24c1cdc88bcdb3795e'
SOURCE_0247='c877fe7cf0258f8876c5ce535f79179549701fd8a039a4be0c36c1d3dcd057e3'
def source_plan():
    p=P/'0246-postgres17-contention.py'
    code=pin(p,SOURCE_0246)
    ns={'__file__':str(p),'__name__':'pinned_pg17_0246'}
    exec(compile(code,str(p),'exec'),ns)
    return ns['source_plan']()+[(P/'review-0247/0247_city_home_recovery_work_projection.sql',SOURCE_0247),(P/'review-0248/0248_city_stock_role_scope_TEST.sql',SOURCE_0248)]

def setup_fixture():
    actor=pin(P/'gramsetu_city_commercial_fixture.py','2d992870887b59134809c81ab1b96af1b777f8e8b1707ab7d27778576e8e3509')
    assert actor.count('with db.transaction(force_rollback=True):')==1
    # Only outer fixture commits so independent sessions can see synthetic rows.
    actor=actor.replace('with db.transaction(force_rollback=True):','with db.transaction():').replace('from review_local_errors import Jsonb','from psycopg.types.json import Jsonb')
    module=types.ModuleType('gramsetu_city_commercial_fixture')
    module.__file__=str(P/'gramsetu_city_commercial_fixture.py');exec(compile(actor,module.__file__,'exec'),module.__dict__);sys.modules[module.__name__]=module
    batch=pin(P/'0246-fixture.py','2840f84cb7cfcb5f224995c3501d9134e3eadba121f1ab44c1646f0e3e856c3a')
    batch=batch.replace('from review_local_errors import DBError,Jsonb','from psycopg import Error as DBError\nfrom psycopg.types.json import Jsonb')
    marker='        # Distinct reviewed F listing references'
    assert batch.count(marker)==1
    batch=batch.split(marker)[0]+'        return run_scope_reviewer(db,f,sku,source_lot,lot,child,receiver,receiver_member,staff,member,route_transfer,purchase,review)\n'
    original=pin(P/'review-0248/role_fixture.py',SOURCE_0248_FIXTURE)
    funcs=[n for n in ast.parse(original).body if isinstance(n,ast.FunctionDef) and n.name=='run_scope_reviewer'];assert len(funcs)==1
    scope=ast.get_source_segment(original,funcs[0])
    scope+='\n    return dict(actor=u,seller=own,franchise=custody,distributor=d,title=retail,title_actor=staff,franchise_grant=c,distributor_grant=c2,franchise_member=member,distributor_member=dist_m,purchase=purchase)\n'
    ns={'DBError':psycopg.Error,'uuid4':uuid4};exec(compile(scope,'pinned 0248 scope fixture return only','exec'),ns)
    exec(compile(batch,'pinned 0246 actual fixture prefix','exec'),ns)
    return ns['exercise_city_commercial_pickup_batch']

def connect(socket,dbname):
    assert dbname=='postgres' or re.fullmatch(r'gramsetu_stock_test_[a-f0-9]{12}',dbname)
    return psycopg.connect(host=str(socket),port=5432,user='postgres',dbname=dbname,
        connect_timeout=3,sslmode='disable',password='',passfile='/dev/null',autocommit=True,
        options='-c statement_timeout=12000 -c lock_timeout=7000 -c idle_in_transaction_session_timeout=15000')
def one(c,q,*a):return c.execute(q,a).fetchone()[0]
Q='SELECT gramsetu_stock_scope_review_private.read_bound_lot_v1(%s,%s)'
def read(c,handle,actor):return one(c,Q,handle,actor)
def deny(c,handle,actor):
    try:read(c,handle,actor)
    except psycopg.Error as e:assert e.sqlstate=='42501',e
    else:raise AssertionError('unexpected scope allowed')
def snapshot(c):
    return c.execute("""SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
     (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.inventory_movements),
     (SELECT count(*) FROM marketplace.inventory_lots),(SELECT coalesce(sum(quantity_available),0) FROM marketplace.inventory_lots),
     (SELECT count(*) FROM marketplace.city_commercial_live_launch_releases)""").fetchone()
def contention(socket,dbname,observer,h,actor,expected,update,args,unrelated,description):
    started=threading.Event()
    with connect(socket,dbname) as a,connect(socket,dbname) as b,ThreadPoolExecutor(max_workers=1) as pool:
        pa,pb=one(a,'SELECT pg_backend_pid()'),one(b,'SELECT pg_backend_pid()');assert pa!=pb
        a.execute('BEGIN')
        try:
            assert read(a,h,actor)['scope_kind']==expected
            def worker():
                b.execute('BEGIN')
                try:
                    started.set()
                    val=b.execute(update,args).rowcount
                    b.execute('COMMIT')
                    return val
                except BaseException:
                    b.execute('ROLLBACK');raise
            future=pool.submit(worker)
            assert started.wait(2)
            until=time.monotonic()+3;blocked=False
            while time.monotonic()<until:
                if future.done():raise AssertionError('revocation completed without observed read lock: '+description)
                if pa in one(observer,'SELECT pg_blocking_pids(%s)',pb):blocked=True;break
                time.sleep(.05)
            assert blocked,description
            # Independent actor role switch works while revocation of different scope waits.
            for ref,who,kind in unrelated:
                assert read(observer,ref,who)['scope_kind']==kind
            a.execute('COMMIT')
            assert future.result(timeout=6)==1
        finally:
            if a.info.transaction_status!=psycopg.pq.TransactionStatus.IDLE:a.execute('ROLLBACK')
        deny(observer,h,actor)
        for ref,who,kind in unrelated:assert read(observer,ref,who)['scope_kind']==kind
        print('PASS PG17 actual backend blocker observed; committed revocation denies fresh read; unrelated role works: '+description)

def main():
    if len(sys.argv)==2 and sys.argv[1]=='--validate-source-only':
        plan=source_plan(); assert len(plan)==176
        for path,digest in plan:pin(path,digest)
        setup_fixture()
        print('PASS exact 176 SQL sources, canonical fixture source pins and transformed syntax only; no database')
        return
    assert len(sys.argv)==2
    socket=Path(sys.argv[1])
    assert socket.is_absolute() and socket.name=='socket' and socket.parent.name.startswith('gramsetu-pg17-0250.') and socket==socket.resolve() and socket.parent.parent==Path('/tmp')
    assert stat.S_ISSOCK((socket/'.s.PGSQL.5432').stat().st_mode)
    dbname='gramsetu_stock_test_'+uuid4().hex[:12];created=False
    with connect(socket,'postgres') as admin:
        assert one(admin,"SELECT current_setting('server_version_num')")=='170012'
        assert one(admin,"SHOW listen_addresses")==''
        assert one(admin,'SELECT inet_server_addr() IS NULL') is True
        assert one(admin,'SELECT current_user')=='postgres'
        assert one(admin,"SELECT to_regnamespace('marketplace') IS NULL") is True
        assert one(admin,"SELECT count(*) FROM pg_database WHERE NOT datistemplate")==1
        assert one(admin,"SELECT count(*) FROM pg_roles WHERE rolname IN('authenticated','anonymous','gs_test_seller_decline')")==0
        socket_dirs=[p.strip() for p in one(admin,'SHOW unix_socket_directories').split(',')]
        # Existing approved Docker CI mounts the isolated host socket as /socket.
        assert str(socket) in socket_dirs or '/socket' in socket_dirs
        try:
            admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(dbname)));created=True
            with connect(socket,dbname) as owner:
                owner.execute("""CREATE ROLE authenticated NOLOGIN; CREATE ROLE anonymous NOLOGIN;
                  CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);
                  CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;""",prepare=False)
                for path,hash_ in source_plan():
                    try:owner.execute(pin(path,hash_),prepare=False)
                    except psycopg.Error as exc:raise RuntimeError(f'real PG exact migration compatibility failed {path.name}, SQLSTATE {exc.sqlstate}') from None
                print('PASS PostgreSQL17.12 exact 132 canonical + pinned review 0205–0248 replay')
                assert one(owner,"SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()") is False
                f=setup_fixture()(owner)
                before=snapshot(owner)
                assert before[0:3]==(0,0,0) and before[-1]==0
                u,t=f['actor'],f['title_actor']; own=(f['seller'],u,'SELLER_ORIGINAL')
                dist=(f['distributor'],u,'DISTRIBUTOR_CUSTODY')
                title=(f['title'],t,'FRANCHISE_TITLE')
                # A bound franchise-role read locks its exact registry; distributor and seller same actor remain valid.
                contention(socket,dbname,owner,f['franchise'],u,'FRANCHISE_CUSTODY',"UPDATE gramsetu_stock_scope_review_private.bindings SET revoked_at=clock_timestamp() WHERE id=%s",(f['franchise'],),[own,dist,title],'franchise binding revoke vs same-actor Seller/Distributor role switch')
                # Distributor read locks precise RECEIVE grant, not generic actor or sibling role.
                contention(socket,dbname,owner,f['distributor'],u,'DISTRIBUTOR_CUSTODY',"UPDATE marketplace.city_inventory_custody_authorizations SET revoked_at=clock_timestamp() WHERE id=%s",(f['distributor_grant'],),[own,title],'distributor exact custody grant revoke')
                # Franchise-title role has a distinct authorized operator and binding; registry only.
                contention(socket,dbname,owner,f['title'],t,'FRANCHISE_TITLE',"UPDATE gramsetu_stock_scope_review_private.bindings SET revoked_at=clock_timestamp() WHERE id=%s",(f['title'],),[own],'franchise title binding revoke')
                assert snapshot(owner)==before
                assert one(owner,'SELECT count(*) FROM gramsetu_test_private.profiles')==0
                print('PASS immutable inventory/orders/payment/stock-ledger counts and quantity unchanged; all live gates closed')
        finally:
            if created:admin.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(dbname)))
    print('PASS isolated disposable database dropped')
if __name__=='__main__':main()
