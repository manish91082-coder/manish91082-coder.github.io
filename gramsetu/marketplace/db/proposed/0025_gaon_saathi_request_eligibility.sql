-- M6 isolated read-only eligibility. Import district codes from the existing MP administrative master.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_district_reference (
  lgd_district_code text PRIMARY KEY CHECK (lgd_district_code ~ '^[1-9][0-9]*$'),
  district_name text NOT NULL UNIQUE CHECK (btrim(district_name) <> '')
);

CREATE TABLE marketplace.gaon_saathi_request_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  service_area_id uuid NOT NULL REFERENCES marketplace.service_areas(id),
  lgd_district_code text NOT NULL REFERENCES marketplace.gaon_saathi_district_reference(lgd_district_code),
  request_kind text NOT NULL,
  item_code text NOT NULL,
  approval_status text NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING','VERIFIED','SUSPENDED')),
  policy_version text NOT NULL CHECK (btrim(policy_version) <> ''),
  CHECK (
    (request_kind = 'supplies' AND item_code IN ('school-notebooks','cleaning-brush','cloth-bag'))
    OR (request_kind = 'quote' AND item_code IN ('cycle-repair','sewing-machine-repair'))
    OR (request_kind = 'rent' AND item_code = 'handcart-rental')
  ),
  UNIQUE (site_location_id,service_area_id,lgd_district_code,request_kind,item_code)
);

CREATE INDEX gaon_saathi_request_eligibility_idx ON marketplace.gaon_saathi_request_approvals
  (lgd_district_code,request_kind,item_code) WHERE approval_status = 'VERIFIED';

CREATE TABLE marketplace.gaon_saathi_operator_site_assignments (
  site_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  organisation_member_id uuid NOT NULL REFERENCES marketplace.organisation_members(id),
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY (site_location_id,organisation_member_id),
  CHECK (revoked_at IS NULL OR revoked_at >= assigned_at)
);

ALTER TABLE marketplace.gaon_saathi_district_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_request_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.gaon_saathi_operator_site_assignments ENABLE ROW LEVEL SECURITY;

-- District-wide capability shared by customer draft start and operator eligibility.
CREATE VIEW marketplace.active_gaon_saathi_request_approvals AS
SELECT approval.id, approval.site_location_id, approval.service_area_id, approval.lgd_district_code,
       approval.request_kind, approval.item_code, approval.policy_version, operator_org.id AS organisation_id
  FROM marketplace.gaon_saathi_request_approvals approval
  JOIN marketplace.gaon_saathi_district_reference district ON district.lgd_district_code = approval.lgd_district_code
  JOIN marketplace.inventory_locations site ON site.id = approval.site_location_id
  JOIN marketplace.service_areas area ON area.id = approval.service_area_id
  JOIN marketplace.partner_profiles partner ON partner.id = area.partner_profile_id
  JOIN marketplace.organisations operator_org ON operator_org.id = partner.organisation_id
 WHERE approval.approval_status = 'VERIFIED'
   AND area.state = 'Madhya Pradesh' AND area.district = district.district_name AND site.district = district.district_name
   AND area.block_or_tehsil IS NULL AND area.pincode IS NULL
   AND area.organisation_id = operator_org.id AND site.organisation_id = operator_org.id
   AND area.service_status = 'ACTIVE' AND area.daily_capacity > 0 AND site.location_status = 'ACTIVE'
   AND partner.capability_status = 'ACTIVE' AND partner.partner_type IN ('COLLECTION','LOCAL_STORE')
   AND operator_org.organisation_status IN ('VERIFIED','ACTIVE');

-- Capability and the operator's assignment are required independently.
CREATE FUNCTION marketplace.eligible_gaon_saathi_request_sites(
  p_lgd_district_code text, p_request_kind text, p_item_code text, p_operator_user_id uuid
) RETURNS TABLE (
  approval_id uuid, site_location_id uuid, service_area_id uuid, policy_version text
)
LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace
AS $$
  SELECT approval.id, approval.site_location_id, approval.service_area_id, approval.policy_version
    FROM marketplace.active_gaon_saathi_request_approvals approval
    JOIN marketplace.organisation_members member ON member.organisation_id = approval.organisation_id
    JOIN marketplace.gaon_saathi_operator_site_assignments assignment
      ON assignment.site_location_id = approval.site_location_id AND assignment.organisation_member_id = member.id
   WHERE approval.lgd_district_code = p_lgd_district_code AND approval.request_kind = p_request_kind
     AND approval.item_code = p_item_code
     AND member.user_id = p_operator_user_id AND member.membership_status = 'ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','PARTNER_OPERATOR')
     AND assignment.revoked_at IS NULL
   ORDER BY approval.site_location_id, approval.service_area_id;
$$;

REVOKE ALL ON marketplace.gaon_saathi_district_reference, marketplace.gaon_saathi_request_approvals,
  marketplace.gaon_saathi_operator_site_assignments, marketplace.active_gaon_saathi_request_approvals
  FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION marketplace.eligible_gaon_saathi_request_sites(text,text,text,uuid)
  FROM PUBLIC, anonymous, authenticated;

COMMIT;
