-- M6 isolated intake prototype. A customer starts and consents to an assisted draft.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_assisted_drafts (
  id uuid PRIMARY KEY,
  customer_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  approval_id uuid NOT NULL REFERENCES marketplace.gaon_saathi_request_approvals(id),
  lgd_district_code text NOT NULL REFERENCES marketplace.gaon_saathi_district_reference(lgd_district_code),
  request_kind text NOT NULL,
  item_code text NOT NULL,
  operator_user_id uuid REFERENCES neon_auth."user"(id),
  quantity integer CHECK (quantity > 0),
  site_policy_version text,
  prepared_site_id uuid REFERENCES marketplace.inventory_locations(id),
  consent_record_id uuid UNIQUE REFERENCES marketplace.consent_records(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  prepared_at timestamptz,
  CHECK (operator_user_id IS DISTINCT FROM customer_user_id),
  CHECK (
    (operator_user_id IS NULL AND quantity IS NULL AND site_policy_version IS NULL AND prepared_at IS NULL AND consent_record_id IS NULL)
    OR (operator_user_id IS NOT NULL AND site_policy_version IS NOT NULL AND prepared_at IS NOT NULL
        AND ((request_kind = 'supplies' AND quantity IS NOT NULL) OR (request_kind IN ('quote','rent') AND quantity IS NULL)))
  )
);

ALTER TABLE marketplace.gaon_saathi_assisted_drafts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION marketplace.my_gaon_saathi_request_eligibility(
  p_lgd_district_code text, p_request_kind text, p_item_code text
) RETURNS TABLE (approval_id uuid, site_location_id uuid, service_area_id uuid, policy_version text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT * FROM marketplace.eligible_gaon_saathi_request_sites(
    p_lgd_district_code, p_request_kind, p_item_code, auth.uid()
  );
$$;

-- Lock the facts used by the existing eligibility reader before preparing or consenting.
CREATE FUNCTION marketplace.lock_eligible_gaon_saathi_draft_policy(
  p_draft marketplace.gaon_saathi_assisted_drafts, p_operator_id uuid
) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_policy_version text;
BEGIN
  PERFORM 1 FROM marketplace.gaon_saathi_request_approvals approval
    JOIN marketplace.gaon_saathi_district_reference district ON district.lgd_district_code = approval.lgd_district_code
    JOIN marketplace.inventory_locations site ON site.id = approval.site_location_id
    JOIN marketplace.service_areas area ON area.id = approval.service_area_id
    JOIN marketplace.partner_profiles partner ON partner.id = area.partner_profile_id
    JOIN marketplace.organisations operator_org ON operator_org.id = partner.organisation_id
    JOIN marketplace.organisation_members member ON member.organisation_id = operator_org.id
    JOIN marketplace.gaon_saathi_operator_site_assignments assignment
      ON assignment.site_location_id = site.id AND assignment.organisation_member_id = member.id
   WHERE approval.id = p_draft.approval_id AND member.user_id = p_operator_id
   FOR SHARE OF approval, district, site, area, partner, operator_org, member, assignment;
  IF FOUND THEN
    SELECT eligibility.policy_version INTO v_policy_version
      FROM marketplace.eligible_gaon_saathi_request_sites(
        p_draft.lgd_district_code, p_draft.request_kind, p_draft.item_code, p_operator_id
      ) eligibility WHERE eligibility.approval_id = p_draft.approval_id
        AND (p_draft.prepared_site_id IS NULL OR eligibility.site_location_id=p_draft.prepared_site_id);
  END IF;
  IF v_policy_version IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_draft_site_ineligible' USING ERRCODE = '55000';
  END IF;
  RETURN v_policy_version;
END;
$$;

CREATE FUNCTION marketplace.start_my_gaon_saathi_draft(
  p_draft_id uuid, p_approval_id uuid, p_lgd_district_code text, p_request_kind text, p_item_code text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_customer uuid := auth.uid();
  v_draft marketplace.gaon_saathi_assisted_drafts;
BEGIN
  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE = '28000';
  END IF;
  IF p_draft_id IS NULL OR p_approval_id IS NULL OR p_lgd_district_code IS NULL
     OR p_request_kind IS NULL OR p_item_code IS NULL THEN
    RAISE EXCEPTION 'invalid_gaon_saathi_draft' USING ERRCODE = '22023';
  END IF;

  INSERT INTO marketplace.gaon_saathi_assisted_drafts
    (id,customer_user_id,approval_id,lgd_district_code,request_kind,item_code)
  SELECT p_draft_id,v_customer,approval.id,approval.lgd_district_code,approval.request_kind,approval.item_code
    FROM marketplace.active_gaon_saathi_request_approvals approval
   WHERE approval.id = p_approval_id
     AND approval.lgd_district_code = p_lgd_district_code AND approval.request_kind = p_request_kind
     AND approval.item_code = p_item_code
  FOR SHARE OF approval
  ON CONFLICT DO NOTHING RETURNING * INTO v_draft;
  IF NOT FOUND THEN
    SELECT * INTO v_draft FROM marketplace.gaon_saathi_assisted_drafts WHERE id = p_draft_id;
  END IF;
  IF v_draft.id IS NULL OR v_draft.customer_user_id <> v_customer THEN
    RAISE EXCEPTION 'gaon_saathi_draft_unavailable' USING ERRCODE = '42501';
  END IF;
  IF (v_draft.approval_id, v_draft.lgd_district_code, v_draft.request_kind, v_draft.item_code)
     IS DISTINCT FROM (p_approval_id, p_lgd_district_code, p_request_kind, p_item_code) THEN
    RAISE EXCEPTION 'conflicting_gaon_saathi_draft' USING ERRCODE = '22023';
  END IF;
  RETURN v_draft.id;
END;
$$;

CREATE FUNCTION marketplace.prepare_gaon_saathi_draft(p_draft_id uuid, p_quantity integer)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_operator uuid := auth.uid();
  v_draft marketplace.gaon_saathi_assisted_drafts;
  v_policy_version text;
BEGIN
  IF v_operator IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_draft FROM marketplace.gaon_saathi_assisted_drafts WHERE id = p_draft_id FOR UPDATE;
  IF NOT FOUND OR v_draft.customer_user_id = v_operator
     OR (v_draft.operator_user_id IS NOT NULL AND v_draft.operator_user_id <> v_operator) THEN
    RAISE EXCEPTION 'gaon_saathi_draft_unavailable' USING ERRCODE = '42501';
  END IF;
  v_policy_version := marketplace.lock_eligible_gaon_saathi_draft_policy(v_draft, v_operator);
  IF v_draft.operator_user_id IS NOT NULL THEN
    IF v_draft.quantity IS DISTINCT FROM p_quantity THEN
      RAISE EXCEPTION 'conflicting_gaon_saathi_draft' USING ERRCODE = '22023';
    END IF;
    RETURN v_draft.id;
  END IF;

  IF (v_draft.request_kind = 'supplies' AND (p_quantity IS NULL OR p_quantity <= 0))
     OR (v_draft.request_kind IN ('quote','rent') AND p_quantity IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid_gaon_saathi_draft_quantity' USING ERRCODE = '22023';
  END IF;
  UPDATE marketplace.gaon_saathi_assisted_drafts
     SET operator_user_id = v_operator, quantity = p_quantity, site_policy_version = v_policy_version,
         prepared_site_id = (SELECT site_location_id FROM marketplace.gaon_saathi_request_approvals
                              WHERE id=v_draft.approval_id),
         prepared_at = clock_timestamp()
   WHERE id = v_draft.id;
  RETURN v_draft.id;
END;
$$;

CREATE FUNCTION marketplace.read_my_gaon_saathi_draft(p_draft_id uuid)
RETURNS TABLE (
  draft_id uuid, lgd_district_code text, request_kind text, item_code text, quantity integer,
  site_policy_version text, draft_status text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT draft.id,draft.lgd_district_code,draft.request_kind,draft.item_code,draft.quantity,draft.site_policy_version,
         CASE WHEN draft.consent_record_id IS NOT NULL THEN 'CONSENT_RECORDED'
              WHEN draft.prepared_at IS NOT NULL THEN 'READY_FOR_REVIEW'
              ELSE 'AWAITING_OPERATOR' END
    FROM marketplace.gaon_saathi_assisted_drafts draft
   WHERE draft.id = p_draft_id AND draft.customer_user_id = auth.uid();
$$;

CREATE FUNCTION marketplace.consent_to_my_gaon_saathi_draft(
  p_draft_id uuid, p_reviewed_quantity integer, p_reviewed_site_policy_version text,
  p_notice_version text, p_customer_confirmed boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_customer uuid := auth.uid();
  v_draft marketplace.gaon_saathi_assisted_drafts;
  v_consent_id uuid;
BEGIN
  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_draft FROM marketplace.gaon_saathi_assisted_drafts
   WHERE id = p_draft_id AND customer_user_id = v_customer FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_draft_unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_customer_confirmed IS DISTINCT FROM true
     OR p_notice_version IS DISTINCT FROM 'GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0'
     OR v_draft.prepared_at IS NULL OR v_draft.quantity IS DISTINCT FROM p_reviewed_quantity
     OR v_draft.site_policy_version IS DISTINCT FROM p_reviewed_site_policy_version THEN
    RAISE EXCEPTION 'gaon_saathi_draft_consent_mismatch' USING ERRCODE = '22023';
  END IF;
  IF v_draft.consent_record_id IS NOT NULL THEN
    RETURN v_draft.consent_record_id;
  END IF;
  IF marketplace.lock_eligible_gaon_saathi_draft_policy(v_draft, v_draft.operator_user_id)
     IS DISTINCT FROM v_draft.site_policy_version THEN
    RAISE EXCEPTION 'gaon_saathi_draft_policy_changed' USING ERRCODE = '55000';
  END IF;

  INSERT INTO marketplace.consent_records (user_id,purpose,notice_version,consent_state)
  VALUES (v_customer,'GAON_SAATHI_DRAFT_REVIEW',p_notice_version,'GRANTED') RETURNING id INTO v_consent_id;
  UPDATE marketplace.gaon_saathi_assisted_drafts SET consent_record_id = v_consent_id WHERE id = v_draft.id;
  RETURN v_consent_id;
END;
$$;

REVOKE ALL ON marketplace.gaon_saathi_assisted_drafts FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.lock_eligible_gaon_saathi_draft_policy(marketplace.gaon_saathi_assisted_drafts,uuid)
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.my_gaon_saathi_request_eligibility(text,text,text),
  marketplace.start_my_gaon_saathi_draft(uuid,uuid,text,text,text), marketplace.prepare_gaon_saathi_draft(uuid,integer),
  marketplace.read_my_gaon_saathi_draft(uuid), marketplace.consent_to_my_gaon_saathi_draft(uuid,integer,text,text,boolean)
  FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION marketplace.my_gaon_saathi_request_eligibility(text,text,text),
  marketplace.start_my_gaon_saathi_draft(uuid,uuid,text,text,text), marketplace.prepare_gaon_saathi_draft(uuid,integer),
  marketplace.read_my_gaon_saathi_draft(uuid), marketplace.consent_to_my_gaon_saathi_draft(uuid,integer,text,text,boolean)
  TO authenticated;

COMMIT;
