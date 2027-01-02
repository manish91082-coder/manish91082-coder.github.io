"""PG17 socket-only TEST concurrency of exact current HOME COD SQL. No provider or hosted lane."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4,UUID
from secrets import token_hex
from concurrent.futures import ThreadPoolExecutor
import ast,json,re,stat,sys,threading,time,types,os,tempfile,subprocess
HERE=Path(__file__).resolve().parent
P=HERE.parent
if 'GS_REPO_ROOT' in os.environ:
    ROOT=Path(os.environ['GS_REPO_ROOT']).resolve()
    P=ROOT/'scripts/gramsetu-commercial-payment/actor-runtime-review'
else: ROOT=P.parents[2]
D=P/'review-home-cod-daily-refund'
BUILD='2f106192846fa165ece4503fd7465ccc6d0b3022' # exact already-pinned synthetic review identity; not release
def pin(path,digest):
    b=path.read_bytes();assert sha256(b).hexdigest()==digest,path.name
    return b.decode()
def pins():
    return {k:v for v,k in (line.split() for line in (HERE/'SOURCE-PINS.sha256').read_text().splitlines())}
def source(name):
    return pin(P/name,pins()[name])
def plan():
    baseline=json.loads(source('baseline-sha256.json'))
    assert baseline['commit']=='7b8e179e8fdbce47b08e1633dc6b1db4e3424154' and len(baseline['files'])==132
    out=[(ROOT/'gramsetu/marketplace/db'/f['path'],f['sha256']) for f in baseline['files']]
    m=json.loads(re.search(r'const exactPrior=(\{[^\n]*\});',source('0246-runner.mjs')).group(1))
    assert len(m)==41
    out.extend((P/k,v) for k,v in sorted(m.items(),key=lambda x:Path(x[0]).name))
    out.extend((P/k,pins()[k]) for k in ['0246_city_seller_decline_test.sql','review-0247/0247_city_home_recovery_work_projection.sql']+sorted(k for k in pins() if k.startswith('review-home-cod-daily-refund/025') and k.endswith('.sql')))
    assert len(out)==179
    return out
def before(code,marker):
    assert code.count(marker)==1,marker
    return code.split(marker)[0]
def mod(code,name,ns=None):
    module=types.ModuleType(name)
    if ns:module.__dict__.update(ns)
    exec(compile(code,name,'exec'),module.__dict__)
    sys.modules[name]=module
    return module
def adapt(code):
    return code.replace('from review_local_errors import DBError,Jsonb','from psycopg import Error as DBError\nfrom psycopg.types.json import Jsonb').replace('from review_local_errors import DBError','from psycopg import Error as DBError').replace('from review_local_errors import Jsonb','from psycopg.types.json import Jsonb')
def fixtures():
    # Apply exactly the historical approved fixture.patch to the three pinned files
    # in a private temp directory; strip only the post-setup rollback exercises.
    names=['increment-0213-0214/gramsetu_city_commercial_home_checkout_test.py','increment-0219/gramsetu_city_commercial_home_release_test.py','increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py']
    with tempfile.TemporaryDirectory() as temp:
        t=Path(temp)
        for n in names:
            p=t/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(source(n))
        subprocess.run(['patch','--batch','--fuzz=0','-p0','-i',str(D/'fixture.patch')],cwd=t,check=True,capture_output=True)
        home=adapt((t/names[0]).read_text())
        franchise=adapt((t/names[2]).read_text())
        release=adapt((t/names[1]).read_text())
    actor=source('gramsetu_city_commercial_fixture.py')
    assert actor.count('with db.transaction(force_rollback=True):')==1
    actor=adapt(actor.replace('with db.transaction(force_rollback=True):','with db.transaction():'))
    settlement=adapt(source('increment-0213-0214/gramsetu_city_commercial_settlement_test.py'))
    ret=adapt(source('increment-0213-0214/gramsetu_city_commercial_home_return_refund_test.py'))
    disclosure=adapt(source('increment-0213-0214/gramsetu_city_commercial_public_disclosure_test.py'))
    health=adapt(source('increment-0213-0214/gramsetu_city_commercial_ops_health_test.py'))
    receipt=adapt(source('increment-0213-0214/gramsetu_city_commercial_live_receipt_readback_test.py'))
    # Unchanged canonical setup through source/roles/site/stock/title/coverage, but
    # return after committed fixture setup, before later rollback-only scenarios.
    franchise=before(franchise,'        with db.transaction(force_rollback=True):\n            exercise_city_commercial_home_quote')
    franchise+='        return exercise_city_commercial_home_quote(db,dict(buyer=buyer,other=other,customer=customer,verifier=verifier,ops=ops,source_site=fs,offer=scope,lot=lot,foreign_lot=child,retail_offer=scope_f))\n'
    quote=adapt(source('increment-0213-0214/gramsetu_city_commercial_home_quote_test.py'))
    quote=quote.replace('from gramsetu_city_commercial_home_reservation_test import exercise_city_commercial_home_reservation\n','')
    quote=before(quote,'    with db.transaction(force_rollback=True):\n        exercise_city_commercial_home_reservation')
    quote+='    return exercise_city_commercial_home_checkout(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f["lot"]))\n'
    home=before(home,'    from cod_intent import exercise_cod_intent')
    home+='''    # Three additional genuine canonical accepted orders from reviewed stock.
    orders=[o]
    for _ in range(3):
        actor(buyer);q=one(quote,scope,slot,addr)
        order=one(submit,uuid4(),contract,addr,Jsonb(q),sha256(token_hex(32).encode()).hexdigest())
        actor(seller_actor);assert one(accept,order,uuid4())==order;trusted();orders.append(order)
    return prepare_intent(db,orders,contract,buyer,other,seller_actor,verifier,ops,raw_proof)
'''
    home=home.replace('    from secrets import token_hex','    from secrets import token_hex')
    intent=adapt(source('review-home-cod-daily-refund/cod_intent.py'))
    intent=before(intent,'        principal(other);deny')
    # Only enclosing transaction changed, no negative transaction is promoted.
    old='    with db.transaction(force_rollback=True):\n        assert one'
    assert intent.count(old)==1
    intent=intent.replace(old,'    with db.transaction():\n        assert one')
    intent=intent.replace('def exercise_cod_intent(db,o,','def prepare_intent(db,orders,')
    intent=intent.replace("    build='"+BUILD+"';reset()","    o=orders[0];build='"+BUILD+"';reset()")
    for a,b in [("interval '3 minutes'","interval '6 minutes'"),("interval '45 seconds'","interval '5 minutes'"),("interval '2 minutes'","interval '5 minutes'"),("interval '90 seconds'","interval '5 minutes'")]:
        assert intent.count(a)==1
        intent=intent.replace(a,b)
    # cash shift closes before valid_until because actual DB clock increments.
    intent=intent.replace("repeat('1',64),clock_timestamp()+interval '5 minutes'","repeat('1',64),clock_timestamp()+interval '5 minutes 1 second'")
    intent+='''        return dict(orders=orders,contract=contract,buyer=buyer,cash=cash,amount=amount,tech=tech,ops=ops,packet=packet)
'''
    all_code={'gramsetu_city_commercial_fixture':actor,'gramsetu_city_commercial_settlement_test':settlement,'gramsetu_city_commercial_home_return_refund_test':ret,'gramsetu_city_commercial_live_receipt_readback_test':receipt,'gramsetu_city_commercial_public_disclosure_test':disclosure,'gramsetu_city_commercial_home_release_test':release,'gramsetu_city_commercial_ops_health_test':health,'cod_intent_prepared':intent,'gramsetu_city_commercial_home_checkout_test':home,'gramsetu_city_commercial_home_quote_test':quote,'franchise_prepared':franchise}
    # Detect any missing repository-local import, including deferred imports in
    # nested fixture functions, during offline preflight. Do not bypass fixture
    # operations or add a generic repository path to sys.path.
    for name,code in all_code.items():
        compile(code,name,'exec')
        for node in ast.walk(ast.parse(code)):
            if isinstance(node,ast.ImportFrom) and node.module and node.module.startswith(('gramsetu_','cod_','review_local_')):
                assert node.module in all_code, (name,'unpinned local import',node.module)
    return all_code
def prepare(owner,codes):
    for n in ('gramsetu_city_commercial_fixture','gramsetu_city_commercial_settlement_test','gramsetu_city_commercial_live_receipt_readback_test','gramsetu_city_commercial_public_disclosure_test','gramsetu_city_commercial_home_release_test','gramsetu_city_commercial_ops_health_test','gramsetu_city_commercial_home_return_refund_test','cod_intent_prepared'):
        mod(codes[n],n)
    mod(codes['gramsetu_city_commercial_home_checkout_test'],'gramsetu_city_commercial_home_checkout_test',{'prepare_intent':sys.modules['cod_intent_prepared'].prepare_intent})
    mod(codes['gramsetu_city_commercial_home_quote_test'],'gramsetu_city_commercial_home_quote_test')
    f=mod(codes['franchise_prepared'],'franchise_prepared').exercise_city_commercial_franchise_owned_retail(owner)
    assert one(owner,"SELECT count(*) FROM marketplace.orders")==4
    assert one(owner,"SELECT count(*) FROM marketplace.home_cod_test_intent_reviews")==0
    assert one(owner,"SELECT count(*) FROM marketplace.payments")==0
    # Verify actual parent time bounds before any worker starts: 0216 requires
    # cash validity within every reviewed parent. The immutable synthetic
    # release expires after the cash shift; canonical predicates are unchanged.
    assert one(owner,"""SELECT x.valid_until<=least(hr.expires_at,h.valid_until,c.valid_until,cv.expires_at)
      AND sl.valid_until>=x.valid_until AND x.shift_opens_at<=clock_timestamp()
      AND x.shift_closes_at>clock_timestamp() AND x.shift_closes_at<=x.valid_until
      AND (x.shift_opens_at AT TIME ZONE 'Asia/Kolkata')::date=(x.shift_closes_at AT TIME ZONE 'Asia/Kolkata')::date
      FROM marketplace.city_commercial_cash_channel_reviews x
      JOIN marketplace.city_commercial_home_release_reviews hr ON hr.id=x.home_review_id
      JOIN marketplace.city_commercial_home_quote_scopes h ON h.id=x.home_scope_id
      JOIN marketplace.city_commercial_home_contracts c ON c.id=x.home_contract_id
      JOIN marketplace.city_commercial_delivery_coverage_reviews cv ON cv.id=x.coverage_review_id
      JOIN marketplace.city_commercial_home_slot_reviews sl ON sl.slot_id=x.home_slot_id
      WHERE x.id=%s""",f['cash']) is True
    verdict=one(owner,"SELECT marketplace.assess_city_commercial_cash_channel_foundation(%s,%s)",f['cash'],BUILD)
    assert verdict['release_status']=='HOME_COD_REVIEWED_RUNTIME_NOT_AUTHORIZED'
    assert all(verdict[k] is False for k in ('allowed','home_cod_enabled','receipt_issuance_enabled','ledger_posting_enabled'))
    print('PASS actual parent time bounds and nonauthorizing cash foundation before contention')
    return f
def connect(socket,dbname):
    assert dbname=='postgres' or re.fullmatch(r'gramsetu_stock_test_[a-f0-9]{12}',dbname)
    return psycopg.connect(host=str(socket),port=5432,user='postgres',dbname=dbname,connect_timeout=3,sslmode='disable',password='',passfile='/dev/null',autocommit=True,options='-c statement_timeout=12000 -c lock_timeout=7000 -c idle_in_transaction_session_timeout=15000')
def one(c,q,*args):return c.execute(q,args).fetchone()[0]
def packet(c,f,order,cash=None):
    p=uuid4()
    c.execute("""INSERT INTO marketplace.home_cod_test_intent_packets(id,order_id,cash_review_id,buyer_id,expected_minor,receipt_control_sha256,depot_control_sha256,daily_control_sha256,tech_id,ops_id,created_at,expires_at) VALUES(%s,%s,%s,%s,%s,repeat('a',64),repeat('d',64),repeat('1',64),%s,%s,clock_timestamp(),clock_timestamp()+interval '5 minutes')""",(p,order,cash or f['cash'],f['buyer'],f['amount'],f['tech'],f['ops']))
    return p
def intent(c,f,p,request):
    one(c,"SELECT set_config('request.jwt.claim.sub',%s,true)",str(f['buyer']))
    return one(c,"SELECT marketplace.review_home_cod_test_intent(%s,%s,%s,%s,true)",p,request,f['amount'],BUILD)
def claim(c,f,order):
    account=one(c,"""SELECT a.provider_account_id FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=h.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id WHERE h.order_id=%s""",order)
    return one(c,"SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,'test')",f['buyer'],order,account)
def revoke(c,p):
    return c.execute("INSERT INTO marketplace.home_cod_test_intent_revocations(packet_id,reason_sha256) VALUES(%s,repeat('e',64))",(p,)).rowcount
def checked_intent(v):assert v['status']=='TEST_INTENT_REVIEWED_NOT_PAYABLE' and v['cash_enabled'] is False
def race(socket,db,observer,first,second,expected,a_check,label):
    with connect(socket,db) as a,connect(socket,db) as b,ThreadPoolExecutor(max_workers=1) as pool:
        pa,pb=one(a,'SELECT pg_backend_pid()'),one(b,'SELECT pg_backend_pid()');assert pa!=pb
        a.execute('BEGIN');started=threading.Event()
        try:
            a_check(first(a))
            def worker():
                b.execute('BEGIN')
                try:
                    started.set();v=second(b);b.execute('COMMIT');return ('OK',v)
                except psycopg.Error as e:
                    b.execute('ROLLBACK');return (e.sqlstate,None)
            future=pool.submit(worker);assert started.wait(2)
            until=time.monotonic()+3;blocked=False
            while time.monotonic()<until:
                assert not future.done(),label+' completed before blocking'
                if pa in one(observer,'SELECT pg_blocking_pids(%s)',pb):blocked=True;break
                time.sleep(.05)
            assert blocked,label+' no actual blocker'
            a.execute('COMMIT')
            state,v=future.result(timeout=8);assert state==expected,(label,state,expected)
            if expected=='OK':assert v==1
        finally:
            if a.info.transaction_status!=psycopg.pq.TransactionStatus.IDLE:a.execute('ROLLBACK')
    print('PASS PG17 pg_blocking_pids actual committed race '+label+' -> '+expected)
def check_counts(c,o,intents,payments,revokes,p):
    assert one(c,"SELECT count(*) FROM marketplace.home_cod_test_intent_reviews WHERE order_id=%s",o)==intents
    assert one(c,"SELECT count(*) FROM marketplace.payments WHERE order_id=%s AND payment_status='PENDING'",o)==payments
    assert one(c,"SELECT count(*) FROM marketplace.commercial_payment_intents WHERE order_id=%s",o)==payments
    assert one(c,"SELECT count(*) FROM marketplace.order_events WHERE order_id=%s AND next_status='PAYMENT_PENDING'",o)==payments
    assert one(c,"SELECT count(*) FROM marketplace.home_cod_test_intent_revocations WHERE packet_id=%s",p)==revokes
    assert one(c,"SELECT order_status FROM marketplace.orders WHERE id=%s",o)==('PAYMENT_PENDING' if payments else 'SELLER_ACCEPTED')
def stock(c):
    return c.execute("""SELECT (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.fulfilment_slot_holds),(SELECT coalesce(sum(quantity_available),0) FROM marketplace.inventory_lots),(SELECT coalesce(sum(remaining_quantity),0) FROM marketplace.fulfilment_slot_capacity),(SELECT count(*) FROM marketplace.inventory_movements)""").fetchone()
def no_money(c):
    for t in ('commercial_capture_journal','home_cod_test_customer_receipts','city_commercial_home_handovers','city_commercial_live_launch_releases','refunds'):
        assert one(c,'SELECT count(*) FROM marketplace.'+t)==0
    assert one(c,"SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()") is False
def abcd(socket,db,c,f):
    before=stock(c);a,b,d,e=f['orders'];pa=f['packet'];pb,pd,pe=(packet(c,f,o) for o in (b,d,e))
    race(socket,db,c,lambda x:intent(x,f,pa,uuid4()),lambda x:claim(x,f,a),'55000',checked_intent,'A intent wins vs claim')
    check_counts(c,a,1,0,0,pa)
    def claim_ok(v):assert v['state']=='CLAIMED' and v['amountMinor']==f['amount']
    race(socket,db,c,lambda x:claim(x,f,b),lambda x:intent(x,f,pb,uuid4()),'42501',claim_ok,'B claim wins vs intent')
    check_counts(c,b,0,1,0,pb)
    def rev_ok(v):assert v==1
    race(socket,db,c,lambda x:revoke(x,pd),lambda x:intent(x,f,pd,uuid4()),'42501',rev_ok,'C revoke first')
    check_counts(c,d,0,0,1,pd)
    req=uuid4()
    race(socket,db,c,lambda x:intent(x,f,pe,req),lambda x:revoke(x,pe),'OK',checked_intent,'D intent first, revocation follows')
    check_counts(c,e,1,0,1,pe)
    with c.transaction(force_rollback=True):
        try:intent(c,f,pe,req)
        except psycopg.Error as err:assert err.sqlstate=='42501'
        else:raise AssertionError('revoked replay permitted')
    assert stock(c)==before;no_money(c)
def ef(socket,db,c,f):
    before=stock(c);a,b,d,e=f['orders'];pa=f['packet'];other=uuid4()
    c.execute("""INSERT INTO marketplace.city_commercial_cash_channel_reviews SELECT (jsonb_populate_record(NULL::marketplace.city_commercial_cash_channel_reviews,to_jsonb(x)||jsonb_build_object('id',%s::uuid,'private_ledger_reference',%s::uuid,'private_release_reference',%s::uuid))).* FROM marketplace.city_commercial_cash_channel_reviews x WHERE id=%s""",(other,uuid4(),uuid4(),f['cash']))
    pother=packet(c,f,b,other)
    race(socket,db,c,lambda x:intent(x,f,pa,uuid4()),lambda x:intent(x,f,pother,uuid4()),'55000',checked_intent,'F same collector-day two separate exact reviews')
    check_counts(c,a,1,0,0,pa);check_counts(c,b,0,0,0,pother)
    pb,pd,pe=(packet(c,f,o) for o in (b,d,e))
    with c.transaction():checked_intent(intent(c,f,pb,uuid4()))
    race(socket,db,c,lambda x:intent(x,f,pd,uuid4()),lambda x:intent(x,f,pe,uuid4()),'55000',checked_intent,'E final exact same-review order/amount cap')
    check_counts(c,b,1,0,0,pb);check_counts(c,d,1,0,0,pd);check_counts(c,e,0,0,0,pe)
    assert c.execute("SELECT count(*),sum(amount_minor) FROM marketplace.home_cod_test_intent_reviews WHERE cash_review_id=%s",(f['cash'],)).fetchone()==(3,9600)
    assert stock(c)==before;no_money(c)
def exact_socket_directories(value):
    paths=[p.strip() for p in value.split(',')]
    return len(paths)==2 and set(paths)=={'/var/run/postgresql','/socket'}

def main():
    for n,digest in pins().items():pin(P/n,digest)
    p=plan()
    for path,digest in p:pin(path,digest)
    codes=fixtures()
    if sys.argv[1:]==['--validate-source-only']:
        assert exact_socket_directories('/var/run/postgresql,/socket')
        assert exact_socket_directories('/var/run/postgresql, /socket')
        assert not exact_socket_directories('/var/run/postgresql,/socket,/unexpected')
        assert not exact_socket_directories('/var/run/postgresql,/wrong')
        assert not exact_socket_directories('/socket,/socket')
        print('PASS exact 179 SQL + fixture hashes, exact patch and transformed Python syntax and exact socket-list parse only; PG17 unexecuted');return
    global psycopg
    import psycopg
    from psycopg import sql
    assert len(sys.argv)==2
    socket=Path(sys.argv[1]);assert socket.is_absolute() and socket==socket.resolve() and socket.name=='socket' and socket.parent.parent==Path('/tmp') and socket.parent.name.startswith('gramsetu-pg17-home-cod.')
    assert stat.S_ISSOCK((socket/'.s.PGSQL.5432').stat().st_mode)
    with connect(socket,'postgres') as admin:
        assert one(admin,"SELECT current_setting('server_version_num')")=='170012'
        assert one(admin,'SHOW listen_addresses')=='' and one(admin,'SELECT inet_server_addr() IS NULL') is True and one(admin,'SELECT current_user')=='postgres'
        assert one(admin,"SELECT count(*) FROM pg_database WHERE NOT datistemplate")==1 and one(admin,"SELECT to_regnamespace('marketplace') IS NULL") is True
        assert one(admin,"SELECT count(*) FROM pg_roles WHERE rolname IN('authenticated','anonymous')")==0
        # PostgreSQL preserves the comma spacing from the server setting. The
        # workflow uses two exact container paths, and still requires Unix-only.
        assert exact_socket_directories(one(admin,'SHOW unix_socket_directories'))
        role_names=sorted({r for path,digest in p for r in re.findall(r'^\s*CREATE ROLE ([a-z_][a-z0-9_]*) ',pin(path,digest),flags=re.M)})
        assert all(r.startswith(('gs_','gramsetu_')) for r in role_names)
        assert one(admin,'SELECT count(*) FROM pg_roles WHERE rolname=ANY(%s)',role_names)==0
        admin.execute('CREATE ROLE authenticated NOLOGIN; CREATE ROLE anonymous NOLOGIN',prepare=False)
        for case in (abcd,ef):
            db='gramsetu_stock_test_'+uuid4().hex[:12];created=False
            try:
                admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(db)));created=True
                with connect(socket,db) as owner:
                    owner.execute("""CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text); CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;""",prepare=False)
                    for path,digest in p:
                        try:owner.execute(pin(path,digest),prepare=False)
                        except psycopg.Error as err:raise RuntimeError(f'PG17 migration failure {path.name} SQLSTATE {err.sqlstate}') from None
                    # Preserve natural same-day window; no clock override.
                    remain=one(owner,"SELECT extract(epoch FROM (((date_trunc('day',clock_timestamp() AT TIME ZONE 'Asia/Kolkata')+interval '1 day') AT TIME ZONE 'Asia/Kolkata')-clock_timestamp()))")
                    if remain<420:time.sleep(float(remain)+2)
                    try:
                        f=prepare(owner,codes);case(socket,db,owner,f)
                    except psycopg.Error as err:raise RuntimeError(f'PG17 fixture or race failure {case.__name__} SQLSTATE {err.sqlstate}') from None
            finally:
                if created:
                    admin.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(db)))
                    # Only exact reviewed migration-defined roles, from this fresh
                    # isolated cluster, are removed before the next fresh case.
                    names=sorted({r for path,digest in p for r in re.findall(r'^\s*CREATE ROLE ([a-z_][a-z0-9_]*) ',pin(path,digest),flags=re.M)})
                    for n in names:assert n.startswith(('gs_','gramsetu_'))
                    if names:admin.execute(sql.SQL('DROP ROLE IF EXISTS {}').format(sql.SQL(', ').join(map(sql.Identifier,names))))
    print('PASS fresh isolated PG17 databases dropped; no provider calls/captures')
if __name__=='__main__':main()
