-- Whole, physically segregated, already-paid wholesale custody-lot title conversion.
-- No supplier payment initiation, offer, stock receipt, or extra proceeds entitlement.
BEGIN;
ALTER TABLE marketplace.inventory_movements DROP CONSTRAINT inventory_movements_movement_type_check;
ALTER TABLE marketplace.inventory_movements ADD CONSTRAINT inventory_movements_movement_type_check
 CHECK(movement_type IN ('RECEIVE','RESERVE','RELEASE','PICK','DISPATCH','RETURN','DAMAGE','ADJUSTMENT','RECALL','TITLE_OUT','TITLE_IN'));
CREATE TABLE marketplace.city_commercial_wholesale_purchase_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
 source_offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 origin_supply_link_id uuid NOT NULL REFERENCES marketplace.city_commercial_origin_supply_links(id),
 transfer_id uuid NOT NULL REFERENCES marketplace.inventory_transfer_receipts(transfer_id),
 seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 franchise_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 franchise_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 franchise_merchant_scope_id uuid NOT NULL REFERENCES marketplace.commercial_merchant_seller_scopes(id),
 mode text NOT NULL CHECK(mode IN('test','live')),
 accepted_quantity integer NOT NULL CHECK(accepted_quantity BETWEEN 1 AND 100000),
 unit_minor bigint NOT NULL CHECK(unit_minor BETWEEN 1 AND 999999999),
 paid_minor bigint NOT NULL CHECK(paid_minor>0),
 currency text NOT NULL CHECK(currency='INR'),
 purchase_contract_sha256 text NOT NULL CHECK(purchase_contract_sha256~'^[0-9a-f]{64}$'),
 supplier_invoice_sha256 text NOT NULL CHECK(supplier_invoice_sha256~'^[0-9a-f]{64}$'),
 physical_segregation_sha256 text NOT NULL CHECK(physical_segregation_sha256~'^[0-9a-f]{64}$'),
 payment_reference_sha256 text NOT NULL UNIQUE CHECK(payment_reference_sha256~'^[0-9a-f]{64}$'),
 private_evidence_reference uuid NOT NULL UNIQUE,
 finance_verified_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 payment_reconciled_at timestamptz NOT NULL CHECK(isfinite(payment_reconciled_at)),
 evidence_verified_at timestamptz NOT NULL CHECK(isfinite(evidence_verified_at)),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 title_authorized boolean NOT NULL DEFAULT false,
 revoked_at timestamptz,
 CHECK(seller_organisation_id<>franchise_organisation_id AND paid_minor=unit_minor*accepted_quantity
  AND payment_reconciled_at<=evidence_verified_at AND evidence_verified_at<expires_at),
 CHECK(revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at>=evidence_verified_at))
);
CREATE UNIQUE INDEX city_commercial_wholesale_one_current_purchase ON marketplace.city_commercial_wholesale_purchase_evidence(source_lot_id) WHERE revoked_at IS NULL;
CREATE TABLE marketplace.city_commercial_wholesale_title_conversions (
 purchase_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_wholesale_purchase_evidence(id),
 source_lot_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_lots(id),
 destination_lot_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_lots(id),
 approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 request_id uuid NOT NULL,
 quantity integer NOT NULL CHECK(quantity>0),
 converted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(source_lot_id<>destination_lot_id),
 UNIQUE(approved_by,request_id)
);
ALTER TABLE marketplace.city_commercial_wholesale_purchase_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_wholesale_purchase_evidence FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_wholesale_title_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_wholesale_title_conversions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_wholesale_purchase_evidence,marketplace.city_commercial_wholesale_title_conversions FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_wholesale_evidence_immutable BEFORE UPDATE OR DELETE ON marketplace.city_commercial_wholesale_purchase_evidence
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_franchise_retail_review();
CREATE TRIGGER city_commercial_wholesale_evidence_no_truncate BEFORE TRUNCATE ON marketplace.city_commercial_wholesale_purchase_evidence
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER city_commercial_wholesale_title_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_wholesale_title_conversions
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();

-- Every title child inherits upstream recall/expiry (and the existing 0021
-- transfer trigger then propagates to any custody descendants). No owner rewrite.
CREATE FUNCTION marketplace.propagate_city_commercial_wholesale_lot_hold()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace AS $$
BEGIN
 UPDATE marketplace.inventory_lots child SET lot_status=NEW.lot_status
 FROM marketplace.city_commercial_wholesale_title_conversions t
 WHERE t.source_lot_id=NEW.id AND child.id=t.destination_lot_id
 AND child.lot_status<>'RECALLED' AND child.lot_status<>NEW.lot_status;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_wholesale_propagate_lot_hold AFTER UPDATE OF lot_status ON marketplace.inventory_lots
 FOR EACH ROW WHEN(OLD.lot_status IS DISTINCT FROM NEW.lot_status AND NEW.lot_status IN('RECALLED','EXPIRED'))
 EXECUTE FUNCTION marketplace.propagate_city_commercial_wholesale_lot_hold();

-- Trusted provenance remains necessary even when original source lot is closed
-- after title conversion. Role/claim/evidence/location/handling are checked;
-- this is not a public offer or automatic eligibility in legacy 0148 listing.
CREATE FUNCTION marketplace.city_commercial_wholesale_title_lot_is_current(p_lot uuid,p_org uuid,p_location uuid,p_merchant_scope uuid,p_mode text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT EXISTS(SELECT 1
 FROM marketplace.city_commercial_wholesale_title_conversions t
 JOIN marketplace.city_commercial_wholesale_purchase_evidence p ON p.id=t.purchase_id AND p.source_lot_id=t.source_lot_id
 JOIN marketplace.inventory_lots child ON child.id=t.destination_lot_id AND child.organisation_id=p.franchise_organisation_id
 JOIN marketplace.inventory_lots source ON source.id=t.source_lot_id AND source.organisation_id=p.seller_organisation_id AND source.product_sku_id=child.product_sku_id
 JOIN marketplace.city_commercial_lot_evidence ev ON ev.lot_id=source.id AND ev.origin_supply_link_id=p.origin_supply_link_id AND ev.transfer_id=p.transfer_id
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=p.origin_supply_link_id AND supply.seller_organisation_id=p.seller_organisation_id AND supply.product_sku_id=child.product_sku_id
 JOIN marketplace.origin_claims origin ON origin.id=supply.origin_claim_id AND origin.product_sku_id=child.product_sku_id AND origin.producer_site_id=supply.producer_site_id
 JOIN marketplace.product_skus sku ON sku.id=child.product_sku_id
 JOIN marketplace.inventory_transfer_receipts receipt ON receipt.transfer_id=p.transfer_id AND receipt.destination_lot_id=source.id
 JOIN marketplace.inventory_transfer_dispatches dispatch ON dispatch.transfer_id=receipt.transfer_id
 JOIN marketplace.inventory_lots upstream ON upstream.id=dispatch.source_lot_id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id
 WHERE child.id=p_lot AND child.organisation_id=p_org AND child.inventory_location_id=p_location
 AND p.franchise_location_id=p_location AND p.franchise_merchant_scope_id=p_merchant_scope AND p.mode=p_mode
 AND p.revoked_at IS NULL AND p.expires_at>clock_timestamp() AND source.lot_status='CLOSED' AND source.quantity_available=0 AND upstream.lot_status NOT IN('RECALLED','EXPIRED','QUARANTINE')
 AND child.lot_status='AVAILABLE' AND child.quantity_received=t.quantity AND child.quantity_available>=0
 AND (child.manufactured_on,child.expires_on) IS NOT DISTINCT FROM (source.manufactured_on,source.expires_on)
 AND (child.expires_on IS NULL OR child.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
 AND (NOT handling.requires_lot_expiry OR child.expires_on IS NOT NULL)
 AND handling.verification_status='VERIFIED' AND handling.handling_class='AMBIENT' AND sku.product_status='ACTIVE'
 AND receipt.received_intact AND receipt.disposition='AVAILABLE' AND dispatch.quantity=t.quantity
 AND ev.revoked_at IS NULL AND supply.revoked_at IS NULL AND supply.expires_at>clock_timestamp()
 AND origin.claim_status='VERIFIED' AND (origin.valid_until IS NULL OR origin.valid_until>=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
 AND marketplace.city_commercial_producer_site_is_current(supply.producer_organisation_id,supply.producer_site_id)
 AND marketplace.city_commercial_franchise_retail_scope_is_current(p_org,p_location,p_merchant_scope,p_mode)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.finance_verified_by AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=p.evidence_verified_at)
 AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=t.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 AND marketplace.commercial_finance_review_current(supply.verified_by,supply.approved_by,supply.approved_at)
 AND marketplace.commercial_finance_review_current(ev.verified_by,ev.approved_by,ev.approved_at))
$$;

-- Transactional title eligibility for later retail offer/checkout writer.
-- Lock merchant/actor before immutable provenance, then upstream→source→child
-- to match recall propagation. No retail offer is created by this migration.
CREATE FUNCTION marketplace.lock_city_commercial_wholesale_title_lot_current(p_lot uuid,p_org uuid,p_location uuid,p_merchant_scope uuid,p_mode text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE p marketplace.city_commercial_wholesale_purchase_evidence; t marketplace.city_commercial_wholesale_title_conversions; d marketplace.inventory_transfer_dispatches; s marketplace.city_commercial_origin_supply_links;
BEGIN
 IF NOT marketplace.lock_city_commercial_franchise_retail_scope_current(p_org,p_location,p_merchant_scope,p_mode) THEN RETURN false; END IF;
 SELECT * INTO t FROM marketplace.city_commercial_wholesale_title_conversions WHERE destination_lot_id=p_lot FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_wholesale_purchase_evidence WHERE id=t.purchase_id FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_origin_supply_links WHERE id=p.origin_supply_link_id FOR SHARE;
 PERFORM 1 FROM marketplace.origin_claims WHERE id=s.origin_claim_id FOR SHARE;
 PERFORM 1 FROM marketplace.city_commercial_lot_evidence WHERE lot_id=t.source_lot_id FOR SHARE;
 PERFORM 1 FROM marketplace.inventory_transfer_receipts WHERE transfer_id=p.transfer_id FOR SHARE;
 SELECT * INTO d FROM marketplace.inventory_transfer_dispatches WHERE transfer_id=p.transfer_id FOR SHARE;
 IF NOT marketplace.lock_city_commercial_producer_site_current(s.producer_organisation_id,s.producer_site_id) THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id IN(p.finance_verified_by,t.approved_by,s.verified_by,s.approved_by)
 OR user_id IN(SELECT verified_by FROM marketplace.city_commercial_lot_evidence WHERE lot_id=t.source_lot_id)
 OR user_id IN(SELECT approved_by FROM marketplace.city_commercial_lot_evidence WHERE lot_id=t.source_lot_id) ORDER BY id FOR SHARE;
 PERFORM 1 FROM marketplace.product_skus WHERE id=s.product_sku_id FOR SHARE;
 PERFORM 1 FROM marketplace.fulfilment_handling_policies WHERE product_sku_id=s.product_sku_id FOR SHARE;
 PERFORM 1 FROM marketplace.inventory_lots WHERE id=d.source_lot_id FOR SHARE;
 PERFORM 1 FROM marketplace.inventory_lots WHERE id=t.source_lot_id FOR SHARE;
 PERFORM 1 FROM marketplace.inventory_lots WHERE id=p_lot FOR SHARE;
 RETURN marketplace.city_commercial_wholesale_title_lot_is_current(p_lot,p_org,p_location,p_merchant_scope,p_mode);
END $$;

CREATE FUNCTION marketplace.convert_city_commercial_wholesale_title(p_purchase_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); p marketplace.city_commercial_wholesale_purchase_evidence;
 scope marketplace.city_commercial_offer_scopes; src marketplace.inventory_lots; prior marketplace.city_commercial_wholesale_title_conversions;
 child uuid;
BEGIN
 IF actor IS NULL OR p_purchase_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'city_wholesale_title_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_wholesale_purchase_evidence WHERE id=p_purchase_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_wholesale_purchase_unavailable' USING ERRCODE='42501'; END IF;
 -- Payment evidence and exact scope/mode must be already trusted; this RPC
 -- cannot insert or modify either, initiate payment, or approve an offer.
 SELECT * INTO scope FROM marketplace.city_commercial_offer_scopes WHERE id=p.source_offer_scope_id FOR SHARE;
 IF NOT FOUND OR scope.origin_supply_link_id<>p.origin_supply_link_id OR scope.mode<>p.mode
 OR NOT marketplace.commercial_payment_mode_matches_database(p.mode)
 OR NOT marketplace.lock_city_commercial_franchise_retail_scope_current(p.franchise_organisation_id,p.franchise_location_id,p.franchise_merchant_scope_id,p.mode)
 THEN RAISE EXCEPTION 'city_wholesale_retail_scope_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_wholesale_purchase_evidence WHERE id=p_purchase_id FOR UPDATE;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id IN(actor,p.finance_verified_by) ORDER BY id FOR SHARE;
 IF NOT p.title_authorized OR p.revoked_at IS NOT NULL OR p.evidence_verified_at>clock_timestamp()
  OR actor=p.finance_verified_by OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=p.finance_verified_by AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=p.evidence_verified_at)
  OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(p.seller_organisation_id,p.franchise_organisation_id)
     AND user_id IN(actor,p.finance_verified_by) AND membership_status='ACTIVE') THEN
  RAISE EXCEPTION 'city_wholesale_independent_paid_review_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_wholesale_title_conversions WHERE purchase_id=p.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'city_wholesale_title_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN prior.destination_lot_id;
 END IF;
 IF p.expires_at<=clock_timestamp() OR NOT marketplace.city_commercial_offer_scope_is_current(p.source_offer_scope_id,false)
  OR NOT marketplace.city_commercial_lot_is_current(p.source_lot_id,p.source_offer_scope_id,0) THEN
   RAISE EXCEPTION 'city_wholesale_source_proof_unavailable' USING ERRCODE='55000'; END IF;
 SELECT * INTO src FROM marketplace.inventory_lots WHERE id=p.source_lot_id FOR UPDATE;
 IF NOT FOUND OR src.organisation_id<>p.seller_organisation_id OR src.inventory_location_id<>p.franchise_location_id
   OR src.lot_status<>'AVAILABLE' OR src.quantity_received<>p.accepted_quantity OR src.quantity_available<>p.accepted_quantity
   OR EXISTS(SELECT 1 FROM marketplace.stock_reservations WHERE inventory_lot_id=src.id AND released_at IS NULL)
   OR EXISTS(SELECT 1 FROM marketplace.inventory_transfer_dispatches WHERE source_lot_id=src.id)
   OR EXISTS(SELECT 1 FROM marketplace.city_commercial_wholesale_title_conversions WHERE source_lot_id=src.id)
   OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_lot_evidence e
     JOIN marketplace.inventory_transfer_receipts r ON r.transfer_id=e.transfer_id
     JOIN marketplace.inventory_transfer_dispatches d ON d.transfer_id=r.transfer_id
     JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=e.origin_supply_link_id
     WHERE e.lot_id=src.id AND e.origin_supply_link_id=p.origin_supply_link_id AND e.transfer_id=p.transfer_id
      AND r.destination_lot_id=src.id AND d.stock_owner_id=p.seller_organisation_id AND d.product_sku_id=src.product_sku_id
      AND supply.seller_organisation_id=p.seller_organisation_id AND supply.product_sku_id=src.product_sku_id
      AND r.received_intact AND r.disposition='AVAILABLE' AND d.quantity=p.accepted_quantity
      AND r.received_at<=p.evidence_verified_at)
   THEN RAISE EXCEPTION 'city_wholesale_whole_unreserved_segregated_lot_required' USING ERRCODE='55000'; END IF;
 -- Lock exact lot first, then guard stock history. Unreleased consumed holds,
 -- any later dispatch, any partial reservation or previous conversion deny.
 UPDATE marketplace.inventory_lots SET quantity_available=0,lot_status='CLOSED' WHERE id=src.id;
 INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
  quantity_received,quantity_available,manufactured_on,expires_on,lot_status)
 VALUES(p.franchise_organisation_id,src.product_sku_id,src.inventory_location_id,'WHOLESALE-TITLE:'||p.id,
  p.accepted_quantity,p.accepted_quantity,src.manufactured_on,src.expires_on,'AVAILABLE') RETURNING id INTO child;
 INSERT INTO marketplace.city_commercial_wholesale_title_conversions(purchase_id,source_lot_id,destination_lot_id,approved_by,request_id,quantity)
 VALUES(p.id,src.id,child,actor,p_request_id,p.accepted_quantity);
 INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
 VALUES(src.id,'TITLE_OUT',-p.accepted_quantity,'CITY_COMMERCIAL_WHOLESALE_TITLE',p.id,actor),
 (child,'TITLE_IN',p.accepted_quantity,'CITY_COMMERCIAL_WHOLESALE_TITLE',p.id,actor);
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_WHOLESALE_TITLE_CONVERTED','city_commercial_wholesale_title',p.id,p_request_id::text,
 jsonb_build_object('source_lot',src.id,'destination_lot',child,'quantity',p.accepted_quantity,'new_payment',false));
 IF NOT marketplace.city_commercial_wholesale_title_lot_is_current(child,p.franchise_organisation_id,p.franchise_location_id,p.franchise_merchant_scope_id,p.mode) THEN
  RAISE EXCEPTION 'city_wholesale_title_readback_failed' USING ERRCODE='55000'; END IF;
 RETURN child;
END $$;
REVOKE ALL ON FUNCTION marketplace.propagate_city_commercial_wholesale_lot_hold(),marketplace.city_commercial_wholesale_title_lot_is_current(uuid,uuid,uuid,uuid,text),
 marketplace.lock_city_commercial_wholesale_title_lot_current(uuid,uuid,uuid,uuid,text),
 marketplace.convert_city_commercial_wholesale_title(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.convert_city_commercial_wholesale_title(uuid,uuid,boolean) TO authenticated;
COMMIT;
