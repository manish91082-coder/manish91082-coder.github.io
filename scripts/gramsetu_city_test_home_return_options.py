"""Native decision #98 readback on an actual delivered synthetic HOME order."""
from hashlib import sha256

import psycopg


def exercise_city_test_home_return_options(db, order, buyer, outsider, verifier, ops):
    read = "SELECT marketplace.read_my_city_test_home_return_options(%s,%s,%s)"
    capacity = "marketplace.city_test_home_return_capacity"

    def one(sql, *args):
        return db.execute(sql, args).fetchone()[0]

    def as_user(user, sql=read, args=(order, "WRONG_ITEM", 1)):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user),))
            db.execute("SET LOCAL ROLE authenticated")
            result = one(sql, *args)
            db.execute("RESET ROLE")
            return result

    def denied(code, user, sql=read, args=(order, "WRONG_ITEM", 1)):
        try:
            as_user(user, sql, args)
        except psycopg.Error as exc:
            assert exc.sqlstate == code, str(exc)
        else:
            raise AssertionError("unexpected HOME return read")

    def snapshot():
        return one("""SELECT jsonb_build_array(
          (SELECT to_jsonb(o) FROM marketplace.orders o WHERE o.id=%s),
          (SELECT count(*) FROM marketplace.city_commercial_home_return_requests),
          (SELECT count(*) FROM marketplace.refunds), (SELECT count(*) FROM marketplace.payments),
          (SELECT count(*) FROM marketplace.inventory_movements),
          (SELECT count(*) FROM marketplace.partner_assignments))""", order)

    digest = sha256(b"synthetic independent reverse route review").hexdigest()
    baseline = snapshot()
    closed = dict(eligible=True, centreAvailable=False, homeAvailable=False,
                  buyerCollectionFeeMinor=0, bookingEnabled=False, testOnly=True)
    denied("42501", outsider)
    try:
        with db.transaction(force_rollback=True):
            db.execute("SET LOCAL ROLE anonymous")
            one(read, order, "WRONG_ITEM", 1)
    except psycopg.Error as exc:
        assert exc.sqlstate == "42501"
    else:
        raise AssertionError("unexpected anonymous HOME return read")
    denied("42501", buyer, f"SELECT count(*) FROM {capacity}", ())
    denied("22023", buyer, args=(order, "UNKNOWN", 1))
    assert as_user(buyer) == closed

    db.execute(f"""INSERT INTO {capacity}
      (order_id,reverse_route_evidence_sha256,verifier_id,ops_id,approved_at,starts_at,ends_at,valid_until,remaining_quantity)
      VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '2 minutes',
        clock_timestamp()+interval '4 minutes',clock_timestamp()+interval '5 minutes',1)""",
               (order, digest, verifier, ops))
    assert as_user(buyer) == dict(closed, homeAvailable=True)
    assert one(f"SELECT remaining_quantity FROM {capacity} WHERE order_id=%s", order) == 1
    assert as_user(buyer, args=(order, "DAMAGED", 2)) == dict(closed, eligible=False)
    for change in ("remaining_quantity=0", "revoked_at=clock_timestamp()"):
        with db.transaction(force_rollback=True):
            db.execute(f"UPDATE {capacity} SET {change} WHERE order_id=%s", (order,))
            assert as_user(buyer) == closed
    with db.transaction(force_rollback=True):
        db.execute("""UPDATE marketplace.city_commercial_home_address_reviews
          SET revoked_at=clock_timestamp() WHERE id=(SELECT address_review_id
          FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s)""", (order,))
        assert as_user(buyer) == closed
    assert snapshot() == baseline
    print("PASS #98 exact delivered HOME, independently reviewed free reverse capacity; absent, exhausted and revoked capacity/address deny; no booking or commerce writes")
