"""Complementary real PG17 A COMMIT -> B replay; independent fresh socket-only cluster."""
from pathlib import Path
import hashlib
BASE=Path(__file__).resolve().with_name('0246-postgres17-contention.py')
BASE_SHA='c788d3668de2d9001cccbe1606add011606a144f5b7ebc0db0af784587e416a3'
base=BASE.read_bytes()
assert hashlib.sha256(base).hexdigest()==BASE_SHA,'exact proved rollback runner SHA mismatch'
# Reuse unchanged proven source manifest, fixture and isolated-cluster guard.
# Non-main namespace prevents the original rollback case from executing.
ns={'__name__':'gramsetu_proved_rollback_runner','__file__':str(BASE)}
exec(compile(base,str(BASE),'exec'),ns)
globals().update({k:v for k,v in ns.items() if not k.startswith('__')})

def commit_replay(socket,dbname,owner,f):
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
            result_a,proof_a=decline(a,dbname,f,request)
            assert result_a=={'status':'SELLER_REJECTED','orderId':str(f['b']),'releasedQuantity':1} and proof_a[1]==pa
            # Read A's uncommitted canonical state under disposable owner only.
            # RESET restores the original local superuser, not any hosted role.
            a.execute('RESET SESSION AUTHORIZATION')
            committed_by_a=snapshot(a,f)
            marker_sql='SELECT decided_at FROM gramsetu_decline_private.decisions WHERE order_id=%s'
            marker_a=one(a,marker_sql,f['b'])
            event_sql="SELECT id FROM marketplace.order_events WHERE order_id=%s AND previous_status='ORDER_CREATED' AND next_status='SELLER_REJECTED' AND event_note='CITY_COMMERCIAL_SELLER_DECLINED'"
            event_a=one(a,event_sql,f['b'])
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
            # A commits before the blocked B obtains the lock; B must replay
            # the same immutable receipt, not mutate the committed decision.
            a.execute('COMMIT')
            result_b,proof_b=future.result(timeout=6)
            assert result_b==result_a and proof_b[1]==pb and proof_a[0]!=proof_b[0]
            print('PASS real PostgreSQL exact two-backend lock, A committed and B same-request replay completed')
        finally:
            if a.info.transaction_status!=psycopg.pq.TransactionStatus.IDLE:a.execute('ROLLBACK')
        after=snapshot(owner,f)
        assert after==committed_by_a
        assert one(owner,marker_sql,f['b'])==marker_a
        assert one(owner,event_sql,f['b'])==event_a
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
        assert one(owner,marker_sql,f['b'])==marker_a
        assert one(owner,event_sql,f['b'])==event_a
        print('PASS exact challenge XID/PID per distinct backend, one immutable decision timestamp/actor/request/hold/session and original event ID, one decline event and B assignment cancelled/stock/slot release, accepted sibling unchanged, no financial changes, fresh replay inert')

if __name__=='__main__':
    ns['contention']=commit_replay
    ns['main']()
