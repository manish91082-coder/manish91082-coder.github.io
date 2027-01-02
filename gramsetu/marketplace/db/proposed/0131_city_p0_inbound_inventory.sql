-- Disposable City P0 inbound stock: canonical supplier lot held in quarantine,
-- independently counted and inspected before any online inventory is released.
-- Initial scope only integer packs of reviewed, non-expiring ART variants.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
   RAISE EXCEPTION 'city_p0_inbound_sandbox_only' USING ERRCODE='42501';
 END IF;
END $$;

CREATE TABLE marketplace.city_p0_inbound_receipts (
 id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
 inventory_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
 sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
 shipment_line_ref uuid NOT NULL,
 quarantine_lot_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_lots(id),
 receive_movement_id uuid NOT NULL UNIQUE REFERENCES marketplace.inventory_movements(id),
 received_quantity integer NOT NULL CHECK(received_quantity BETWEEN 1 AND 1000),
 received_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(organisation_id,shipment_line_ref)
);
CREATE TABLE marketplace.city_p0_inbound_inspections (
 id uuid PRIMARY KEY,
 receipt_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_p0_inbound_receipts(id),
 reviewer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 physically_counted_quantity integer NOT NULL CHECK(physically_counted_quantity BETWEEN 0 AND 1000),
 accepted_quantity integer NOT NULL CHECK(accepted_quantity BETWEEN 0 AND 1000),
 quarantine_quantity integer NOT NULL CHECK(quarantine_quantity BETWEEN 0 AND 1000),
 disposition text NOT NULL CHECK(disposition IN ('COUNT_MISMATCH','HOLD','PARTIAL_ACCEPTED','ACCEPTED')),
 accepted_lot_id uuid UNIQUE REFERENCES marketplace.inventory_lots(id),
 quarantine_adjustment_movement_id uuid UNIQUE REFERENCES marketplace.inventory_movements(id),
 accepted_receive_movement_id uuid UNIQUE REFERENCES marketplace.inventory_movements(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 inspected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((accepted_quantity=0 AND num_nonnulls(accepted_lot_id,quarantine_adjustment_movement_id,accepted_receive_movement_id)=0)
     OR(accepted_quantity>0 AND num_nonnulls(accepted_lot_id,quarantine_adjustment_movement_id,accepted_receive_movement_id)=3)),
 CHECK (accepted_quantity<=physically_counted_quantity)
);
ALTER TABLE marketplace.city_p0_inbound_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_inbound_receipts FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_inbound_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_p0_inbound_inspections FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_p0_inbound_receipts,marketplace.city_p0_inbound_inspections FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_p0_inbound_receipts_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_p0_inbound_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER city_p0_inbound_inspections_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_p0_inbound_inspections
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
-- Do not alter the historic movement journal. Specifically protect new inbound movement entries;
-- linked FK records and append-only receipts prevent destructive deletion by this workflow.
CREATE TRIGGER city_p0_inbound_movements_append_only
 BEFORE UPDATE OR DELETE ON marketplace.inventory_movements FOR EACH ROW
 WHEN (OLD.reference_type IN ('CITY_P0_INBOUND_RECEIPT','CITY_P0_INBOUND_INSPECTION'))
 EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

-- Internal helper: match an actual materialized, current reviewed variant to its
-- active admitted seller, reviewed draft site and canonical listing, before acquiring the lot lock.
CREATE FUNCTION marketplace.city_p0_inbound_context(p_listing uuid,p_location uuid)
RETURNS TABLE(organisation_id uuid,sku_id uuid) LANGUAGE plpgsql
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE scope jsonb;
BEGIN
 -- Reuse 0130's stronger lock order and exact canonical lineage checks rather
 -- than introducing a second version of product eligibility.
 scope:=marketplace.lock_city_p0_test_variant_evidence_scope(p_listing);
 RETURN QUERY SELECT l.organisation_id,l.product_sku_id
 FROM marketplace.city_p0_reviewed_variant_drafts v
 JOIN marketplace.listing_drafts d ON d.id=v.draft_id AND d.latest_revision=v.revision
 JOIN marketplace.seller_listings l ON l.id=v.listing_id
 JOIN marketplace.product_skus sku ON sku.id=v.sku_id AND sku.id=l.product_sku_id
 WHERE v.listing_id=p_listing AND d.location_id=p_location
   AND l.organisation_id=(scope->>'organisation_id')::uuid
   AND sku.id=(scope->>'sku_id')::uuid AND sku.category_code='ART'
   AND l.listing_status IN ('DRAFT','SUBMITTED','APPROVED','PUBLISHED')
   AND sku.product_status IN ('DRAFT','SUBMITTED','APPROVED','ACTIVE');
 IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_inbound_variant_unavailable' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION marketplace.receive_city_p0_test_inventory(
 p_listing uuid,p_location uuid,p_receipt uuid,p_shipment_ref uuid,p_quantity integer,
 p_evidence_sha256 text,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); org uuid; sku uuid; prior marketplace.city_p0_inbound_receipts;
 lot uuid; move uuid;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL THEN
   RAISE EXCEPTION 'city_p0_inbound_sandbox_only' USING ERRCODE='42501';
 END IF;
 IF p_listing IS NULL OR p_location IS NULL OR p_receipt IS NULL OR p_shipment_ref IS NULL
   OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000
   OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'city_p0_inbound_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT c.organisation_id,c.sku_id INTO org,sku FROM marketplace.city_p0_inbound_context(p_listing,p_location) c;
 PERFORM 1 FROM marketplace.organisation_members m
 JOIN marketplace.listing_draft_site_access access ON access.location_id=p_location
  AND access.user_id=m.user_id AND access.capability='AUTHOR' AND access.revoked_at IS NULL
 WHERE m.organisation_id=org AND m.user_id=actor AND m.membership_status='ACTIVE'
   AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')
 FOR SHARE OF m,access;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_inbound_receiver_required' USING ERRCODE='42501'; END IF;
 -- Receipt ID + supplier shipment line identity are stable independently of retries.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_receipt::text,131));
 PERFORM pg_advisory_xact_lock(hashtextextended(org::text||':'||p_shipment_ref::text,132));
 SELECT * INTO prior FROM marketplace.city_p0_inbound_receipts WHERE id=p_receipt;
 IF FOUND THEN
   IF (prior.organisation_id,prior.listing_id,prior.inventory_location_id,prior.sku_id,prior.shipment_line_ref,
      prior.received_quantity,prior.received_by,prior.evidence_sha256) IS DISTINCT FROM
      (org,p_listing,p_location,sku,p_shipment_ref,p_quantity,actor,p_evidence_sha256) THEN
     RAISE EXCEPTION 'city_p0_inbound_receipt_replay_conflict' USING ERRCODE='22023';
   END IF;
   RETURN jsonb_build_object('receipt_id',prior.id,'quarantine_lot_id',prior.quarantine_lot_id,
      'received_quantity',prior.received_quantity,'synthetic_only',true,'replayed',true);
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_p0_inbound_receipts r WHERE r.organisation_id=org AND r.shipment_line_ref=p_shipment_ref) THEN
   RAISE EXCEPTION 'city_p0_inbound_shipment_already_recorded' USING ERRCODE='22023';
 END IF;
 INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
    quantity_received,quantity_available,lot_status)
 VALUES(org,sku,p_location,'CITY-P0-RECEIPT-'||p_receipt::text,p_quantity,0,'QUARANTINE') RETURNING id INTO lot;
 INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
 VALUES(lot,'RECEIVE',p_quantity,'CITY_P0_INBOUND_RECEIPT',p_receipt,actor) RETURNING id INTO move;
 INSERT INTO marketplace.city_p0_inbound_receipts(id,organisation_id,listing_id,inventory_location_id,sku_id,
    shipment_line_ref,quarantine_lot_id,receive_movement_id,received_quantity,received_by,evidence_sha256)
 VALUES(p_receipt,org,p_listing,p_location,sku,p_shipment_ref,lot,move,p_quantity,actor,p_evidence_sha256);
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_P0_SYNTHETIC_INBOUND_RECEIVED','inventory_lot',lot,p_receipt::text,
     jsonb_build_object('received_quantity',p_quantity,'available_quantity',0,'synthetic_only',true));
 RETURN jsonb_build_object('receipt_id',p_receipt,'quarantine_lot_id',lot,'received_quantity',p_quantity,
    'synthetic_only',true,'replayed',false);
END $$;

CREATE FUNCTION marketplace.inspect_city_p0_test_inventory(
 p_receipt uuid,p_inspection uuid,p_counted integer,p_accepted integer,p_evidence_sha256 text,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); r marketplace.city_p0_inbound_receipts; prior marketplace.city_p0_inbound_inspections;
 org uuid; sku uuid; source marketplace.inventory_lots; child uuid; adjust_move uuid; child_move uuid;
 remainder integer; result text;
BEGIN
 IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR actor IS NULL THEN
   RAISE EXCEPTION 'city_p0_inbound_sandbox_only' USING ERRCODE='42501';
 END IF;
 IF p_receipt IS NULL OR p_inspection IS NULL OR p_counted IS NULL OR p_counted NOT BETWEEN 0 AND 1000
   OR p_accepted IS NULL OR p_accepted NOT BETWEEN 0 AND 1000 OR p_accepted>p_counted
   OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' OR p_confirmed IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'city_p0_inbound_inspection_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT * INTO r FROM marketplace.city_p0_inbound_receipts WHERE id=p_receipt;
 IF NOT FOUND OR r.received_by=actor THEN
   RAISE EXCEPTION 'city_p0_inbound_independent_reviewer_required' USING ERRCODE='42501';
 END IF;
 SELECT c.organisation_id,c.sku_id INTO org,sku FROM marketplace.city_p0_inbound_context(r.listing_id,r.inventory_location_id) c;
 IF (org,sku) IS DISTINCT FROM (r.organisation_id,r.sku_id) THEN
   RAISE EXCEPTION 'city_p0_inbound_receipt_scope_mismatch' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM marketplace.listing_draft_site_access access
 JOIN marketplace.platform_roles role ON role.user_id=access.user_id
  AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL
 WHERE access.location_id=r.inventory_location_id AND access.user_id=actor AND access.capability='REVIEWER'
   AND access.revoked_at IS NULL FOR SHARE OF access,role;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members m
       WHERE m.organisation_id=org AND m.user_id=actor AND m.membership_status='ACTIVE') THEN
   RAISE EXCEPTION 'city_p0_inbound_independent_reviewer_required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO r FROM marketplace.city_p0_inbound_receipts WHERE id=p_receipt FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_inspection::text,133));
 SELECT * INTO prior FROM marketplace.city_p0_inbound_inspections WHERE receipt_id=p_receipt;
 IF FOUND THEN
   IF (prior.id,prior.reviewer_user_id,prior.physically_counted_quantity,prior.accepted_quantity,prior.evidence_sha256)
       IS DISTINCT FROM (p_inspection,actor,p_counted,p_accepted,p_evidence_sha256) THEN
     RAISE EXCEPTION 'city_p0_inbound_inspection_replay_conflict' USING ERRCODE='22023';
   END IF;
   RETURN jsonb_build_object('inspection_id',prior.id,'receipt_id',r.id,'accepted_lot_id',prior.accepted_lot_id,
    'accepted_quantity',prior.accepted_quantity,'quarantine_quantity',prior.quarantine_quantity,
    'disposition',prior.disposition,'synthetic_only',true,'replayed',true);
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_p0_inbound_inspections x WHERE x.id=p_inspection) THEN
   RAISE EXCEPTION 'city_p0_inbound_inspection_replay_conflict' USING ERRCODE='22023';
 END IF;
 IF p_evidence_sha256=r.evidence_sha256 OR p_accepted>r.received_quantity
    OR (p_counted<>r.received_quantity AND p_accepted<>0) THEN
   RAISE EXCEPTION 'city_p0_inbound_count_or_evidence_mismatch' USING ERRCODE='22023';
 END IF;
 -- Physical release is gated by independently approved current canonical product evidence,
 -- not just a draft or quantity counter. This function never publishes a listing.
 IF p_accepted>0 THEN
   PERFORM 1 FROM marketplace.seller_listings l JOIN marketplace.product_skus s ON s.id=l.product_sku_id
    JOIN marketplace.fulfilment_handling_policies hp ON hp.product_sku_id=s.id
    JOIN marketplace.origin_claims origin ON origin.id=l.origin_claim_id
    JOIN marketplace.product_specifications spec ON spec.product_sku_id=s.id
    WHERE l.id=r.listing_id AND l.listing_status='PUBLISHED' AND s.category_code='ART' AND s.product_status='ACTIVE'
     AND hp.verification_status='VERIFIED' AND hp.handling_class='AMBIENT' AND NOT hp.requires_lot_expiry
     AND origin.claim_status='VERIFIED' AND (origin.valid_until IS NULL OR origin.valid_until>=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
     AND spec.reviewed_status='APPROVED' AND marketplace.city_p0_test_variant_evidence_is_current(l.id)
     FOR SHARE OF l,s,hp,origin,spec;
   IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_inbound_release_evidence_required' USING ERRCODE='55000'; END IF;
   -- Stabilize evidence rows against ordinary concurrent moderation while the lot is split.
   PERFORM 1 FROM marketplace.origin_evidence e JOIN marketplace.seller_listings l ON l.origin_claim_id=e.origin_claim_id
     WHERE l.id=r.listing_id FOR SHARE OF e;
   PERFORM 1 FROM marketplace.product_compliance_records c WHERE c.product_sku_id=sku AND c.organisation_id=org FOR SHARE;
   PERFORM 1 FROM marketplace.product_media m WHERE m.product_sku_id=sku AND m.organisation_id=org FOR SHARE;
   IF NOT marketplace.city_p0_test_variant_evidence_is_current(r.listing_id) THEN
     RAISE EXCEPTION 'city_p0_inbound_release_evidence_required' USING ERRCODE='55000';
   END IF;
 END IF;
 SELECT * INTO source FROM marketplace.inventory_lots WHERE id=r.quarantine_lot_id FOR UPDATE;
 IF NOT FOUND OR source.organisation_id<>org OR source.product_sku_id<>sku OR source.inventory_location_id<>r.inventory_location_id
     OR source.lot_status<>'QUARANTINE' OR source.quantity_available<>0 OR source.quantity_received<>r.received_quantity
     OR source.expires_on IS NOT NULL THEN
   RAISE EXCEPTION 'city_p0_inbound_quarantine_not_intact' USING ERRCODE='55000';
 END IF;
 remainder:=r.received_quantity-p_accepted;
 result:=CASE WHEN p_counted<>r.received_quantity THEN 'COUNT_MISMATCH'
              WHEN p_accepted=0 THEN 'HOLD' WHEN remainder>0 THEN 'PARTIAL_ACCEPTED' ELSE 'ACCEPTED' END;
 IF p_accepted>0 THEN
   -- Split physical custody: the original quarantined lot retains only the unresolved
   -- quantity; the inspected child lot contains exactly accepted quantity. A balanced
   -- pair of quantity movements preserves net physical receipt without double counting.
   UPDATE marketplace.inventory_lots SET quantity_received=remainder,
      lot_status=CASE WHEN remainder=0 THEN 'CLOSED' ELSE 'QUARANTINE' END WHERE id=source.id;
   INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
       quantity_received,quantity_available,lot_status)
    VALUES(org,sku,r.inventory_location_id,'CITY-P0-ACCEPTED-'||p_inspection::text,p_accepted,p_accepted,'AVAILABLE')
    RETURNING id INTO child;
   INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES(source.id,'ADJUSTMENT',-p_accepted,'CITY_P0_INBOUND_INSPECTION',p_inspection,actor) RETURNING id INTO adjust_move;
   INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES(child,'RECEIVE',p_accepted,'CITY_P0_INBOUND_INSPECTION',p_inspection,actor) RETURNING id INTO child_move;
 END IF;
 INSERT INTO marketplace.city_p0_inbound_inspections(id,receipt_id,reviewer_user_id,physically_counted_quantity,
    accepted_quantity,quarantine_quantity,disposition,accepted_lot_id,quarantine_adjustment_movement_id,accepted_receive_movement_id,evidence_sha256)
 VALUES(p_inspection,r.id,actor,p_counted,p_accepted,remainder,result,child,adjust_move,child_move,p_evidence_sha256);
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_P0_SYNTHETIC_INBOUND_INSPECTED','inventory_lot',source.id,p_inspection::text,
    jsonb_build_object('receipt_id',r.id,'counted_quantity',p_counted,'accepted_quantity',p_accepted,
     'quarantine_quantity',remainder,'disposition',result,'synthetic_only',true));
 RETURN jsonb_build_object('inspection_id',p_inspection,'receipt_id',r.id,'accepted_lot_id',child,
    'accepted_quantity',p_accepted,'quarantine_quantity',remainder,'disposition',result,'synthetic_only',true,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION marketplace.city_p0_inbound_context(uuid,uuid),
 marketplace.receive_city_p0_test_inventory(uuid,uuid,uuid,uuid,integer,text,boolean),
 marketplace.inspect_city_p0_test_inventory(uuid,uuid,integer,integer,text,boolean)
 FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.receive_city_p0_test_inventory(uuid,uuid,uuid,uuid,integer,text,boolean),
 marketplace.inspect_city_p0_test_inventory(uuid,uuid,integer,integer,text,boolean) TO authenticated;
COMMIT;
