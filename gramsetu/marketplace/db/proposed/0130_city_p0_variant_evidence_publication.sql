-- Disposable ART-only seller evidence -> independent review -> independent
-- operations publication. All references are explicitly synthetic QA tokens,
-- not real evidence, media, a licence, or live commercial approval.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_sandbox_only' USING ERRCODE='42501';
  END IF;
END $$;
CREATE TABLE marketplace.city_p0_test_variant_evidence_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_p0_reviewed_variant_drafts(listing_id),
  author_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object'),
  unit_price numeric(12,2) NOT NULL CHECK(unit_price>0 AND unit_price<>'NaN'::numeric),
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(author_id,request_id)
);
CREATE TABLE marketplace.city_p0_test_variant_evidence_reviews (
  submission_id uuid PRIMARY KEY REFERENCES marketplace.city_p0_test_variant_evidence_submissions(id),
  reviewer_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  origin_evidence_id uuid NOT NULL UNIQUE REFERENCES marketplace.origin_evidence(id),
  compliance_id uuid NOT NULL UNIQUE REFERENCES marketplace.product_compliance_records(id),
  media_id uuid NOT NULL UNIQUE REFERENCES marketplace.product_media(id),
  valid_until date NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(reviewer_id,request_id)
);
CREATE TABLE marketplace.city_p0_test_variant_publications (
  submission_id uuid PRIMARY KEY REFERENCES marketplace.city_p0_test_variant_evidence_reviews(submission_id),
  publisher_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  published_at timestamptz NOT NULL,
  price_valid_until timestamptz NOT NULL,
  UNIQUE(publisher_id,request_id)
);
CREATE TABLE marketplace.city_p0_test_variant_evidence_revocations (
  submission_id uuid PRIMARY KEY REFERENCES marketplace.city_p0_test_variant_evidence_reviews(submission_id),
  revoked_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  request_id uuid NOT NULL,
  revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(revoked_by,request_id)
);
DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['city_p0_test_variant_evidence_submissions','city_p0_test_variant_evidence_reviews',
    'city_p0_test_variant_publications','city_p0_test_variant_evidence_revocations'] LOOP
    EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',name);
    EXECUTE format('ALTER TABLE marketplace.%I FORCE ROW LEVEL SECURITY',name);
    EXECUTE format('REVOKE ALL ON marketplace.%I FROM PUBLIC,anonymous,authenticated',name);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite()',
      name||'_append_only',name);
  END LOOP;
END $$;

-- Lock canonical scope in intake -> draft -> listing order, keeping grants
-- stable while changing evidence or publication. Internal only.
CREATE FUNCTION marketplace.lock_city_p0_test_variant_evidence_scope(p_listing_id uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  v_intake_id uuid;
  v_draft_id uuid;
  scope jsonb;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_sandbox_only' USING ERRCODE='42501';
  END IF;
  SELECT site.intake_id,v.draft_id INTO v_intake_id,v_draft_id
    FROM marketplace.city_p0_reviewed_variant_drafts v
    JOIN marketplace.listing_drafts d ON d.id=v.draft_id
    JOIN marketplace.city_p0_seller_draft_sites site ON site.location_id=d.location_id
    WHERE v.listing_id=p_listing_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_evidence_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM marketplace.registration_intakes WHERE id=v_intake_id AND application_status='APPROVED_IN_PRINCIPLE' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_evidence_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM marketplace.listing_drafts WHERE id=v_draft_id FOR UPDATE;
  SELECT jsonb_build_object('organisation_id',org.id,'sku_id',sku.id,'origin_id',origin.id,'source_site',source.id,
    'author_id',authored.author_user_id,'reviewer_id',review.reviewer_user_id,'materializer_id',v.approved_by,
    'draft_id',d.id,'revision',d.latest_revision,'spec_ref',authored.evidence_reference,'pack',v.pack_snapshot)
    INTO scope
  FROM marketplace.city_p0_reviewed_variant_drafts v
  JOIN marketplace.listing_drafts d ON d.id=v.draft_id AND d.latest_revision=v.revision
  JOIN marketplace.listing_draft_revisions authored ON authored.draft_id=d.id AND authored.revision=v.revision AND authored.submitted
  JOIN marketplace.listing_draft_reviews review ON review.draft_id=d.id AND review.revision=v.revision AND review.decision='REVIEWED'
  JOIN marketplace.city_p0_seller_draft_sites site ON site.location_id=d.location_id AND site.intake_id=v_intake_id
  JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id AND admission.organisation_id=d.organisation_id
  JOIN marketplace.inventory_locations loc ON loc.id=d.location_id AND loc.organisation_id=d.organisation_id
  JOIN marketplace.organisations org ON org.id=d.organisation_id AND org.organisation_type='SELLER'
  JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id
  JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=authored.author_user_id
  JOIN marketplace.listing_draft_site_access author_grant ON author_grant.location_id=loc.id AND author_grant.user_id=member.user_id AND author_grant.capability='AUTHOR'
  JOIN marketplace.listing_draft_site_access review_grant ON review_grant.location_id=loc.id AND review_grant.user_id=review.reviewer_user_id AND review_grant.capability='REVIEWER'
  JOIN marketplace.platform_roles reviewer_role ON reviewer_role.user_id=review.reviewer_user_id AND reviewer_role.platform_role='VERIFIER'
  JOIN marketplace.catalogue_families family ON family.id=d.catalogue_family_id
  JOIN marketplace.seller_listings listing ON listing.id=v.listing_id AND listing.organisation_id=org.id AND listing.product_sku_id=v.sku_id AND listing.origin_claim_id=v.origin_claim_id
  JOIN marketplace.product_skus sku ON sku.id=v.sku_id AND sku.catalogue_family_id=family.id
  JOIN marketplace.origin_claims origin ON origin.id=v.origin_claim_id AND origin.organisation_id=org.id AND origin.product_sku_id=sku.id
  JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id AND source.organisation_id=org.id
  JOIN marketplace.product_specifications spec ON spec.product_sku_id=sku.id
  WHERE v.listing_id=p_listing_id AND org.organisation_status='VERIFIED' AND seller.verification_status='VERIFIED'
    AND member.member_role='OWNER' AND member.membership_status='ACTIVE' AND loc.location_status='ACTIVE'
    AND author_grant.revoked_at IS NULL AND review_grant.revoked_at IS NULL AND reviewer_role.revoked_at IS NULL
    AND authored.author_user_id<>review.reviewer_user_id AND authored.evidence_reference IS NOT NULL
    AND family.category_code='ART' AND sku.category_code='ART' AND family.family_status<>'ARCHIVED'
    AND sku.net_quantity=(v.pack_snapshot->>'pack_quantity')::numeric AND sku.quantity_unit=v.pack_snapshot->>'pack_unit'
    AND sku.variant_name=v.pack_snapshot->>'variant' AND sku.sku_code LIKE 'TEST-CITY-%'
    AND origin.state='Madhya Pradesh' AND origin.district='Ujjain' AND origin.activity_claim='MADE'
    AND source.state=origin.state AND source.district=origin.district AND source.village=origin.village
    AND source.site_name='काल्पनिक QA प्रारूप' AND origin.village='काल्पनिक QA गाँव'
  FOR UPDATE OF listing,sku,origin,source,spec FOR SHARE OF loc,org,seller,member,author_grant,review_grant,reviewer_role,family;
  IF scope IS NULL THEN RAISE EXCEPTION 'city_p0_variant_evidence_unavailable' USING ERRCODE='42501'; END IF;
  RETURN scope;
END $$;

CREATE FUNCTION marketplace.submit_city_p0_test_variant_evidence(p_listing_id uuid,p_request_id uuid,p_evidence jsonb,p_unit_price numeric,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  actor uuid:=auth.uid(); scope jsonb; saved marketplace.city_p0_test_variant_evidence_submissions; submission uuid;
BEGIN
  IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true OR p_unit_price IS NULL OR
    p_unit_price<=0 OR p_unit_price>9999999.99 OR p_unit_price<>round(p_unit_price,2) OR
    jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR octet_length(p_evidence::text)>1024
  THEN RAISE EXCEPTION 'city_p0_variant_evidence_confirmation_required' USING ERRCODE='22023'; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p_evidence))<>6 OR
     NOT p_evidence ?& ARRAY['origin_ref','specification_ref','compliance_ref','media_ref','rights_ref','handling_ref'] OR
     EXISTS(SELECT 1 FROM jsonb_each(p_evidence) x WHERE jsonb_typeof(x.value)<>'string'
       OR (x.value #>> '{}') !~ '^QA-[A-Za-z0-9_-]{3,75}$') OR
     (SELECT count(DISTINCT value) FROM jsonb_each_text(p_evidence))<>6
  THEN RAISE EXCEPTION 'city_p0_variant_evidence_reference_required' USING ERRCODE='22023'; END IF;
  scope:=marketplace.lock_city_p0_test_variant_evidence_scope(p_listing_id);
  IF actor IS DISTINCT FROM (scope->>'author_id')::uuid THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_author_required' USING ERRCODE='42501';
  END IF;
  IF p_evidence->>'specification_ref' IS DISTINCT FROM scope->>'spec_ref' THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_specification_mismatch' USING ERRCODE='55000';
  END IF;
  SELECT * INTO saved FROM marketplace.city_p0_test_variant_evidence_submissions WHERE listing_id=p_listing_id;
  IF FOUND THEN
    IF (saved.author_id,saved.request_id,saved.evidence,saved.unit_price) IS DISTINCT FROM (actor,p_request_id,p_evidence,p_unit_price) THEN
      RAISE EXCEPTION 'city_p0_variant_evidence_replay_conflict' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('submission_id',saved.id,'synthetic_only',true,'replayed',true);
  END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_p0_test_variant_evidence_submissions WHERE author_id=actor AND request_id=p_request_id) THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_replay_conflict' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM marketplace.seller_listings listing JOIN marketplace.product_skus sku ON sku.id=listing.product_sku_id
    WHERE listing.id=p_listing_id AND listing.listing_status='DRAFT' AND sku.product_status='DRAFT' AND listing.unit_price IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_evidence_unavailable' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.city_p0_test_variant_evidence_submissions(listing_id,author_id,request_id,evidence,unit_price)
    VALUES(p_listing_id,actor,p_request_id,p_evidence,p_unit_price) RETURNING id INTO submission;
  UPDATE marketplace.seller_listings SET listing_status='SUBMITTED' WHERE id=p_listing_id;
  UPDATE marketplace.product_skus SET product_status='SUBMITTED' WHERE id=(scope->>'sku_id')::uuid;
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
    VALUES(actor,(scope->>'organisation_id')::uuid,'CITY_P0_SYNTHETIC_VARIANT_EVIDENCE_SUBMITTED','seller_listing',p_listing_id,p_request_id::text,
      jsonb_build_object('submission_id',submission,'synthetic_only',true));
  RETURN jsonb_build_object('submission_id',submission,'synthetic_only',true,'replayed',false);
END $$;

CREATE FUNCTION marketplace.review_city_p0_test_variant_evidence(p_listing_id uuid,p_submission_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  actor uuid:=auth.uid(); scope jsonb; submission marketplace.city_p0_test_variant_evidence_submissions;
  prior marketplace.city_p0_test_variant_evidence_reviews; origin_evidence uuid; compliance uuid; media uuid;
  org uuid; sku uuid; origin uuid; today date:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF p_submission_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_confirmation_required' USING ERRCODE='22023';
  END IF;
  scope:=marketplace.lock_city_p0_test_variant_evidence_scope(p_listing_id);
  IF actor IS DISTINCT FROM (scope->>'reviewer_id')::uuid OR actor IN((scope->>'author_id')::uuid,(scope->>'materializer_id')::uuid) THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_independent_reviewer_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO submission FROM marketplace.city_p0_test_variant_evidence_submissions WHERE id=p_submission_id AND listing_id=p_listing_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_evidence_submission_required' USING ERRCODE='55000'; END IF;
  SELECT * INTO prior FROM marketplace.city_p0_test_variant_evidence_reviews WHERE submission_id=submission.id;
  IF FOUND THEN
    IF (prior.reviewer_id,prior.request_id) IS DISTINCT FROM (actor,p_request_id) THEN
      RAISE EXCEPTION 'city_p0_variant_evidence_replay_conflict' USING ERRCODE='22023';
    END IF;
    IF EXISTS(SELECT 1 FROM marketplace.city_p0_test_variant_evidence_revocations WHERE submission_id=submission.id) THEN
      RAISE EXCEPTION 'city_p0_variant_evidence_unavailable' USING ERRCODE='55000';
    END IF;
    RETURN jsonb_build_object('submission_id',submission.id,'synthetic_only',true,'replayed',true);
  END IF;
  org:=(scope->>'organisation_id')::uuid; sku:=(scope->>'sku_id')::uuid; origin:=(scope->>'origin_id')::uuid;
  PERFORM 1 FROM marketplace.seller_listings listing JOIN marketplace.product_skus product ON product.id=listing.product_sku_id
    JOIN marketplace.product_specifications spec ON spec.product_sku_id=product.id
    JOIN marketplace.origin_claims claim ON claim.id=listing.origin_claim_id
    WHERE listing.id=p_listing_id AND listing.listing_status='SUBMITTED' AND product.product_status='SUBMITTED'
      AND spec.reviewed_status='PENDING' AND claim.claim_status='SUBMITTED' AND listing.unit_price IS NULL;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.origin_evidence WHERE origin_claim_id=origin)
    OR EXISTS(SELECT 1 FROM marketplace.product_compliance_records WHERE product_sku_id=sku)
    OR EXISTS(SELECT 1 FROM marketplace.product_media WHERE product_sku_id=sku)
    OR EXISTS(SELECT 1 FROM marketplace.fulfilment_handling_policies WHERE product_sku_id=sku)
    THEN RAISE EXCEPTION 'city_p0_variant_evidence_unavailable' USING ERRCODE='55000'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_p0_test_variant_evidence_reviews WHERE reviewer_id=actor AND request_id=p_request_id) THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_replay_conflict' USING ERRCODE='22023';
  END IF;
  -- The accepted statuses below apply exclusively to the explicit synthetic
  -- QA reference tokens. They do not assert existence of actual external evidence.
  INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,issuer_or_creator,issued_on,expires_on,evidence_status)
    VALUES(origin,'SYNTHETIC_QA_ONLY','qa-only/'||(submission.evidence->>'origin_ref'),'QA ONLY',today,today+7,'ACCEPTED')
    RETURNING id INTO origin_evidence;
  UPDATE marketplace.producer_sites SET site_status='VERIFIED' WHERE id=(scope->>'source_site')::uuid;
  UPDATE marketplace.origin_claims SET claim_status='VERIFIED',verified_at=clock_timestamp(),verified_by=actor,
    valid_until=today+7,public_claim_text='Synthetic QA only; not a real origin claim' WHERE id=origin;
  UPDATE marketplace.product_specifications SET reviewed_status='APPROVED',reviewed_by=actor,updated_at=clock_timestamp(),
    specification_json=specification_json||jsonb_build_object('qa_specification_ref',submission.evidence->>'specification_ref')
    WHERE product_sku_id=sku;
  INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,issuing_authority,valid_from,valid_until,review_status,reviewed_by)
    VALUES(sku,org,'SYNTHETIC_ART_QA_ONLY','QA ONLY - NOT A LICENCE',today,today+7,'NOT_APPLICABLE_REVIEWED',actor)
    RETURNING id INTO compliance;
  INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,creator_name,rights_basis,rights_status,
    product_match_status,visual_status,media_status,reviewed_by)
    VALUES(sku,org,'qa-only/'||(submission.evidence->>'media_ref'),'QA ONLY - NOT ACTUAL PHOTO',
      'SYNTHETIC_QA_ONLY/'||(submission.evidence->>'rights_ref'),'CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',actor)
    RETURNING id INTO media;
  INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status)
    VALUES(sku,'AMBIENT',false,'VERIFIED');
  UPDATE marketplace.seller_listings SET listing_status='APPROVED' WHERE id=p_listing_id;
  UPDATE marketplace.product_skus SET product_status='APPROVED' WHERE id=sku;
  INSERT INTO marketplace.city_p0_test_variant_evidence_reviews(submission_id,reviewer_id,request_id,origin_evidence_id,compliance_id,media_id,valid_until)
    VALUES(submission.id,actor,p_request_id,origin_evidence,compliance,media,today+7);
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
    VALUES(actor,org,'CITY_P0_SYNTHETIC_VARIANT_EVIDENCE_REVIEWED','seller_listing',p_listing_id,p_request_id::text,
      jsonb_build_object('submission_id',submission.id,'synthetic_only',true));
  RETURN jsonb_build_object('submission_id',submission.id,'synthetic_only',true,'replayed',false);
END $$;

-- Internal shared predicate: no stock/route gate here, canonical sale eligibility
-- still requires those separately. A changed draft, revoked reviewer, removed
-- grant, mismatched evidence/status or expired record fails closed.
CREATE FUNCTION marketplace.city_p0_test_variant_evidence_is_current(p_listing_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT current_database() ~ '^gramsetu_stock_test_[0-9a-f]{12}$' AND EXISTS(
 SELECT 1 FROM marketplace.city_p0_reviewed_variant_drafts v
 JOIN marketplace.city_p0_test_variant_evidence_submissions submission ON submission.listing_id=v.listing_id
 JOIN marketplace.city_p0_test_variant_evidence_reviews r ON r.submission_id=submission.id
 JOIN marketplace.listing_drafts d ON d.id=v.draft_id AND d.latest_revision=v.revision
 JOIN marketplace.listing_draft_revisions authored ON authored.draft_id=d.id AND authored.revision=v.revision AND authored.submitted AND authored.author_user_id=submission.author_id
 JOIN marketplace.listing_draft_reviews draft_review ON draft_review.draft_id=d.id AND draft_review.revision=v.revision AND draft_review.decision='REVIEWED' AND draft_review.reviewer_user_id=r.reviewer_id
 JOIN marketplace.city_p0_seller_draft_sites site ON site.location_id=d.location_id
 JOIN marketplace.registration_intakes intake ON intake.id=site.intake_id AND intake.application_status='APPROVED_IN_PRINCIPLE'
 JOIN marketplace.city_p0_seller_admissions admission ON admission.intake_id=site.intake_id AND admission.organisation_id=d.organisation_id
 JOIN marketplace.inventory_locations loc ON loc.id=d.location_id AND loc.organisation_id=d.organisation_id AND loc.location_status='ACTIVE'
 JOIN marketplace.organisations org ON org.id=d.organisation_id AND org.organisation_status='VERIFIED'
 JOIN marketplace.seller_profiles seller ON seller.organisation_id=org.id AND seller.verification_status='VERIFIED'
 JOIN marketplace.organisation_members member ON member.organisation_id=org.id AND member.user_id=submission.author_id AND member.member_role='OWNER' AND member.membership_status='ACTIVE'
 JOIN marketplace.listing_draft_site_access author_grant ON author_grant.location_id=loc.id AND author_grant.user_id=member.user_id AND author_grant.capability='AUTHOR' AND author_grant.revoked_at IS NULL
 JOIN marketplace.listing_draft_site_access review_grant ON review_grant.location_id=loc.id AND review_grant.user_id=r.reviewer_id AND review_grant.capability='REVIEWER' AND review_grant.revoked_at IS NULL
 JOIN marketplace.platform_roles reviewer_role ON reviewer_role.user_id=r.reviewer_id AND reviewer_role.platform_role='VERIFIER' AND reviewer_role.revoked_at IS NULL
 JOIN marketplace.seller_listings listing ON listing.id=v.listing_id AND listing.organisation_id=org.id AND listing.product_sku_id=v.sku_id AND listing.origin_claim_id=v.origin_claim_id
 JOIN marketplace.product_skus sku ON sku.id=v.sku_id AND sku.category_code='ART' AND sku.catalogue_family_id=d.catalogue_family_id AND sku.product_status IN ('APPROVED','ACTIVE')
 JOIN marketplace.catalogue_families family ON family.id=sku.catalogue_family_id AND family.category_code='ART' AND family.family_status<>'ARCHIVED'
 JOIN marketplace.origin_claims origin ON origin.id=v.origin_claim_id AND origin.product_sku_id=sku.id AND origin.organisation_id=org.id AND origin.claim_status='VERIFIED' AND origin.verified_by=r.reviewer_id
 JOIN marketplace.producer_sites source ON source.id=origin.producer_site_id AND source.organisation_id=org.id AND source.site_status='VERIFIED'
 JOIN marketplace.origin_evidence evidence ON evidence.id=r.origin_evidence_id AND evidence.origin_claim_id=origin.id AND evidence.evidence_status='ACCEPTED'
 JOIN marketplace.product_specifications spec ON spec.product_sku_id=sku.id AND spec.reviewed_status='APPROVED' AND spec.reviewed_by=r.reviewer_id
 JOIN marketplace.product_compliance_records compliance ON compliance.id=r.compliance_id AND compliance.product_sku_id=sku.id AND compliance.organisation_id=org.id
 JOIN marketplace.product_media media ON media.id=r.media_id AND media.product_sku_id=sku.id AND media.organisation_id=org.id
 JOIN marketplace.fulfilment_handling_policies handling ON handling.product_sku_id=sku.id AND handling.handling_class='AMBIENT' AND NOT handling.requires_lot_expiry AND handling.verification_status='VERIFIED'
 LEFT JOIN marketplace.city_p0_test_variant_publications pub ON pub.submission_id=submission.id
 WHERE v.listing_id=p_listing_id AND listing.listing_status IN ('APPROVED','PUBLISHED')
  AND r.valid_until>=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
  AND origin.state='Madhya Pradesh' AND source.state=origin.state AND source.district=origin.district AND source.village=origin.village
  AND origin.activity_claim='MADE' AND origin.valid_until>=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
  AND evidence.evidence_type='SYNTHETIC_QA_ONLY' AND evidence.private_object_key='qa-only/'||(submission.evidence->>'origin_ref')
  AND evidence.issued_on<=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date AND evidence.expires_on>=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
  AND spec.specification_json=(v.pack_snapshot||jsonb_build_object('source_draft_id',d.id,'source_revision',v.revision,
    'synthetic_only',true,'qa_specification_ref',submission.evidence->>'specification_ref'))
  AND authored.evidence_reference=submission.evidence->>'specification_ref'
  AND sku.net_quantity=(v.pack_snapshot->>'pack_quantity')::numeric AND sku.quantity_unit=v.pack_snapshot->>'pack_unit'
  AND sku.variant_name=v.pack_snapshot->>'variant'
  AND compliance.compliance_type='SYNTHETIC_ART_QA_ONLY' AND compliance.review_status='NOT_APPLICABLE_REVIEWED' AND compliance.reviewed_by=r.reviewer_id
  AND compliance.valid_from<=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
  AND compliance.valid_until>=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
  AND NOT EXISTS(SELECT 1 FROM marketplace.product_compliance_records other WHERE other.product_sku_id=sku.id AND other.organisation_id=org.id
    AND (other.review_status NOT IN ('ACCEPTED','NOT_APPLICABLE_REVIEWED') OR other.valid_until<(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date))
  AND media.object_key='qa-only/'||(submission.evidence->>'media_ref') AND media.rights_basis='SYNTHETIC_QA_ONLY/'||(submission.evidence->>'rights_ref')
  AND media.rights_status='CLEARED' AND media.product_match_status='VERIFIED' AND media.visual_status='APPROVED'
  AND media.media_status='APPROVED_FOR_LISTING' AND media.reviewed_by=r.reviewer_id
  AND NOT EXISTS(SELECT 1 FROM marketplace.city_p0_test_variant_evidence_revocations revoke WHERE revoke.submission_id=submission.id)
  AND ((listing.listing_status='APPROVED' AND sku.product_status='APPROVED' AND listing.unit_price IS NULL AND pub.submission_id IS NULL)
    OR (listing.listing_status='PUBLISHED' AND sku.product_status='ACTIVE' AND pub.submission_id IS NOT NULL
      AND listing.unit_price=submission.unit_price AND listing.currency='INR' AND listing.approved_by=pub.publisher_id
      AND listing.published_at=pub.published_at AND listing.price_valid_from=pub.published_at AND listing.price_valid_until=pub.price_valid_until
      AND pub.price_valid_until>statement_timestamp()))
 );
$$;

CREATE FUNCTION marketplace.publish_city_p0_test_variant(p_listing_id uuid,p_submission_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE
  actor uuid:=auth.uid(); scope jsonb; submission marketplace.city_p0_test_variant_evidence_submissions;
  review marketplace.city_p0_test_variant_evidence_reviews; prior marketplace.city_p0_test_variant_publications;
  v_now timestamptz:=clock_timestamp(); price_expiry timestamptz;
BEGIN
  IF p_submission_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_confirmation_required' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role IN ('OPERATIONS_ADMIN','SUPER_ADMIN') AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'city_p0_variant_publication_operations_required' USING ERRCODE='42501'; END IF;
  scope:=marketplace.lock_city_p0_test_variant_evidence_scope(p_listing_id);
  IF actor IN((scope->>'author_id')::uuid,(scope->>'reviewer_id')::uuid) THEN
    RAISE EXCEPTION 'city_p0_variant_publication_independent_operations_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO submission FROM marketplace.city_p0_test_variant_evidence_submissions WHERE id=p_submission_id AND listing_id=p_listing_id;
  SELECT * INTO review FROM marketplace.city_p0_test_variant_evidence_reviews WHERE submission_id=submission.id;
  IF review.submission_id IS NULL THEN RAISE EXCEPTION 'city_p0_variant_publication_review_required' USING ERRCODE='55000'; END IF;
  -- Prevent canonical evidence from changing during the readiness check.
  PERFORM 1 FROM marketplace.origin_evidence WHERE id=review.origin_evidence_id FOR SHARE;
  PERFORM 1 FROM marketplace.product_compliance_records WHERE id=review.compliance_id FOR SHARE;
  PERFORM 1 FROM marketplace.product_media WHERE id=review.media_id FOR SHARE;
  PERFORM 1 FROM marketplace.fulfilment_handling_policies WHERE product_sku_id=(scope->>'sku_id')::uuid FOR SHARE;
  IF NOT marketplace.city_p0_test_variant_evidence_is_current(p_listing_id) THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_not_current' USING ERRCODE='55000';
  END IF;
  SELECT * INTO prior FROM marketplace.city_p0_test_variant_publications WHERE submission_id=submission.id;
  IF FOUND THEN
    IF (prior.publisher_id,prior.request_id) IS DISTINCT FROM (actor,p_request_id) THEN
      RAISE EXCEPTION 'city_p0_variant_evidence_replay_conflict' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('listing_id',p_listing_id,'sku_id',scope->>'sku_id','synthetic_only',true,'replayed',true,'stock_required',true);
  END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_p0_test_variant_publications WHERE publisher_id=actor AND request_id=p_request_id) THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_replay_conflict' USING ERRCODE='22023';
  END IF;
  price_expiry:=LEAST(v_now+interval '1 day',(review.valid_until+1)::timestamp AT TIME ZONE 'Asia/Kolkata');
  INSERT INTO marketplace.city_p0_test_variant_publications(submission_id,publisher_id,request_id,published_at,price_valid_until)
    VALUES(submission.id,actor,p_request_id,v_now,price_expiry);
  UPDATE marketplace.seller_listings SET listing_status='PUBLISHED',unit_price=submission.unit_price,currency='INR',
    approved_at=v_now,approved_by=actor,published_at=v_now,price_valid_from=v_now,price_valid_until=price_expiry WHERE id=p_listing_id;
  UPDATE marketplace.product_skus SET product_status='ACTIVE' WHERE id=(scope->>'sku_id')::uuid;
  INSERT INTO marketplace.price_history(seller_listing_id,previous_price,new_price,currency,changed_by,effective_at,change_reason)
    VALUES(p_listing_id,NULL,submission.unit_price,'INR',actor,v_now,'SYNTHETIC_QA_SELLER_CONFIRMED');
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
    VALUES(actor,(scope->>'organisation_id')::uuid,'CITY_P0_SYNTHETIC_VARIANT_PUBLISHED','seller_listing',p_listing_id,p_request_id::text,
      jsonb_build_object('submission_id',submission.id,'synthetic_only',true,'stock_required',true));
  RETURN jsonb_build_object('listing_id',p_listing_id,'sku_id',scope->>'sku_id','synthetic_only',true,'replayed',false,'stock_required',true);
END $$;

CREATE FUNCTION marketplace.revoke_city_p0_test_variant_evidence(p_listing_id uuid,p_request_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE actor uuid:=auth.uid(); scope jsonb; submission uuid; prior marketplace.city_p0_test_variant_evidence_revocations;
BEGIN
  IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_confirmation_required' USING ERRCODE='22023';
  END IF;
  scope:=marketplace.lock_city_p0_test_variant_evidence_scope(p_listing_id);
  IF actor IS DISTINCT FROM (scope->>'reviewer_id')::uuid THEN
    RAISE EXCEPTION 'city_p0_variant_evidence_independent_reviewer_required' USING ERRCODE='42501';
  END IF;
  SELECT s.id INTO submission FROM marketplace.city_p0_test_variant_evidence_submissions s
    JOIN marketplace.city_p0_test_variant_evidence_reviews r ON r.submission_id=s.id WHERE s.listing_id=p_listing_id;
  IF submission IS NULL THEN RAISE EXCEPTION 'city_p0_variant_publication_review_required' USING ERRCODE='55000'; END IF;
  SELECT * INTO prior FROM marketplace.city_p0_test_variant_evidence_revocations WHERE submission_id=submission;
  IF FOUND THEN
    IF (prior.revoked_by,prior.request_id) IS DISTINCT FROM (actor,p_request_id) THEN
      RAISE EXCEPTION 'city_p0_variant_evidence_replay_conflict' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('listing_id',p_listing_id,'synthetic_only',true,'replayed',true);
  END IF;
  INSERT INTO marketplace.city_p0_test_variant_evidence_revocations(submission_id,revoked_by,request_id)
    VALUES(submission,actor,p_request_id);
  UPDATE marketplace.seller_listings SET listing_status='SUSPENDED' WHERE id=p_listing_id;
  UPDATE marketplace.product_skus SET product_status='SUSPENDED' WHERE id=(scope->>'sku_id')::uuid;
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
    VALUES(actor,(scope->>'organisation_id')::uuid,'CITY_P0_SYNTHETIC_VARIANT_EVIDENCE_REVOKED','seller_listing',p_listing_id,p_request_id::text,
      jsonb_build_object('submission_id',submission,'synthetic_only',true));
  RETURN jsonb_build_object('listing_id',p_listing_id,'synthetic_only',true,'replayed',false);
END $$;

-- A later intake rejection or revised draft suspends any previously reviewed
-- synthetic listing and SKU without deleting stock, price or evidence history.
CREATE FUNCTION marketplace.suspend_stale_city_p0_test_variant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE draft_ids uuid[];
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='listing_drafts' THEN
    IF NEW.latest_revision=OLD.latest_revision THEN RETURN NEW; END IF;
    draft_ids:=ARRAY[NEW.id];
  ELSE
    IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR NEW.application_status=OLD.application_status THEN RETURN NEW; END IF;
    SELECT array_agg(d.id) INTO draft_ids FROM marketplace.city_p0_seller_draft_sites site
      JOIN marketplace.listing_drafts d ON d.location_id=site.location_id WHERE site.intake_id=NEW.id;
  END IF;
  UPDATE marketplace.seller_listings SET listing_status='SUSPENDED'
    WHERE id IN(SELECT listing_id FROM marketplace.city_p0_reviewed_variant_drafts WHERE draft_id=ANY(draft_ids))
      AND listing_status IN ('DRAFT','SUBMITTED','APPROVED','PUBLISHED');
  UPDATE marketplace.product_skus SET product_status='SUSPENDED'
    WHERE id IN(SELECT sku_id FROM marketplace.city_p0_reviewed_variant_drafts WHERE draft_id=ANY(draft_ids))
      AND product_status IN ('DRAFT','SUBMITTED','APPROVED','ACTIVE');
  RETURN NEW;
END $$;
CREATE TRIGGER suspend_stale_city_p0_test_variant_draft AFTER UPDATE OF latest_revision ON marketplace.listing_drafts
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_stale_city_p0_test_variant();
CREATE TRIGGER suspend_rejected_city_p0_test_variant_intake AFTER UPDATE OF application_status ON marketplace.registration_intakes
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_stale_city_p0_test_variant();

-- Revoking or deleting scoped authority must suspend only linked synthetic
-- listings/SKUs, even if an already-stocked, routed offer otherwise qualifies
-- for the public catalogue. Restoring a role does not automatically republish.
CREATE FUNCTION marketplace.suspend_city_p0_test_variant_authority_loss()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE target_listings uuid[];
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_TABLE_NAME='platform_roles' THEN
    IF OLD.platform_role='VERIFIER' AND OLD.revoked_at IS NULL THEN
      IF TG_OP='UPDATE' THEN
        IF NEW.user_id=OLD.user_id AND NEW.platform_role='VERIFIER' AND NEW.revoked_at IS NULL THEN RETURN NEW; END IF;
      END IF;
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_draft_reviews r
        ON r.draft_id=v.draft_id AND r.revision=v.revision
      WHERE r.reviewer_user_id=OLD.user_id;
    END IF;
  ELSIF TG_TABLE_NAME='listing_draft_site_access' THEN
    IF OLD.revoked_at IS NULL THEN
      IF TG_OP='UPDATE' THEN
        IF (NEW.location_id,NEW.user_id,NEW.capability)=(OLD.location_id,OLD.user_id,OLD.capability)
          AND NEW.revoked_at IS NULL THEN RETURN NEW; END IF;
      END IF;
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_drafts d ON d.id=v.draft_id
      JOIN marketplace.listing_draft_revisions a ON a.draft_id=d.id AND a.revision=v.revision
      JOIN marketplace.listing_draft_reviews r ON r.draft_id=d.id AND r.revision=v.revision
      WHERE d.location_id=OLD.location_id AND
        ((OLD.capability='AUTHOR' AND a.author_user_id=OLD.user_id)
          OR (OLD.capability='REVIEWER' AND r.reviewer_user_id=OLD.user_id));
    END IF;
  ELSIF TG_TABLE_NAME='organisation_members' THEN
    IF OLD.membership_status='ACTIVE' AND OLD.member_role='OWNER' THEN
      IF TG_OP='UPDATE' THEN
        IF (NEW.organisation_id,NEW.user_id)=(OLD.organisation_id,OLD.user_id)
          AND NEW.membership_status='ACTIVE' AND NEW.member_role='OWNER' THEN RETURN NEW; END IF;
      END IF;
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_drafts d ON d.id=v.draft_id
      JOIN marketplace.listing_draft_revisions a ON a.draft_id=d.id AND a.revision=v.revision
      WHERE d.organisation_id=OLD.organisation_id AND a.author_user_id=OLD.user_id;
    END IF;
  ELSIF TG_TABLE_NAME='inventory_locations' THEN
    IF OLD.location_status='ACTIVE' AND
      (NEW.location_status<>'ACTIVE' OR NEW.organisation_id<>OLD.organisation_id) THEN
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_drafts d ON d.id=v.draft_id
      WHERE d.location_id=OLD.id;
    END IF;
  END IF;
  IF target_listings IS NOT NULL THEN
    WITH suspended AS (
      UPDATE marketplace.seller_listings SET listing_status='SUSPENDED'
        WHERE id=ANY(target_listings) AND listing_status IN ('DRAFT','SUBMITTED','APPROVED','PUBLISHED')
        RETURNING id,organisation_id
    )
    INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
      SELECT auth.uid(),organisation_id,'CITY_P0_SYNTHETIC_VARIANT_AUTHORITY_LOST','seller_listing',id,
        jsonb_build_object('synthetic_only',true,'source',TG_TABLE_NAME,'operation',TG_OP)
      FROM suspended;
    UPDATE marketplace.product_skus SET product_status='SUSPENDED'
      WHERE id IN(SELECT sku_id FROM marketplace.city_p0_reviewed_variant_drafts WHERE listing_id=ANY(target_listings))
        AND product_status IN ('DRAFT','SUBMITTED','APPROVED','ACTIVE');
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER suspend_city_p0_test_variant_verifier_role AFTER UPDATE OF revoked_at,user_id,platform_role OR DELETE ON marketplace.platform_roles
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_city_p0_test_variant_authority_loss();
CREATE TRIGGER suspend_city_p0_test_variant_site_grant AFTER UPDATE OF revoked_at,user_id,location_id,capability OR DELETE ON marketplace.listing_draft_site_access
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_city_p0_test_variant_authority_loss();
CREATE TRIGGER suspend_city_p0_test_variant_owner_membership AFTER UPDATE OF membership_status,member_role,user_id,organisation_id OR DELETE ON marketplace.organisation_members
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_city_p0_test_variant_authority_loss();
CREATE TRIGGER suspend_city_p0_test_variant_site_status AFTER UPDATE OF location_status,organisation_id ON marketplace.inventory_locations
FOR EACH ROW EXECUTE FUNCTION marketplace.suspend_city_p0_test_variant_authority_loss();

REVOKE ALL ON FUNCTION marketplace.lock_city_p0_test_variant_evidence_scope(uuid),
 marketplace.city_p0_test_variant_evidence_is_current(uuid),marketplace.suspend_stale_city_p0_test_variant(),
 marketplace.suspend_city_p0_test_variant_authority_loss(),
 marketplace.submit_city_p0_test_variant_evidence(uuid,uuid,jsonb,numeric,boolean),
 marketplace.review_city_p0_test_variant_evidence(uuid,uuid,uuid,boolean),
 marketplace.publish_city_p0_test_variant(uuid,uuid,uuid,boolean),
 marketplace.revoke_city_p0_test_variant_evidence(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.submit_city_p0_test_variant_evidence(uuid,uuid,jsonb,numeric,boolean),
 marketplace.review_city_p0_test_variant_evidence(uuid,uuid,uuid,boolean),
 marketplace.publish_city_p0_test_variant(uuid,uuid,uuid,boolean),
 marketplace.revoke_city_p0_test_variant_evidence(uuid,uuid,boolean) TO authenticated;
COMMIT;
