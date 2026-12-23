"""Actual title-owned commercial POS test, canonical online/terminal ledger."""
from hashlib import sha256
from uuid import uuid4
import psycopg
from psycopg.types.json import Jsonb

def exercise_city_commercial_pos(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected commercial POS success')
    def digest(s):return sha256(('SYNTHETIC POS '+s).encode()).hexdigest()
    buyer,other,verifier,ops,scope,retail,lot,title,operator,member,listing,slot,source=(f[k] for k in ('buyer','other','verifier','ops','scope','retail_scope','lot','title_lot','operator','member','listing','slot','source_lot'))
    trusted();terminal=uuid4();wrongterm=uuid4();marker=uuid4();wrongmarker=uuid4()
    run('INSERT INTO marketplace.city_pos_test_terminals(id,operator_user_id) VALUES(%s,%s),(%s,%s)',terminal,operator,wrongterm,operator)
    one('SELECT marketplace.enroll_city_pos_test_terminal_queue(%s,%s,%s)',operator,terminal,marker);one('SELECT marketplace.enroll_city_pos_test_terminal_queue(%s,%s,%s)',operator,wrongterm,wrongmarker)
    add='SELECT marketplace.allocate_city_commercial_pos_test(%s,%s,%s,%s,%s,%s,1,true)'; replay='SELECT marketplace.replay_city_commercial_pos_test_receipt(%s,%s,%s,%s,%s,1)'; close='SELECT marketplace.close_city_commercial_pos_test(%s,%s,%s,%s,%s,%s,%s,true)'
    grant=one("INSERT INTO marketplace.city_commercial_pos_test_authorizations(offer_scope_id,title_lot_id,terminal_id,operator_member_id,verifier_id,ops_id,permission_sha256,approved_at,valid_until,max_quantity) VALUES(%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour',1) RETURNING id",retail,title,terminal,member,verifier,ops,digest('gate'))
    wronggrant=one("INSERT INTO marketplace.city_commercial_pos_test_authorizations(offer_scope_id,title_lot_id,terminal_id,operator_member_id,verifier_id,ops_id,permission_sha256,approved_at,valid_until,max_quantity,enabled) VALUES(%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour',1,true) RETURNING id",retail,lot,terminal,member,verifier,ops,digest('wrong lot'))
    a=uuid4();req=uuid4();deny('55000',add,a,req,grant,operator,terminal,marker);run('UPDATE marketplace.city_commercial_pos_test_authorizations SET enabled=true WHERE id=%s',grant)
    deny('55000',add,a,req,wronggrant,operator,terminal,marker)
    deny('42501',add,a,req,grant,operator,terminal,wrongmarker)
    deny('42501',add,a,req,grant,operator,wrongterm,wrongmarker)
    deny('55000','SELECT marketplace.allocate_city_pos_test_terminal_stock(%s,%s,%s,%s,%s,1)',uuid4(),title,listing,operator,terminal)
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==1
    # Online wins: same last unit reservation -> POS denied, then rollback.
    with db.transaction(force_rollback=True):
        actor(buyer);q=one('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',retail,slot);one('SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)',uuid4(),retail,slot,Jsonb(q),digest('pickup'));trusted();deny('55000',add,a,req,grant,operator,terminal,marker)
    # POS wins: one canonical stock reserve; online cannot buy same title lot.
    assert one(add,a,req,grant,operator,terminal,marker)==a;assert one(add,a,req,grant,operator,terminal,marker)==a
    deny('22023',add,a,uuid4(),grant,operator,terminal,marker)
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==0
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==1
    from gramsetu_city_commercial_pos_browser_test import exercise_city_commercial_pos_browser
    with db.transaction(force_rollback=True):
        exercise_city_commercial_pos_browser(db,dict(allotment=a,operator=operator,other=other,ops=ops))
        trusted();assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==1
        assert one('SELECT physical_quantity FROM marketplace.city_pos_test_closures WHERE allotment_id=%s',a)==1
    actor(buyer);deny('55000','SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',retail,slot);assert one('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',scope,slot)['sale_model']=='INDEPENDENT_SELLER_ONLINE';trusted()
    deny('42501',replay,uuid4(),a,operator,wrongterm,wrongmarker);deny('42501',replay,uuid4(),a,operator,terminal,wrongmarker)
    deny('55000','SELECT marketplace.replay_city_pos_test_terminal_receipt(%s,%s,%s,%s,1)',uuid4(),a,operator,terminal)
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_pos_test_authorizations SET enabled=false WHERE id=%s',grant);deny('55000',replay,uuid4(),a,operator,terminal,marker)
    with db.transaction(force_rollback=True):
        run("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",source);deny('55000',replay,uuid4(),a,operator,terminal,marker)
    receipt=uuid4();r=one(replay,receipt,a,operator,terminal,marker);assert r['amount_minor']==3000 and r['payment_recorded'] is False and r['tax_invoice'] is False;assert one(replay,receipt,a,operator,terminal,marker)==r
    assert one('SELECT count(*) FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=%s',a)==1
    assert one("SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type='CITY_COMMERCIAL_POS_TEST_RECEIPT' AND reference_id=%s",receipt)==2
    assert one("SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE reference_type='CITY_COMMERCIAL_POS_TEST_RECEIPT' AND reference_id=%s",receipt)==0
    deny('55000',replay,uuid4(),a,operator,terminal,marker)
    c=uuid4();e=uuid4();deny('42501',close,c,a,operator,1,0,e,digest('count'))
    deny('55000','SELECT marketplace.close_city_pos_test_terminal_allotment(%s,%s,%s,0,%s,true)',c,a,ops,e)
    deny('55000',close,c,a,ops,0,1,e,digest('count'));z=one(close,c,a,ops,1,0,e,digest('count'));assert z['receipt_quantity']==1 and z['returned_quantity']==0 and z['payment_recorded'] is False;assert one(close,c,a,ops,1,0,e,digest('count'))==z
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==0
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id IN(SELECT id FROM marketplace.orders WHERE seller_organisation_id=(SELECT organisation_id FROM marketplace.inventory_lots WHERE id=%s))',title)==0
    print('PASS 0181 title-owned POS: independent seller stock untouched; canonical last unit POS/online mutually exclusive; terminal/marker and revoked/recall denial; one synthetic receipt reclassifies stock movement; independent exact count closure; no payment/invoice')
