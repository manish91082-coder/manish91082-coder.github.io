"""Decision #101 against native delivered pickup and physically received returns."""
from hashlib import sha256
from uuid import uuid4

import psycopg


def exercise_city_test_pickup_return_cost(db, order, pickup_approval, fixture):
    read = "SELECT marketplace.read_my_city_test_pickup_return_cost(%s)"
    buyer, seller, counter, verifier, ops, supplier = (
        fixture[k] for k in ("buyer_user","seller_user","counter_user","verifier","ops","seller_org")
    )
    def one(sql,*args):
        return db.execute(sql,args).fetchone()[0]

    def as_actor(user,sql,*args):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))
            db.execute("SET LOCAL ROLE authenticated")
            value=one(sql,*args)
            db.execute("RESET ROLE")
            return value

    def denied(user,ret):
        try:
            as_actor(user,read,ret)
        except psycopg.Error as error:
            assert error.sqlstate=="42501",str(error)
        else:
            raise AssertionError("unexpected pickup return cost access")

    def ledger():
        return one("""SELECT jsonb_build_array(
          (SELECT count(*) FROM marketplace.payments), (SELECT count(*) FROM marketplace.refunds),
          (SELECT count(*) FROM marketplace.city_commercial_settlement_postings),
          (SELECT count(*) FROM marketplace.inventory_movements))""")

    def digest(value):
        return sha256(("TEST return "+value).encode()).hexdigest()

    for member,operation in ((fixture["seller_member"],"REVIEW"),(fixture["counter_member"],"RECEIVE")):
        db.execute("""INSERT INTO marketplace.city_commercial_return_staff_authorizations
          (pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until)
          VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')""",(pickup_approval,member,operation,digest(operation)))

    cases=(
        ("CHANGE_OF_MIND","INTACT","CHANGE_OF_MIND","GRAMSETU"),
        ("WRONG_ITEM","WRONG_ITEM","SUPPLIER_CONFIRMED","SUPPLIER"),
        ("DAMAGED","DAMAGED","UNRESOLVED","HOLD"),
        ("DAMAGED","INTACT","SUPPLIER_CONFIRMED","HOLD"),
    )
    for reason,condition,finding,expected in cases:
        with db.transaction(force_rollback=True):
            ret=uuid4()
            receipt=digest("receipt "+str(ret))
            original_ledger=ledger()
            assert as_actor(buyer,"SELECT marketplace.request_my_city_commercial_return(%s,%s,1,%s,NULL,true)",order,ret,reason)==ret
            denied(ops,ret)
            assert as_actor(seller,"SELECT marketplace.approve_city_commercial_return(%s,%s,%s,1,%s,true)",
                            order,ret,uuid4(),digest("seller review"))==ret
            assert as_actor(counter,"SELECT marketplace.receive_city_commercial_return(%s,%s,%s,1,%s,%s,true)",
                            order,ret,uuid4(),condition,receipt)
            after_receipt=ledger()
            assert original_ledger[:3]==after_receipt[:3]
            denied(ops,ret)
            resolved=finding!="UNRESOLVED"
            db.execute("""INSERT INTO marketplace.city_test_pickup_return_cost_reviews
              (return_id,supplier_id,verifier_id,ops_id,finding,receipt_sha256,finding_sha256,cost_sha256,cost_minor,
               approved_at,expires_at)
              VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour')""",
              (ret,supplier,verifier,ops,finding,receipt,digest("finding"),digest("cost") if resolved else None,
               125 if resolved else None))
            for user in (buyer,seller,counter,verifier):
                denied(user,ret)
            result=as_actor(ops,read,ret)
            assert result==dict(responsibility=expected,reviewedCostMinor=None if expected=="HOLD" else 125,
                currency="INR",buyerCollectionFeeDeductionMinor=0,collectionFeeMinor=0,
                settlementAction="NOT_AUTHORIZED",testOnly=True)
            assert ledger()==after_receipt
            if resolved:
                try:
                    with db.transaction():
                        db.execute("UPDATE marketplace.city_test_pickup_return_cost_reviews SET cost_minor=126 WHERE return_id=%s",(ret,))
                except psycopg.Error as error:
                    assert error.sqlstate=="55000",str(error)
                else:
                    raise AssertionError("review evidence was overwritten")
            db.execute("UPDATE marketplace.city_test_pickup_return_cost_reviews SET revoked_at=clock_timestamp() WHERE return_id=%s",(ret,))
            denied(ops,ret)
            assert ledger()==after_receipt
    print("PASS #101 exact received pickup: GramSetu mind change, confirmed supplier, disputed or mismatched hold; zero buyer deduction and no ledger writes")
