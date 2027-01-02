"""Test-only use of actual canonical 0177+0247 read inside existing rollback fixture.

No production issuer, new DB lane, ACL or host. Local role simulation is exactly
the existing canonical fixture, not authentication proof.
"""
from hashlib import sha256
from pathlib import Path
from uuid import uuid4
import json,subprocess,re,time
from review_local_errors import DBError

SOURCE='7b7e3e41eccaad82bcceac87d3cb53ce4856fb60'
def need(ok):
    if not ok:raise AssertionError('HOME isolated evaluator denied')
def exercise_typed_home(db,order,actors,status):
    val=lambda sql,args=():db.execute(sql,args).fetchone()[0]
    reset=lambda:db.execute('RESET ROLE')
    reset()
    need(val('SELECT current_database()')=='gramsetu_stock_test_918273645abc')
    need(not val('SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()'))
    need(val("SELECT encode(sha256(convert_to(pg_get_functiondef('marketplace.list_my_city_commercial_home_work(text,integer)'::regprocedure),'UTF8')),'hex')")=='48548ec800501aaff12fa78029b894e96b185abc3698f5cb2570a391d45bb8fe')
    if status not in ('FAILED_HELD','RETURN_OFFERED_HELD','RETURNED_TO_SOURCE_HELD'):raise AssertionError('unexpected status')
    # Same reserved-domain synthetic identities and independent roles as 0236.
    # New ephemeral fixture identities are created only in this nested rollback.
    with db.transaction(force_rollback=True):
        sign_v,sign_o=uuid4(),uuid4()
        for u,r in ((sign_v,'VERIFIER'),(sign_o,'OPERATIONS_ADMIN')):
            db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(u,'qa-'+str(u)+'@example.test'))
            db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,r))
        for u,role in actors:
            db.execute('UPDATE neon_auth."user" SET "emailVerified"=true,email=%s WHERE id=%s',('qa-'+str(u)+'@example.test',u))
        # Check actual native independent role binding, not user-entered signer labels.
        def issuers_current():
            return val('SELECT gramsetu_test_private.synthetic_actor_current(%s) AND gramsetu_test_private.synthetic_actor_current(%s) AND gramsetu_ops_private.independent_reviewers_current(%s,%s,clock_timestamp())',(sign_v,sign_o,sign_v,sign_o))
        need(issuers_current() is True)
        need(len({str(x[0]) for x in actors}|{str(sign_v),str(sign_o)})==len(actors)+2)
        expected_status=val("SELECT count(*) FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s AND mode='test'",(order,));need(expected_status==1)
        before=val('SELECT count(*) FROM marketplace.orders')
        baseline=val('SELECT count(*) FROM gramsetu_test_private.profiles')
        native_manifest={'mode':'test','sourceSha':SOURCE,'route':'/api/gramsetu/home-status/read','projectionSha256':'48548ec800501aaff12fa78029b894e96b185abc3698f5cb2570a391d45bb8fe','schema':'native-isolated-fixture-only'}
        h=lambda x:sha256(json.dumps(x,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        actual={'origin':'https://native-home-fixture.example.test','sourceSha':SOURCE,'routeManifestSha256':h(native_manifest),'hostReviewSha256':h({'only':'ephemeral independent fixture and native read, no host'}),'aclSha256':'f981349957a78722c1aadc564fb23aa0ba654c91b64411c607a26bf14ac0e2d4','deploymentId':'dpl_homeEvaluatorFixture','database':'gramsetu_stock_test_918273645abc'}
        for uid,role in actors:
            need(val('SELECT gramsetu_test_private.synthetic_actor_current(%s)',(uid,)) is True)
            session=str(uuid4());other_order=str(uuid4());generation=1
            cfg={'actual':actual,'actor':str(uid),'session':session,'generation':generation,'role':role,'order':str(order),'otherOrder':other_order,'status':status,'signerIds':[str(sign_v),str(sign_o)]}
            process=subprocess.Popen(['node',str(Path(__file__).with_name('evaluate.mjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
            def send(data):process.stdin.write(json.dumps(data)+'\n');process.stdin.flush()
            send(cfg);results=[]
            try:
                while True:
                    line=process.stdout.readline();need(bool(line));message=json.loads(line);op=message['op']
                    if op=='done':break
                    a=message['args']
                    if op=='auth':
                        reset();need(issuers_current() is True)
                        need(a['actor']==str(uid) and a['session']==session and a['generation']==generation and a['stage'] in ('pre','post'))
                        # Fixture is not a real session issuer. These negative transitions
                        # intentionally emulate issuer behavior after native projection.
                        view=a['view'];need(set(view)=={'actor','session','generation','role','revoked'})
                        need(view['actor']==str(uid));need(val('SELECT gramsetu_test_private.synthetic_actor_current(%s)',(uid,)) is True)
                        send({'op':op,'data':view})
                    elif op=='canonical':
                        reset();need(issuers_current() is True)
                        need(a['actor']==str(uid) and a['session']==session and a['generation']==generation and a['role'] in ('BUYER','SELLER','COURIER') and a['order'] in (str(order),other_order))
                        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),))
                        db.execute('SET LOCAL ROLE authenticated')
                        try:
                            raw=val('SELECT marketplace.list_my_city_commercial_home_work(%s,20)',(a['role'],))
                            need(raw['actor_id']==str(uid) and raw['role']==a['role'] and raw['mode']=='test')
                            # Actual canonical result, strip everything except fields
                            # necessary for exact order/status selection before local IPC.
                            raw={'mode':raw['mode'],'actor_id':raw['actor_id'],'role':raw['role'],'rows':[{k:v for k,v in x.items() if k in ('order_id','order_status','recovery_status','action','authorization_id')} for x in raw['rows']]}
                        finally:reset()
                        send({'op':op,'data':raw})
                    elif op=='result':results.append(a)
                    else:raise AssertionError('unexpected evaluator operation')
                need(process.wait(timeout=10)==0)
            finally:
                process.stdin.close();process.stdout.close()
                if process.poll() is None:process.kill();process.wait(timeout=5)
            need(len(results)==(10 if status=='FAILED_HELD' else 1));need(results[0]['status']==200)
            if status=='FAILED_HELD':need(all(r['status']==403 for r in results[1:]))
            print('PASS actual canonical HOME '+role+' '+status+' typed signed fixture route; '+str(len(results)-1)+' negative requests')
        reset()
        need(val('SELECT count(*) FROM marketplace.orders')==before and val('SELECT count(*) FROM gramsetu_test_private.profiles')==baseline)
        need(not val('SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()'))
    reset()
