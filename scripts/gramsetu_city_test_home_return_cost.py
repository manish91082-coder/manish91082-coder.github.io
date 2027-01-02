"""Decision #101 native HOME receipt from the existing return workflow."""
from hashlib import sha256

import psycopg


def exercise_city_test_home_return_cost(db, ret, supplier, buyer, verifier, ops, receipt, finding, expected):
    read="SELECT marketplace.read_my_city_test_return_cost(%s,%s)"
    digest=lambda value:sha256(("synthetic home return cost "+value).encode()).hexdigest()

    def as_user(user,lane):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))
            db.execute("SET LOCAL ROLE authenticated")
            result=db.execute(read,(ret,lane)).fetchone()[0]
            db.execute("RESET ROLE")
            return result

    def denied(user,lane):
        try:
            as_user(user,lane)
        except psycopg.Error as error:
            assert error.sqlstate=="42501",str(error)
        else:
            raise AssertionError("unexpected HOME reverse cost access")

    denied(ops,"HOME")
    resolved=finding!="UNRESOLVED"
    db.execute("""INSERT INTO marketplace.city_test_return_cost_reviews
      (return_id,lane,supplier_id,verifier_id,ops_id,finding,receipt_sha256,finding_sha256,cost_sha256,cost_minor,approved_at,expires_at)
      VALUES(%s,'HOME',%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour')""",
        (ret,supplier,verifier,ops,finding,receipt,digest("finding"),digest("receipt") if resolved else None,125 if resolved else None))
    denied(buyer,"HOME")
    denied(verifier,"HOME")
    denied(ops,"PICKUP")
    assert as_user(ops,"HOME")==dict(responsibility=expected,reviewedCostMinor=125 if resolved else None,
        currency="INR",buyerCollectionFeeDeductionMinor=0,collectionFeeMinor=0,settlementAction="NOT_AUTHORIZED",testOnly=True)
    db.execute("UPDATE marketplace.city_test_return_cost_reviews SET revoked_at=clock_timestamp() WHERE return_id=%s",(ret,))
    denied(ops,"HOME")
    print("PASS #101 native HOME return",finding,expected,"zero buyer deduction, no settlement instruction, wrong lane denied")
