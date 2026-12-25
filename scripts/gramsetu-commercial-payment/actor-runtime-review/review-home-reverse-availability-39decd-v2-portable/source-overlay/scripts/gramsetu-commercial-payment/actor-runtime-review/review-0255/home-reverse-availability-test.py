"""Detached read-only TEST projection on actual delivered original HOME order."""
from hashlib import sha256
from hmac import new
from secrets import token_bytes
from uuid import uuid4
import time
from review_local_errors import DBError

def exercise(db, order,buyer,other,contract):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    trusted()
    assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",order)=='DELIVERED'
    keys=one("SELECT jsonb_build_object('addr',address_review_id,'slot',slot_id,'lot',lot_id) FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",order)
    def snapshot():
        trusted()
        return one("""SELECT jsonb_build_object('status',(SELECT order_status FROM marketplace.orders WHERE id=%s),'stock',(SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),'slot',(SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s),'returns',(SELECT count(*) FROM marketplace.returns WHERE order_id=%s),'refunds',(SELECT count(*) FROM marketplace.refunds WHERE order_id=%s),'assignments',(SELECT count(*) FROM marketplace.partner_assignments WHERE order_id=%s),'payment',(SELECT payment_status FROM marketplace.payments WHERE order_id=%s))""",order,keys['lot'],keys['slot'],order,order,order,order)
    with db.transaction(force_rollback=True):
        before=snapshot()
        key=token_bytes(32);session=sha256(token_bytes(32)).hexdigest()
        roles=one("SELECT jsonb_build_object('verifier',verified_by,'ops',approved_by) FROM marketplace.city_commercial_home_return_policies WHERE contract_id=%s",contract)
        call='SELECT gs_test_home_reverse_availability.read_options(%s,%s,%s,%s,%s,%s)'
        def read(actor=buyer,reason='WRONG_ITEM',qty=1,order_id=order,sess=session,bad=False,expiry=None):
            trusted()
            xid=one('SELECT txid_current()');pid=one('SELECT pg_backend_pid()')
            exp=expiry if expiry is not None else int(time.time())+15
            macar=new(key,'|'.join(map(str,['GS-HOME-REVERSE-READ-TEST-v1',order_id,actor,sess,reason,qty,exp,xid,pid])).encode(),'sha256').hexdigest() if not bad else '0'*64
            run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(actor));run('SET LOCAL ROLE gs_test_home_reverse_read')
            try:return one(call,order_id,sess,reason,qty,exp,macar)
            finally:pass # transaction on error must first rollback
        def deny(**kw):
            trusted()
            with db.transaction(force_rollback=True):
                try:read(**kw)
                except DBError as e:assert e.sqlstate=='42501',str(e)
                else:raise AssertionError('unadmitted reverse read')
            trusted()
        deny()
        run("INSERT INTO gs_test_home_reverse_availability.scope VALUES(%s,%s,%s,decode(%s,'hex'),clock_timestamp()+interval '5 minutes',NULL)",order,buyer,session,key.hex())
        no=read();assert no=={'eligibility':'ELIGIBLE','centerAvailable':True,'homeTestAvailability':'UNAVAILABLE','buyerReverseFeeMinor':0,'bookingEnabled':False,'testOnly':True},no
        trusted()
        # Separate synthetic scheduling review: this is not real courier assignment.
        run("""INSERT INTO gs_test_home_reverse_availability.reverse_review VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 minute',clock_timestamp()+interval '2 minutes',1,0,clock_timestamp()+interval '3 minutes',NULL)""",order,keys['addr'],sha256(b'QA independently reviewed reverse route and capacity only').hexdigest(),roles['verifier'],roles['ops'])
        yes=read();assert yes==dict(no,homeTestAvailability='REVIEWED_TEST_ONLY'),yes
        assert read(reason='CHANGE_OF_MIND')==yes
        assert read(reason='DAMAGED')==yes
        deny(actor=other);deny(order_id=uuid4());deny(sess='0'*64);deny(bad=True);deny(expiry=int(time.time())-1);deny(reason='OTHER')
        too=read(qty=2);assert too['eligibility']=='REVIEW_REQUIRED' and too['homeTestAvailability']=='UNAVAILABLE' and too['buyerReverseFeeMinor']==0
        trusted()
        for sql in ["UPDATE gs_test_home_reverse_availability.reverse_review SET remaining_quantity=0","UPDATE gs_test_home_reverse_availability.reverse_review SET revoked_at=clock_timestamp()","UPDATE gs_test_home_reverse_availability.reverse_review SET valid_until=clock_timestamp()","UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'"]:
            with db.transaction(force_rollback=True):
                run(sql,*( [roles['verifier']] if '%s' in sql else [] ));assert read()==no;trusted()
        with db.transaction(force_rollback=True):
            run("UPDATE gs_test_home_reverse_availability.scope SET revoked_at=clock_timestamp()");deny()
        trusted()
        for role in ['PUBLIC','anonymous','authenticated']:
            assert not one("SELECT has_schema_privilege(%s,'gs_test_home_reverse_availability','USAGE')",role) if role!='PUBLIC' else True
        assert not one("SELECT has_table_privilege('gs_test_home_reverse_read','gs_test_home_reverse_availability.reverse_review','SELECT,INSERT,UPDATE,DELETE')")
        assert one("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='gs_test_home_reverse_availability'")==1
        assert snapshot()==before
        print('PASS Q98 actual delivered HOME original order: center available zero fee, separate synthetic reviewed free home availability only; unadmitted/revoked/expired/full/foreign/quantity and role denial; no booking, assignment, return, payment or stock mutation')
    trusted()
