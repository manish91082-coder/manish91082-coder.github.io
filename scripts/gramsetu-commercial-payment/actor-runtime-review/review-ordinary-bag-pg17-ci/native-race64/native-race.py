"""Proposed actual two-backend race. Needs a fresh private Unix-socket PostgreSQL.
No service startup, real configuration or role changes outside the disposable DB.
"""
if not __debug__:
    raise RuntimeError('GS_NATIVE_ASSERTIONS_REQUIRED')

import hashlib
import json
import os
import stat
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

import psycopg
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

HERE=Path(__file__).resolve().parent
capture_root=Path(os.environ['GS_CAPTURE_DIR'])
socket=Path(os.environ['GS_PG_SOCKET']).resolve(strict=True)
mode=socket.stat()
if (socket.parent!=Path('/tmp') or not socket.name.startswith('gs-native-fixture-')
    or mode.st_uid!=os.getuid() or stat.S_IMODE(mode.st_mode)!=0o700):
    raise RuntimeError('A private, owned disposable socket directory is required')
conn=dict(host=str(socket),port=55439,user='fixtureadmin',
          dbname='gramsetu_fixture63',autocommit=True,connect_timeout=3)
database_name=conn['dbname']
sql=(HERE.parent/'detached-native61/fixture.sql').read_text()
aftercare=(HERE.parent/'detached-aftercare63/aftercare.sql').read_text()
secret=Ed25519PrivateKey.generate()
public=secret.public_key()

def attest(context):
    raw=json.dumps(context,sort_keys=True,separators=(',',':')).encode()
    public.verify(secret.sign(raw),raw)
    return raw.decode()

def call(client,name,context,raw=None):
    bindings=(attest(context),) if raw is None else (attest(context),raw)
    args='%s::jsonb' if raw is None else '%s::jsonb,%s::text'
    # Names below are fixed fixture operations, never a browser field.
    assert name in {'start_submit','complete_submit','reconcile','cancel','capture_test','receipt'}
    return client.execute(f'SELECT gs_detached_batch.{name}({args})',bindings).fetchone()[0]

def fixture_scalar(client,query,args=()):
    return client.execute(query,args).fetchone()[0]

def seed(admin,width):
    cap=json.loads((capture_root/f'capture-{width}.json').read_text())
    raw=cap['body']
    body=json.loads(raw)
    request=body['p_batch_request_id']
    assert cap['synthetic'] and UUID(request).version==4
    transport=hashlib.sha256(raw.encode()).hexdigest()
    assert transport==cap['transportSha256']
    entries=body['p_entries']
    canonical=fixture_scalar(admin,'SELECT gs_detached_batch.entry_digest(%s::jsonb)',(json.dumps(entries),))
    expression='''SELECT encode(sha256(convert_to(jsonb_agg(value ORDER BY value->>'offer_scope_id',
      value->>'request_id')::text,'UTF8')),'hex') FROM jsonb_array_elements(%s::jsonb)'''
    assert canonical==fixture_scalar(admin,expression,(json.dumps(entries),))
    assert canonical==fixture_scalar(admin,expression,(json.dumps(list(reversed(entries))),))
    assert canonical!=transport
    offers=[dict(offer=e['offer_scope_id'],slot=e['pickup_slot_id'],seller=e['reviewed_quote']['seller_id'],
        merchant=f'10000000-0000-4000-8000-{index:012d}') for index,e in enumerate(entries,1)]
    expiry=datetime.now(timezone.utc)+timedelta(minutes=5)
    scope=dict(actor=cap['buyer'],session='test-session-generation-1',mode='TEST',expires_at=expiry.isoformat(),
        source='9e9154f456a36f338940633a6b57fbb6ff5c2c4c',runtime='detached-native-fixture',
        origin='https://gramsetu-fixture.invalid',database=database_name,offers=offers,
        cancel_actor=cap['buyer'],finance_actor='10000000-0000-4000-8000-000000000091')
    admin.execute('INSERT INTO gs_detached_batch.admission VALUES (%s,%s::jsonb,%s,%s,%s,%s,1)',
        (request,json.dumps(scope),transport,canonical,expiry,'AUTHORIZED'))
    for o in offers:
        admin.execute('INSERT INTO gs_detached_batch.offer VALUES (%s,%s,%s,%s,1,1)',tuple(o.values()))
    return raw,dict(attempt=1,request=request,scope=scope,transport_sha=transport,entries_sha=canonical)

def assert_counts(admin,n):
    for t in ('fixture_order','reservation_event'):
        assert fixture_scalar(admin,f'SELECT count(*) FROM gs_detached_batch.{t}')==n

with psycopg.connect(**conn) as admin, psycopg.connect(**conn) as writer, psycopg.connect(**conn) as peer:
    for client in (admin,writer,peer):
        assert fixture_scalar(client,'SELECT current_database()')==database_name
        assert fixture_scalar(client,'SELECT inet_server_addr() IS NULL')
        assert fixture_scalar(client,'SHOW listen_addresses')==''
        client.execute("SET statement_timeout = '8s'")
        client.execute("SET lock_timeout = '6s'")
    assert len({fixture_scalar(c,'SELECT pg_backend_pid()') for c in (admin,writer,peer)})==3
    assert fixture_scalar(admin,"SELECT to_regnamespace('marketplace')") is None
    assert fixture_scalar(admin,"SELECT to_regnamespace('gs_detached_batch')") is None
    admin.execute(sql)
    admin.execute(aftercare)
    writer.execute('SET ROLE gs_detached_batch_test_actor')
    peer.execute('SET ROLE gs_detached_batch_test_actor')
    writer_pid=fixture_scalar(writer,'SELECT pg_backend_pid()')
    peer_pid=fixture_scalar(peer,'SELECT pg_backend_pid()')

    body,context=seed(admin,390)
    submit=dict(context,operation='SUBMIT')
    read=dict(context,operation='READ')
    call(writer,'start_submit',submit)
    writer.execute('BEGIN')
    call(writer,'complete_submit',submit,body)
    assert call(peer,'reconcile',read)['status']=='IN_FLIGHT'
    assert_counts(admin,0)
    with ThreadPoolExecutor(max_workers=1) as pool:
        duplicate=pool.submit(call,peer,'complete_submit',submit,body)
        try:
            deadline=time.monotonic()+3
            while time.monotonic()<deadline:
                if writer_pid in fixture_scalar(admin,'SELECT pg_blocking_pids(%s)',(peer_pid,)):
                    break
                time.sleep(0.02)
            else:
                raise AssertionError('The duplicate backend never blocked on the writer')
            writer.execute('COMMIT')
            duplicate.result(timeout=5)
        finally:
            writer.execute('ROLLBACK')
    assert_counts(admin,2)
    projection=call(peer,'reconcile',read)
    assert projection['status']=='PRESENT' and projection['batch_request_id']==context['request']
    assert len({x['order_id'] for x in projection['orders']})==2
    assert fixture_scalar(admin,'SELECT count(*) FROM gs_detached_batch.offer WHERE stock=0 AND slot_remaining=0')==2
    assert call(writer,'reconcile',read)==projection

    def deny(client,name,ctx):
        try:
            call(client,name,ctx)
        except psycopg.errors.InsufficientPrivilege:
            return
        raise AssertionError('Unauthorized fixture action accepted')

    for change in ({'actor':'10000000-0000-4000-8000-000000000098'},{'session':'foreign-generation'}):
        deny(peer,'reconcile',dict(read,scope=dict(context['scope'],**change)))
    canceled,paid=projection['orders']
    cancel=dict(context,operation='CANCEL',order=canceled['order_id'],action_actor=context['scope']['actor'],
        action_id='10000000-0000-4000-8000-000000000092')
    capture=dict(context,operation='CAPTURE_TEST',order=paid['order_id'],action_actor=context['scope']['finance_actor'])
    receipt=dict(context,operation='RECEIPT_READ',order=paid['order_id'],action_actor=context['scope']['actor'])
    deny(peer,'cancel',dict(cancel,action_actor=context['scope']['finance_actor']))
    deny(writer,'receipt',dict(receipt,action_actor=context['scope']['finance_actor']))
    booked=call(writer,'capture_test',capture)
    assert call(peer,'capture_test',capture)==booked
    saved=call(peer,'receipt',receipt)
    assert set(saved)=={'receipt_id','order_id','amount'}
    assert str(UUID(saved['receipt_id']))==str(booked)
    assert saved['order_id']==paid['order_id'] and saved['amount']==paid['total_minor']
    assert str(call(peer,'cancel',cancel))==canceled['order_id']
    assert str(call(writer,'cancel',cancel))==canceled['order_id']
    deny(peer,'cancel',dict(cancel,order=paid['order_id']))
    assert fixture_scalar(admin,'SELECT count(*) FROM gs_detached_batch.cancellation')==1
    assert fixture_scalar(admin,'SELECT count(*) FROM gs_detached_batch.offer WHERE stock=1 AND slot_remaining=1')==1
    assert fixture_scalar(admin,'SELECT count(*) FROM gs_detached_batch.offer WHERE stock=0 AND slot_remaining=0')==1
    assert admin.execute('SELECT side,amount FROM gs_detached_batch.fixture_ledger ORDER BY side').fetchall()==[
        ('CREDIT',saved['amount']),('DEBIT',saved['amount'])]
    assert call(writer,'receipt',receipt)==saved
    assert_counts(admin,2)
    print('PASS concurrent same UUID one effect, blocked peer, owner projection and authorized aftercare')

    tables='admission,fixture_order,reservation_event,offer,cancellation,fixture_receipt,fixture_ledger'
    truncate='TRUNCATE '+','.join('gs_detached_batch.'+t for t in tables.split(','))
    admin.execute(truncate)
    body,context=seed(admin,1440)
    submit=dict(context,operation='SUBMIT')
    read=dict(context,operation='READ')
    call(writer,'start_submit',submit)
    last_offer=sorted(x['offer'] for x in context['scope']['offers'])[-1]
    for field in ('stock','slot_remaining'):
        admin.execute(f'UPDATE gs_detached_batch.offer SET {field}=0 WHERE id=%s',(last_offer,))
        before=admin.execute('SELECT id,stock,slot_remaining FROM gs_detached_batch.offer ORDER BY id').fetchall()
        try:
            call(writer,'complete_submit',submit,body)
        except psycopg.errors.ObjectNotInPrerequisiteState:
            pass
        else:
            raise AssertionError('Expected second-offer capacity denial')
        assert_counts(admin,0)
        assert admin.execute('SELECT id,stock,slot_remaining FROM gs_detached_batch.offer ORDER BY id').fetchall()==before
        assert call(peer,'reconcile',read)['status']=='IN_FLIGHT'
        admin.execute(f'UPDATE gs_detached_batch.offer SET {field}=1 WHERE id=%s',(last_offer,))
    writer.execute('BEGIN')
    call(writer,'complete_submit',submit,body)
    assert call(peer,'reconcile',read)['status']=='IN_FLIGHT'
    writer.execute('ROLLBACK')
    assert_counts(admin,0)
    assert call(peer,'reconcile',read)['status']=='IN_FLIGHT'
    # The test controller knows the writer transaction has conclusively rolled back.
    retired=admin.execute("UPDATE gs_detached_batch.admission SET state='RETRYABLE_ABSENT',attempt=2 "
        "WHERE request=%s AND state='IN_FLIGHT' AND attempt=1 RETURNING attempt",(context['request'],)).fetchone()
    assert retired==(2,)
    assert call(peer,'reconcile',dict(read,attempt=2))['status']=='ABSENT_AFTER_SERIALIZED_CHECK'
    try:
        call(writer,'complete_submit',submit,body)
    except psycopg.errors.InsufficientPrivilege:
        pass
    else:
        raise AssertionError('Old writer was not fenced')
    call(peer,'start_submit',dict(submit,attempt=2))
    call(peer,'complete_submit',dict(submit,attempt=2),body)
    assert_counts(admin,2)
    assert call(writer,'reconcile',dict(read,attempt=2))['status']=='PRESENT'
    admin.execute(truncate)
    for table in tables.split(','):
        assert fixture_scalar(admin,'SELECT count(*) FROM gs_detached_batch.'+table)==0
    print('PASS rollback visibility, terminal fence and scoped retry; zero local records before disposal')
    summary=dict(browser_captures=2,independent_backends=3,observed_blocked_peer=True,
        unique_orders=2,typed_owner_receipt=True,wrong_actor_and_session_denials=True,
        stock_slot_restored_once=True,sibling_unchanged=True,ledger_balanced=True,
        rollback_retry_fenced=True,second_offer_stock_and_slot_rollback=True,cancel_scope_denied=True,residual_rows=0)
    Path(os.environ['GS_DETACHED_SUMMARY']).write_text(json.dumps(summary,sort_keys=True)+'\n')
