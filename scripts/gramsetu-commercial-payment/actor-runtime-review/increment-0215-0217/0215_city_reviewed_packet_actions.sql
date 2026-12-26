-- 0215 REVIEW ONLY: actor-bound opaque reviewed physical action projection & private issuer.
-- Exact 0212 14cc1f8c1fbfbdf2286dbcaf3e8106e4ae4d2fd22cbbf82207c1f84f183fcfcd. No real activation.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0215 requires closed empty ops registry';END IF;
 FOR r IN SELECT * FROM (VALUES ('gramsetu_ops_private.current_grant(uuid)','412a418ef39f7217c0b4a7056aa5b7a0654ee4903e5c0f230ce1a4d573e34340','{gs_ops_proof_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_private.current_lane()','847c7609f850db4c5d2e17676fff35e21d4cabc6ea6df76c082098a3eeea581e','{gs_ops_proof_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_private.grant_scope_sha(gramsetu_ops_private.operation_grants)','236bded22c0f784ccc738a7e2a501199fe8e091759ef76a93b49cefe4e53535a','{gs_ops_proof_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'),
('gramsetu_ops_private.staff_lane_current(uuid,text)','7577ea96406c9c73bafcb068b0d18d3b7da674754715a53a197b34cbaaf37eb6','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}','postgres'),
('gramsetu_ops_private.verify_bound(text,text,uuid,jsonb)','f8376caa29b9ce546b0bf8ec7033a28a6404bf19602d47d90361d015ede23394','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_wrapper_owner=X/gs_ops_proof_owner}','gs_ops_proof_owner'))x(sig,defsha,acl_,owner_) LOOP
 IF to_regprocedure(r.sig) IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.defsha AND p.proacl::text IS NOT DISTINCT FROM r.acl_ AND pg_get_userbyid(p.proowner)=r.owner_) THEN RAISE EXCEPTION '0215 exact prerequisite drift %',r.sig;END IF;
 END LOOP;
END $pin$;
DO $constraint_pin$ DECLARE r record; BEGIN
 FOR r IN SELECT * FROM (VALUES
 ('operation_grants_resource_kind_check','CHECK ((resource_kind = ANY (ARRAY[''application_policy_role''::text, ''enrollment_policy''::text, ''self_list''::text, ''enrollment''::text, ''enrollment_document_policy''::text, ''document''::text, ''intake''::text, ''assigned_list''::text, ''assignment''::text, ''catalogue_policy''::text, ''catalogue_draft''::text, ''inbound_receipt''::text, ''custody_transfer''::text])))'),
 ('operation_grants_check3','CHECK (((resource_kind = ANY (ARRAY[''self_list''::text, ''assigned_list''::text, ''application_policy_role''::text, ''catalogue_policy''::text])) = (resource_id IS NULL)))'),
 ('operation_grants_check4','CHECK (((operation = ANY (ARRAY[''read_city_commercial_enrollment_policy''::text, ''read_my_city_commercial_enrollments''::text, ''read_my_city_commercial_actor_activations''::text, ''list_my_city_commercial_membership_documents''::text, ''read_my_city_commercial_membership_document''::text, ''list_my_city_commercial_enrollment_review_work''::text])) OR (approved_args_sha256 IS NOT NULL)))')
 ) x(cn,df) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conrelid='gramsetu_ops_private.operation_grants'::regclass AND c.conname=r.cn AND pg_get_constraintdef(c.oid)=r.df AND c.convalidated) THEN RAISE EXCEPTION '0215 grant constraint drift %',r.cn;END IF;
 END LOOP;
END $constraint_pin$;
ALTER TABLE gramsetu_ops_private.operation_grants DROP CONSTRAINT operation_grants_resource_kind_check, ADD CONSTRAINT operation_grants_resource_kind_check CHECK(resource_kind IN('application_policy_role','enrollment_policy','self_list','enrollment','enrollment_document_policy','document','intake','assigned_list','assignment','catalogue_policy','catalogue_draft','inbound_receipt','custody_transfer','reviewed_packet_action'));
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_grant(p_id uuid)
 RETURNS gramsetu_ops_private.operation_grants
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants;
BEGIN
 SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=p_id AND lane=b.lane FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.valid_from>clock_timestamp() OR g.valid_until<=clock_timestamp() OR g.valid_until>b.valid_until
 OR g.scope_sha256 IS DISTINCT FROM gramsetu_ops_private.grant_scope_sha(g) OR NOT gramsetu_ops_private.staff_lane_current(g.actor_user_id,g.lane)
 OR NOT gramsetu_ops_private.independent_reviewers_current(g.independent_reviewer_id,g.independent_approver_id,g.valid_from)
 OR NOT EXISTS(SELECT 1 FROM (VALUES
('gs_ops_applicant_rpc','read_city_commercial_enrollment_policy','application_policy_role'),
('gs_ops_applicant_rpc','submit_city_commercial_enrollment','enrollment_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_enrollments','self_list'),
('gs_ops_applicant_rpc','read_my_city_commercial_actor_activations','self_list'),
('gs_ops_applicant_rpc','list_my_city_commercial_membership_documents','self_list'),
('gs_ops_applicant_rpc','activate_my_city_commercial_buyer','enrollment'),
('gs_ops_applicant_rpc','issue_my_city_commercial_membership_document','enrollment_document_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_membership_document','document'),
('gs_ops_verifier_rpc','review_registration','intake'),
('gs_ops_verifier_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_activator_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_verifier_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_activator_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_catalogue_seller_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_producer_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_producer_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_verifier_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_publish_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_city_commercial_catalogue_review_evidence','catalogue_draft'),
('gs_ops_catalogue_seller_rpc','submit_city_commercial_catalogue_draft','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','confirm_city_commercial_catalogue_producer','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','review_city_commercial_catalogue','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','publish_city_commercial_catalogue','catalogue_draft'),
('gs_ops_source_receive_rpc','receive_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_source_inspect_rpc','inspect_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_custody_dispatch_rpc','dispatch_city_inventory_custody','custody_transfer'),
('gs_ops_custody_receive_rpc','receive_city_inventory_custody','custody_transfer'),
('gs_ops_custody_dispatch_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_custody_receive_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_dispatch_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_source_inspect_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_source_inspect_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_dispatch_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_dispatch_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action'),
('gs_ops_custody_receive_rpc','list_my_reviewed_packet_actions','self_list'),
('gs_ops_custody_receive_rpc','resolve_my_reviewed_packet_action','reviewed_packet_action')
 ) AS v(lane,op,kind) WHERE (v.lane,v.op,v.kind)=(g.lane,g.operation,g.resource_kind))
 THEN RAISE EXCEPTION '0209 grant denied' USING ERRCODE='42501'; END IF;
 RETURN g;
END $function$;
-- New custody review records contain only exact count, transaction refs and reviewed evidence metadata.
-- They are private, append-only, and can only be provisioned by separately reviewed trusted authority.
CREATE TABLE gramsetu_ops_private.custody_packet_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operation text NOT NULL CHECK(operation IN('dispatch_city_inventory_custody','receive_city_inventory_custody')),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id), transfer_id uuid NOT NULL, route_id uuid NOT NULL REFERENCES marketplace.inventory_transfer_routes(id),
 source_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id), quantity integer NOT NULL CHECK(quantity BETWEEN 0 AND 1000), intact boolean,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'), evidence_reference uuid NOT NULL UNIQUE,
 independent_reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id), independent_approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), valid_until timestamptz NOT NULL,
 CHECK(actor_id<>independent_reviewer_id AND actor_id<>independent_approver_id AND independent_reviewer_id<>independent_approver_id),
 CHECK(isfinite(reviewed_at) AND isfinite(valid_until) AND valid_until>reviewed_at AND valid_until<=reviewed_at+interval '1 day'),
 CHECK((operation='dispatch_city_inventory_custody' AND quantity>0 AND intact IS NULL) OR (operation='receive_city_inventory_custody' AND intact IS NOT NULL)), UNIQUE(operation,transfer_id)
);
CREATE TABLE gramsetu_ops_private.custody_packet_revocations(
 packet_id uuid PRIMARY KEY REFERENCES gramsetu_ops_private.custody_packet_reviews(id), revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE gramsetu_ops_private.reviewed_packet_actions(
 action_handle uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 grant_id uuid NOT NULL UNIQUE REFERENCES gramsetu_ops_private.operation_grants(id), source_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id), lane text NOT NULL, operation text NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 CHECK(expires_at>issued_at), UNIQUE(actor_id,operation,source_id)
);
ALTER TABLE gramsetu_ops_private.custody_packet_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_ops_private.custody_packet_revocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE gramsetu_ops_private.reviewed_packet_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gramsetu_ops_private.custody_packet_reviews,gramsetu_ops_private.custody_packet_revocations,gramsetu_ops_private.reviewed_packet_actions FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER custody_packet_review_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_ops_private.custody_packet_reviews FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER custody_packet_revocations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_ops_private.custody_packet_revocations FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE TRIGGER reviewed_packet_action_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gramsetu_ops_private.reviewed_packet_actions FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite();
CREATE FUNCTION gramsetu_ops_private.lock_custody_packet_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN PERFORM 1 FROM gramsetu_ops_private.custody_packet_reviews WHERE id=NEW.packet_id FOR UPDATE; RETURN NEW;END $fn$;
CREATE TRIGGER custody_packet_revocation_lock BEFORE INSERT ON gramsetu_ops_private.custody_packet_revocations FOR EACH ROW EXECUTE FUNCTION gramsetu_ops_private.lock_custody_packet_revocation();
-- Internal trusted resolver. It reconstructs args from canonical reviewed rows; no caller-provided digest or payload.
-- Actor is selected by the immutable operation grant, not by a client. Canonical action rechecks scope and locks.
CREATE FUNCTION gramsetu_ops_private.packet_action_data(p_grant uuid,p_source uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_ops_private.operation_grants; b gramsetu_ops_private.lane_binding; q marketplace.city_commercial_inbound_packets; c gramsetu_ops_private.custody_packet_reviews;
 args jsonb; expires timestamptz; qty integer; accepted integer; loc uuid; title text; done boolean:=false; expected text;
BEGIN
 IF NOT gramsetu_ops_private.reviewed_wiring() THEN RAISE EXCEPTION '0215 wiring closed' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=p_grant FOR SHARE;
 SELECT * INTO STRICT b FROM gramsetu_ops_private.lane_binding WHERE lane=g.lane FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.valid_from>clock_timestamp() OR g.valid_until<=clock_timestamp()
 OR b.database_name IS DISTINCT FROM current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp() OR g.valid_until>b.valid_until
 OR g.scope_sha256 IS DISTINCT FROM gramsetu_ops_private.grant_scope_sha(g) OR g.approved_args_sha256 IS NULL
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_ops_private.effective_allowlist_sha(b.lane)
 OR NOT gramsetu_ops_private.staff_lane_current(g.actor_user_id,g.lane)
 OR NOT gramsetu_ops_private.independent_reviewers_current(g.independent_reviewer_id,g.independent_approver_id,g.valid_from)
 THEN RAISE EXCEPTION '0215 grant stale/denied' USING ERRCODE='42501';END IF;
 IF g.operation IN('receive_city_commercial_source_inventory','inspect_city_commercial_source_inventory') THEN
  SELECT * INTO STRICT q FROM marketplace.city_commercial_inbound_packets WHERE id=p_source FOR SHARE;
  IF q.actor_id<>g.actor_user_id OR q.approved_by<>g.independent_approver_id OR q.evidence_sha256<>g.review_evidence_sha256
  OR q.valid_until<=clock_timestamp() OR q.approved_at>clock_timestamp() OR NOT marketplace.commercial_payment_mode_matches_database(q.mode)
  OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations WHERE packet_id=q.id)
  OR g.resource_kind<>'inbound_receipt' OR g.resource_id IS DISTINCT FROM q.receipt_id THEN RAISE EXCEPTION '0215 inbound packet stale/denied' USING ERRCODE='42501';END IF;
  IF g.operation='receive_city_commercial_source_inventory' AND g.lane='gs_ops_source_receive_rpc' AND q.operation='RECEIVE' AND g.aux_id=q.listing_id AND g.policy_id=q.location_id THEN
   args:=jsonb_build_object('p_listing',q.listing_id,'p_location',q.location_id,'p_receipt',q.receipt_id,'p_shipment_ref',q.shipment_ref,'p_quantity',q.counted,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_receipts WHERE id=q.receipt_id);
  ELSIF g.operation='inspect_city_commercial_source_inventory' AND g.lane='gs_ops_source_inspect_rpc' AND q.operation='INSPECT' AND g.aux_id=q.id THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_receipts WHERE id=q.receipt_id)
   OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations WHERE packet_id=q.receipt_id) THEN RAISE EXCEPTION '0215 source receipt stale' USING ERRCODE='42501';END IF;
   args:=jsonb_build_object('p_receipt',q.receipt_id,'p_inspection',q.id,'p_counted',q.counted,'p_accepted',q.accepted,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_inspections WHERE id=q.id);
  ELSE RAISE EXCEPTION '0215 inbound scope mismatch' USING ERRCODE='42501';END IF;
  qty:=q.counted;accepted:=q.accepted;loc:=q.location_id;expires:=least(q.valid_until,g.valid_until,b.valid_until);
 ELSE
  SELECT * INTO STRICT c FROM gramsetu_ops_private.custody_packet_reviews WHERE id=p_source FOR SHARE;
  IF c.operation<>g.operation OR c.actor_id<>g.actor_user_id OR c.evidence_sha256<>g.review_evidence_sha256
  OR (c.independent_reviewer_id,c.independent_approver_id) IS DISTINCT FROM (g.independent_reviewer_id,g.independent_approver_id)
  OR c.reviewed_at>clock_timestamp() OR c.valid_until<=clock_timestamp()
  OR NOT gramsetu_ops_private.independent_reviewers_current(c.independent_reviewer_id,c.independent_approver_id,c.reviewed_at)
  OR EXISTS(SELECT 1 FROM gramsetu_ops_private.custody_packet_revocations WHERE packet_id=c.id)
  OR g.resource_kind<>'custody_transfer' OR g.resource_id IS DISTINCT FROM c.transfer_id THEN RAISE EXCEPTION '0215 custody packet stale/denied' USING ERRCODE='42501';END IF;
  IF g.operation='dispatch_city_inventory_custody' AND g.lane='gs_ops_custody_dispatch_rpc' AND g.aux_id=c.route_id AND g.policy_id=c.source_lot_id THEN
   SELECT source_location_id INTO STRICT loc FROM marketplace.inventory_transfer_routes WHERE id=c.route_id;
   IF NOT EXISTS(SELECT 1 FROM marketplace.inventory_transfer_routes r JOIN marketplace.inventory_lots l ON l.id=c.source_lot_id AND l.inventory_location_id=r.source_location_id AND l.organisation_id=r.stock_owner_id AND l.product_sku_id=r.product_sku_id WHERE r.id=c.route_id AND r.authorisation_status='VERIFIED') THEN RAISE EXCEPTION '0215 dispatch route/lot denied' USING ERRCODE='42501';END IF;
   args:=jsonb_build_object('p_transfer_id',c.transfer_id,'p_route_id',c.route_id,'p_source_lot_id',c.source_lot_id,'p_quantity',c.quantity,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.inventory_transfer_dispatches WHERE transfer_id=c.transfer_id);
  ELSIF g.operation='receive_city_inventory_custody' AND g.lane='gs_ops_custody_receive_rpc' THEN
   SELECT r.destination_location_id INTO STRICT loc FROM marketplace.inventory_transfer_dispatches d JOIN marketplace.inventory_transfer_routes r ON r.id=d.route_id WHERE d.transfer_id=c.transfer_id AND d.route_id=c.route_id AND d.source_lot_id=c.source_lot_id AND d.dispatcher_id<>c.actor_id;
   args:=jsonb_build_object('p_transfer_id',c.transfer_id,'p_received_quantity',c.quantity,'p_received_intact',c.intact,'p_confirmed',true);
   done:=EXISTS(SELECT 1 FROM marketplace.inventory_transfer_receipts WHERE transfer_id=c.transfer_id) OR EXISTS(SELECT 1 FROM marketplace.inventory_transfer_discrepancies WHERE transfer_id=c.transfer_id);
  ELSE RAISE EXCEPTION '0215 custody scope mismatch' USING ERRCODE='42501';END IF;
  qty:=c.quantity;accepted:=NULL;expires:=least(c.valid_until,g.valid_until,b.valid_until);
 END IF;
 expected:=encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(args),'UTF8')),'hex');
 IF expected IS DISTINCT FROM g.approved_args_sha256 THEN RAISE EXCEPTION '0215 exact args digest mismatch' USING ERRCODE='42501';END IF;
 SELECT left(location_name,120) INTO STRICT title FROM marketplace.inventory_locations WHERE id=loc;
 RETURN jsonb_build_object('actor',g.actor_user_id,'lane',g.lane,'operation',g.operation,'grant_id',g.id,'args',args,'planned_quantity',qty,'accepted_quantity',accepted,'site_label_hi',title,'expires_at',expires,'status',CASE WHEN done THEN 'ALREADY_APPLIED' ELSE 'PENDING' END);
END $fn$;
-- Issuer cannot create any operation grant or source evidence. Only wraps existing immutable reviewed grant and packet.
CREATE ROLE gs_ops_packet_issuer NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE FUNCTION gramsetu_ops_private.issue_reviewed_packet_action(p_grant uuid,p_source uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE d jsonb; a gramsetu_ops_private.reviewed_packet_actions;
BEGIN
 IF session_user<>'gs_ops_packet_issuer' THEN RAISE EXCEPTION '0215 issuer role required' USING ERRCODE='42501';END IF;
 d:=gramsetu_ops_private.packet_action_data(p_grant,p_source);
 IF d->>'status'<>'PENDING' THEN RAISE EXCEPTION '0215 action already applied' USING ERRCODE='42501';END IF;
 INSERT INTO gramsetu_ops_private.reviewed_packet_actions(grant_id,source_id,actor_id,lane,operation,expires_at)
 VALUES(p_grant,p_source,(d->>'actor')::uuid,d->>'lane',d->>'operation',(d->>'expires_at')::timestamptz)
 ON CONFLICT(grant_id) DO NOTHING;
 SELECT * INTO STRICT a FROM gramsetu_ops_private.reviewed_packet_actions WHERE grant_id=p_grant;
 IF a.source_id IS DISTINCT FROM p_source OR a.actor_id::text IS DISTINCT FROM d->>'actor' OR a.lane IS DISTINCT FROM d->>'lane' OR a.operation IS DISTINCT FROM d->>'operation' OR a.expires_at IS DISTINCT FROM (d->>'expires_at')::timestamptz THEN RAISE EXCEPTION '0215 exact issuer replay mismatch' USING ERRCODE='42501';END IF;
 RETURN a.action_handle;
END $fn$;
GRANT USAGE ON SCHEMA gramsetu_ops_private TO gs_ops_packet_issuer;
REVOKE ALL ON FUNCTION gramsetu_ops_private.issue_reviewed_packet_action(uuid,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.issue_reviewed_packet_action(uuid,uuid) TO gs_ops_packet_issuer;
-- Only own actor+exact lane. Resolver is backend-only, NOT a browser route.
CREATE FUNCTION gramsetu_ops_runtime.list_my_reviewed_packet_actions(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('list_my_reviewed_packet_actions','self_list',NULL,jsonb_build_object('p_limit',p_limit)); a gramsetu_ops_private.reviewed_packet_actions; d jsonb; rows jsonb:='[]';
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '0215 list cap' USING ERRCODE='42501';END IF;
 FOR a IN SELECT ra.* FROM gramsetu_ops_private.reviewed_packet_actions ra JOIN gramsetu_ops_private.operation_grants g ON g.id=ra.grant_id
 WHERE ra.actor_id=actor AND ra.lane=session_user AND ra.expires_at>clock_timestamp() AND g.revoked_at IS NULL AND g.valid_until>clock_timestamp()
 ORDER BY ra.issued_at DESC,ra.action_handle LIMIT 100 LOOP
  EXIT WHEN jsonb_array_length(rows)>=p_limit;
  BEGIN
   d:=gramsetu_ops_private.packet_action_data(a.grant_id,a.source_id);
   rows:=rows||jsonb_build_array(jsonb_build_object('action_handle',a.action_handle,'operation',a.operation,'label_hi',CASE a.operation WHEN 'receive_city_commercial_source_inventory' THEN 'सामान प्राप्त करें' WHEN 'inspect_city_commercial_source_inventory' THEN 'माल की जाँच' WHEN 'dispatch_city_inventory_custody' THEN 'माल भेजें' ELSE 'माल स्वीकार करें' END,'planned_quantity',d->'planned_quantity','accepted_quantity',d->'accepted_quantity','site_label_hi',d->'site_label_hi','expires_at',d->'expires_at','status',d->'status'));
  EXCEPTION WHEN insufficient_privilege OR no_data_found THEN CONTINUE;
  END;
 END LOOP;
 RETURN rows;
END $fn$;
CREATE FUNCTION gramsetu_ops_runtime.resolve_my_reviewed_packet_action(p_handle uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE actor uuid:=gramsetu_ops_private.verify_bound('resolve_my_reviewed_packet_action','reviewed_packet_action',p_handle,jsonb_build_object('p_handle',p_handle)); a gramsetu_ops_private.reviewed_packet_actions; d jsonb;
BEGIN
 SELECT * INTO STRICT a FROM gramsetu_ops_private.reviewed_packet_actions WHERE action_handle=p_handle AND actor_id=actor AND lane=session_user AND expires_at>clock_timestamp() FOR SHARE;
 d:=gramsetu_ops_private.packet_action_data(a.grant_id,a.source_id);
 IF d->>'actor' IS DISTINCT FROM actor::text OR d->>'lane' IS DISTINCT FROM session_user::text THEN RAISE EXCEPTION '0215 action actor/lane mismatch' USING ERRCODE='42501';END IF;
 IF d->>'status'='ALREADY_APPLIED' THEN RETURN jsonb_build_object('status','ALREADY_APPLIED');END IF;
 RETURN jsonb_build_object('status','PENDING','grant_id',d->'grant_id','operation',d->'operation','args',d->'args');
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_private.lock_custody_packet_revocation(),gramsetu_ops_private.packet_action_data(uuid,uuid),gramsetu_ops_runtime.list_my_reviewed_packet_actions(integer),gramsetu_ops_runtime.resolve_my_reviewed_packet_action(uuid) FROM PUBLIC,anonymous,authenticated;
-- Both wrappers owned by existing canonical schema owner to avoid raw table grants to runtime/proof/wrapper roles; exact actor proof only.
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_reviewed_packet_actions(integer),gramsetu_ops_runtime.resolve_my_reviewed_packet_action(uuid) TO gs_ops_source_receive_rpc,gs_ops_source_inspect_rpc,gs_ops_custody_dispatch_rpc,gs_ops_custody_receive_rpc;
DO $closed$ BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.reviewed_packet_actions) OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gs_ops_packet_issuer' AND rolcanlogin) THEN RAISE EXCEPTION '0215 closed invariant';END IF;
END $closed$;
COMMIT;
