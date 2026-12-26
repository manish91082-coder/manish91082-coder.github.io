#!/usr/bin/env python3
"""Native PG17 socket-only provider TEST claim concurrency. No provider or actual IDs."""
import argparse, hashlib, pathlib, sys, re, time, threading
ROOT=pathlib.Path(__file__).resolve().parent
H=lambda s:hashlib.sha256(s.encode()).hexdigest()
SQL=ROOT/'claim-store-synthetic.sql'
PIN="9e2b950448f70f9a395467a5b77f469cc191f1e7e4a0137940bd57fe3bf96cb8"
def validate():
    raw=SQL.read_bytes()
    assert hashlib.sha256(raw).hexdigest()==PIN, "fixture bytes drift"
    assert re.findall(rb"prj_[A-Za-z0-9]+",raw)==[b'prj_SYNTHETICCLAIM']
    assert b'NOLOGIN' in raw and b'SECURITY DEFINER SET search_path=pg_catalog,gs_provider_only_test' in raw
    print('PASS exact synthetic SQL derivative pin and isolated scope',flush=True)
def run(socket):
    import psycopg
    from psycopg import errors
    path=pathlib.Path(socket).resolve()
    assert path.is_dir() and (path/'.s.PGSQL.5432').is_socket(), "local Unix socket required"
    def connect(user):
        return psycopg.connect(host=str(path),port=5432,dbname='postgres',user=user,connect_timeout=3,options='-c statement_timeout=8000 -c lock_timeout=6000 -c idle_in_transaction_session_timeout=12000')
    def expect_denied(c,sql):
        try:
            c.execute(sql)
        except errors.InsufficientPrivilege:
            c.rollback();return
        raise AssertionError('privilege unexpectedly allowed')
    admin=connect('postgres');admin.autocommit=True
    assert admin.execute("SHOW server_version_num").fetchone()[0]=='170012'
    assert admin.execute("SHOW listen_addresses").fetchone()[0]==''
    assert admin.execute("SELECT inet_client_addr() IS NULL").fetchone()[0]
    admin.execute(SQL.read_text(),prepare=False)
    admin.execute("CREATE ROLE gs_provider_ci_a LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS IN ROLE gs_provider_only_test_runner")
    admin.execute("CREATE ROLE gs_provider_ci_b LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS IN ROLE gs_provider_only_test_runner")
    admin.execute("CREATE ROLE gs_provider_ci_outsider LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS")
    prefix='gs_provider_only_test.'
    claim_sql='SELECT '+prefix+'claim_once(%s,%s,%s,%s,%s)'
    outcome_sql='SELECT '+prefix+'record_outcome(%s,%s,%s,%s,%s)'
    def seed(label,expired=False):
        v={k:H(label+'|'+k) for k in ['run','archive','account','scope','nonce','review','observer','highwater','claim']}
        params=(v['run'],'a'*40,v['archive'],'prj_SYNTHETICCLAIM','dpl_SYNTHETICCLAIM',v['account'],'gsqa_'+H(label)[:32],100,'INR',v['scope'],v['nonce'],v['review'],v['observer'],v['highwater'],v['claim'])
        time_expr="clock_timestamp()-interval '3 minutes',clock_timestamp()-interval '2 minutes'" if expired else "clock_timestamp()-interval '1 second',clock_timestamp()+interval '3 minutes'"
        admin.execute('INSERT INTO '+prefix+'approved_runs(run_sha,source_sha,archive_sha,project_id,deployment_id,account_binding_sha,receipt,amount_minor,currency,scope_sha,nonce_sha,reviewer_evidence_sha,observer_evidence_sha,highwater_evidence_sha,claim_sha,issued_at,expires_at) VALUES('+','.join(['%s']*15)+','+time_expr+')',params)
        return v
    def args(v):return (v['run'],v['scope'],v['nonce'],v['observer'],v['highwater'])
    def claim(c,v):return c.execute(claim_sql,args(v)).fetchone()[0]
    def check(r,status,dispatch=False):
        assert r['status']==status and r['mayDispatch'] is dispatch,(status,r['status'])
    def outcome(c,v,kind,order,ev):return c.execute(outcome_sql,(v['run'],v['claim'],kind,order,H(ev))).fetchone()[0]
    a=connect('gs_provider_ci_a');b=connect('gs_provider_ci_b');outsider=connect('gs_provider_ci_outsider')
    try:
        # Both are actual independent backend sessions; privileges explicit.
        for c in (a,b):
            assert c.execute("SELECT inet_client_addr() IS NULL").fetchone()[0]
            assert c.execute("SELECT NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolbypassrls FROM pg_roles WHERE rolname=current_user").fetchone()[0]
            assert c.execute("SELECT has_function_privilege(current_user,'gs_provider_only_test.claim_once(text,text,text,text,text)','EXECUTE'),has_table_privilege(current_user,'gs_provider_only_test.approved_runs','SELECT')").fetchone()==(True,False)
            c.rollback()
            for stmt in ["SELECT * FROM gs_provider_only_test.approved_runs","INSERT INTO gs_provider_only_test.claims DEFAULT VALUES","UPDATE gs_provider_only_test.approved_runs SET amount_minor=100","SET ROLE gs_provider_only_test_owner"]:
                expect_denied(c,stmt)
        expect_denied(outsider,"SELECT gs_provider_only_test.claim_once('x','x','x','x','x')")
        assert a.execute('SELECT pg_backend_pid()').fetchone()!=b.execute('SELECT pg_backend_pid()').fetchone()
        a.rollback();b.rollback()
        v=seed('simultaneous')
        # A takes claim row lock but has not committed. B must genuinely wait.
        pid_b=b.execute('SELECT pg_backend_pid()').fetchone()[0];b.rollback()
        first=claim(a,v);check(first,'CLAIMED_UNKNOWN',True)
        started=threading.Event();done=threading.Event();result={}
        def contender():
            try:
                started.set();result['value']=claim(b,v);b.commit()
            except BaseException as e:result['error']=e;b.rollback()
            finally:done.set()
        thread=threading.Thread(target=contender,daemon=True);thread.start();assert started.wait(2)
        wait_seen=False
        deadline=time.monotonic()+4
        while time.monotonic()<deadline and not done.is_set():
            row=admin.execute("SELECT wait_event_type FROM pg_stat_activity WHERE pid=%s",(pid_b,)).fetchone()
            if row and row[0]=='Lock':wait_seen=True;break
            time.sleep(.02)
        assert wait_seen and not done.is_set(),'real two-backend lock wait not observed'
        a.commit();assert done.wait(6);thread.join(1);assert 'error' not in result
        check(result['value'],'READBACK_ONLY')
        assert admin.execute('SELECT count(*) FROM '+prefix+'claims WHERE run_sha=%s',(v['run'],)).fetchone()[0]==1
        print('PASS native simultaneous independent sessions lock wait; exactly one committed claim',flush=True)
        # Known outcome is append-only, cross-claim and replay cannot mint dispatch.
        assert outcome(a,v,'KNOWN','order_SYNTHETIC1','known');a.commit()
        assert not outcome(b,v,'AMBIGUOUS',None,'repeated outcome');b.commit()
        check(claim(b,v),'READBACK_ONLY');b.commit()
        # Committed claim with lost acknowledgement stays readback-only even before outcome.
        unknown=seed('unknown-ack');check(claim(a,unknown),'CLAIMED_UNKNOWN',True);a.commit()
        a.close();a=connect('gs_provider_ci_a')
        check(claim(b,unknown),'READBACK_ONLY');b.commit()
        assert outcome(a,unknown,'AMBIGUOUS',None,'unknown');a.commit()
        check(claim(a,unknown),'READBACK_ONLY');a.commit()
        assert not outcome(b,unknown,'KNOWN','order_SYNTHETIC2','late conflicting');b.commit()
        # Explicit rollback proves no durable claim. Only a new confirmed commit may dispatch;
        # fixture never dispatches any provider request.
        rb=seed('explicit-rollback');check(claim(a,rb),'CLAIMED_UNKNOWN',True);a.rollback()
        assert admin.execute('SELECT count(*) FROM '+prefix+'claims WHERE run_sha=%s',(rb['run'],)).fetchone()[0]==0
        check(claim(b,rb),'CLAIMED_UNKNOWN',True);b.commit()
        check(claim(a,rb),'READBACK_ONLY');a.commit()
        # A rolled-back outcome does not consume outcome slot, but never reopens dispatch.
        assert outcome(a,rb,'KNOWN','order_SYNTHETIC3','rollback outcome');a.rollback()
        assert admin.execute('SELECT count(*) FROM '+prefix+'outcomes WHERE run_sha=%s',(rb['run'],)).fetchone()[0]==0
        check(claim(a,rb),'READBACK_ONLY');a.commit()
        assert outcome(b,rb,'KNOWN','order_SYNTHETIC3','commit outcome');b.commit()
        # Scope, observer, highwater, expired/revoked and wrong claim fail closed.
        deny=seed('scope-denied')
        for i in (1,2,3,4):
            bad=list(args(deny));bad[i]=H('wrong'+str(i));check(a.execute(claim_sql,bad).fetchone()[0],'CLOSED');a.commit()
        check(claim(b,seed('expired',True)),'CLOSED');b.commit()
        revoked=seed('revoked');admin.execute('INSERT INTO '+prefix+'revocations(run_sha,review_sha) VALUES(%s,%s)',(revoked['run'],H('revocation')))
        check(claim(a,revoked),'CLOSED');a.commit()
        assert not outcome(a,{**v,'claim':H('foreign')},'KNOWN','order_SYNTHETIC4','wrong claim');a.commit()
        assert admin.execute('SELECT count(*) FROM '+prefix+'claims').fetchone()[0]==3
        assert admin.execute('SELECT count(*) FROM '+prefix+'outcomes').fetchone()[0]==3
        print('PASS known/unknown/replay, rollback/commit persistence, scope/revoke and least privileges; no provider calls',flush=True)
    finally:
        for c in (a,b,outsider,admin):
            c.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--validate-source-only',action='store_true');parser.add_argument('socket',nargs='?');a=parser.parse_args()
    validate()
    if not a.validate_source_only:
        assert a.socket;run(a.socket)
