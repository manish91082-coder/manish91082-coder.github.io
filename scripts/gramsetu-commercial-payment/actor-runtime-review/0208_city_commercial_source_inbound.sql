-- Candidate 0208: initial physical source stock admission, default-empty private
-- reviewed per-operation packets. No seller can type an evidence digest.
-- Trusted packet provisioning must validate actual private bytes, object scope,
-- supplier shipment identity, and independent review; no generic uploader grant.
BEGIN;
CREATE TABLE marketplace.city_commercial_inbound_packets(
 id uuid PRIMARY KEY, receipt_id uuid NOT NULL, listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
 location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id), shipment_ref uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id), approved_by uuid NOT NULL REFERENCES neon_auth."user"(id),
 mode text NOT NULL CHECK(mode IN('test','live')), operation text NOT NULL CHECK(operation IN('RECEIVE','INSPECT')),
 counted integer NOT NULL CHECK(counted BETWEEN 0 AND 1000), accepted integer,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[0-9a-f]{64}$'),
 evidence_reference uuid NOT NULL UNIQUE,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(), valid_until timestamptz NOT NULL,
 CHECK(actor_id<>approved_by AND isfinite(approved_at) AND isfinite(valid_until) AND valid_until>approved_at AND valid_until<=approved_at+interval '1 day'),
 CHECK((operation='RECEIVE' AND id=receipt_id AND counted>0 AND accepted IS NULL) OR (operation='INSPECT' AND id<>receipt_id AND accepted IS NOT NULL AND accepted BETWEEN 0 AND counted)));
CREATE TABLE marketplace.city_commercial_inbound_packet_revocations(packet_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_inbound_packets(id),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE marketplace.city_commercial_inbound_packets ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_inbound_packet_revocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_inbound_packets,marketplace.city_commercial_inbound_packet_revocations FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER inbound_packet_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_inbound_packets FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER inbound_revocation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_inbound_packet_revocations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION marketplace.lock_city_commercial_inbound_packet_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN PERFORM 1 FROM marketplace.city_commercial_inbound_packets WHERE id=NEW.packet_id FOR UPDATE; RETURN NEW; END $$;
CREATE TRIGGER inbound_packet_revocation_lock BEFORE INSERT ON marketplace.city_commercial_inbound_packet_revocations FOR EACH ROW EXECUTE FUNCTION marketplace.lock_city_commercial_inbound_packet_revocation();
CREATE FUNCTION marketplace.lock_city_commercial_inbound_packet(p_id uuid,p_receipt uuid,p_listing uuid,p_location uuid,p_shipment uuid,p_actor uuid,p_operation text,p_counted integer,p_accepted integer)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE p marketplace.city_commercial_inbound_packets; owner_id uuid; producer_id uuid;
BEGIN
 SELECT * INTO p FROM marketplace.city_commercial_inbound_packets WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR (p.receipt_id,p.listing_id,p.location_id,p.shipment_ref,p.actor_id,p.operation,p.counted,p.accepted) IS DISTINCT FROM (p_receipt,p_listing,p_location,p_shipment,p_actor,p_operation,p_counted,p_accepted)
 OR p.actor_id IS DISTINCT FROM auth.uid() OR NOT marketplace.commercial_payment_mode_matches_database(p.mode)
 OR p.approved_at>clock_timestamp() OR p.valid_until<=clock_timestamp()
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations WHERE packet_id=p.id) THEN
 RAISE EXCEPTION 'city_commercial_inbound_packet_required' USING ERRCODE='42501'; END IF;
 SELECT d.seller_id,d.producer_id INTO owner_id,producer_id FROM marketplace.city_commercial_catalogue_publications pub JOIN marketplace.city_commercial_catalogue_submissions d ON d.draft_id=pub.draft_id WHERE pub.listing_id=p_listing;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=p.approved_at FOR SHARE;
 IF NOT FOUND OR owner_id IS NULL OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id=p.approved_by AND organisation_id IN(owner_id,producer_id) AND membership_status='ACTIVE') THEN
 RAISE EXCEPTION 'city_commercial_inbound_packet_required' USING ERRCODE='42501'; END IF;
 RETURN p.evidence_sha256;
END $$;
REVOKE ALL ON FUNCTION marketplace.lock_city_commercial_inbound_packet_revocation(),marketplace.lock_city_commercial_inbound_packet(uuid,uuid,uuid,uuid,uuid,uuid,text,integer,integer) FROM PUBLIC,anonymous,authenticated;
CREATE TABLE marketplace.city_commercial_inbound_receipts (
 id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_inbound_packets(id),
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
CREATE TABLE marketplace.city_commercial_inbound_inspections (
 id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_inbound_packets(id),
 receipt_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_inbound_receipts(id),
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
ALTER TABLE marketplace.city_commercial_inbound_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_inbound_receipts FORCE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_inbound_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.city_commercial_inbound_inspections FORCE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.city_commercial_inbound_receipts,marketplace.city_commercial_inbound_inspections FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER city_commercial_inbound_receipts_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_inbound_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
CREATE TRIGGER city_commercial_inbound_inspections_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.city_commercial_inbound_inspections
 FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();
-- Do not alter the historic movement journal. Specifically protect new inbound movement entries;
-- linked FK records and append-only receipts prevent destructive deletion by this workflow.
CREATE TRIGGER city_commercial_inbound_movements_append_only
 BEFORE UPDATE OR DELETE ON marketplace.inventory_movements FOR EACH ROW
 WHEN (OLD.reference_type IN ('CITY_COMMERCIAL_INBOUND_RECEIPT','CITY_COMMERCIAL_INBOUND_INSPECTION'))
 EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

-- Internal helper: match an actual materialized, current reviewed variant to its
-- active admitted seller, reviewed draft site and canonical listing, before acquiring the lot lock.
CREATE FUNCTION marketplace.city_commercial_inbound_context(p_listing uuid,p_location uuid)
RETURNS TABLE(organisation_id uuid,sku_id uuid) LANGUAGE plpgsql
SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE pub marketplace.city_commercial_catalogue_publications; draft marketplace.city_commercial_catalogue_submissions; rev marketplace.city_commercial_catalogue_reviews;
BEGIN
 SELECT * INTO pub FROM marketplace.city_commercial_catalogue_publications WHERE listing_id=p_listing FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_inbound_variant_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO draft FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=pub.draft_id FOR SHARE;
 SELECT * INTO rev FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=pub.draft_id FOR SHARE;
 IF draft.seller_location_id IS DISTINCT FROM p_location OR NOT marketplace.lock_city_commercial_catalogue_evidence(pub.draft_id,rev.evidence_manifest_id) THEN
 RAISE EXCEPTION 'city_commercial_inbound_variant_unavailable' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT l.organisation_id,l.product_sku_id
 FROM marketplace.seller_listings l JOIN marketplace.product_skus sku ON sku.id=l.product_sku_id
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=pub.source_link_id
 JOIN marketplace.origin_claims origin ON origin.id=pub.origin_claim_id
 JOIN marketplace.fulfilment_handling_policies hp ON hp.product_sku_id=sku.id
 WHERE l.id=p_listing AND l.organisation_id=draft.seller_id AND sku.id=pub.sku_id
 AND l.origin_claim_id=origin.id AND origin.product_sku_id=sku.id AND origin.organisation_id=l.organisation_id
 AND origin.claim_status='VERIFIED' AND (origin.valid_until IS NULL OR origin.valid_until>=current_date)
 AND supply.seller_organisation_id=l.organisation_id AND supply.product_sku_id=sku.id AND supply.origin_claim_id=origin.id
 AND supply.producer_organisation_id=draft.producer_id AND supply.producer_site_id=draft.producer_site_id
 AND supply.revoked_at IS NULL AND supply.expires_at>clock_timestamp()
 AND l.listing_status='PUBLISHED' AND sku.category_code='ART' AND sku.product_status='ACTIVE'
 AND hp.verification_status='VERIFIED' AND hp.handling_class='AMBIENT' AND NOT hp.requires_lot_expiry
 FOR SHARE OF l,sku,supply,origin,hp;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_inbound_variant_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=rev.reviewer_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_inbound_variant_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=pub.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_inbound_variant_unavailable' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION marketplace.receive_city_commercial_source_inventory(
 p_listing uuid,p_location uuid,p_receipt uuid,p_shipment_ref uuid,p_quantity integer,
 p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE evidence_digest text; actor uuid:=auth.uid(); org uuid; sku uuid; prior marketplace.city_commercial_inbound_receipts;
 lot uuid; move uuid;
BEGIN
 IF actor IS NULL THEN
   RAISE EXCEPTION 'city_commercial_inbound_auth_required' USING ERRCODE='42501';
 END IF;
 IF p_listing IS NULL OR p_location IS NULL OR p_receipt IS NULL OR p_shipment_ref IS NULL
   OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000
   OR p_confirmed IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'city_commercial_inbound_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT c.organisation_id,c.sku_id INTO org,sku FROM marketplace.city_commercial_inbound_context(p_listing,p_location) c;
 PERFORM 1 FROM marketplace.organisation_members m
 JOIN marketplace.listing_draft_site_access access ON access.location_id=p_location
  AND access.user_id=m.user_id AND access.capability='AUTHOR' AND access.revoked_at IS NULL
 WHERE m.organisation_id=org AND m.user_id=actor AND m.membership_status='ACTIVE'
   AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')
 FOR SHARE OF m,access;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_inbound_receiver_required' USING ERRCODE='42501'; END IF;
 evidence_digest:=marketplace.lock_city_commercial_inbound_packet(p_receipt,p_receipt,p_listing,p_location,p_shipment_ref,actor,'RECEIVE',p_quantity,NULL);
 -- Receipt ID + supplier shipment line identity are stable independently of retries.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_receipt::text,131));
 PERFORM pg_advisory_xact_lock(hashtextextended(org::text||':'||p_shipment_ref::text,132));
 SELECT * INTO prior FROM marketplace.city_commercial_inbound_receipts WHERE id=p_receipt;
 IF FOUND THEN
   IF (prior.organisation_id,prior.listing_id,prior.inventory_location_id,prior.sku_id,prior.shipment_line_ref,
      prior.received_quantity,prior.received_by,prior.evidence_sha256) IS DISTINCT FROM
      (org,p_listing,p_location,sku,p_shipment_ref,p_quantity,actor,evidence_digest) THEN
     RAISE EXCEPTION 'city_commercial_inbound_receipt_replay_conflict' USING ERRCODE='22023';
   END IF;
   RETURN jsonb_build_object('receipt_id',prior.id,'quarantine_lot_id',prior.quarantine_lot_id,
      'received_quantity',prior.received_quantity,'replayed',true);
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_receipts r WHERE r.organisation_id=org AND r.shipment_line_ref=p_shipment_ref) THEN
   RAISE EXCEPTION 'city_commercial_inbound_shipment_already_recorded' USING ERRCODE='22023';
 END IF;
 INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
    quantity_received,quantity_available,lot_status)
 VALUES(org,sku,p_location,'CITY-COMMERCIAL-RECEIPT-'||p_receipt::text,p_quantity,0,'QUARANTINE') RETURNING id INTO lot;
 INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
 VALUES(lot,'RECEIVE',p_quantity,'CITY_COMMERCIAL_INBOUND_RECEIPT',p_receipt,actor) RETURNING id INTO move;
 INSERT INTO marketplace.city_commercial_inbound_receipts(id,organisation_id,listing_id,inventory_location_id,sku_id,
    shipment_line_ref,quarantine_lot_id,receive_movement_id,received_quantity,received_by,evidence_sha256)
 VALUES(p_receipt,org,p_listing,p_location,sku,p_shipment_ref,lot,move,p_quantity,actor,evidence_digest);
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_COMMERCIAL_INBOUND_RECEIVED','inventory_lot',lot,p_receipt::text,
     jsonb_build_object('received_quantity',p_quantity,'available_quantity',0));
 RETURN jsonb_build_object('receipt_id',p_receipt,'quarantine_lot_id',lot,'received_quantity',p_quantity,
    'replayed',false);
END $$;

CREATE FUNCTION marketplace.inspect_city_commercial_source_inventory(
 p_receipt uuid,p_inspection uuid,p_counted integer,p_accepted integer,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE evidence_digest text; actor uuid:=auth.uid(); r marketplace.city_commercial_inbound_receipts; prior marketplace.city_commercial_inbound_inspections;
 org uuid; sku uuid; source marketplace.inventory_lots; child uuid; adjust_move uuid; child_move uuid;
 remainder integer; result text;
BEGIN
 IF actor IS NULL THEN
   RAISE EXCEPTION 'city_commercial_inbound_auth_required' USING ERRCODE='42501';
 END IF;
 IF p_receipt IS NULL OR p_inspection IS NULL OR p_counted IS NULL OR p_counted NOT BETWEEN 0 AND 1000
   OR p_accepted IS NULL OR p_accepted NOT BETWEEN 0 AND 1000 OR p_accepted>p_counted
   OR p_confirmed IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'city_commercial_inbound_inspection_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT * INTO r FROM marketplace.city_commercial_inbound_receipts WHERE id=p_receipt;
 IF NOT FOUND OR r.received_by=actor THEN
   RAISE EXCEPTION 'city_commercial_inbound_independent_reviewer_required' USING ERRCODE='42501';
 END IF;
 SELECT c.organisation_id,c.sku_id INTO org,sku FROM marketplace.city_commercial_inbound_context(r.listing_id,r.inventory_location_id) c;
 IF (org,sku) IS DISTINCT FROM (r.organisation_id,r.sku_id) THEN
   RAISE EXCEPTION 'city_commercial_inbound_receipt_scope_mismatch' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM marketplace.listing_draft_site_access access
 JOIN marketplace.platform_roles role ON role.user_id=access.user_id
  AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL
 WHERE access.location_id=r.inventory_location_id AND access.user_id=actor AND access.capability='REVIEWER'
   AND access.revoked_at IS NULL FOR SHARE OF access,role;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members m
       WHERE m.organisation_id IN(org,(SELECT d.producer_id FROM marketplace.city_commercial_catalogue_publications pub JOIN marketplace.city_commercial_catalogue_submissions d ON d.draft_id=pub.draft_id WHERE pub.listing_id=r.listing_id)) AND m.user_id=actor AND m.membership_status='ACTIVE') THEN
   RAISE EXCEPTION 'city_commercial_inbound_independent_reviewer_required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO r FROM marketplace.city_commercial_inbound_receipts WHERE id=p_receipt FOR UPDATE;
 -- Receipt authority is historical: it need not remain unexpired, but an
 -- explicit revocation invalidates any subsequent physical release.
 PERFORM 1 FROM marketplace.city_commercial_inbound_packets q
 WHERE q.id=r.id AND q.receipt_id=r.id AND q.operation='RECEIVE'
 AND q.listing_id=r.listing_id AND q.location_id=r.inventory_location_id AND q.shipment_ref=r.shipment_line_ref
 AND q.actor_id=r.received_by AND q.counted=r.received_quantity AND q.evidence_sha256=r.evidence_sha256
 AND marketplace.commercial_payment_mode_matches_database(q.mode) FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations v WHERE v.packet_id=r.id) THEN
 RAISE EXCEPTION 'city_commercial_inbound_receipt_revoked' USING ERRCODE='42501'; END IF;
 evidence_digest:=marketplace.lock_city_commercial_inbound_packet(p_inspection,p_receipt,r.listing_id,r.inventory_location_id,r.shipment_line_ref,actor,'INSPECT',p_counted,p_accepted);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_inspection::text,133));
 SELECT * INTO prior FROM marketplace.city_commercial_inbound_inspections WHERE receipt_id=p_receipt;
 IF FOUND THEN
   IF (prior.id,prior.reviewer_user_id,prior.physically_counted_quantity,prior.accepted_quantity,prior.evidence_sha256)
       IS DISTINCT FROM (p_inspection,actor,p_counted,p_accepted,evidence_digest) THEN
     RAISE EXCEPTION 'city_commercial_inbound_inspection_replay_conflict' USING ERRCODE='22023';
   END IF;
   RETURN jsonb_build_object('inspection_id',prior.id,'receipt_id',r.id,'accepted_lot_id',prior.accepted_lot_id,
    'accepted_quantity',prior.accepted_quantity,'quarantine_quantity',prior.quarantine_quantity,
    'disposition',prior.disposition,'replayed',true);
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_inspections x WHERE x.id=p_inspection) THEN
   RAISE EXCEPTION 'city_commercial_inbound_inspection_replay_conflict' USING ERRCODE='22023';
 END IF;
 IF evidence_digest=r.evidence_sha256 OR p_accepted>r.received_quantity
    OR (p_counted<>r.received_quantity AND p_accepted<>0) THEN
   RAISE EXCEPTION 'city_commercial_inbound_count_or_evidence_mismatch' USING ERRCODE='22023';
 END IF;
 SELECT * INTO source FROM marketplace.inventory_lots WHERE id=r.quarantine_lot_id FOR UPDATE;
 IF NOT FOUND OR source.organisation_id<>org OR source.product_sku_id<>sku OR source.inventory_location_id<>r.inventory_location_id
     OR source.lot_status<>'QUARANTINE' OR source.quantity_available<>0 OR source.quantity_received<>r.received_quantity
     OR source.expires_on IS NOT NULL THEN
   RAISE EXCEPTION 'city_commercial_inbound_quarantine_not_intact' USING ERRCODE='55000';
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
    VALUES(org,sku,r.inventory_location_id,'CITY-COMMERCIAL-ACCEPTED-'||p_inspection::text,p_accepted,p_accepted,'AVAILABLE')
    RETURNING id INTO child;
   INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES(source.id,'ADJUSTMENT',-p_accepted,'CITY_COMMERCIAL_INBOUND_INSPECTION',p_inspection,actor) RETURNING id INTO adjust_move;
   INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES(child,'RECEIVE',p_accepted,'CITY_COMMERCIAL_INBOUND_INSPECTION',p_inspection,actor) RETURNING id INTO child_move;
 END IF;
 INSERT INTO marketplace.city_commercial_inbound_inspections(id,receipt_id,reviewer_user_id,physically_counted_quantity,
    accepted_quantity,quarantine_quantity,disposition,accepted_lot_id,quarantine_adjustment_movement_id,accepted_receive_movement_id,evidence_sha256)
 VALUES(p_inspection,r.id,actor,p_counted,p_accepted,remainder,result,child,adjust_move,child_move,evidence_digest);
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_COMMERCIAL_INBOUND_INSPECTED','inventory_lot',source.id,p_inspection::text,
    jsonb_build_object('receipt_id',r.id,'counted_quantity',p_counted,'accepted_quantity',p_accepted,
     'quarantine_quantity',remainder,'disposition',result));
 RETURN jsonb_build_object('inspection_id',p_inspection,'receipt_id',r.id,'accepted_lot_id',child,
    'accepted_quantity',p_accepted,'quarantine_quantity',remainder,'disposition',result,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION marketplace.city_commercial_inbound_context(uuid,uuid),
 marketplace.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean),
 marketplace.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean)
 FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean),
 marketplace.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean) TO authenticated;

-- No commercial LIVE dispatch from unsupported root lots. Existing TEST and
-- unrelated legacy noncommercial stock are unchanged. Scope exact published
-- SKU/seller rather than arbitrary caller type. Chain only intact canonical receipts.
CREATE FUNCTION marketplace.city_commercial_source_lineage_current(p_lot uuid,p_org uuid,p_sku uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE pub marketplace.city_commercial_catalogue_publications; root_lot uuid; receive_packet uuid; inspect_packet uuid;
BEGIN
 SELECT * INTO pub FROM marketplace.city_commercial_catalogue_publications WHERE sku_id=p_sku FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 WITH RECURSIVE lineage(lot_id,depth,visited) AS (
  SELECT p_lot,0,ARRAY[p_lot]
  UNION ALL
  SELECT d.source_lot_id,t.depth+1,t.visited||d.source_lot_id
  FROM lineage t JOIN marketplace.inventory_transfer_receipts r ON r.destination_lot_id=t.lot_id
  JOIN marketplace.inventory_transfer_dispatches d ON d.transfer_id=r.transfer_id
  WHERE t.depth<32 AND NOT d.source_lot_id=ANY(t.visited) AND r.received_intact AND r.disposition='AVAILABLE'
  AND d.stock_owner_id=p_org AND d.product_sku_id=p_sku AND d.dispatcher_id<>r.receiver_id
 )
 SELECT i.accepted_lot_id,a.id,b.id INTO root_lot,receive_packet,inspect_packet FROM lineage t
 JOIN marketplace.city_commercial_inbound_inspections i ON i.accepted_lot_id=t.lot_id
 JOIN marketplace.city_commercial_inbound_receipts r ON r.id=i.receipt_id
 JOIN marketplace.city_commercial_inbound_packets a ON a.id=r.id
 JOIN marketplace.city_commercial_inbound_packets b ON b.id=i.id
 WHERE r.organisation_id=p_org AND r.sku_id=p_sku AND r.listing_id=pub.listing_id AND i.accepted_quantity>0
 AND a.mode=b.mode AND marketplace.commercial_payment_mode_matches_database(a.mode)
 AND NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations v WHERE v.packet_id IN(a.id,b.id))
 FOR SHARE OF i,r,a,b;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Recheck after locking the packet rows in a separate snapshot. Revocation
 -- must take the packet UPDATE lock before append, so it cannot race release.
 RETURN NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations v WHERE v.packet_id IN(receive_packet,inspect_packet));
END $$;
CREATE FUNCTION marketplace.guard_city_commercial_source_dispatch() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF marketplace.commercial_payment_mode_matches_database('live')
 AND (EXISTS(SELECT 1 FROM marketplace.city_commercial_catalogue_publications pub JOIN marketplace.seller_listings l ON l.id=pub.listing_id
 WHERE pub.sku_id=NEW.product_sku_id AND l.organisation_id=NEW.stock_owner_id)
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes scope JOIN marketplace.seller_listings l ON l.id=scope.listing_id
 WHERE scope.mode='live' AND l.product_sku_id=NEW.product_sku_id AND l.organisation_id=NEW.stock_owner_id))
 AND NOT marketplace.city_commercial_source_lineage_current(NEW.source_lot_id,NEW.stock_owner_id,NEW.product_sku_id) THEN
 RAISE EXCEPTION 'city_commercial_source_lineage_required' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_source_dispatch_guard BEFORE INSERT ON marketplace.inventory_transfer_dispatches
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_source_dispatch();
REVOKE ALL ON FUNCTION marketplace.city_commercial_source_lineage_current(uuid,uuid,uuid),marketplace.guard_city_commercial_source_dispatch() FROM PUBLIC,anonymous,authenticated;

-- New sale only: independent seller's exact canonical received lot, or a
-- title-owned lot whose immutable paid conversion traces to that same root.
-- This predicate also accepts TEST mode to permit an isolated regression;
-- callers enforce it on LIVE only, historical p_min_quantity=0 unchanged.
CREATE FUNCTION marketplace.city_commercial_scope_lot_source_current(p_scope uuid,p_lot uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE s marketplace.city_commercial_offer_scopes; sku uuid; seller uuid; loc uuid; supply marketplace.city_commercial_origin_supply_links; parent_lot uuid;
BEGIN
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 IF NOT FOUND OR NOT marketplace.commercial_payment_mode_matches_database(s.mode) THEN RETURN false; END IF;
 SELECT l.product_sku_id,l.organisation_id,a.pickup_location_id INTO sku,seller,loc
 FROM marketplace.seller_listings l JOIN marketplace.partner_pickup_site_approvals a ON a.id=s.pickup_approval_id
 WHERE l.id=s.listing_id AND a.product_sku_id=l.product_sku_id AND a.seller_organisation_id=l.organisation_id FOR SHARE OF l,a;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO supply FROM marketplace.city_commercial_origin_supply_links WHERE id=s.origin_supply_link_id AND product_sku_id=sku
 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.inventory_lots WHERE id=p_lot AND organisation_id=seller AND product_sku_id=sku AND inventory_location_id=loc FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF s.sale_model='INDEPENDENT_SELLER_ONLINE' THEN
  IF seller<>supply.seller_organisation_id THEN RETURN false; END IF;
  RETURN marketplace.city_commercial_source_lineage_current(p_lot,seller,sku);
 ELSIF s.sale_model='FRANCHISE_RETAIL_OWNED' THEN
  SELECT t.source_lot_id INTO parent_lot FROM marketplace.city_commercial_retail_offer_bindings b
  JOIN marketplace.city_commercial_wholesale_title_conversions t ON t.purchase_id=b.title_purchase_id AND t.destination_lot_id=b.title_lot_id
  JOIN marketplace.city_commercial_wholesale_purchase_evidence p ON p.id=t.purchase_id AND p.source_lot_id=t.source_lot_id
  WHERE b.offer_scope_id=s.id AND b.title_lot_id=p_lot AND b.seller_of_record_id=seller
   AND b.revoked_at IS NULL AND b.valid_until>clock_timestamp()
   AND p.mode=s.mode AND p.origin_supply_link_id=supply.id AND p.seller_organisation_id=supply.seller_organisation_id
   AND p.franchise_organisation_id=seller AND p.franchise_location_id=loc AND p.franchise_merchant_scope_id=s.merchant_scope_id
   AND p.revoked_at IS NULL AND p.title_authorized AND p.expires_at>clock_timestamp()
  FOR SHARE OF b,t,p;
  IF NOT FOUND THEN RETURN false; END IF;
  RETURN marketplace.city_commercial_source_lineage_current(parent_lot,supply.seller_organisation_id,sku);
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION marketplace.city_commercial_scope_source_current(p_scope uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 -- No available-quantity condition: the launch gate also runs after the last
 -- unit was reserved in this same transaction. Exact positive quantity is
 -- checked by canonical quote/lot selection and the actual reservation below.
 RETURN EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes s
 JOIN marketplace.seller_listings l ON l.id=s.listing_id
 JOIN marketplace.partner_pickup_site_approvals a ON a.id=s.pickup_approval_id
 JOIN marketplace.inventory_lots lot ON lot.organisation_id=l.organisation_id AND lot.product_sku_id=l.product_sku_id AND lot.inventory_location_id=a.pickup_location_id
 WHERE s.id=p_scope AND lot.lot_status='AVAILABLE' AND marketplace.city_commercial_scope_lot_source_current(s.id,lot.id));
END $$;
CREATE FUNCTION marketplace.guard_city_commercial_new_checkout_source() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE lot uuid;
BEGIN
 IF NEW.mode<>'live' THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=NEW.offer_scope_id AND mode=NEW.mode) THEN
 RAISE EXCEPTION 'city_commercial_checkout_source_lineage_required' USING ERRCODE='42501'; END IF;
 SELECT h.inventory_lot_id INTO lot FROM marketplace.stock_reservations h JOIN marketplace.order_lines l ON l.id=h.order_line_id
 WHERE h.id=NEW.stock_reservation_id AND l.order_id=NEW.order_id AND l.seller_listing_id=NEW.listing_id AND h.quantity=NEW.quantity FOR SHARE OF h,l;
 IF NOT FOUND OR NOT marketplace.city_commercial_scope_lot_source_current(NEW.offer_scope_id,lot) THEN
 RAISE EXCEPTION 'city_commercial_checkout_source_lineage_required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER city_commercial_checkout_source_guard BEFORE INSERT ON marketplace.city_commercial_checkout_orders
 FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_new_checkout_source();
REVOKE ALL ON FUNCTION marketplace.city_commercial_scope_lot_source_current(uuid,uuid),marketplace.city_commercial_scope_source_current(uuid),marketplace.guard_city_commercial_new_checkout_source() FROM PUBLIC,anonymous,authenticated;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_lot_is_current(p_lot uuid,p_scope uuid,p_min_quantity integer DEFAULT 0) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
BEGIN
 IF p_min_quantity>0 AND EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope AND mode='live') AND NOT marketplace.city_commercial_scope_lot_source_current(p_scope,p_lot) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope AND sale_model='FRANCHISE_RETAIL_OWNED') THEN RETURN marketplace.city_commercial_retail_offer_lot_is_current(p_lot,p_scope,p_min_quantity); END IF;
 IF p_min_quantity IS NULL OR p_min_quantity<0 OR p_min_quantity>100 THEN RETURN false; END IF;
 PERFORM 1 FROM marketplace.city_commercial_offer_scopes scope
 JOIN marketplace.city_commercial_origin_supply_links supply ON supply.id=scope.origin_supply_link_id
 JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=scope.pickup_approval_id
 JOIN marketplace.city_commercial_lot_evidence evidence ON evidence.lot_id=p_lot AND evidence.origin_supply_link_id=supply.id
 JOIN marketplace.inventory_lots lot ON lot.id=evidence.lot_id AND lot.organisation_id=supply.seller_organisation_id AND lot.product_sku_id=supply.product_sku_id AND lot.inventory_location_id=pickup.pickup_location_id
 JOIN marketplace.inventory_transfer_receipts receipt ON receipt.transfer_id=evidence.transfer_id AND receipt.destination_lot_id=lot.id
 JOIN marketplace.inventory_transfer_dispatches dispatch ON dispatch.transfer_id=receipt.transfer_id AND dispatch.stock_owner_id=lot.organisation_id AND dispatch.product_sku_id=lot.product_sku_id AND dispatch.destination_location_id=lot.inventory_location_id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=lot.product_sku_id
 JOIN marketplace.platform_roles verifier ON verifier.user_id=evidence.verified_by AND verifier.platform_role='VERIFIER' AND verifier.revoked_at IS NULL
 JOIN marketplace.platform_roles ops ON ops.user_id=evidence.approved_by AND ops.platform_role='OPERATIONS_ADMIN' AND ops.revoked_at IS NULL
 WHERE scope.id=p_scope AND scope.revoked_at IS NULL AND evidence.revoked_at IS NULL AND evidence.approved_at<=clock_timestamp()
 AND receipt.received_intact AND receipt.disposition='AVAILABLE' AND receipt.receiver_id<>dispatch.dispatcher_id AND receipt.received_at<=evidence.verified_at
 AND dispatch.quantity=lot.quantity_received AND lot.quantity_available>=p_min_quantity AND lot.quantity_available<>'NaN'::numeric AND lot.lot_status='AVAILABLE'
 AND EXISTS(SELECT 1 FROM marketplace.city_inventory_custody_authorizations grant_row JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id WHERE grant_row.route_id=dispatch.route_id AND grant_row.direction='DISPATCH' AND m.user_id=dispatch.dispatcher_id AND grant_row.authorized_at<=dispatch.dispatched_at AND grant_row.valid_until>dispatch.dispatched_at AND (grant_row.revoked_at IS NULL OR grant_row.revoked_at>dispatch.dispatched_at))
 AND EXISTS(SELECT 1 FROM marketplace.city_inventory_custody_authorizations grant_row JOIN marketplace.organisation_members m ON m.id=grant_row.organisation_member_id WHERE grant_row.route_id=dispatch.route_id AND grant_row.direction='RECEIVE' AND m.user_id=receipt.receiver_id AND grant_row.authorized_at<=receipt.received_at AND grant_row.valid_until>receipt.received_at AND (grant_row.revoked_at IS NULL OR grant_row.revoked_at>receipt.received_at))
 AND handling.verification_status='VERIFIED' AND (NOT handling.requires_lot_expiry OR lot.expires_on IS NOT NULL)
 AND (lot.expires_on IS NULL OR lot.expires_on>(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
 FOR SHARE OF evidence,receipt,dispatch,verifier,ops;
 RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION marketplace.city_commercial_live_launch_scope_current(p_scope uuid,p_new boolean,p_quantity integer DEFAULT NULL,p_amount bigint DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE r marketplace.city_commercial_live_launch_releases; b marketplace.city_commercial_live_launch_offer_scopes; s marketplace.city_commercial_offer_scopes; seller uuid; counter_org uuid; cnt bigint; total numeric;
BEGIN
 IF current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$' OR p_scope IS NULL OR p_new IS NULL THEN RETURN false; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_live_launch_releases WHERE activated_at IS NOT NULL AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR r.database_name<>current_database() OR NOT marketplace.city_commercial_live_launch_metadata_current(r.id) THEN RETURN false; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_live_launch_offer_scopes WHERE release_id=r.id AND offer_scope_id=p_scope FOR SHARE;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 SELECT organisation_id INTO seller FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 SELECT organisation_id INTO counter_org FROM marketplace.organisation_members WHERE id=s.counter_member_id FOR SHARE;
 IF b.release_id IS NULL OR s.id IS NULL OR s.mode<>'live' OR s.revoked_at IS NOT NULL OR s.valid_until<=clock_timestamp() OR NOT s.fulfilment_enabled OR (p_new AND NOT s.sales_enabled) OR (b.seller_organisation_id,b.merchant_scope_id,b.pickup_approval_id,b.pincode,b.category_class) IS DISTINCT FROM(seller,s.merchant_scope_id,s.pickup_approval_id,s.pincode,s.category_class) OR NOT marketplace.lock_commercial_merchant_scope_current(b.merchant_scope_id,seller,'live',p_new) OR NOT EXISTS(SELECT 1 FROM marketplace.commercial_merchant_seller_scopes m WHERE m.id=b.merchant_scope_id AND m.merchant_account_id=r.merchant_account_id) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(seller,counter_org) AND user_id IN(r.technical_reviewer_id,r.operations_approver_id) AND membership_status='ACTIVE') THEN RETURN false; END IF;
 IF p_new THEN
 IF NOT marketplace.city_commercial_scope_source_current(p_scope) THEN RETURN false; END IF;
 -- Current template required only for new live admission, never historical recovery.
 IF marketplace.read_city_commercial_launch_receipt_template(p_scope,'live') IS NULL THEN RETURN false; END IF;
 IF p_quantity IS NOT NULL AND (p_quantity<1 OR p_quantity>b.max_quantity) THEN RETURN false; END IF;
 IF p_amount IS NOT NULL AND (p_amount<100 OR p_amount>b.max_order_amount_minor) THEN RETURN false; END IF;
 SELECT count(*),coalesce(sum(amount_minor),0) INTO cnt,total FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id;
 IF cnt>=r.max_orders OR total>=r.max_total_minor OR (p_amount IS NOT NULL AND total+p_amount>r.max_total_minor) THEN RETURN false; END IF;
 IF (SELECT count(*) FROM marketplace.city_commercial_live_launch_orders WHERE release_id=r.id AND offer_scope_id=p_scope)>=b.max_orders OR (SELECT count(*) FROM marketplace.city_commercial_live_launch_orders lo JOIN marketplace.city_commercial_live_launch_offer_scopes bs ON bs.release_id=lo.release_id AND bs.offer_scope_id=lo.offer_scope_id WHERE lo.release_id=r.id AND bs.pincode=b.pincode AND bs.category_class=b.category_class AND (lo.bound_at AT TIME ZONE 'Asia/Kolkata')::date=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)>=b.daily_limit THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $$;
COMMIT;
