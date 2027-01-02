-- Buyer intake for the existing private quote workflow. No seller invitations are created here.
BEGIN;

ALTER TABLE marketplace.wholesale_rfqs
  ADD COLUMN buyer_request_id uuid,
  ADD COLUMN requested_sku_code text,
  ADD COLUMN lgd_district_code text REFERENCES marketplace.gaon_saathi_district_reference(lgd_district_code),
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD CONSTRAINT wholesale_rfq_buyer_intake_fields CHECK (
    (buyer_request_id IS NULL AND requested_sku_code IS NULL AND lgd_district_code IS NULL)
    OR
    (buyer_request_id IS NOT NULL AND requested_sku_code IS NOT NULL AND lgd_district_code IS NOT NULL)
  ),
  ADD CONSTRAINT wholesale_rfq_buyer_request_unique UNIQUE (customer_profile_id,buyer_request_id);

CREATE FUNCTION marketplace.create_my_wholesale_rfq(
  p_request_id uuid,p_sku_code text,p_quantity integer,p_lgd_district_code text,p_needed_on date,
  p_quality_requirements text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_today date := (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
  v_customer uuid;
  v_code text := btrim(p_sku_code);
  v_quality text := NULLIF(regexp_replace(p_quality_requirements,'^[[:space:]]+|[[:space:]]+$','','g'),'');
  v_sku uuid;
  v_district text;
  v_saved marketplace.wholesale_rfqs;
BEGIN
  IF p_request_id IS NULL OR v_code IS NULL OR length(v_code) NOT BETWEEN 1 AND 120
     OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000000
     OR length(v_quality)>240
     OR p_lgd_district_code IS NULL OR p_needed_on IS NULL OR NOT isfinite(p_needed_on) THEN
    RAISE EXCEPTION 'wholesale_rfq_intake_invalid' USING ERRCODE='22023';
  END IF;

  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=v_actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wholesale_rfq_access_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_saved FROM marketplace.wholesale_rfqs
   WHERE customer_profile_id=v_customer AND buyer_request_id=p_request_id;
  IF FOUND THEN
    IF marketplace.wholesale_invited_seller_membership_count(v_saved.id,v_actor)<>0 THEN
      RAISE EXCEPTION 'wholesale_rfq_unavailable' USING ERRCODE='42501';
    END IF;
    IF (v_saved.requested_sku_code,v_saved.quantity,v_saved.lgd_district_code,v_saved.needed_on,v_saved.quality_requirements)
       IS DISTINCT FROM (v_code,p_quantity,p_lgd_district_code,p_needed_on,v_quality) THEN
      RAISE EXCEPTION 'wholesale_rfq_intake_conflicting_replay' USING ERRCODE='22023';
    END IF;
    RETURN v_saved.id;
  END IF;

  IF p_needed_on < v_today OR v_quality IS NULL THEN
    RAISE EXCEPTION 'wholesale_rfq_intake_invalid' USING ERRCODE='22023';
  END IF;
  SELECT id INTO v_sku FROM marketplace.product_skus
   WHERE sku_code=v_code AND product_status IN ('APPROVED','ACTIVE') FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wholesale_rfq_sku_unavailable' USING ERRCODE='22023';
  END IF;
  SELECT district_name INTO v_district FROM marketplace.gaon_saathi_district_reference
   WHERE lgd_district_code=p_lgd_district_code FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wholesale_rfq_district_unavailable' USING ERRCODE='22023';
  END IF;

  INSERT INTO marketplace.wholesale_rfqs
    (customer_profile_id,product_sku_id,quantity,delivery_area,quality_requirements,needed_on,response_deadline,
     buyer_request_id,requested_sku_code,lgd_district_code)
  VALUES (v_customer,v_sku,p_quantity,v_district,v_quality,p_needed_on,
          ((p_needed_on+1)::timestamp AT TIME ZONE 'Asia/Kolkata'),p_request_id,v_code,p_lgd_district_code)
  RETURNING id INTO v_saved.id;
  RETURN v_saved.id;
END;
$$;

CREATE FUNCTION marketplace.read_my_wholesale_intake()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_customer uuid;
BEGIN
  SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wholesale_rfq_access_required' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'districts',COALESCE((
      SELECT jsonb_agg(jsonb_build_object('code',lgd_district_code,'name',district_name) ORDER BY district_name)
        FROM marketplace.gaon_saathi_district_reference
    ),'[]'::jsonb),
    'requests',COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id',request.id,'sku_code',request.requested_sku_code,
        'quantity',request.quantity,'delivery_area',request.delivery_area,'needed_on',request.needed_on)
        ORDER BY request.created_at DESC,request.id)
      FROM (
        SELECT id,requested_sku_code,quantity,delivery_area,needed_on,created_at
          FROM marketplace.wholesale_rfqs
         WHERE customer_profile_id=v_customer AND buyer_request_id IS NOT NULL
           AND marketplace.wholesale_invited_seller_membership_count(id,v_actor)=0
         ORDER BY created_at DESC,id LIMIT 20
      ) request
    ),'[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION marketplace.create_my_wholesale_rfq(uuid,text,integer,text,date,text),
  marketplace.read_my_wholesale_intake() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.create_my_wholesale_rfq(uuid,text,integer,text,date,text),
  marketplace.read_my_wholesale_intake() TO authenticated;

COMMIT;
