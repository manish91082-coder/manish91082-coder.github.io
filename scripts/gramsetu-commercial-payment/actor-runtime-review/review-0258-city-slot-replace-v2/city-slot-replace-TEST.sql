-- Detached owner-only disposable City PICKUP review. No active role or runtime grant.
BEGIN;
DO $guard$ DECLARE r record;BEGIN
 IF current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR EXISTS(SELECT 1 FROM gramsetu_test_private.profiles) OR gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_releases WHERE mode='live') THEN RAISE EXCEPTION '0258 closed TEST predecessor required';END IF;
 FOR r IN SELECT * FROM(VALUES
 ('marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)','cf6e9741a8c799a807673d5315673e0338138850e8d8242dd6851c915c33d201','{postgres=X/postgres,authenticated=X/postgres,gs_live_actor_wrapper_owner=X/postgres}'),
 ('gramsetu_actor_private.read_exact_submit_replay(uuid,uuid,uuid,uuid,uuid,integer,jsonb,text)','96a28464459d405d83db34c6e640a0f5fb9ca700d03dd77a464b7bc61a0143af','{postgres=X/postgres,gs_live_actor_wrapper_owner=X/postgres}'),
 ('marketplace.city_commercial_checkout_is_current(uuid)','644afb5bd0a8df94b3d26edc6e0ac37b0a270db04da077d13a6145606f252a85','{postgres=X/postgres}')
 )v(sig,sha,acl) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')=r.sha AND proacl::text IS NOT DISTINCT FROM r.acl AND pg_get_userbyid(proowner)='postgres') THEN RAISE EXCEPTION '0258 predecessor drift %',r.sig;END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='marketplace.city_commercial_checkout_orders'::regclass AND tgname='commercial_checkout_immutable' AND tgfoid='marketplace.reject_city_commercial_checkout_rewrite()'::regprocedure AND tgtype=58)
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='marketplace.assisted_pickup_slot_holds'::regclass AND tgname='assisted_pickup_slot_holds_append_only' AND tgfoid='marketplace.reject_sandbox_journal_rewrite()'::regprocedure AND tgtype=58) THEN RAISE EXCEPTION '0258 immutable trigger predecessor drift';END IF;
END $guard$;
CREATE SCHEMA gramsetu_city_slot_review_private;
REVOKE ALL ON SCHEMA gramsetu_city_slot_review_private FROM PUBLIC,anonymous,authenticated;
CREATE TABLE gramsetu_city_slot_review_private.packets(
 packet_id uuid PRIMARY KEY,
 profile_id uuid NOT NULL REFERENCES gramsetu_test_private.profiles(id),
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 old_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 new_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 quote jsonb NOT NULL CHECK(jsonb_typeof(quote)='object'),
 terms_sha256 text NOT NULL CHECK(terms_sha256~'^[a-f0-9]{64}$'),
 review_sha256 text NOT NULL CHECK(review_sha256~'^[a-f0-9]{64}$'),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(old_slot_id<>new_slot_id), UNIQUE(order_id,request_id)
);
CREATE TABLE gramsetu_city_slot_review_private.changes(
 order_id uuid NOT NULL REFERENCES marketplace.city_commercial_checkout_orders(order_id),
 request_id uuid NOT NULL,
 packet_id uuid NOT NULL UNIQUE REFERENCES gramsetu_city_slot_review_private.packets(packet_id),
 revision integer NOT NULL CHECK(revision>0),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reservation_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slot_holds(stock_reservation_id),
 old_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 new_slot_id uuid NOT NULL REFERENCES marketplace.assisted_pickup_slots(id),
 old_quote jsonb NOT NULL CHECK(jsonb_typeof(old_quote)='object'),
 new_quote jsonb NOT NULL CHECK(jsonb_typeof(new_quote)='object'),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(old_slot_id<>new_slot_id), PRIMARY KEY(order_id,request_id),UNIQUE(order_id,revision)
);
ALTER TABLE gramsetu_city_slot_review_private.packets ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_city_slot_review_private.changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA gramsetu_city_slot_review_private FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER packets_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_city_slot_review_private.packets FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();
CREATE TRIGGER changes_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_city_slot_review_private.changes FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();

-- Preserve the original checkout request/quote independent of the current booking.
-- Post-change callers can never reinterpret the checkout idempotency key.
CREATE FUNCTION gramsetu_city_slot_review_private.original_quote_matches(p_order uuid,p_slot uuid,p_quote jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT COALESCE((SELECT x.old_slot_id=p_slot AND x.old_quote=p_quote FROM gramsetu_city_slot_review_private.changes x WHERE x.order_id=p_order AND x.revision=1),(SELECT c.pickup_slot_id=p_slot AND c.reviewed_quote=p_quote FROM marketplace.city_commercial_checkout_orders c WHERE c.order_id=p_order),false)
$$;
-- Only exact existing checked replay predicates are changed; no route or ACL.
DO $patch$ DECLARE d text;n text;old text;new text;BEGIN
 d:=pg_get_functiondef('marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)'::regprocedure);
 old:='saved.pickup_slot_id<>p_slot OR saved.quantity<>p_quantity OR saved.reviewed_quote IS DISTINCT FROM p_reviewed_quote';
 new:='saved.quantity<>p_quantity OR NOT gramsetu_city_slot_review_private.original_quote_matches(saved.order_id,p_slot,p_reviewed_quote)';
 IF (length(d)-length(replace(d,old,'')))/length(old)<>2 THEN RAISE EXCEPTION '0258 original replay patch mismatch';END IF;
 EXECUTE replace(d,old,new);
 d:=pg_get_functiondef('gramsetu_actor_private.read_exact_submit_replay(uuid,uuid,uuid,uuid,uuid,integer,jsonb,text)'::regprocedure);
 old:='v_saved.pickup_slot_id<>p_slot OR v_saved.quantity<>p_quantity'||chr(10)||' OR v_saved.reviewed_quote IS DISTINCT FROM p_quote';
 new:='v_saved.quantity<>p_quantity OR NOT gramsetu_city_slot_review_private.original_quote_matches(v_saved.order_id,p_slot,p_quote)';
 IF (length(d)-length(replace(d,old,'')))/length(old)<>1 THEN RAISE EXCEPTION '0258 signed replay patch mismatch';END IF;
 EXECUTE replace(d,old,new);
END $patch$;

-- A current booking row changes only from the exact append-only journal
-- AFTER INSERT trigger, with all nonbooking columns byte-semantically unchanged.
-- The stock hold, plan and original order/payment row are never rewritten.
CREATE FUNCTION gramsetu_city_slot_review_private.guard_checkout_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 IF pg_trigger_depth()<>2 OR (to_jsonb(NEW)-ARRAY['pickup_slot_id','reviewed_quote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['pickup_slot_id','reviewed_quote'])
 OR NOT EXISTS(SELECT 1 FROM gramsetu_city_slot_review_private.changes x WHERE x.order_id=OLD.order_id AND x.reservation_id=OLD.stock_reservation_id AND x.old_slot_id=OLD.pickup_slot_id AND x.new_slot_id=NEW.pickup_slot_id AND x.old_quote=OLD.reviewed_quote AND x.new_quote=NEW.reviewed_quote AND x.revision=(SELECT max(y.revision) FROM gramsetu_city_slot_review_private.changes y WHERE y.order_id=OLD.order_id))
 THEN RAISE EXCEPTION '0258 current booking journal required' USING ERRCODE='55000';END IF;RETURN NEW;
END $$;
CREATE FUNCTION gramsetu_city_slot_review_private.guard_hold_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 IF pg_trigger_depth()<>2 OR NEW.stock_reservation_id<>OLD.stock_reservation_id
 OR NOT EXISTS(SELECT 1 FROM gramsetu_city_slot_review_private.changes x JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=x.order_id WHERE x.reservation_id=OLD.stock_reservation_id AND c.pickup_slot_id=OLD.slot_id AND x.old_slot_id=OLD.slot_id AND x.new_slot_id=NEW.slot_id AND x.revision=(SELECT max(y.revision) FROM gramsetu_city_slot_review_private.changes y WHERE y.order_id=x.order_id))
 THEN RAISE EXCEPTION '0258 current hold journal required' USING ERRCODE='55000';END IF;RETURN NEW;
END $$;
DROP TRIGGER commercial_checkout_immutable ON marketplace.city_commercial_checkout_orders;
CREATE TRIGGER commercial_checkout_immutable BEFORE DELETE OR TRUNCATE ON marketplace.city_commercial_checkout_orders FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_checkout_rewrite();
CREATE TRIGGER commercial_checkout_update_guard BEFORE UPDATE ON marketplace.city_commercial_checkout_orders FOR EACH ROW EXECUTE FUNCTION gramsetu_city_slot_review_private.guard_checkout_update();
DROP TRIGGER assisted_pickup_slot_holds_append_only ON marketplace.assisted_pickup_slot_holds;
CREATE TRIGGER assisted_pickup_slot_holds_append_only BEFORE DELETE OR TRUNCATE ON marketplace.assisted_pickup_slot_holds FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER city_review_slot_hold_update_guard BEFORE UPDATE ON marketplace.assisted_pickup_slot_holds FOR EACH ROW EXECUTE FUNCTION gramsetu_city_slot_review_private.guard_hold_update();

CREATE FUNCTION gramsetu_city_slot_review_private.apply_change()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$BEGIN
 UPDATE marketplace.assisted_pickup_slots s SET remaining_capacity=remaining_capacity-1 WHERE s.id=NEW.new_slot_id AND s.slot_status='OPEN' AND marketplace.pickup_public_remaining(s)>0;
 IF NOT FOUND THEN RAISE EXCEPTION '0258 new slot unavailable' USING ERRCODE='55000';END IF;
 UPDATE marketplace.assisted_pickup_slot_holds SET slot_id=NEW.new_slot_id WHERE stock_reservation_id=NEW.reservation_id AND slot_id=NEW.old_slot_id;
 IF NOT FOUND THEN RAISE EXCEPTION '0258 original hold changed' USING ERRCODE='55000';END IF;
 UPDATE marketplace.city_commercial_checkout_orders SET pickup_slot_id=NEW.new_slot_id,reviewed_quote=NEW.new_quote WHERE order_id=NEW.order_id AND pickup_slot_id=NEW.old_slot_id AND reviewed_quote=NEW.old_quote;
 IF NOT FOUND THEN RAISE EXCEPTION '0258 original checkout changed' USING ERRCODE='55000';END IF;
 UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=remaining_capacity+1 WHERE id=NEW.old_slot_id AND remaining_capacity<capacity;
 IF NOT FOUND THEN RAISE EXCEPTION '0258 original capacity inconsistent' USING ERRCODE='55000';END IF;
 IF marketplace.city_commercial_checkout_is_current(NEW.order_id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0258 replaced checkout invalid' USING ERRCODE='55000';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER apply_change AFTER INSERT ON gramsetu_city_slot_review_private.changes FOR EACH ROW EXECUTE FUNCTION gramsetu_city_slot_review_private.apply_change();

-- Owner-only local reviewer creates packets from explicitly reviewed buyer terms.
-- Does not provide an auth/session/HTTP issuer: old signed slot profile fails
-- changed-slot payment/aftercare; a separate independently signed reissue is required.
CREATE FUNCTION gramsetu_city_slot_review_private.replace_reviewed(p_packet uuid,p_actor uuid,p_request uuid,p_quote jsonb,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a gramsetu_city_slot_review_private.packets;c marketplace.city_commercial_checkout_orders;o marketplace.orders;h marketplace.stock_reservations;pl marketplace.assisted_pickup_plans;n marketplace.assisted_pickup_slots;old marketplace.assisted_pickup_slots;s marketplace.city_commercial_offer_scopes;prior gramsetu_city_slot_review_private.changes;q jsonb;m jsonb;rev integer;
BEGIN
 IF session_user<>'postgres' OR current_database()!~'^gramsetu_stock_test_[a-f0-9]{12}$' OR p_actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR jsonb_typeof(p_quote) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION '0258 exact reviewed owner fixture required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM gramsetu_city_slot_review_private.packets WHERE packet_id=p_packet FOR SHARE;
 IF NOT FOUND OR a.actor_id<>p_actor OR a.request_id<>p_request OR a.quote IS DISTINCT FROM p_quote OR a.valid_until<=clock_timestamp() OR gramsetu_test_private.synthetic_actor_current(p_actor) IS DISTINCT FROM true THEN RAISE EXCEPTION '0258 exact packet denied' USING ERRCODE='42501';END IF;
 -- Original authenticated checkout and current actor are canonical; packet
 -- creator cannot override owner. Current profile must be the exact old slot.
 m:=gramsetu_test_private.profile_current('gs_live_customer_rpc');
 IF m->>'profile_id' IS DISTINCT FROM a.profile_id::text OR m->>'pickup_slot_id' IS DISTINCT FROM a.old_slot_id::text OR NOT(m->'lanes'->'gs_live_customer_rpc'->'actors' @> jsonb_build_array(p_actor::text)) THEN RAISE EXCEPTION '0258 old signed profile scope denied' USING ERRCODE='42501';END IF;
 SELECT x.* INTO o FROM marketplace.orders x JOIN marketplace.customer_profiles b ON b.id=x.customer_profile_id AND b.user_id=p_actor WHERE x.id=a.order_id FOR UPDATE OF x;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_buyer_current(o.customer_profile_id) THEN RAISE EXCEPTION '0258 current buyer denied' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT c FROM marketplace.city_commercial_checkout_orders WHERE order_id=o.id FOR UPDATE;
 IF c.mode<>'test' OR c.offer_scope_id::text IS DISTINCT FROM m->>'offer_scope_id' OR c.customer_profile_id<>o.customer_profile_id OR c.quantity<>1 OR c.amount_minor<>o.grand_total*100 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batch_orders WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id) THEN RAISE EXCEPTION '0258 only single TEST pickup' USING ERRCODE='42501';END IF;
 SELECT * INTO prior FROM gramsetu_city_slot_review_private.changes WHERE order_id=o.id AND request_id=p_request;
 IF FOUND THEN
  IF prior.packet_id<>a.packet_id OR prior.actor_id<>p_actor OR prior.new_quote IS DISTINCT FROM p_quote THEN RAISE EXCEPTION '0258 conflicting replay' USING ERRCODE='22023';END IF;
  RETURN prior.new_slot_id;
 END IF;
 IF o.order_status<>'SELLER_ACCEPTED' OR c.pickup_slot_id<>a.old_slot_id OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=o.id) THEN RAISE EXCEPTION '0258 accepted unpaid pre-pack required' USING ERRCODE='55000';END IF;
 PERFORM 1 FROM marketplace.order_lines WHERE order_id=o.id FOR UPDATE;
 SELECT * INTO STRICT h FROM marketplace.stock_reservations WHERE id=c.stock_reservation_id FOR UPDATE;
 SELECT * INTO STRICT pl FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=h.id FOR SHARE;
 PERFORM 1 FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=h.id AND slot_id=c.pickup_slot_id FOR UPDATE;
 IF NOT FOUND OR h.released_at IS NOT NULL OR h.consumed_at IS NOT NULL OR h.quantity<>c.quantity OR h.held_until<=clock_timestamp() OR pl.proof_expires_at<=clock_timestamp() THEN RAISE EXCEPTION '0258 original hold unavailable' USING ERRCODE='55000';END IF;
 -- Both slots acquired in stable UUID order, before canonical current check
 -- slot/lot shared locks; no replacement release or money change.
 PERFORM 1 FROM marketplace.assisted_pickup_slots WHERE id IN(a.old_slot_id,a.new_slot_id) ORDER BY id FOR UPDATE;
 SELECT * INTO STRICT old FROM marketplace.assisted_pickup_slots WHERE id=a.old_slot_id;
 SELECT * INTO STRICT n FROM marketplace.assisted_pickup_slots WHERE id=a.new_slot_id;
 IF old.pickup_location_id<>c.pickup_location_id OR n.pickup_location_id<>c.pickup_location_id OR old.remaining_capacity>=old.capacity OR n.slot_status<>'OPEN' OR marketplace.pickup_public_remaining(n)<=0 OR GREATEST(n.opens_at,clock_timestamp())>=n.closes_at OR n.closes_at<=clock_timestamp()+interval '1 minute' OR n.closes_at>LEAST(c.eligible_until,h.held_until,pl.proof_expires_at) OR marketplace.city_commercial_checkout_is_current(o.id) IS DISTINCT FROM true THEN RAISE EXCEPTION '0258 current capacity/window denied' USING ERRCODE='55000';END IF;
 SELECT * INTO STRICT s FROM marketplace.city_commercial_offer_scopes WHERE id=c.offer_scope_id FOR SHARE;
 IF s.mode<>'test' OR s.terms_sha256<>a.terms_sha256 OR c.reviewed_quote->>'terms_sha256'<>a.terms_sha256 OR c.reviewed_quote->>'revision'<>s.revision::text OR c.reviewed_quote->>'unit_price_minor'<>s.unit_price_minor::text OR c.reviewed_quote->>'tax_minor'<>(s.tax_per_unit_minor*c.quantity)::text OR c.reviewed_quote->>'pickup_fee_minor'<>s.pickup_fee_minor::text OR c.amount_minor<>(s.unit_price_minor+s.tax_per_unit_minor)*c.quantity+s.pickup_fee_minor OR NOT EXISTS(SELECT 1 FROM marketplace.seller_listings l WHERE l.id=c.listing_id AND l.unit_price*100=s.unit_price_minor AND l.currency='INR' AND l.listing_status IN ('PUBLISHED','SOLD_OUT') AND (l.price_valid_from IS NULL OR l.price_valid_from<=clock_timestamp()) AND (l.price_valid_until IS NULL OR l.price_valid_until>clock_timestamp()) FOR SHARE) THEN RAISE EXCEPTION '0258 economic/terms change requires separate review' USING ERRCODE='55000';END IF;
 -- Existing held last unit, not a second available stock requirement.
 q:=c.reviewed_quote||jsonb_build_object('pickup_slot_id',n.id,'opens_at',n.opens_at AT TIME ZONE 'UTC','closes_at',n.closes_at AT TIME ZONE 'UTC');
 IF q IS DISTINCT FROM p_quote THEN RAISE EXCEPTION '0258 reviewed quote changed' USING ERRCODE='55000';END IF;
 SELECT COALESCE(max(revision),0)+1 INTO rev FROM gramsetu_city_slot_review_private.changes WHERE order_id=o.id;
 INSERT INTO gramsetu_city_slot_review_private.changes(order_id,request_id,packet_id,revision,actor_id,reservation_id,old_slot_id,new_slot_id,old_quote,new_quote) VALUES(o.id,p_request,a.packet_id,rev,p_actor,h.id,old.id,n.id,c.reviewed_quote,q);
 RETURN n.id;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_city_slot_review_private FROM PUBLIC,anonymous,authenticated;
COMMIT;
