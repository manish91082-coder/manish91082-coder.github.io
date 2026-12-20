-- Disposable intake and owner-only receipts for privacy requests.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'customer_data_requests_require_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE TABLE marketplace.customer_data_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  request_kind text NOT NULL CHECK (request_kind IN ('COPY','CORRECTION','DELETION')),
  request_status text NOT NULL DEFAULT 'SUBMITTED' CHECK (request_status='SUBMITTED'),
  notice_version text NOT NULL CHECK (notice_version='GRAMSETU-DATA-REQUEST-1.0'),
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (customer_profile_id,request_kind)
);
ALTER TABLE marketplace.customer_data_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.customer_data_requests FROM PUBLIC,anonymous,authenticated;
CREATE TRIGGER customer_data_requests_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.customer_data_requests
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.require_customer_data_request_profile()
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile uuid;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL OR EXISTS (
    SELECT 1 FROM marketplace.organisation_members member
    WHERE member.user_id=v_actor AND member.membership_status='ACTIVE' AND (
      member.member_role='PARTNER_OPERATOR' OR
      (member.member_role IN ('OWNER','ADMIN') AND EXISTS (
        SELECT 1 FROM marketplace.gaon_saathi_operator_site_assignments assignment
        WHERE assignment.organisation_member_id=member.id AND assignment.revoked_at IS NULL
      ))
    )
  ) THEN
    RAISE EXCEPTION 'customer_data_request_customer_required' USING ERRCODE='42501';
  END IF;
  SELECT buyer.id INTO v_profile FROM marketplace.customer_profiles buyer
    JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=buyer.id
   WHERE buyer.user_id=v_actor;
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'customer_data_request_customer_required' USING ERRCODE='42501';
  END IF;
  RETURN v_profile;
END;
$$;

CREATE FUNCTION marketplace.list_my_customer_data_requests()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_profile uuid := marketplace.require_customer_data_request_profile();
  v_receipts jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',request.id,'kind',request.request_kind,
     'status',request.request_status,'submitted_at',request.submitted_at) ORDER BY request.submitted_at,request.id),'[]'::jsonb)
    INTO v_receipts FROM marketplace.customer_data_requests request WHERE request.customer_profile_id=v_profile;
  RETURN jsonb_build_object('actor_id',auth.uid(),'receipts',v_receipts);
END;
$$;

CREATE FUNCTION marketplace.submit_my_customer_data_request(
  p_kind text,p_notice_version text,p_confirmed boolean,p_expected_actor uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_profile uuid := marketplace.require_customer_data_request_profile();
BEGIN
  IF p_expected_actor IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'customer_data_request_account_changed' USING ERRCODE='42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('COPY','CORRECTION','DELETION') OR
     p_notice_version IS DISTINCT FROM 'GRAMSETU-DATA-REQUEST-1.0' OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'customer_data_request_confirmation_required' USING ERRCODE='22023';
  END IF;
  INSERT INTO marketplace.customer_data_requests(customer_profile_id,request_kind,notice_version)
  VALUES(v_profile,p_kind,p_notice_version) ON CONFLICT (customer_profile_id,request_kind) DO NOTHING;
  RETURN marketplace.list_my_customer_data_requests();
END;
$$;

REVOKE ALL ON FUNCTION marketplace.require_customer_data_request_profile(),marketplace.list_my_customer_data_requests(),
  marketplace.submit_my_customer_data_request(text,text,boolean,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_customer_data_requests(),
  marketplace.submit_my_customer_data_request(text,text,boolean,uuid) TO authenticated;
COMMIT;
