"""Decision #102, exact native receipt and approval only in an isolated TEST database."""
import json
from pathlib import Path
import subprocess
from uuid import uuid4

import psycopg

from gramsetu_city_commercial_return_test import exercise_city_commercial_return


def exercise_city_test_refund_receipt_gate(db, fixture, merchant, finance, ops):
    order=fixture["order"]
    quote="SELECT marketplace.quote_my_city_commercial_refund(%s)"
    approve="SELECT marketplace.approve_my_city_commercial_refund(%s,%s,%s,%s)"
    queue="SELECT marketplace.list_my_city_commercial_return_work('BUYER',20)"
    evidence="e"*64

    def one(sql,*args):
        return db.execute(sql,args).fetchone()[0]

    def scoped(user,sql,*args):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))
            db.execute("SET LOCAL ROLE authenticated")
            result=one(sql,*args)
            db.execute("RESET ROLE")
            return result

    def denied(user,sql,*args):
        try:
            scoped(user,sql,*args)
        except psycopg.Error:
            return
        raise AssertionError("refund admitted before verified physical receipt or for the wrong amount")

    def refund_count():
        return one("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",order)

    db.execute("""INSERT INTO marketplace.city_commercial_refund_release_policies
      (merchant_account_id,evidence_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled)
      VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true)""",
      (merchant,evidence,finance,ops))
    snapshots={}
    def before_receipt(ret):
        snapshots["approved"]=scoped(fixture["buyer"],queue)
        assert refund_count()==0
        denied(finance,quote,ret)
        denied(finance,approve,ret,uuid4(),2500,evidence)
        assert refund_count()==0
    ret=exercise_city_commercial_return(db,dict(fixture,before_receipt=before_receipt))
    snapshots["received"]=scoped(fixture["buyer"],queue)
    assert refund_count()==0
    amount=scoped(finance,quote,ret)
    assert amount["quantity"]==1 and amount["amountMinor"]==2500
    request=uuid4()
    denied(finance,approve,ret,request,2499,evidence)
    assert refund_count()==0
    approved=scoped(finance,approve,ret,request,2500,evidence)
    assert scoped(finance,approve,ret,request,2500,evidence)==approved
    assert refund_count()==1
    assert one("SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s",approved)==0
    assert one("SELECT refund_status FROM marketplace.refunds WHERE id=%s",approved)=="APPROVED"
    assert one("SELECT payment_status FROM marketplace.payments WHERE order_id=%s",order)=="CAPTURED"
    snapshots["financePending"]=scoped(fixture["buyer"],queue)
    test=Path(__file__).resolve().parents[1]/"gramsetu/marketplace/e2e/city-commercial-refund-receipt-gate-restore.cjs"
    subprocess.run(["node",str(test)],check=True,timeout=60,text=True,input=json.dumps(snapshots))
    print("PASS #102 approved return before receipt denied; exact physically received quantity gives one TEST intent, no provider journal")
