-- Detached E08 TEST-only discrepancy shift review. No money, payment, hold or payout mutation.
BEGIN;
CREATE SCHEMA gramsetu_e08_cash_review;
REVOKE ALL ON SCHEMA gramsetu_e08_cash_review FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_e08_cash_review.closes(
 id uuid PRIMARY KEY, order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 finance_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.payment_events(id),
 expected_minor bigint NOT NULL CHECK(expected_minor>0),observed_minor bigint NOT NULL CHECK(observed_minor>=0),
 finance_id uuid NOT NULL REFERENCES neon_auth."user"(id),ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 review_sha text NOT NULL CHECK(review_sha~'^[a-f0-9]{64}$'),closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(finance_id<>ops_id AND expected_minor<>observed_minor)
);
CREATE TABLE gramsetu_e08_cash_review.corrections(
 close_id uuid PRIMARY KEY REFERENCES gramsetu_e08_cash_review.closes(id),
 counted_after_minor bigint NOT NULL CHECK(counted_after_minor>0),
 receiver_id uuid NOT NULL REFERENCES neon_auth."user"(id),finance_id uuid NOT NULL REFERENCES neon_auth."user"(id),ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 correction_sha text NOT NULL CHECK(correction_sha~'^[a-f0-9]{64}$'),reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(receiver_id<>finance_id AND receiver_id<>ops_id AND finance_id<>ops_id)
);
CREATE TABLE gramsetu_e08_cash_review.retests(
 close_id uuid PRIMARY KEY REFERENCES gramsetu_e08_cash_review.corrections(close_id),
 new_order_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 finance_event_id uuid NOT NULL UNIQUE REFERENCES marketplace.payment_events(id),
 finance_id uuid NOT NULL REFERENCES neon_auth."user"(id),ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha text NOT NULL CHECK(evidence_sha~'^[a-f0-9]{64}$'),reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK(finance_id<>ops_id)
);
DO $$ DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['closes','corrections','retests'] LOOP
 EXECUTE format('ALTER TABLE gramsetu_e08_cash_review.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON gramsetu_e08_cash_review.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_e08_cash_review.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t);
 END LOOP;END $$;
CREATE FUNCTION gramsetu_e08_cash_review.review_current(p_finance uuid,p_ops uuid,p_order uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' AND p_finance<>p_ops AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_finance AND platform_role='FINANCE' AND revoked_at IS NULL)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p_ops AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 AND EXISTS(SELECT 1 FROM marketplace.city_commercial_center_cash_orders co JOIN marketplace.city_commercial_center_cash_authorizations a ON a.id=co.authorization_id JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=co.order_id
  WHERE co.order_id=p_order AND c.mode='test' AND a.finance_reviewer_id=p_finance AND a.ops_approver_id=p_ops AND co.buyer_user_id NOT IN(p_finance,p_ops))
$$;
CREATE FUNCTION gramsetu_e08_cash_review.guard_row() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE c gramsetu_e08_cash_review.closes;j marketplace.city_commercial_center_cash_journal;other_order marketplace.city_commercial_checkout_orders;orig marketplace.city_commercial_checkout_orders;
BEGIN
 IF TG_TABLE_NAME='closes' THEN
  SELECT * INTO j FROM marketplace.city_commercial_center_cash_journal WHERE payment_event_id=NEW.finance_event_id AND order_id=NEW.order_id AND event_type='FINANCE_DISCREPANCY';
  IF NOT FOUND OR (j.expected_minor,j.observed_minor,j.actor_user_id) IS DISTINCT FROM(NEW.expected_minor,NEW.observed_minor,NEW.finance_id) OR NOT gramsetu_e08_cash_review.review_current(NEW.finance_id,NEW.ops_id,NEW.order_id)
  OR NOT EXISTS(SELECT FROM marketplace.city_commercial_center_cash_orders co JOIN marketplace.payments p ON p.id=co.payment_id WHERE co.order_id=NEW.order_id AND p.payment_status='PENDING') THEN RAISE EXCEPTION 'cash_discrepancy_close_denied' USING ERRCODE='55000';END IF;
 ELSE
  SELECT * INTO c FROM gramsetu_e08_cash_review.closes WHERE id=NEW.close_id FOR SHARE;
  IF c.id IS NULL OR (NEW.finance_id,NEW.ops_id) IS DISTINCT FROM(c.finance_id,c.ops_id) OR NOT gramsetu_e08_cash_review.review_current(c.finance_id,c.ops_id,c.order_id) THEN RAISE EXCEPTION 'cash_discrepancy_review_denied' USING ERRCODE='55000';END IF;
  IF TG_TABLE_NAME='corrections' THEN
   IF NEW.counted_after_minor<>c.expected_minor OR NOT EXISTS(SELECT FROM marketplace.city_commercial_center_cash_orders co JOIN marketplace.city_commercial_center_cash_authorizations a ON a.id=co.authorization_id JOIN marketplace.organisation_members m ON m.id=a.receiver_member_id WHERE co.order_id=c.order_id AND m.user_id=NEW.receiver_id AND m.membership_status='ACTIVE') THEN RAISE EXCEPTION 'cash_discrepancy_correction_denied' USING ERRCODE='55000';END IF;
  ELSE
   SELECT * INTO other_order FROM marketplace.city_commercial_checkout_orders WHERE order_id=NEW.new_order_id;SELECT * INTO orig FROM marketplace.city_commercial_checkout_orders WHERE order_id=c.order_id;
   SELECT * INTO j FROM marketplace.city_commercial_center_cash_journal WHERE payment_event_id=NEW.finance_event_id AND order_id=NEW.new_order_id AND event_type='FINANCE_MATCHED';
   IF other_order.order_id IS NULL OR NEW.new_order_id=c.order_id OR other_order.mode<>'test' OR (other_order.offer_scope_id,other_order.pickup_location_id,other_order.amount_minor) IS DISTINCT FROM(orig.offer_scope_id,orig.pickup_location_id,c.expected_minor) OR j.payment_event_id IS NULL OR j.expected_minor<>c.expected_minor OR j.observed_minor<>c.expected_minor OR j.actor_user_id<>NEW.finance_id OR NOT gramsetu_e08_cash_review.review_current(NEW.finance_id,NEW.ops_id,NEW.new_order_id) THEN RAISE EXCEPTION 'cash_discrepancy_retest_denied' USING ERRCODE='55000';END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER discrepancy_close_guard BEFORE INSERT ON gramsetu_e08_cash_review.closes FOR EACH ROW EXECUTE FUNCTION gramsetu_e08_cash_review.guard_row();
CREATE TRIGGER discrepancy_correction_guard BEFORE INSERT ON gramsetu_e08_cash_review.corrections FOR EACH ROW EXECUTE FUNCTION gramsetu_e08_cash_review.guard_row();
CREATE TRIGGER discrepancy_retest_guard BEFORE INSERT ON gramsetu_e08_cash_review.retests FOR EACH ROW EXECUTE FUNCTION gramsetu_e08_cash_review.guard_row();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_e08_cash_review FROM PUBLIC,anonymous,authenticated;
COMMIT;
