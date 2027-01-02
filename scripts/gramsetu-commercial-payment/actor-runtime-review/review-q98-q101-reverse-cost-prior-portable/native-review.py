from pathlib import Path
from hashlib import sha256
from uuid import uuid4
import types,sys
P=Path(__file__).resolve().parent
for p in [P.parent/'increment-0215-0217', P.parent/'increment-0213-0214',P.parent]:
    sys.path.append(str(p))
from review_bridge import DB
from review_local_errors import DBError
def digest(x):return sha256(('isolated reviewed synthetic '+str(x)).encode()).hexdigest()
def test_cost(db,ret,order,support,ops,ticket=None,change=False):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def actor(u):run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u))
    def denied(code,s,*a):
      with db.transaction(force_rollback=True):
        try:one(s,*a)
        except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
        else:raise AssertionError('unexpected reverse cost allowed')
    run('RESET ROLE')
    supplier=one('SELECT seller_organisation_id FROM marketplace.orders WHERE id=%s',order)
    buyer=one('SELECT c.user_id FROM marketplace.orders o JOIN marketplace.customer_profiles c ON c.id=o.customer_profile_id WHERE o.id=%s',order)
    # Compare exact canonical rows, not only counts: no state/account netting.
    snapshot="""SELECT jsonb_build_object('o',(SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s),'r',(SELECT to_jsonb(r) FROM marketplace.returns r WHERE id=%s),'receipt',(SELECT to_jsonb(r) FROM marketplace.return_receipts r WHERE return_id=%s),'stock',(SELECT to_jsonb(l) FROM marketplace.inventory_lots l JOIN marketplace.return_receipts r ON l.id=r.quarantine_lot_id WHERE r.return_id=%s),'payments',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]'::jsonb) FROM marketplace.payments p WHERE p.order_id=%s),'refunds',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id),'[]'::jsonb) FROM marketplace.refunds r WHERE r.order_id=%s),'captures',(SELECT count(*) FROM marketplace.commercial_capture_journal),'journal',(SELECT count(*) FROM marketplace.commercial_refund_journal),'movements',(SELECT count(*) FROM marketplace.inventory_movements),'settlement',(SELECT count(*) FROM marketplace.city_commercial_settlement_postings))"""
    args=(order,ret,ret,ret,order,order);before=one(snapshot,*args)
    review='SELECT gs_reverse_cost_review.record_review(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)'
    approve='SELECT gs_reverse_cost_review.approve(%s,%s,%s,%s)'
    def input(fault,amount=None,ttl=600):
      id=uuid4();return (id,ret,order,supplier,fault,amount,digest(id) if amount is not None else None,digest(uuid4()),uuid4(),ticket,ttl)
    # Snapshot and test only: actual resolved support case is used on pickup.
    hold=input('TRANSIT')
    actor(buyer);denied('42501',review,*hold)
    actor(support);run('SET LOCAL ROLE authenticated');denied('42501',review,*hold)
    actor(support);denied('42501',review,*((hold[0],ret,uuid4())+hold[3:]));denied('42501',review,*((hold[0],ret,order,uuid4())+hold[4:]))
    denied('22023',review,*input('DISPUTED',90))
    assert one(review,*hold)==hold[0];assert one(review,*hold)==hold[0]
    actor(support);denied('42501',approve,hold[0],ret,None,True)
    actor(ops);denied('22023',approve,hold[0],ret,99,True)
    denied('42501',approve,hold[0],ret,None,False)
    assert one(approve,hold[0],ret,None,True)=='HOLD'
    assert one(approve,hold[0],ret,None,True)=='HOLD'
    actor(support);bad=input('SUPPLIER_CONFIRMED' if change else 'CHANGE_OF_MIND',900)
    denied('22023',review,*bad)
    valid=input('CHANGE_OF_MIND' if change else 'SUPPLIER_CONFIRMED',725)
    if ticket is not None and not change:denied('42501',review,*((*valid[:9],uuid4(),valid[-1])))
    exp=input(valid[4],725,1)
    assert one(review,*exp)==exp[0]
    run('SELECT pg_sleep(1.1)')
    actor(ops);denied('42501',approve,exp[0],ret,725,True)
    actor(support);assert one(review,*valid)==valid[0]
    denied('22023',review,*((*valid[:5],726,*valid[6:])))
    actor(ops)
    with db.transaction(force_rollback=True):
      run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='SUPPORT'",support)
      denied('42501',approve,valid[0],ret,725,True)
    party='GRAMSETU' if change else 'SUPPLIER'
    assert one(approve,valid[0],ret,725,True)==party;assert one(approve,valid[0],ret,725,True)==party
    assert one("SELECT count(*) FROM gs_reverse_cost_review.liabilities WHERE return_id=%s AND buyer_fee_minor=0 AND ((responsibility='HOLD' AND amount_minor IS NULL) OR (responsibility=%s AND amount_minor=725))",ret,party)==2
    actor(support);denied('55000',review,*input(valid[4],725))
    denied('55000','DELETE FROM gs_reverse_cost_review.liabilities WHERE return_id=%s RETURNING return_id',ret)
    assert one(snapshot,*args)==before
    print('PASS reverse-cost exact received '+('change-of-mind' if change else 'supplier-confirmed')+' '+party+'; transit HOLD no money; actor/foreign/expiry/revoke/replay; canonical exact rows unchanged')
def hook_cm(db,f,support,ops,case):
    # Real canonical change-of-mind request/approval/receipt, independent rollback;
    # no mutation to immutable reasons of original wrong-item case.
    from gramsetu_city_commercial_return_test import exercise_city_commercial_return
    src=(P.parent/'increment-0213-0214'/'gramsetu_city_commercial_return_test.py').read_text()
    # Exact existing canonical test preserves all original assertions and
    # independent reason/condition conflicts after swapping expected scenario.
    src=src.replace("'WRONG_ITEM'","'CHANGE_OF_MIND'").replace("1,'CHANGE_OF_MIND',evidence","1,'INTACT',evidence").replace("2,'CHANGE_OF_MIND',evidence","2,'INTACT',evidence").replace("1,'INTACT',evidence,True)\n    actor(buyer)","1,'WRONG_ITEM',evidence,True)\n    actor(buyer)")
    # Ensure all receipt reasons are valid and conflict remains different.
    ns={};exec(compile(src,'change_of_mind_detached_fixture','exec'),ns)
    ret=ns['exercise_city_commercial_return'](db,f)
    test_cost(db,ret,f['order'],support,ops,ticket=case,change=True)
def run_pickup(db):
    p=P.parent/'increment-0215-0217'/'refund_chain.py';body=p.read_text()
    mark="                ret=exercise_city_commercial_return(db,dict(order=order,buyer=buyer,seller=f['seller_user'],counter=f['counter_user'],outsider=other,approval=site_approval,policy=retpolicy,scope=scope,seller_member=f['seller_member'],counter_member=f['counter_member']))"
    assert body.count(mark)==1
    body=body.replace(mark,"""                fx=dict(order=order,buyer=buyer,seller=f['seller_user'],counter=f['counter_user'],outsider=other,approval=site_approval,policy=retpolicy,scope=scope,seller_member=f['seller_member'],counter_member=f['counter_member'])
                with db.transaction(force_rollback=True): hook_cm(db,fx,staff2,ops,case)
"""+mark+"""
                with db.transaction(force_rollback=True): test_cost(db,ret,order,staff2,ops,case)
""")
    ns={'test_cost':test_cost,'hook_cm':hook_cm};exec(compile(body,str(p),'exec'),ns);ns['exercise_city_commercial_business_chain'](db)
def homehook(db,ret,order,ops):
    with db.transaction(force_rollback=True):
      support=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(support,));db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPPORT')",(support,))
      test_cost(db,ret,order,support,ops)
def run_home(db):
    p=P.parent/'increment-0213-0214'/'gramsetu_city_commercial_home_return_refund_test.py';body=p.read_text()
    mark="    trusted();assert one('SELECT marketplace.city_commercial_home_return_received_current(%s)',ret) is True"
    assert body.count(mark)==1
    body=body.replace(mark,mark+"\n    homehook(db,ret,order,ops)")
    mod=types.ModuleType('gramsetu_city_commercial_home_return_refund_test');mod.__file__=str(p);mod.__dict__.update(homehook=homehook)
    exec(compile(body,str(p),'exec'),mod.__dict__);sys.modules[mod.__name__]=mod
    from gramsetu_city_commercial_franchise_owned_retail_test import exercise_city_commercial_franchise_owned_retail
    exercise_city_commercial_franchise_owned_retail(db)
db=DB()
try:
 run_pickup(db)
 run_home(db)
 assert db.execute('SELECT count(*) FROM marketplace.orders',()).fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM gs_reverse_cost_review.reviews',()).fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM gs_reverse_cost_review.liabilities',()).fetchone()[0]==0
 print('PASS all reverse-cost and original canonical fixture rollback')
finally:db.close()
