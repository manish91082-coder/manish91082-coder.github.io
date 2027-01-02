"""Run actual City P0 inward-stock seller/verifier browser test on restored disposable PostgREST.
Called after evidence browser tests on a separate still-DRAFT canonical variant, before intake cancellation.
"""
import json
import subprocess
from decimal import Decimal
from pathlib import Path
from uuid import uuid4


def exercise_city_p0_inbound_browser(db,rpc,env,actors,draft,location,organisation):
    listing,sku=db.execute("""SELECT v.listing_id,v.sku_id FROM marketplace.city_p0_reviewed_variant_drafts v
        JOIN marketplace.product_skus s ON s.id=v.sku_id JOIN marketplace.seller_listings l ON l.id=v.listing_id
        WHERE v.draft_id=%s AND s.variant_name='प्रकार B' AND l.listing_status='DRAFT'""",(draft,)).fetchone()
    seller,reviewer,ops=(actors[name]["token"] for name in ("seller","reviewer","ops"))
    refs={"origin_ref":"QA-ORIGIN-INBOUND","specification_ref":"QA-BROWSER-REF2","compliance_ref":"QA-COMPLIANCE-INBOUND",
          "media_ref":"QA-MEDIA-INBOUND","rights_ref":"QA-RIGHTS-INBOUND","handling_ref":"QA-HANDLING-INBOUND"}
    submission=rpc("submit_city_p0_test_variant_evidence",{"p_listing_id":str(listing),"p_request_id":str(uuid4()),
        "p_evidence":refs,"p_unit_price":12,"p_confirmed":True},seller)["submission_id"]
    rpc("review_city_p0_test_variant_evidence",{"p_listing_id":str(listing),"p_submission_id":submission,
        "p_request_id":str(uuid4()),"p_confirmed":True},reviewer)
    rpc("publish_city_p0_test_variant",{"p_listing_id":str(listing),"p_submission_id":submission,
        "p_request_id":str(uuid4()),"p_confirmed":True},ops)
    assert db.execute("SELECT marketplace.city_p0_test_variant_evidence_is_current(%s)",(listing,)).fetchone()==(True,)
    before_payments=db.execute("SELECT count(*) FROM marketplace.payments").fetchone()
    fixture=dict(listing=str(listing),location=str(location),**actors)
    script=Path(__file__).resolve().parents[1]/"gramsetu/marketplace/e2e/city-p0-inbound-restore.cjs"
    subprocess.run(["node",str(script)],env=dict(env,GRAMSETU_CITY_INBOUND_FIXTURE=json.dumps(fixture)),check=True,timeout=90)
    assert db.execute("SELECT count(*) FROM marketplace.city_p0_inbound_receipts WHERE listing_id=%s",(listing,)).fetchone()==(2,)
    assert db.execute("""SELECT i.disposition,i.accepted_quantity,i.quarantine_quantity
        FROM marketplace.city_p0_inbound_inspections i JOIN marketplace.city_p0_inbound_receipts r ON r.id=i.receipt_id
        WHERE r.listing_id=%s ORDER BY i.disposition""",(listing,)).fetchall()==[("COUNT_MISMATCH",0,2),("PARTIAL_ACCEPTED",2,1)]
    assert db.execute("""SELECT sum(quantity_received),sum(quantity_available) FROM marketplace.inventory_lots
        WHERE product_sku_id=%s AND organisation_id=%s""",(sku,organisation)).fetchone()==(Decimal(5),Decimal(2))
    assert db.execute("""SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements m
        JOIN marketplace.inventory_lots lot ON lot.id=m.inventory_lot_id WHERE lot.product_sku_id=%s""",(sku,)).fetchone()==(4,Decimal(5))
    assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone()==before_payments
    print("PASS: restored PostgREST actual City seller inward and verifier count/accept via browser; two receipts and inspections, five received, only two available, no money.")
