#!/usr/bin/env python3
"""Exercise Marketplace RPCs over loopback PostgREST after a synthetic restore."""

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from decimal import Decimal
import hmac
import json
from math import ceil
import os
from pathlib import Path
import re
import subprocess
from selectors import DefaultSelector, EVENT_READ
from threading import Barrier
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import UUID, uuid4

from gramsetu_city_p0_draft_site_http_test import exercise_city_p0_draft_site_browser

import psycopg

from gramsetu_p0_schema import check_p0_checkout_schema
from gramsetu_registration_fixture import registration_request


def access_token(subject, secret):
    def encode(value):
        return base64.urlsafe_b64encode(value).rstrip(b"=")

    claims = json.dumps({"sub": str(subject), "role": "authenticated", "exp": int(time.time()) + 120})
    message = encode(b'{"alg":"HS256","typ":"JWT"}') + b"." + encode(claims.encode())
    signature = encode(hmac.digest(secret, message, "sha256"))
    return (message + b"." + signature).decode()


def exercise_ops_demand_signals(db, rpc, read, secret, http_port, frontend):
    operator, unassigned, seller, expired = (uuid4() for _ in range(4))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',
               (operator, unassigned, seller, expired))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES "
               "(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')",
               (operator, unassigned, expired))
    db.execute("INSERT INTO marketplace.demand_signal_test_districts VALUES "
               "('ujjain','उज्जैन'),('indore','इंदौर')")
    db.execute("INSERT INTO marketplace.demand_signal_test_scopes VALUES "
               "(%s,'ujjain',now()+interval '2 days'),(%s,'indore',now()-interval '1 second'),"
               "(%s,'ujjain',now()+interval '2 days'),(%s,'ujjain',now()-interval '1 second')",
               (operator, operator, seller, expired))
    week, = db.execute("SELECT date_trunc('week',now() AT TIME ZONE 'Asia/Kolkata')::date").fetchone()
    db.execute("""
        INSERT INTO marketplace.demand_signal_test_observations
        SELECT district, %s::date+offset_days, reason, gen_random_uuid()
        FROM (VALUES ('ujjain',-7,'STOCK',5),('ujjain',-7,'PICKUP',4),('ujjain',-7,'SERVICE',12),
                     ('ujjain',0,'PICKUP',22),('ujjain',-14,'PICKUP',25),('indore',-7,'STOCK',29))
             groups(district,offset_days,reason,households)
        CROSS JOIN LATERAL generate_series(1,households)
    """, (week,))
    db.execute("""
        INSERT INTO marketplace.demand_signal_test_observations
        SELECT * FROM marketplace.demand_signal_test_observations WHERE reason='PICKUP'
        ON CONFLICT DO NOTHING
    """)
    operator_token, unassigned_token, seller_token, expired_token = (
        access_token(actor, secret) for actor in (operator, unassigned, seller, expired))
    name = "list_ops_test_demand_signals"
    assert rpc(name, {}, expected_status=401)["code"] == "42501"
    for denied in (unassigned_token, seller_token, expired_token):
        assert rpc(name, {}, denied, expected_status=403)["message"] == "demand_signals_operations_scope_required"
    for table in ("districts", "scopes", "observations"):
        assert read(f"demand_signal_test_{table}?select=*", operator_token, expected_status=403)["code"] == "42501"
    assert rpc(name, {"p_district":"indore"}, operator_token, expected_status=404)["code"] == "PGRST202"
    expected = [{"band":"10–19", "reason":"SERVICE", "district":"उज्जैन"},
                {"band":"5–9", "reason":"STOCK", "district":"उज्जैन"}]
    result = rpc(name, {}, operator_token)
    assert set(result) == {"week_start", "week_end", "signals"} and result["signals"] == expected
    assert rpc(name, {}, operator_token) == result
    if frontend:
        env = dict(os.environ, GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_P0_CITY_FIXTURE=json.dumps({"operatorId":str(operator),"deniedId":str(seller),"phase":"demand-signals", "buyerId":str(operator),
                     "operatorToken":operator_token, "sellerToken":seller_token}))
        env.pop("PGRST_JWT_SECRET", None)
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/franchise-p0-restore.cjs"
        child = subprocess.run(["node",str(script)],env=env,check=True,timeout=90,
                               stdout=subprocess.PIPE,text=True)
        for receipt in verify_scoped_widths(child.stdout,"OPS_OVERVIEW"):
            print(receipt)
    db.execute("UPDATE marketplace.platform_roles SET revoked_at=now() WHERE user_id=%s", (operator,))
    assert rpc(name, {}, operator_token, expected_status=403)["message"] == "demand_signals_operations_scope_required"
    print("PASS: demand signals band distinct synthetic households, suppress small and out-of-scope groups, and enforce role and revocation")


def verify_suggestion_receipts(output):
    routes = ("SELLER_OVERVIEW_READBACK", "OPS_AI_READBACK")
    receipts = [line for line in output.splitlines() if line.startswith(routes)]
    if receipts != [f"{route} {width}" for width in (390,1440) for route in routes]:
        raise ValueError("Incomplete workspace suggestion receipts")
    return receipts


def verify_scoped_widths(output, role):
    labels = ("OPS_OVERVIEW_READBACK", "PARTNER_TASKS_READBACK")
    tag = role + "_READBACK"
    receipts = [line for line in output.splitlines() if line.startswith(labels)]
    if tag not in labels or receipts != [f"{tag} 390", f"{tag} 1440"]:
        raise ValueError("Incomplete scoped browser receipts")
    return receipts


def exercise_workspace_suggestions(db, rpc, read, secret, http_port, frontend):
    seller, other, ops, buyer = (uuid4() for _ in range(4))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',(seller,other,ops,buyer))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'OPERATIONS_ADMIN')",(ops,))
    db.execute("INSERT INTO marketplace.demand_signal_test_districts VALUES ('bhopal','भोपाल')")
    db.execute("INSERT INTO marketplace.demand_signal_test_scopes VALUES "
               "(%s,'ujjain',now()+interval '2 days'),(%s,'bhopal',now()+interval '2 days')",(ops,ops))
    customer, = db.execute("INSERT INTO marketplace.customer_profiles(user_id,display_name) VALUES (%s,'Private QA buyer') RETURNING id",
                           (buyer,)).fetchone()
    sku, = db.execute("""INSERT INTO marketplace.product_skus(sku_code,product_name,category_code,product_status)
                         VALUES ('QA-SUGGESTIONS-86','परीक्षण साझा SKU','ART','ACTIVE') RETURNING id""").fetchone()
    organisations = []
    for actor,name,district,stock,capacity in (
        (seller,"पहला परीक्षण विक्रेता","ujjain",2,0), (other,"दूसरा परीक्षण विक्रेता","indore",20,7)
    ):
        org, = db.execute("""INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by)
            VALUES ('SELLER',%s,'VERIFIED',%s) RETURNING id""",(name,actor)).fetchone()
        organisations.append(org)
        db.execute("INSERT INTO marketplace.seller_profiles(organisation_id,verification_status) VALUES (%s,'VERIFIED')",(org,))
        db.execute("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) "
                   "VALUES (%s,%s,'OWNER','ACTIVE')",(org,actor))
        source, = db.execute("INSERT INTO marketplace.producer_sites(organisation_id,village,district) "
                             "VALUES (%s,'Synthetic circle',%s) RETURNING id",(org,district)).fetchone()
        origin, = db.execute("""INSERT INTO marketplace.origin_claims
            (organisation_id,producer_site_id,product_sku_id,activity_claim,village,district)
            VALUES (%s,%s,%s,'MADE','Synthetic circle',%s) RETURNING id""",(org,source,sku,district)).fetchone()
        db.execute("""INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,unit_price,listing_status)
            VALUES (%s,%s,%s,50,'PUBLISHED')""",(org,sku,origin))
        site, = db.execute("""INSERT INTO marketplace.inventory_locations(organisation_id,location_name,district,location_status)
            VALUES (%s,%s,%s,'ACTIVE') RETURNING id""",(org,name,district)).fetchone()
        db.execute("""INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
            quantity_received,quantity_available,lot_status) VALUES (%s,%s,%s,'QA-SUGGESTIONS-86',%s,%s,'AVAILABLE')""",
                   (org,sku,site,stock,stock))
        db.execute("INSERT INTO marketplace.suggestion_test_pickup_districts VALUES (%s,%s)",(site,district))
        db.execute("""INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
            VALUES (%s,now()+interval '15 minutes',now()+interval '40 minutes',8,%s)""",(site,capacity))
        for order_state in (["ORDER_CREATED","DELIVERED"] if actor==seller else ["PAYMENT_PENDING"] * 2):
            reference = str(uuid4())
            db.execute("""INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,
                delivery_address_snapshot,subtotal,grand_total,order_status,idempotency_key)
                VALUES (%s,%s,%s,'{"test_private":"private-address"}',50,50,%s,%s)""",
                (reference,customer,org,order_state,reference))
    seller_token, other_token, ops_token, buyer_token = (access_token(person,secret) for person in (seller,other,ops,buyer))
    seller_read = "list_my_seller_test_suggestions"
    ops_read = "list_ops_test_workspace_suggestions"
    for method in (seller_read,ops_read):
        assert rpc(method,{},expected_status=401)["code"] == "42501"
        assert rpc(method,{},buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(ops_read,{},seller_token,expected_status=403)["code"] == "42501"
    assert rpc("list_ops_test_demand_signals",{},seller_token,expected_status=403)["code"] == "42501"
    assert rpc(seller_read,{},ops_token,expected_status=403)["code"] == "42501"
    assert read("suggestion_test_pickup_districts?select=*",ops_token,expected_status=403)["code"] == "42501"
    own = rpc(seller_read,{},seller_token)
    assert own["sellers"] == [{"seller":"पहला परीक्षण विक्रेता","listed":1,"low_stock":1,"stock_unknown":0,
                              "awaiting":1,"delivered":1,"basis":"RECORDED_TEST_DATA"}]
    assert rpc(seller_read,{},other_token)["sellers"] == [{"seller":"दूसरा परीक्षण विक्रेता","listed":1,"low_stock":0,
        "stock_unknown":0,"awaiting":2,"delivered":0,"basis":"RECORDED_TEST_DATA"}]
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='QUARANTINE' WHERE organisation_id=%s AND product_sku_id=%s",
               (organisations[0],sku))
    try:
        missing, = rpc(seller_read,{},seller_token)["sellers"]
        assert (missing["low_stock"],missing["stock_unknown"]) == (0,1)
    finally:
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='AVAILABLE' WHERE organisation_id=%s AND product_sku_id=%s",
                   (organisations[0],sku))
    view = rpc(ops_read,{},ops_token)
    assert view["districts"] == [{"district":"भोपाल","open_slots":0,"remaining":None,"basis":"NO_RECORDED_SLOTS"},
          {"district":"उज्जैन","open_slots":1,"remaining":0,"basis":"RECORDED_TEST_DATA"}]
    assert view["demand"] == rpc("list_ops_test_demand_signals",{},ops_token)
    assert {signal["district"] for signal in view["demand"]["signals"]} == {"उज्जैन"}
    if frontend:
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_P0_CITY_FIXTURE=json.dumps({"phase":"workspace-suggestions","buyerId":str(buyer),
                      "sellerId":str(seller),"otherId":str(other),"opsId":str(ops),
                      "opsToken":ops_token,"sellerToken":seller_token,"otherToken":other_token}))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/franchise-p0-restore.cjs"
        child = subprocess.run(["node",str(script)],env=env,check=True,timeout=90,
                               stdout=subprocess.PIPE,text=True)
        receipts = verify_suggestion_receipts(child.stdout)
        for receipt in receipts:
            print(receipt)
    db.execute("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE user_id=%s AND organisation_id=%s",
               (seller,organisations[0]))
    assert rpc(seller_read,{},seller_token,expected_status=403)["code"] == "42501"
    db.execute("UPDATE marketplace.demand_signal_test_scopes SET valid_until=now() WHERE operator_id=%s",(ops,))
    assert rpc(ops_read,{},ops_token,expected_status=403)["code"] == "42501"
    print("PASS: workspace suggestions distinguish shared-SKU seller ownership, permitted districts, absence and revocation")


def exercise_registration_http(db, rpc, read, secret):
    applicant, unrelated, reviewer = uuid4(), uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s), (%s), (%s)', (applicant, unrelated, reviewer))
    db.execute("INSERT INTO marketplace.platform_roles (user_id, platform_role) VALUES (%s, 'VERIFIER')", (reviewer,))
    applicant_token, unrelated_token, reviewer_token = (
        access_token(person, secret) for person in (applicant, unrelated, reviewer)
    )
    schema, payload, consent = registration_request()
    submit = "submit_registration"
    params = {"p_application_type": "PRODUCER", "p_form_schema_version": schema, "p_intake_payload": payload,
              "p_consent_snapshot": consent, "p_idempotency_key": str(uuid4())}
    queue = "list_registration_review_queue"
    status_list = "registration_intakes?select=id,application_status"
    events = "registration_review_events?select=id,event_type"
    assert rpc(submit, params, expected_status=401)["code"] == "42501"
    assert read(status_list, expected_status=401)["code"] == "42501"
    assert read(events, expected_status=401)["code"] == "42501"
    assert rpc(queue, {}, expected_status=401)["code"] == "42501"

    intake = rpc(submit, params, applicant_token)
    assert rpc(submit, params, applicant_token) == intake
    assert read(status_list, applicant_token) == [{"id": intake, "application_status": "SUBMITTED"}]
    assert read(status_list, unrelated_token) == []
    assert rpc(queue, {}, applicant_token, expected_status=403)["message"] == "REVIEWER_REQUIRED"

    pending, = rpc(queue, {}, reviewer_token)
    assert set(pending) == {"intake_id", "application_type", "application_status",
                            "form_schema_version", "submitted_at", "updated_at"}
    assert pending["intake_id"] == intake and pending["application_status"] == "SUBMITTED"
    action = {"p_registration_intake_id": intake, "p_event_type": "STARTED_REVIEW",
              "p_decision_code": "REVIEW_STARTED", "p_idempotency_key": str(uuid4()), "p_event_payload": {}}
    review = "review_registration"
    assert rpc(review, action, applicant_token, expected_status=403)["message"] == "REVIEWER_REQUIRED"
    first = rpc(review, action, reviewer_token)
    assert rpc(review, action, reviewer_token) == dict(first, replayed=True)
    assert first["application_status"] == "UNDER_REVIEW"
    assert read(status_list, applicant_token) == [{"id": intake, "application_status": "UNDER_REVIEW"}]
    assert read(events, applicant_token) == []
    assert read(events, reviewer_token) == [{"id": first["review_event_id"], "event_type": "STARTED_REVIEW"}]

    changed = dict(action, p_event_type="NOTE_ADDED", p_decision_code="OTHER")
    assert rpc(review, changed, reviewer_token, expected_status=400)["message"] == "REVIEW_IDEMPOTENCY_KEY_CONFLICT"
    assert db.execute("SELECT count(*) FROM marketplace.registration_intakes").fetchone() == (1,)
    assert db.execute("SELECT count(*) FROM marketplace.registration_review_events").fetchone() == (1,)
    revoked = db.execute("""
        UPDATE marketplace.platform_roles SET revoked_at = now()
         WHERE user_id = %s AND platform_role = 'VERIFIER' AND revoked_at IS NULL
    """, (reviewer,))
    assert revoked.rowcount == 1
    assert rpc(queue, {}, reviewer_token, expected_status=403)["message"] == "REVIEWER_REQUIRED"
    assert read(events, reviewer_token) == []
    assert read(status_list, reviewer_token) == []
    assert rpc(review, action, reviewer_token, expected_status=403)["message"] == "REVIEWER_REQUIRED"
    assert rpc(review, dict(changed, p_idempotency_key=str(uuid4())),
               reviewer_token, expected_status=403)["message"] == "REVIEWER_REQUIRED"
    assert read(status_list, applicant_token) == [{"id": intake, "application_status": "UNDER_REVIEW"}]
    assert db.execute("SELECT count(*) FROM marketplace.registration_review_events").fetchone() == (1,)
    print("PASS: restored HTTP Producer and reviewer routes enforce role scope, exact replay and same-session revocation")


def verify_overview_receipts(output, route, widths):
    tags = ("CUSTOMER_OVERVIEW_OFFERS","PRODUCER_OVERVIEW_INTAKE")
    receipts = [line for line in output.splitlines() if line.startswith(tags)]
    if route not in tags or receipts != [f"{route} {width}" for width in widths]:
        raise ValueError("Incomplete original overview receipts")
    for receipt in receipts:
        print(receipt)


def verify_delivery_readback(output):
    receipts = output.splitlines()
    if receipts != ["PARTNER_DELIVERIES_CANCELLED 390","PARTNER_DELIVERIES_CANCELLED 1365"]:
        raise ValueError("Incomplete partner deliveries browser receipts")
    return receipts


def verify_verification_receipt(output, width):
    prefix = "PRODUCER_VERIFICATION_INTAKE"
    receipts = [line for line in output.splitlines() if line.startswith(prefix)]
    if width not in (390, 1365) or receipts != [f"{prefix} {width}"]:
        raise ValueError("Incomplete original Producer Verification receipt")
    return receipts[0]


def verify_profile_receipt(output, width):
    receipts = [line for line in output.splitlines() if line.startswith("PRODUCER_PROFILE_LOCAL_AND_INTAKE")]
    if width not in (390,1365) or receipts != [f"PRODUCER_PROFILE_LOCAL_AND_INTAKE {width}"]:
        raise ValueError("Incomplete original Producer Profile receipt")
    print(receipts[0])


def exercise_registration_browser(db, rpc, secret, http_port, frontend):
    address = urlsplit(frontend)
    if (address.scheme, address.hostname, address.path) != ("http", "127.0.0.1", "/gramsetu/marketplace/") or (
        not address.port or address.username or address.password or address.query or address.fragment
    ):
        raise ValueError("Use a loopback Marketplace page for the synthetic browser check")

    browser_script = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "e2e" / "registration-restore.cjs"
    schema, payload, consent = registration_request()
    for width in (1365, 390):
        producer, reviewer = uuid4(), uuid4()
        db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s), (%s)', (producer, reviewer))
        db.execute("INSERT INTO marketplace.platform_roles (user_id, platform_role) VALUES (%s, 'VERIFIER')", (reviewer,))
        request = {"p_application_type": "PRODUCER", "p_form_schema_version": schema, "p_intake_payload": payload,
                   "p_consent_snapshot": consent, "p_idempotency_key": str(uuid4())}
        intake = rpc("submit_registration", request, access_token(producer, secret))
        actors = {role: {"id": str(subject), "token": access_token(subject, secret)}
                  for role, subject in (("producer", producer), ("reviewer", reviewer))}
        env = dict(os.environ, GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_BROWSER_DUMMY_INTAKE=intake, GRAMSETU_BROWSER_ACTORS=json.dumps(actors),
                   GRAMSETU_BROWSER_VIEWPORT=str(width))
        env.pop("PGRST_JWT_SECRET", None)
        child = subprocess.run(["node", str(browser_script)], env=env, check=True, timeout=90,
                               stdout=subprocess.PIPE,text=True)
        verify_overview_receipts(child.stdout,"PRODUCER_OVERVIEW_INTAKE",[width])
        verify_profile_receipt(child.stdout,width)
        print(verify_verification_receipt(child.stdout, width))
        assert db.execute("SELECT application_status FROM marketplace.registration_intakes WHERE id = %s",
                          (intake,)).fetchone() == ("APPROVED_IN_PRINCIPLE",)
        assert db.execute("SELECT count(*) FROM marketplace.registration_review_events WHERE registration_intake_id = %s",
                          (intake,)).fetchone() == (2,)


def exercise_transfer_reconciliation(db, rpc, secret):
    site, name, operator, revoked_operator, day, transfer_id = db.execute("""
        SELECT source.id, source.location_name, dispatch.dispatcher_id, revoked_member.user_id,
               (dispatch.dispatched_at AT TIME ZONE 'Asia/Kolkata')::date, dispatch.transfer_id
          FROM marketplace.inventory_transfer_dispatches dispatch
          JOIN marketplace.inventory_lots lot ON lot.id = dispatch.source_lot_id
          JOIN marketplace.inventory_locations source ON source.id = dispatch.dispatch_source_location_id
          JOIN marketplace.inventory_reconciliation_site_assignments revoked
            ON revoked.location_id = dispatch.destination_location_id AND revoked.revoked_at IS NOT NULL
          JOIN marketplace.organisation_members revoked_member ON revoked_member.id = revoked.organisation_member_id
         WHERE lot.lot_code = 'Synthetic reconciliation source'
    """).fetchone()
    operator_token = access_token(operator, secret)
    revoked_token = access_token(revoked_operator, secret)

    roster = "list_assigned_reconciliation_sites"
    read = "read_inventory_transfer_reconciliation"
    params = {"p_location_id": str(site), "p_dispatch_day": day.isoformat()}
    assert rpc(roster, {}, operator_token) == [{"location_id": str(site), "location_name": name}]
    assert rpc(roster, {}, revoked_token) == []
    assert rpc(roster, {}, expected_status=401)["code"] == "42501"
    assert rpc(read, params, expected_status=401)["code"] == "42501"
    assert rpc(read, params, revoked_token, expected_status=403)["code"] == "42501"

    all_rows = rpc(read, params, operator_token)
    pending, = (row for row in all_rows if row["transfer_id"] == str(transfer_id))
    assert pending["direction"] == "OUTBOUND" and pending["receipt_status"] == "IN_TRANSIT"
    assert pending["dispatched_quantity"] == pending["in_transit_quantity"] == 1

    first, = rpc(read, {**params, "p_limit": 1}, operator_token)
    rest = rpc(read, {**params, "p_before_dispatched_at": first["dispatched_at"],
                      "p_before_transfer_id": first["transfer_id"]}, operator_token)
    assert [first, *rest] == all_rows
    assert rpc(roster, {}, expected_status=401)["code"] == "42501"
    print("PASS: PostgREST roster, signed-out and revoked denials, transfer quantities and cursor on restored synthetic data")


def exercise_assisted_intake(db, rpc, secret):
    approval, district, policy, operator = db.execute("""
        SELECT approval.id, approval.lgd_district_code, approval.policy_version, member.user_id
          FROM marketplace.gaon_saathi_request_approvals approval
          JOIN marketplace.gaon_saathi_operator_site_assignments assignment
            ON assignment.site_location_id = approval.site_location_id
          JOIN marketplace.organisation_members member ON member.id = assignment.organisation_member_id
         WHERE approval.item_code = 'school-notebooks' AND assignment.revoked_at IS NULL
    """).fetchone()
    customer, stranger, draft = uuid4(), uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s), (%s)', (customer, stranger))
    operator_token, customer_token, stranger_token = (
        access_token(actor, secret) for actor in (operator, customer, stranger)
    )

    counts = """SELECT (SELECT count(*) FROM marketplace.orders),
                       (SELECT count(*) FROM marketplace.outbox_events),
                       (SELECT count(*) FROM marketplace.gaon_saathi_assisted_drafts),
                       (SELECT count(*) FROM marketplace.consent_records WHERE purpose = 'GAON_SAATHI_DRAFT_REVIEW')"""
    before = db.execute(counts).fetchone()
    item = {"p_lgd_district_code": district, "p_request_kind": "supplies", "p_item_code": "school-notebooks"}
    result, = rpc("my_gaon_saathi_request_eligibility", item, operator_token)
    assert result["approval_id"] == str(approval) and result["policy_version"] == policy
    assert rpc("my_gaon_saathi_request_eligibility", item, customer_token) == []

    start = "start_my_gaon_saathi_draft"
    lookup = {"p_draft_id": str(draft)}
    initial = {**item, **lookup, "p_approval_id": str(approval)}
    assert rpc(start, initial, customer_token) == str(draft)
    assert rpc(start, initial, customer_token) == str(draft)
    area = result["service_area_id"]
    previous_capacity, = db.execute(
        "SELECT daily_capacity FROM marketplace.service_areas WHERE id=%s", (area,)
    ).fetchone()
    db.execute("UPDATE marketplace.service_areas SET daily_capacity=0 WHERE id=%s", (area,))
    try:
        closed_draft = {**initial, "p_draft_id": str(uuid4())}
        assert rpc(start, closed_draft, customer_token, expected_status=403)["code"] == "42501"
        assert rpc(start, initial, customer_token) == str(draft)
    finally:
        db.execute("UPDATE marketplace.service_areas SET daily_capacity=%s WHERE id=%s", (previous_capacity, area))
    prepare = "prepare_gaon_saathi_draft"
    quantity = {**lookup, "p_quantity": 3}
    assert rpc(prepare, quantity, customer_token, expected_status=403)["code"] == "42501"
    assert rpc(prepare, quantity, operator_token) == str(draft)

    read = "read_my_gaon_saathi_draft"
    assert rpc(read, lookup, stranger_token) == []
    assert rpc(read, lookup, expected_status=401)["code"] == "42501"
    review, = rpc(read, lookup, customer_token)
    assert (review["draft_id"], review["quantity"], review["site_policy_version"], review["draft_status"]) == (
        str(draft), 3, policy, "READY_FOR_REVIEW"
    )
    consent = "consent_to_my_gaon_saathi_draft"
    confirmed = {**lookup, "p_reviewed_quantity": 3, "p_reviewed_site_policy_version": policy,
                 "p_notice_version": "GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0", "p_customer_confirmed": True}
    assert rpc(consent, confirmed, operator_token, expected_status=403)["code"] == "42501"
    assert rpc(consent, {**confirmed, "p_customer_confirmed": False}, customer_token, expected_status=400)["code"] == "22023"
    consent_id = rpc(consent, confirmed, customer_token)
    assert rpc(consent, confirmed, customer_token) == consent_id
    review, = rpc(read, lookup, customer_token)
    assert review["draft_status"] == "CONSENT_RECORDED"
    assert db.execute(counts).fetchone() == (*before[:2], before[2] + 1, before[3] + 1)
    print("PASS: PostgREST assisted draft, scoped review, explicit consent and replay with unchanged orders and outbox")


def exercise_gaon_saathi_repair_quotes(db, rpc, secret, http_port, frontend):
    approval, district, policy, operator, source_member, site = db.execute("""
      SELECT approval.id,approval.lgd_district_code,approval.policy_version,member.user_id,member.id,approval.site_location_id
        FROM marketplace.active_gaon_saathi_request_approvals approval
        JOIN marketplace.gaon_saathi_operator_site_assignments scope ON scope.site_location_id=approval.site_location_id
        JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
       WHERE approval.request_kind='quote' AND approval.item_code='cycle-repair'
         AND member.membership_status='ACTIVE' AND scope.revoked_at IS NULL
       ORDER BY member.id LIMIT 1
    """).fetchone()
    buyer, other = uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)', (buyer,other))
    buyer_token, operator_token, other_token = (access_token(actor,secret) for actor in (buyer,operator,other))
    request_id = str(uuid4())
    scope = {"p_request_id":request_id}
    draft_scope = {"p_draft_id":request_id}
    assert rpc("start_my_gaon_saathi_draft",{
        **draft_scope,"p_approval_id":str(approval),"p_lgd_district_code":district,
        "p_request_kind":"quote","p_item_code":"cycle-repair"
    },buyer_token) == request_id
    assert rpc("prepare_gaon_saathi_draft",{**draft_scope,"p_quantity":None},operator_token) == request_id
    service, valid = db.execute("""SELECT ((clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date+3)::text,
      ((clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date+1)::text""").fetchone()
    offer = "offer_gaon_saathi_repair_quote"
    accept = "accept_my_gaon_saathi_repair_quote"
    read = "read_my_gaon_saathi_repair_quote"
    proposed = {**scope,"p_quote_id":str(uuid4()),"p_total_minor":25000,"p_inspection_minor":5000,
                "p_service_on":service,"p_valid_through":valid,
                "p_work_details":"Synthetic cycle brake repair","p_revision_reason":""}
    assert rpc(read,scope,expected_status=401)["code"] == "42501"
    assert rpc(read,scope,other_token,expected_status=403)["code"] == "42501"
    assert rpc(offer,proposed,buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(offer,proposed,operator_token,expected_status=500)["message"] == "gaon_saathi_repair_consent_required"
    grant = rpc("consent_to_my_gaon_saathi_draft", {
        **draft_scope,"p_reviewed_quantity":None,"p_reviewed_site_policy_version":policy,
        "p_notice_version":"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0","p_customer_confirmed":True
    },buyer_token)
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.partner_assignments),(SELECT count(*) FROM marketplace.outbox_events),
      (SELECT count(*) FROM marketplace.stock_reservations)"""
    before = db.execute(counts).fetchone()
    assert rpc(read,scope,buyer_token) == {"can_offer":False,"quote":None}
    assert rpc(read,scope,operator_token) == {"can_offer":True,"quote":None}
    assert rpc(offer,dict(proposed,p_work_details="\t\n"),operator_token,expected_status=400)["code"] == "22023"
    assert rpc(offer,dict(proposed,p_inspection_minor=25001),operator_token,expected_status=400)["code"] == "22023"
    first = rpc(offer,proposed,operator_token)
    assert rpc(offer,proposed,operator_token) == first
    assert rpc(offer,dict(proposed,p_total_minor=26000),operator_token,expected_status=400)["message"] == \
        "gaon_saathi_repair_conflicting_quote"

    def decision(quote_id, total_minor):
        return {**scope,"p_quote_id":quote_id,"p_reviewed_total_minor":total_minor,"p_confirmed":True}

    first_choice = decision(first,25000)
    assert rpc(accept,first_choice,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(accept,dict(first_choice,p_confirmed=False),buyer_token,expected_status=400)["code"] == "22023"
    assert rpc(accept,dict(first_choice,p_reviewed_total_minor=1),buyer_token,expected_status=400)["code"] == "22023"
    second_offer = dict(proposed,p_quote_id=str(uuid4()),p_total_minor=27500,p_revision_reason="Synthetic part added")
    assert rpc(offer,dict(second_offer,p_revision_reason="\t"),operator_token,expected_status=400)["message"] == \
        "gaon_saathi_repair_revision_reason_required"
    second = rpc(offer,second_offer,operator_token)
    assert rpc(accept,first_choice,buyer_token,expected_status=500)["message"] == "gaon_saathi_repair_quote_changed"
    shown = rpc(read,scope,buyer_token)["quote"]
    assert shown["previous_quoted_total_minor"] == 25000 and shown["previous_accepted_total_minor"] is None
    assert shown["can_accept"] and shown["total_minor"] == 27500
    assert not {"operator_user_id","buyer_user_id","request_id"} & shown.keys()
    second_choice = decision(second,27500)
    ready = Barrier(2)
    def confirm():
        ready.wait(timeout=5)
        return rpc(accept,second_choice,buyer_token)
    with ThreadPoolExecutor(max_workers=2) as workers:
        calls = [workers.submit(confirm) for _ in range(2)]
        assert [call.result(timeout=15) for call in calls] == [second,second]
    third = rpc(offer,dict(second_offer,p_quote_id=str(uuid4()),p_total_minor=30000,
                           p_revision_reason="Synthetic housing damage"),operator_token)
    shown = rpc(read,scope,buyer_token)["quote"]
    assert shown["id"] == third and not shown["accepted"] and shown["can_accept"]
    assert shown["previous_accepted_total_minor"] == 27500
    assert rpc(accept,second_choice,buyer_token) == second
    assert not rpc(read,scope,buyer_token)["quote"]["accepted"]

    for disable, restore, field, message in (
        ("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s",
         "UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s",
         (grant,),"gaon_saathi_repair_consent_required"),
        ("UPDATE marketplace.gaon_saathi_operator_site_assignments SET revoked_at=clock_timestamp() WHERE site_location_id=%s AND organisation_member_id=%s",
         "UPDATE marketplace.gaon_saathi_operator_site_assignments SET revoked_at=NULL WHERE site_location_id=%s AND organisation_member_id=%s",
         (site,source_member),"gaon_saathi_draft_site_ineligible"),
    ):
        db.execute(disable,field)
        try:
            assert not rpc(read,scope,buyer_token)["quote"]["can_accept"]
            assert rpc(read,scope,operator_token,expected_status=403)["code"] == "42501"
            assert rpc(accept,decision(third,30000),buyer_token,expected_status=500)["message"] == message
        finally:
            db.execute(restore,field)
    assert rpc(accept,decision(third,30000),buyer_token) == third
    finance_user, = db.execute("""SELECT user_id FROM marketplace.platform_roles
      WHERE platform_role='FINANCE' AND revoked_at IS NULL LIMIT 1""").fetchone()
    finance_token = access_token(finance_user,secret)
    expected_acceptances = 2
    booking_read = "read_my_gaon_saathi_repair_booking"
    book = "book_my_gaon_saathi_repair"

    def seed_slot(hour, day_offset=0):
        slot_id = str(uuid4())
        db.execute("""INSERT INTO marketplace.gaon_saathi_repair_slots
          (id,approval_id,site_id,opens_at,closes_at,capacity,remaining,is_open)
          SELECT %s,%s,%s,start_at,start_at + interval '1 hour',1,1,true
          FROM (SELECT ((%s::date + %s::integer + make_time(%s,0,0)) AT TIME ZONE 'Asia/Kolkata') start_at) slot""",
                   (slot_id,approval,site,service,day_offset,hour))
        return slot_id

    def historical_booking(actor, token, days_ago):
        request, quote, slot, booking = (str(uuid4()) for _ in range(4))
        args = {"p_draft_id":request}
        rpc("start_my_gaon_saathi_draft",{
            **args,"p_approval_id":str(approval),"p_lgd_district_code":district,
            "p_request_kind":"quote","p_item_code":"cycle-repair"
        },token)
        rpc("prepare_gaon_saathi_draft",{**args,"p_quantity":None},operator_token)
        consent_id = rpc("consent_to_my_gaon_saathi_draft",{
            **args,"p_reviewed_quantity":None,"p_reviewed_site_policy_version":policy,
            "p_notice_version":"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0","p_customer_confirmed":True
        },token)
        # Restore a past appointment as synthetic seed without changing the clock or booking guards.
        window = db.execute("""SELECT ((clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date-%s
                                + time '10:00') AT TIME ZONE 'Asia/Kolkata'""",
                            (days_ago,)).fetchone()[0]
        db.execute("""INSERT INTO marketplace.gaon_saathi_repair_quotes
          (id,request_id,operator_user_id,revision,total_minor,inspection_minor,service_on,valid_through,
           work_details,revision_reason,created_at)
          VALUES (%s,%s,%s,1,25000,5000,(%s AT TIME ZONE 'Asia/Kolkata')::date,
                  (%s AT TIME ZONE 'Asia/Kolkata')::date,'Synthetic brake work','',%s - interval '1 day')""",
                   (quote,request,operator,window,window,window))
        db.execute("""INSERT INTO marketplace.gaon_saathi_repair_quote_acceptances (quote_id,buyer_user_id,accepted_at)
          VALUES (%s,%s,%s - interval '12 hours')""",(quote,actor,window))
        db.execute("""INSERT INTO marketplace.gaon_saathi_repair_slots
          (id,approval_id,site_id,opens_at,closes_at,capacity,remaining)
          VALUES (%s,%s,%s,%s,%s + interval '1 hour',1,0)""",(slot,approval,site,window,window))
        db.execute("""INSERT INTO marketplace.gaon_saathi_repair_bookings
          (id,request_id,quote_id,slot_id,site_name,opens_at,closes_at,booked_at)
          SELECT %s,%s,%s,id,site_name,opens_at,closes_at,opens_at - interval '4 hours'
          FROM marketplace.gaon_saathi_repair_slots WHERE id=%s""",(booking,request,quote,slot))
        return request,booking,consent_id

    closed_request,closed_booking,_ = historical_booking(buyer,buyer_token,2)
    issue_request,issue_booking,issue_consent = historical_booking(other,other_token,3)

    browser_slot = seed_slot(10)
    second_browser_slot = seed_slot(13)
    wrong_day = seed_slot(10,day_offset=1)
    assert rpc(booking_read,{**scope,"p_quote_id":third},other_token,expected_status=403)["code"] == "42501"
    assert rpc(book,dict(second_choice,p_slot_id=browser_slot),buyer_token,
               expected_status=500)["message"] == "gaon_saathi_repair_quote_changed"
    if frontend:
        env = dict(os.environ, GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_REPAIR_BROWSER_FIXTURE=json.dumps({
                       "request":request_id,"service":service,"valid":valid,
                       "pastRequest":closed_request,"pastBooking":closed_booking,
                       "financeToken":finance_token,
                       "buyer":{"id":str(buyer),"token":access_token(buyer,secret)},
                       "operator":{"id":str(operator),"token":access_token(operator,secret)}
                   }))
        env.pop("PGRST_JWT_SECRET", None)
        script = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "e2e" / "gaon-repair-restore.cjs"
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
        browser_quote = rpc(read,scope,buyer_token)["quote"]
        assert browser_quote["accepted"]
        assert rpc(booking_read,{**scope,"p_quote_id":browser_quote["id"]},buyer_token)["booking"]["total_minor"] == 32500
        expected_acceptances += 1
    db.execute("UPDATE marketplace.gaon_saathi_repair_slots SET is_open=false WHERE id IN (%s,%s)",
               (browser_slot,second_browser_slot))
    assert db.execute("""SELECT count(*) FROM marketplace.gaon_saathi_repair_quote_acceptances accepted
        JOIN marketplace.gaon_saathi_repair_quotes quote ON quote.id=accepted.quote_id WHERE quote.request_id=%s""",
                      (request_id,)).fetchone() == (expected_acceptances,)
    shared_slot = seed_slot(11)
    booking_attempts = []
    for actor in (buyer,other):
        actor_token = access_token(actor,secret)
        new_request = str(uuid4())
        draft_args = {"p_draft_id":new_request}
        rpc("start_my_gaon_saathi_draft",{
            **draft_args,"p_approval_id":str(approval),"p_lgd_district_code":district,
            "p_request_kind":"quote","p_item_code":"cycle-repair"
        },actor_token)
        rpc("prepare_gaon_saathi_draft",{**draft_args,"p_quantity":None},operator_token)
        race_consent = rpc("consent_to_my_gaon_saathi_draft",{
            **draft_args,"p_reviewed_quantity":None,"p_reviewed_site_policy_version":policy,
            "p_notice_version":"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0","p_customer_confirmed":True
        },actor_token)
        quote = rpc(offer,dict(proposed,p_request_id=new_request,p_quote_id=str(uuid4())),operator_token)
        accept_args = dict(first_choice,p_request_id=new_request,p_quote_id=quote)
        with_slot = dict(accept_args,p_slot_id=shared_slot)
        assert rpc(book,with_slot,actor_token,expected_status=500)["message"] == "gaon_saathi_repair_quote_changed"
        rpc(accept,accept_args,actor_token)
        assert rpc(book,with_slot,operator_token,expected_status=403)["code"] == "42501"
        assert rpc(book,dict(with_slot,p_confirmed=False),actor_token,expected_status=400)["code"] == "22023"
        assert rpc(book,dict(with_slot,p_slot_id=wrong_day),actor_token,expected_status=500)["message"] == \
            "gaon_saathi_repair_slot_unavailable"
        db.execute("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s",(race_consent,))
        try:
            assert rpc(book,with_slot,actor_token,expected_status=500)["message"] == "gaon_saathi_repair_consent_required"
        finally:
            db.execute("UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s",(race_consent,))
        booking_attempts.append((actor_token,with_slot))

    actor_token,args = booking_attempts[0]
    db.execute("""CREATE FUNCTION marketplace.test_repair_booking_rollback() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic_repair_booking_rollback' USING ERRCODE='55000'; END $$""")
    db.execute("""CREATE TRIGGER test_repair_booking_rollback BEFORE INSERT
      ON marketplace.gaon_saathi_repair_bookings FOR EACH ROW EXECUTE FUNCTION marketplace.test_repair_booking_rollback()""")
    try:
        assert rpc(book,args,actor_token,expected_status=500)["message"] == "synthetic_repair_booking_rollback"
        assert db.execute("SELECT remaining FROM marketplace.gaon_saathi_repair_slots WHERE id=%s",
                          (shared_slot,)).fetchone() == (1,)
        assert rpc(read,{"p_request_id":args["p_request_id"]},actor_token)["quote"]["accepted"]
    finally:
        db.execute("DROP TRIGGER test_repair_booking_rollback ON marketplace.gaon_saathi_repair_bookings")
        db.execute("DROP FUNCTION marketplace.test_repair_booking_rollback()")

    ready = Barrier(2)
    def reserve(actor_token, args):
        ready.wait(timeout=5)
        return rpc(book,args,actor_token,expected_status=(200,500))

    with ThreadPoolExecutor(max_workers=2) as workers:
        results = [workers.submit(reserve,*attempt) for attempt in booking_attempts]
        outcomes = [call.result(timeout=15) for call in results]
    winner = next(index for index,result in enumerate(outcomes) if isinstance(result,str))
    loser = 1-winner
    assert outcomes[loser]["message"] == "gaon_saathi_repair_slot_unavailable"
    assert db.execute("SELECT remaining FROM marketplace.gaon_saathi_repair_slots WHERE id=%s",(shared_slot,)).fetchone() == (0,)
    for index,(actor_token,args) in enumerate(booking_attempts):
        exact = {key:args[key] for key in ("p_request_id","p_quote_id")}
        outcome = rpc(booking_read,exact,actor_token)
        assert outcome["slots"] == []
        assert rpc(read,{"p_request_id":args["p_request_id"]},actor_token)["quote"]["accepted"]
        if index == winner:
            assert outcome["booking"]["id"] == outcomes[winner]
            assert rpc(book,args,actor_token) == outcomes[winner]
            assert rpc(offer,dict(proposed,p_request_id=args["p_request_id"],p_quote_id=str(uuid4()),
                                  p_revision_reason="Different quote after booking"),
                       operator_token,expected_status=500)["message"] == "gaon_saathi_repair_already_booked"
        else:
            assert outcome["booking"] is None
    completion = "read_my_gaon_saathi_repair_completion"
    report = "report_gaon_saathi_repair_completed"
    respond = "record_my_gaon_saathi_repair_outcome"
    finance_read = "review_sandbox_repair_finance"

    def report_args(request, booking):
        return {"p_request_id":request,"p_booking_id":booking,"p_work_summary":"Synthetic brake adjustment verified"}

    def buyer_response(request, booking, outcome, summary=None):
        return {"p_request_id":request,"p_booking_id":booking,"p_reviewed_total_minor":25000,
                "p_outcome":outcome,"p_issue_summary":summary}

    winning_args = booking_attempts[winner][1]
    assert rpc(report,report_args(winning_args["p_request_id"],outcomes[winner]),operator_token,
               expected_status=500)["message"] == "gaon_saathi_repair_service_not_started"
    contested = {"p_request_id":issue_request}
    assert rpc(completion,contested,buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(respond,buyer_response(issue_request,issue_booking,"ACCEPTED"),other_token,
               expected_status=500)["message"] == "gaon_saathi_repair_completion_required"
    assert rpc(report,report_args(issue_request,issue_booking),other_token,expected_status=403)["code"] == "42501"
    assert rpc(report,report_args(issue_request,closed_booking),operator_token,expected_status=500)["code"] == "55000"
    db.execute("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s",(issue_consent,))
    try:
        assert rpc(report,report_args(issue_request,issue_booking),operator_token,expected_status=500)["message"] == \
            "gaon_saathi_repair_consent_required"
    finally:
        db.execute("UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s",(issue_consent,))

    issued = report_args(issue_request,issue_booking)
    assert rpc(report,issued,operator_token) == issue_booking
    assert rpc(report,issued,operator_token) == issue_booking
    assert rpc(report,dict(issued,p_work_summary="Different work"),operator_token,
               expected_status=500)["message"] == "gaon_saathi_repair_completion_already_recorded"
    finance_lookup = {"p_booking_id":issue_booking}
    assert rpc(finance_read,finance_lookup,other_token,expected_status=403)["code"] == "42501"
    assert rpc(finance_read,finance_lookup,finance_token)["service_status"] == "AWAITING_CUSTOMER"
    issue_response = buyer_response(issue_request,issue_booking,"ISSUE_REPORTED","Synthetic reported wobble")
    assert rpc(respond,dict(issue_response,p_reviewed_total_minor=100),other_token,expected_status=400)["code"] == "22023"
    assert rpc(respond,dict(issue_response,p_issue_summary=" "),other_token,expected_status=400)["code"] == "22023"
    db.execute("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s",(issue_consent,))
    try:
        assert rpc(completion,contested,operator_token,expected_status=403)["code"] == "42501"
        assert rpc(completion,contested,other_token)["can_respond"]
        assert rpc(respond,issue_response,other_token) == issue_booking
    finally:
        db.execute("UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s",(issue_consent,))
    assert rpc(respond,issue_response,other_token) == issue_booking
    assert rpc(respond,buyer_response(issue_request,issue_booking,"ACCEPTED"),other_token,
               expected_status=500)["message"] == "gaon_saathi_repair_outcome_already_recorded"
    operator_view = rpc(completion,contested,operator_token)
    assert operator_view["outcome"] == "ISSUE_REPORTED" and operator_view["issue_summary"] is None
    assert rpc(completion,contested,other_token)["issue_summary"] == "Synthetic reported wobble"
    finance = rpc(finance_read,finance_lookup,finance_token)
    assert finance == {"booking_id":issue_booking,"currency":"INR","quoted_minor":25000,
                       "service_status":"ISSUE_REVIEW_REQUIRED","reconciliation_status":"PAYMENT_INTEGRATION_REQUIRED",
                       "ledger_net_minor":None}
    if not frontend:
        assert rpc(report,report_args(closed_request,closed_booking),operator_token) == closed_booking
        assert rpc(respond,buyer_response(closed_request,closed_booking,"ACCEPTED"),buyer_token) == closed_booking
    assert rpc(finance_read,{"p_booking_id":closed_booking},finance_token)["service_status"] == "CUSTOMER_ACCEPTED"
    db.execute("""UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp()
        WHERE user_id=%s AND platform_role='FINANCE' AND revoked_at IS NULL""",(finance_user,))
    try:
        assert rpc(finance_read,finance_lookup,finance_token,expected_status=403)["code"] == "42501"
    finally:
        db.execute("""UPDATE marketplace.platform_roles SET revoked_at=NULL
          WHERE user_id=%s AND platform_role='FINANCE'""",(finance_user,))

    race_request,race_booking,_ = historical_booking(buyer,buyer_token,4)
    assert rpc(report,report_args(race_request,race_booking),operator_token) == race_booking
    answer_ready = Barrier(2)

    def answer(outcome, summary):
        answer_ready.wait(timeout=5)
        return rpc(respond,buyer_response(race_request,race_booking,outcome,summary),buyer_token,
                   expected_status=(200,500))

    with ThreadPoolExecutor(max_workers=2) as workers:
        accepted = workers.submit(answer,"ACCEPTED",None)
        disputed = workers.submit(answer,"ISSUE_REPORTED","Synthetic conflicting response")
        answers = [accepted.result(timeout=15),disputed.result(timeout=15)]
    assert answers.count(race_booking) == 1
    assert next(item for item in answers if isinstance(item,dict))["message"] == \
        "gaon_saathi_repair_outcome_already_recorded"
    expected = "ACCEPTED" if answers[0] == race_booking else "ISSUE_REPORTED"
    assert rpc(completion,{"p_request_id":race_request},buyer_token)["outcome"] == expected
    print("PASS: restored repair completion separates operator work, buyer acceptance or issue, and payment reconciliation")

    open_ticket = "open_my_gaon_saathi_repair_support"
    read_ticket = "read_my_gaon_saathi_repair_support"
    read_issue = "read_assigned_gaon_saathi_repair_issue"
    action = "record_support_triage_action"
    support_args = {**contested,"p_booking_id":issue_booking}
    agent,unassigned,ops = (uuid4() for _ in range(3))
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s),(%s)',(agent,unassigned,ops))
    db.execute("""INSERT INTO marketplace.platform_roles (user_id,platform_role)
      VALUES (%s,'SUPPORT'),(%s,'SUPPORT'),(%s,'OPERATIONS_ADMIN')""",(agent,unassigned,ops))
    agent_token,unassigned_token,ops_token = (access_token(actor,secret) for actor in (agent,unassigned,ops))
    assert rpc(open_ticket,support_args,expected_status=401)["code"] == "42501"
    assert rpc(open_ticket,support_args,buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(open_ticket,support_args,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(open_ticket,{"p_request_id":closed_request,"p_booking_id":closed_booking},buyer_token,
               expected_status=403)["code"] == "42501"
    assert rpc(read_ticket,support_args,other_token) is None
    started, = db.execute("SELECT count(*) FROM marketplace.support_tickets").fetchone()
    if frontend:
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_REPAIR_BROWSER_FIXTURE=json.dumps({
                       "phase":"support","request":issue_request,
                       "buyer":{"id":str(other),"token":other_token},
                       "agent":{"id":str(agent),"token":agent_token}
                   }))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "e2e" / "gaon-repair-restore.cjs"
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
        saved = rpc(read_ticket,support_args,other_token)
        assert saved["status"] == "ASSIGNED"
        ticket_id = saved["ticket_id"]
    else:
        ticket_id = rpc(open_ticket,support_args,other_token)
        assert rpc(read_issue,{"p_ticket_id":ticket_id},agent_token) is None
        rpc(action,{"p_event_id":str(uuid4()),"p_ticket_id":ticket_id,"p_expected_revision":0,
                    "p_action":"ASSIGN","p_assignee_id":str(agent),"p_priority":None},agent_token)
    assert rpc(open_ticket,support_args,other_token) == ticket_id
    assert db.execute("SELECT count(*) FROM marketplace.support_tickets").fetchone() == (started+1,)
    assert rpc(read_ticket,support_args,buyer_token,expected_status=403)["code"] == "42501"
    lookup = {"p_ticket_id":ticket_id}
    assert rpc(read_issue,lookup,ops_token,expected_status=403)["code"] == "42501"
    assert rpc(read_issue,lookup,unassigned_token) is None
    assert rpc(read_issue,lookup,agent_token) == {"ticket_id":ticket_id,"issue_summary":"Synthetic reported wobble"}
    public_row, = (row for row in rpc("support_triage_queue",{"p_limit":100},ops_token) if row["ticket_id"] == ticket_id)
    assert set(public_row) == {"ticket_id","ticket_status","priority","revision","assigned_to","created_at"}
    assert db.execute("""SELECT subject,description,order_id,organisation_id,customer_profile_id
      FROM marketplace.support_tickets WHERE id=%s""",(ticket_id,)).fetchone() == (
      "Gaon Saathi repair issue","Review the assigned repair issue and record the support outcome.",None,None,None)
    db.execute("""UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp()
      WHERE user_id=%s AND platform_role='SUPPORT'""",(agent,))
    try:
        assert rpc(read_issue,lookup,agent_token,expected_status=403)["code"] == "42501"
    finally:
        db.execute("""UPDATE marketplace.platform_roles SET revoked_at=NULL
          WHERE user_id=%s AND platform_role='SUPPORT'""",(agent,))
    db.execute("""INSERT INTO marketplace.platform_roles (user_id,platform_role)
      VALUES (%s,'SUPPORT'),(%s,'SUPPORT')""",(operator,other))
    transfer = {"p_ticket_id":ticket_id,"p_expected_revision":1,"p_action":"ASSIGN","p_priority":None}
    for conflicted in (operator,other):
        assert rpc(action,{**transfer,"p_event_id":str(uuid4()),"p_assignee_id":str(conflicted)},ops_token,
                   expected_status=403)["message"] == "gaon_saathi_repair_support_conflict"
    rpc(action,{**transfer,"p_event_id":str(uuid4()),"p_assignee_id":str(unassigned)},ops_token)
    assert rpc(read_issue,lookup,agent_token) is None
    assert rpc(read_issue,lookup,unassigned_token)["issue_summary"] == "Synthetic reported wobble"
    resolve_args = {"p_ticket_id":ticket_id,"p_assignee_id":None,"p_priority":None}
    if frontend:
        env["GRAMSETU_REPAIR_BROWSER_FIXTURE"] = json.dumps({"phase":"resolution","ticket":ticket_id,
            "agent":{"id":str(unassigned),"token":unassigned_token}})
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
    else:
        for revision,change in ((2,"START"),(3,"RESOLVE")):
            rpc(action,{**resolve_args,"p_event_id":str(uuid4()),"p_expected_revision":revision,"p_action":change},
                unassigned_token)
    assert rpc(read_ticket,support_args,other_token) == {"ticket_id":ticket_id,"status":"RESOLVED"}
    assert db.execute("""SELECT action FROM marketplace.support_ticket_triage_events
        WHERE support_ticket_id=%s AND expected_revision IN (2,3) ORDER BY expected_revision""",(ticket_id,)).fetchall() == [
        ("START",),("RESOLVE",)]
    rpc(action,{**resolve_args,"p_event_id":str(uuid4()),"p_expected_revision":4,"p_action":"CLOSE"},unassigned_token)
    assert rpc(read_issue,lookup,unassigned_token) is None
    assert rpc(read_ticket,support_args,other_token) == {"ticket_id":ticket_id,"status":"CLOSED"}

    concurrent_request,concurrent_booking,_ = historical_booking(buyer,buyer_token,5)
    rpc(report,report_args(concurrent_request,concurrent_booking),operator_token)
    rpc(respond,buyer_response(concurrent_request,concurrent_booking,"ISSUE_REPORTED","Synthetic parallel case"),buyer_token)
    ready = Barrier(2)
    def open_once():
        ready.wait(timeout=5)
        return rpc(open_ticket,{"p_request_id":concurrent_request,"p_booking_id":concurrent_booking},buyer_token)

    with ThreadPoolExecutor(max_workers=2) as workers:
        attempt_a = workers.submit(open_once)
        attempt_b = workers.submit(open_once)
        assert attempt_a.result(timeout=15) == attempt_b.result(timeout=15)
        concurrent_ticket = attempt_a.result()
    assert rpc(action,{"p_event_id":str(uuid4()),"p_ticket_id":concurrent_ticket,"p_expected_revision":0,
                      "p_action":"ASSIGN","p_assignee_id":str(operator),"p_priority":None},operator_token,
               expected_status=403)["message"] == "gaon_saathi_repair_support_conflict"
    assert rpc(read_ticket,{"p_request_id":concurrent_request,"p_booking_id":concurrent_booking},buyer_token)["status"] == "OPEN"
    assert db.execute("SELECT count(*) FROM marketplace.support_tickets").fetchone() == (started+2,)
    print("PASS: restored repair issue uses the standard Support queue, with assigned-only details, closed status and duplicate prevention")

    assert db.execute(counts).fetchone() == before
    print("PASS: restored repair quotes and bookings use scoped consent, exact replay and exclusive capacity without payment or goods stock")


def exercise_listing_draft(db, rpc, secret):
    location, family, author, reviewer = db.execute("""
        SELECT draft.location_id, draft.catalogue_family_id, revision.author_user_id, review.reviewer_user_id
          FROM marketplace.listing_drafts draft
          JOIN marketplace.listing_draft_revisions revision
            ON revision.draft_id=draft.id AND revision.revision=draft.latest_revision
          JOIN marketplace.listing_draft_reviews review
            ON review.draft_id=revision.draft_id AND review.revision=revision.revision
         WHERE review.decision='REVIEWED'
    """).fetchone()
    author_token, reviewer_token = (access_token(person, secret) for person in (author, reviewer))
    stranger_token = access_token(uuid4(), secret)
    lookup = {"p_draft": str(uuid4())}
    save = "save_listing_draft_revision"
    read = "read_current_listing_draft"
    review = "review_listing_draft_revision"
    queue = "list_listing_draft_queue"
    roster = "list_my_listing_draft_sites"
    select_review = "read_listing_review_revision"
    select_correction = "read_listing_correction_revision"
    author_queue = {"p_location": str(location), "p_capability": "AUTHOR"}
    reviewer_queue = {**author_queue, "p_capability": "REVIEWER"}
    body = {**lookup, "p_location": str(location), "p_family": str(family), "p_expected_revision": 0,
            "p_specifications": "Synthetic Hindi listing description", "p_evidence_reference": None, "p_submit": False}

    assert rpc(read, lookup, expected_status=401)["code"] == "42501"
    assert rpc(queue, reviewer_queue, expected_status=401)["code"] == "42501"
    assert rpc(queue, reviewer_queue, stranger_token, expected_status=403)["code"] == "42501"
    assert rpc(roster, {"p_capability": "AUTHOR"}, expected_status=401)["code"] == "42501"
    assert rpc(roster, {"p_capability": "AUTHOR"}, stranger_token) == []
    assert rpc(roster, {"p_capability": "AUTHOR"}, reviewer_token) == []
    expected_sites = [{"location_id": str(location), "location_name": "Synthetic listing site"}]
    site, = rpc(roster, {"p_capability": "REVIEWER"}, reviewer_token)
    assert [site] == rpc(roster, {"p_capability": "AUTHOR"}, author_token) == expected_sites
    reviewer_queue["p_location"] = site["location_id"]
    assert rpc(save, body, stranger_token, expected_status=403)["code"] == "42501"
    rpc(save, body, author_token)
    assert rpc(read, lookup, reviewer_token) == []
    assert all(row["draft_id"] != lookup["p_draft"] for row in rpc(queue, reviewer_queue, reviewer_token))
    submitted = {**body, "p_expected_revision": 1, "p_evidence_reference": "REF-HTTP-QA", "p_submit": True}
    saved = rpc(save, submitted, author_token)
    assert rpc(save, submitted, author_token) == saved
    assert rpc(read, lookup, stranger_token) == []
    rows = rpc(queue, reviewer_queue, reviewer_token)
    queued, = (row for row in rows if row["draft_id"] == lookup["p_draft"])
    assert set(queued) == {"draft_id", "catalogue_family_id", "revision", "draft_status", "revision_created_at"}
    assert (queued["revision"], queued["draft_status"]) == (2, "SUBMITTED")
    selection = {**lookup, "p_location": str(location), "p_revision": 2}
    assert rpc(select_review, selection, expected_status=401)["code"] == "42501"
    assert rpc(select_review, selection, stranger_token, expected_status=403)["code"] == "42501"
    assert rpc(select_review, selection, author_token) == []
    assert rpc(select_review, {**selection, "p_revision": 1}, reviewer_token) == []
    assert rpc(select_review, selection, reviewer_token) == [{
        "draft_id": lookup["p_draft"], "revision": 2, "specifications": body["p_specifications"],
        "evidence_reference": "REF-HTTP-QA",
    }]
    first, = rpc(queue, {**reviewer_queue, "p_limit": 1}, reviewer_token)
    assert rpc(queue, {**reviewer_queue, "p_after_created_at": first["revision_created_at"],
                       "p_after_draft": first["draft_id"]}, reviewer_token) == rows[1:]
    decision = {**lookup, "p_revision": 2, "p_decision": "NEEDS_INFORMATION", "p_note": "Add synthetic weave detail"}
    assert rpc(review, decision, author_token, expected_status=403)["code"] == "42501"
    rpc(review, decision, reviewer_token)
    assert rpc(select_review, selection, reviewer_token) == []
    result, = rpc(read, lookup, author_token)
    assert result == {"revision": 2, "specifications": body["p_specifications"], "evidence_reference": "REF-HTTP-QA",
                      "submitted": True, "review_decision": decision["p_decision"], "review_note": decision["p_note"]}
    assert all(row["draft_id"] != lookup["p_draft"] for row in rpc(queue, reviewer_queue, reviewer_token))
    finished, = (row for row in rpc(queue, author_queue, author_token) if row["draft_id"] == lookup["p_draft"])
    assert finished["draft_status"] == "NEEDS_INFORMATION"
    assert rpc(select_correction, selection, reviewer_token, expected_status=403)["code"] == "42501"
    correction, = rpc(select_correction, selection, author_token)
    assert correction["requested_revision"] == 2 and correction["review_note"] == decision["p_note"]
    working = {**submitted, "p_expected_revision": 2, "p_specifications": "Revised synthetic weave detail",
               "p_evidence_reference": "REF-HTTP-QA-2", "p_submit": False}
    rpc(save, working, author_token)
    assert rpc(select_correction, selection, author_token) == []
    revised, = rpc(select_correction, {**selection, "p_revision": 3}, author_token)
    assert revised["requested_revision"] == 2 and revised["review_note"] == decision["p_note"]
    rpc(save, {**working, "p_expected_revision": 3, "p_submit": True}, author_token)
    resubmitted, = rpc(select_review, {**selection, "p_revision": 4}, reviewer_token)
    assert resubmitted["specifications"] == working["p_specifications"]
    assert db.execute("SELECT note FROM marketplace.listing_draft_reviews WHERE draft_id=%s AND revision=2",
                      (lookup["p_draft"],)).fetchone() == (decision["p_note"],)
    print("PASS: PostgREST listing draft author and reviewer scope, explicit submission, review and replay")
    print("PASS: PostgREST listing draft queues metadata scope, cursor and completed-review removal")
    print("PASS: PostgREST listing site roster selects assigned queue without exposing other locations")
    print("PASS: PostgREST exact submitted revision selection, review and stale access denial")
    print("PASS: PostgREST seller correction and resubmission retain the original review note")


def exercise_return_custody_handoff(db, rpc, secret, http_port, frontend):
    operator, agent = db.execute("""
        SELECT event.actor_user_id,event.next_assignee_id
          FROM marketplace.return_custody_support_handoffs handoff
          JOIN marketplace.support_ticket_triage_events event ON event.event_id=handoff.assignment_event_id
    """).fetchone()
    operator_token, agent_token, stranger_token = (access_token(actor, secret) for actor in (operator, agent, uuid4()))
    queue = "list_return_custody_exceptions"
    roster = "list_return_custody_support_assignees"
    handoff = "handoff_return_custody_exception"
    read = "read_assigned_return_custody_context"
    assert rpc(roster, {}, expected_status=401)["code"] == "42501"
    assert rpc(roster, {}, agent_token, expected_status=403)["code"] == "42501"
    assignees = rpc(roster, {}, operator_token)
    assert {"user_id": str(agent)} in assignees
    assert all(set(row) == {"user_id"} for row in assignees)
    assert rpc(queue, {}, expected_status=401)["code"] == "42501"
    assert rpc(queue, {}, agent_token, expected_status=403)["code"] == "42501"
    candidate, = rpc(queue, {}, operator_token)
    assert set(candidate) == {"return_id", "destination_id", "expected_quantity", "received_quantity",
                              "missing_quantity", "damaged_quantity", "recorded_at"}
    assert candidate["received_quantity"] == 0 and candidate["missing_quantity"] == candidate["expected_quantity"]

    args = {"p_return_id": candidate["return_id"], "p_assignee_id": str(agent), "p_event_id": str(uuid4())}
    assert rpc(handoff, args, agent_token, expected_status=403)["code"] == "42501"
    ticket = rpc(handoff, args, operator_token)
    assert rpc(handoff, args, operator_token) == ticket
    assert rpc(queue, {}, operator_token) == []
    lookup = {"p_ticket_id": ticket}
    assert rpc(read, lookup, expected_status=401)["code"] == "42501"
    assert rpc(read, lookup, stranger_token) == []
    assert rpc(read, lookup, operator_token) == []
    assigned, = rpc(read, lookup, agent_token)
    assert assigned == {"ticket_id": ticket, **{key: candidate[key] for key in
            ("expected_quantity", "received_quantity", "missing_quantity", "damaged_quantity", "recorded_at")}}
    support_row, = (row for row in rpc("support_triage_queue", {"p_limit": 100}, agent_token)
                    if row["ticket_id"] == ticket)
    assert support_row["ticket_status"] == "ASSIGNED" and support_row["revision"] == 1
    closed = "read_closed_return_custody_reconciliation"
    assert rpc(closed, lookup, expected_status=401)["code"] == "42501"
    assert rpc(closed, lookup, agent_token, expected_status=403)["code"] == "42501"
    assert rpc(closed, lookup, operator_token) == []
    def verify_custody_browser(phase):
        if not frontend:
            return
        fixture = {
            "phase": phase, "ticket": ticket, "returnId": candidate["return_id"],
            "quantities": {key: float(candidate[key]) for key in (
                "expected_quantity", "received_quantity", "missing_quantity", "damaged_quantity")},
            "support": {"user": str(agent), "token": agent_token, "role": "SUPPORT"},
            "operations": {"user": str(operator), "token": operator_token, "role": "OPERATIONS_ADMIN"},
        }
        env = dict(os.environ,
                   GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_BROWSER_CUSTODY=json.dumps(fixture))
        browser_script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/custody-restore.cjs"
        subprocess.run(["node", str(browser_script)], env=env, check=True, timeout=90)

    verify_custody_browser("assigned")
    for revision, action in enumerate(("START", "RESOLVE", "CLOSE"), start=1):
        rpc("record_support_triage_action", {
            "p_event_id": str(uuid4()), "p_ticket_id": ticket, "p_expected_revision": revision,
            "p_action": action, "p_assignee_id": None, "p_priority": None,
        }, agent_token)
    result, = rpc(closed, lookup, operator_token)
    assert set(result) == {"ticket_id", "return_id", "closed_at", "receipt_quantity",
                           "expected_quantity", "received_quantity", "missing_quantity",
                           "damaged_quantity", "quantity_adjustment", "reconciled"}
    assert result["ticket_id"] == ticket and result["return_id"] == candidate["return_id"]
    assert result["receipt_quantity"] == candidate["expected_quantity"]
    assert result["quantity_adjustment"] == -candidate["missing_quantity"] and result["reconciled"] is True

    verify_custody_browser("closed")
    print("PASS: PostgREST custody exception queue and redacted assigned Support handoff")


def exercise_gaon_saathi_checkout(db, rpc, secret):
    checkout, request, owner, operator, offer = db.execute("""
        SELECT draft.id,request.id,request.customer_user_id,request.operator_user_id,draft.offer_id
          FROM marketplace.gaon_saathi_checkout_confirmations confirmation
          JOIN marketplace.gaon_saathi_checkout_drafts draft ON draft.id=confirmation.checkout_id
          JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=draft.request_id
    """).fetchone()
    owner_token, operator_token = (access_token(actor, secret) for actor in (owner, operator))
    lookup = {"p_checkout_id": str(checkout)}
    read = "read_my_gaon_saathi_checkout"
    assert rpc(read, lookup, expected_status=401)["code"] == "42501"
    assert rpc(read, lookup, operator_token) == []
    confirmed, = rpc(read, lookup, owner_token)
    assert set(confirmed) == {"checkout_id", "terms", "confirmed_at"}
    assert confirmed["checkout_id"] == str(checkout) and confirmed["confirmed_at"]
    terms = confirmed["terms"]
    assert terms["offer_id"] == str(offer)
    assert (terms["quantity"], terms["unit_price"], terms["item_subtotal"], terms["currency"]) == (3, 13, 39, "INR")
    assert rpc("list_my_gaon_saathi_checkout_offers", {"p_request_id": str(request)}, operator_token,
               expected_status=403)["code"] == "42501"
    assert rpc("list_my_gaon_saathi_checkout_offers", {"p_request_id": str(request)}, owner_token) == []
    args = {**lookup, "p_reviewed_terms": {**terms, "unit_price": 13, "item_subtotal": 39}, "p_customer_confirmed": True}
    confirm = "confirm_my_gaon_saathi_checkout"
    assert rpc(confirm, args, operator_token, expected_status=403)["code"] == "42501"
    assert rpc(confirm, {**args, "p_customer_confirmed": False}, owner_token, expected_status=400)["code"] == "22023"
    assert rpc(confirm, args, owner_token) == str(checkout)
    print("PASS: restored PostgREST checkout confirmation replay, owner-only terms and no further offer selection")

    handoff = "read_my_gaon_saathi_order_handoff"
    scope = {"p_request_id": str(request)}
    assert rpc(handoff,scope,expected_status=401)["code"] == "42501"
    assert rpc(handoff,scope,operator_token) == []
    row, = rpc(handoff,scope,owner_token)
    assert row["checkout_id"] == str(checkout) and row["terms"] == terms and row["order_drafted_at"]
    draft = row["order_draft_id"]
    create = "create_my_gaon_saathi_order_draft"
    request_draft = {**lookup,"p_customer_requested": True}
    assert rpc(create,request_draft,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(create,request_draft,owner_token) == draft
    print("PASS: restored PostgREST customer-only order draft handoff and stable replay")


def exercise_gaon_saathi_sandbox_submission(db, rpc, secret):
    draft, owner, operator, order, reviewed = db.execute("""
        SELECT draft.id,request.customer_user_id,request.operator_user_id,submission.order_id,submission.reviewed_quote
          FROM marketplace.gaon_saathi_sandbox_order_submissions submission
          JOIN marketplace.gaon_saathi_order_drafts draft ON draft.id=submission.order_draft_id
          JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=draft.checkout_id
          JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
    """).fetchone()
    owner_token, operator_token = (access_token(actor, secret) for actor in (owner, operator))
    args = {"p_order_draft_id": str(draft), "p_slot_id": reviewed["pickup_slot_id"],
            "p_reviewed_quote": reviewed, "p_customer_confirmed": True}
    submit = "submit_my_gaon_saathi_sandbox_order"
    assert rpc(submit,args,expected_status=401)["code"] == "42501"
    assert rpc(submit,args,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(submit,args,owner_token) == str(order)
    certificate, status = db.execute("""
        SELECT review.id,review.review_status
          FROM marketplace.gaon_saathi_order_drafts draft
          JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=draft.checkout_id
          JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.id=checkout.offer_id
          JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
          JOIN marketplace.product_compliance_records review
            ON review.organisation_id=listing.organisation_id AND review.product_sku_id=listing.product_sku_id
         WHERE draft.id=%s AND review.compliance_type='FIXTURE_CERTIFICATE'
    """, (draft,)).fetchone()
    rows = """SELECT (SELECT count(*) FROM marketplace.orders),
        (SELECT count(*) FROM marketplace.stock_reservations), (SELECT count(*) FROM marketplace.payments),
        (SELECT count(*) FROM marketplace.outbox_events)"""
    before_replay = db.execute(rows).fetchone()
    db.execute("UPDATE marketplace.product_compliance_records SET review_status='PENDING' WHERE id=%s",
               (certificate,))
    try:
        assert rpc(submit,args,owner_token) == str(order)
        assert db.execute(rows).fetchone() == before_replay
    finally:
        db.execute("UPDATE marketplace.product_compliance_records SET review_status=%s WHERE id=%s",
                   (status, certificate))
    print("PASS: exact Gaon Saathi replay survives a later compliance review with no writes")
    options = "read_my_gaon_saathi_sandbox_order_options"
    scope = {"p_order_draft_id": str(draft)}
    assert rpc(options,scope,expected_status=401)["code"] == "42501"
    assert rpc(options,scope,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(options,scope,owner_token) == {"order_id": str(order), "slots": []}
    wrong = {**args, "p_reviewed_quote": {**reviewed, "pickup_fee": 0}}
    assert rpc(submit,wrong,owner_token,expected_status=400)["code"] == "22023"
    evidence = db.execute("""
        SELECT stock.consumed_at IS NOT NULL,return_lot.quantity_available,receipt.quantity,
               capture.amount_minor,refund_journal.amount_minor,observation.reported_net_minor,review.current_result
          FROM marketplace.order_lines line
          JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
          JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
          JOIN marketplace.return_receipts receipt ON receipt.order_line_id=line.id
          JOIN marketplace.inventory_lots return_lot ON return_lot.id=receipt.quarantine_lot_id
          JOIN marketplace.payments payment ON payment.order_id=line.order_id
          JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
          JOIN marketplace.sandbox_refund_journal refund_journal ON refund_journal.capture_event_id=capture.payment_event_id
          JOIN marketplace.sandbox_settlement_review review ON review.payment_id=payment.id
          JOIN marketplace.sandbox_settlement_observations observation
            ON observation.statement_line_reference=review.statement_line_reference
         WHERE line.order_id=%s
    """, (order,)).fetchall()
    assert evidence == [(True,0,1,4275,1300,2975,"MATCHED")], evidence
    payment, return_id = db.execute("""SELECT payment.id,receipt.return_id FROM marketplace.payments payment
        JOIN marketplace.order_lines line ON line.order_id=payment.order_id
        JOIN marketplace.return_receipts receipt ON receipt.order_line_id=line.id
        WHERE payment.order_id=%s""", (order,)).fetchone()
    scope = {"p_order_id": str(order)}
    start = "start_my_gaon_saathi_sandbox_payment"
    assert rpc(start,scope,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(start,scope,owner_token) == str(payment)
    assert rpc("pack_gaon_saathi_sandbox_order",scope,owner_token,expected_status=403)["code"] == "42501"
    receive = "receive_gaon_saathi_sandbox_return"
    receipt_args = {**scope,"p_return_id": str(return_id),"p_quantity": 1,"p_evidence_sha256": "e"*64}
    assert rpc(receive,receipt_args,owner_token,expected_status=403)["code"] == "42501"
    assert rpc(receive,receipt_args,operator_token) == str(return_id)
    print("PASS: restored PostgREST buyer payment and assigned counter receipt replay denied cross-role actions")
    lifecycle = "read_gaon_saathi_sandbox_lifecycle"
    buyer_status = rpc(lifecycle,{**scope,"p_workspace_role": "buyer"},owner_token)
    assert buyer_status["return_status"] == "RECEIVED" and buyer_status["received_quantity"] == 1
    assert buyer_status["actions"] == []
    changes = "list_my_gaon_saathi_pickup_slot_changes"
    replace = "replace_my_gaon_saathi_pickup_slot"
    request_id, reviewed_option, new_slot = db.execute("""SELECT request_id,reviewed_option,new_slot_id
      FROM marketplace.gaon_saathi_pickup_slot_changes WHERE order_id=%s""", (order,)).fetchone()
    replacement = {**scope,"p_request_id":str(request_id),"p_reviewed_option":reviewed_option}
    assert rpc(changes,scope,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(changes,scope,owner_token) == []
    assert rpc(replace,replacement,owner_token) == str(new_slot)
    assert rpc(replace,{**replacement,"p_request_id":str(uuid4())},owner_token,
               expected_status=500)["message"] == "gaon_saathi_sandbox_order_state_changed"
    assert buyer_status["pickup_opens_at"] == reviewed_option["opens_at"]
    counter_status = rpc(lifecycle,{**scope,"p_workspace_role": "counter"},operator_token)
    assert counter_status["grand_total"] is None and counter_status["payment_status"] is None
    assert counter_status["return_reason"] is None and counter_status["received_quantity"] == 1
    assert rpc(lifecycle,{**scope,"p_workspace_role": "counter"},owner_token,
               expected_status=403)["code"] == "42501"
    print("PASS: restored PostgREST scoped lifecycle read with redacted centre view")
    print("PASS: restored PostgREST synthetic order replay preserved one dispatched pickup, quarantined return and matched settlement")


def exercise_gaon_saathi_alternate_pickup(db, rpc, secret, http_port, frontend):
    approval, district, policy, offer, site, owner, original_operator = db.execute("""
      SELECT request.approval_id,request.lgd_district_code,request.site_policy_version,checkout.offer_id,
             (checkout.terms->>'pickup_location_id')::uuid,request.customer_user_id,request.operator_user_id
        FROM marketplace.gaon_saathi_sandbox_order_submissions submission
        JOIN marketplace.gaon_saathi_order_drafts handoff ON handoff.id=submission.order_draft_id
        JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=handoff.checkout_id
        JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
    """).fetchone()
    owner_token, original_operator_token = (access_token(actor, secret) for actor in (owner,original_operator))
    db.execute("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status,expires_on)
      SELECT listing.organisation_id,listing.product_sku_id,%s,'GAON-ORIGINAL-HTTP',4,4,'AVAILABLE',CURRENT_DATE+5
        FROM marketplace.gaon_saathi_checkout_offers offer
        JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id WHERE offer.id=%s
    """, (site,offer))
    if frontend:
        district_name, = db.execute("""SELECT district_name FROM marketplace.gaon_saathi_district_reference
            WHERE lgd_district_code=%s""", (district,)).fetchone()
        commerce_counts = """SELECT
          (SELECT count(*) FROM marketplace.orders), (SELECT count(*) FROM marketplace.stock_reservations),
          (SELECT count(*) FROM marketplace.payments), (SELECT count(*) FROM marketplace.outbox_events)"""
        before_checkout = db.execute(commerce_counts).fetchone()
        supplies_fixture = {
            "district":district_name, "approval":str(approval), "offer":str(offer),
            "buyer":{"id":str(owner),"token":owner_token},
            "operator":{"id":str(original_operator),"token":original_operator_token}
        }
        env = dict(os.environ, GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_GAON_SUPPLIES_FIXTURE=json.dumps(supplies_fixture))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/gaon-supplies-restore.cjs"
        draft = subprocess.check_output(["node",str(script)],env=env,text=True,timeout=90).strip()
        consent, order_draft = db.execute("""
          SELECT request.consent_record_id,handoff.id
            FROM marketplace.gaon_saathi_assisted_drafts request
            JOIN marketplace.gaon_saathi_checkout_confirmations confirmation ON confirmation.request_id=request.id
            JOIN marketplace.gaon_saathi_order_drafts handoff ON handoff.checkout_id=confirmation.checkout_id
           WHERE request.id=%s AND request.customer_user_id=%s AND request.operator_user_id=%s
        """,(draft,owner,original_operator)).fetchone()
        assert db.execute(commerce_counts).fetchone() == before_checkout
        consent, order_draft = str(consent), str(order_draft)
        print("PASS: restored mobile supplies intake checks the assigned centre, explicit consent, owner-only draft and checkout recovery")
    else:
        draft, checkout = str(uuid4()), str(uuid4())
        draft_scope = {"p_draft_id":draft}
        checkout_scope = {"p_checkout_id":checkout}
        assert rpc("start_my_gaon_saathi_draft", {
            **draft_scope,"p_approval_id":str(approval),"p_lgd_district_code":district,
            "p_request_kind":"supplies","p_item_code":"school-notebooks"
        }, owner_token) == draft
        assert rpc("prepare_gaon_saathi_draft",{**draft_scope,"p_quantity":2},original_operator_token) == draft
        consent = rpc("consent_to_my_gaon_saathi_draft",{
            **draft_scope,"p_reviewed_quantity":2,"p_reviewed_site_policy_version":policy,
            "p_notice_version":"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0","p_customer_confirmed":True
        }, owner_token)
        assert rpc("prepare_my_gaon_saathi_checkout", {
            **checkout_scope,"p_request_id":draft,"p_offer_id":str(offer)
        }, owner_token) == checkout
        quote, = rpc("read_my_gaon_saathi_checkout",checkout_scope,owner_token)
        assert rpc("confirm_my_gaon_saathi_checkout", {
            **checkout_scope,"p_reviewed_terms":json.loads(json.dumps(quote["terms"],default=float)),"p_customer_confirmed":True
        }, owner_token) == checkout
        order_draft = rpc("create_my_gaon_saathi_order_draft",{**checkout_scope,"p_customer_requested":True},owner_token)
    slot, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '5 minutes',2,2) RETURNING id
    """, (site,)).fetchone()
    protected_slot, released_slot = (row[0] for row in db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,now()+interval '1 minute',now()+interval '5 minutes',1,1),
             (%s,now()-interval '1 minute',now()+interval '5 minutes',1,1) RETURNING id""",(site,site)).fetchall())
    db.execute("""INSERT INTO marketplace.gaon_test_walkin_policies VALUES
      (%s,1,now()+interval '4 minutes'),(%s,1,now()+interval '4 minutes'),(%s,1,now()-interval '10 seconds')""",
      (slot,protected_slot,released_slot))
    options = rpc("read_my_gaon_saathi_sandbox_order_options",{"p_order_draft_id":order_draft},owner_token)
    listed = {item["pickup_slot_id"] for item in options["slots"]}
    assert str(slot) in listed and str(released_slot) in listed and str(protected_slot) not in listed
    assert rpc("read_my_gaon_saathi_sandbox_order_quote",{"p_order_draft_id":order_draft,"p_slot_id":str(protected_slot)},
               owner_token,expected_status=500)["message"] == "gaon_saathi_sandbox_quote_unavailable"
    request = {"p_order_draft_id":order_draft,"p_slot_id":str(slot)}
    review = rpc("read_my_gaon_saathi_sandbox_order_quote",request,owner_token)
    submit_args = {**request, "p_reviewed_quote":json.loads(json.dumps(review,default=float)),
                   "p_customer_confirmed":True}
    if frontend:
        supplies_fixture.update(draft=draft, slot=str(slot), protectedSlot=str(protected_slot),
                                releasedSlot=str(released_slot))
        env["GRAMSETU_GAON_SUPPLIES_FIXTURE"] = json.dumps(supplies_fixture)
        order = subprocess.check_output(["node",str(script)],env=env,text=True,timeout=90).strip()
        after_submission = db.execute(commerce_counts).fetchone()
        assert after_submission == (before_checkout[0] + 1, before_checkout[1] + 1, *before_checkout[2:])
        assert rpc("submit_my_gaon_saathi_sandbox_order",submit_args,owner_token) == order
        assert db.execute(commerce_counts).fetchone() == after_submission
        print("PASS: restored mobile supplies order uses an eligible slot, reserves once, and reopens on reload")
    else:
        order = rpc("submit_my_gaon_saathi_sandbox_order",submit_args,owner_token)
    assert rpc("read_my_gaon_saathi_sandbox_order_quote",request,owner_token,
               expected_status=500)["message"] == "gaon_saathi_sandbox_quote_unavailable"
    walkin = "confirm_my_gaon_test_walkin_visit"
    roster = "list_my_gaon_test_walkin_slots"
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
        (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events)"""
    before_walkin = db.execute(counts).fetchone()
    assert rpc(roster,{},expected_status=401)["code"] == "42501"
    assert rpc(roster,{},owner_token,expected_status=403)["code"] == "42501"
    initial_capacity = {item["slot_id"]:item for item in rpc(roster,{},original_operator_token)}
    assert (initial_capacity[str(slot)]["public_remaining"],initial_capacity[str(slot)]["walkin_remaining"]) == (0,1)
    assert (initial_capacity[str(released_slot)]["public_remaining"],initial_capacity[str(released_slot)]["walkin_remaining"]) == (1,0)
    def visit(slot_id,request_id,token=original_operator_token,confirmed=True,status=200):
        return rpc(walkin,{"p_slot_id":str(slot_id),"p_request_id":str(request_id),"p_customer_confirmed":confirmed},
                   token,expected_status=status)
    assert visit(released_slot,uuid4(),status=500)["message"] == "walkin_protected_place_unavailable"
    assert visit(slot,uuid4(),token=owner_token,status=403)["code"] == "42501"
    assert visit(slot,uuid4(),confirmed=False,status=400)["code"] == "22023"
    try:
        with db.transaction():
            db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s",(protected_slot,))
    except psycopg.errors.ObjectNotInPrerequisiteState as error:
        assert "walkin_capacity_protected_until_release" in str(error)
    else:
        raise AssertionError("A generic capacity writer could consume a protected place")
    requests = [str(uuid4()),str(uuid4())]
    def race(request_id):
        return visit(protected_slot,request_id,status=(200,500))
    with ThreadPoolExecutor(max_workers=2) as workers:
        raced = list(workers.map(race,requests))
    winner, = [item for item in raced if isinstance(item,str)]
    assert winner in requests and next(item for item in raced if isinstance(item,dict))["message"] == "walkin_protected_place_unavailable"
    assert visit(protected_slot,winner) == winner
    if frontend:
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_P0_CITY_FIXTURE=json.dumps({"operatorId":str(original_operator),"deniedId":str(owner),"phase":"gaon-walkin","buyerId":str(owner),
                      "operatorToken":original_operator_token,"buyerToken":owner_token,"walkinSlot":str(slot)}))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/franchise-p0-restore.cjs"
        coverage_env = dict(env)
        fixture = json.loads(coverage_env["GRAMSETU_P0_CITY_FIXTURE"])
        fixture["phase"] = "partner-coverage"
        coverage_env["GRAMSETU_P0_CITY_FIXTURE"] = json.dumps(fixture)
        capacity_before = rpc(roster,{},original_operator_token)
        visits_before = db.execute("SELECT count(*) FROM marketplace.gaon_test_walkin_visits").fetchone()
        observed = subprocess.run(["node",str(script)],env=coverage_env,check=True,timeout=90,
                                  stdout=subprocess.PIPE,text=True)
        markers = [s for s in observed.stdout.splitlines() if s.startswith("PARTNER_COVERAGE_READBACK")]
        if markers != ["PARTNER_COVERAGE_READBACK 390","PARTNER_COVERAGE_READBACK 1365"]:
            raise ValueError("Incomplete Partner Coverage readbacks")
        assert rpc(roster,{},original_operator_token) == capacity_before
        assert db.execute(counts).fetchone() == before_walkin
        assert db.execute("SELECT count(*) FROM marketplace.gaon_test_walkin_visits").fetchone() == visits_before
        for marker in markers:
            print(marker)
        child = subprocess.run(["node",str(script)],env=env,check=True,timeout=90,
                               stdout=subprocess.PIPE,text=True)
        for receipt in verify_scoped_widths(child.stdout,"PARTNER_TASKS"):
            print(receipt)
    else:
        visit(slot,uuid4())
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot,)).fetchone() == (0,)
    assert db.execute(counts).fetchone() == before_walkin
    print("PASS: walk-in and online booking share one capacity, cutoff opens unused places, and the original order stays booked")
    scope = {"p_order_id":order}
    compare = "list_my_gaon_saathi_alternate_pickup_quotes"
    assert rpc(compare,scope,expected_status=401)["code"] == "42501"
    assert rpc(compare,scope,original_operator_token,expected_status=403)["code"] == "42501"
    initial = rpc(compare,scope,owner_token)
    assert initial["options"] == [] and initial["current"]["total"] == review["grand_total"]

    alternate_site, = db.execute("""INSERT INTO marketplace.inventory_locations
      (organisation_id,location_name,district,location_status)
      SELECT organisation_id,'Synthetic alternate village centre',district,'ACTIVE'
        FROM marketplace.inventory_locations WHERE id=%s RETURNING id
    """, (site,)).fetchone()
    alternate_area, = db.execute("""INSERT INTO marketplace.service_areas
      (organisation_id,partner_profile_id,district,service_status,daily_capacity)
      SELECT area.organisation_id,area.partner_profile_id,area.district,'ACTIVE',2
        FROM marketplace.gaon_saathi_request_approvals source
        JOIN marketplace.service_areas area ON area.id=source.service_area_id
       WHERE source.id=%s RETURNING id
    """, (approval,)).fetchone()
    alternate_approval, = db.execute("""INSERT INTO marketplace.gaon_saathi_request_approvals
      (site_location_id,service_area_id,lgd_district_code,request_kind,item_code,approval_status,policy_version)
      VALUES (%s,%s,%s,'supplies','school-notebooks','VERIFIED','synthetic-alternate-v1') RETURNING id
    """, (alternate_site,alternate_area,district)).fetchone()
    pickup, = db.execute("""INSERT INTO marketplace.partner_pickup_site_approvals
      (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
      SELECT seller_organisation_id,product_sku_id,%s,pickup_partner_id,'VERIFIED'
        FROM marketplace.gaon_saathi_checkout_offers offer
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=offer.pickup_approval_id
       WHERE offer.id=%s RETURNING id
    """, (alternate_site,offer)).fetchone()
    alternate_offer, = db.execute("""INSERT INTO marketplace.gaon_saathi_checkout_offers
      (request_approval_id,listing_id,pickup_approval_id,offer_status)
      SELECT %s,listing_id,%s,'VERIFIED' FROM marketplace.gaon_saathi_checkout_offers WHERE id=%s RETURNING id
    """, (alternate_approval,pickup,offer)).fetchone()
    db.execute("""INSERT INTO marketplace.gaon_saathi_sandbox_checkout_fees(offer_id,tax_total,pickup_fee,enabled)
      SELECT %s,tax_total,pickup_fee+4,true FROM marketplace.gaon_saathi_sandbox_checkout_fees WHERE offer_id=%s
    """, (alternate_offer,offer))
    alternate_slot, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,clock_timestamp()-interval '5 seconds',clock_timestamp()+interval '4 minutes',1,1) RETURNING id
    """, (alternate_site,)).fetchone()
    alternate_lot, = db.execute("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status,expires_on)
      SELECT seller_organisation_id,product_sku_id,%s,'GAON-ALTERNATE-HTTP',3,3,'AVAILABLE',CURRENT_DATE+5
        FROM marketplace.partner_pickup_site_approvals WHERE id=%s RETURNING id
    """, (alternate_site,pickup)).fetchone()

    assert rpc(compare,scope,owner_token) == initial
    actor = uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)', (actor,))
    member, = db.execute("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status)
      SELECT organisation_id,%s,'PARTNER_OPERATOR','ACTIVE' FROM marketplace.inventory_locations WHERE id=%s RETURNING id
    """, (actor,alternate_site)).fetchone()
    db.execute("INSERT INTO marketplace.gaon_saathi_operator_site_assignments (site_location_id,organisation_member_id) VALUES (%s,%s)",
               (alternate_site,member))
    before = db.execute("""SELECT
      (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.consent_records),
      (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events),
      (SELECT count(*) FROM marketplace.gaon_saathi_sandbox_order_submissions),
      (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
      (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)
    """, (alternate_lot,alternate_slot)).fetchone()
    result = rpc(compare,scope,owner_token)
    option, = result["options"]
    assert result["current"] == initial["current"]
    assert option["site"] == "Synthetic alternate village centre" and option["operator"]
    assert option["pickup_fee"] == review["pickup_fee"] + 4 and option["total"] == review["grand_total"] + 4
    assert set(option) == {"site","operator","opens_at","closes_at","pickup_fee","total","currency"}

    for hide, restore, ids in (
        ("UPDATE marketplace.service_areas SET daily_capacity=0 WHERE id=%s",
         "UPDATE marketplace.service_areas SET daily_capacity=2 WHERE id=%s",(alternate_area,)),
        ("UPDATE marketplace.gaon_saathi_request_approvals SET item_code='cloth-bag' WHERE id=%s",
         "UPDATE marketplace.gaon_saathi_request_approvals SET item_code='school-notebooks' WHERE id=%s",(alternate_approval,)),
        ("UPDATE marketplace.gaon_saathi_operator_site_assignments SET revoked_at=clock_timestamp() WHERE organisation_member_id=%s",
         "UPDATE marketplace.gaon_saathi_operator_site_assignments SET revoked_at=NULL WHERE organisation_member_id=%s",(member,)),
        ("UPDATE marketplace.inventory_lots SET quantity_available='NaN' WHERE id=%s",
         "UPDATE marketplace.inventory_lots SET quantity_available=3 WHERE id=%s",(alternate_lot,)),
        ("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s",
         "UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=1 WHERE id=%s",(alternate_slot,)),
    ):
        db.execute(hide,ids)
        try:
            assert rpc(compare,scope,owner_token) == initial
        finally:
            db.execute(restore,ids)
    db.execute("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s", (consent,))
    try:
        assert rpc(compare,scope,owner_token,expected_status=500)["message"] == "gaon_saathi_checkout_consent_required"
    finally:
        db.execute("UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s", (consent,))
    db.execute("UPDATE marketplace.gaon_saathi_request_approvals SET policy_version='synthetic-updated' WHERE id=%s", (approval,))
    try:
        assert rpc(compare,scope,owner_token,expected_status=500)["message"] == "gaon_saathi_draft_policy_changed"
    finally:
        db.execute("UPDATE marketplace.gaon_saathi_request_approvals SET policy_version=%s WHERE id=%s", (policy,approval))
    assert rpc(compare,scope,owner_token) == result
    after = db.execute("""SELECT
      (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.consent_records),
      (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events),
      (SELECT count(*) FROM marketplace.gaon_saathi_sandbox_order_submissions),
      (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
      (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)
    """, (alternate_lot,alternate_slot)).fetchone()
    assert after == before
    state = rpc("read_gaon_saathi_sandbox_lifecycle",{**scope,"p_workspace_role":"buyer"},owner_token)
    assert state["order_status"] == "ORDER_CREATED" and state["pickup_location"] == initial["current"]["site"]
    print("PASS: restored Gaon Saathi alternate centre comparison rechecks owner consent, source policy, destination capability, operator, stock and capacity without writes")

    preferred, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,clock_timestamp()+interval '20 seconds',clock_timestamp()+interval '3 minutes',1,0) RETURNING id""",
      (site,)).fetchone()
    read_wait = "read_my_gaon_test_pickup_waitlist"
    set_wait = "set_my_gaon_test_pickup_waitlist"
    args = {**scope,"p_slot_id":str(preferred),"p_expected_revision":0}
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
        (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events),
        (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
    before_wait = db.execute(counts,(slot,)).fetchone()
    assert rpc(read_wait,scope,expected_status=401)["code"] == "42501"
    assert rpc(read_wait,scope,original_operator_token,expected_status=403)["code"] == "42501"
    assert rpc(set_wait,args,original_operator_token,expected_status=403)["code"] == "42501"
    assert rpc(set_wait,dict(args,p_slot_id=str(alternate_slot)),owner_token,expected_status=500)["message"] == "gaon_waitlist_slot_not_eligible"
    assert rpc(set_wait,dict(args,p_slot_id=str(slot)),owner_token,expected_status=500)["message"] == "gaon_waitlist_slot_not_eligible"
    assert rpc(set_wait,args,owner_token) == {"revision":1}
    assert rpc(set_wait,dict(args,p_expected_revision=1),owner_token) == {"revision":1}
    assert rpc(set_wait,dict(args,p_slot_id=None),owner_token,expected_status=500)["message"] == "gaon_waitlist_preference_changed"
    waiting = rpc(read_wait,scope,owner_token)
    assert waiting["status"] == "WAITING" and waiting["slot_id"] == str(preferred)
    assert waiting["preferred"]["available"] is False
    db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=1 WHERE id=%s",(preferred,))
    assert rpc(read_wait,scope,owner_token)["status"] == "AVAILABLE"
    assert rpc(compare,scope,owner_token) == result
    assert rpc(set_wait,dict(args,p_expected_revision=1,p_slot_id=None),owner_token) == {"revision":2}
    assert rpc(read_wait,scope,owner_token)["status"] == "NONE"
    assert rpc(set_wait,dict(args,p_expected_revision=2),owner_token,expected_status=500)["message"] == "gaon_waitlist_slot_not_eligible"
    db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s",(preferred,))
    if frontend:
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,GRAMSETU_GAON_BROWSER_TOKEN=owner_token,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_GAON_BROWSER_FIXTURE=json.dumps({"phase":"waitlist","owner":str(owner),"order":order,
                     "preferred":str(preferred)}))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/gaon-centre-restore.cjs"
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
    assert db.execute(counts,(slot,)).fetchone() == before_wait
    assert rpc(compare,scope,owner_token) == result
    print("PASS: owner-only pickup waitlist detects an opening and stale updates without changing holds, orders or payment")

    alternate_request, alternate_checkout = str(uuid4()), str(uuid4())
    alternate_request_scope = {"p_draft_id":alternate_request}
    alternate_checkout_scope = {"p_checkout_id":alternate_checkout}
    assert rpc("start_my_gaon_saathi_draft", {
        **alternate_request_scope,"p_approval_id":str(alternate_approval),"p_lgd_district_code":district,
        "p_request_kind":"supplies","p_item_code":"school-notebooks"
    }, owner_token) == alternate_request
    assert rpc("prepare_gaon_saathi_draft", {**alternate_request_scope,"p_quantity":2},access_token(actor,secret)) == alternate_request
    prepare_checkout = {**alternate_checkout_scope,"p_request_id":alternate_request,"p_offer_id":str(alternate_offer)}
    assert rpc("prepare_my_gaon_saathi_checkout",prepare_checkout,owner_token,expected_status=500)["message"] == \
        "gaon_saathi_checkout_consent_required"
    destination_consent = rpc("consent_to_my_gaon_saathi_draft",{
        **alternate_request_scope,"p_reviewed_quantity":2,"p_reviewed_site_policy_version":"synthetic-alternate-v1",
        "p_notice_version":"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0","p_customer_confirmed":True
    }, owner_token)
    assert destination_consent != consent
    assert rpc("prepare_my_gaon_saathi_checkout",prepare_checkout,owner_token) == alternate_checkout
    destination, = rpc("read_my_gaon_saathi_checkout",alternate_checkout_scope,owner_token)
    assert rpc("confirm_my_gaon_saathi_checkout", {
        **alternate_checkout_scope,"p_reviewed_terms":json.loads(json.dumps(destination["terms"],default=float)),
        "p_customer_confirmed":True
    }, owner_token) == alternate_checkout
    prepare_replace = {**scope,**alternate_checkout_scope,"p_customer_requested":True}
    alternate_draft = rpc("create_my_gaon_saathi_replacement_draft",prepare_replace,owner_token)
    assert rpc("create_my_gaon_saathi_replacement_draft",prepare_replace,owner_token) == alternate_draft
    assert rpc("create_my_gaon_saathi_order_draft", {
        **alternate_checkout_scope,"p_customer_requested":True
    },owner_token,expected_status=400)["code"] == "22023"
    alternate_quote_scope = {"p_order_draft_id":alternate_draft,"p_slot_id":str(alternate_slot)}
    alternate_quote = rpc("read_my_gaon_saathi_sandbox_order_quote",alternate_quote_scope,owner_token)
    confirm_payload = {**alternate_quote_scope,"p_reviewed_quote":json.loads(json.dumps(alternate_quote,default=float))}
    assert rpc("submit_my_gaon_saathi_sandbox_order",{
        **confirm_payload,"p_customer_confirmed":True
    },owner_token,expected_status=400)["message"] == "gaon_saathi_order_draft_purpose_conflict"
    replace = "replace_my_gaon_saathi_pickup_centre"
    move = {**scope,**confirm_payload,"p_request_id":str(uuid4()),"p_confirmed":True,
            "p_reviewed_current":json.loads(json.dumps(result["current"],default=float))}
    assert rpc(replace,move,original_operator_token,expected_status=403)["code"] == "42501"
    db.execute("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s", (destination_consent,))
    try:
        assert rpc(replace,move,owner_token,expected_status=500)["message"] == "gaon_saathi_checkout_consent_required"
    finally:
        db.execute("UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s", (destination_consent,))
    db.execute("UPDATE marketplace.gaon_saathi_sandbox_checkout_fees SET pickup_fee=pickup_fee+1 WHERE offer_id=%s",(alternate_offer,))
    assert rpc(replace,move,owner_token,expected_status=500)["message"] == "gaon_saathi_sandbox_quote_changed"
    db.execute("UPDATE marketplace.gaon_saathi_sandbox_checkout_fees SET pickup_fee=pickup_fee-1 WHERE offer_id=%s",(alternate_offer,))
    db.execute("""CREATE FUNCTION marketplace.synthetic_gaon_move_reject() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic_gaon_move_rollback' USING ERRCODE='55000'; END $$""")
    db.execute("""CREATE TRIGGER synthetic_gaon_move_reject BEFORE INSERT ON marketplace.gaon_saathi_pickup_centre_changes
      FOR EACH ROW EXECUTE FUNCTION marketplace.synthetic_gaon_move_reject()""")
    try:
        assert rpc(replace,move,owner_token,expected_status=500)["message"] == "synthetic_gaon_move_rollback"
    finally:
        db.execute("DROP TRIGGER synthetic_gaon_move_reject ON marketplace.gaon_saathi_pickup_centre_changes")
        db.execute("DROP FUNCTION marketplace.synthetic_gaon_move_reject()")
    assert rpc(compare,scope,owner_token) == result
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s", (alternate_slot,)).fetchone() == (1,)
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (alternate_lot,)).fetchone() == (3,)

    browser_order = None
    if frontend:
        env = dict(os.environ, GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_GAON_BROWSER_TOKEN=owner_token,GRAMSETU_GAON_BROWSER_FIXTURE=json.dumps({
                        "owner":str(owner),"order":order,"checkout":alternate_checkout,
                        "draft":alternate_draft,"slot":str(alternate_slot)
                   }))
        env.pop("PGRST_JWT_SECRET", None)
        script = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "e2e" / "gaon-centre-restore.cjs"
        browser = subprocess.run(["node",str(script)],env=env,stdout=subprocess.PIPE,text=True,check=True,timeout=90)
        receipt = json.loads(browser.stdout)
        browser_order, move = receipt["order"], receipt["args"]
        print("PASS: Chromium confirms separately consented Gaon Saathi centre change through restored PostgREST")

    start = Barrier(2)
    def confirm():
        start.wait(timeout=5)
        return rpc(replace,move,owner_token)
    with ThreadPoolExecutor(max_workers=2) as workers:
        pending = [workers.submit(confirm) for _ in range(2)]
        replacement, repeated = [job.result(timeout=15) for job in pending]
    assert replacement == repeated and replacement != order
    assert browser_order is None or browser_order == replacement
    assert rpc(replace,dict(move,p_reviewed_current={}),owner_token,expected_status=400)["code"] == "22023"
    assert rpc("start_my_gaon_saathi_sandbox_payment",scope,owner_token,
               expected_status=500)["message"] == "gaon_saathi_sandbox_order_state_changed"
    assert rpc("read_my_gaon_saathi_sandbox_order_options",{"p_order_draft_id":order_draft},owner_token) == {
        "order_id":replacement,"slots":[]
    }
    original = rpc("read_gaon_saathi_sandbox_lifecycle",{**scope,"p_workspace_role":"buyer"},owner_token)
    latest = rpc("read_gaon_saathi_sandbox_lifecycle",{"p_order_id":replacement,"p_workspace_role":"buyer"},owner_token)
    assert original["order_status"] == "CANCELLED" and original["replacement_order_id"] == replacement
    assert latest["previous_order_id"] == order and latest["grand_total"] == option["total"]
    counter = rpc("read_gaon_saathi_sandbox_lifecycle",{**scope,"p_workspace_role":"counter"},original_operator_token)
    assert "replacement_order_id" not in counter and not counter["actions"]
    if frontend:
        assert counter["order_id"] == order and counter["order_status"] == "CANCELLED"
        assert counter["product_name"] and counter["pickup_location"]
        counter_env = dict(env,GRAMSETU_GAON_BROWSER_TOKEN=original_operator_token,
                           GRAMSETU_GAON_BROWSER_FIXTURE=json.dumps({
                               "phase":"original-counter-read","owner":str(original_operator),"order":order,
                               "product":counter["product_name"],"site":counter["pickup_location"]}))
        child = subprocess.run(["node",str(script)],env=counter_env,stdout=subprocess.PIPE,
                               text=True,check=True,timeout=90)
        for receipt in verify_delivery_readback(child.stdout):
            print(receipt)

    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot,)).fetchone() == (1,)
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(alternate_slot,)).fetchone() == (0,)
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(alternate_lot,)).fetchone() == (1,)
    print("PASS: restored Gaon Saathi replacement requires destination consent, blocks independent submission, and preserves the original on late rollback")

    # Carry the actual replacement order through returns and reconciliation instead of selecting a pre-matched fixture.
    buyer_token, counter_token, original_operator_token = (
        access_token(user, secret) for user in (owner, actor, original_operator)
    )
    seller, = db.execute("""
        SELECT member.user_id FROM marketplace.inventory_lots lot
        JOIN marketplace.organisation_members member ON member.organisation_id=lot.organisation_id
        WHERE lot.id=%s AND member.member_role IN ('OWNER','ADMIN')
          AND member.membership_status='ACTIVE' ORDER BY member.id LIMIT 1
    """, (alternate_lot,)).fetchone()
    seller_token = access_token(seller, secret)
    scope = {"p_order_id":replacement}
    payment = rpc("start_my_gaon_saathi_sandbox_payment", scope, buyer_token)
    reference, amount, unit_price, proof = db.execute("""
        SELECT payment.provider_payment_reference,payment.amount,line.unit_price_snapshot,plan.proof_sha256
          FROM marketplace.payments payment
          JOIN marketplace.order_lines line ON line.order_id=payment.order_id
          JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
          JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id
         WHERE payment.id=%s
    """, (payment,)).fetchone()
    captured, refunded = int(amount*100), int(unit_price*100)
    net = captured-refunded
    event, outcome = db.execute("""
        SELECT payment_event_id,disposition FROM marketplace.record_verified_sandbox_payment_event(
            %s,%s,%s,'CAPTURED',clock_timestamp(),%s,'INR',%s)
    """, (payment,reference,f"gaon-replacement-capture-{replacement}",captured,"d"*64)).fetchone()
    assert outcome == "CAPTURE_WITH_ACTIVE_HOLDS"
    db.execute("SELECT * FROM marketplace.post_sandbox_capture_journal(%s)", (event,))
    assert rpc("pack_gaon_saathi_sandbox_order", scope, seller_token) == replacement
    handover = str(uuid4())
    handover_args = dict(scope,p_handover_id=handover,p_proof_sha256=proof)
    assert rpc("handover_gaon_saathi_sandbox_order",handover_args,original_operator_token,expected_status=403)["code"] == "42501"
    assert rpc("handover_gaon_saathi_sandbox_order",handover_args,counter_token) == handover

    return_id = str(uuid4())
    return_scope = dict(scope,p_return_id=return_id)
    assert rpc("request_my_gaon_saathi_sandbox_return",dict(return_scope,p_quantity=1,
               p_reason="Synthetic partial return on the replacement booking"),buyer_token) == return_id
    assert rpc("approve_gaon_saathi_sandbox_return",return_scope,seller_token) == return_id
    receive = dict(return_scope,p_quantity=1,p_evidence_sha256="e"*64)
    assert rpc("receive_gaon_saathi_sandbox_return",receive,original_operator_token,expected_status=403)["code"] == "42501"
    assert rpc("receive_gaon_saathi_sandbox_return",receive,counter_token) == return_id
    assert rpc("receive_gaon_saathi_sandbox_return",receive,counter_token) == return_id
    assert db.execute("""
        SELECT receipt.quantity,lot.lot_status,lot.quantity_available FROM marketplace.return_receipts receipt
        JOIN marketplace.inventory_lots lot ON lot.id=receipt.quarantine_lot_id WHERE receipt.return_id=%s
    """, (return_id,)).fetchall() == [(1,"QUARANTINE",0)]

    refund_ref = f"GRAMSETU_SANDBOX:gaon-replacement-refund-{replacement}"
    refund, = db.execute("""
        INSERT INTO marketplace.refunds(payment_id,order_id,amount,refund_status,provider_refund_reference,idempotency_key)
        VALUES (%s,%s,%s,'PROCESSING',%s,%s) RETURNING id
    """, (payment,replacement,unit_price,refund_ref,refund_ref)).fetchone()
    refund_args = (refund,refund_ref,f"{refund_ref}-event","c"*64,refunded)
    refund_query = "SELECT capture_event_id,amount_minor FROM marketplace.record_verified_sandbox_refund(%s,%s,%s,%s,%s,'INR')"
    assert db.execute(refund_query,refund_args).fetchone() == (event,refunded)
    assert db.execute(refund_query,refund_args).fetchone() == (event,refunded)
    assert db.execute("""
        SELECT result FROM marketplace.reconcile_sandbox_settlement_line(
            %s,%s,%s,clock_timestamp(),%s,%s,%s,%s,'INR')
    """, (payment,reference,f"GRAMSETU_SANDBOX:gaon-replacement-statement-{replacement}",
          "a"*64,captured,refunded,net)).fetchone() == ("MATCHED",)
    finance, = db.execute("""
        SELECT user_id FROM marketplace.platform_roles WHERE platform_role='FINANCE' AND revoked_at IS NULL LIMIT 1
    """).fetchone()
    finance_scope = {"p_direction":"GAON_SAATHI","p_limit":10}
    finance_rpc = "list_sandbox_pickup_finance_review"
    assert rpc(finance_rpc,finance_scope,buyer_token,expected_status=403)["code"] == "42501"
    matched, = (row for row in rpc(finance_rpc,finance_scope,access_token(finance,secret)) if row["order_id"] == replacement)
    assert (matched["captured_minor"], matched["refunded_minor"], matched["ledger_net_minor"],
            matched["statement_net_minor"], matched["reconciliation_status"]) == (captured,refunded,net,net,"MATCHED")
    returned = rpc("read_gaon_saathi_sandbox_lifecycle",dict(scope,p_workspace_role="buyer"),buyer_token)
    assert (returned["previous_order_id"],returned["return_status"],returned["received_quantity"]) == (order,"RECEIVED",1)
    if frontend:
        env = dict(os.environ, GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_GAON_BROWSER_TOKEN=buyer_token, GRAMSETU_GAON_BROWSER_FIXTURE=json.dumps({
                       "phase":"received", "owner":str(owner), "order":replacement, "captured":captured,
                   }))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/gaon-centre-restore.cjs"
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
    print("PASS: fresh Gaon Saathi replacement retains buyer receipt, quarantine and matched refund on the same order")



def exercise_checkout_current_price(db, rpc, secret):
    listing, request, offer, buyer = db.execute("""
        SELECT offer.listing_id,draft.request_id,offer.id,request.customer_user_id
        FROM marketplace.gaon_saathi_checkout_confirmations confirmation
        JOIN marketplace.gaon_saathi_checkout_drafts draft ON draft.id=confirmation.checkout_id
        JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.id=draft.offer_id
        JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=draft.request_id
    """).fetchone()
    approval, slot = db.execute("""
        SELECT terms.pickup_approval_id,slot.id
        FROM marketplace.franchise_sandbox_pickup_terms terms
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=pickup.pickup_location_id
            AND slot.remaining_capacity=1
        WHERE terms.listing_id=%s
    """, (listing,)).fetchone()
    village_query = """SELECT marketplace.lock_gaon_saathi_checkout_terms(draft,%s)
        FROM marketplace.gaon_saathi_assisted_drafts draft WHERE draft.id=%s"""
    village_params = (offer, request)
    franchise_rpc = "read_my_franchise_sandbox_pickup_quote"
    franchise_args = {"p_listing_id": str(listing), "p_pickup_approval_id": str(approval),
                      "p_slot_id": str(slot), "p_quantity": 2}
    buyer_token = access_token(buyer, secret)
    price, published = db.execute("SELECT unit_price,published_at FROM marketplace.seller_listings WHERE id=%s",
                                  (listing,)).fetchone()
    fixture_lot, = db.execute("""
        INSERT INTO marketplace.inventory_lots (organisation_id,product_sku_id,inventory_location_id,
            lot_code,quantity_received,quantity_available,lot_status,expires_on)
        SELECT listing.organisation_id,listing.product_sku_id,pickup.pickup_location_id,
            'SYNTHETIC-CURRENT-PRICE',draft.quantity,draft.quantity,'AVAILABLE',
            (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 3
        FROM marketplace.gaon_saathi_checkout_offers offer
        JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=offer.pickup_approval_id
        JOIN marketplace.gaon_saathi_assisted_drafts draft ON draft.id=%s
        WHERE offer.id=%s RETURNING id
    """, (request, offer)).fetchone()
    counts_sql = """SELECT (SELECT count(*) FROM marketplace.orders),
        (SELECT count(*) FROM marketplace.stock_reservations), (SELECT count(*) FROM marketplace.payments),
        (SELECT sum(quantity_available) FROM marketplace.inventory_lots)"""
    try:
        before = db.execute(counts_sql).fetchone()
        village = db.execute(village_query, village_params).fetchone()
        franchise = rpc(franchise_rpc, franchise_args, buyer_token)

        def assert_ineligible():
            try:
                db.execute(village_query, village_params).fetchone()
            except psycopg.Error as error:
                assert error.sqlstate == "55000" and "gaon_saathi_checkout_offer_unavailable" in str(error)
            else:
                raise AssertionError("Ineligible price terms were quoted by Gaon Saathi")
            assert rpc(franchise_rpc, franchise_args, buyer_token, expected_status=500)["code"] == "55000"

        db.execute("""UPDATE marketplace.seller_listings
            SET published_at=statement_timestamp()+interval '1 day' WHERE id=%s""", (listing,))
        assert_ineligible()
        db.execute("""UPDATE marketplace.seller_listings SET published_at=%s,unit_price='NaN'::numeric
            WHERE id=%s""", (published, listing))
        assert_ineligible()
        db.execute("UPDATE marketplace.seller_listings SET unit_price=%s WHERE id=%s", (price, listing))
        assert db.execute(village_query, village_params).fetchone() == village
        assert rpc(franchise_rpc, franchise_args, buyer_token) == franchise
        assert db.execute(counts_sql).fetchone() == before
    finally:
        db.execute("UPDATE marketplace.seller_listings SET published_at=%s,unit_price=%s WHERE id=%s",
                   (published, price, listing))
        db.execute("DELETE FROM marketplace.inventory_lots WHERE id=%s", (fixture_lot,))
    print("PASS: both pickup quote paths deny scheduled publications and non-finite prices without order or stock writes")


def exercise_checkout_current_compliance(db, rpc, secret):
    listing, request, offer, buyer = db.execute("""
        SELECT offer.listing_id,draft.request_id,offer.id,request.customer_user_id
        FROM marketplace.gaon_saathi_checkout_confirmations confirmation
        JOIN marketplace.gaon_saathi_checkout_drafts draft ON draft.id=confirmation.checkout_id
        JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.id=draft.offer_id
        JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=draft.request_id
    """).fetchone()
    approval, slot = db.execute("""
        SELECT terms.pickup_approval_id,slot.id
        FROM marketplace.franchise_sandbox_pickup_terms terms
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
        JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=pickup.pickup_location_id
            AND slot.remaining_capacity=1
        WHERE terms.listing_id=%s
    """, (listing,)).fetchone()
    village_query = """SELECT marketplace.lock_gaon_saathi_checkout_terms(draft,%s)
        FROM marketplace.gaon_saathi_assisted_drafts draft WHERE draft.id=%s"""
    village_params = (offer, request)
    franchise_rpc = "read_my_franchise_sandbox_pickup_quote"
    franchise_args = {"p_listing_id": str(listing), "p_pickup_approval_id": str(approval),
                      "p_slot_id": str(slot), "p_quantity": 2}
    buyer_token = access_token(buyer, secret)
    fixture_lot, = db.execute("""
        INSERT INTO marketplace.inventory_lots (organisation_id,product_sku_id,inventory_location_id,
            lot_code,quantity_received,quantity_available,lot_status,expires_on)
        SELECT listing.organisation_id,listing.product_sku_id,pickup.pickup_location_id,
            'SYNTHETIC-CURRENT-PRICE',draft.quantity,draft.quantity,'AVAILABLE',
            (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 3
        FROM marketplace.gaon_saathi_checkout_offers offer
        JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
        JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=offer.pickup_approval_id
        JOIN marketplace.gaon_saathi_assisted_drafts draft ON draft.id=%s
        WHERE offer.id=%s RETURNING id
    """, (request, offer)).fetchone()
    counts_sql = """SELECT (SELECT count(*) FROM marketplace.orders),
        (SELECT count(*) FROM marketplace.stock_reservations), (SELECT count(*) FROM marketplace.payments),
        (SELECT sum(quantity_available) FROM marketplace.inventory_lots)"""
    before = db.execute(counts_sql).fetchone()
    village = db.execute(village_query, village_params).fetchone()
    franchise = rpc(franchise_rpc, franchise_args, buyer_token)

    seller, sku = db.execute("SELECT organisation_id,product_sku_id FROM marketplace.seller_listings WHERE id=%s",
                             (listing,)).fetchone()
    certificate, valid_until, review_status = db.execute("""SELECT id,valid_until,review_status
        FROM marketplace.product_compliance_records
        WHERE organisation_id=%s AND product_sku_id=%s AND compliance_type='FIXTURE_CERTIFICATE'""",
                                                          (seller,sku)).fetchone()
    spec_status, = db.execute("SELECT reviewed_status FROM marketplace.product_specifications WHERE product_sku_id=%s",
                              (sku,)).fetchone()
    same_sku_peer = None
    try:
        before = db.execute(counts_sql).fetchone()
        village = db.execute(village_query, village_params).fetchone()
        franchise = rpc(franchise_rpc, franchise_args, buyer_token)
        peer, = db.execute("SELECT organisation_id FROM marketplace.inventory_locations WHERE id=%s",
                           (franchise["pickup_site_id"],)).fetchone()
        same_sku_peer, = db.execute("""INSERT INTO marketplace.product_compliance_records
            (organisation_id,product_sku_id,compliance_type,review_status)
            VALUES (%s,%s,'FIXTURE_CERTIFICATE','ACCEPTED') RETURNING id""", (peer,sku)).fetchone()

        def assert_ineligible():
            try:
                db.execute(village_query, village_params).fetchone()
            except psycopg.Error as error:
                assert error.sqlstate == "55000" and "gaon_saathi_checkout_offer_unavailable" in str(error)
            else:
                raise AssertionError("Ineligible seller compliance passed the village quote")
            assert rpc(franchise_rpc, franchise_args, buyer_token, expected_status=500)["code"] == "55000"

        db.execute("""UPDATE marketplace.product_compliance_records
            SET valid_until=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date - 1 WHERE id=%s""", (certificate,))
        assert_ineligible()
        db.execute("""UPDATE marketplace.product_compliance_records SET valid_until=NULL,review_status='PENDING'
            WHERE id=%s""", (certificate,))
        assert_ineligible()

        db.execute("""UPDATE marketplace.product_compliance_records SET valid_until=%s,review_status=%s
            WHERE id=%s""", (valid_until, review_status, certificate))
        assert db.execute(village_query, village_params).fetchone() == village
        assert rpc(franchise_rpc, franchise_args, buyer_token) == franchise
        # A different SKU remains approved and cannot authorize the quoted SKU.
        assert db.execute("""SELECT EXISTS (SELECT 1 FROM marketplace.product_specifications
            WHERE product_sku_id<>%s AND reviewed_status='APPROVED')""", (sku,)).fetchone() == (True,)
        for state in ("PENDING", "REJECTED"):
            db.execute("UPDATE marketplace.product_specifications SET reviewed_status=%s WHERE product_sku_id=%s",
                       (state,sku))
            assert_ineligible()
        db.execute("UPDATE marketplace.product_specifications SET reviewed_status=%s WHERE product_sku_id=%s",
                   (spec_status,sku))
        assert db.execute(village_query, village_params).fetchone() == village
        assert rpc(franchise_rpc, franchise_args, buyer_token) == franchise
        print("PASS: both pickup paths require approved specifications for the exact SKU")
        assert db.execute(counts_sql).fetchone() == before
        assert db.execute("""SELECT has_function_privilege('authenticated',
            'marketplace.seller_sku_compliance_is_current(uuid,uuid,date)','EXECUTE')""").fetchone() == (False,)
    finally:
        db.execute("UPDATE marketplace.product_specifications SET reviewed_status=%s WHERE product_sku_id=%s",
                   (spec_status,sku))
        db.execute("""UPDATE marketplace.product_compliance_records SET valid_until=%s,review_status=%s
            WHERE id=%s""", (valid_until, review_status, certificate))
        db.execute("DELETE FROM marketplace.product_compliance_records WHERE id=%s", (same_sku_peer,))
        db.execute("DELETE FROM marketplace.inventory_lots WHERE id=%s", (fixture_lot,))
    print("PASS: both pickup quote paths require effective compliance for the correct seller and canonical SKU")


def exercise_franchise_pickup_quote(db, rpc, secret):
    listing, approval, slot, buyer, lot = db.execute("""
        SELECT terms.listing_id, terms.pickup_approval_id, slot.id, request.customer_user_id, lot.id
          FROM marketplace.franchise_sandbox_pickup_terms terms
          JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id = terms.pickup_approval_id
          JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id = pickup.pickup_location_id
            AND slot.remaining_capacity = 1
          JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.listing_id = terms.listing_id
          JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.offer_id = offer.id
          JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id = checkout.request_id
          JOIN marketplace.inventory_lots lot ON lot.inventory_location_id = pickup.pickup_location_id
            AND lot.lot_code = 'FRANCHISE-QUOTE'
    """).fetchone()
    name = "read_my_franchise_sandbox_pickup_quote"
    args = {"p_listing_id": str(listing), "p_pickup_approval_id": str(approval),
            "p_slot_id": str(slot), "p_quantity": 2}
    buyer_token = access_token(buyer, secret)
    result = rpc(name, args, buyer_token)
    assert result["pickup_operator_name"] == "Synthetic city franchise" and result["quantity"] == 2
    assert rpc(name, args, expected_status=401)["code"] == "42501"
    assert rpc(name, args, access_token(uuid4(), secret), expected_status=403)["code"] == "42501"
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (lot,))
    try:
        assert rpc(name, args, buyer_token, expected_status=500)["code"] == "55000"
    finally:
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='AVAILABLE' WHERE id=%s", (lot,))
    assert rpc(name, args, buyer_token) == result
    evidence_id, evidence_status, expires_on, source_id, original_village = db.execute("""
        SELECT evidence.id,evidence.evidence_status,evidence.expires_on,site.id,site.village
          FROM marketplace.seller_listings listing
          JOIN marketplace.origin_claims origin ON origin.id=listing.origin_claim_id
          JOIN marketplace.producer_sites site ON site.id=origin.producer_site_id
          JOIN marketplace.origin_evidence evidence ON evidence.origin_claim_id=origin.id
         WHERE listing.id=%s AND evidence.private_object_key='synthetic-franchise-origin'
    """, (listing,)).fetchone()
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
        (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
        (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
    before = db.execute(counts, (lot, slot)).fetchone()
    sibling_evidence, = db.execute("""
        INSERT INTO marketplace.origin_evidence
            (origin_claim_id,evidence_type,private_object_key,evidence_status)
        SELECT peer.origin_claim_id,'FIXTURE','synthetic-other-origin','ACCEPTED'
          FROM marketplace.seller_listings peer
          JOIN marketplace.seller_listings selected ON selected.id=%s AND selected.organisation_id=peer.organisation_id
         WHERE peer.origin_claim_id<>selected.origin_claim_id
         ORDER BY peer.id LIMIT 1 RETURNING id
    """, (listing,)).fetchone()
    try:
        db.execute("UPDATE marketplace.origin_evidence SET evidence_status='REJECTED' WHERE id=%s", (evidence_id,))
        assert rpc(name, args, buyer_token, expected_status=500)["code"] == "55000"
        db.execute("""UPDATE marketplace.origin_evidence SET evidence_status='ACCEPTED',
            expires_on=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date-1 WHERE id=%s""", (evidence_id,))
        assert rpc(name, args, buyer_token, expected_status=500)["code"] == "55000"
        db.execute("UPDATE marketplace.origin_evidence SET expires_on=%s WHERE id=%s", (expires_on,evidence_id))
        db.execute("UPDATE marketplace.producer_sites SET village=%s WHERE id=%s", ("Different synthetic village",source_id))
        assert rpc(name, args, buyer_token, expected_status=500)["code"] == "55000"
    finally:
        db.execute("UPDATE marketplace.origin_evidence SET expires_on=%s,evidence_status=%s WHERE id=%s",
                   (expires_on,evidence_status,evidence_id))
        db.execute("UPDATE marketplace.producer_sites SET village=%s WHERE id=%s", (original_village,source_id))
        db.execute("DELETE FROM marketplace.origin_evidence WHERE id=%s", (sibling_evidence,))
    assert rpc(name, args, buyer_token) == result
    assert db.execute(counts, (lot, slot)).fetchone() == before
    assert "private_object_key" not in result
    print("PASS: city quote requires exact current MP origin evidence and recovers without stock or order writes")
    print("PASS: restored PostgREST franchise quote, signed-out and unassigned denials, recall and read recovery")


def exercise_franchise_pickup_submission(db, rpc, secret):
    listing, approval, slot, buyer, lot = db.execute("""
        SELECT terms.listing_id, terms.pickup_approval_id, slot.id, request.customer_user_id, lot.id
          FROM marketplace.franchise_sandbox_pickup_terms terms
          JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id = terms.pickup_approval_id
          JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id = pickup.pickup_location_id
            AND slot.remaining_capacity = 1
          JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.listing_id = terms.listing_id
          JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.offer_id = offer.id
          JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id = checkout.request_id
          JOIN marketplace.inventory_lots lot ON lot.inventory_location_id = pickup.pickup_location_id
            AND lot.lot_code = 'FRANCHISE-QUOTE'
    """).fetchone()
    buyer_token = access_token(buyer, secret)
    quote_args = {"p_listing_id": str(listing), "p_pickup_approval_id": str(approval),
                  "p_slot_id": str(slot), "p_quantity": 1}
    quote = rpc("read_my_franchise_sandbox_pickup_quote", quote_args, buyer_token)
    options = "list_my_franchise_sandbox_pickup_options"
    quantity = {"p_quantity": 1}
    assert rpc(options, quantity, expected_status=401)["code"] == "42501"
    assert rpc(options, quantity, access_token(uuid4(), secret), expected_status=403)["code"] == "42501"
    assert rpc(options, quantity, buyer_token) == [quote]
    db.execute("""UPDATE marketplace.franchise_sandbox_pickup_counter_assignments
        SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s""", (approval,))
    try:
        assert rpc(options, quantity, buyer_token) == []
    finally:
        db.execute("""UPDATE marketplace.franchise_sandbox_pickup_counter_assignments
            SET revoked_at=NULL WHERE pickup_approval_id=%s""", (approval,))
    assert rpc(options, quantity, buyer_token) == [quote]
    submitted_quote = {key: float(value) if isinstance(value, Decimal) else value for key, value in quote.items()}
    counts = """SELECT (SELECT count(*) FROM marketplace.franchise_sandbox_pickup_submissions),
        (SELECT count(*) FROM marketplace.payments), (SELECT count(*) FROM marketplace.outbox_events),
        (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
        (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
    before = db.execute(counts, (lot, slot)).fetchone()
    submit = "submit_my_franchise_sandbox_pickup"
    args = {"p_request_id": str(uuid4()), "p_pickup_approval_id": str(approval),
            "p_reviewed_quote": submitted_quote, "p_confirmed": True}
    assert rpc(submit, args, expected_status=401)["code"] == "42501"
    assert rpc(submit, args, access_token(uuid4(), secret), expected_status=403)["code"] == "42501"
    assert rpc(submit, {**args, "p_confirmed": False}, buyer_token, expected_status=400)["code"] == "22023"
    assert db.execute(counts, (lot, slot)).fetchone() == before
    certificate, status = db.execute("""
        SELECT review.id,review.review_status
          FROM marketplace.seller_listings listing
          JOIN marketplace.product_compliance_records review
            ON review.organisation_id=listing.organisation_id AND review.product_sku_id=listing.product_sku_id
         WHERE listing.id=%s AND review.compliance_type='FIXTURE_CERTIFICATE'
    """, (listing,)).fetchone()
    db.execute("UPDATE marketplace.product_compliance_records SET review_status='PENDING' WHERE id=%s",
               (certificate,))
    try:
        assert rpc(options, quantity, buyer_token) == []
        assert rpc(submit, args, buyer_token, expected_status=500)["code"] == "55000"
        assert db.execute(counts, (lot, slot)).fetchone() == before
    finally:
        db.execute("UPDATE marketplace.product_compliance_records SET review_status=%s WHERE id=%s",
                   (status, certificate))
    origin_proof, origin_status = db.execute("""
        SELECT evidence.id,evidence.evidence_status
          FROM marketplace.seller_listings listing
          JOIN marketplace.origin_evidence evidence ON evidence.origin_claim_id=listing.origin_claim_id
         WHERE listing.id=%s AND evidence.private_object_key='synthetic-franchise-origin'
    """, (listing,)).fetchone()
    db.execute("UPDATE marketplace.origin_evidence SET evidence_status='REJECTED' WHERE id=%s", (origin_proof,))
    try:
        assert rpc(options, quantity, buyer_token) == []
        assert rpc(submit, args, buyer_token, expected_status=500)["code"] == "55000"
        assert db.execute(counts, (lot, slot)).fetchone() == before
    finally:
        db.execute("UPDATE marketplace.origin_evidence SET evidence_status=%s WHERE id=%s", (origin_status,origin_proof))
    print("PASS: city submission denies a previously accepted quote after its origin proof is rejected")
    sku = submitted_quote["product_sku_id"]
    db.execute("UPDATE marketplace.product_specifications SET reviewed_status='PENDING' WHERE product_sku_id=%s",
               (sku,))
    try:
        assert rpc(options, quantity, buyer_token) == []
        assert rpc(submit, args, buyer_token, expected_status=500)["code"] == "55000"
        assert db.execute(counts, (lot, slot)).fetchone() == before
    finally:
        db.execute("UPDATE marketplace.product_specifications SET reviewed_status='APPROVED' WHERE product_sku_id=%s",
                   (sku,))
    print("PASS: city pickup denies a fresh submission after the SKU specification returns to review")
    order_id = rpc(submit, args, buyer_token)
    assert rpc(submit, args, buyer_token) == order_id
    after_submit = db.execute(counts, (lot, slot)).fetchone()
    db.execute("UPDATE marketplace.product_compliance_records SET review_status='PENDING' WHERE id=%s",
               (certificate,))
    try:
        assert rpc(submit, args, buyer_token) == order_id
        assert db.execute(counts, (lot, slot)).fetchone() == after_submit
    finally:
        db.execute("UPDATE marketplace.product_compliance_records SET review_status=%s WHERE id=%s",
                   (status, certificate))
    print("PASS: franchise stale quote is denied after review revocation, while exact completed replay has no writes")
    db.execute("UPDATE marketplace.origin_evidence SET evidence_status='REJECTED' WHERE id=%s", (origin_proof,))
    try:
        assert rpc(submit, args, buyer_token) == order_id
        assert db.execute(counts, (lot, slot)).fetchone() == after_submit
    finally:
        db.execute("UPDATE marketplace.origin_evidence SET evidence_status=%s WHERE id=%s", (origin_status,origin_proof))
    print("PASS: exact confirmed city order replay avoids duplicate writes after origin proof rejection")
    changed_args = {**args, "p_reviewed_quote": {**submitted_quote, "grand_total": 1}}
    assert rpc(submit, changed_args, buyer_token, expected_status=400)["code"] == "22023"
    assert db.execute(counts, (lot, slot)).fetchone() == (before[0] + 1, before[1], before[2], before[3] - 1, 0)
    assert rpc(options, quantity, buyer_token) == []
    print("PASS: restored PostgREST franchise confirmation, scoped access, one stock/slot hold and exact order replay")
    print("PASS: restored PostgREST options exclude revoked counters and the consumed slot")

    alternative, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      SELECT pickup_location_id,clock_timestamp()-interval '2 seconds',clock_timestamp()+interval '4 minutes',1,1
        FROM marketplace.assisted_pickup_slots WHERE id=%s RETURNING id""", (slot,)).fetchone()
    change_options = "list_my_franchise_pickup_slot_changes"
    change = "replace_my_franchise_pickup_slot"
    scope = {"p_order_id": order_id}
    unrelated_actor = uuid4()
    unrelated = access_token(unrelated_actor, secret)
    assert rpc(change_options, scope, unrelated, expected_status=403)["code"] == "42501"
    selected, = rpc(change_options, scope, buyer_token)
    assert selected["slot_id"] == str(alternative) and selected["current_slot_id"] == str(slot)
    reviewed = {key: float(value) if isinstance(value, Decimal) else value for key,value in selected.items()}
    request = {**scope, "p_request_id": str(uuid4()), "p_reviewed_option": reviewed}
    assert rpc(change, request, unrelated, expected_status=403)["code"] == "42501"
    db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s", (alternative,))
    assert rpc(change, request, buyer_token, expected_status=500)["message"] == "franchise_pickup_option_changed"
    assert db.execute(counts, (lot, slot)).fetchone() == (before[0]+1,before[1],before[2],before[3]-1,0)
    db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=1 WHERE id=%s", (alternative,))
    assert rpc(change, request, buyer_token) == str(alternative)
    assert rpc(change, request, buyer_token) == str(alternative)
    assert db.execute(counts, (lot, slot)).fetchone() == (before[0]+1,before[1],before[2],before[3]-1,1)
    buyer_orders = rpc("list_my_franchise_sandbox_pickup_orders", {}, buyer_token)
    updated, = (row for row in buyer_orders if row["order_id"] == order_id)
    assert updated["grand_total"] == selected["total"] and updated["opens_at"] == selected["opens_at"].split("+")[0]
    print("PASS: restored PostgREST city pickup replacement is owner-scoped and retains the original slot on a stale option")

    return order_id,approval,listing,lot,alternative,buyer,unrelated_actor,counts




def exercise_gaon_saathi_rental(db, rpc, secret, http_port, frontend):
    site,area,district,operator = db.execute("""
      SELECT approval.site_location_id,approval.service_area_id,approval.lgd_district_code,member.user_id
        FROM marketplace.active_gaon_saathi_request_approvals approval
        JOIN marketplace.gaon_saathi_operator_site_assignments scope ON scope.site_location_id=approval.site_location_id
        JOIN marketplace.organisation_members member ON member.id=scope.organisation_member_id
       WHERE approval.item_code='cycle-repair' AND approval.lgd_district_code='435'
         AND member.membership_status='ACTIVE' AND scope.revoked_at IS NULL
       ORDER BY member.id LIMIT 1
    """).fetchone()
    approval, = db.execute("""INSERT INTO marketplace.gaon_saathi_request_approvals
      (site_location_id,service_area_id,lgd_district_code,request_kind,item_code,approval_status,policy_version)
      VALUES (%s,%s,%s,'rent','handcart-rental','VERIFIED','CAPABILITY-RENTAL-1') RETURNING id""",(site,area,district)).fetchone()
    browser_unit, race_unit = str(uuid4()),str(uuid4())
    db.execute("""INSERT INTO marketplace.gaon_saathi_rental_units
      (id,approval_id,site_id,asset_label,included_parts,available)
      VALUES (%s,%s,%s,'GS-CART-1','cart and strap',true),(%s,%s,%s,'GS-CART-2','cart and straps',true)""",
      (browser_unit,approval,site,race_unit,approval,site))
    buyer,other = uuid4(),uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)',(buyer,other))
    buyer_token,other_token,operator_token = (access_token(actor,secret) for actor in (buyer,other,operator))
    finance = uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)',(finance,))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'FINANCE')",(finance,))
    finance_token = access_token(finance,secret)
    finance_read = "review_sandbox_gaon_rental_finance"
    commercial_counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.refunds),(SELECT count(*) FROM marketplace.outbox_events),
      (SELECT count(*) FROM marketplace.stock_reservations)"""
    before = db.execute(commercial_counts).fetchone()

    def draft(token):
        request = str(uuid4())
        params = {"p_draft_id":request}
        assert rpc("start_my_gaon_saathi_draft",{
            **params,"p_approval_id":str(approval),"p_lgd_district_code":district,"p_request_kind":"rent","p_item_code":"handcart-rental"
        },token) == request
        assert rpc("prepare_gaon_saathi_draft",{**params,"p_quantity":None},operator_token) == request
        consent = rpc("consent_to_my_gaon_saathi_draft",{
            **params,"p_reviewed_quantity":None,"p_reviewed_site_policy_version":"CAPABILITY-RENTAL-1",
            "p_notice_version":"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0","p_customer_confirmed":True
        },token)
        return request,consent

    offer = "offer_gaon_saathi_rental"
    book = "book_my_gaon_saathi_rental"
    lookup = "read_my_gaon_saathi_rental"
    inspect = "record_gaon_saathi_rental_inspection"
    if frontend:
        request,_ = draft(buyer_token)
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_RENTAL_BROWSER_FIXTURE=json.dumps({
                     "request":request,"unit":browser_unit,"buyer":{"id":str(buyer),"token":buyer_token},
                     "operator":{"id":str(operator),"token":operator_token},
                     "financeToken":finance_token
                   }))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "e2e" / "gaon-rental-restore.cjs"
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
        receipt = rpc(lookup,{"p_request_id":request},buyer_token)
        assert receipt["booking_id"] and len(receipt["checks"]) == 4
        assert all(check["confirmed"] for check in receipt["checks"])
        assert {check["phase"] for check in receipt["checks"]} == {"HANDOVER","RETURN"}

    start,due = db.execute("""SELECT (clock_timestamp()+interval '1 hour')::text,
                                      (clock_timestamp()+interval '3 hours')::text""").fetchone()
    bookings = []
    for token in (buyer_token,other_token):
        request,consent = draft(token)
        args = {"p_request_id":request,"p_term_id":str(uuid4()),"p_unit_id":race_unit,
                "p_starts_at":start,"p_due_at":due,"p_rental_minor":4000,"p_deposit_minor":12000}
        issued = rpc(offer,args,operator_token)
        assert rpc(offer,args,operator_token) == issued
        assert rpc(offer,dict(args,p_rental_minor=5000),operator_token,expected_status=400)["code"] == "22023"
        revised = rpc(offer,dict(args,p_term_id=str(uuid4())),operator_token)
        confirmation = {key:args[key] for key in ("p_request_id","p_rental_minor","p_deposit_minor")}
        confirmation.update(p_term_id=revised,p_confirmed=True)
        assert rpc(book,dict(confirmation,p_confirmed=False),token,expected_status=400)["code"] == "22023"
        assert rpc(book,dict(confirmation,p_term_id=issued),token,expected_status=500)["message"] == "gaon_saathi_rental_terms_changed"
        assert rpc(book,confirmation,operator_token,expected_status=403)["code"] == "42501"
        db.execute("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s",(consent,))
        try:
            assert rpc(book,confirmation,token,expected_status=500)["message"] == "gaon_saathi_repair_consent_required"
        finally:
            db.execute("UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s",(consent,))
        bookings.append((token,confirmation))

    ready = Barrier(2)
    def reserve(token,args):
        ready.wait(timeout=5)
        return rpc(book,args,token,expected_status=(200,500))

    with ThreadPoolExecutor(max_workers=2) as workers:
        calls = [workers.submit(reserve,*attempt) for attempt in bookings]
        results = [call.result(timeout=15) for call in calls]
    winner = next(index for index,result in enumerate(results) if isinstance(result,str))
    loser = 1-winner
    assert results[loser]["message"] == "gaon_saathi_rental_equipment_unavailable"
    actor,args = bookings[winner]
    assert rpc(book,args,actor) == results[winner]
    assert not rpc(lookup,{"p_request_id":bookings[loser][1]["p_request_id"]},bookings[loser][0])["booking_id"]
    attempted = {"p_request_id":args["p_request_id"],"p_booking_id":results[winner],"p_phase":"HANDOVER",
                 "p_confirmed":True,"p_condition_note":"Synthetic early custody check"}
    assert rpc(inspect,attempted,operator_token,expected_status=500)["message"] == "gaon_saathi_rental_handover_unavailable"
    assert rpc(lookup,{"p_request_id":args["p_request_id"]},actor)["checks"] == []
    assert not rpc(lookup,{"p_request_id":bookings[loser][1]["p_request_id"]},bookings[loser][0])["terms"]["can_book"]
    assert rpc(lookup,{"p_request_id":args["p_request_id"]},bookings[loser][0],expected_status=403)["code"] == "42501"

    adjacent,_ = draft(buyer_token)
    next_due, = db.execute("SELECT (%s::timestamptz+interval '1 hour')::text",(due,)).fetchone()
    next_offer = {"p_request_id":adjacent,"p_term_id":str(uuid4()),"p_unit_id":race_unit,
                  "p_starts_at":due,"p_due_at":next_due,"p_rental_minor":4000,"p_deposit_minor":12000}
    assert rpc(offer,next_offer,operator_token) == next_offer["p_term_id"]
    adjacent_confirm = {key:next_offer[key] for key in ("p_request_id","p_term_id","p_rental_minor","p_deposit_minor")}
    assert rpc(book,dict(adjacent_confirm,p_confirmed=True),buyer_token)

    # Seed an older rental with a reported return discrepancy rather than sleeping through an appointment.
    dispute_unit, past_term, past_booking = (str(uuid4()) for _ in range(3))
    dispute_request,_ = draft(buyer_token)
    db.execute("""INSERT INTO marketplace.gaon_saathi_rental_units (id,approval_id,site_id,asset_label,included_parts,available)
      VALUES (%s,%s,%s,'GS-CART-3','cart and strap',true)""",(dispute_unit,approval,site))
    db.execute("""INSERT INTO marketplace.gaon_saathi_rental_terms
      (id,request_id,revision,unit_id,site_label,asset_label,included_parts,starts_at,due_at,rental_minor,deposit_minor)
      VALUES (%s,%s,1,%s,'Synthetic rental site','GS-CART-3','cart and strap',
              clock_timestamp()-interval '1 minute',clock_timestamp()+interval '10 minutes',4000,12000)""",
      (past_term,dispute_request,dispute_unit))
    db.execute("INSERT INTO marketplace.gaon_saathi_rental_bookings (id,request_id,term_id) VALUES (%s,%s,%s)",
               (past_booking,dispute_request,past_term))
    handover = {"p_request_id":dispute_request,"p_booking_id":past_booking,"p_phase":"HANDOVER",
                "p_confirmed":True,"p_condition_note":"Synthetic identity and parts verified"}
    assert rpc(inspect,dict(handover,p_phase="RETURN"),operator_token,expected_status=500)["message"] == \
        "gaon_saathi_rental_inspection_sequence"
    assert rpc(inspect,handover,buyer_token,expected_status=500)["message"] == "gaon_saathi_rental_inspection_sequence"
    assert rpc(inspect,handover,operator_token) == past_booking
    assert rpc(inspect,handover,buyer_token) == past_booking
    assert rpc(inspect,handover,buyer_token) == past_booking
    issue = dict(handover,p_phase="RETURN",p_confirmed=False,p_condition_note="Synthetic strap missing")
    assert rpc(inspect,issue,operator_token) == past_booking
    assert rpc(inspect,issue,buyer_token) == past_booking
    assert rpc(inspect,dict(issue,p_confirmed=True),buyer_token,
               expected_status=500)["message"] == "gaon_saathi_rental_inspection_already_recorded"

    blocked,_ = draft(other_token)
    assert rpc(offer,dict(next_offer,p_request_id=blocked,p_term_id=str(uuid4()),p_unit_id=dispute_unit),operator_token)
    blocked_terms = rpc(lookup,{"p_request_id":blocked},other_token)["terms"]
    assert not blocked_terms["can_book"]
    assert rpc(book,dict(adjacent_confirm,p_request_id=blocked,p_term_id=blocked_terms["id"],p_confirmed=True),
               other_token,expected_status=500)["message"] == "gaon_saathi_rental_equipment_unavailable"
    assert db.execute(commercial_counts).fetchone() == before
    print("PASS: restored rental rejects overlapping bookings and out-of-order custody, and a disputed return blocks fresh booking")

    report_failure = "report_gaon_saathi_rental_failure"
    choose_recovery = "choose_my_gaon_saathi_rental_recovery"
    read_dispute = "read_gaon_saathi_rental_custody_dispute"
    clear_custody = "clear_gaon_saathi_rental_custody"
    ops, = db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s) RETURNING id',(uuid4(),)).fetchone()
    db.execute("""INSERT INTO marketplace.platform_roles (user_id,platform_role)
      VALUES (%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",(ops,operator))
    ops_token = access_token(ops,secret)
    dispute_scope = {"p_booking_id":past_booking}
    evidence = dict(dispute_scope,p_evidence_reference="SYNTHETIC-RENTAL-PARTS-VERIFIED",p_confirmed=True)
    assert rpc(read_dispute,dispute_scope,buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(read_dispute,dispute_scope,operator_token) is None
    assert rpc(read_dispute,dispute_scope,ops_token)["operator_note"] == "Synthetic strap missing"
    assert rpc(clear_custody,evidence,operator_token,expected_status=403)["message"] == \
        "gaon_saathi_rental_independent_review_required"
    assert rpc(clear_custody,dict(evidence,p_confirmed=False),ops_token,expected_status=400)["code"] == "22023"

    original_unit, replacement_unit, later_original, later_candidate = (str(uuid4()) for _ in range(4))
    for unit_id, name in ((original_unit,"GS-RECOVERY-OLD"),(replacement_unit,"GS-RECOVERY-NEW"),
                          (later_original,"GS-RECOVERY-STALE-OLD"),(later_candidate,"GS-RECOVERY-STALE-OFFER")):
        db.execute("""INSERT INTO marketplace.gaon_saathi_rental_units
          (id,approval_id,site_id,asset_label,included_parts,rated_load_kg,available) VALUES (%s,%s,%s,%s,'cart and strap',70,true)""",
          (unit_id,approval,site,name))

    def reserve_recovery_case(token, unit_id):
        recovery_request,_ = draft(token)
        proposal = dict(next_offer,p_request_id=recovery_request,p_term_id=str(uuid4()),p_unit_id=unit_id)
        assert rpc(offer,proposal,operator_token) == proposal["p_term_id"]
        confirmation = {key:proposal[key] for key in ("p_request_id","p_term_id","p_rental_minor","p_deposit_minor")}
        booking_id = rpc(book,dict(confirmation,p_confirmed=True),token)
        return recovery_request,booking_id,confirmation

    def active_recovery_fixture(token, unit_id, *, overdue=False):
        request,_ = draft(token)
        term,booking = str(uuid4()),str(uuid4())
        db.execute("""INSERT INTO marketplace.gaon_saathi_rental_terms
          (id,request_id,revision,unit_id,site_label,asset_label,included_parts,rated_load_kg,starts_at,due_at,
           rental_minor,deposit_minor)
          SELECT %s,%s,1,id,'Synthetic rental site',asset_label,included_parts,rated_load_kg,
                 statement_timestamp()-interval '20 minutes',statement_timestamp()+%s::interval,4000,12000
          FROM marketplace.gaon_saathi_rental_units WHERE id=%s""",(term,request,"-5 minutes" if overdue else "1 hour",unit_id))
        db.execute("INSERT INTO marketplace.gaon_saathi_rental_bookings (id,request_id,term_id) VALUES (%s,%s,%s)",
                   (booking,request,term))
        return request,booking,{"p_request_id":request,"p_term_id":term,"p_rental_minor":4000,"p_deposit_minor":12000}

    dispute_asset = str(uuid4())
    db.execute("""INSERT INTO marketplace.gaon_saathi_rental_units
      (id,approval_id,site_id,asset_label,included_parts,rated_load_kg,available)
      VALUES (%s,%s,%s,'GS-HANDOVER-DISPUTE','cart and strap',70,true)""",(dispute_asset,approval,site))
    handover_request,handover_booking,_ = active_recovery_fixture(buyer_token,dispute_asset)
    handover_disputed = {"p_request_id":handover_request,"p_booking_id":handover_booking,"p_phase":"HANDOVER",
                         "p_condition_note":"Synthetic counter saw both parts", "p_confirmed":True}
    handover_evidence = {"p_booking_id":handover_booking,"p_evidence_reference":"SYNTHETIC-NOT-ISSUED",
                         "p_confirmed":True}
    assert rpc(inspect,handover_disputed,operator_token) == handover_booking
    assert rpc(clear_custody,handover_evidence,ops_token,expected_status=500)["message"] == \
        "gaon_saathi_rental_custody_dispute_required"
    assert rpc(inspect,dict(handover_disputed,p_confirmed=False,
                           p_condition_note="Synthetic buyer reports missing strap"),buyer_token) == handover_booking
    handover_review = rpc(read_dispute,{"p_booking_id":handover_booking},ops_token)
    assert handover_review["phase"] == "HANDOVER"
    assert handover_review["operator_confirmed"] is True and handover_review["buyer_confirmed"] is False
    assert rpc(inspect,dict(handover_disputed,p_phase="RETURN"),operator_token,
               expected_status=500)["message"] == "gaon_saathi_rental_inspection_sequence"
    assert rpc(report_failure,{"p_request_id":handover_request,"p_booking_id":handover_booking,
               "p_replacement_unit_id":None,"p_reason":"Synthetic late failure"},operator_token,
               expected_status=500)["message"] == "gaon_saathi_rental_failure_after_custody"

    overdue_asset = str(uuid4())
    db.execute("""INSERT INTO marketplace.gaon_saathi_rental_units
      (id,approval_id,site_id,asset_label,included_parts,rated_load_kg,available)
      VALUES (%s,%s,%s,'GS-OVERDUE-HANDOVER','cart and strap',70,true)""",(overdue_asset,approval,site))
    overdue_request,overdue_booking,_ = active_recovery_fixture(buyer_token,overdue_asset,overdue=True)
    overdue_evidence = {"p_booking_id":overdue_booking,"p_evidence_reference":"SYNTHETIC-OVERDUE-CART-AT-CENTRE",
                        "p_confirmed":True}
    assert rpc(read_dispute,{"p_booking_id":overdue_booking},ops_token) is None
    assert rpc(clear_custody,overdue_evidence,ops_token,expected_status=500)["message"] == "gaon_saathi_rental_custody_dispute_required"
    db.execute("""INSERT INTO marketplace.gaon_saathi_rental_inspections
      (booking_id,phase,is_buyer,actor_user_id,confirmed,condition_note,recorded_at)
      VALUES (%s,'HANDOVER',false,%s,true,'Synthetic counter ticket only',statement_timestamp()-interval '10 minutes')""",
      (overdue_booking,operator))
    assert rpc(inspect,{"p_request_id":overdue_request,"p_booking_id":overdue_booking,"p_phase":"HANDOVER",
                        "p_confirmed":True,"p_condition_note":"Synthetic late buyer attempt"},buyer_token,
               expected_status=500)["message"] == "gaon_saathi_rental_handover_unavailable"
    overdue_scope = {"p_booking_id":overdue_booking}
    overdue_case = rpc(read_dispute,overdue_scope,ops_token)
    assert overdue_case["review_reason"] == "OVERDUE_HANDOVER" and overdue_case["buyer_confirmed"] is None
    assert overdue_case["operator_note"] == "Synthetic counter ticket only"
    assert rpc(read_dispute,overdue_scope,operator_token) is None
    assert rpc(clear_custody,overdue_evidence,operator_token,expected_status=403)["message"] == "gaon_saathi_rental_independent_review_required"
    assert rpc(clear_custody,dict(overdue_evidence,p_confirmed=False),ops_token,expected_status=400)["code"] == "22023"
    waiting_request,_ = draft(other_token)
    pending_offer = dict(next_offer,p_request_id=waiting_request,p_term_id=str(uuid4()),p_unit_id=overdue_asset)
    assert rpc(offer,pending_offer,operator_token) == pending_offer["p_term_id"]
    pending_booking = {key:pending_offer[key] for key in ("p_request_id","p_term_id","p_rental_minor","p_deposit_minor")}
    pending_booking["p_confirmed"] = True
    assert rpc(book,pending_booking,other_token,expected_status=500)["message"] == "gaon_saathi_rental_equipment_unavailable"

    recovery_request,recovery_booking,recovery_confirmation = active_recovery_fixture(buyer_token,original_unit)
    failure = {"p_request_id":recovery_request,"p_booking_id":recovery_booking,
               "p_replacement_unit_id":replacement_unit,"p_reason":"Synthetic axle fault"}
    accept_recovery = {**{key:failure[key] for key in ("p_request_id","p_booking_id","p_replacement_unit_id")},
                       "p_rental_minor":4000,"p_deposit_minor":12000,"p_choice":"REPLACED","p_confirmed":True}
    assert rpc(report_failure,failure,buyer_token,expected_status=403)["code"] == "42501"
    db.execute("UPDATE marketplace.gaon_saathi_rental_units SET rated_load_kg=50 WHERE id=%s",(replacement_unit,))
    assert rpc(report_failure,failure,operator_token,expected_status=500)["message"] == "gaon_saathi_rental_equivalent_required"
    db.execute("UPDATE marketplace.gaon_saathi_rental_units SET rated_load_kg=85 WHERE id=%s",(replacement_unit,))

    # A handoff of the equipment to a different approval invalidates the old centre's authority.
    other_approval = uuid4()
    db.execute("""INSERT INTO marketplace.gaon_saathi_request_approvals
      (id,site_location_id,service_area_id,lgd_district_code,request_kind,item_code,approval_status,policy_version)
      VALUES (%s,%s,%s,%s,'quote','sewing-machine-repair','PENDING','SYNTHETIC-OTHER-APPROVAL')
      ON CONFLICT (site_location_id,service_area_id,lgd_district_code,request_kind,item_code) DO NOTHING""",
      (other_approval,site,area,district))
    moved_approval, = db.execute("""SELECT id FROM marketplace.gaon_saathi_request_approvals
      WHERE site_location_id=%s AND service_area_id=%s AND lgd_district_code=%s
        AND request_kind='quote' AND item_code='sewing-machine-repair'""",(site,area,district)).fetchone()
    db.execute("UPDATE marketplace.gaon_saathi_rental_units SET approval_id=%s WHERE id=%s",(moved_approval,original_unit))
    try:
        assert rpc(report_failure,dict(failure,p_replacement_unit_id=None),operator_token,
                   expected_status=500)["message"] == "gaon_saathi_rental_equipment_unavailable"
        assert db.execute("SELECT available FROM marketplace.gaon_saathi_rental_units WHERE id=%s",
                          (original_unit,)).fetchone() == (True,)
    finally:
        db.execute("UPDATE marketplace.gaon_saathi_rental_units SET approval_id=%s WHERE id=%s",(approval,original_unit))

    if frontend:
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_RENTAL_BROWSER_FIXTURE=json.dumps({
                     "phase":"recovery","request":recovery_request,"booking":recovery_booking,"unit":replacement_unit,
                     "disputedBooking":past_booking,"handoverBooking":handover_booking,
                     "overdueBooking":overdue_booking,"overdueRequest":overdue_request,"ops":{"id":str(ops),"token":ops_token},
                     "buyer":{"id":str(buyer),"token":buyer_token},"operator":{"id":str(operator),"token":operator_token}
                   }))
        env.pop("PGRST_JWT_SECRET",None)
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
    else:
        assert rpc(report_failure,failure,operator_token) == recovery_booking
        assert rpc(choose_recovery,accept_recovery,buyer_token) == recovery_booking
        assert rpc(clear_custody,evidence,ops_token) == past_booking
        assert rpc(clear_custody,handover_evidence,ops_token) == handover_booking
        assert rpc(clear_custody,overdue_evidence,ops_token) == overdue_booking
    assert rpc(clear_custody,overdue_evidence,ops_token) == overdue_booking
    assert rpc(read_dispute,overdue_scope,ops_token)["reviewed"] is True
    assert rpc(lookup,{"p_request_id":overdue_request},buyer_token)["custody_phase"] == "HANDOVER"
    assert db.execute("""SELECT review_reason,(SELECT count(*) FROM marketplace.gaon_saathi_rental_inspections
      WHERE booking_id=review.booking_id) FROM marketplace.gaon_saathi_rental_custody_reviews review
      WHERE booking_id=%s""",(overdue_booking,)).fetchone() == ("OVERDUE_HANDOVER",1)
    assert rpc(book,pending_booking,other_token)
    assert rpc(choose_recovery,dict(accept_recovery,p_rental_minor=4100),buyer_token,expected_status=400)["code"] == "22023"
    assert rpc(choose_recovery,accept_recovery,buyer_token) == recovery_booking
    assert rpc(clear_custody,evidence,ops_token) == past_booking
    assert rpc(clear_custody,handover_evidence,ops_token) == handover_booking
    assert rpc(lookup,{"p_request_id":handover_request},buyer_token)["custody_phase"] == "HANDOVER"
    assert db.execute("SELECT count(*) FROM marketplace.gaon_saathi_rental_allocations WHERE booking_id=%s",
                      (handover_booking,)).fetchone() == (0,)
    assert rpc(inspect,dict(handover_disputed,p_phase="RETURN"),operator_token,expected_status=403)["code"] == "42501"
    assert rpc(inspect,handover_disputed,operator_token) == handover_booking
    assert reserve_recovery_case(other_token,dispute_asset)[1]
    restored_terms = rpc(lookup,{"p_request_id":recovery_request},buyer_token)
    assert restored_terms["terms"]["asset"] == "GS-RECOVERY-NEW" and restored_terms["booking_id"] == recovery_booking
    assert restored_terms["terms"]["rental_minor"] == 4000 and restored_terms["terms"]["deposit_minor"] == 12000
    assert datetime.fromisoformat(restored_terms["effective_start"]) > datetime.fromisoformat(restored_terms["terms"]["starts_at"])
    assert db.execute("""SELECT allocation.starts_at=decision.selected_at,allocation.due_at=terms.due_at
        FROM marketplace.gaon_saathi_rental_allocations allocation
        JOIN marketplace.gaon_saathi_rental_failure_choices decision USING (booking_id)
        JOIN marketplace.gaon_saathi_rental_bookings booking ON booking.id=allocation.booking_id
        JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id WHERE booking.id=%s""",
        (recovery_booking,)).fetchone() == (True,True)
    assert rpc(book,dict(recovery_confirmation,p_confirmed=True),buyer_token) == recovery_booking
    assert db.execute("""SELECT terms.unit_id,allocation.unit_id FROM marketplace.gaon_saathi_rental_bookings booking
       JOIN marketplace.gaon_saathi_rental_terms terms ON terms.id=booking.term_id
       JOIN marketplace.gaon_saathi_rental_allocations allocation ON allocation.booking_id=booking.id
       WHERE booking.id=%s""",(recovery_booking,)).fetchone() == (UUID(original_unit),UUID(replacement_unit))
    assert rpc(book,dict(adjacent_confirm,p_request_id=blocked,p_term_id=blocked_terms["id"],p_confirmed=True),other_token)

    stale_request,stale_booking,_ = reserve_recovery_case(buyer_token,later_original)
    stale = dict(failure,p_request_id=stale_request,p_booking_id=stale_booking,p_replacement_unit_id=later_candidate)
    assert rpc(report_failure,stale,operator_token) == stale_booking
    assert rpc(lookup,{"p_request_id":stale_request},buyer_token)["exception"]["can_replace"]
    reserve_recovery_case(other_token,later_candidate)
    assert not rpc(lookup,{"p_request_id":stale_request},buyer_token)["exception"]["can_replace"]
    stale_accept = dict(accept_recovery,p_request_id=stale_request,p_booking_id=stale_booking,p_replacement_unit_id=later_candidate)
    assert rpc(choose_recovery,stale_accept,buyer_token,expected_status=500)["message"] == "gaon_saathi_rental_equipment_unavailable"
    cancel = dict(stale_accept,p_choice="CANCELLED",p_replacement_unit_id=None)
    assert rpc(choose_recovery,cancel,buyer_token) == stale_booking
    assert rpc(choose_recovery,cancel,buyer_token) == stale_booking
    assert rpc(choose_recovery,stale_accept,buyer_token,expected_status=500)["message"] == "gaon_saathi_rental_recovery_already_chosen"
    assert rpc(lookup,{"p_request_id":stale_request},buyer_token)["exception"]["choice"] == "CANCELLED"
    assert db.execute("SELECT count(*) FROM marketplace.gaon_saathi_rental_allocations WHERE booking_id=%s",
                      (stale_booking,)).fetchone() == (0,)
    booking_scope = {"p_booking_id":recovery_booking}
    assert rpc(finance_read,booking_scope,expected_status=401)["code"] == "42501"
    for token in (buyer_token,operator_token,ops_token):
        assert rpc(finance_read,booking_scope,token,expected_status=403)["code"] == "42501"
    assert rpc(finance_read,{"p_booking_id":str(uuid4())},finance_token) is None
    expected_finance = {"booking_id":recovery_booking,"currency":"INR","quoted_rental_minor":4000,
                        "quoted_deposit_minor":12000,"custody_status":"BOOKED",
                        "reconciliation_status":"PAYMENT_INTEGRATION_REQUIRED","ledger_net_minor":None}
    assert rpc(finance_read,booking_scope,finance_token) == expected_finance
    assert rpc(finance_read,{"p_booking_id":stale_booking},finance_token)["custody_status"] == "CANCELLED"
    assert rpc(finance_read,{"p_booking_id":handover_booking},finance_token)["custody_status"] == "CUSTODY_REVIEWED"
    db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s",(finance,))
    assert rpc(finance_read,booking_scope,finance_token,expected_status=403)["code"] == "42501"
    assert db.execute(commercial_counts).fetchone() == before
    print("PASS: Finance reads immutable rental terms and custody separately, denies other or revoked roles, and makes no commerce writes")
    print("PASS: restored rental preserves booked due time and amounts after-start, and independently closes disputed handover custody")



def exercise_reviewed_franchise_handoff(db, rpc, secret, fixture, http_port, frontend):
    _,approval,listing,_,_,buyer,unrelated_actor,counts = fixture
    buyer_token,unrelated = (access_token(actor,secret) for actor in (buyer,unrelated_actor))
    seller,sku,family,site = db.execute("""
       SELECT listing.organisation_id,sku.id,sku.catalogue_family_id,pickup.pickup_location_id
         FROM marketplace.seller_listings listing
         JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
         JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=%s WHERE listing.id=%s
    """,(approval,listing)).fetchone()
    if family is None:
        family, = db.execute("""INSERT INTO marketplace.catalogue_families
          (family_name,category_code,category_group,record_class)
          VALUES ('Synthetic reviewed franchise item','synthetic','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id""").fetchone()
        db.execute("UPDATE marketplace.product_skus SET catalogue_family_id=%s WHERE id=%s",(family,sku))
    author,reviewer,operator = (uuid4() for _ in range(3))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s)',(author,reviewer,operator))
    db.execute("""INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
                 VALUES (%s,%s,'SELLER_OPERATOR','ACTIVE')""",(seller,author))
    location, = db.execute("""INSERT INTO marketplace.inventory_locations
      (organisation_id,location_name,district,location_status)
      VALUES (%s,'Synthetic maker stock site','Ujjain','ACTIVE') RETURNING id""",(seller,)).fetchone()
    db.execute("""INSERT INTO marketplace.listing_draft_site_access (location_id,user_id,capability)
                 VALUES (%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')""",(location,author,location,reviewer))
    db.execute("""INSERT INTO marketplace.platform_roles (user_id,platform_role)
                 VALUES (%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",
               (reviewer,reviewer,operator))
    author_token,reviewer_token,operator_token = (access_token(actor,secret) for actor in (author,reviewer,operator))
    draft = str(uuid4())
    save = "save_listing_draft_revision"
    submitted = {"p_draft":draft,"p_location":str(location),"p_family":str(family),"p_expected_revision":0,
                 "p_specifications":"Synthetic reviewed item","p_evidence_reference":"PRIVATE-REVIEWED-FRANCHISE",
                 "p_submit":True}
    rpc(save,submitted,author_token)
    approve = "approve_franchise_reviewed_listing"
    activation = {"p_draft_id":draft,"p_revision":1,"p_listing_id":str(listing),"p_reviewed_sku_id":str(sku),"p_pickup_approval_id":str(approval),"p_confirmed":True}
    assert rpc(approve,dict(activation,p_confirmed=False),operator_token,expected_status=400)["code"] == "22023"
    assert rpc(approve,activation,operator_token,expected_status=500)["message"] == "franchise_listing_review_required"
    rpc("review_listing_draft_revision",{"p_draft":draft,"p_revision":1,"p_decision":"REVIEWED",
                                       "p_note":"Synthetic private review note"},reviewer_token)
    assert rpc(approve,activation,reviewer_token,expected_status=403)["message"] == \
        "franchise_listing_independent_approval_required"
    assert rpc(approve,dict(activation,p_listing_id=str(uuid4())),operator_token,expected_status=500)["message"] == \
        "franchise_listing_canonical_match_required"

    slot, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,clock_timestamp()-interval '4 seconds',clock_timestamp()+interval '4 minutes',1,1)
      RETURNING id""",(site,)).fetchone()
    # Use a fresh two-unit city lot so earlier scenarios cannot consume the return fixture.
    lot, = db.execute("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,expires_on,lot_status)
      VALUES (%s,%s,%s,'REVIEWED-CITY-RETURN',2,2,
              (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date+2,'AVAILABLE') RETURNING id""",
      (seller,sku,site)).fetchone()
    before = db.execute(counts,(lot,slot)).fetchone()
    handoff = rpc(approve,activation,operator_token)
    assert rpc(approve,activation,operator_token) == handoff
    assert db.execute(counts,(lot,slot)).fetchone() == before
    options = "list_my_reviewed_franchise_pickups"
    list_args = {"p_handoff_id":handoff,"p_quantity":2}
    assert rpc(options,list_args,unrelated,expected_status=403)["code"] == "42501"
    quotes = rpc(options,list_args,buyer_token)
    selected, = (quote for quote in quotes if quote["pickup_slot_id"] == str(slot))
    assert selected["product_sku_id"] == str(sku) and selected["listing_id"] == str(listing)
    assert "PRIVATE-REVIEWED-FRANCHISE" not in str(selected) and "Synthetic private review note" not in str(selected)
    # An edited approved specification still requires a new handoff.
    original, = db.execute("SELECT storage_instructions FROM marketplace.product_specifications WHERE product_sku_id=%s",
                           (sku,)).fetchone()
    db.execute("UPDATE marketplace.product_specifications SET storage_instructions=%s WHERE product_sku_id=%s",
               ("Synthetic changed storage",sku))
    try:
        assert rpc(options,list_args,buyer_token,expected_status=500)["message"] == "franchise_listing_handoff_unavailable"
    finally:
        db.execute("UPDATE marketplace.product_specifications SET storage_instructions=%s WHERE product_sku_id=%s",
                   (original,sku))
    pack_size, = db.execute("SELECT net_quantity FROM marketplace.product_skus WHERE id=%s",(sku,)).fetchone()
    db.execute("UPDATE marketplace.product_skus SET net_quantity=COALESCE(net_quantity,0)+1 WHERE id=%s",(sku,))
    try:
        scoped_review = {**list_args,"p_slot_id":str(slot)}
        assert rpc("read_my_reviewed_franchise_pickup",scoped_review,buyer_token,
                   expected_status=500)["message"] == "franchise_listing_handoff_unavailable"
    finally:
        db.execute("UPDATE marketplace.product_skus SET net_quantity=%s WHERE id=%s",(pack_size,sku))
    submit = "submit_my_reviewed_franchise_pickup"
    quote = {key:float(value) if isinstance(value,Decimal) else value for key,value in selected.items()}
    confirmation = {"p_handoff_id":handoff,"p_request_id":str(uuid4()),"p_pickup_approval_id":str(approval),
                    "p_reviewed_quote":quote,"p_confirmed":True}
    assert rpc(submit,dict(confirmation,p_pickup_approval_id=str(uuid4())),buyer_token,
               expected_status=400)["message"] == "franchise_listing_handoff_mismatch"
    assert rpc(submit,dict(confirmation,p_confirmed=False),buyer_token,expected_status=400)["code"] == "22023"
    buyer_id, = db.execute("""SELECT profile.user_id FROM marketplace.customer_profiles profile
        JOIN marketplace.franchise_sandbox_pickup_submissions submission ON submission.customer_profile_id=profile.id
        WHERE submission.order_id=%s""",(fixture[0],)).fetchone()
    browser_fixture = {"approval":activation,"handoff":handoff,"buyerId":str(buyer_id),"buyerToken":buyer_token,
                       "operatorToken":operator_token,"slot":str(slot),"slotIndex":quotes.index(selected),
                       "pickupSite":selected["pickup_site_name"],"item":selected["product_name"],
                       "quantity":2,"grandTotal":float(selected["grand_total"])}

    def browser_pass(phase, **data):
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_FRANCHISE_HANDOFF_FIXTURE=json.dumps(dict(browser_fixture,phase=phase,**data)))
        env.pop("PGRST_JWT_SECRET", None)
        script = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "e2e" / "franchise-handoff-restore.cjs"
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)

    if frontend:
        browser_pass("checkout")
        order,request = db.execute("""SELECT trace.order_id,submission.request_id
          FROM marketplace.franchise_reviewed_listing_orders trace
          JOIN marketplace.franchise_sandbox_pickup_submissions submission ON submission.order_id=trace.order_id
          WHERE trace.handoff_id=%s""",(handoff,)).fetchone()
        order,confirmation["p_request_id"] = str(order),str(request)
    else:
        order = rpc(submit,confirmation,buyer_token)
        rpc("start_my_franchise_sandbox_payment",{"p_order_id":order},buyer_token)

    row = db.execute("""SELECT line.product_sku_id,line.seller_listing_id,hold.slot_id,trace.handoff_id,stock.inventory_lot_id
      FROM marketplace.order_lines line
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
      JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
      JOIN marketplace.franchise_reviewed_listing_orders trace ON trace.order_id=line.order_id WHERE line.order_id=%s""",
      (order,)).fetchone()
    assert row == (sku,listing,slot,UUID(handoff),lot)
    assert db.execute(counts,(lot,slot)).fetchone() == (before[0]+1,before[1]+1,before[2],before[3]-2,0)
    rpc(save,dict(submitted,p_expected_revision=1,p_specifications="Synthetic newer draft",p_submit=False),author_token)
    assert rpc(options,list_args,buyer_token,expected_status=500)["message"] == "franchise_listing_handoff_unavailable"
    assert rpc(submit,dict(confirmation,p_request_id=str(uuid4())),buyer_token,expected_status=500)["message"] == \
        "franchise_listing_handoff_unavailable"
    assert rpc(submit,confirmation,buyer_token) == order
    assert db.execute(counts,(lot,slot)).fetchone() == (before[0]+1,before[1]+1,before[2],before[3]-2,0)
    print("PASS: reviewed draft binds exact canonical city offer, one exact stock hold, independent approval and stale revision denial")

    seller_user,counter,proof,payment,reference,amount,unit_price = db.execute("""
       SELECT seller.user_id,counter.user_id,plan.proof_sha256,payment.id,
              payment.provider_payment_reference,payment.amount,line.unit_price_snapshot
         FROM marketplace.franchise_sandbox_pickup_submissions submission
         JOIN marketplace.franchise_sandbox_pickup_counter_assignments scope
           ON scope.pickup_approval_id=submission.pickup_approval_id
         JOIN marketplace.organisation_members counter ON counter.id=scope.organisation_member_id
         JOIN marketplace.payments payment ON payment.order_id=submission.order_id
         JOIN marketplace.order_lines line ON line.order_id=submission.order_id
         JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
         JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id
         JOIN LATERAL (SELECT member.user_id FROM marketplace.organisation_members member
           WHERE member.organisation_id=%s AND member.member_role IN ('OWNER','ADMIN')
             AND member.membership_status='ACTIVE' ORDER BY member.id LIMIT 1) seller ON true
        WHERE submission.order_id=%s
    """,(seller,order)).fetchone()
    seller_token,counter_token = (access_token(actor,secret) for actor in (seller_user,counter))
    lookup = "read_franchise_sandbox_pickup_work"
    scope = {"p_order_id":order}
    seller_scope = {**scope,"p_workspace":"SELLER"}
    assert rpc(lookup,seller_scope,buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(lookup,{**scope,"p_workspace":"COUNTER"},seller_token,expected_status=403)["code"] == "42501"
    assert rpc(lookup,seller_scope,seller_token)["can_pack"] is False
    assert not {"proof_sha256","customer_profile_id","amount"} & rpc(lookup,seller_scope,seller_token).keys()
    assert rpc("pack_franchise_sandbox_pickup",scope,seller_token,expected_status=500)["message"] == \
        "franchise_sandbox_capture_required"

    # Trusted test-only provider events use the same payment and ledger as the checkout.
    captured,refunded = int(amount*100),int(unit_price*100)
    event,outcome = db.execute("""SELECT payment_event_id,disposition FROM marketplace.record_verified_sandbox_payment_event(
      %s,%s,%s,'CAPTURED',clock_timestamp(),%s,'INR',%s)""",
      (payment,reference,f"linked-city-capture-{order}",captured,"d"*64)).fetchone()
    assert outcome == "CAPTURE_WITH_ACTIVE_HOLDS"
    assert db.execute("SELECT amount_minor FROM marketplace.post_sandbox_capture_journal(%s)",(event,)).fetchone() == (captured,)
    assert rpc(lookup,seller_scope,seller_token)["can_pack"] is True
    receipt_proof = "c"*64
    if frontend:
        browser_pass("fulfil",order=order,sellerToken=seller_token,counterToken=counter_token,
                     pickupProof=proof,returnEvidence=receipt_proof)
    else:
        assert rpc("pack_franchise_sandbox_pickup",scope,seller_token) == order
        handover = str(uuid4())
        assert rpc("handover_franchise_sandbox_pickup",dict(scope,p_handover_id=handover,p_proof_sha256="0"*64),
                   counter_token,expected_status=403)["message"] == "assisted_pickup_proof_mismatch"
        assert rpc(lookup,{**scope,"p_workspace":"COUNTER"},counter_token)["status"] == "PACKED"
        assert rpc("handover_franchise_sandbox_pickup",dict(scope,p_handover_id=handover,p_proof_sha256=proof),counter_token) == handover
        case = str(uuid4())
        assert rpc("request_my_franchise_sandbox_return",dict(scope,p_return_id=case,p_quantity=1,
                   p_reason="Synthetic reviewed listing partial return"),buyer_token) == case
        assert rpc("approve_franchise_sandbox_return",dict(scope,p_return_id=case),seller_token) == case
        assert rpc("receive_franchise_sandbox_return",dict(scope,p_return_id=case,p_quantity=1,
                   p_evidence_sha256=receipt_proof),counter_token) == case

    returned = rpc("read_my_franchise_sandbox_return",scope,buyer_token)
    assert (returned["status"],returned["requested_quantity"],returned["received_quantity"]) == ("RECEIVED",1,1)
    assert db.execute("""SELECT quarantine.organisation_id,quarantine.inventory_location_id,
                           quarantine.lot_status,quarantine.quantity_available,receipt.quantity,
                           stock.consumed_at IS NOT NULL,receipt.evidence_sha256
      FROM marketplace.return_receipts receipt
      JOIN marketplace.inventory_lots quarantine ON quarantine.id=receipt.quarantine_lot_id
      JOIN marketplace.order_lines line ON line.id=receipt.order_line_id AND line.order_id=%s
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
      WHERE receipt.return_id=%s""",(order,returned["return_id"])).fetchone() == (seller,site,"QUARANTINE",0,1,True,receipt_proof)
    assert db.execute("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",(order,)).fetchone() == (0,)
    refund_reference = f"GRAMSETU_SANDBOX:reviewed-pickup-refund-{order}"
    refund, = db.execute("""INSERT INTO marketplace.refunds
        (payment_id,order_id,amount,refund_status,provider_refund_reference,idempotency_key)
        VALUES (%s,%s,%s,'PROCESSING',%s,%s) RETURNING id""",
        (payment,order,unit_price,refund_reference,refund_reference)).fetchone()
    assert db.execute("""SELECT capture_event_id,amount_minor FROM marketplace.record_verified_sandbox_refund(
        %s,%s,%s,%s,%s,'INR')""",
        (refund,refund_reference,f"GRAMSETU_SANDBOX:reviewed-refund-event-{order}","b"*64,refunded)).fetchone() == (event,refunded)
    net = captured-refunded
    statement = f"GRAMSETU_SANDBOX:reviewed-pickup-statement-{order}"
    assert db.execute("""SELECT result FROM marketplace.reconcile_sandbox_settlement_line(
      %s,%s,%s,clock_timestamp(),%s,%s,%s,%s,'INR')""",
        (payment,reference,statement,"a"*64,captured,refunded,net)).fetchone() == ("MATCHED",)
    finance_user, = db.execute("""SELECT user_id FROM marketplace.platform_roles
      WHERE platform_role='FINANCE' AND revoked_at IS NULL LIMIT 1""").fetchone()
    finance_token = access_token(finance_user,secret)
    read_finance = "list_sandbox_pickup_finance_review"
    finance_scope = {"p_direction":"CITY_FRANCHISE","p_limit":10}
    assert rpc(read_finance,finance_scope,buyer_token,expected_status=403)["code"] == "42501"
    checked, = (row for row in rpc(read_finance,finance_scope,finance_token) if row["order_id"] == order)
    assert (checked["captured_minor"],checked["refunded_minor"],checked["ledger_net_minor"],
            checked["statement_net_minor"],checked["reconciliation_status"]) == (captured,refunded,net,net,"MATCHED")
    if frontend:
        browser_pass("finance",order=order,financeToken=finance_token,captured=captured,refunded=refunded,net=net)
    assert db.execute(counts,(lot,slot)).fetchone() == (before[0]+1,before[1]+1,before[2],before[3]-2,0)
    print("PASS: linked city order retains its reviewed lineage through partial return quarantine and matched Finance")

    p0_draft = str(uuid4())
    db.execute("UPDATE marketplace.product_skus SET net_quantity=0.500,quantity_unit='kg' WHERE id=%s",(sku,))
    rpc(save,dict(submitted,p_draft=p0_draft),author_token)
    rpc("review_listing_draft_revision",{"p_draft":p0_draft,"p_revision":1,"p_decision":"REVIEWED",
        "p_note":"Synthetic P0 pack reviewed"},reviewer_token)
    p0_handoff = rpc(approve,dict(activation,p_draft_id=p0_draft),operator_token)
    db.execute("INSERT INTO marketplace.franchise_p0_catalogue(division,handoff_id) VALUES ('arts-crafts',%s)",(p0_handoff,))
    db.execute("UPDATE marketplace.franchise_p0_catalogue SET safety_label=%s WHERE division='arts-crafts'",
               ("सूखा रखें।",))
    for division,label,code,price,unit,variant in (
        ("village-origin","परीक्षण गाँव का सूती थैला","P0-VILLAGE-BAG",35,"पीस",False),
        ("local-food","परीक्षण मध्य प्रदेश की स्थानीय मिट्टी की सजावट","P0-MP-DECOR",55,"पीस",False),
        ("arts-crafts","परीक्षण बुनाई का बड़ा पैक","P0-LARGE-WEAVE",90,"kg",True),
    ):
        sample_sku, = db.execute("""INSERT INTO marketplace.product_skus
          (catalogue_family_id,sku_code,product_name,category_code,category_group,net_quantity,quantity_unit,product_status)
          SELECT catalogue_family_id,%s,%s,category_code,category_group,1,%s,'ACTIVE'
            FROM marketplace.product_skus WHERE id=%s RETURNING id""",(code,label,unit,sku)).fetchone()
        db.execute("""INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,reviewed_status)
                    VALUES (%s,'Synthetic non-food sample','APPROVED')""",(sample_sku,))
        if code == "P0-VILLAGE-BAG":
            db.execute("UPDATE marketplace.product_specifications SET allergens=ARRAY['परीक्षण चेतावनी'] "
                       "WHERE product_sku_id=%s", (sample_sku,))
        origin, = db.execute("""INSERT INTO marketplace.origin_claims
          (organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,claim_status)
          SELECT origin.organisation_id,origin.producer_site_id,%s,'MADE',origin.village,origin.district,'VERIFIED'
          FROM marketplace.origin_claims origin JOIN marketplace.seller_listings listing ON listing.origin_claim_id=origin.id
          WHERE listing.id=%s RETURNING id""",(sample_sku,listing)).fetchone()
        db.execute("""INSERT INTO marketplace.origin_evidence
          (origin_claim_id,evidence_type,private_object_key,evidence_status)
          VALUES (%s,'SYNTHETIC',%s,'ACCEPTED')""",(origin,"qa/p0/"+code))
        db.execute("""INSERT INTO marketplace.product_compliance_records
          (product_sku_id,organisation_id,compliance_type,review_status)
          VALUES (%s,%s,'SYNTHETIC_NON_FOOD','ACCEPTED')""",(sample_sku,seller))
        sample_listing, = db.execute("""INSERT INTO marketplace.seller_listings
          (organisation_id,product_sku_id,origin_claim_id,unit_price,listing_status,published_at)
          VALUES (%s,%s,%s,%s,'PUBLISHED',clock_timestamp()) RETURNING id""",(seller,sample_sku,origin,price)).fetchone()
        db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
          (product_sku_id,handling_class,requires_lot_expiry,verification_status)
          VALUES (%s,'AMBIENT',false,'VERIFIED')""",(sample_sku,))
        pickup, = db.execute("""INSERT INTO marketplace.partner_pickup_site_approvals
          (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
          SELECT seller_organisation_id,%s,pickup_location_id,pickup_partner_id,'VERIFIED'
          FROM marketplace.partner_pickup_site_approvals WHERE id=%s RETURNING id""",(sample_sku,approval)).fetchone()
        db.execute("""INSERT INTO marketplace.franchise_sandbox_pickup_counter_assignments(pickup_approval_id,organisation_member_id)
                    SELECT %s,organisation_member_id FROM marketplace.franchise_sandbox_pickup_counter_assignments
                    WHERE pickup_approval_id=%s""",(pickup,approval))
        db.execute("""INSERT INTO marketplace.franchise_sandbox_pickup_terms
          (listing_id,pickup_approval_id,tax_total,pickup_fee,enabled) VALUES (%s,%s,0,5,true)""",(sample_listing,pickup))
        db.execute("""INSERT INTO marketplace.inventory_lots
          (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
          VALUES (%s,%s,%s,%s,2,2,'AVAILABLE')""",(seller,sample_sku,site,code))
        sample_draft = str(uuid4())
        rpc(save,dict(submitted,p_draft=sample_draft,p_specifications=label),author_token)
        rpc("review_listing_draft_revision",{"p_draft":sample_draft,"p_revision":1,"p_decision":"REVIEWED",
            "p_note":"Synthetic P0 sample reviewed"},reviewer_token)
        sample_handoff = rpc(approve,dict(activation,p_draft_id=sample_draft,p_listing_id=str(sample_listing),
            p_reviewed_sku_id=str(sample_sku),p_pickup_approval_id=str(pickup)),operator_token)
        if variant:
            db.execute("""INSERT INTO marketplace.franchise_p0_catalogue_variants(division,handoff_id,position,safety_label)
              VALUES (%s,%s,1,'बड़े पैक को नमी से बचाएँ।')""",(division,sample_handoff))
        else:
            db.execute("INSERT INTO marketplace.franchise_p0_catalogue(division,handoff_id) VALUES (%s,%s)",(division,sample_handoff))
    exercise_franchise_p0(db,rpc,secret,http_port,frontend,p0_handoff,seller,sku,site,approval,seller_token,counter_token,reviewer_token,counter,seller_user)


def exercise_franchise_p0_offer_review(db,rpc,handoff,slot,offer_buyer,unenrolled_buyer):
    settings = [
        ("परीक्षण ऑफ़र A",1,125,"APPROVED",1,slot),
        ("परीक्षण ऑफ़र B",1,250,"APPROVED",1,None),
        ("दो पैक का परीक्षण ऑफ़र",2,350,"APPROVED",1,None),
        ("समीक्षा बाकी",1,400,"PENDING",1,None),
        ("समाप्त ऑफ़र",1,500,"APPROVED",-1,None),
        ("सामान से अधिक",1,9_999_999,"APPROVED",1,None),
    ]
    for position,(title,quantity,discount,status,hours,restricted_slot) in enumerate(settings,1):
        db.execute("""INSERT INTO marketplace.franchise_p0_test_offers
          (handoff_id,slot_id,position,title,minimum_quantity,discount_minor,starts_at,ends_at,review_status)
          VALUES (%s,%s,%s,%s,%s,%s,clock_timestamp()-interval '2 hours',
                  clock_timestamp()+%s*interval '1 hour',%s)""",
          (handoff,restricted_slot,position,title,quantity,discount,hours,status))
    selection = {"p_handoff_id":handoff,"p_slot_id":slot,"p_quantity":1}
    quote = rpc("read_my_reviewed_franchise_pickup",selection,offer_buyer)
    args = {**selection,"p_reviewed_quote":{k:float(v) if isinstance(v,Decimal) else v for k,v in quote.items()}}
    review = "review_my_franchise_p0_offers"
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),
      (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.stock_reservations)"""
    before = db.execute(counts).fetchone()
    assert rpc(review,args,expected_status=401)["code"] == "42501"
    assert rpc(review,args,unenrolled_buyer,expected_status=403)["message"] == "franchise_p0_terms_required"
    result = rpc(review,args,offer_buyer)
    assert result["selected"] is None and result["base_total_minor"] == int(quote["grand_total"]*100)
    assert [offer["discount_minor"] for offer in result["offers"]] == [250,125]
    for item in result["offers"]:
        assert item["payable_minor"] == result["base_total_minor"]-item["discount_minor"]
        assert item["gramsetu_contribution_minor"] == item["discount_minor"] and item["seller_contribution_minor"] == 0
        assert item["combinable"] is False
    explicit = result["offers"][1]
    assert rpc(review,dict(args,p_selected_offer=explicit),offer_buyer)["selected"] == explicit
    assert rpc(review,dict(args,p_selected_offer=dict(explicit,discount_minor=1)),
               offer_buyer,expected_status=500)["message"] == "franchise_p0_offer_changed"
    assert rpc(review,dict(args,p_reviewed_quote=dict(args["p_reviewed_quote"],grand_total=1)),
               offer_buyer,expected_status=500)["message"] == "franchise_p0_offer_quote_changed"
    # A committed change is visible to the separate PostgREST session.
    db.execute("UPDATE marketplace.franchise_p0_test_offers SET review_status='WITHDRAWN' WHERE id=%s",(explicit["id"],))
    try:
        assert rpc(review,dict(args,p_selected_offer=explicit),offer_buyer,
                   expected_status=500)["message"] == "franchise_p0_offer_changed"
        remaining = rpc(review,args,offer_buyer)
        assert remaining["selected"] is None and remaining["offers"] == [result["offers"][0]]
    finally:
        db.execute("UPDATE marketplace.franchise_p0_test_offers SET review_status='APPROVED' WHERE id=%s",(explicit["id"],))
    assert db.execute(counts).fetchone() == before
    print("PASS: eligible P0 offers require explicit selection, reject stale terms and leave order, payment and stock unchanged")


def exercise_p0_offer_funding(db,rpc,secret,handoff,slot,seller_token,buyer_token,test_browser):
    finance, = db.execute("SELECT user_id FROM marketplace.platform_roles WHERE platform_role='FINANCE' "
                          "AND revoked_at IS NULL LIMIT 1").fetchone()
    finance_token = access_token(finance,secret)
    offer, = db.execute("""INSERT INTO marketplace.franchise_p0_test_offers
        (handoff_id,slot_id,position,title,minimum_quantity,discount_minor,seller_contribution_minor,starts_at,ends_at,review_status)
        VALUES (%s,%s,7,'परीक्षण साझा छूट',1,500,150,now()-interval '1 hour',now()+interval '1 hour','APPROVED') RETURNING id""",
        (handoff,slot)).fetchone()
    read = "read_franchise_p0_offer_funding"
    set_funding = "set_my_franchise_p0_seller_funding"
    review = "review_my_franchise_p0_offers"
    lookup = {"p_offer_id":str(offer)}
    quote_args = {"p_handoff_id":handoff,"p_slot_id":slot,"p_quantity":1}
    quote = rpc("read_my_reviewed_franchise_pickup",quote_args,buyer_token)
    args = dict(quote_args,p_reviewed_quote={k:float(v) if isinstance(v,Decimal) else v for k,v in quote.items()})
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
                       (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    readback = rpc(read,lookup,finance_token)
    terms = readback["terms"]
    approval = dict(lookup,p_reviewed_terms=terms,p_approved=True)
    assert readback["funding_status"] == "SELLER_CONSENT_REQUIRED"
    assert terms["gramsetu_contribution_minor"] == 350 and terms["seller_contribution_minor"] == 150
    assert rpc(read,lookup,expected_status=401)["code"] == "42501"
    assert rpc(read,lookup,buyer_token,expected_status=403)["code"] == "42501"
    for no_authority in (finance_token,buyer_token):
        assert rpc(set_funding,approval,no_authority,expected_status=403)["code"] == "42501"
    assert rpc(set_funding,dict(approval,p_approved=None),seller_token,expected_status=500)["message"] == "offer_funding_terms_changed"
    assert str(offer) not in {item["id"] for item in rpc(review,args,buyer_token)["offers"]}
    approved = rpc(set_funding,approval,seller_token)
    assert approved["funding_status"] == "SELLER_APPROVED"
    assert rpc(set_funding,approval,seller_token) == approved
    selected, = [item for item in rpc(review,args,buyer_token)["offers"] if item["id"]==str(offer)]
    assert selected["discount_minor"] == selected["gramsetu_contribution_minor"]+selected["seller_contribution_minor"]
    assert rpc(review,dict(args,p_selected_offer=selected),buyer_token)["selected"] == selected

    db.execute("UPDATE marketplace.franchise_p0_test_offers SET seller_contribution_minor=200 WHERE id=%s",(offer,))
    assert rpc(set_funding,approval,seller_token,expected_status=500)["message"] == "offer_funding_terms_changed"
    assert rpc(review,dict(args,p_selected_offer=selected),buyer_token,expected_status=500)["message"] == "franchise_p0_offer_changed"
    new_terms = rpc(read,lookup,finance_token)["terms"]
    assert new_terms["funding_revision"] == terms["funding_revision"]+1
    assert new_terms["seller_contribution_minor"] == 200 and new_terms["gramsetu_contribution_minor"] == 300
    if test_browser:
        test_browser(str(offer),finance_token,str(finance))
    else:
        rpc(set_funding,dict(lookup,p_reviewed_terms=new_terms,p_approved=True),seller_token)
        rpc(set_funding,dict(lookup,p_reviewed_terms=new_terms,p_approved=False),seller_token)
    assert rpc(read,lookup,finance_token)["funding_status"] == "SELLER_REVOKED"
    assert rpc(set_funding,dict(lookup,p_reviewed_terms=new_terms,p_approved=True),seller_token,
               expected_status=500)["message"] == "offer_funding_approval_revoked"
    assert str(offer) not in {item["id"] for item in rpc(review,args,buyer_token)["offers"]}
    db.execute("UPDATE marketplace.franchise_p0_test_offers SET seller_contribution_minor=150 WHERE id=%s",(offer,))
    assert rpc(read,lookup,finance_token)["funding_status"] == "SELLER_CONSENT_REQUIRED"
    assert rpc(set_funding,approval,seller_token,expected_status=500)["message"] == "offer_funding_terms_changed"
    assert str(offer) not in {item["id"] for item in rpc(review,args,buyer_token)["offers"]}
    assert db.execute("SELECT count(*), count(revoked_at) FROM marketplace.franchise_p0_offer_seller_approvals "
                      "WHERE offer_id=%s",(offer,)).fetchone() == (2,1)
    assert db.execute(counts).fetchone() == before
    print("PASS: seller-only exact offer contribution, Finance split, stale and revoked denial, unchanged business records")


def exercise_franchise_p0_offer_hub(db,rpc,lot,slot,offer_buyer,unenrolled_buyer,test_browser):
    hub = "list_my_franchise_p0_offer_hub"
    scope = {"p_pincode":"456001","p_quantity":1}
    one_pack = {"परीक्षण ऑफ़र A","परीक्षण ऑफ़र B"}
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),
      (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.stock_reservations),
      (SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    assert rpc(hub,scope,expected_status=401)["code"] == "42501"
    assert rpc(hub,scope,unenrolled_buyer,expected_status=403)["message"] == "franchise_p0_terms_required"
    assert rpc(hub,dict(scope,p_quantity=0),offer_buyer,expected_status=400)["code"] == "22023"
    assert rpc(hub,dict(scope,p_pincode="462001"),offer_buyer)["offers"] == []
    assert rpc(hub,dict(scope,p_quantity=2),offer_buyer)["offers"] == []
    offers = rpc(hub,scope,offer_buyer)["offers"]
    assert {offer["title"] for offer in offers} == one_pack, offers
    assert len(offers) == len(one_pack)
    assert all(set(offer) == {"title","product_name","pickup_site","minimum_quantity","discount_minor","payable_minor","visible_until"}
               and offer["visible_until"] for offer in offers)
    db.execute("UPDATE marketplace.assisted_pickup_slots SET slot_status='SUSPENDED' WHERE id=%s",(slot,))
    try:
        assert {offer["title"] for offer in rpc(hub,scope,offer_buyer)["offers"]} == {"परीक्षण ऑफ़र B"}
    finally:
        db.execute("UPDATE marketplace.assisted_pickup_slots SET slot_status='OPEN' WHERE id=%s",(slot,))
    db.execute("UPDATE marketplace.inventory_lots SET quantity_received=2,quantity_available=2 WHERE id=%s",(lot,))
    try:
        bigger = rpc(hub,dict(scope,p_quantity=2),offer_buyer)["offers"]
        assert {offer["title"] for offer in bigger} == one_pack | {"दो पैक का परीक्षण ऑफ़र"}, bigger
        if test_browser:
            test_browser()
    finally:
        db.execute("UPDATE marketplace.inventory_lots SET quantity_received=1,quantity_available=1 WHERE id=%s",(lot,))
    assert db.execute(counts).fetchone() == before
    print("PASS: offer hub rechecks buyer, PIN, current slot, minimum quantity and stock with no order or outbound writes")


def exercise_private_pickup_notice(rpc,buyer,buyer_token,other_token,reviewer_token):
    name = "preview_my_pickup_notice"
    sms = {"p_channel":"SMS"}
    generic = "GramSetu: नया अपडेट है। विवरण ऐप में देखें।"
    pickup_ready = "GramSetu: पिकअप तैयार है। विवरण ऐप में देखें।"
    assert rpc(name,sms,expected_status=401)["code"] == "42501"
    assert rpc(name,sms,reviewer_token,expected_status=403)["message"] == "pickup_notice_customer_required"
    assert rpc(name,{"p_channel":"EMAIL"},buyer_token,expected_status=400)["code"] == "22023"
    default = rpc(name,sms,buyer_token)
    assert default == {"actor_id":str(buyer),"channel":"SMS","revision":None,
                       "share_pickup_ready":False,"sample_text":generic}
    opt_in = dict(sms,p_share_pickup_ready=True,p_expected_actor=str(buyer),p_expected_revision=None)
    assert rpc(name,opt_in,other_token,expected_status=403)["message"] == "pickup_notice_customer_changed"
    assert rpc(name,dict(opt_in,p_expected_actor=None),buyer_token,expected_status=403)["code"] == "42501"
    chosen = rpc(name,opt_in,buyer_token)
    assert chosen == dict(default,revision=chosen["revision"],share_pickup_ready=True,sample_text=pickup_ready)
    assert chosen["revision"] and rpc(name,sms,buyer_token) == chosen
    for channel in ("WHATSAPP","LOCK_SCREEN"):
        assert rpc(name,{"p_channel":channel},buyer_token)["sample_text"] == generic
    other = rpc(name,sms,other_token)
    assert other["sample_text"] == generic and other["revision"] is None and other["actor_id"] != str(buyer)
    denied = rpc(name,dict(opt_in,p_expected_revision=chosen["revision"],p_share_pickup_ready=False),buyer_token)
    assert denied["sample_text"] == generic and denied["revision"] != chosen["revision"]
    assert rpc(name,dict(opt_in,p_expected_revision=chosen["revision"]),buyer_token,expected_status=500)["message"] \
        == "pickup_notice_choice_changed"
    assert rpc(name,sms,buyer_token) == denied
    print("PASS: pickup notice defaults to generic text and rejects stale consent, another customer and anonymous access")


def exercise_customer_data_requests(db,rpc,secret,other_token,reviewer_token):
    reader = "list_my_customer_data_requests"
    writer = "submit_my_customer_data_request"
    actor,operator = uuid4(),uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s)',(actor,operator))
    token,operator_token = (access_token(user,secret) for user in (actor,operator))
    for identity in (token,operator_token):
        rpc("register_my_franchise_p0_buyer",{"p_version":"P0-BUYER-1","p_confirmed":True},identity)
    centre_org,centre_site = db.execute("""SELECT member.organisation_id,assignment.site_location_id
      FROM marketplace.gaon_saathi_operator_site_assignments assignment
      JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
      WHERE assignment.revoked_at IS NULL ORDER BY assignment.site_location_id LIMIT 1""").fetchone()
    membership, = db.execute("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
      VALUES (%s,%s,'PARTNER_OPERATOR','ACTIVE') RETURNING id""",(centre_org,operator)).fetchone()
    args = {"p_kind":"COPY","p_notice_version":"GRAMSETU-DATA-REQUEST-1.0",
            "p_confirmed":True,"p_expected_actor":str(actor)}
    assert rpc(reader,{},expected_status=401)["code"] == "42501"
    assert rpc(reader,{},operator_token,expected_status=403)["code"] == "42501"
    assert rpc(reader,{},reviewer_token,expected_status=403)["code"] == "42501"
    assert rpc(writer,dict(args,p_expected_actor=str(operator)),operator_token,expected_status=403)["code"] == "42501"
    db.execute("""INSERT INTO marketplace.gaon_saathi_operator_site_assignments(site_location_id,organisation_member_id)
      VALUES (%s,%s)""",(centre_site,membership))
    for role in ("ADMIN","OWNER"):
        db.execute("UPDATE marketplace.organisation_members SET member_role=%s WHERE id=%s",(role,membership))
        assert rpc(reader,{},operator_token,expected_status=403)["code"] == "42501"
        assert rpc(writer,dict(args,p_expected_actor=str(operator)),operator_token,expected_status=403)["code"] == "42501"
    assert rpc(writer,args,other_token,expected_status=403)["message"] == "customer_data_request_account_changed"
    assert rpc(writer,dict(args,p_confirmed=False),token,expected_status=400)["code"] == "22023"
    assert rpc(writer,dict(args,p_notice_version="stale"),token,expected_status=400)["code"] == "22023"
    assert rpc(writer,dict(args,p_kind="EXPORT_ALL"),token,expected_status=400)["code"] == "22023"
    assert rpc(reader,{},token) == {"actor_id":str(actor),"receipts":[]}
    barrier = Barrier(2)
    def submit_copy(_):
        barrier.wait(timeout=5)
        return rpc(writer,args,token)
    with ThreadPoolExecutor(max_workers=2) as workers:
        copy_a,copy_b = workers.map(submit_copy,range(2))
    assert copy_a == copy_b and len(copy_a["receipts"]) == 1
    for kind in ("CORRECTION","DELETION"):
        rpc(writer,dict(args,p_kind=kind),token)
    choices = rpc(reader,{},token)["receipts"]
    assert {row["kind"] for row in choices} == {"COPY","CORRECTION","DELETION"}
    assert all(set(row) == {"id","kind","status","submitted_at"} and row["status"] == "SUBMITTED" for row in choices)
    assert rpc(reader,{},other_token)["receipts"] == []
    assert db.execute("SELECT has_table_privilege('authenticated','marketplace.customer_data_requests','SELECT, INSERT, UPDATE, DELETE')").fetchone() == (False,)
    assert db.execute('SELECT count(*) FROM neon_auth."user" WHERE id=%s',(actor,)).fetchone() == (1,)
    print("PASS: privacy intake requires the confirmed customer, deduplicates concurrent requests and returns owner-only receipts")
    return operator_token


def exercise_pilot_pickup_recovery(db,rpc,secret,customer_token,city_pin,village_pin):
    ops, = db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s) RETURNING id',(uuid4(),)).fetchone()
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'OPERATIONS_ADMIN')",(ops,))
    auth = access_token(ops,secret)
    pause,restore = "pause_pilot_pickup_scope","restore_pilot_pickup_scope"
    incident = str(uuid4())
    pause_args = {"p_pincode":city_pin,"p_journey":"CITY","p_incident_id":incident,
                  "p_incident_reference":"Synthetic pickup incident","p_legal_hold":False}
    reviewed_sha = "c" * 40
    evidence = {key:f"synthetic-reviewed/{key}" for key in ("root_fix","ledger","open_orders","refunds","retest","written_approval")}
    restore_args = {"p_incident_id":incident,"p_recovery_commit":reviewed_sha,"p_tested_commit":reviewed_sha,
                    "p_evidence":evidence,"p_confirmed":True}
    snapshot = "SELECT to_jsonb(scope) FROM marketplace.pilot_pickup_scopes scope ORDER BY pincode,journey"
    original = db.execute(snapshot).fetchall()
    assert rpc(pause,pause_args,expected_status=401)["code"] == "42501"
    assert rpc(pause,pause_args,customer_token,expected_status=403)["code"] == "42501"
    assert rpc(pause,pause_args,auth) == incident
    assert rpc(pause,pause_args,auth) == incident
    assert rpc(pause,dict(pause_args,p_incident_id=str(uuid4())),auth,expected_status=500)["message"] == "pilot_pause_scope_unavailable"
    assert not rpc("check_pilot_pickup_availability",{"p_pincode":city_pin})["city_pickup"]
    assert rpc("check_pilot_pickup_availability",{"p_pincode":village_pin})["village_supplies"]
    paused = db.execute(snapshot).fetchall()
    assert paused == [(dict(original[0][0],enabled=False),),original[1]]
    assert rpc(restore,restore_args,customer_token,expected_status=403)["code"] == "42501"
    assert rpc(restore,dict(restore_args,p_confirmed=False),auth,expected_status=400)["code"] == "22023"
    assert rpc(restore,dict(restore_args,p_tested_commit="d"*40),auth,expected_status=400)["message"] == "pilot_recovery_review_required"
    for missing in evidence:
        incomplete = {key:value for key,value in evidence.items() if key!=missing}
        assert rpc(restore,dict(restore_args,p_evidence=incomplete),auth,expected_status=400)["message"] == "pilot_recovery_evidence_required"
    assert rpc(restore,dict(restore_args,p_evidence=dict(evidence,refunds="\t\n")),auth,
               expected_status=400)["message"] == "pilot_recovery_evidence_required"
    assert db.execute(snapshot).fetchall() == paused
    db.execute("UPDATE marketplace.pilot_pickup_scopes SET reviewed_daily_limit=reviewed_daily_limit+1 WHERE pincode=%s",(city_pin,))
    try:
        assert rpc(restore,restore_args,auth,expected_status=500)["message"] == "pilot_recovery_scope_changed"
    finally:
        db.execute("UPDATE marketplace.pilot_pickup_scopes SET reviewed_daily_limit=reviewed_daily_limit-1 WHERE pincode=%s",(city_pin,))

    barrier = Barrier(2)
    def recover(_):
        barrier.wait(timeout=5)
        return rpc(restore,restore_args,auth)
    with ThreadPoolExecutor(max_workers=2) as workers:
        assert list(workers.map(recover,range(2))) == [incident,incident]
    assert db.execute(snapshot).fetchall() == original
    assert rpc("check_pilot_pickup_availability",{"p_pincode":city_pin})["city_pickup"]
    assert rpc(restore,dict(restore_args,p_evidence=dict(evidence,ledger="changed evidence")),auth,
               expected_status=400)["message"] == "pilot_recovery_conflicting_replay"

    later_incident = str(uuid4())
    assert rpc(pause,dict(pause_args,p_incident_id=later_incident),auth) == later_incident
    assert rpc(restore,restore_args,auth) == incident
    assert not rpc("check_pilot_pickup_availability",{"p_pincode":city_pin})["city_pickup"]
    assert rpc(restore,dict(restore_args,p_incident_id=later_incident),auth) == later_incident
    assert db.execute(snapshot).fetchall() == original

    hold = str(uuid4())
    db.execute("""INSERT INTO marketplace.pilot_pickup_scopes
      SELECT '462002',journey,city_handoff_id,village_offer_id,enabled,starts_at,ends_at,reviewed_daily_limit
        FROM marketplace.pilot_pickup_scopes WHERE pincode=%s""",(city_pin,))
    assert rpc(pause,dict(pause_args,p_incident_id=hold,p_pincode="462002",p_legal_hold=True),auth) == hold
    assert rpc(restore,dict(restore_args,p_incident_id=hold),auth,expected_status=500)["message"] == "pilot_recovery_incident_blocked"
    assert not rpc("check_pilot_pickup_availability",{"p_pincode":"462002"})["city_pickup"]
    assert rpc("check_pilot_pickup_availability",{"p_pincode":village_pin})["village_supplies"]
    assert db.execute("SELECT count(*) FROM marketplace.pilot_pickup_recoveries").fetchone() == (2,)
    print("PASS: pilot recovery restores only prior capacity; evidence, concurrent and old-incident replay, legal hold and changed scope checked")


def exercise_city_stock_interest(db,rpc,secret,buyer_token,other_token,handoff,city_pin,village_pin,city_slot,city_lot):
    rpc_name = "review_my_city_stock_interest"
    pin_review = "read_my_city_stock_interest_for_pin"
    target = {"p_pincode":city_pin,"p_handoff_id":str(handoff)}
    pin_only = {"p_pincode":city_pin}
    assert rpc(rpc_name,target,expected_status=401)["code"] == "42501"
    assert rpc(pin_review,pin_only,expected_status=401)["code"] == "42501"
    non_buyer = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)',(non_buyer,))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'SUPPORT')",(non_buyer,))
    assert rpc(rpc_name,target,access_token(non_buyer,secret),expected_status=403)["code"] == "42501"
    assert rpc(pin_review,pin_only,access_token(non_buyer,secret),expected_status=403)["code"] == "42501"
    assert rpc(rpc_name,dict(target,p_pincode=village_pin),buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(rpc_name,dict(target,p_handoff_id=str(uuid4())),buyer_token,expected_status=403)["code"] == "42501"
    assert rpc(rpc_name,dict(target,p_pincode="000001"),buyer_token,expected_status=400)["code"] == "22023"

    snapshot = """SELECT (SELECT to_jsonb(lot) FROM marketplace.inventory_lots lot WHERE id=%s),
      (SELECT to_jsonb(slot) FROM marketplace.assisted_pickup_slots slot WHERE id=%s),
      (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(snapshot,(city_lot,city_slot)).fetchone()
    reviewed = rpc(rpc_name,target,buyer_token)
    assert reviewed == {"actor_id":reviewed["actor_id"],"handoff_id":str(handoff),"pincode":city_pin,
        "notice_version":"GRAMSETU-CITY-STOCK-INTEREST-1.0","revision":None,"following":False,"can_follow":True}
    product, = db.execute("""SELECT sku_snapshot->>'product_name'
      FROM marketplace.franchise_reviewed_listing_handoffs WHERE id=%s""",(handoff,)).fetchone()
    assert rpc(pin_review,pin_only,buyer_token) == {
        "actor_id":reviewed["actor_id"],"pincode":city_pin,"choices":[dict(reviewed,product_name=product)]}
    assert rpc(pin_review,{"p_pincode":village_pin},buyer_token)["choices"] == []
    assert rpc(rpc_name,dict(target,p_follow=True),buyer_token,expected_status=400)["code"] == "22023"
    grant = dict(target,p_follow=True,p_notice_version=reviewed["notice_version"],
                 p_expected_actor=reviewed["actor_id"],p_expected_revision=None)
    assert rpc(rpc_name,grant,other_token,expected_status=403)["code"] == "42501"
    # Requests start concurrently. Exactly one initial revision can be recorded.
    barrier = Barrier(2)
    def submit(_):
        barrier.wait(timeout=5)
        return rpc(rpc_name,grant,buyer_token,expected_status=(200,500))
    with ThreadPoolExecutor(max_workers=2) as workers:
        outcomes = list(workers.map(submit,range(2)))
    saved, = [row for row in outcomes if row.get("following")]
    rejected, = [row for row in outcomes if row.get("code")]
    assert rejected["code"] == "55000"
    assert saved["following"] and saved["revision"]
    assert rpc(rpc_name,grant,buyer_token,expected_status=500)["code"] == "55000"
    assert rpc(rpc_name,dict(grant,p_expected_revision=saved["revision"]),buyer_token) == saved
    assert not rpc(rpc_name,target,other_token)["following"]
    assert db.execute("SELECT has_table_privilege('authenticated','marketplace.city_stock_interest_consents','SELECT, INSERT, UPDATE, DELETE')").fetchone() == (False,)

    db.execute("UPDATE marketplace.pilot_pickup_scopes SET enabled=false WHERE pincode=%s AND journey='CITY'",(city_pin,))
    try:
        assert rpc(rpc_name,target,buyer_token) == dict(saved,can_follow=False)
        assert rpc(pin_review,pin_only,buyer_token)["choices"] == [dict(saved,can_follow=False,product_name=product)]
        assert rpc(pin_review,pin_only,other_token)["choices"] == []
        assert rpc(rpc_name,target,other_token,expected_status=403)["code"] == "42501"
        assert rpc(rpc_name,dict(grant,p_expected_revision=saved["revision"]),buyer_token,expected_status=403)["code"] == "42501"
        withdrawn = rpc(rpc_name,dict(grant,p_follow=False,p_expected_revision=saved["revision"]),buyer_token)
        assert not withdrawn["following"] and not withdrawn["can_follow"] and withdrawn["revision"] != saved["revision"]
        assert rpc(rpc_name,target,buyer_token) == withdrawn
        assert rpc(pin_review,pin_only,buyer_token)["choices"] == []
    finally:
        db.execute("UPDATE marketplace.pilot_pickup_scopes SET enabled=true WHERE pincode=%s AND journey='CITY'",(city_pin,))
    assert rpc(rpc_name,target,buyer_token) == dict(withdrawn,can_follow=True)
    assert db.execute("""SELECT consent.consent_state FROM marketplace.city_stock_interest_consents scope
      JOIN marketplace.consent_records consent ON consent.id=scope.consent_id ORDER BY consent.recorded_at""").fetchall() == [
        ("GRANTED",),("WITHDRAWN",)]
    assert db.execute(snapshot,(city_lot,city_slot)).fetchone() == before
    print("PASS: City stock interest binds reviewed buyer, PIN and SKU; stale choices and other buyers are denied; withdrawal never writes stock or commerce")


def exercise_pilot_pickup_availability(db,rpc,secret,customer_token,handoff,city_site,city_slot,city_lot):
    village_offer,village_site = db.execute("""SELECT offer.id,approval.site_location_id
      FROM marketplace.gaon_saathi_checkout_offers offer
      JOIN marketplace.active_gaon_saathi_request_approvals approval ON approval.id=offer.request_approval_id
      JOIN marketplace.gaon_saathi_sandbox_checkout_fees fee ON fee.offer_id=offer.id AND fee.enabled
      JOIN marketplace.service_areas area ON area.id=approval.service_area_id
      WHERE marketplace.lock_gaon_saathi_listed_offer(approval.id,offer.id,1) IS NOT NULL
        AND marketplace.pilot_has_pickup_capacity(approval.site_location_id,statement_timestamp(),least(area.daily_capacity,100))
        AND EXISTS (
          SELECT 1 FROM marketplace.organisation_members member
          JOIN LATERAL marketplace.eligible_gaon_saathi_request_sites(
            approval.lgd_district_code,approval.request_kind,approval.item_code,member.user_id
          ) works ON works.approval_id=approval.id
          WHERE member.organisation_id=approval.organisation_id
        )
      ORDER BY offer.id LIMIT 1""").fetchone()
    db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,statement_timestamp()-interval '5 seconds',statement_timestamp()+interval '6 minutes',4,4)""",(village_site,))
    rpc_name = "check_pilot_pickup_availability"
    def expected(pincode,city=False,village=False):
        result = rpc(rpc_name,{"p_pincode":pincode})
        assert result == {"pincode":pincode,"city_pickup":city,"village_supplies":village,"orders_open":False}, result
    city_pin,village_pin,outside = "456001","456550","462001"
    assert rpc(rpc_name,{"p_pincode":"000001"},expected_status=400)["code"] == "22023"
    expected(city_pin)
    before = db.execute("""SELECT (SELECT count(*) FROM marketplace.orders),
      (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.stock_reservations),
      (SELECT count(*) FROM marketplace.outbox_events)""").fetchone()
    db.execute("""INSERT INTO marketplace.pilot_pickup_scopes
      (pincode,journey,city_handoff_id,village_offer_id,enabled,starts_at,ends_at,reviewed_daily_limit)
      VALUES (%s,'CITY',%s,NULL,true,now()-interval '1 hour',now()+interval '1 hour',100),
             (%s,'VILLAGE',NULL,%s,true,now()-interval '1 hour',now()+interval '1 hour',100)""",
      (city_pin,handoff,village_pin,village_offer))
    expected(city_pin,city=True)
    expected(village_pin,village=True)
    expected(outside)
    db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE id=%s",(city_lot,))
    try:
        expected(city_pin)
    finally:
        db.execute("UPDATE marketplace.inventory_lots SET quantity_available=1 WHERE id=%s",(city_lot,))
    db.execute("UPDATE marketplace.pilot_pickup_scopes SET reviewed_daily_limit=1 WHERE pincode=%s",(city_pin,))
    db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=capacity-1 WHERE id=%s",(city_slot,))
    try:
        expected(city_pin)
        expected(village_pin,village=True)
    finally:
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=capacity WHERE id=%s",(city_slot,))
        db.execute("UPDATE marketplace.pilot_pickup_scopes SET reviewed_daily_limit=100 WHERE pincode=%s",(city_pin,))
    suspended = db.execute("""UPDATE marketplace.assisted_pickup_slots SET slot_status='SUSPENDED'
      WHERE pickup_location_id=%s AND slot_status='OPEN' RETURNING id""",(village_site,)).fetchall()
    try:
        expected(village_pin)
    finally:
        db.execute("UPDATE marketplace.assisted_pickup_slots SET slot_status='OPEN' WHERE id=ANY(%s)",
                   ([slot[0] for slot in suspended],))
    db.execute("UPDATE marketplace.pilot_pickup_scopes SET enabled=false WHERE pincode=%s",(village_pin,))
    try:
        expected(village_pin)
    finally:
        db.execute("UPDATE marketplace.pilot_pickup_scopes SET enabled=true WHERE pincode=%s",(village_pin,))
    exercise_pilot_pickup_recovery(db,rpc,secret,customer_token,city_pin,village_pin)
    assert db.execute("""SELECT (SELECT count(*) FROM marketplace.orders),
      (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.stock_reservations),
      (SELECT count(*) FROM marketplace.outbox_events)""").fetchone() == before
    assert db.execute("SELECT pickup_location_id FROM marketplace.assisted_pickup_slots WHERE id=%s",(city_slot,)).fetchone() == (city_site,)
    print("PASS: anonymous pilot availability respects exact PIN, city stock, daily capacity, village slots and pause without order or payment writes")
    return city_pin,village_pin


def exercise_p0_campaign_calendar(db,rpc,secret,handoff,slot,lot,buyer_token,test_browser):
    operator = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)',(operator,))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'OPERATIONS_ADMIN')",(operator,))
    ops_token = access_token(operator,secret)
    anchor, = db.execute("""INSERT INTO marketplace.franchise_p0_test_offers
        (handoff_id,slot_id,position,title,minimum_quantity,discount_minor,starts_at,ends_at,review_status,campaign_managed)
        VALUES (%s,%s,8,'परीक्षण त्योहार अभियान',1,200,now()-interval '2 hours',now()+interval '2 hours','APPROVED',true)
        RETURNING id""",(handoff,slot)).fetchone()
    ends, = db.execute("""INSERT INTO marketplace.franchise_p0_test_campaigns
        (offer_id,calendar,lot_id,funding_revision,starts_at,ends_at,approved,budget_minor)
        VALUES (%s,'FESTIVAL',%s,1,now()-interval '2 minutes',now()+interval '3 minutes',true,2000)
        RETURNING ends_at""",(anchor,lot)).fetchone()
    for calendar,title,code,start_hour,end_hour,approved in (
        ("WEEKEND","परीक्षण वीकेंड अभियान","P0-VILLAGE-BAG",1,2,True),
        ("MONTHLY","परीक्षण मासिक अभियान","P0-MP-DECOR",-1,1,False),
        ("CLEARANCE","परीक्षण सालाना अभियान","P0-LARGE-WEAVE",-2,-1,True),
    ):
        other, = db.execute("""INSERT INTO marketplace.franchise_p0_test_offers
            (handoff_id,position,title,minimum_quantity,discount_minor,starts_at,ends_at,review_status,campaign_managed)
            SELECT h.id,8,%s,1,200,now()-interval '3 hours',now()+interval '3 hours','APPROVED',true
            FROM marketplace.franchise_reviewed_listing_handoffs h WHERE h.sku_snapshot->>'sku_code'=%s RETURNING id""",
           (title,code)).fetchone()
        db.execute("""INSERT INTO marketplace.franchise_p0_test_campaigns
            (offer_id,calendar,lot_id,funding_revision,starts_at,ends_at,approved,budget_minor)
            SELECT %s,%s,lot.id,1,now()+%s*interval '1 hour',now()+%s*interval '1 hour',%s,2000
            FROM marketplace.inventory_lots lot WHERE lot.lot_code=%s""",
           (other,calendar,start_hour,end_hour,approved,code))
    calendar_rpc = "list_franchise_p0_test_campaigns"
    offer_rpc = "review_my_franchise_p0_offers"
    quote_args = {"p_handoff_id":handoff,"p_slot_id":slot,"p_quantity":1}
    quote = rpc("read_my_reviewed_franchise_pickup",quote_args,buyer_token)
    review_args = dict(quote_args,p_reviewed_quote={k:float(v) if isinstance(v,Decimal) else v for k,v in quote.items()})
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
                       (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    assert rpc(calendar_rpc,{},expected_status=401)["code"] == "42501"
    assert rpc(calendar_rpc,{},buyer_token,expected_status=403)["code"] == "42501"
    def statuses():
        return {entry["calendar"]:(entry["status"],entry["reason"]) for entry in rpc(calendar_rpc,{},ops_token)}
    def available():
        return [item for item in rpc(offer_rpc,review_args,buyer_token)["offers"] if item["id"]==str(anchor)]

    assert statuses() == {"FESTIVAL":("ACTIVE",None),"WEEKEND":("UPCOMING",None),
                          "MONTHLY":("STOPPED","REVIEW"),"CLEARANCE":("ENDED",None)}
    active, = available()
    assert datetime.fromisoformat(active["valid_until"]) == ends
    db.execute("UPDATE marketplace.franchise_p0_test_campaigns SET rehearsal_spent_minor=1850 WHERE offer_id=%s",(anchor,))
    assert not available() and statuses()["FESTIVAL"] == ("STOPPED","BUDGET")
    assert rpc(offer_rpc,dict(review_args,p_selected_offer=active),buyer_token,
               expected_status=500)["message"] == "franchise_p0_offer_changed"
    other_lot, = db.execute("SELECT id FROM marketplace.inventory_lots WHERE lot_code='P0-LARGE-WEAVE'").fetchone()
    db.execute("UPDATE marketplace.franchise_p0_test_campaigns SET rehearsal_spent_minor=0,lot_id=%s WHERE offer_id=%s",
               (other_lot,anchor))
    assert not available() and statuses()["FESTIVAL"] == ("STOPPED","LOT")
    db.execute("UPDATE marketplace.franchise_p0_test_campaigns SET lot_id=%s,funding_revision=2 WHERE offer_id=%s",(lot,anchor))
    assert not available() and statuses()["FESTIVAL"] == ("STOPPED","TERMS")
    db.execute("UPDATE marketplace.franchise_p0_test_campaigns SET funding_revision=1 WHERE offer_id=%s",(anchor,))
    assert available() == [active]
    if test_browser:
        test_browser(ops_token,str(operator))
    revision, = db.execute("UPDATE marketplace.franchise_p0_test_offers SET seller_contribution_minor=100 WHERE id=%s "
                           "RETURNING funding_revision",(anchor,)).fetchone()
    db.execute("UPDATE marketplace.franchise_p0_test_campaigns SET funding_revision=%s WHERE offer_id=%s",(revision,anchor))
    assert not available() and statuses()["FESTIVAL"] == ("STOPPED","FUNDING")
    db.execute("UPDATE marketplace.franchise_p0_test_campaigns SET ends_at=now()-interval '10 seconds' WHERE offer_id=%s",(anchor,))
    assert not available() and statuses()["FESTIVAL"] == ("ENDED",None)
    db.execute("DELETE FROM marketplace.franchise_p0_test_campaigns WHERE offer_id=%s",(anchor,))
    assert not available()
    assert db.execute(counts).fetchone() == before
    print("PASS: campaigns respect reviewed windows, lot, budget and funding revision; stale selection and missing plans fail closed")


def verify_seller_billing_receipts(output):
    expected = [f"SELLER_BILLING {state} {width}"
                for state in ("SELLER_APPROVED","SELLER_REVOKED") for width in (390,1440)]
    if [line for line in output.splitlines() if line.startswith("SELLER_BILLING")] != expected:
        raise ValueError("Incomplete seller billing receipts")


def verify_finance_receipts(output):
    receipts = [line for line in output.splitlines() if line.startswith("OPS_FINANCE_READBACK")]
    if receipts != ["OPS_FINANCE_READBACK 390", "OPS_FINANCE_READBACK 1440"]:
        raise ValueError("Incomplete Ops Finance browser receipts")


def verify_ops_orders_receipts(output):
    receipts = [line for line in output.splitlines() if line.startswith("OPS_ORDERS_READBACK")]
    if receipts != ["OPS_ORDERS_READBACK 390", "OPS_ORDERS_READBACK 1440"]:
        raise ValueError("Incomplete Ops Orders browser receipts")


def exercise_p0_campaign_outcomes(db,rpc,secret,buyer_token,test_browser):
    operator = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)',(operator,))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'OPERATIONS_ADMIN')",(operator,))
    ops_token = access_token(operator,secret)
    checks = (True,True,True,True,True)
    cases = [
        (7,"नई खरीद का लक्ष्य","FESTIVAL","NEW_BUYERS",8,10,checks,"TARGET_MET"),
        (6,"दोबारा खरीद का लक्ष्य","WEEKEND","REPEAT_BUYERS",8,5,checks,"TARGET_BELOW"),
        (5,"सुरक्षित निकासी का लक्ष्य","CLEARANCE","SAFE_UNITS_ROTATED",8,20,(True,True,False,True,False),"SAFETY_BLOCKED"),
        (4,"कोटेशन का लक्ष्य","MONTHLY","SUCCESSFUL_QUOTES",8,12,(True,None,True,True,True),"EVIDENCE_MISSING"),
    ]
    plans = {}
    for position,title,calendar,metric,target,actual,gates,status in cases:
        offer, = db.execute("""INSERT INTO marketplace.franchise_p0_test_offers
            (handoff_id,position,title,minimum_quantity,discount_minor,starts_at,ends_at,review_status,campaign_managed)
            SELECT h.id,%s,%s,1,200,now()-interval '3 hours',now()+interval '3 hours','APPROVED',true
            FROM marketplace.franchise_reviewed_listing_handoffs h WHERE h.sku_snapshot->>'sku_code'='P0-VILLAGE-BAG' RETURNING id""",
           (position,title)).fetchone()
        plans[title] = offer
        db.execute("""INSERT INTO marketplace.franchise_p0_test_campaigns
            (offer_id,calendar,lot_id,funding_revision,starts_at,ends_at,approved,budget_minor)
            SELECT %s,%s,lot.id,1,now()-interval '2 hours',now()-interval '1 hour',true,2000
            FROM marketplace.inventory_lots lot WHERE lot.lot_code='P0-VILLAGE-BAG'""",(offer,calendar))
        db.execute("""INSERT INTO marketplace.test_campaign_outcome_plans
            SELECT c.offer_id,to_jsonb(c)-'rehearsal_spent_minor',%s,%s,c.starts_at-interval '1 hour',c.starts_at,c.ends_at
            FROM marketplace.franchise_p0_test_campaigns c WHERE c.offer_id=%s""",(metric,target,offer))
        db.execute("""INSERT INTO marketplace.test_campaign_outcome_observations
            VALUES (%s,now()-interval '20 minutes',%s,%s,%s,%s,%s,%s)""",(offer,actual,*gates))
    name = "list_ops_test_campaign_outcomes"
    assert rpc(name,{},expected_status=401)["code"] == "42501"
    assert rpc(name,{},buyer_token,expected_status=403)["code"] == "42501"
    before = db.execute("""SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
                       (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events)""").fetchone()
    results = {entry["title"]:entry for entry in rpc(name,{},ops_token)}
    assert len(results) == len(cases)
    for _,title,_,metric,target,actual,_,status in cases:
        entry = results[title]
        assert (entry["metric"],entry["target_count"],entry["actual_count"],entry["status"]) == (metric,target,actual,status)
        assert datetime.fromisoformat(entry["approved_at"]) < datetime.fromisoformat(entry["ends_at"])
    assert results["सुरक्षित निकासी का लक्ष्य"]["failed_checks"] == ["FOOD","SELLER_ACCOUNTING"]
    try:
        with db.transaction():
            db.execute("UPDATE marketplace.test_campaign_outcome_plans SET target_count=1 WHERE offer_id=%s",
                       (plans["दोबारा खरीद का लक्ष्य"],))
    except psycopg.errors.ObjectNotInPrerequisiteState as error:
        assert "test_campaign_outcome_plans_is_append_only" in str(error)
    else:
        raise AssertionError("The approved campaign target could be overwritten")
    if test_browser:
        test_browser(ops_token,str(operator))
    db.execute("UPDATE marketplace.franchise_p0_test_campaigns SET budget_minor=2200 WHERE offer_id=%s",
               (plans["नई खरीद का लक्ष्य"],))
    assert next(entry for entry in rpc(name,{},ops_token) if entry["title"]=="नई खरीद का लक्ष्य")["status"] == "PLAN_CHANGED"
    assert db.execute("""SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
                       (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events)""").fetchone() == before
    print("PASS: campaign outcomes separate metrics, require complete evidence and block safety failures even above target")


def exercise_franchise_p0_boxes(db,rpc,offer_buyer,unenrolled_buyer,test_browser):
    db.execute("""
        INSERT INTO marketplace.franchise_p0_box_candidates
          (pincode,position,handoff_id,independent_brand_reviewed,local_speciality_reviewed,safety_label)
        SELECT '456001',selection.position,h.id,selection.independent,selection.local,selection.warning
        FROM (VALUES ('P0-VILLAGE-BAG',1,true,false,'पैक को सूखा रखें।'),
                     ('P0-MP-DECOR',2,true,true,'नाज़ुक सजावट।'),
                     ('P0-LARGE-WEAVE',3,true,false,'नमी से बचाएँ।')) selection(code,position,independent,local,warning)
        JOIN marketplace.franchise_reviewed_listing_handoffs h ON h.sku_snapshot->>'sku_code'=selection.code
    """)
    db.execute("""INSERT INTO marketplace.franchise_p0_box_candidates(pincode,position,handoff_id,safety_label)
        SELECT '456001',4,city_handoff_id,'स्वतंत्र ब्रांड समीक्षा बाकी।' FROM marketplace.pilot_pickup_scopes
        WHERE pincode='456001' AND journey='CITY'""")
    rpc_name = "list_my_franchise_p0_boxes"
    args = {"p_pincode":"456001","p_quantity":1}
    counts = """SELECT (SELECT count(*) FROM marketplace.orders), (SELECT count(*) FROM marketplace.payments),
                          (SELECT count(*) FROM marketplace.stock_reservations), (SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    assert rpc(rpc_name,args,expected_status=401)["code"] == "42501"
    assert rpc(rpc_name,args,unenrolled_buyer,expected_status=403)["code"] == "42501"
    assert rpc(rpc_name,dict(args,p_quantity=100),offer_buyer,expected_status=400)["code"] == "22023"
    assert rpc(rpc_name,dict(args,p_pincode="462001"),offer_buyer)["boxes"] == []
    assert rpc(rpc_name,dict(args,p_quantity=99),offer_buyer)["boxes"] == []
    boxes = rpc(rpc_name,args,offer_buyer)["boxes"]
    assert [(item["kind"],item["sku_code"],item["total"]) for item in boxes] == [
        ("BUDGET","P0-VILLAGE-BAG",40),("LOCAL","P0-MP-DECOR",60),("EARLY","P0-LARGE-WEAVE",95)]
    assert boxes[0]["allergens"] == ["परीक्षण चेतावनी"] and boxes[0]["pack_size"] == 1
    assert boxes[0]["safety_label"] == "पैक को सूखा रखें।" and boxes[0]["pack_unit"] == "पीस"
    assert all(box["pickup_site"] and box["opens_at"] and box["closes_at"] for box in boxes)
    for box in boxes:
        review, = (option for option in rpc("list_my_reviewed_franchise_pickups",
                   {"p_handoff_id":box["handoff_id"],"p_quantity":1},offer_buyer)
                   if option["pickup_slot_id"] == box["slot_id"])
        assert box["brand_review"] == "INDEPENDENT_REVIEWED"
        assert box["materials"] == "Synthetic non-food sample"
        assert all(box[key] == review[key] for key in ("seller_name","origin_activity","origin_village","origin_district"))
    disabled, = db.execute("""UPDATE marketplace.inventory_lots SET quantity_available=0
      WHERE lot_code='P0-LARGE-WEAVE' RETURNING id""").fetchone()
    try:
        assert [box["kind"] for box in rpc(rpc_name,args,offer_buyer)["boxes"]] == ["BUDGET","LOCAL"]
    finally:
        db.execute("UPDATE marketplace.inventory_lots SET quantity_available=2 WHERE id=%s",(disabled,))
    if test_browser:
        test_browser(boxes[0]["handoff_id"])
    assert db.execute(counts).fetchone() == before
    print("PASS: eligible pickup boxes use verified packs, quantity, exact prices and independent-brand review with no business writes")


def exercise_p0_split_pickup(db,rpc,buyer_id,buyer_token,unrelated_token,seller_token,counter_token,site,test_browser):
    plan,ready,pending = (str(uuid4()) for _ in range(3))
    db.execute("""INSERT INTO marketplace.franchise_p0_split_pickup_plans
      SELECT %s,customer.id FROM marketplace.customer_profiles customer WHERE customer.user_id=%s""",(plan,buyer_id))
    slots = [row[0] for row in db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,now()-interval '12 seconds',now()+interval '4 minutes',2,2),
             (%s,now()+interval '1 minute',now()+interval '6 minutes',2,2) RETURNING id""",(site,site)).fetchall()]
    for pos,part,sku in ((1,ready,"P0-VILLAGE-BAG"),(2,pending,"P0-LARGE-WEAVE")):
        db.execute("""INSERT INTO marketplace.franchise_p0_split_pickup_parts(id,plan_id,position,handoff_id,slot_id,quantity)
          SELECT %s,%s,%s,handoff.id,%s,1 FROM marketplace.franchise_reviewed_listing_handoffs handoff
           WHERE handoff.sku_snapshot->>'sku_code'=%s""",(part,plan,pos,slots[pos-1],sku))
    pending_lot, = db.execute("""UPDATE marketplace.inventory_lots SET quantity_available=0
        WHERE inventory_location_id=%s AND lot_code='P0-LARGE-WEAVE' RETURNING id""",(site,)).fetchone()
    charges, = db.execute("""SELECT handoff.listing_id FROM marketplace.franchise_p0_split_pickup_parts part
        JOIN marketplace.franchise_reviewed_listing_handoffs handoff ON handoff.id=part.handoff_id WHERE part.id=%s""",(ready,)).fetchone()
    read,submit = "read_my_franchise_p0_split_pickup","submit_my_franchise_p0_split_part"
    scope = {"p_plan_id":plan}
    assert rpc(read,scope,expected_status=401)["code"] == "42501"
    assert rpc(read,scope,unrelated_token,expected_status=403)["code"] == "42501"
    before_ready,pending_view = rpc(read,scope,buyer_token)
    assert before_ready["status"] == "READY" and before_ready["quote"]["grand_total"] == 40
    assert pending_view["status"] == "PENDING" and pending_view["estimate"]["total"] == 95
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events),
      (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
    before = db.execute(counts,(slots[1],)).fetchone()
    review = json.loads(json.dumps(before_ready,default=float))
    command = dict(scope,p_part_id=ready,p_reviewed=review,p_confirmed=True)
    assert rpc(submit,command,unrelated_token,expected_status=403)["code"] == "42501"
    assert rpc(submit,dict(command,p_confirmed=False),buyer_token,expected_status=400)["code"] == "22023"
    assert rpc(submit,dict(command,p_part_id=pending),buyer_token,expected_status=500)["message"] == "split_pickup_terms_changed"
    db.execute("UPDATE marketplace.franchise_sandbox_pickup_terms SET pickup_fee=pickup_fee+1 WHERE listing_id=%s",(charges,))
    assert rpc(submit,command,buyer_token,expected_status=500)["message"] == "split_pickup_terms_changed"
    assert rpc(read,scope,buyer_token)[0]["quote"]["grand_total"] == 41
    assert db.execute(counts,(slots[1],)).fetchone() == before
    db.execute("UPDATE marketplace.franchise_sandbox_pickup_terms SET pickup_fee=pickup_fee-1 WHERE listing_id=%s",(charges,))
    if test_browser:
        test_browser(plan)
    order = rpc(submit,command,buyer_token)
    assert rpc(submit,command,buyer_token) == order
    assert rpc(submit,dict(command,p_reviewed={}),buyer_token,expected_status=400)["message"] == "split_pickup_conflicting_confirmation"
    assert rpc(read,scope,buyer_token)[1] == pending_view
    assert db.execute(counts,(slots[1],)).fetchone() == (before[0]+1,before[1],before[2]+1,before[3],before[4])
    targeted = {"p_order_id":order}
    assert rpc("start_my_franchise_sandbox_payment",targeted,buyer_token,expected_status=500)["message"] == "franchise_p0_seller_approval_required"
    assert rpc("decide_franchise_p0_order",dict(targeted,p_decision="ACCEPT"),seller_token) == order
    rpc("start_my_franchise_sandbox_payment",targeted,buyer_token)
    payment,reference,amount,proof = db.execute("""SELECT payment.id,payment.provider_payment_reference,payment.amount,plan.proof_sha256
      FROM marketplace.payments payment JOIN marketplace.order_lines line ON line.order_id=payment.order_id
      JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id
      WHERE payment.order_id=%s""",(order,)).fetchone()
    event,outcome = db.execute("""SELECT payment_event_id,disposition FROM marketplace.record_verified_sandbox_payment_event(
      %s,%s,%s,'CAPTURED',clock_timestamp(),%s,'INR',%s)""",
      (payment,reference,f"p0-split-capture-{order}",int(amount*100),"c"*64)).fetchone()
    assert outcome == "CAPTURE_WITH_ACTIVE_HOLDS"
    db.execute("SELECT * FROM marketplace.post_sandbox_capture_journal(%s)",(event,))
    assert rpc("pack_franchise_sandbox_pickup",targeted,seller_token) == order
    handover = str(uuid4())
    assert rpc("handover_franchise_sandbox_pickup",dict(targeted,p_handover_id=handover,p_proof_sha256=proof),counter_token) == handover
    assert rpc("read_my_franchise_p0_receipt",targeted,buyer_token)["status"] == "DELIVERED"
    assert rpc(read,scope,buyer_token)[1] == pending_view
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(pending_lot,)).fetchone() == (0,)
    print("PASS: one ready pickup portion reaches handover through canonical approval and payment while the other remains pending")


def exercise_franchise_p0(db,rpc,secret,http_port,frontend,handoff,seller,sku,site,approval,seller_token,counter_token,reviewer_token,counter_actor,seller_user):
    check_p0_checkout_schema(db)
    buyer,other = uuid4(),uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s)',(buyer,other))
    buyer_token,other_token = (access_token(user,secret) for user in (buyer,other))
    enrollment = {"p_version":"P0-BUYER-1","p_confirmed":True}
    register = "register_my_franchise_p0_buyer"
    read_buyer = "read_my_franchise_p0_buyer"
    submit = "submit_my_franchise_p0_pickup"
    decide = "decide_franchise_p0_order"
    receipt = "read_my_franchise_p0_receipt"
    assert rpc(read_buyer,{},buyer_token) is None
    assert rpc(register,dict(enrollment,p_confirmed=False),buyer_token,expected_status=400)["code"] == "22023"
    other_registration = rpc(register,enrollment,other_token)
    assert other_registration["owner_id"] == str(other)

    # Existing disposable fixtures share this site. Give the P0 test one known last unit.
    db.execute("""UPDATE marketplace.inventory_lots SET quantity_available=0
      WHERE organisation_id=%s AND product_sku_id=%s AND inventory_location_id=%s AND lot_status='AVAILABLE'""",(seller,sku,site))
    lot, = db.execute("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,expires_on,lot_status)
      VALUES (%s,%s,%s,'P0-EXACT-LAST-UNIT',1,1,current_date+2,'AVAILABLE') RETURNING id""",(seller,sku,site)).fetchone()
    slots = [str(db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '7 minutes',3,3)
      RETURNING id""",(site,)).fetchone()[0]) for _ in range(2)]
    catalogue = rpc("list_franchise_p0_catalogue",{})
    assert {item["division"] for item in catalogue} == {"village-origin","local-food","arts-crafts"}
    assert all((item["unit_price"] or 0)>0 and item["pickup_site"] and item["net_quantity"]>0 for item in catalogue), catalogue
    assert len({item["sku_code"] for item in catalogue}) == 3
    primary = next(item for item in catalogue if item["handoff_id"] == handoff)
    alternative, = primary["variants"]
    assert alternative["sku_code"] == "P0-LARGE-WEAVE" and alternative["unit_price"]>primary["unit_price"]
    assert alternative["safety_label"] == "बड़े पैक को नमी से बचाएँ।" and primary["safety_label"] == "सूखा रखें।"
    args = {"p_handoff_id":handoff,"p_quantity":1}
    pack = rpc("read_franchise_p0_pack",{"p_handoff_id":handoff},buyer_token)
    def command(token,slot):
        selected = rpc("read_my_reviewed_franchise_pickup",dict(args,p_slot_id=slot),token)
        return {"p_handoff_id":handoff,"p_request_id":str(uuid4()),"p_pickup_approval_id":str(approval),
                "p_reviewed_quote":{k:float(v) if isinstance(v,Decimal) else v for k,v in selected.items()},
                "p_reviewed_pack":{k:float(v) if isinstance(v,Decimal) else v for k,v in pack.items()},"p_confirmed":True}

    def browser_pass(phase,**data):
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_P0_CITY_FIXTURE=json.dumps(dict(phase=phase,buyerId=str(buyer),buyerToken=buyer_token,
                    sellerToken=seller_token,counterToken=counter_token,handoff=handoff,slot=slots[0],**data)))
        env.pop("PGRST_JWT_SECRET",None)
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/franchise-p0-restore.cjs"
        if phase == "offer-hub":
            child = subprocess.run(["node",str(script)],env=env,check=True,timeout=90,
                                   stdout=subprocess.PIPE,text=True)
            verify_overview_receipts(child.stdout,"CUSTOMER_OVERVIEW_OFFERS",[390,1440])
            return
        if phase == "offer-funding":
            child = subprocess.run(["node",str(script)],env=env,check=True,timeout=90,
                                   stdout=subprocess.PIPE,text=True)
            verify_seller_billing_receipts(child.stdout)
            verify_finance_receipts(child.stdout)
            print("PASS seller billing 390/1440 approval and revocation readbacks")
            print("PASS Ops Finance funding readback and buyer denial at 390 and 1440")
            return
        if phase == "campaign-outcomes":
            child = subprocess.run(["node",str(script)],env=env,check=True,timeout=90,
                                   stdout=subprocess.PIPE,text=True)
            verify_ops_orders_receipts(child.stdout)
            print("PASS original Ops Orders 390/1440 native campaign outcomes, reload and buyer denial")
            return
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)

    city_pin,village_pin = exercise_pilot_pickup_availability(db,rpc,secret,other_token,handoff,site,slots[0],lot)
    if frontend:
        browser_pass("pilot-availability")
    exercise_franchise_p0_boxes(db,rpc,other_token,buyer_token,
        (lambda box: browser_pass("suggested-boxes",offerToken=other_token,box=box,boxBuyerId=str(other))) if frontend else None)

    applicants = {role:uuid4() for role in ("SELLER","FRANCHISE","DISTRIBUTOR")}
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s)',tuple(applicants.values()))
    application_tokens = {role:access_token(actor,secret) for role,actor in applicants.items()}
    read_application = "read_my_franchise_p0_intake"
    apply = "submit_my_franchise_p0_intake"
    if frontend:
        browser_pass("applications",applicants={role:{"id":str(actor),"token":application_tokens[role]}
                    for role,actor in applicants.items()})
    else:
        for role,token in application_tokens.items():
            rpc(apply,{"p_role":role,"p_request_id":str(uuid4()),"p_confirmed":True},token)
    for role,token in application_tokens.items():
        record = rpc(read_application,{"p_role":role},token)
        assert record["owner_id"] == str(applicants[role]) and record["status"] == "SUBMITTED"
        assert rpc(read_application,{"p_role":role},other_token) is None
        assert rpc(apply,{"p_role":role,"p_request_id":str(uuid4()),"p_confirmed":True},token) == record
    assert db.execute("""SELECT count(*) FROM marketplace.organisation_members WHERE user_id=ANY(%s)""",
                      (list(applicants.values()),)).fetchone() == (0,)
    assert db.execute("""SELECT count(*) FROM marketplace.platform_roles WHERE user_id=ANY(%s)""",
                      (list(applicants.values()),)).fetchone() == (0,)
    seller_document = rpc(read_application,{"p_role":"SELLER"},application_tokens["SELLER"])
    agreement = {"p_intake_id":seller_document["intake_id"],"p_version":"P0-SELLER-1","p_confirmed":True}
    assert rpc("accept_my_franchise_p0_seller_agreement",agreement,other_token,expected_status=403)["code"] == "42501"
    assert rpc("accept_my_franchise_p0_seller_agreement",agreement,application_tokens["SELLER"])["agreement_accepted_at"]

    assert rpc("list_franchise_p0_intake_queue",{},other_token,expected_status=403)["code"] == "42501"
    assert rpc("start_franchise_p0_intake_review",{"p_intake_id":seller_document["intake_id"],
        "p_request_id":str(uuid4())},application_tokens["SELLER"],expected_status=403)["code"] == "42501"
    reviewed_roles = {entry["role"] for entry in rpc("list_franchise_p0_intake_queue",{},reviewer_token)}
    assert reviewed_roles == set(applicants)
    if frontend:
        browser_pass("admin",reviewerToken=reviewer_token,intake=seller_document["intake_id"])

    # Independent synthetic seller activation from actual browser entry points.
    ops_actor = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)',(ops_actor,))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'OPERATIONS_ADMIN')",(ops_actor,))
    ops_token = access_token(ops_actor,secret)
    intake_id = seller_document["intake_id"]
    review_rpc = "review_city_p0_test_seller"
    seller_approval = {"p_intake_id":intake_id,"p_request_id":str(uuid4()),"p_action":"APPROVE","p_confirmed":True}
    admit_rpc = "admit_city_p0_test_seller"
    admission = {"p_intake_id":intake_id,"p_request_id":str(uuid4()),"p_confirmed":True}
    assert rpc(admit_rpc,admission,other_token,expected_status=403)["message"] == "city_seller_admission_operations_required"
    assert rpc(review_rpc,seller_approval,ops_token,expected_status=403)["message"] == "city_seller_admission_verifier_required"
    assert rpc(admit_rpc,admission,ops_token,expected_status=500)["message"] == "city_seller_admission_review_required"
    if frontend:
        # The reviewer has both role flags, but cannot grant the admission after own review.
        reviewer_actor, = db.execute("""SELECT actor_user_id FROM marketplace.registration_review_events
          WHERE registration_intake_id=%s AND event_type='STARTED_REVIEW'""",(intake_id,)).fetchone()
        browser_pass("seller-admission",reviewerToken=reviewer_token,reviewerId=str(reviewer_actor),
          operationsToken=ops_token,operationsId=str(ops_actor),intake=intake_id,
          sellerApplicant={"id":str(applicants["SELLER"]),"token":application_tokens["SELLER"]},
          otherToken=other_token,otherId=str(other))
    else:
        rpc("start_franchise_p0_intake_review",{"p_intake_id":intake_id,"p_request_id":str(uuid4())},reviewer_token)
        assert rpc(review_rpc,dict(seller_approval,p_confirmed=False),reviewer_token,expected_status=400)["message"] == "city_seller_review_confirmation_required"
        rpc(review_rpc,seller_approval,reviewer_token)
        assert rpc(admit_rpc,admission,reviewer_token,expected_status=403)["message"] == "city_seller_admission_independent_review_required"
        first = rpc(admit_rpc,admission,ops_token)
        assert rpc(admit_rpc,admission,ops_token) == dict(first,replayed=True)
        assert rpc("read_my_city_p0_seller_admission",{},other_token) is None
        assert rpc("read_my_city_p0_seller_admission",{},application_tokens["SELLER"])["seller_status"] == "VERIFIED"
        rpc(review_rpc,dict(seller_approval,p_request_id=str(uuid4()),p_action="REJECT"),reviewer_token)
    suspended = rpc("read_my_city_p0_seller_admission",{},application_tokens["SELLER"])
    assert suspended["seller_status"] == suspended["organisation_status"] == suspended["membership_status"] == "SUSPENDED"
    assert suspended["intake_status"] == "REJECTED" and suspended["synthetic_only"]
    assert rpc("read_my_city_p0_seller_admission",{},other_token) is None
    assert db.execute("SELECT count(*) FROM marketplace.city_p0_seller_admissions WHERE intake_id=%s",(intake_id,)).fetchone() == (1,)
    assert db.execute("SELECT count(*) FROM marketplace.seller_listings WHERE organisation_id=%s",(suspended["organisation_id"],)).fetchone() == (0,)
    assert db.execute("SELECT count(*) FROM marketplace.inventory_lots WHERE organisation_id=%s",(suspended["organisation_id"],)).fetchone() == (0,)
    print("PASS: City reviewer, separate operations admission and suspended seller card share the real synthetic DB")
    exercise_city_p0_draft_site_browser(db,rpc,secret,http_port,frontend,access_token)

    exercise_franchise_p0_offer_review(db,rpc,handoff,slots[0],other_token,buyer_token)
    exercise_p0_offer_funding(db,rpc,secret,handoff,slots[0],seller_token,other_token,
        (lambda offer,token,actor: browser_pass("offer-funding",fundingOffer=offer,financeToken=token,financeId=actor,sellerUserId=str(seller_user))) if frontend else None)
    def offer_hub_browser():
        browser_pass("offer-hub",offerToken=other_token,offerBuyerId=str(other))
    exercise_franchise_p0_offer_hub(db,rpc,lot,slots[0],other_token,buyer_token,offer_hub_browser if frontend else None)
    exercise_p0_campaign_calendar(db,rpc,secret,handoff,slots[0],lot,other_token,
        (lambda token,actor: browser_pass("campaign-calendar",opsToken=token,opsId=actor)) if frontend else None)
    exercise_p0_campaign_outcomes(db,rpc,secret,other_token,
        (lambda token,actor: browser_pass("campaign-outcomes",opsToken=token,opsId=actor)) if frontend else None)

    if frontend:
        slot_options = rpc("list_my_reviewed_franchise_pickups",args,other_token)
        slot_index = next(i for i,choice in enumerate(slot_options) if choice["pickup_slot_id"] == slots[0])
        browser_pass("checkout",slotIndex=slot_index,productName=primary["product_name"],variant=alternative["handoff_id"])
        order,request = db.execute("""SELECT p0.order_id,submission.request_id FROM marketplace.franchise_p0_orders p0
          JOIN marketplace.franchise_sandbox_pickup_submissions submission ON submission.order_id=p0.order_id
          JOIN marketplace.customer_profiles buyer ON buyer.id=submission.customer_profile_id WHERE buyer.user_id=%s""",
          (buyer,)).fetchone()
        order,request = str(order),str(request)
    else:
        rpc(register,enrollment,buyer_token)
        command_a = command(buyer_token,slots[0])
        order,request = rpc(submit,command_a,buyer_token),command_a["p_request_id"]
    assert rpc(register,enrollment,buyer_token) == rpc(read_buyer,{},buyer_token)
    assert rpc(read_buyer,{},buyer_token)["owner_id"] == str(buyer)
    exercise_city_stock_interest(db,rpc,secret,buyer_token,other_token,handoff,city_pin,village_pin,slots[0],lot)
    if frontend:
        browser_pass("stock-interest",pin=city_pin,productName=primary["product_name"],otherToken=other_token)
    exercise_private_pickup_notice(rpc,buyer,buyer_token,other_token,reviewer_token)
    if frontend:
        browser_pass("notice-privacy",noticeToken=buyer_token,nextNoticeToken=other_token)
    privacy_operator = exercise_customer_data_requests(db,rpc,secret,other_token,reviewer_token)
    if frontend:
        browser_pass("data-requests",nextCustomerToken=other_token,privacyOperatorToken=privacy_operator)
    scope = {"p_order_id":order}
    assert rpc("start_my_franchise_sandbox_payment",scope,buyer_token,expected_status=500)["message"] == "franchise_p0_seller_approval_required"
    assert rpc(receipt,scope,buyer_token) is None
    assert rpc(decide,dict(scope,p_decision="ACCEPT"),other_token,expected_status=403)["code"] == "42501"
    assert rpc(decide,dict(scope,p_decision="CANCEL"),other_token,expected_status=403)["code"] == "42501"

    # Release the first test hold via the actual seller decline, then race for the last unit.
    if frontend:
        browser_pass("decline",order=order)
    assert rpc(decide,dict(scope,p_decision="DECLINE"),seller_token) == order
    assert rpc(decide,dict(scope,p_decision="DECLINE"),seller_token) == order
    quote_before, = db.execute("""SELECT reviewed_quote FROM marketplace.franchise_sandbox_pickup_submissions
      WHERE request_id=%s AND order_id=%s""",(request,order)).fetchone()
    first_replay = {"p_handoff_id":handoff,"p_request_id":request,"p_pickup_approval_id":str(approval),
                    "p_reviewed_quote":quote_before,"p_reviewed_pack":{**pack,"net_quantity":float(pack["net_quantity"])},"p_confirmed":True}
    assert rpc(submit,first_replay,buyer_token) == order
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone() == (1,)
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slots[0],)).fetchone() == (3,)
    command_a,command_b = command(buyer_token,slots[0]),command(other_token,slots[1])
    barrier = Barrier(2)
    def competing_call(command,token):
        barrier.wait(timeout=5)
        return rpc(submit,command,token,expected_status=(200,500))
    with ThreadPoolExecutor(max_workers=2) as pool:
        first,second = pool.submit(competing_call,command_a,buyer_token),pool.submit(competing_call,command_b,other_token)
        results = [first.result(timeout=15),second.result(timeout=15)]
    winner, = (i for i,result in enumerate(results) if isinstance(result,str))
    loser = 1-winner
    assert results[loser]["code"] == "55000"
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone() == (0,)
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slots[loser],)).fetchone() == (3,)
    winner_token = (buyer_token,other_token)[winner]
    cancel = {"p_order_id":results[winner],"p_decision":"CANCEL"}
    if frontend:
        browser_pass("cancel",order=results[winner],cancelToken=winner_token,cancelActor=str((buyer,other)[winner]))
    assert rpc(decide,cancel,winner_token) == results[winner]
    assert rpc(decide,cancel,winner_token) == results[winner]
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone() == (1,)

    final = command(buyer_token,slots[0])
    assert rpc(submit,dict(final,p_reviewed_pack=dict(final["p_reviewed_pack"],net_quantity=1)),buyer_token,
               expected_status=500)["message"] == "franchise_p0_pack_changed"
    complete_order = rpc(submit,final,buyer_token)
    if frontend:
        browser_pass("accept",order=complete_order)
    else:
        assert rpc(decide,{"p_order_id":complete_order,"p_decision":"ACCEPT"},seller_token) == complete_order
        rpc("start_my_franchise_sandbox_payment",{"p_order_id":complete_order},buyer_token)
    assert rpc(decide,{"p_order_id":complete_order,"p_decision":"ACCEPT"},seller_token) == complete_order
    assert rpc(decide,{"p_order_id":complete_order,"p_decision":"CANCEL"},buyer_token,
               expected_status=500)["message"] == "franchise_p0_order_state_changed"
    payment,reference,amount,proof = db.execute("""SELECT payment.id,payment.provider_payment_reference,payment.amount,plan.proof_sha256
      FROM marketplace.payments payment JOIN marketplace.order_lines line ON line.order_id=payment.order_id
      JOIN marketplace.stock_reservations hold ON hold.order_line_id=line.id
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=hold.id
      WHERE payment.order_id=%s""",(complete_order,)).fetchone()
    event,outcome = db.execute("""SELECT payment_event_id,disposition FROM marketplace.record_verified_sandbox_payment_event(
      %s,%s,%s,'CAPTURED',clock_timestamp(),%s,'INR',%s)""",
      (payment,reference,f"p0-city-capture-{complete_order}",int(amount*100),"e"*64)).fetchone()
    assert outcome == "CAPTURE_WITH_ACTIVE_HOLDS"
    db.execute("SELECT * FROM marketplace.post_sandbox_capture_journal(%s)",(event,))
    if frontend:
        browser_pass("handover",order=complete_order,pickupProof=proof)
    else:
        ref = {"p_order_id":complete_order}
        assert rpc("pack_franchise_sandbox_pickup",ref,seller_token) == complete_order
        handover = str(uuid4())
        assert rpc("handover_franchise_sandbox_pickup",dict(ref,p_handover_id=handover,p_proof_sha256=proof),counter_token) == handover

    ref = {"p_order_id":complete_order}
    proof_row = rpc(receipt,ref,buyer_token)
    assert proof_row["status"] == "DELIVERED" and proof_row["pack"] == pack
    assert proof_row["grand_total"] == amount and "proof_sha256" not in proof_row and "operator_user_id" not in proof_row
    assert rpc(receipt,ref,other_token) is None
    assert rpc(receipt,ref,counter_token) is None
    if frontend:
        counter_read = {"p_order_id": complete_order, "p_workspace": "COUNTER"}
        name = "read_franchise_sandbox_pickup_work"
        before = rpc(name, counter_read, counter_token)
        assert before["order_id"] == complete_order and before["status"] == "DELIVERED" and before["can_handover"] is False
        denied = rpc(name, counter_read, other_token, expected_status=403)
        assert denied["code"] == "42501" and denied["message"] == "franchise_sandbox_counter_required"
        browser_pass("counter-readback", order=complete_order, counterId=str(counter_actor))
        assert rpc(name, counter_read, counter_token) == before and rpc(receipt, ref, buyer_token) == proof_row
        browser_pass("pickup-ratings",order=complete_order,otherBuyerToken=other_token)
        saved = rpc("list_my_verified_pickup_ratings",ref,buyer_token)
        assert [(row["aspect"],row["score"]) for row in saved] == [("PICKUP_SERVICE",5),("PRODUCT",1)]
    exercise_p0_split_pickup(db,rpc,other,other_token,buyer_token,seller_token,counter_token,site,
        (lambda split: browser_pass("split-pickup",splitPlan=split,splitToken=other_token)) if frontend else None)
    print("PASS: P0 new buyer terms, seller approval, one-unit race, decline/cancel restoration, and owner-only city receipt")
    print(f"P0 disposable evidence: handed-over order {complete_order}; declined order {order}; cancelled order {results[winner]}")




def exercise_franchise_centre_replacement(db, rpc, secret, fixture):
    order_id,approval,listing,lot,alternative,buyer,unrelated_actor,counts = fixture
    buyer_token,unrelated = (access_token(actor,secret) for actor in (buyer,unrelated_actor))
    scope = {"p_order_id":order_id}
    orders = "list_my_franchise_sandbox_pickup_orders"
    buyer_orders = rpc(orders, {}, buyer_token)
    compare = "list_my_franchise_alternate_pickup_quotes"
    assert rpc(compare, scope, expected_status=401)["code"] == "42501"
    assert rpc(compare, scope, unrelated, expected_status=403)["code"] == "42501"
    comparison = rpc(compare, scope, buyer_token)
    assert comparison["options"] == []
    assert comparison["current"]["slot_id"] == str(alternative)
    original = db.execute(counts, (lot, alternative)).fetchone()
    site, = db.execute("""INSERT INTO marketplace.inventory_locations
      (organisation_id,location_name,district,location_status)
      SELECT site.organisation_id,'Synthetic alternate city counter',site.district,'ACTIVE'
        FROM marketplace.partner_pickup_site_approvals pickup
        JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
       WHERE pickup.id=%s RETURNING id""", (approval,)).fetchone()
    alternate_approval, = db.execute("""INSERT INTO marketplace.partner_pickup_site_approvals
      (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
      SELECT seller_organisation_id,product_sku_id,%s,pickup_partner_id,'VERIFIED'
        FROM marketplace.partner_pickup_site_approvals WHERE id=%s RETURNING id""", (site,approval)).fetchone()
    alternate_slot, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,clock_timestamp()-interval '2 seconds',clock_timestamp()+interval '4 minutes',1,1)
      RETURNING id""", (site,)).fetchone()
    alternate_lot, = db.execute("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status,expires_on)
      SELECT organisation_id,product_sku_id,%s,'FRANCHISE-ALT-QUOTE',2,2,'AVAILABLE',expires_on
        FROM marketplace.inventory_lots WHERE id=%s RETURNING id""", (site,lot)).fetchone()
    retained = False
    try:
        db.execute("""INSERT INTO marketplace.franchise_sandbox_pickup_terms
          (listing_id,pickup_approval_id,pickup_fee,tax_total,enabled)
          SELECT listing_id,%s,pickup_fee+3,tax_total,true FROM marketplace.franchise_sandbox_pickup_terms
           WHERE listing_id=%s AND pickup_approval_id=%s""", (alternate_approval,listing,approval))
        assert rpc(compare, scope, buyer_token) == comparison
        db.execute("""INSERT INTO marketplace.franchise_sandbox_pickup_counter_assignments
          (pickup_approval_id,organisation_member_id)
          SELECT %s,organisation_member_id FROM marketplace.franchise_sandbox_pickup_counter_assignments
           WHERE pickup_approval_id=%s""", (alternate_approval,approval))
        result = rpc(compare, scope, buyer_token)
        assert result["current"] == comparison["current"]
        other, = result["options"]
        assert other["site"] == "Synthetic alternate city counter"
        assert other["pickup_fee"] == result["current"]["pickup_fee"] + 3
        assert other["total"] == result["current"]["total"] + 3
        alternate_snapshot = db.execute(counts, (alternate_lot, alternate_slot)).fetchone()
        assert alternate_snapshot[-2:] == (2,1)
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s", (alternate_slot,))
        assert rpc(compare, scope, buyer_token) == comparison
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=1 WHERE id=%s", (alternate_slot,))
        db.execute("UPDATE marketplace.inventory_lots SET quantity_available='NaN' WHERE id=%s", (alternate_lot,))
        assert rpc(compare, scope, buyer_token) == comparison
        db.execute("UPDATE marketplace.inventory_lots SET quantity_available=2 WHERE id=%s", (alternate_lot,))
        assert rpc(compare, scope, buyer_token) == result
        assert db.execute(counts, (alternate_lot, alternate_slot)).fetchone() == alternate_snapshot
        assert db.execute(counts, (lot, alternative)).fetchone() == original
        assert rpc(orders, {}, buyer_token) == buyer_orders

        replace = "replace_my_franchise_pickup_centre"
        request = {**scope, "p_request_id":str(uuid4()), "p_confirmed":True,
                   "p_reviewed_current":json.loads(json.dumps(result["current"], default=float)),
                   "p_reviewed_option":json.loads(json.dumps(other, default=float))}
        assert rpc(replace, request, expected_status=401)["code"] == "42501"
        assert rpc(replace, request, unrelated, expected_status=403)["code"] == "42501"
        assert rpc(replace, dict(request,p_confirmed=False), buyer_token, expected_status=400)["code"] == "22023"
        db.execute("UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s", (order_id,))
        try:
            assert rpc(compare, scope, buyer_token) is None
            assert rpc(replace,request,buyer_token,expected_status=500)["message"] == "franchise_sandbox_order_state_changed"
        finally:
            db.execute("UPDATE marketplace.orders SET order_status='ORDER_CREATED' WHERE id=%s", (order_id,))

        db.execute("UPDATE marketplace.franchise_sandbox_pickup_terms SET pickup_fee=pickup_fee+1 WHERE pickup_approval_id=%s",
                   (alternate_approval,))
        assert rpc(replace, request, buyer_token, expected_status=500)["message"] == "franchise_pickup_option_changed"
        db.execute("UPDATE marketplace.franchise_sandbox_pickup_terms SET pickup_fee=pickup_fee-1 WHERE pickup_approval_id=%s",
                   (alternate_approval,))
        db.execute("""CREATE FUNCTION marketplace.synthetic_replacement_reject() RETURNS trigger
          LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic_replacement_rollback' USING ERRCODE='55000'; END $$""")
        db.execute("""CREATE TRIGGER synthetic_replacement_reject BEFORE INSERT
          ON marketplace.franchise_pickup_centre_changes FOR EACH ROW
          EXECUTE FUNCTION marketplace.synthetic_replacement_reject()""")
        try:
            assert rpc(replace,request,buyer_token,expected_status=500)["message"] == "synthetic_replacement_rollback"
        finally:
            db.execute("DROP TRIGGER synthetic_replacement_reject ON marketplace.franchise_pickup_centre_changes")
            db.execute("DROP FUNCTION marketplace.synthetic_replacement_reject()")
        assert db.execute(counts, (lot, alternative)).fetchone() == original
        assert db.execute(counts, (alternate_lot, alternate_slot)).fetchone() == alternate_snapshot
        assert rpc(orders, {}, buyer_token) == buyer_orders

        start = Barrier(2)
        def confirm():
            start.wait(timeout=5)
            return rpc(replace,request,buyer_token)
        with ThreadPoolExecutor(max_workers=2) as workers:
            pending = [workers.submit(confirm) for _ in range(2)]
            replacement, replay = [job.result(timeout=15) for job in pending]
        retained = True
        assert replay == replacement and replacement != order_id
        assert rpc(replace,dict(request,p_reviewed_current={}),buyer_token,expected_status=400)["code"] == "22023"
        assert rpc("start_my_franchise_sandbox_payment", scope, buyer_token,
                   expected_status=500)["message"] == "franchise_sandbox_order_state_changed"
        assert rpc(compare, scope, buyer_token) is None
        assert db.execute(counts, (lot, alternative)).fetchone() == (
            original[0]+1,original[1],original[2],original[3]+1,original[4]+1)
        assert db.execute(counts, (alternate_lot, alternate_slot)).fetchone() == (
            alternate_snapshot[0]+1,alternate_snapshot[1],alternate_snapshot[2],1,0)
        link = db.execute("""SELECT old.order_status,new.order_status,old_assign.assignment_status,
            new_assign.assignment_status,old_stock.released_at IS NOT NULL,
            new_stock.held_until<=old_stock.held_until,
            new_plan.proof_expires_at<=old_plan.proof_expires_at,new.grand_total
          FROM marketplace.franchise_pickup_centre_changes change
          JOIN marketplace.orders old ON old.id=change.original_order_id
          JOIN marketplace.orders new ON new.id=change.replacement_order_id
          JOIN marketplace.order_lines old_line ON old_line.order_id=old.id
          JOIN marketplace.order_lines new_line ON new_line.order_id=new.id
          JOIN marketplace.stock_reservations old_stock ON old_stock.order_line_id=old_line.id
          JOIN marketplace.stock_reservations new_stock ON new_stock.order_line_id=new_line.id
          JOIN marketplace.assisted_pickup_plans old_plan ON old_plan.stock_reservation_id=old_stock.id
          JOIN marketplace.assisted_pickup_plans new_plan ON new_plan.stock_reservation_id=new_stock.id
          JOIN marketplace.partner_assignments old_assign ON old_assign.id=old_plan.pickup_assignment_id
          JOIN marketplace.partner_assignments new_assign ON new_assign.id=new_plan.pickup_assignment_id
         WHERE old.id=%s AND new.id=%s""", (order_id,replacement)).fetchone()
        assert link == ("CANCELLED","ORDER_CREATED","CANCELLED","ACCEPTED",True,True,True,other["total"])
        refreshed = rpc(orders, {}, buyer_token)
        assert not any(row["order_id"] == order_id for row in refreshed)
        moved, = (row for row in refreshed if row["order_id"] == replacement)
        assert moved["can_start_payment"] and moved["previous_order_id"] == order_id and moved["pickup_site"] == other["site"]

        finance, operations = db.execute("""SELECT
          (SELECT user_id FROM marketplace.platform_roles WHERE platform_role='FINANCE' AND revoked_at IS NULL LIMIT 1),
          (SELECT user_id FROM marketplace.platform_roles WHERE platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL LIMIT 1)
        """).fetchone()
        finance_rows = rpc("list_sandbox_pickup_finance_review", {"p_direction":"CITY_FRANCHISE"}, access_token(finance,secret))
        assert order_id not in {item["order_id"] for item in finance_rows}
        assert replacement in {item["order_id"] for item in finance_rows}
        health = rpc("read_sandbox_pickup_operations_health", {}, access_token(operations,secret))
        city, = (item for item in health["directions"] if item["direction"] == "CITY_FRANCHISE")
        assert city["submitted_orders"] == len(finance_rows) == 2

        race_slot, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
          (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
          VALUES (%s,clock_timestamp()-interval '2 seconds',clock_timestamp()+interval '4 minutes',1,1)
          RETURNING id""", (site,)).fetchone()
        fresh_quote = rpc("read_my_franchise_sandbox_pickup_quote", {
            "p_listing_id":str(listing), "p_pickup_approval_id":str(approval),
            "p_slot_id":str(alternative), "p_quantity":1
        }, buyer_token)
        race_order = rpc("submit_my_franchise_sandbox_pickup", {
            "p_request_id":str(uuid4()),"p_pickup_approval_id":str(approval),
            "p_reviewed_quote":json.loads(json.dumps(fresh_quote,default=float)), "p_confirmed":True
        }, buyer_token)
        race_scope = {"p_order_id":race_order}
        race_comparison = rpc(compare,race_scope,buyer_token)
        race_option, = race_comparison["options"]
        assert race_option["quote"]["pickup_slot_id"] == str(race_slot)
        race_request = {**race_scope,"p_request_id":str(uuid4()),"p_confirmed":True,
                        "p_reviewed_current":json.loads(json.dumps(race_comparison["current"],default=float)),
                        "p_reviewed_option":json.loads(json.dumps(race_option,default=float))}
        barrier = Barrier(2)
        def compete(name, payload):
            barrier.wait(timeout=5)
            return rpc(name,payload,buyer_token,expected_status=(200,500))
        with ThreadPoolExecutor(max_workers=2) as workers:
            change = workers.submit(compete,replace,race_request)
            pay = workers.submit(compete,"start_my_franchise_sandbox_payment",race_scope)
            changed, paid = change.result(timeout=15), pay.result(timeout=15)
        state, payments = db.execute("""SELECT o.order_status,
          (SELECT count(*) FROM marketplace.payments WHERE order_id=o.id)
          FROM marketplace.orders o WHERE o.id=%s""", (race_order,)).fetchone()
        if isinstance(changed,str):
            assert paid["message"] == "franchise_sandbox_order_state_changed"
            assert (state,payments) == ("CANCELLED",0)
        else:
            assert isinstance(paid,str) and changed["message"] == "franchise_sandbox_order_state_changed"
            assert (state,payments) == ("PAYMENT_PENDING",1)

    finally:
        if not retained:
            db.execute("DELETE FROM marketplace.franchise_sandbox_pickup_counter_assignments WHERE pickup_approval_id=%s",
                       (alternate_approval,))
            db.execute("DELETE FROM marketplace.franchise_sandbox_pickup_terms WHERE pickup_approval_id=%s",
                       (alternate_approval,))
            db.execute("DELETE FROM marketplace.assisted_pickup_slots WHERE id=%s", (alternate_slot,))
            db.execute("DELETE FROM marketplace.inventory_lots WHERE id=%s", (alternate_lot,))
            db.execute("DELETE FROM marketplace.partner_pickup_site_approvals WHERE id=%s", (alternate_approval,))
            db.execute("DELETE FROM marketplace.inventory_locations WHERE id=%s", (site,))
    print("PASS: restored PostgREST cross-centre booking checks consent, fresh terms, late rollback, concurrent replay, payment race and superseded-order exclusion")


def exercise_institutional_research_drafts(db, rpc, read, secret):
    operator, other_operator, buyer = (uuid4() for _ in range(3))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s)', (operator, other_operator, buyer))
    db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
                  VALUES (%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""", (operator, other_operator))
    owner_token, other_token, buyer_token = (access_token(actor, secret) for actor in (operator, other_operator, buyer))
    save = "save_my_institutional_research_draft"
    listing = "list_my_institutional_research_drafts"
    source = "https://institutions.example/notices/school-supplies"
    draft = {"p_id":str(uuid4()),"p_source_url":source,"p_observed_on":"2020-04-15","p_reason":"PROCUREMENT_NOTICE"}
    counts = """SELECT (SELECT count(*) FROM marketplace.wholesale_rfqs),
                       (SELECT count(*) FROM marketplace.wholesale_rfq_invitations),
                       (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.stock_reservations),
                       (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    assert rpc(listing, {}, expected_status=401)["code"] == "42501"
    assert rpc(save, draft, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(listing, {}, buyer_token, expected_status=403)["code"] == "42501"
    assert read("institutional_research_drafts?select=id", owner_token, expected_status=403)["code"] == "42501"
    for invalid in (dict(draft,p_source_url="https://institute.gov.in/real"),
                    dict(draft,p_source_url=source+"?recipient=contact"),
                    dict(draft,p_observed_on="2999-02-28"),dict(draft,p_reason="SEND_MESSAGE")):
        assert rpc(save, invalid, owner_token, expected_status=400)["code"] == "22023"
    assert rpc(save, draft, owner_token) == draft["p_id"]
    assert rpc(save, draft, owner_token) == draft["p_id"]
    assert rpc(save, dict(draft,p_reason="SECTOR_PROGRAMME"), owner_token, expected_status=400)["code"] == "22023"
    assert rpc(listing, {}, owner_token) == [{"id":draft["p_id"],"source_url":source,"observed_on":"2020-04-15",
                                            "reason":"PROCUREMENT_NOTICE","status":"DRAFT"}]
    assert rpc(listing, {}, other_token) == []
    db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s", (operator,))
    assert rpc(listing, {}, owner_token, expected_status=403)["code"] == "42501"
    assert rpc(save, draft, owner_token, expected_status=403)["code"] == "42501"
    assert db.execute(counts).fetchone() == before
    assert db.execute("SELECT count(*) FROM marketplace.institutional_research_drafts").fetchone() == (1,)
    print("PASS: institutional research drafts are own-operator scoped, synthetic-only and separate from RFQ and commerce")


def exercise_wholesale_quote_privacy(db, rpc, secret):
    request, buyer = db.execute("""SELECT rfq.id,customer.user_id
      FROM marketplace.wholesale_rfqs rfq
      JOIN marketplace.customer_profiles customer ON customer.id=rfq.customer_profile_id""").fetchone()
    seller, actor, quote_id = db.execute("""SELECT seller_id,submitted_by,id
      FROM marketplace.wholesale_rfq_quotes WHERE total_minor=10001""").fetchone()
    scope = {"p_rfq_id":str(request)}
    seller_scope = {**scope,"p_seller_id":str(seller)}
    seller_token,buyer_token = (access_token(user, secret) for user in (actor,buyer))
    assert rpc("read_my_wholesale_rfq", scope, expected_status=401)["code"] == "42501"
    assert rpc("read_my_wholesale_rfq", scope, seller_token, expected_status=403)["code"] == "42501"
    assert rpc("read_my_wholesale_invitation", seller_scope, buyer_token, expected_status=403)["code"] == "42501"
    comparison = rpc("read_my_wholesale_rfq", scope, buyer_token)
    assert [quote["total_minor"] for quote in comparison["quotes"]] == [10000,10001,10002]
    invitation = rpc("read_my_wholesale_invitation", seller_scope, seller_token)
    assert "quotes" not in invitation and not invitation["can_quote"]
    assert invitation["quote"]["id"] == str(quote_id) and invitation["quote"]["total_minor"] == 10001
    second_seller, = db.execute("""SELECT seller_id FROM marketplace.wholesale_rfq_quotes
      WHERE rfq_id=%s AND total_minor=10002""", (request,)).fetchone()
    cross_scope = {**scope,"p_seller_id":str(second_seller)}
    db.execute("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status)
      VALUES (%s,%s,'SELLER_OPERATOR','ACTIVE'),(%s,%s,'SELLER_OPERATOR','ACTIVE')""",
               (second_seller,actor,seller,buyer))
    try:
        for invitation_scope in (seller_scope,cross_scope):
            assert rpc("read_my_wholesale_invitation", invitation_scope, seller_token,
                       expected_status=403)["code"] == "42501"
        assert rpc("submit_my_wholesale_quote", {**seller_scope,"p_total_minor":10001,
                    "p_delivery_on":invitation["quote"]["delivery_on"],"p_valid_until":invitation["quote"]["valid_until"]},
                   seller_token, expected_status=403)["code"] == "42501"
        assert rpc("read_my_wholesale_rfq", scope, buyer_token, expected_status=403)["code"] == "42501"
        assert rpc("read_my_wholesale_invitation", seller_scope, buyer_token, expected_status=403)["code"] == "42501"
    finally:
        db.execute("""DELETE FROM marketplace.organisation_members
          WHERE (organisation_id,user_id) IN ((%s,%s),(%s,%s))""", (second_seller,actor,seller,buyer))
    assert rpc("read_my_wholesale_rfq", scope, buyer_token) == comparison
    assert rpc("read_my_wholesale_invitation", seller_scope, seller_token) == invitation
    print("PASS: restored PostgREST wholesale quote reads are scoped separately to the buyer and invited seller")
    print("PASS: restored PostgREST rechecks shared RFQ memberships for comparison, seller reads and replay")


def exercise_wholesale_buyer_intake(db, rpc, secret):
    owner, = db.execute("""SELECT customer.user_id FROM marketplace.wholesale_rfqs request
      JOIN marketplace.customer_profiles customer ON customer.id=request.customer_profile_id""").fetchone()
    other, = db.execute("SELECT user_id FROM marketplace.customer_profiles WHERE user_id<>%s LIMIT 1", (owner,)).fetchone()
    interface = "read_my_wholesale_intake"
    create = "create_my_wholesale_rfq"
    buyer_token, other_token = (access_token(actor, secret) for actor in (owner,other))
    assert rpc(interface, {}, expected_status=401)["code"] == "42501"
    assert rpc(interface, {}, access_token(uuid4(),secret), expected_status=403)["code"] == "42501"
    initial = rpc(interface, {}, buyer_token)
    assert initial["requests"] == [] and initial["districts"]
    district = initial["districts"][0]
    sku, sku_code, product_name = db.execute("""SELECT sku.id,sku.sku_code,sku.product_name
      FROM marketplace.product_skus sku
      JOIN marketplace.seller_listings listing ON listing.product_sku_id=sku.id
      JOIN marketplace.franchise_sandbox_pickup_terms terms ON terms.listing_id=listing.id
      WHERE sku.product_status='ACTIVE' ORDER BY sku.sku_code LIMIT 1""").fetchone()
    needed, = db.execute("SELECT ((clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date+3)::text").fetchone()
    terms = {"p_request_id":str(uuid4()),"p_sku_code":sku_code,"p_quantity":12,
             "p_lgd_district_code":district["code"],"p_needed_on":needed,"p_quality_requirements":"  Label weight on every pack  "}
    side_effect_counts = """SELECT (SELECT count(*) FROM marketplace.wholesale_rfq_invitations),
      (SELECT count(*) FROM marketplace.wholesale_rfq_quotes), (SELECT count(*) FROM marketplace.orders),
      (SELECT count(*) FROM marketplace.stock_reservations), (SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(side_effect_counts).fetchone()
    assert rpc(create, terms, expected_status=401)["code"] == "42501"
    assert rpc(create, {**terms,"p_lgd_district_code":"0"}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_district_unavailable"
    assert rpc(create, {**terms,"p_sku_code":"UNKNOWN-RFQ-SKU"}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_sku_unavailable"
    assert rpc(create, {**terms,"p_quantity":0}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_intake_invalid"
    assert rpc(create, {**terms,"p_needed_on":"2000-01-01"}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_intake_invalid"
    assert rpc(create, {**terms,"p_quality_requirements":" "}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_intake_invalid"
    assert rpc(create, {**terms,"p_quality_requirements":"\t\n"}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_intake_invalid"
    assert rpc(create, {**terms,"p_quality_requirements":"x"*241}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_intake_invalid"
    assert rpc(interface, {}, buyer_token) == initial

    order_request = rpc(create, terms, buyer_token)
    assert rpc(create, terms, buyer_token) == order_request
    assert rpc(create, {**terms,"p_quantity":13}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_intake_conflicting_replay"
    assert rpc(create, {**terms,"p_quality_requirements":"Different pack"}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_intake_conflicting_replay"
    db.execute("UPDATE marketplace.product_skus SET product_status='SUSPENDED' WHERE id=%s", (sku,))
    try:
        assert rpc(create, terms, buyer_token) == order_request
        assert rpc(create, {**terms,"p_request_id":str(uuid4())}, buyer_token, expected_status=400)["message"] == "wholesale_rfq_sku_unavailable"
    finally:
        db.execute("UPDATE marketplace.product_skus SET product_status='ACTIVE' WHERE id=%s", (sku,))
    scope = {"p_rfq_id":order_request}
    readback = rpc("read_my_wholesale_rfq", scope, buyer_token)
    assert readback == {"id":order_request,"sku_id":str(sku),"quantity":12,"delivery_area":district["name"],
                        "needed_on":needed,"quotes":[],"sku_code":sku_code,"product_name":product_name,
                        "quality_requirements":"Label weight on every pack"}
    assert rpc(interface, {}, buyer_token)["requests"] == [
        {"id":order_request,"sku_code":sku_code,"quantity":12,"delivery_area":district["name"],"needed_on":needed}]
    assert rpc(interface, {}, other_token)["requests"] == []
    assert rpc("read_my_wholesale_rfq", scope, other_token, expected_status=403)["code"] == "42501"
    seller, = db.execute("""SELECT organisation_id FROM marketplace.seller_profiles seller
      WHERE NOT EXISTS (SELECT 1 FROM marketplace.organisation_members member
        WHERE member.organisation_id=seller.organisation_id AND member.user_id=%s)
      ORDER BY organisation_id LIMIT 1""", (owner,)).fetchone()
    db.execute("INSERT INTO marketplace.wholesale_rfq_invitations VALUES (%s,%s,1)", (order_request,seller))
    db.execute("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status) VALUES (%s,%s,'SELLER_OPERATOR','ACTIVE')""",
               (seller,owner))
    try:
        assert rpc(interface, {}, buyer_token)["requests"] == []
        assert rpc("read_my_wholesale_rfq", scope, buyer_token, expected_status=403)["code"] == "42501"
        assert rpc(create, terms, buyer_token, expected_status=403)["code"] == "42501"
        assert rpc(create, {**terms,"p_quantity":13}, buyer_token, expected_status=403)["code"] == "42501"
    finally:
        db.execute("DELETE FROM marketplace.wholesale_rfq_invitations WHERE rfq_id=%s", (order_request,))
        db.execute("DELETE FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s",
                   (seller,owner))
    assert rpc(create, terms, buyer_token) == order_request
    exercise_wholesale_candidate_review(db, rpc, secret, order_request, sku, district["name"], buyer_token)
    assert db.execute(side_effect_counts).fetchone() == before
    print("PASS: restored PostgREST wholesale buyer intake validates SKU, district, date and quantity; exact retry and owner-only recovery have no commercial side effects")
    exercise_wholesale_invitation_approval(db, rpc, secret, order_request, buyer_token)


def exercise_wholesale_candidate_review(db, rpc, secret, request, sku, district, buyer_token):
    route = "list_wholesale_rfq_candidate_sellers"
    scope = {"p_rfq_id":request}
    operations = "a7d6f50b-0f4f-4d5e-b65f-7bd118ecd058"
    operator_token = access_token(operations, secret)
    assert rpc(route, scope, expected_status=401)["code"] == "42501"
    assert rpc(route, scope, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(route, scope, operator_token) == []
    sellers = db.execute("""SELECT organisation.id,organisation.created_by,organisation.public_name
      FROM marketplace.organisations organisation
      WHERE organisation.public_name LIKE 'Synthetic wholesale seller %'
      ORDER BY organisation.public_name""").fetchall()
    assert len(sellers) == 4
    for seller,actor,_ in sellers:
        db.execute("""UPDATE marketplace.organisation_members SET membership_status='ACTIVE'
          WHERE organisation_id=%s AND user_id=%s""", (seller,actor))
        site, = db.execute("""INSERT INTO marketplace.producer_sites
          (organisation_id,village,district,site_status) VALUES (%s,'Synthetic RFQ site',%s,'VERIFIED')
          RETURNING id""", (seller,district)).fetchone()
        origin, = db.execute("""INSERT INTO marketplace.origin_claims
          (organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,claim_status)
          VALUES (%s,%s,%s,'PACKED','Synthetic RFQ site',%s,'VERIFIED') RETURNING id""",
                             (seller,site,sku,district)).fetchone()
        db.execute("""INSERT INTO marketplace.origin_evidence
          (origin_claim_id,evidence_type,private_object_key,evidence_status)
          VALUES (%s,'SYNTHETIC','qa/rfq-candidate-evidence','ACCEPTED')""", (origin,))
        db.execute("""INSERT INTO marketplace.seller_listings
          (organisation_id,product_sku_id,origin_claim_id,listing_status) VALUES (%s,%s,%s,'APPROVED')""",
                   (seller,sku,origin))
        db.execute("""INSERT INTO marketplace.product_compliance_records
          (product_sku_id,organisation_id,compliance_type,review_status)
          VALUES (%s,%s,'SYNTHETIC_RFQ','ACCEPTED')""", (sku,seller))
        location, = db.execute("""INSERT INTO marketplace.inventory_locations
          (organisation_id,location_name,district,location_status) VALUES (%s,'Synthetic RFQ stock',%s,'ACTIVE')
          RETURNING id""", (seller,district)).fetchone()
        area, = db.execute("""INSERT INTO marketplace.service_areas
          (organisation_id,district,pincode,service_status,daily_capacity) VALUES (%s,%s,'456001','ACTIVE',20)
          RETURNING id""", (seller,district)).fetchone()
        db.execute("""INSERT INTO marketplace.fulfilment_routes
          (inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,packaging_verified,
           is_local_route,supports_cold_chain,supports_fragile)
          VALUES (%s,%s,'VERIFIED',2000,30,true,true,true,true)""", (location,area))
        db.execute("""INSERT INTO marketplace.inventory_lots
          (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,
           expires_on,lot_status) VALUES (%s,%s,%s,'SYNTHETIC_RFQ_READY',30,30,current_date+30,'AVAILABLE')""",
                   (seller,sku,location))

    expected = [{"seller_id":str(seller),"seller_name":name} for seller,_,name in sellers]
    assert rpc(route, scope, operator_token) == expected[:3]
    review_read = "read_wholesale_rfq_candidate_review"
    review_write = "record_wholesale_rfq_candidate_review"
    review = {**scope,"p_request_id":str(uuid4()),"p_seller_id":expected[0]["seller_id"],
              "p_quality_ref":"QA/QUALITY-1","p_capacity_ref":"OPS/CAPACITY-1","p_independence_ref":"OPS/INDEPENDENCE-1"}
    snapshot = rpc(review_read, scope, operator_token)
    assert snapshot["candidates"] == expected[:3] and snapshot["reviews"] == []
    assert snapshot["quality_requirements"] == "Label weight on every pack"
    assert rpc(review_read, scope, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(review_write, review, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(review_write, {**review,"p_quality_ref":""}, operator_token, expected_status=400)["code"] == "22023"
    assert rpc(review_write, {**review,"p_seller_id":expected[3]["seller_id"]},
               operator_token, expected_status=400)["message"] == "wholesale_rfq_candidate_no_longer_available"
    assert rpc(review_write, review, operator_token) == review["p_request_id"]
    assert rpc(review_write, review, operator_token) == review["p_request_id"]
    assert rpc(review_write, {**review,"p_capacity_ref":"OPS/OTHER"}, operator_token, expected_status=400)["message"] == "wholesale_rfq_candidate_review_conflicting_replay"
    saved, = rpc(review_read, scope, operator_token)["reviews"]
    assert saved["seller_id"] == review["p_seller_id"]
    assert saved["quality_ref"] == "QA/QUALITY-1" and saved["capacity_ref"] == "OPS/CAPACITY-1"
    assert saved["independence_ref"] == "OPS/INDEPENDENCE-1"
    deadline, = db.execute("SELECT response_deadline FROM marketplace.wholesale_rfqs WHERE id=%s", (request,)).fetchone()
    db.execute("UPDATE marketplace.wholesale_rfqs SET response_deadline=clock_timestamp() WHERE id=%s", (request,))
    try:
        assert rpc(review_write, review, operator_token) == review["p_request_id"]
        assert rpc(review_write, {**review,"p_request_id":str(uuid4())}, operator_token,
                   expected_status=400)["message"] == "wholesale_rfq_candidate_no_longer_available"
    finally:
        db.execute("UPDATE marketplace.wholesale_rfqs SET response_deadline=%s WHERE id=%s", (deadline,request))
    db.execute("""UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp()
      WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'""", (operations,))
    try:
        assert rpc(review_read, scope, operator_token, expected_status=403)["code"] == "42501"
        assert rpc(review_write, review, operator_token, expected_status=403)["code"] == "42501"
    finally:
        db.execute("""UPDATE marketplace.platform_roles SET revoked_at=NULL
          WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'""", (operations,))
    seller, actor, _ = sellers[0]
    assert rpc(route, scope, access_token(actor,secret), expected_status=403)["code"] == "42501"
    db.execute("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status) VALUES (%s,%s,'FINANCE_VIEWER','ACTIVE')""",
               (seller,operations))
    try:
        assert rpc(route, scope, operator_token, expected_status=403)["code"] == "42501"
        db.execute("""UPDATE marketplace.seller_listings SET listing_status='PAUSED'
          WHERE organisation_id=%s AND product_sku_id=%s""", (seller,sku))
        assert rpc(review_read, scope, operator_token, expected_status=403)["code"] == "42501"
        assert rpc(review_write, review, operator_token, expected_status=403)["code"] == "42501"
    finally:
        db.execute("""UPDATE marketplace.seller_listings SET listing_status='APPROVED'
          WHERE organisation_id=%s AND product_sku_id=%s""", (seller,sku))
        db.execute("DELETE FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s",
                   (seller,operations))
    assert rpc(route, scope, operator_token) == expected[:3]
    db.execute("UPDATE marketplace.inventory_lots SET quantity_available=11 WHERE organisation_id=%s", (seller,))
    assert rpc(route, scope, operator_token) == expected[1:]
    assert rpc(review_write, {**review,"p_request_id":str(uuid4())}, operator_token,
               expected_status=400)["message"] == "wholesale_rfq_candidate_no_longer_available"
    assert rpc(review_read, scope, operator_token)["reviews"] == [saved]
    db.execute("UPDATE marketplace.inventory_lots SET quantity_available='NaN' WHERE organisation_id=%s", (seller,))
    assert rpc(route, scope, operator_token) == expected[1:]
    db.execute("UPDATE marketplace.inventory_lots SET quantity_available=30 WHERE organisation_id=%s", (seller,))
    db.execute("""UPDATE marketplace.service_areas SET district='Synthetic out of district'
      WHERE organisation_id=%s""", (seller,))
    assert rpc(route, scope, operator_token) == expected[1:]
    db.execute("UPDATE marketplace.service_areas SET district=%s WHERE organisation_id=%s", (district,seller))
    db.execute("UPDATE marketplace.service_areas SET pincode='invalid' WHERE organisation_id=%s", (seller,))
    assert rpc(route, scope, operator_token) == expected[1:]
    db.execute("UPDATE marketplace.service_areas SET pincode='456001' WHERE organisation_id=%s", (seller,))
    second_seller = sellers[1][0]
    db.execute("""UPDATE marketplace.organisation_members SET membership_status='ACTIVE'
      WHERE organisation_id=%s AND user_id=%s""", (second_seller,actor))
    assert rpc(route, scope, operator_token) == expected[2:]
    db.execute("""UPDATE marketplace.organisation_members SET membership_status='SUSPENDED'
      WHERE organisation_id=%s AND user_id=%s""", (second_seller,actor))
    db.execute("""UPDATE marketplace.product_compliance_records SET review_status='EXPIRED'
      WHERE organisation_id=%s AND product_sku_id=%s""", (seller,sku))
    assert rpc(route, scope, operator_token) == expected[1:]
    db.execute("INSERT INTO marketplace.wholesale_rfq_invitations VALUES (%s,%s,1)", (request,second_seller))
    try:
        assert rpc(route, scope, operator_token) == []
    finally:
        db.execute("DELETE FROM marketplace.wholesale_rfq_invitations WHERE rfq_id=%s", (request,))
    print("PASS: restored PostgREST shortlist checks exact SKU, covered district, current compliance, stock and active seller overlap without inviting sellers")
    print("PASS: restored PostgREST Operations saves review evidence once, rechecks active roles and denies stale candidates without inviting sellers")


def exercise_wholesale_invitation_approval(db, rpc, secret, request, buyer_token):
    scope = {"p_rfq_id":request}
    reviewer = "a7d6f50b-0f4f-4d5e-b65f-7bd118ecd058"
    approver = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)', (approver,))
    db.execute("""INSERT INTO marketplace.platform_roles (user_id,platform_role)
      VALUES (%s,'OPERATIONS_ADMIN')""", (approver,))
    reviewer_token,approver_token = (access_token(actor,secret) for actor in (reviewer,approver))
    read = "read_wholesale_rfq_invitation_approval"
    approve = "approve_wholesale_rfq_invitations"
    record = "record_wholesale_rfq_candidate_review"
    shortlist = rpc("list_wholesale_rfq_candidate_sellers",scope,reviewer_token)
    assert len(shortlist) == 3
    reviews = []
    for candidate in shortlist[:2]:
        evidence = {**scope,"p_request_id":str(uuid4()),"p_seller_id":candidate["seller_id"],
                    "p_quality_ref":"QA/Q1","p_capacity_ref":"OPS/C1","p_independence_ref":"OPS/I1"}
        reviews.append(rpc(record,evidence,reviewer_token))
    submit = {**scope,"p_request_id":str(uuid4()),"p_review_ids":reviews,"p_evidence_confirmed":True}
    assert rpc(read, scope, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(read, scope, reviewer_token)["options"] == []
    assert [row["review_id"] for row in rpc(read, scope, approver_token)["options"]] == reviews
    assert rpc(approve, submit, reviewer_token, expected_status=400)["message"] == "wholesale_rfq_invitation_review_unavailable"
    assert rpc(approve, {**submit,"p_evidence_confirmed":False}, approver_token, expected_status=400)["code"] == "22023"
    assert rpc(approve, {**submit,"p_review_ids":[reviews[0],reviews[0]]}, approver_token, expected_status=400)["code"] == "22023"
    stale = shortlist[0]["seller_id"]
    db.execute("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status) VALUES (%s,%s,'FINANCE_VIEWER','ACTIVE')""",
               (shortlist[2]["seller_id"],reviewer))
    try:
        assert rpc(approve, submit, approver_token, expected_status=400)["message"] == "wholesale_rfq_invitation_review_unavailable"
    finally:
        db.execute("DELETE FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s",
                   (shortlist[2]["seller_id"],reviewer))
    db.execute("UPDATE marketplace.organisations SET public_name='Changed RFQ seller name' WHERE id=%s", (stale,))
    try:
        assert rpc(approve, submit, approver_token, expected_status=400)["message"] == "wholesale_rfq_invitation_review_unavailable"
    finally:
        db.execute("UPDATE marketplace.organisations SET public_name=%s WHERE id=%s", (shortlist[0]["seller_name"],stale))
    db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE organisation_id=%s", (stale,))
    assert rpc(approve, submit, approver_token, expected_status=400)["message"] == "wholesale_rfq_invitation_review_unavailable"
    assert db.execute("SELECT count(*) FROM marketplace.wholesale_rfq_invitations WHERE rfq_id=%s", (request,)).fetchone() == (0,)
    db.execute("UPDATE marketplace.inventory_lots SET quantity_available=30 WHERE organisation_id=%s", (stale,))
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    competing_request = {**submit,"p_request_id":str(uuid4())}
    start = Barrier(2)

    def try_approval(payload):
        start.wait(timeout=10)
        return rpc(approve, payload, approver_token, expected_status=(200,400))

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(try_approval,submit)
        second = pool.submit(try_approval,competing_request)
        results = [first.result(timeout=20),second.result(timeout=20)]
    winner, = (value for value in results if isinstance(value,str))
    denied, = (value for value in results if isinstance(value,dict))
    assert winner in {submit["p_request_id"],competing_request["p_request_id"]}
    assert denied["message"] == "wholesale_rfq_invitation_batch_already_approved"
    assert rpc(approve, {**submit,"p_request_id":winner,"p_review_ids":reviews[::-1]}, approver_token) == winner
    assert rpc(approve, {**submit,"p_request_id":str(uuid4())}, approver_token, expected_status=400)["code"] == "22023"
    assert rpc(read, scope, approver_token) == {**{"id":request},"approved":True,"options":[]}
    assert db.execute("SELECT count(*) FROM marketplace.wholesale_rfq_invitations WHERE rfq_id=%s", (request,)).fetchone() == (2,)
    inbox = "list_my_wholesale_invitations"
    assert rpc(inbox, {}, expected_status=401)["code"] == "42501"
    assert rpc(inbox, {}, buyer_token) == {"invitations":[],"next_cursor":None}
    assert rpc(inbox, {"p_before_rfq_id":request}, approver_token, expected_status=400)["code"] == "22023"
    needed, today = db.execute("""SELECT needed_on::text,(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date::text
      FROM marketplace.wholesale_rfqs WHERE id=%s""", (request,)).fetchone()
    for index,candidate in enumerate(shortlist):
        seller_id = candidate["seller_id"]
        actor, = db.execute("SELECT created_by FROM marketplace.organisations WHERE id=%s", (seller_id,)).fetchone()
        token = access_token(actor,secret)
        seller_scope = {**scope,"p_seller_id":seller_id}
        if index == 2:
            assert rpc("read_my_wholesale_invitation", seller_scope, token, expected_status=403)["code"] == "42501"
            assert rpc(inbox, {}, token) == {"invitations":[],"next_cursor":None}
            continue
        listed, = rpc(inbox, {}, token)["invitations"]
        assert listed["rfq_id"] == request and listed["seller_id"] == seller_id and listed["status"] == "OPEN"
        assert "quotes" not in listed and "buyer_id" not in listed and "total_minor" not in listed
        invitation = rpc("read_my_wholesale_invitation", seller_scope, token)
        assert invitation["can_quote"] and invitation["quote"] is None and "quotes" not in invitation
        rpc("submit_my_wholesale_quote", {**seller_scope,"p_total_minor":10000+index,
            "p_delivery_on":needed,"p_valid_until":today}, token)
        assert rpc(inbox, {}, token)["invitations"] == [{**listed,"status":"QUOTED"}]
    comparison = rpc("read_my_wholesale_rfq", scope, buyer_token)
    assert [row["total_minor"] for row in comparison["quotes"]] == [10000,10001]
    assert db.execute(counts).fetchone() == before
    legacy_seller = shortlist[2]["seller_id"]
    legacy_actor, = db.execute("SELECT created_by FROM marketplace.organisations WHERE id=%s", (legacy_seller,)).fetchone()
    db.execute("INSERT INTO marketplace.wholesale_rfq_invitations VALUES (%s,%s,3)", (request,legacy_seller))
    try:
        legacy_token = access_token(legacy_actor,secret)
        assert rpc(inbox, {}, legacy_token)["invitations"] == []
        assert rpc("read_my_wholesale_invitation", {**scope,"p_seller_id":legacy_seller}, legacy_token)["quote"] is None
    finally:
        db.execute("DELETE FROM marketplace.wholesale_rfq_invitations WHERE rfq_id=%s AND seller_id=%s",
                   (request,legacy_seller))
    exercise_wholesale_seller_inbox_pages(db, rpc, secret, request, shortlist)
    print("PASS: separate Operations approval creates only eligible in-app invitations and both sellers quote privately for the same buyer")


def exercise_wholesale_seller_inbox_pages(db, rpc, secret, request, shortlist):
    seller, peer = (row["seller_id"] for row in shortlist[:2])
    actor, = db.execute("SELECT created_by FROM marketplace.organisations WHERE id=%s", (seller,)).fetchone()
    token = access_token(actor,secret)
    inbox = "list_my_wholesale_invitations"
    db.execute("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status) VALUES (%s,%s,'FINANCE_VIEWER','ACTIVE')""", (peer,actor))
    try:
        assert rpc(inbox, {}, token)["invitations"] == []
    finally:
        db.execute("DELETE FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s", (peer,actor))
    db.execute("UPDATE marketplace.seller_profiles SET verification_status='SUSPENDED' WHERE organisation_id=%s", (seller,))
    assert rpc(inbox, {}, token)["invitations"] == []
    db.execute("UPDATE marketplace.seller_profiles SET verification_status='VERIFIED' WHERE organisation_id=%s", (seller,))

    # Seed tied timestamps to exercise stable keyset ordering on the disposable restore.
    seeds = []
    for _ in range(21):
        seed, = db.execute("""INSERT INTO marketplace.wholesale_rfqs
          (customer_profile_id,product_sku_id,quantity,delivery_area,needed_on,response_deadline,quality_requirements)
          SELECT customer_profile_id,product_sku_id,quantity,delivery_area,needed_on,response_deadline,quality_requirements
          FROM marketplace.wholesale_rfqs WHERE id=%s RETURNING id""", (request,)).fetchone()
        seeds.append(str(seed))
        db.execute("""INSERT INTO marketplace.wholesale_rfq_candidate_reviews
          (rfq_id,request_id,seller_id,seller_name,reviewer_id,quality_ref,capacity_ref,independence_ref)
          SELECT %s,request_id,seller_id,seller_name,reviewer_id,quality_ref,capacity_ref,independence_ref
            FROM marketplace.wholesale_rfq_candidate_reviews WHERE rfq_id=%s AND seller_id=%s""",
                   (seed,request,seller))
        db.execute("""INSERT INTO marketplace.wholesale_rfq_invitation_approvals
          (rfq_id,request_id,review_ids,approved_by,approved_at)
          SELECT %s,gen_random_uuid(),review_ids,approved_by,approved_at
          FROM marketplace.wholesale_rfq_invitation_approvals WHERE rfq_id=%s""", (seed,request))
        db.execute("INSERT INTO marketplace.wholesale_rfq_invitations VALUES (%s,%s,1)", (seed,seller))
    unapproved, = db.execute("""INSERT INTO marketplace.wholesale_rfqs
      (customer_profile_id,product_sku_id,quantity,delivery_area,needed_on,response_deadline)
      SELECT customer_profile_id,product_sku_id,quantity,delivery_area,needed_on,response_deadline
        FROM marketplace.wholesale_rfqs WHERE id=%s RETURNING id""", (request,)).fetchone()
    db.execute("INSERT INTO marketplace.wholesale_rfq_invitations VALUES (%s,%s,1)", (unapproved,seller))
    db.execute("UPDATE marketplace.wholesale_rfqs SET response_deadline=clock_timestamp() WHERE id=%s", (seeds[0],))
    first = rpc(inbox, {}, token)
    assert len(first["invitations"]) == 20
    cursor = first["next_cursor"]
    last = rpc(inbox, {"p_before_approved_at":cursor["approved_at"],"p_before_rfq_id":cursor["rfq_id"]}, token)
    assert last["next_cursor"] is None and len(last["invitations"]) == 2
    visible = first["invitations"]+last["invitations"]
    assert [item["rfq_id"] for item in visible] == sorted([request,*seeds],reverse=True)
    assert {item["status"] for item in visible} == {"OPEN","CLOSED","QUOTED"}
    assert all(item["seller_id"] == seller for item in visible)
    print("PASS: approved seller inbox keeps quote statuses private, denies revoked or overlapping access and paginates tied timestamps")


def exercise_franchise_pickup_lifecycle(db, rpc, secret):
    order, buyer, counter, proof, handover, payment, unrelated = db.execute("""
        SELECT o.id,customer.user_id,event.operator_user_id,plan.proof_sha256,event.handover_id,p.id,
               (SELECT other.user_id FROM marketplace.customer_profiles other
                 WHERE other.id<>customer.id LIMIT 1)
          FROM marketplace.franchise_sandbox_pickup_submissions submission
          JOIN marketplace.orders o ON o.id=submission.order_id
          JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id
          JOIN marketplace.order_lines line ON line.order_id=o.id
          JOIN marketplace.stock_reservations reservation ON reservation.order_line_id=line.id
          JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=reservation.id
          JOIN marketplace.assisted_pickup_handovers event ON event.stock_reservation_id=reservation.id
          JOIN marketplace.payments p ON p.order_id=o.id
    """).fetchone()
    buyer_token, counter_token, unrelated_token = (
        access_token(actor, secret) for actor in (buyer, counter, unrelated)
    )
    orders = "list_my_franchise_sandbox_pickup_orders"
    assert rpc(orders, {}, expected_status=401)["code"] == "42501"
    assert rpc(orders, {}, counter_token, expected_status=403)["code"] == "42501"
    assert rpc(orders, {}, unrelated_token) == []
    mine, = rpc(orders, {}, buyer_token)
    assert mine["order_id"] == str(order) and mine["status"] == "RETURN_REQUESTED" and mine["payment_status"] == "CAPTURED"
    assert "proof_sha256" not in mine and "customer_profile_id" not in mine
    assert rpc(orders, {"p_limit":21}, buyer_token, expected_status=400)["code"] == "22023"
    start = "start_my_franchise_sandbox_payment"
    args = {"p_order_id":str(order)}
    assert rpc(start, args, unrelated_token, expected_status=403)["code"] == "42501"
    assert rpc(start, args, buyer_token) == str(payment)
    pickup = "handover_franchise_sandbox_pickup"
    pickup_args = {**args, "p_handover_id":str(handover), "p_proof_sha256":proof}
    assert rpc(pickup, pickup_args, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(pickup, pickup_args, counter_token) == str(handover)
    assert rpc(orders, {}, buyer_token) == [mine]
    print("PASS: restored PostgREST order recovery is buyer-only and payment and exact pickup replay stay stable")


def exercise_franchise_pickup_return(db, rpc, secret):
    order, case, buyer, operator, evidence, payment = db.execute("""
      SELECT item.order_id,item.id,customer.user_id,hand.operator_user_id,receipt.evidence_sha256,payment.id
        FROM marketplace.franchise_sandbox_pickup_return_requests request
        JOIN marketplace.returns item ON item.id=request.return_id
        JOIN marketplace.customer_profiles customer ON customer.id=item.customer_profile_id
        JOIN marketplace.return_receipts receipt ON receipt.return_id=item.id
        JOIN marketplace.assisted_pickup_plans plan ON plan.pickup_assignment_id=receipt.receiving_assignment_id
        JOIN marketplace.assisted_pickup_handovers hand ON hand.stock_reservation_id=plan.stock_reservation_id
        JOIN marketplace.payments payment ON payment.order_id=item.order_id
    """).fetchone()
    buyer_token, counter_token = (access_token(actor, secret) for actor in (buyer, operator))
    args = {"p_order_id":str(order)}
    read = "read_my_franchise_sandbox_return"
    assert rpc(read, args, expected_status=401)["code"] == "42501"
    assert rpc(read, args, counter_token, expected_status=403)["code"] == "42501"
    status = rpc(read, args, buyer_token)
    assert status == {"return_id":str(case), "status":"RECEIVED", "requested_quantity":1,
                      "approved_quantity":1, "received_quantity":1}
    base = {**args, "p_return_id":str(case), "p_quantity":1}
    request = {**base, "p_reason":"Synthetic partial city return"}
    assert rpc("request_my_franchise_sandbox_return", request, counter_token, expected_status=403)["code"] == "42501"
    assert rpc("request_my_franchise_sandbox_return", request, buyer_token) == str(case)
    receive = {**base, "p_evidence_sha256":evidence}
    assert rpc("receive_franchise_sandbox_return", receive, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc("receive_franchise_sandbox_return", receive, counter_token) == str(case)
    assert rpc(read, args, buyer_token) == status
    assert db.execute("""SELECT current_result FROM marketplace.sandbox_settlement_review
      WHERE payment_id=%s""", (payment,)).fetchone() == ("MATCHED",)
    print("PASS: restored PostgREST buyer-only city return status, exact counter receipt replay and matched settlement")


def exercise_franchise_return_work(db, rpc, secret):
    case, approval, buyer, seller, counter, reason = db.execute("""
        SELECT item.id,submission.pickup_approval_id,customer.user_id,seller.user_id,
               handover.operator_user_id,item.return_reason
          FROM marketplace.franchise_sandbox_pickup_return_requests request
          JOIN marketplace.returns item ON item.id=request.return_id
          JOIN marketplace.franchise_sandbox_pickup_submissions submission ON submission.order_id=item.order_id
          JOIN marketplace.orders o ON o.id=item.order_id
          JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id
          JOIN marketplace.return_receipts receipt ON receipt.return_id=item.id
          JOIN marketplace.assisted_pickup_plans plan ON plan.pickup_assignment_id=receipt.receiving_assignment_id
          JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=plan.stock_reservation_id
          JOIN LATERAL (
            SELECT member.user_id FROM marketplace.organisation_members member
             WHERE member.organisation_id=o.seller_organisation_id AND member.member_role IN ('OWNER','ADMIN')
               AND member.membership_status='ACTIVE' ORDER BY member.id LIMIT 1
          ) seller ON true
    """).fetchone()
    buyer_token, seller_token, counter_token=(access_token(actor, secret) for actor in (buyer, seller, counter))
    queue="list_franchise_sandbox_return_work"
    seller_args={"p_workspace":"SELLER", "p_limit":10}
    counter_args={"p_workspace":"COUNTER", "p_limit":10}
    assert rpc(queue, seller_args, expected_status=401)["code"] == "42501"
    assert rpc(queue, {**seller_args, "p_limit":21}, seller_token, expected_status=400)["code"] == "22023"
    assert rpc(queue, seller_args, buyer_token) == []
    assert rpc(queue, counter_args, seller_token) == []
    assert rpc(queue, seller_args, counter_token) == []
    seller_row, = rpc(queue, seller_args, seller_token)
    counter_row, = rpc(queue, counter_args, counter_token)
    assert seller_row["return_id"] == str(case) and seller_row["reason"] == reason
    assert {key:value for key, value in seller_row.items() if key!="reason"} == counter_row
    assert counter_row["status"] == "RECEIVED" and counter_row["received_quantity"] == 1
    assert not {"customer_id", "buyer_id", "evidence_sha256", "grand_total"} & counter_row.keys()
    db.execute("UPDATE marketplace.franchise_sandbox_pickup_counter_assignments SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s", (approval,))
    try:
        assert rpc(queue, counter_args, counter_token) == []
    finally:
        db.execute("UPDATE marketplace.franchise_sandbox_pickup_counter_assignments SET revoked_at=NULL WHERE pickup_approval_id=%s", (approval,))
    assert rpc(queue, counter_args, counter_token) == [counter_row]
    print("PASS: restored PostgREST work queues scope seller reason and revoke counter access")


def exercise_sandbox_pickup_finance(db, rpc, secret):
    accountant = "a7d6f50b-0f4f-4d5e-b65f-7bd118ecd056"
    buyer, = db.execute("""
      SELECT customer.user_id FROM marketplace.franchise_sandbox_pickup_submissions submitted
      JOIN marketplace.customer_profiles customer ON customer.id=submitted.customer_profile_id LIMIT 1
    """).fetchone()
    finance_token = access_token(accountant, secret)
    buyer_token = access_token(buyer, secret)
    read = "list_sandbox_pickup_finance_review"
    assert rpc(read, {}, expected_status=401)["code"] == "42501"
    assert rpc(read, {}, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(read, {"p_direction": "UNKNOWN"}, finance_token, expected_status=400)["code"] == "22023"
    rows = rpc(read, {"p_limit": 10}, finance_token)
    assert len(rows) == 3, rows
    assert rows[0]["reconciliation_status"] == "NO_PAYMENT_ATTEMPT"
    assert rows[0]["ledger_net_minor"] is None and rows[0]["statement_net_minor"] is None
    matched = rows[1:]
    assert {row["direction"] for row in matched} == {"CITY_FRANCHISE", "GAON_SAATHI"}
    for row in matched:
        assert row["reconciliation_status"] == "MATCHED"
        assert row["captured_minor"] - row["refunded_minor"] == row["ledger_net_minor"] == row["statement_net_minor"]
    city = [row for row in rows if row["direction"] == "CITY_FRANCHISE"]
    assert rpc(read, {"p_direction": "CITY_FRANCHISE"}, finance_token) == city
    assert rpc(read, {"p_direction": "CITY_FRANCHISE", "p_limit": 1}, finance_token) == city[:1]
    db.execute("""UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp()
      WHERE user_id=%s AND platform_role='FINANCE'""", (accountant,))
    try:
        assert rpc(read, {}, finance_token, expected_status=403)["code"] == "42501"
    finally:
        db.execute("""UPDATE marketplace.platform_roles SET revoked_at=NULL
          WHERE user_id=%s AND platform_role='FINANCE'""", (accountant,))
    print("PASS: restored PostgREST Finance role, pending order separation, city/village matching and revocation")


def exercise_sandbox_pickup_finance_review_events(db, rpc, secret, http_port, frontend):
    order, ack, verify, accountant, cutoff, buyer=db.execute("""
      SELECT verified.order_id,verified.acknowledgement_id,verified.event_id,verified.actor_user_id,
             observed.statement_cutoff,customer.user_id
        FROM marketplace.sandbox_pickup_finance_review_events verified
        JOIN marketplace.sandbox_settlement_observations observed USING (statement_line_reference)
        JOIN marketplace.orders o ON o.id=verified.order_id
        JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id
       WHERE verified.action='VERIFY_MATCH'
    """).fetchone()
    finance_token, buyer_token=(access_token(actor, secret) for actor in (accountant, buyer))
    bounds={"p_order_id":str(order), "p_limit":10}
    history="list_sandbox_pickup_finance_review_events"
    mutate="record_sandbox_pickup_finance_review"
    params={"p_order_id":str(order), "p_event_id":str(verify), "p_action":"VERIFY_MATCH",
            "p_acknowledgement_id":str(ack), "p_statement_cutoff":cutoff.isoformat()}
    assert rpc(history, bounds, expected_status=401)["code"] == "42501"
    assert rpc(history, bounds, buyer_token, expected_status=403)["code"] == "42501"
    assert rpc(mutate, params, buyer_token, expected_status=403)["code"] == "42501"
    saved=rpc(history, bounds, finance_token)
    assert [row["action"] for row in saved] == ["VERIFY_MATCH", "ACKNOWLEDGE_MISMATCH"]
    assert saved[0]["acknowledgement_id"] == str(ack) and saved[0]["statement_result"] == "MATCHED"
    assert rpc(mutate, params, finance_token) == str(verify)
    assert rpc(history, bounds, finance_token) == saved
    print("PASS: restored PostgREST Finance-only review history and exact verification replay")
    if frontend:
        operations = "a7d6f50b-0f4f-4d5e-b65f-7bd118ecd058"
        matched_orders = {}
        for row in rpc("list_sandbox_pickup_finance_review", {"p_limit": 10}, finance_token):
            if row["reconciliation_status"] != "MATCHED":
                continue
            actor, = db.execute("""SELECT customer.user_id FROM marketplace.orders orders
              JOIN marketplace.customer_profiles customer ON customer.id=orders.customer_profile_id
              WHERE orders.id=%s""", (row["order_id"],)).fetchone()
            matched_orders[row["direction"]] = {
                "id": row["order_id"], "buyer": str(actor), "token": access_token(actor, secret),
                "captured": row["captured_minor"], "refunded": row["refunded_minor"],
                "net": row["ledger_net_minor"], "statement": row["statement_net_minor"],
            }
        assert set(matched_orders) == {"CITY_FRANCHISE", "GAON_SAATHI"}
        env = dict(os.environ,
                   GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_BROWSER_FINANCE_TOKEN=finance_token,
                   GRAMSETU_BROWSER_OPERATIONS_TOKEN=access_token(operations, secret),
                   GRAMSETU_BROWSER_MATCHED_ORDERS=json.dumps(matched_orders),
                   GRAMSETU_BROWSER_REVIEWED_ORDER=str(order))
        browser_script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/pickup-finance-restore.cjs"
        counts = """SELECT (SELECT count(*) FROM marketplace.sandbox_pickup_finance_review_events),
          (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
          (SELECT count(*) FROM marketplace.refunds),(SELECT count(*) FROM marketplace.outbox_events)"""
        before = db.execute(counts).fetchone()
        child = subprocess.run(["node", str(browser_script)], env=env, check=True, timeout=90,
                               stdout=subprocess.PIPE,text=True)
        print(child.stdout,end="")
        markers = [line for line in child.stdout.splitlines() if line.startswith("OPS_AUDIT_REVIEW_HISTORY")]
        if markers != ["OPS_AUDIT_REVIEW_HISTORY 1365","OPS_AUDIT_REVIEW_HISTORY 390"]:
            raise ValueError("Incomplete Ops Audit review history receipts")
        assert db.execute(counts).fetchone() == before and rpc(history,bounds,finance_token) == saved



def exercise_restored_role_read_load(rpc, finance_token, operations_token, finance_rows, operation_snapshot):
    """Validate mixed-role loopback reads on the disposable restore and report latency."""
    finance_rpc = "list_sandbox_pickup_finance_review"
    health_rpc = "read_sandbox_pickup_operations_health"
    cases = []
    for direction in ("CITY_FRANCHISE", "GAON_SAATHI"):
        rows = [row for row in finance_rows if row["direction"] == direction]
        assert rows and any(row["reconciliation_status"] == "MATCHED" for row in rows)
        cases.append((direction, finance_rpc, {"p_direction": direction, "p_limit": 10}, finance_token, 200, rows))
    cases.extend([
        ("OPERATIONS", health_rpc, {}, operations_token, 200, operation_snapshot["directions"]),
        ("FINANCE_DENIED", finance_rpc, {}, operations_token, 403, "42501"),
        ("OPERATIONS_DENIED", health_rpc, {}, finance_token, 403, "42501"),
    ])

    def read_case(case):
        label, name, params, token, status, expected = case
        start = time.perf_counter()
        response = rpc(name, params, token, expected_status=status)
        elapsed = (time.perf_counter() - start) * 1000
        if status == 403:
            assert response["code"] == expected, label
        elif name == health_rpc:
            assert set(response) == {"observed_at", "directions"}
            assert datetime.fromisoformat(response["observed_at"]).utcoffset() is not None
            assert response["directions"] == expected, label
        else:
            assert response == expected, label
        return elapsed

    metrics = []
    for workers in (1, 4, 8):
        barrier = Barrier(workers, timeout=10)

        def client(index):
            for case in cases:
                read_case(case)
            barrier.wait()
            samples = [[] for case in cases]
            for _ in range(20):
                for offset in range(len(cases)):
                    slot = (offset + index) % len(cases)
                    samples[slot].append(read_case(cases[slot]))
            return samples

        with ThreadPoolExecutor(max_workers=workers) as pool:
            clients = list(pool.map(client, range(workers)))
        for index, case in enumerate(cases):
            label = case[0]
            values = sorted(value for samples in clients for value in samples[index])
            p50 = values[ceil(len(values) * .50) - 1]
            p95 = values[ceil(len(values) * .95) - 1]
            print(f"PASS: restored HTTP read load {label} clients={workers} samples={len(values)} "
                  f"p50={p50:.2f}ms p95={p95:.2f}ms")
            metrics.append({"case": label, "clients": workers, "samples": len(values),
                            "p50_ms": round(p50, 3), "p95_ms": round(p95, 3)})
    return metrics


def exercise_sandbox_pickup_operations_health(db, rpc, secret, http_port, frontend):
    operations="a7d6f50b-0f4f-4d5e-b65f-7bd118ecd058"
    finance="a7d6f50b-0f4f-4d5e-b65f-7bd118ecd056"
    staff_token=access_token(operations, secret)
    finance_token=access_token(finance, secret)
    query="read_sandbox_pickup_operations_health"
    assert rpc(query, {}, expected_status=401)["code"] == "42501"
    assert rpc(query, {}, finance_token, expected_status=403)["code"] == "42501"
    assert rpc("list_sandbox_pickup_finance_review", {}, staff_token, expected_status=403)["code"] == "42501"
    summary=rpc(query, {}, staff_token)
    city, village=summary["directions"]
    assert city["direction"] == "CITY_FRANCHISE" and city["submitted_orders"] == 2
    assert city["dispatched_orders"] == city["orders_with_held_returns"] == city["verified_current_matches"] == 1, summary
    assert village["direction"] == "GAON_SAATHI" and village["submitted_orders"] == village["dispatched_orders"] == 1
    assert village["matched_statements"] == 1 and village["verified_current_matches"] == 0
    assert city["orders_with_recalled_returns"] == 1 and village["orders_with_recalled_returns"] == 0
    assert city["orders_with_expired_holds"] == 0
    reservation, old_held, order_id, line_id = db.execute("""
      SELECT stock.id,stock.held_until,o.id,line.id
        FROM marketplace.franchise_sandbox_pickup_submissions submission
        JOIN marketplace.orders o ON o.id=submission.order_id
        JOIN marketplace.order_lines line ON line.order_id=o.id
        JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
       WHERE o.order_status='ORDER_CREATED'
    """).fetchone()
    for row in summary["directions"]:
        assert row["expired_orders_awaiting_payment_review"] == row["expired_unpaid_orders_for_release_review"] == 0
    assert db.execute("""SELECT has_function_privilege('authenticated',
        'marketplace.stock_expiry_requires_payment_review(uuid)','EXECUTE')""").fetchone() == (False,)

    def assert_expiry_counts(unpaid, review):
        city, village = rpc(query, {}, staff_token)["directions"]
        assert city["orders_with_expired_holds"] == 1
        assert city["expired_unpaid_orders_for_release_review"] == unpaid
        assert city["expired_orders_awaiting_payment_review"] == review
        assert village["orders_with_expired_holds"] == village["expired_orders_awaiting_payment_review"] == 0
        assert village["expired_unpaid_orders_for_release_review"] == 0
        assert not {"customer_id", "order_id", "payment_id", "ledger_net_minor", "statement_line_reference"} & city.keys()

    payment = None
    reference = f"expiry-dashboard-fixture:{order_id}"
    db.execute("UPDATE marketplace.stock_reservations SET held_until=created_at+interval '1 millisecond' WHERE id=%s", (reservation,))
    try:
        assert_expiry_counts(unpaid=1, review=0)
        payment, = db.execute("""
            INSERT INTO marketplace.payments (order_id,payment_provider,provider_payment_reference,
                amount,currency,payment_status,idempotency_key)
            SELECT id,'GRAMSETU_SANDBOX',%s,grand_total,currency,'AUTHORIZED',%s
              FROM marketplace.orders WHERE id=%s RETURNING id
        """, (reference, reference, order_id)).fetchone()
        db.execute("UPDATE marketplace.orders SET order_status='PAYMENT_PENDING' WHERE id=%s", (order_id,))
        assert_expiry_counts(unpaid=0, review=1)
        if frontend:
            env = dict(os.environ, GRAMSETU_BROWSER_FRONTEND=frontend,
                       GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                       GRAMSETU_BROWSER_OPERATIONS_TOKEN=staff_token,
                       GRAMSETU_BROWSER_FINANCE_TOKEN=finance_token)
            env.pop("PGRST_JWT_SECRET", None)
            browser_script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/pickup-operations-restore.cjs"
            operations_grant = """UPDATE marketplace.platform_roles SET revoked_at=current_timestamp
                 WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL"""
            restore_grant = """UPDATE marketplace.platform_roles SET revoked_at=%s
                 WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'"""
            original, = db.execute("""SELECT revoked_at FROM marketplace.platform_roles
                 WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'""", (operations,)).fetchone()
            assert original is None
            for width in (1365, 390):
                process = subprocess.Popen(["node", str(browser_script)],
                    env={**env, "GRAMSETU_BROWSER_VIEWPORT": str(width)},
                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
                try:
                    with DefaultSelector() as selector:
                        selector.register(process.stdout, EVENT_READ)
                        assert selector.select(timeout=45), "Operations browser did not reach the delayed reply"
                        assert process.stdout.readline().strip() == "OPERATIONS_RESPONSE_READY"
                    assert db.execute(operations_grant, (operations,)).rowcount == 1
                    stdout, _ = process.communicate(input="OPERATIONS_ROLE_REVOKED\n", timeout=45)
                    print(stdout, end="")
                    assert process.returncode == 0, "Operations browser revocation check failed"
                finally:
                    try:
                        if process.poll() is None:
                            process.kill()
                        process.communicate()
                    finally:
                        assert db.execute(restore_grant, (original, operations)).rowcount == 1
        try:
            db.execute("SELECT marketplace.release_order_line_stock(%s)", (line_id,))
        except psycopg.Error as error:
            assert error.sqlstate == "55000"
            assert error.diag.message_primary == "stock_hold_expiry_requires_payment_review"
        else:
            raise AssertionError("Protected expired order was released")
        assert_expiry_counts(unpaid=0, review=1)
        assert db.execute("SELECT released_at,consumed_at FROM marketplace.stock_reservations WHERE id=%s",
                          (reservation,)).fetchone() == (None,None)
    finally:
        db.execute("DELETE FROM marketplace.payments WHERE id=%s AND idempotency_key=%s", (payment, reference))
        db.execute("UPDATE marketplace.orders SET order_status='ORDER_CREATED' WHERE id=%s", (order_id,))
        db.execute("UPDATE marketplace.stock_reservations SET held_until=%s WHERE id=%s", (old_held, reservation))
    assert rpc(query, {}, staff_token)["directions"] == summary["directions"]
    print("PASS: restored PostgREST monitors both directions, separates Finance visibility, and distinguishes expired unpaid holds from payment review holds")
    return exercise_restored_role_read_load(
        rpc, finance_token, staff_token,
        rpc("list_sandbox_pickup_finance_review", {"p_limit": 10}, finance_token),
        summary,
    )



def exercise_cod_shift_close(db, rpc, secret, http_port, frontend):
    partner,org,starts,ends = db.execute("""
      SELECT profile.id,profile.organisation_id,
             date_trunc('second',min(event.recorded_at))-interval '1 second',
             date_trunc('second',max(event.recorded_at))+interval '1 second'
      FROM marketplace.sandbox_cod_cash_events event
      JOIN marketplace.partner_assignments assignment ON assignment.id=event.delivery_assignment_id
      JOIN marketplace.partner_profiles profile ON profile.id=assignment.partner_profile_id
      WHERE event.event_type='COLLECTED' AND event.currency='INR'
      GROUP BY profile.id HAVING count(*)=4
    """).fetchone()
    operator,finance,unrelated = (uuid4() for _ in range(3))
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s),(%s)',(operator,finance,unrelated))
    db.execute("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status) VALUES (%s,%s,'PARTNER_OPERATOR','ACTIVE')""",(org,operator))
    db.execute("INSERT INTO marketplace.platform_roles (user_id,platform_role) VALUES (%s,'FINANCE')",(finance,))
    operator_token,finance_token,unrelated_token = (access_token(user,secret) for user in (operator,finance,unrelated))
    base = {"p_partner_id":str(partner),"p_starts_at":starts.isoformat(),"p_ends_at":ends.isoformat()}
    preview,close,lookup = ("preview_sandbox_cod_shift","close_sandbox_cod_shift","read_sandbox_cod_shift")
    def event_snapshot():
        return db.execute("""SELECT md5(string_agg(to_jsonb(event)::text,',' ORDER BY event_reference))
          FROM marketplace.sandbox_cod_cash_events event""").fetchone()
    evidence_before = event_snapshot()
    assert rpc(preview,base,unrelated_token,expected_status=403)["code"] == "42501"
    assert rpc(preview,base,finance_token,expected_status=403)["code"] == "42501"
    assert rpc(preview,base,expected_status=401)["code"] == "42501"
    assert rpc(preview,dict(base,p_ends_at=starts.isoformat()),operator_token,expected_status=400)["code"] == "22023"
    summary = rpc(preview,base,operator_token)
    assert summary == {"expected_minor":4800,"recorded_minor":3700,"receipt_count":4,"discrepant_receipts":2}
    command = dict(base,p_shift_id=str(uuid4()),p_preview=summary,p_counted_minor=3850,p_reason="Synthetic cash count variance")
    assert rpc(close,dict(command,p_reason=None),operator_token,expected_status=400)["message"] == "sandbox_cod_shift_reason_required"
    assert rpc(close,dict(command,p_preview=dict(summary,receipt_count=3)),operator_token,
               expected_status=500)["message"] == "sandbox_cod_shift_preview_changed"
    if frontend:
        script = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/e2e/cod-shift-restore.cjs"
        env = dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
                   GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
                   GRAMSETU_COD_SHIFT_BROWSER_FIXTURE=json.dumps({"partner":str(partner),"starts":starts.isoformat(),
                     "ends":ends.isoformat(),"operator":operator_token,"finance":finance_token}))
        env.pop("PGRST_JWT_SECRET",None)
        subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
        command["p_shift_id"] = str(db.execute(
            "SELECT id FROM marketplace.sandbox_cod_shift_closes WHERE partner_id=%s",(partner,)).fetchone()[0])
    assert rpc(close,command,operator_token) == command["p_shift_id"]
    assert rpc(close,dict(command,p_counted_minor=3900),operator_token,
               expected_status=400)["message"] == "sandbox_cod_shift_conflicting_replay"
    assert rpc(close,dict(command,p_shift_id=str(uuid4())),operator_token,
               expected_status=500)["message"] == "sandbox_cod_shift_overlap"
    ref = {"p_shift_id":command["p_shift_id"]}
    result = rpc(lookup,ref,finance_token)
    assert (result["difference_minor"],result["review_required"],result["closed_by"]) == (-950,True,str(operator))
    assert rpc(lookup,ref,operator_token) == result
    assert rpc(lookup,ref,unrelated_token) is None
    assert rpc(close,command,finance_token,expected_status=403)["code"] == "42501"
    org_status, = db.execute("SELECT organisation_status FROM marketplace.organisations WHERE id=%s",(org,)).fetchone()
    db.execute("UPDATE marketplace.organisations SET organisation_status='SUSPENDED' WHERE id=%s",(org,))
    assert rpc(preview,base,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(close,command,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(lookup,ref,operator_token) is None
    assert rpc(lookup,ref,finance_token) == result
    db.execute("UPDATE marketplace.organisations SET organisation_status=%s WHERE id=%s",(org_status,org))
    db.execute("""UPDATE marketplace.organisation_members SET membership_status='SUSPENDED'
      WHERE user_id=%s""",(operator,))
    assert rpc(close,command,operator_token,expected_status=403)["code"] == "42501"
    assert rpc(lookup,ref,operator_token) is None
    assert event_snapshot() == evidence_before
    print("PASS: restored COD shift keeps the source receipts immutable, isolates partner and Finance access, and leaves the variance in review")


def exercise_gaon_collective_quote_http(db, rpc, read, secret):
    quote, farmer_a, farmer_b, operator = db.execute("""
        SELECT quote.id,a.customer_user_id,b.customer_user_id,a.operator_user_id
        FROM marketplace.gaon_collective_quotes quote
        JOIN marketplace.gaon_saathi_assisted_drafts a ON a.id=quote.draft_a
        JOIN marketplace.gaon_saathi_assisted_drafts b ON b.id=quote.draft_b
        WHERE quote.written_reference='Synthetic revised pickup' AND quote.revision=3
    """).fetchone()
    name = "list_my_gaon_collective_quotes"
    assert rpc(name, {}, expected_status=401)["code"] == "42501"
    assert rpc(name, {}, access_token(operator,secret)) == []
    assert rpc(name, {}, access_token(uuid4(),secret)) == []
    buyer_token = access_token(farmer_a,secret)
    a, = rpc(name, {}, buyer_token)
    b, = rpc(name, {}, access_token(farmer_b,secret))
    assert set(a) == set(b) == {"quote_id","draft_id","item_code","quantity","total_minor",
        "pickup_at","valid_until","revision","status","pickup_site"}
    assert a["quote_id"] == b["quote_id"] == str(quote)
    assert (a["quantity"],a["total_minor"],a["status"]) == (2,2300,"EXPIRED")
    assert (b["quantity"],b["total_minor"],b["status"]) == (3,3000,"EXPIRED")
    assert a["pickup_at"] != b["pickup_at"] and a["pickup_site"] == b["pickup_site"] and a["pickup_site"]
    assert read("gaon_collective_quotes?select=*",buyer_token,expected_status=403)["code"] == "42501"
    for own, status, code in ((a,400,"22023"),(b,403,"42501")):
        result = rpc("accept_my_gaon_collective_quote",{
            "p_quote_id":own["quote_id"],"p_draft_id":own["draft_id"],"p_total_minor":own["total_minor"],
            "p_pickup_at":own["pickup_at"],"p_valid_until":own["valid_until"]
        },buyer_token,expected_status=status)
        assert result["code"] == code
    print("PASS #29 HTTP: private per-farmer fields, expired consent denial, guest and cross-farmer isolation")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--http-port", type=int, required=True)
    parser.add_argument("--socket-dir", type=Path, required=True)
    parser.add_argument("--database-name", required=True)
    parser.add_argument("--browser-frontend", help="Optional loopback Marketplace HTTP origin for browser QA")
    parser.add_argument("--read-load-evidence", type=Path,
                        help="Optional new JSON file for disposable PostgREST read load evidence")
    parser.add_argument("--commit-sha", help="Exact source commit for read load evidence")
    args = parser.parse_args()
    if args.read_load_evidence and not re.fullmatch(r"[0-9a-f]{40}", args.commit_sha or ""):
        parser.error("--read-load-evidence requires the exact --commit-sha")
    socket = args.socket_dir.resolve()
    if not socket.is_relative_to(Path("/tmp")) or not re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}", args.database_name):
        parser.error("Use the disposable synthetic database and its local Unix socket")
    secret = os.environ["PGRST_JWT_SECRET"].encode()

    def request(path, method, headers, body, token, expected_status):
        if token:
            headers["Authorization"] = "Bearer " + token
        request = Request(f"http://127.0.0.1:{args.http_port}/{path}", body, headers=headers, method=method)
        try:
            with urlopen(request, timeout=10) as response:
                status, payload = response.status, response.read()
        except HTTPError as error:
            with error:
                status, payload = error.code, error.read()
        acceptable = expected_status if isinstance(expected_status,tuple) else (expected_status,)
        assert status in acceptable, (path, status, payload)
        return json.loads(payload, parse_float=Decimal)

    def rpc(name, body, token=None, expected_status=200):
        headers = {"Content-Type": "application/json", "Content-Profile": "marketplace"}
        return request(f"rpc/{name}", "POST", headers, json.dumps(body).encode(), token, expected_status)

    def read(path, token=None, expected_status=200):
        return request(path, "GET", {"Accept-Profile": "marketplace"}, None, token, expected_status)

    with psycopg.connect(host=str(socket), hostaddr="", dbname=args.database_name,
                         user="gramsetu_test", autocommit=True) as db:
        assert rpc("list_new_local_discovery", {"p_pincode":"456001","p_limit":6}) == []
        assert rpc("list_new_local_discovery", {"p_pincode":"000001"}, expected_status=400)["code"] == "22023"
        exercise_ops_demand_signals(db, rpc, read, secret, args.http_port, args.browser_frontend)
        exercise_workspace_suggestions(db, rpc, read, secret, args.http_port, args.browser_frontend)
        exercise_registration_http(db, rpc, read, secret)
        exercise_transfer_reconciliation(db, rpc, secret)
        exercise_assisted_intake(db, rpc, secret)
        exercise_gaon_collective_quote_http(db, rpc, read, secret)
        exercise_gaon_saathi_checkout(db, rpc, secret)
        exercise_gaon_saathi_sandbox_submission(db, rpc, secret)
        exercise_checkout_current_price(db, rpc, secret)
        exercise_checkout_current_compliance(db, rpc, secret)
        exercise_franchise_pickup_quote(db, rpc, secret)
        exercise_franchise_pickup_lifecycle(db, rpc, secret)
        exercise_institutional_research_drafts(db, rpc, read, secret)
        exercise_wholesale_quote_privacy(db, rpc, secret)
        exercise_franchise_pickup_return(db, rpc, secret)
        exercise_franchise_return_work(db, rpc, secret)
        city_booking = exercise_franchise_pickup_submission(db, rpc, secret)
        exercise_sandbox_pickup_finance(db, rpc, secret)
        exercise_sandbox_pickup_finance_review_events(db, rpc, secret, args.http_port, args.browser_frontend)
        exercise_cod_shift_close(db, rpc, secret, args.http_port, args.browser_frontend)
        load_metrics = exercise_sandbox_pickup_operations_health(db, rpc, secret, args.http_port, args.browser_frontend)
        exercise_listing_draft(db, rpc, secret)
        exercise_return_custody_handoff(db, rpc, secret, args.http_port, args.browser_frontend)
        if args.browser_frontend:
            exercise_registration_browser(db, rpc, secret, args.http_port, args.browser_frontend)
        exercise_wholesale_buyer_intake(db, rpc, secret)
        exercise_franchise_centre_replacement(db, rpc, secret, city_booking)
        exercise_gaon_saathi_alternate_pickup(db, rpc, secret, args.http_port, args.browser_frontend)
        exercise_gaon_saathi_repair_quotes(db, rpc, secret, args.http_port, args.browser_frontend)
        exercise_gaon_saathi_rental(db, rpc, secret, args.http_port, args.browser_frontend)
        exercise_reviewed_franchise_handoff(db, rpc, secret, city_booking, args.http_port, args.browser_frontend)

    if args.read_load_evidence:
        evidence = {
            "schema_version": 1,
            "mode": "DISPOSABLE_SYNTHETIC_QA",
            "tested_commit": args.commit_sha,
            "transport": "LOOPBACK_POSTGREST",
            "timed_requests": sum(metric["samples"] for metric in load_metrics),
            "results": load_metrics,
        }
        with args.read_load_evidence.open("x", encoding="utf-8") as output:
            output.write(json.dumps(evidence, indent=2) + "\n")


if __name__ == "__main__":
    main()
