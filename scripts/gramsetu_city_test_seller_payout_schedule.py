"""Decision #100 using native synthetic reconciliation and explicit TEST calendar."""
from datetime import timedelta
from hashlib import sha256
from uuid import uuid4

import psycopg


def exercise_city_test_seller_payout_schedule(db, order, buyer, contract, packet):
    read = "SELECT marketplace.read_my_city_test_seller_payout_schedule(%s)"
    digest = sha256(b"test calendar and preference review").hexdigest()

    def one(sql, *args):
        return db.execute(sql, args).fetchone()[0]

    def call(user, sql, *args):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user),))
            db.execute("SET LOCAL ROLE authenticated")
            result = one(sql, *args)
            db.execute("RESET ROLE")
            return result

    def snapshot():
        return one("""SELECT jsonb_build_array(
          (SELECT count(*) FROM marketplace.payments),
          (SELECT count(*) FROM marketplace.refunds),
          (SELECT count(*) FROM marketplace.city_commercial_settlement_postings),
          (SELECT to_jsonb(a) FROM marketplace.city_commercial_settlement_allocations a WHERE a.order_id=%s)
        )""", order)

    seller = one("""SELECT user_id FROM marketplace.organisation_members
       WHERE organisation_id=%s AND membership_status='ACTIVE' AND member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
       ORDER BY user_id LIMIT 1""", contract["seller"])
    unmatched = dict(state="AWAITING_MATCH", cadence=None, plannedDate=None,
                     payoutStatus="NOT_PAID_BY_THIS_SYSTEM", testOnly=True)
    assert call(seller, read, order) == unmatched
    try:
        call(buyer, read, order)
    except psycopg.Error as error:
        assert error.sqlstate == "42501"
    else:
        raise AssertionError("buyer read an unrelated seller schedule")

    batch = call(contract["finance"], "SELECT marketplace.prepare_my_city_commercial_settlement_packet(%s,'test',true)", packet)
    assert call(seller, read, order) == unmatched
    db.execute("""INSERT INTO marketplace.city_commercial_settlement_ops_review_packets
      (batch_id,ops_actor,private_evidence_reference,independent_evidence_sha,valid_until)
      VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')""", (batch, contract["ops"], uuid4(), digest))
    assert call(contract["ops"], "SELECT marketplace.confirm_my_city_commercial_settlement_packet(%s,'test',true)", packet) == batch
    match_at = one("SELECT confirmed_at FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=%s", batch)
    next_day = one("SELECT (%s AT TIME ZONE 'Asia/Kolkata')::date+1", match_at)
    unchanged = snapshot()
    missing = dict(unmatched, state="CALENDAR_UNCONFIRMED", cadence="NEXT_BUSINESS_DAY")
    assert call(seller, read, order) == missing

    open_day = next_day + timedelta(days=1)
    db.execute("INSERT INTO marketplace.city_test_payout_calendar VALUES(%s,true,%s)", (open_day, digest))
    assert call(seller, read, order) == missing
    db.execute("INSERT INTO marketplace.city_test_payout_calendar VALUES(%s,false,%s)", (next_day, digest))
    assert call(seller, read, order) == dict(missing,state="PLANNED",plannedDate=open_day.isoformat())

    weekly = next_day + timedelta(days=4)
    weekly_open = weekly + timedelta(days=1)
    preference_sql = "INSERT INTO marketplace.city_test_seller_payout_preferences VALUES(%s,%s,%s,%s)"
    with db.transaction(force_rollback=True):
        db.execute(preference_sql, (contract["seller"], weekly.isoweekday(), match_at+timedelta(seconds=1), digest))
        assert call(seller, read, order) == dict(missing,state="PLANNED",plannedDate=open_day.isoformat())
    db.execute(preference_sql, (contract["seller"], weekly.isoweekday(), match_at, digest))
    db.execute("INSERT INTO marketplace.city_test_payout_calendar VALUES(%s,false,%s),(%s,true,%s)",
               (weekly, digest, weekly_open, digest))
    assert call(seller, read, order) == dict(missing,state="PLANNED",cadence="WEEKLY",plannedDate=weekly_open.isoformat())
    with db.transaction(force_rollback=True):
        db.execute("""UPDATE marketplace.organisation_members SET membership_status='SUSPENDED'
             WHERE organisation_id=%s AND user_id=%s""", (contract["seller"], seller))
        try:
            call(seller, read, order)
        except psycopg.Error as error:
            assert error.sqlstate == "42501"
        else:
            raise AssertionError("suspended seller retained schedule access")
    assert snapshot() == unchanged
    print("PASS #100 matched seller only, next working day and weekly holiday rollover, incomplete calendar closed, no payment or ledger mutation")
