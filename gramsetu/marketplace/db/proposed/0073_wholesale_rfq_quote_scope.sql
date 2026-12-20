-- Private inquiry and written quote records on the canonical catalogue and account model.
BEGIN;

CREATE TABLE marketplace.wholesale_rfqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  delivery_area text NOT NULL CHECK (length(btrim(delivery_area)) BETWEEN 1 AND 120),
  quality_requirements text CHECK (length(quality_requirements) BETWEEN 1 AND 240
    AND quality_requirements ~ '[^[:space:]]'),
  needed_on date NOT NULL CHECK (isfinite(needed_on)),
  response_deadline timestamptz NOT NULL CHECK (isfinite(response_deadline))
);

CREATE TABLE marketplace.wholesale_rfq_invitations (
  rfq_id uuid NOT NULL REFERENCES marketplace.wholesale_rfqs(id),
  seller_id uuid NOT NULL REFERENCES marketplace.seller_profiles(organisation_id),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  PRIMARY KEY (rfq_id,seller_id),
  UNIQUE (rfq_id,position)
);

CREATE TABLE marketplace.wholesale_rfq_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  submitted_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  total_minor bigint NOT NULL CHECK (total_minor BETWEEN 1 AND 99999999999),
  delivery_on date NOT NULL CHECK (isfinite(delivery_on)),
  valid_until date NOT NULL CHECK (isfinite(valid_until)),
  invoice_issuer text NOT NULL CHECK (length(btrim(invoice_issuer)) BETWEEN 1 AND 240),
  UNIQUE (rfq_id,seller_id),
  UNIQUE (rfq_id,submitted_by),
  FOREIGN KEY (rfq_id,seller_id) REFERENCES marketplace.wholesale_rfq_invitations(rfq_id,seller_id)
);

ALTER TABLE marketplace.wholesale_rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.wholesale_rfq_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.wholesale_rfq_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketplace.wholesale_rfqs,marketplace.wholesale_rfq_invitations,marketplace.wholesale_rfq_quotes
  FROM PUBLIC,anonymous,authenticated;

CREATE TRIGGER wholesale_rfq_quotes_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.wholesale_rfq_quotes
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.wholesale_rfq_sandbox_actor()
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path = pg_catalog, marketplace AS $$
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'wholesale_rfq_access_required' USING ERRCODE='42501';
  END IF;
  RETURN auth.uid();
END;
$$;

CREATE FUNCTION marketplace.wholesale_invited_seller_membership_count(p_rfq_id uuid,p_actor uuid)
RETURNS bigint LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace AS $$
  SELECT count(*)
    FROM marketplace.wholesale_rfq_invitations invitation
    JOIN marketplace.organisation_members member ON member.organisation_id=invitation.seller_id
   WHERE invitation.rfq_id=p_rfq_id AND member.user_id=p_actor AND member.membership_status='ACTIVE';
$$;

CREATE FUNCTION marketplace.read_my_wholesale_rfq(p_rfq_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_record jsonb;
BEGIN
  SELECT jsonb_build_object(
    'id',request.id,'sku_id',request.product_sku_id,'quantity',request.quantity,
    'delivery_area',request.delivery_area,'needed_on',request.needed_on,
    'sku_code',sku.sku_code,'product_name',sku.product_name,'quality_requirements',request.quality_requirements,
    'quotes',COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id',quote.id,'seller',quote.invoice_issuer,'total_minor',quote.total_minor,'currency','INR',
        'delivery_on',quote.delivery_on,'valid_until',quote.valid_until
      ) ORDER BY invitation.position)
      FROM marketplace.wholesale_rfq_quotes quote
      JOIN marketplace.wholesale_rfq_invitations invitation USING (rfq_id,seller_id)
      WHERE quote.rfq_id=request.id
    ),'[]'::jsonb)
  ) INTO v_record
    FROM marketplace.wholesale_rfqs request
    JOIN marketplace.product_skus sku ON sku.id=request.product_sku_id
    JOIN marketplace.customer_profiles customer ON customer.id=request.customer_profile_id
   WHERE request.id=p_rfq_id AND customer.user_id=v_actor
     AND marketplace.wholesale_invited_seller_membership_count(request.id,v_actor)=0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wholesale_rfq_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN v_record;
END;
$$;

-- Shared seller visibility for a private invitation; callers bind the authenticated actor.
CREATE FUNCTION marketplace.wholesale_seller_invitation_scope(
  p_actor uuid,p_rfq_id uuid DEFAULT NULL,p_seller_id uuid DEFAULT NULL
)
RETURNS TABLE (rfq_id uuid,seller_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, marketplace AS $$
  SELECT invitation.rfq_id,invitation.seller_id
    FROM marketplace.organisation_members member
    JOIN marketplace.wholesale_rfq_invitations invitation ON invitation.seller_id=member.organisation_id
    JOIN marketplace.wholesale_rfqs request ON request.id=invitation.rfq_id
    JOIN marketplace.customer_profiles customer ON customer.id=request.customer_profile_id
    JOIN marketplace.organisations seller ON seller.id=invitation.seller_id
    JOIN marketplace.seller_profiles profile ON profile.organisation_id=seller.id
   WHERE member.user_id=p_actor AND member.membership_status='ACTIVE'
     AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
     AND seller.organisation_status IN ('ACTIVE','VERIFIED') AND profile.verification_status='VERIFIED'
     AND customer.user_id<>p_actor
     AND marketplace.wholesale_invited_seller_membership_count(request.id,p_actor)=1
     AND (p_rfq_id IS NULL OR invitation.rfq_id=p_rfq_id)
     AND (p_seller_id IS NULL OR invitation.seller_id=p_seller_id);
$$;

CREATE FUNCTION marketplace.read_my_wholesale_invitation(p_rfq_id uuid,p_seller_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_record jsonb;
BEGIN
  SELECT jsonb_build_object(
    'id',request.id,'sku_id',request.product_sku_id,'quantity',request.quantity,
    'delivery_area',request.delivery_area,'needed_on',request.needed_on,
    'sku_code',sku.sku_code,'product_name',sku.product_name,'quality_requirements',request.quality_requirements,
    'can_quote',quote.id IS NULL AND request.response_deadline>statement_timestamp(),
    'quote',CASE WHEN quote.id IS NOT NULL THEN jsonb_build_object(
      'id',quote.id,'seller',quote.invoice_issuer,'total_minor',quote.total_minor,'currency','INR',
      'delivery_on',quote.delivery_on,'valid_until',quote.valid_until
    ) END
  ) INTO v_record
    FROM marketplace.wholesale_seller_invitation_scope(v_actor,p_rfq_id,p_seller_id) invitation
    JOIN marketplace.wholesale_rfqs request ON request.id=invitation.rfq_id
    JOIN marketplace.product_skus sku ON sku.id=request.product_sku_id
    LEFT JOIN marketplace.wholesale_rfq_quotes quote ON quote.rfq_id=request.id AND quote.seller_id=invitation.seller_id
   WHERE request.id=p_rfq_id AND invitation.seller_id=p_seller_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wholesale_rfq_unavailable' USING ERRCODE='42501';
  END IF;
  RETURN v_record;
END;
$$;

CREATE FUNCTION marketplace.submit_my_wholesale_quote(
  p_rfq_id uuid,p_seller_id uuid,p_total_minor bigint,p_delivery_on date,p_valid_until date
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp AS $$
DECLARE
  v_actor uuid := marketplace.wholesale_rfq_sandbox_actor();
  v_issuer text;
  v_needed_on date;
  v_deadline timestamptz;
  v_buyer uuid;
  v_today date := (statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
  v_quote marketplace.wholesale_rfq_quotes;
BEGIN
  SELECT seller.legal_name,request.needed_on,request.response_deadline,customer.user_id
    INTO v_issuer,v_needed_on,v_deadline,v_buyer
    FROM marketplace.wholesale_rfqs request
    JOIN marketplace.customer_profiles customer ON customer.id=request.customer_profile_id
    JOIN marketplace.wholesale_rfq_invitations invitation ON invitation.rfq_id=request.id
    JOIN marketplace.organisation_members member ON member.organisation_id=invitation.seller_id
    JOIN marketplace.organisations seller ON seller.id=invitation.seller_id
    JOIN marketplace.seller_profiles profile ON profile.organisation_id=seller.id
   WHERE request.id=p_rfq_id AND invitation.seller_id=p_seller_id AND member.user_id=v_actor
     AND member.membership_status='ACTIVE' AND member.member_role IN ('OWNER','ADMIN','SELLER_OPERATOR')
     AND seller.organisation_status IN ('ACTIVE','VERIFIED') AND profile.verification_status='VERIFIED'
   FOR UPDATE OF request FOR SHARE OF invitation,member,seller,profile,customer;
  -- Check again after acquiring the RFQ and seller locks, before reading an existing quote.
  IF NOT FOUND OR v_buyer=v_actor OR NOT EXISTS (
    SELECT 1 FROM marketplace.wholesale_seller_invitation_scope(v_actor,p_rfq_id,p_seller_id)
  ) THEN
    RAISE EXCEPTION 'wholesale_rfq_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_quote FROM marketplace.wholesale_rfq_quotes WHERE rfq_id=p_rfq_id AND seller_id=p_seller_id;
  IF FOUND THEN
    IF (v_quote.total_minor,v_quote.delivery_on,v_quote.valid_until)
       IS DISTINCT FROM (p_total_minor,p_delivery_on,p_valid_until) THEN
      RAISE EXCEPTION 'wholesale_quote_already_submitted' USING ERRCODE='22023';
    END IF;
    RETURN v_quote.id;
  END IF;
  IF v_deadline<=clock_timestamp() OR NULLIF(btrim(v_issuer),'') IS NULL
     OR p_total_minor IS NULL OR p_total_minor NOT BETWEEN 1 AND 99999999999
     OR p_delivery_on IS NULL OR NOT isfinite(p_delivery_on) OR p_delivery_on NOT BETWEEN v_today AND v_needed_on
     OR p_valid_until IS NULL OR NOT isfinite(p_valid_until) OR p_valid_until NOT BETWEEN v_today AND p_delivery_on THEN
    RAISE EXCEPTION 'wholesale_quote_terms_invalid' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM marketplace.wholesale_rfq_quotes WHERE rfq_id=p_rfq_id AND submitted_by=v_actor) THEN
    RAISE EXCEPTION 'wholesale_quote_actor_already_submitted' USING ERRCODE='42501';
  END IF;
  INSERT INTO marketplace.wholesale_rfq_quotes
    (rfq_id,seller_id,submitted_by,total_minor,delivery_on,valid_until,invoice_issuer)
  VALUES (p_rfq_id,p_seller_id,v_actor,p_total_minor,p_delivery_on,p_valid_until,v_issuer)
  RETURNING id INTO v_quote.id;
  RETURN v_quote.id;
END;
$$;

REVOKE ALL ON FUNCTION marketplace.wholesale_rfq_sandbox_actor(),
  marketplace.wholesale_invited_seller_membership_count(uuid,uuid),
  marketplace.wholesale_seller_invitation_scope(uuid,uuid,uuid),
  marketplace.read_my_wholesale_rfq(uuid),marketplace.read_my_wholesale_invitation(uuid,uuid),
  marketplace.submit_my_wholesale_quote(uuid,uuid,bigint,date,date) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_wholesale_rfq(uuid), marketplace.read_my_wholesale_invitation(uuid,uuid),
  marketplace.submit_my_wholesale_quote(uuid,uuid,bigint,date,date) TO authenticated;

COMMIT;
