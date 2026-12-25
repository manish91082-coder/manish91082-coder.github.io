import importlib.util
from pathlib import Path
_spec=importlib.util.spec_from_file_location('typed_native_bridge',Path(__file__).with_name('native-bridge.py'));_bridge=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_bridge)
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError
digest=lambda x:sha256(('synthetic reverse liability '+str(x)).encode()).hexdigest()
def projection(db,ret,order,buyer,seller,ops,finance,support,other,independent_v,independent_o,ticket,after=False):
    def run(sql,*a):return db.execute(sql,a)
    def v(sql,*a):return run(sql,*a).fetchone()[0]
    def actor(u):
        run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run("SELECT set_config('request.jwt.claims','',true)")
    def denied(u,role,return_id=ret):
        with db.transaction(force_rollback=True):
            actor(u)
            try:v('SELECT gs_reverse_cost_review.read_assigned(%s,%s)',return_id,role)
            except DBError as e:assert e.sqlstate=='42501',(e.sqlstate,str(e))
            else:raise AssertionError('unexpected projection allowed')
    def read(u,role):
        actor(u);return v('SELECT gs_reverse_cost_review.read_assigned(%s,%s)',ret,role)
    def check(obj,role,responsibility=None,cost=None,after=False):
        keys={'testOnly','currency','returnStatus','collectionFeeMinor','refundStatus','approvedRefundMinor','recordedRefundMinor'}
        if role!='BUYER':keys|={'responsibility','reviewedCostMinor','settlementAction','buyerCollectionFeeDeductionMinor'}
        assert set(obj)==keys and obj['testOnly'] is True and obj['currency']=='INR' and obj['collectionFeeMinor']==0
        assert obj['returnStatus']==('CLOSED' if after else 'RECEIVED')
        assert obj['refundStatus']==('REFUNDED' if after else 'NOT_APPROVED')
        assert obj['approvedRefundMinor']==(2500 if after else None) and obj['recordedRefundMinor']==(2500 if after else None)
        if role!='BUYER':
            assert obj['responsibility']==responsibility and obj['reviewedCostMinor']==cost
            assert obj['settlementAction']=='NOT_AUTHORIZED' and obj['buyerCollectionFeeDeductionMinor']==0
        for x in (ret,order,buyer,seller,ops,finance,support,other,independent_v,independent_o):
            assert str(x) not in str(obj)
    snapshot="""SELECT jsonb_build_object('o',(SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s),'r',(SELECT to_jsonb(r) FROM marketplace.returns r WHERE id=%s),'receipt',(SELECT to_jsonb(r) FROM marketplace.return_receipts r WHERE return_id=%s),'stock',(SELECT to_jsonb(l) FROM marketplace.inventory_lots l JOIN marketplace.return_receipts r ON l.id=r.quarantine_lot_id WHERE r.return_id=%s),'payments',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]'::jsonb) FROM marketplace.payments p WHERE p.order_id=%s),'refunds',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id),'[]'::jsonb) FROM marketplace.refunds r WHERE r.order_id=%s),'captures',(SELECT count(*) FROM marketplace.commercial_capture_journal),'journal',(SELECT count(*) FROM marketplace.commercial_refund_journal),'movements',(SELECT count(*) FROM marketplace.inventory_movements),'settlement',(SELECT count(*) FROM marketplace.city_commercial_settlement_postings))"""
    snapargs=(order,ret,ret,ret,order,order);before=v(snapshot,*snapargs)
    denied(other,'BUYER');denied(seller,'BUYER');denied(buyer,'SELLER');denied(other,'SELLER');denied(other,'OPERATIONS');denied(other,'FINANCE');denied(buyer,'BUYER',uuid4());denied(finance,'OPERATIONS');denied(ops,'FINANCE')
    if not after:
        for u,r in ((seller,'SELLER'),(ops,'OPERATIONS'),(finance,'FINANCE')):denied(u,r)
        # Independently reviewed assignments, exact return/order, no self-issue.
        with db.transaction(force_rollback=True):
            run("INSERT INTO gs_reverse_cost_review.read_assignments(id,return_id,order_id,actor_id,role,reviewer_id,approver_id,evidence_sha256,granted_at,valid_until) VALUES(%s,%s,%s,%s,'FINANCE',%s,%s,%s,clock_timestamp()-interval '10 minutes',clock_timestamp()-interval '1 second')",uuid4(),ret,order,finance,independent_v,independent_o,digest(uuid4()))
            denied(finance,'FINANCE')
        assignments={}
        for u,r in ((seller,'SELLER'),(ops,'OPERATIONS'),(finance,'FINANCE')):
            assignments[r]=uuid4()
            run("INSERT INTO gs_reverse_cost_review.read_assignments(id,return_id,order_id,actor_id,role,reviewer_id,approver_id,evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '10 minutes')",assignments[r],ret,order,u,r,independent_v,independent_o,digest(assignments[r]))
        check(read(buyer,'BUYER'),'BUYER')
        for u,r in ((seller,'SELLER'),(ops,'OPERATIONS'),(finance,'FINANCE')):check(read(u,r),r,'PENDING_REVIEW')
        _bridge.typed_projection(db,ret,order,seller,ops,finance,other,'PENDING_REVIEW',False)
        # Exact current support resolution and independent Ops, same as original review-only SQL.
        supplier=v('SELECT seller_organisation_id FROM marketplace.orders WHERE id=%s',order)
        record='SELECT gs_reverse_cost_review.record_review(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)'
        approve='SELECT gs_reverse_cost_review.approve(%s,%s,%s,%s)'
        uid=uuid4();args=(uid,ret,order,supplier,'TRANSIT',None,None,digest(uuid4()),uuid4(),ticket,600)
        actor(support);assert v(record,*args)==uid;actor(ops);assert v(approve,uid,ret,None,True)=='HOLD'
        for u,r in ((seller,'SELLER'),(ops,'OPERATIONS'),(finance,'FINANCE')):check(read(u,r),r,'HOLD')
        _bridge.typed_projection(db,ret,order,seller,ops,finance,other,'HOLD',False)
        check(read(buyer,'BUYER'),'BUYER')
        uid=uuid4();args=(uid,ret,order,supplier,'SUPPLIER_CONFIRMED',725,digest(uid),digest(uuid4()),uuid4(),ticket,600)
        actor(support);assert v(record,*args)==uid
        actor(ops);assert v(approve,uid,ret,725,True)=='SUPPLIER'
        assert v(approve,uid,ret,725,True)=='SUPPLIER'
        # Exact confirmed supplier cost visible to the independently assigned staff,
        # while buyer sees canonical refund fields only.
        for u,r in ((seller,'SELLER'),(ops,'OPERATIONS'),(finance,'FINANCE')):check(read(u,r),r,'SUPPLIER',725)
        _bridge.typed_projection(db,ret,order,seller,ops,finance,other,'SUPPLIER',False)
        check(read(buyer,'BUYER'),'BUYER')
        with db.transaction(force_rollback=True):
            actor(finance);run("INSERT INTO gs_reverse_cost_review.read_assignment_revocations(assignment_id) VALUES(%s)",assignments['FINANCE']);denied(finance,'FINANCE');check(read(buyer,'BUYER'),'BUYER')
        with db.transaction(force_rollback=True):
            actor(ops);run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'",independent_v)
            denied(ops,'OPERATIONS');denied(seller,'SELLER');denied(finance,'FINANCE');check(read(buyer,'BUYER'),'BUYER')
        # Actual direct role has no private schema or execute. Fixture's
        # privileged call is only a test of the function contract, not an admitted RPC.
        with db.transaction(force_rollback=True):
            actor(buyer);run('SET LOCAL ROLE authenticated')
            try:v('SELECT gs_reverse_cost_review.read_assigned(%s,%s)',ret,'BUYER')
            except DBError as e:assert e.sqlstate=='42501'
            else:raise AssertionError('unexpected public projection execution')
    else:
        check(read(buyer,'BUYER'),'BUYER',after=True)
        for u,r in ((seller,'SELLER'),(ops,'OPERATIONS'),(finance,'FINANCE')):check(read(u,r),r,'SUPPLIER',725,after=True)
        _bridge.typed_projection(db,ret,order,seller,ops,finance,other,'SUPPLIER',True)
        assert v("SELECT count(*) FROM gs_reverse_cost_review.liabilities WHERE return_id=%s AND responsibility='SUPPLIER' AND amount_minor=725 AND buyer_fee_minor=0",ret)==1
    assert v(snapshot,*snapargs)==before
    print('PASS Q98/Q101 '+('after actual canonical refund, exact owner ₹25 and separate supplier ₹7.25' if after else 'current assigned roles, pending→HOLD→separate supplier, owner fee0, foreign/revoke/default-deny')+'; unchanged canonical rows/no payout or charge',flush=True,file=__import__('sys').stderr)
