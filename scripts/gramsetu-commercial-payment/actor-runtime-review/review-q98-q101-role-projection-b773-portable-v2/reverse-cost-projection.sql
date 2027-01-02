-- Additional private local TEST projection. No runtime/login/browser grants.
BEGIN;
DO $$ BEGIN IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'disposable_database_required' USING ERRCODE='42501'; END IF; END $$;
CREATE TABLE gs_reverse_cost_review.read_assignments(
 id uuid PRIMARY KEY, return_id uuid NOT NULL REFERENCES marketplace.returns(id),
 order_id uuid NOT NULL REFERENCES marketplace.orders(id),
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 role text NOT NULL CHECK(role IN('SELLER','OPERATIONS','FINANCE')),
 reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 approver_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256~'^[a-f0-9]{64}$'),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)),
 CHECK(actor_id<>reviewer_id AND actor_id<>approver_id AND reviewer_id<>approver_id),
 CHECK(valid_until>granted_at AND valid_until<=granted_at+interval '15 minutes'),
 UNIQUE(return_id,actor_id,role)
);
CREATE TABLE gs_reverse_cost_review.read_assignment_revocations(
 assignment_id uuid PRIMARY KEY REFERENCES gs_reverse_cost_review.read_assignments(id),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['read_assignments','read_assignment_revocations'] LOOP
 EXECUTE format('ALTER TABLE gs_reverse_cost_review.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON gs_reverse_cost_review.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_reverse_cost_review.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t);
 END LOOP;END $$;
-- Read-only projection; explicit return and expected role, never search by arbitrary supplier/order.
-- External caller authority is deliberately NOT supplied; a future independently reviewed
-- finite signed route must supply actor identity, session, source, exact reviewed scope.
CREATE FUNCTION gs_reverse_cost_review.read_assigned(p_return uuid,p_role text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,marketplace,gs_reverse_cost_review,pg_temp AS $$
DECLARE c record; u uuid:=auth.uid();a gs_reverse_cost_review.read_assignments;
 l gs_reverse_cost_review.liabilities; rs text; fs text; approved bigint; recorded bigint; result jsonb;
BEGIN
 IF p_return IS NULL OR u IS NULL OR p_role IS NULL OR p_role NOT IN('BUYER','SELLER','OPERATIONS','FINANCE') THEN
  RAISE EXCEPTION 'reverse_projection_scope_required' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT c FROM gs_reverse_cost_review.context(p_return);
 IF p_role='BUYER' THEN
  IF u IS DISTINCT FROM c.buyer_id THEN RAISE EXCEPTION 'reverse_projection_scope_required' USING ERRCODE='42501';END IF;
 ELSE
  SELECT * INTO a FROM gs_reverse_cost_review.read_assignments x WHERE x.return_id=p_return AND x.order_id=c.order_id AND x.actor_id=u AND x.role=p_role
   AND x.granted_at<=clock_timestamp() AND x.valid_until>clock_timestamp()
   AND NOT EXISTS(SELECT 1 FROM gs_reverse_cost_review.read_assignment_revocations r WHERE r.assignment_id=x.id) FOR SHARE OF x;
  IF NOT FOUND OR NOT gs_reverse_cost_review.current_independent(a.reviewer_id,'VERIFIER',c.order_id,c.supplier_id,c.buyer_id,c.receiver_id,c.reviewer_id)
   OR NOT gs_reverse_cost_review.current_independent(a.approver_id,'OPERATIONS_ADMIN',c.order_id,c.supplier_id,c.buyer_id,c.receiver_id,c.reviewer_id)
  THEN RAISE EXCEPTION 'reverse_projection_scope_required' USING ERRCODE='42501';END IF;
  IF p_role='SELLER' THEN
   IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations x WHERE x.role='SELLER' AND x.actor_user_id=u AND x.organisation_id=c.supplier_id AND marketplace.city_commercial_actor_activation_is_current(x.id))
   THEN RAISE EXCEPTION 'reverse_projection_scope_required' USING ERRCODE='42501';END IF;
  ELSIF NOT gs_reverse_cost_review.current_independent(u,CASE p_role WHEN 'OPERATIONS' THEN 'OPERATIONS_ADMIN' ELSE 'FINANCE' END,c.order_id,c.supplier_id,c.buyer_id,c.receiver_id,c.reviewer_id)
  THEN RAISE EXCEPTION 'reverse_projection_scope_required' USING ERRCODE='42501';END IF;
 END IF;
 SELECT r.return_status INTO STRICT rs FROM marketplace.returns r WHERE r.id=p_return AND r.order_id=c.order_id;
 SELECT f.refund_status,i.amount_minor,j.amount_minor INTO fs,approved,recorded
 FROM marketplace.city_commercial_refund_intents i JOIN marketplace.refunds f ON f.id=i.refund_id AND f.order_id=c.order_id
 LEFT JOIN marketplace.commercial_refund_journal j ON j.refund_id=i.refund_id AND j.currency='INR'
 WHERE i.return_id=p_return;
 -- Return collection fee is always zero. Actual original-method refund amount
 -- is solely canonical intent/journal, never derived from reverse liability.
 result:=jsonb_build_object('testOnly',true,'currency','INR','returnStatus',rs,'collectionFeeMinor',0,'refundStatus',coalesce(fs,'NOT_APPROVED'),'approvedRefundMinor',approved,'recordedRefundMinor',recorded);
 IF p_role='BUYER' THEN RETURN result;END IF;
 SELECT * INTO l FROM gs_reverse_cost_review.liabilities x WHERE x.return_id=p_return AND x.order_id=c.order_id AND x.supplier_id=c.supplier_id
 ORDER BY CASE WHEN x.responsibility='HOLD' THEN 1 ELSE 0 END,x.approved_at DESC LIMIT 1;
 RETURN result||jsonb_build_object('responsibility',coalesce(l.responsibility,'PENDING_REVIEW'),
  'reviewedCostMinor',CASE WHEN p_role='SELLER' AND l.responsibility IS DISTINCT FROM 'SUPPLIER' THEN NULL ELSE l.amount_minor END,
  'settlementAction','NOT_AUTHORIZED','buyerCollectionFeeDeductionMinor',0);
EXCEPTION WHEN no_data_found THEN RAISE EXCEPTION 'reverse_projection_scope_required' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION gs_reverse_cost_review.read_assigned(uuid,text) FROM PUBLIC,anonymous,authenticated;
COMMIT;
