-- Disposable preview of the exact text visible outside the signed-in app.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'pickup_notice_requires_disposable_database' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION marketplace.preview_my_pickup_notice(
  p_channel text,p_share_pickup_ready boolean DEFAULT NULL,p_expected_revision uuid DEFAULT NULL,
  p_expected_actor uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile uuid;
  v_purpose text;
  v_consent marketplace.consent_records;
  v_version constant text := 'GRAMSETU-PICKUP-NOTICE-PRIVACY-1.0';
  v_detail boolean;
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR v_actor IS NULL THEN
    RAISE EXCEPTION 'pickup_notice_customer_required' USING ERRCODE='42501';
  END IF;
  IF p_channel IS NULL OR p_channel NOT IN ('SMS','WHATSAPP','LOCK_SCREEN') OR
     (p_share_pickup_ready IS NULL AND (p_expected_revision IS NOT NULL OR p_expected_actor IS NOT NULL)) THEN
    RAISE EXCEPTION 'pickup_notice_invalid_request' USING ERRCODE='22023';
  END IF;
  SELECT buyer.id INTO v_profile FROM marketplace.customer_profiles buyer
    JOIN marketplace.franchise_p0_buyer_terms terms ON terms.customer_profile_id=buyer.id
   WHERE buyer.user_id=v_actor FOR UPDATE OF buyer;
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'pickup_notice_customer_required' USING ERRCODE='42501';
  END IF;

  v_purpose := 'PICKUP_NOTICE_DETAIL_' || p_channel;
  SELECT * INTO v_consent FROM marketplace.consent_records
   WHERE user_id=v_actor AND purpose=v_purpose
   ORDER BY recorded_at DESC,(consent_state='WITHDRAWN') DESC,id DESC LIMIT 1;

  IF p_share_pickup_ready IS NOT NULL THEN
    IF v_actor IS DISTINCT FROM p_expected_actor THEN
      RAISE EXCEPTION 'pickup_notice_customer_changed' USING ERRCODE='42501';
    END IF;
    IF v_consent.id IS DISTINCT FROM p_expected_revision THEN
      RAISE EXCEPTION 'pickup_notice_choice_changed' USING ERRCODE='55000';
    END IF;
    IF v_consent.id IS NULL OR v_consent.notice_version <> v_version OR
       (v_consent.consent_state='GRANTED') IS DISTINCT FROM p_share_pickup_ready THEN
      INSERT INTO marketplace.consent_records(user_id,purpose,notice_version,consent_state,recorded_at)
      VALUES (v_actor,v_purpose,v_version,CASE WHEN p_share_pickup_ready THEN 'GRANTED' ELSE 'WITHDRAWN' END,
        greatest(clock_timestamp(),v_consent.recorded_at + interval '1 microsecond'))
      RETURNING * INTO v_consent;
    END IF;
  END IF;

  v_detail := coalesce(v_consent.notice_version=v_version AND v_consent.consent_state='GRANTED',false);
  RETURN jsonb_build_object('channel',p_channel,'actor_id',v_actor,'revision',v_consent.id,'share_pickup_ready',v_detail,
    'sample_text',CASE WHEN v_detail THEN 'GramSetu: पिकअप तैयार है। विवरण ऐप में देखें।'
      ELSE 'GramSetu: नया अपडेट है। विवरण ऐप में देखें।' END);
END;
$$;
REVOKE ALL ON FUNCTION marketplace.preview_my_pickup_notice(text,boolean,uuid,uuid) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION marketplace.preview_my_pickup_notice(text,boolean,uuid,uuid) TO authenticated;
COMMIT;
