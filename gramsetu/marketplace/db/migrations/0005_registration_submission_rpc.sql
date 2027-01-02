-- 0005: server-enforced registration submission RPC.
-- Applies only to the isolated marketplace-schema-dev branch in this phase.
-- No production auth, payment, KYC uploads or order writes are enabled by this migration.

CREATE OR REPLACE FUNCTION marketplace.submit_registration(
  p_application_type text,
  p_form_schema_version text,
  p_intake_payload jsonb,
  p_consent_snapshot jsonb,
  p_idempotency_key uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = marketplace, auth, pg_temp
AS $function$
DECLARE
  v_user_id uuid;
  v_intake_id uuid;
  v_new_id uuid;
  v_group record;
  v_key text;
  v_allowed text[];
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF p_application_type IS NULL OR p_application_type NOT IN ('PRODUCER','SELLER','PARTNER','DELIVERY','FRANCHISE') THEN
    RAISE EXCEPTION 'INVALID_APPLICATION_TYPE' USING ERRCODE = '22023';
  END IF;
  IF p_form_schema_version IS DISTINCT FROM 'gramsetu-registration/1.2' THEN
    RAISE EXCEPTION 'UNSUPPORTED_FORM_SCHEMA_VERSION' USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_intake_payload) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_consent_snapshot) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'JSON_OBJECT_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF octet_length(p_intake_payload::text) > 32768 THEN
    RAISE EXCEPTION 'REGISTRATION_PAYLOAD_TOO_LARGE' USING ERRCODE = '22023';
  END IF;

  IF p_intake_payload->>'schema_version' IS DISTINCT FROM p_form_schema_version
     OR p_intake_payload->>'application_type' IS DISTINCT FROM p_application_type
     OR p_intake_payload->>'client_state' IS DISTINCT FROM 'SUBMITTED' THEN
    RAISE EXCEPTION 'REGISTRATION_ENVELOPE_MISMATCH' USING ERRCODE = '22023';
  END IF;

  IF p_consent_snapshot->>'privacy_notice_version' IS DISTINCT FROM 'GRAMSETU-REGISTRATION-PRIVACY-1.0'
     OR p_consent_snapshot->>'application_processing' IS DISTINCT FROM 'true'
     OR p_consent_snapshot->>'accuracy_declaration' IS DISTINCT FROM 'true'
     OR p_consent_snapshot->>'approval_boundary_acknowledged' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'REQUIRED_CONSENT_MISSING' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_intake_payload->'organisation') <> 'object'
     OR jsonb_typeof(p_intake_payload->'applicant') <> 'object'
     OR jsonb_typeof(p_intake_payload->'operating_site') <> 'object'
     OR jsonb_typeof(p_intake_payload->'profile') <> 'object'
     OR jsonb_typeof(p_intake_payload->'evidence') <> 'object' THEN
    RAISE EXCEPTION 'REGISTRATION_GROUP_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF length(trim(coalesce(p_intake_payload #>> '{organisation,public_name}', ''))) < 2
     OR length(trim(coalesce(p_intake_payload #>> '{applicant,representative_name}', ''))) < 2
     OR length(trim(coalesce(p_intake_payload #>> '{operating_site,district}', ''))) < 2
     OR coalesce(p_intake_payload #>> '{operating_site,state}', '') <> 'Madhya Pradesh' THEN
    RAISE EXCEPTION 'REGISTRATION_REQUIRED_FIELDS_MISSING' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_intake_payload #>> '{evidence,upload_status}', '') <> 'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED' THEN
    RAISE EXCEPTION 'UNSUPPORTED_EVIDENCE_UPLOAD_STATE' USING ERRCODE = '22023';
  END IF;

  -- Reject unexpected top-level keys. The browser never supplies user_id,
  -- organisation_id, role, review state, payment data or uploaded document bytes.
  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_intake_payload) AS item(key)
    WHERE key <> ALL (ARRAY[
      'schema_version','application_type','client_state','organisation','applicant',
      'operating_site','profile','evidence','consent','reference_product_id'
    ]::text[])
  ) THEN
    RAISE EXCEPTION 'UNSUPPORTED_REGISTRATION_FIELD' USING ERRCODE = '22023';
  END IF;

  -- Group-specific allowlists prevent accidental collection of identity,
  -- banking, credentials, document bytes or unrelated client-side fields.
  FOR v_group IN
    SELECT * FROM (VALUES
      ('organisation'::text, ARRAY['organisation_type','public_name','legal_name','business_stage','public_reference_url']::text[]),
      ('applicant'::text, ARRAY['applicant_type','representative_name','representative_role','contact_phone','whatsapp_phone','preferred_contact']::text[]),
      ('operating_site'::text, ARRAY['site_name','village','gram_panchayat','block_or_tehsil','subdistrict','district','state','pincode']::text[]),
      ('profile'::text, ARRAY[
        'producer_type','operating_divisions','division','activity_types','product_categories',
        'product_examples','primary_products','production_summary','photo_rights','production_capacity',
        'capacity_unit','sites_count','seasonality','food_handling','fssai_status','gst_status',
        'udyam_status','storage_facilities','seller_relationship','seller_model','brand_status',
        'brand_authorisation','sku_count','daily_dispatch_capacity','fulfilment_mode',
        'inventory_control','returns_handling','pickup_hours','seller_capacity_summary',
        'partner_type','service_capabilities','service_districts','service_pincodes','facility_type',
        'premises_status','premises_area_sqft','vehicle_types','vehicle_ownership','vehicle_count',
        'capacity_notes','team_size','daily_capacity','cold_chain','operating_hours',
        'handling_capabilities','territory_type','requested_territory_name','requested_district',
        'requested_block','requested_subdistrict','requested_pincodes','service_model','max_route_km','daily_deliveries',
        'shift_hours','experience_years','storage_capacity','franchise_services',
        'available_capital_band','proposed_start_window'
      ]::text[]),
      ('evidence'::text, ARRAY['available_document_types','pending_notes','compliance_questions','upload_status']::text[]),
      ('consent'::text, ARRAY['notice_version','application_processing','accuracy_declaration',
        'approval_boundary_acknowledged','contact_followup_optional','public_profile_optional']::text[])
    ) AS allowed(group_name, keys)
  LOOP
    FOR v_key IN
      SELECT key
      FROM jsonb_object_keys(coalesce(p_intake_payload->v_group.group_name, '{}'::jsonb)) AS item(key)
    LOOP
      IF NOT (v_key = ANY(v_group.keys)) THEN
        RAISE EXCEPTION 'UNSUPPORTED_REGISTRATION_FIELD: %.%', v_group.group_name, v_key
          USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(coalesce(p_intake_payload->'applicant','{}'::jsonb)) AS item(key)
    WHERE lower(key) ~ '(email|aadhaar|aadhar|pan|bank|ifsc|password|otp|token|secret|document|file)'
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_object_keys(coalesce(p_intake_payload->'profile','{}'::jsonb)) AS item(key)
    WHERE lower(key) ~ '(aadhaar|aadhar|pan|bank|ifsc|password|otp|token|secret|document_bytes|file_base64)'
  ) THEN
    RAISE EXCEPTION 'SENSITIVE_FIELD_NOT_ACCEPTED' USING ERRCODE = '22023';
  END IF;

  INSERT INTO marketplace.registration_intakes (
    application_type, applicant_user_id, organisation_id, application_status,
    form_schema_version, intake_payload, consent_snapshot, idempotency_key
  )
  VALUES (
    p_application_type, v_user_id, NULL, 'SUBMITTED',
    p_form_schema_version, p_intake_payload, p_consent_snapshot, p_idempotency_key
  )
  ON CONFLICT (applicant_user_id, idempotency_key) DO NOTHING
  RETURNING id INTO v_new_id;

  IF v_new_id IS NOT NULL THEN
    v_intake_id := v_new_id;
    INSERT INTO marketplace.audit_events (
      actor_user_id, action, target_type, target_id, event_metadata
    ) VALUES (
      v_user_id, 'REGISTRATION_SUBMITTED', 'registration_intake', v_intake_id,
      jsonb_build_object('application_type', p_application_type,
        'form_schema_version', p_form_schema_version,
        'privacy_notice_version', p_consent_snapshot->>'privacy_notice_version')
    );
  ELSE
    SELECT id INTO v_intake_id
    FROM marketplace.registration_intakes
    WHERE applicant_user_id = v_user_id
      AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_intake_id;
END;
$function$;

REVOKE INSERT, UPDATE, DELETE ON TABLE marketplace.registration_intakes FROM authenticated;
REVOKE ALL ON FUNCTION marketplace.submit_registration(text,text,jsonb,jsonb,uuid) FROM PUBLIC, anonymous;
GRANT SELECT ON TABLE marketplace.registration_intakes TO authenticated;
GRANT EXECUTE ON FUNCTION marketplace.submit_registration(text,text,jsonb,jsonb,uuid) TO authenticated;
COMMENT ON FUNCTION marketplace.submit_registration(text,text,jsonb,jsonb,uuid) IS
  'Narrow authenticated registration intake RPC. Enforces caller identity, allow-listed data, consent, size limits and idempotency; does not create a verified organisation, upload documents, approve a seller or activate commerce.';
