-- Franchise title-owned ART only, disposable test terminal and canonical stock.
-- No device enrolment from client, payment, cash, payout or tax invoice.
BEGIN;
CREATE TABLE marketplace.city_commercial_pos_test_authorizations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 title_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id), terminal_id uuid NOT NULL REFERENCES marketplace.city_pos_test_terminals(id), operator_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id), ops_id uuid NOT NULL REFERENCES neon_auth."user"(id), permission_sha256 text NOT NULL CHECK(permission_sha256~'^[0-9a-f]{64}$'),
 approved_at timestamptz NOT NULL CHECK(isfinite(approved_at)), valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)), max_quantity integer NOT NULL CHECK(max_quantity BETWEEN 1 AND 100), enabled boolean NOT NULL DEFAULT false, revoked_at timestamptz,
 CHECK(verifier_id<>ops_id AND approved_at<valid_until), CHECK(revoked_at IS NULL OR NOT enabled), UNIQUE(offer_scope_id,title_lot_id,terminal_id)
);
CREATE TABLE marketplace.city_commercial_pos_test_allocations(
 allotment_id uuid PRIMARY KEY REFERENCES marketplace.city_pos_stock_allotments(id) DEFERRABLE INITIALLY DEFERRED,
 authorization_id uuid NOT NULL REFERENCES marketplace.city_commercial_pos_test_authorizations(id), request_id uuid NOT NULL UNIQUE,
 operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), terminal_id uuid NOT NULL REFERENCES marketplace.city_pos_test_terminals(id),
 title_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id), listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id), quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100), unit_price_minor bigint NOT NULL CHECK(unit_price_minor>0), allocated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_pos_test_receipt_bindings(
 receipt_id uuid PRIMARY KEY REFERENCES marketplace.city_pos_synthetic_receipts(id) DEFERRABLE INITIALLY DEFERRED, allotment_id uuid NOT NULL REFERENCES marketplace.city_commercial_pos_test_allocations(allotment_id), operator_user_id uuid NOT NULL REFERENCES neon_auth."user"(id), terminal_id uuid NOT NULL REFERENCES marketplace.city_pos_test_terminals(id), quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100), recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE marketplace.city_commercial_pos_test_reconciliations(
 allotment_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_pos_test_allocations(allotment_id), close_id uuid NOT NULL UNIQUE, ops_actor uuid NOT NULL REFERENCES neon_auth."user"(id),
 recorded_quantity integer NOT NULL CHECK(recorded_quantity BETWEEN 0 AND 100), counted_quantity integer NOT NULL CHECK(counted_quantity BETWEEN 0 AND 100), evidence_ref uuid NOT NULL UNIQUE, physical_evidence_sha256 text NOT NULL CHECK(physical_evidence_sha256~'^[0-9a-f]{64}$'), recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_pos_test_authorizations','city_commercial_pos_test_allocations','city_commercial_pos_test_receipt_bindings','city_commercial_pos_test_reconciliations'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON TABLE marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 IF t<>'city_commercial_pos_test_authorizations' THEN EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t); END IF;
 END LOOP;
END $$;
CREATE TRIGGER commercial_pos_auth_guard BEFORE UPDATE OR DELETE ON marketplace.city_commercial_pos_test_authorizations FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_test_bookability();
CREATE TRIGGER commercial_pos_auth_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_pos_test_authorizations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
-- Must be called by the trusted local terminal bridge. Client-facing RPCs
-- are intentionally absent until actual device proof/authentication is reviewed.
CREATE FUNCTION marketplace.city_commercial_pos_test_scope_current(p_grant uuid,p_sale boolean,p_min_quantity integer) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE g marketplace.city_commercial_pos_test_authorizations; s marketplace.city_commercial_offer_scopes; b marketplace.city_commercial_retail_offer_bindings; member marketplace.organisation_members; term marketplace.city_pos_test_terminals;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_min_quantity IS NULL OR p_min_quantity NOT BETWEEN 0 AND 100 THEN RETURN false; END IF;
 SELECT * INTO g FROM marketplace.city_commercial_pos_test_authorizations WHERE id=p_grant FOR SHARE;
 IF NOT FOUND OR NOT g.enabled OR g.revoked_at IS NOT NULL OR g.approved_at>clock_timestamp() OR g.valid_until<=clock_timestamp() OR p_min_quantity>g.max_quantity THEN RETURN false; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=g.offer_scope_id FOR SHARE;
 SELECT * INTO b FROM marketplace.city_commercial_retail_offer_bindings WHERE offer_scope_id=s.id FOR SHARE;
 SELECT * INTO member FROM marketplace.organisation_members WHERE id=g.operator_member_id AND organisation_id=b.seller_of_record_id AND user_id IS NOT NULL AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR') FOR SHARE;
 SELECT * INTO term FROM marketplace.city_pos_test_terminals WHERE id=g.terminal_id AND operator_user_id=member.user_id AND terminal_status='ACTIVE' AND queue_marker_id IS NOT NULL FOR SHARE;
 IF s.id IS NULL OR s.mode<>'test' OR s.sale_model<>'FRANCHISE_RETAIL_OWNED' OR s.category_class<>'MP_ART_HANDLOOM' OR b.offer_scope_id IS NULL OR b.title_lot_id<>g.title_lot_id OR b.seller_operator_member_id<>g.operator_member_id OR (b.seller_of_record_id,b.invoice_issuer_id,b.merchandise_beneficiary_id,b.refund_owner_id) IS DISTINCT FROM (member.organisation_id,member.organisation_id,member.organisation_id,member.organisation_id) OR member.id IS NULL OR term.id IS NULL OR g.verifier_id=member.user_id OR g.ops_id=member.user_id OR s.tax_per_unit_minor<>0 OR NOT marketplace.lock_city_commercial_seller_current(member.organisation_id) OR NOT marketplace.city_commercial_offer_scope_is_current(s.id,p_sale) OR NOT marketplace.city_commercial_lot_is_current(g.title_lot_id,s.id,p_min_quantity) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.inventory_lots lot JOIN marketplace.inventory_locations loc ON loc.id=lot.inventory_location_id JOIN marketplace.seller_listings listing ON listing.id=s.listing_id JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id JOIN marketplace.fulfilment_handling_policies hp ON hp.product_sku_id=sku.id WHERE lot.id=g.title_lot_id AND lot.organisation_id=member.organisation_id AND loc.organisation_id=member.organisation_id AND loc.location_status='ACTIVE' AND lot.expires_on IS NULL AND lot.lot_status='AVAILABLE' AND listing.organisation_id=member.organisation_id AND listing.product_sku_id=sku.id AND listing.unit_price*100=s.unit_price_minor AND sku.category_code='ART' AND hp.verification_status='VERIFIED' AND hp.handling_class='AMBIENT' AND NOT hp.requires_lot_expiry FOR SHARE OF lot,loc,listing,sku,hp;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=g.ops_id AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=member.organisation_id AND user_id IN(g.verifier_id,g.ops_id) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 RETURN true;
END $$;
CREATE FUNCTION marketplace.allocate_city_commercial_pos_test(p_allotment uuid,p_request uuid,p_grant uuid,p_operator uuid,p_terminal uuid,p_marker uuid,p_quantity integer,p_confirmed boolean) RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE g marketplace.city_commercial_pos_test_authorizations; s marketplace.city_commercial_offer_scopes; prior marketplace.city_commercial_pos_test_allocations; saved uuid;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_confirmed IS DISTINCT FROM true OR p_allotment IS NULL OR p_request IS NULL OR p_marker IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'commercial_pos_confirmation_required' USING ERRCODE='22023'; END IF;
 PERFORM marketplace.require_city_pos_test_terminal(p_operator,p_terminal);
 PERFORM 1 FROM marketplace.city_pos_test_terminals WHERE id=p_terminal AND queue_marker_id=p_marker FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pos_terminal_marker_required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_allotment::text,125));
 SELECT * INTO prior FROM marketplace.city_commercial_pos_test_allocations WHERE allotment_id=p_allotment;
 IF FOUND THEN IF (prior.request_id,prior.authorization_id,prior.operator_user_id,prior.terminal_id,prior.quantity) IS DISTINCT FROM (p_request,p_grant,p_operator,p_terminal,p_quantity) THEN RAISE EXCEPTION 'commercial_pos_allocation_conflict' USING ERRCODE='22023'; END IF; RETURN p_allotment; END IF;
 SELECT * INTO g FROM marketplace.city_commercial_pos_test_authorizations WHERE id=p_grant AND terminal_id=p_terminal FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE id=g.operator_member_id AND user_id=p_operator AND membership_status='ACTIVE') THEN RAISE EXCEPTION 'commercial_pos_actor_required' USING ERRCODE='42501'; END IF;
 -- Canonical lot lock serializes online checkout with POS stock removal.
 PERFORM 1 FROM marketplace.inventory_lots WHERE id=g.title_lot_id FOR UPDATE;
 IF NOT marketplace.city_commercial_pos_test_scope_current(g.id,true,p_quantity) THEN RAISE EXCEPTION 'commercial_pos_current_title_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=g.offer_scope_id;
 INSERT INTO marketplace.city_commercial_pos_test_allocations(allotment_id,authorization_id,request_id,operator_user_id,terminal_id,title_lot_id,listing_id,quantity,unit_price_minor) VALUES(p_allotment,g.id,p_request,p_operator,p_terminal,g.title_lot_id,s.listing_id,p_quantity,s.unit_price_minor);
 saved:=marketplace.allocate_city_pos_test_terminal_stock(p_allotment,g.title_lot_id,s.listing_id,p_operator,p_terminal,p_quantity);
 IF saved<>p_allotment THEN RAISE EXCEPTION 'commercial_pos_allocation_mismatch' USING ERRCODE='55000'; END IF;
 RETURN saved;
END $$;
CREATE FUNCTION marketplace.replay_city_commercial_pos_test_receipt(p_receipt uuid,p_allotment uuid,p_operator uuid,p_terminal uuid,p_marker uuid,p_quantity integer) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE a marketplace.city_commercial_pos_test_allocations; binding marketplace.city_commercial_pos_test_receipt_bindings; result jsonb;
BEGIN
 PERFORM marketplace.require_city_pos_test_terminal(p_operator,p_terminal);
 PERFORM 1 FROM marketplace.city_pos_test_terminals WHERE id=p_terminal AND queue_marker_id=p_marker FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pos_terminal_marker_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_pos_test_allocations WHERE allotment_id=p_allotment AND operator_user_id=p_operator AND terminal_id=p_terminal FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pos_actor_required' USING ERRCODE='42501'; END IF;
 IF p_receipt IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'commercial_pos_receipt_confirmation_required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM marketplace.city_pos_stock_allotments WHERE id=p_allotment FOR UPDATE;
 SELECT * INTO binding FROM marketplace.city_commercial_pos_test_receipt_bindings WHERE receipt_id=p_receipt;
 IF FOUND THEN IF (binding.allotment_id,binding.operator_user_id,binding.terminal_id,binding.quantity) IS DISTINCT FROM (p_allotment,p_operator,p_terminal,p_quantity) THEN RAISE EXCEPTION 'commercial_pos_receipt_conflict' USING ERRCODE='22023'; END IF;
 ELSE
 IF NOT marketplace.city_commercial_pos_test_scope_current(a.authorization_id,false,0) THEN RAISE EXCEPTION 'commercial_pos_receipt_review_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_pos_test_receipt_bindings(receipt_id,allotment_id,operator_user_id,terminal_id,quantity) VALUES(p_receipt,p_allotment,p_operator,p_terminal,p_quantity);
 END IF;
 result:=marketplace.replay_city_pos_test_terminal_receipt(p_receipt,p_allotment,p_operator,p_terminal,p_quantity);
 IF (result->>'amount_minor')::bigint<>a.unit_price_minor*p_quantity THEN RAISE EXCEPTION 'commercial_pos_price_mismatch' USING ERRCODE='55000'; END IF;
 RETURN result||jsonb_build_object('test_only',true,'title_verified_at_allocation',true,'payment_recorded',false,'tax_invoice',false);
END $$;
-- Protect franchise-titled stock from generic 0123/0125 allocations; existing
-- synthetic non-commercial rows preserve their prior behavior.
CREATE FUNCTION marketplace.guard_city_commercial_pos_stock_allotment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_wholesale_title_conversions WHERE destination_lot_id=NEW.inventory_lot_id) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pos_test_allocations a WHERE a.allotment_id=NEW.id AND a.title_lot_id=NEW.inventory_lot_id AND a.listing_id=NEW.seller_listing_id AND a.operator_user_id=NEW.operator_user_id AND a.quantity=NEW.quantity AND a.unit_price_minor=NEW.unit_price*100 AND marketplace.city_commercial_pos_test_scope_current(a.authorization_id,true,a.quantity)) THEN RAISE EXCEPTION 'commercial_pos_title_gate_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_pos_title_allotment_guard BEFORE INSERT ON marketplace.city_pos_stock_allotments FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_pos_stock_allotment();
CREATE FUNCTION marketplace.city_commercial_pos_test_receipt_movement() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE a marketplace.city_commercial_pos_test_allocations;
BEGIN
 SELECT * INTO a FROM marketplace.city_commercial_pos_test_allocations WHERE allotment_id=NEW.allotment_id FOR SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NEW.operator_user_id<>a.operator_user_id OR NEW.amount*100<>a.unit_price_minor*NEW.quantity OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pos_test_receipt_bindings b WHERE b.receipt_id=NEW.id AND b.allotment_id=NEW.allotment_id AND b.operator_user_id=NEW.operator_user_id AND b.terminal_id=a.terminal_id AND b.quantity=NEW.quantity) OR NOT marketplace.city_commercial_pos_test_scope_current(a.authorization_id,false,0) THEN RAISE EXCEPTION 'commercial_pos_receipt_review_required' USING ERRCODE='55000'; END IF;
 -- One synthetic receipt converts reserved stock to canonical sold movement,
 -- no second quantity_available debit, no payment or real accounting journal.
 INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(a.title_lot_id,'RELEASE',NEW.quantity,'CITY_COMMERCIAL_POS_TEST_RECEIPT',NEW.id,NEW.operator_user_id),(a.title_lot_id,'DISPATCH',-NEW.quantity,'CITY_COMMERCIAL_POS_TEST_RECEIPT',NEW.id,NEW.operator_user_id);
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_pos_receipt_movement AFTER INSERT ON marketplace.city_pos_synthetic_receipts FOR EACH ROW EXECUTE FUNCTION marketplace.city_commercial_pos_test_receipt_movement();
CREATE FUNCTION marketplace.close_city_commercial_pos_test(p_close uuid,p_allotment uuid,p_ops uuid,p_expected_recorded integer,p_counted integer,p_evidence_ref uuid,p_evidence_sha256 text,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE a marketplace.city_commercial_pos_test_allocations; g marketplace.city_commercial_pos_test_authorizations; prior marketplace.city_commercial_pos_test_reconciliations; recorded integer; result jsonb;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_close IS NULL OR p_evidence_ref IS NULL OR p_evidence_sha256 IS NULL OR p_evidence_sha256!~'^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true OR p_expected_recorded IS NULL OR p_counted IS NULL THEN RAISE EXCEPTION 'commercial_pos_close_confirmation_required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p_ops AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pos_ops_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_pos_stock_allotments WHERE id=p_allotment FOR UPDATE;
 SELECT * INTO a FROM marketplace.city_commercial_pos_test_allocations WHERE allotment_id=p_allotment FOR SHARE;
 SELECT * INTO g FROM marketplace.city_commercial_pos_test_authorizations WHERE id=a.authorization_id FOR SHARE;
 IF a.allotment_id IS NULL OR p_ops=a.operator_user_id OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=(SELECT organisation_id FROM marketplace.inventory_lots WHERE id=a.title_lot_id) AND user_id=p_ops AND membership_status='ACTIVE') THEN RAISE EXCEPTION 'commercial_pos_independent_ops_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_pos_test_reconciliations WHERE allotment_id=p_allotment;
 IF FOUND THEN IF (prior.close_id,prior.ops_actor,prior.recorded_quantity,prior.counted_quantity,prior.evidence_ref,prior.physical_evidence_sha256) IS DISTINCT FROM (p_close,p_ops,p_expected_recorded,p_counted,p_evidence_ref,p_evidence_sha256) THEN RAISE EXCEPTION 'commercial_pos_close_conflict' USING ERRCODE='22023'; END IF; ELSE
 SELECT coalesce(sum(quantity),0)::integer INTO recorded FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=p_allotment;
 IF p_expected_recorded<>recorded OR p_counted+recorded<>a.quantity OR p_counted<0 OR NOT marketplace.city_commercial_pos_test_scope_current(g.id,false,0) THEN RAISE EXCEPTION 'commercial_pos_close_review_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_pos_test_reconciliations(allotment_id,close_id,ops_actor,recorded_quantity,counted_quantity,evidence_ref,physical_evidence_sha256) VALUES(p_allotment,p_close,p_ops,recorded,p_counted,p_evidence_ref,p_evidence_sha256);
 END IF;
 result:=marketplace.close_city_pos_test_terminal_allotment(p_close,p_allotment,p_ops,p_counted,p_evidence_ref,true);
 RETURN result||jsonb_build_object('test_only',true,'payment_recorded',false);
END $$;
CREATE FUNCTION marketplace.guard_city_commercial_pos_close() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_pos_test_allocations WHERE allotment_id=NEW.allotment_id) AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pos_test_reconciliations r WHERE r.allotment_id=NEW.allotment_id AND r.close_id=NEW.id AND r.ops_actor=NEW.operations_user_id AND r.recorded_quantity=NEW.receipt_quantity AND r.counted_quantity=NEW.physical_quantity AND r.evidence_ref=NEW.evidence_ref) THEN RAISE EXCEPTION 'commercial_pos_close_review_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER commercial_pos_close_guard BEFORE INSERT ON marketplace.city_pos_test_closures FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_pos_close();
-- Separate protected role queue: no terminal ID, marker, private grant evidence,
-- customer/payment information or implied device capability.
CREATE FUNCTION marketplace.list_my_city_commercial_pos_test_work(p_role text,p_limit integer DEFAULT 20) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); r record; rows jsonb:='[]'; status text;
BEGIN
 IF current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL OR p_role IS NULL OR p_role NOT IN('SELLER','OPS') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'commercial_pos_view_scope_required' USING ERRCODE='42501'; END IF;
 IF p_role='OPS' AND NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'commercial_pos_view_scope_required' USING ERRCODE='42501'; END IF;
 FOR r IN SELECT a.allotment_id,a.authorization_id,a.operator_user_id,a.quantity,a.unit_price_minor,lot.organisation_id,sku.product_name,loc.location_name,coalesce((SELECT sum(quantity)::integer FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=a.allotment_id),0) AS recorded,closure.physical_quantity,closure.id AS close_id
 FROM marketplace.city_commercial_pos_test_allocations a JOIN marketplace.inventory_lots lot ON lot.id=a.title_lot_id JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id JOIN marketplace.inventory_locations loc ON loc.id=lot.inventory_location_id LEFT JOIN marketplace.city_pos_test_closures closure ON closure.allotment_id=a.allotment_id
 WHERE (p_role='OPS' OR (a.operator_user_id=actor AND marketplace.city_pos_test_allocated_operator_active(a.allotment_id,actor))) ORDER BY a.allocated_at DESC,a.allotment_id LIMIT p_limit
 LOOP
 status:=CASE WHEN r.close_id IS NOT NULL THEN 'CLOSED' WHEN marketplace.city_commercial_pos_test_scope_current(r.authorization_id,false,0) THEN 'COUNT_REQUIRED' ELSE 'REVIEW_REQUIRED' END;
 rows:=rows||jsonb_build_array(jsonb_build_object('allotment_id',r.allotment_id,'product_name',r.product_name,'site_name',r.location_name,'allocated_quantity',r.quantity,'recorded_quantity',r.recorded,'held_quantity',CASE WHEN r.close_id IS NULL THEN r.quantity-r.recorded ELSE 0 END,'returned_quantity',coalesce(r.physical_quantity,0),'unit_price_minor',r.unit_price_minor,'status',status,'can_reconcile',p_role='OPS' AND status='COUNT_REQUIRED' AND actor<>r.operator_user_id AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=r.organisation_id AND user_id=actor AND membership_status='ACTIVE')));
 END LOOP;
 RETURN jsonb_build_object('test_only',true,'actor_id',actor,'role',p_role,'rows',rows);
END $$;
CREATE FUNCTION marketplace.confirm_city_commercial_pos_test_reconciliation(p_close uuid,p_allotment uuid,p_expected_allocated integer,p_expected_recorded integer,p_counted integer,p_evidence_ref uuid,p_evidence_sha256 text,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=marketplace.current_auth_user_id(); allocated integer;
BEGIN
 IF actor IS NULL OR p_expected_allocated IS NULL THEN RAISE EXCEPTION 'commercial_pos_ops_required' USING ERRCODE='42501'; END IF;
 SELECT quantity INTO allocated FROM marketplace.city_pos_stock_allotments WHERE id=p_allotment FOR UPDATE;
 IF allocated IS DISTINCT FROM p_expected_allocated THEN RAISE EXCEPTION 'commercial_pos_stale_count' USING ERRCODE='55000'; END IF;
 RETURN marketplace.close_city_commercial_pos_test(p_close,p_allotment,actor,p_expected_recorded,p_counted,p_evidence_ref,p_evidence_sha256,p_confirmed);
END $$;
REVOKE ALL ON FUNCTION marketplace.list_my_city_commercial_pos_test_work(text,integer),marketplace.confirm_city_commercial_pos_test_reconciliation(uuid,uuid,integer,integer,integer,uuid,text,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_pos_test_work(text,integer),marketplace.confirm_city_commercial_pos_test_reconciliation(uuid,uuid,integer,integer,integer,uuid,text,boolean) TO authenticated;
REVOKE ALL ON FUNCTION marketplace.city_commercial_pos_test_scope_current(uuid,boolean,integer),marketplace.allocate_city_commercial_pos_test(uuid,uuid,uuid,uuid,uuid,uuid,integer,boolean),marketplace.replay_city_commercial_pos_test_receipt(uuid,uuid,uuid,uuid,uuid,integer),marketplace.close_city_commercial_pos_test(uuid,uuid,uuid,integer,integer,uuid,text,boolean),marketplace.guard_city_commercial_pos_stock_allotment(),marketplace.city_commercial_pos_test_receipt_movement(),marketplace.guard_city_commercial_pos_close() FROM PUBLIC,anonymous,authenticated;
COMMIT;
