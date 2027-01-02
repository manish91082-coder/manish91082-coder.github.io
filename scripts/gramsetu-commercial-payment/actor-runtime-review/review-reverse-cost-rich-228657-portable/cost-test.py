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
    print('PASS reverse-cost exact received '+('change-of-mind' if change else 'supplier-confirmed')+' '+party+'; transit HOLD no money; actor/foreign/expiry/revoke/replay; canonical exact rows unchanged',file=sys.stderr,flush=True)
