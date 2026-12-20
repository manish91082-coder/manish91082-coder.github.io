-- Private handoff from an explicitly confirmed checkout. The commercial order
-- tables and their fulfilment and payment paths remain separate.
BEGIN;

CREATE TABLE marketplace.gaon_saathi_order_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checkout_id uuid NOT NULL UNIQUE REFERENCES marketplace.gaon_saathi_checkout_confirmations(checkout_id),
  replacement_for_order_id uuid REFERENCES marketplace.orders(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE marketplace.gaon_saathi_order_drafts ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER gaon_saathi_order_drafts_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.gaon_saathi_order_drafts
FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_sandbox_journal_rewrite();

CREATE FUNCTION marketplace.create_gaon_saathi_order_draft(
  p_checkout_id uuid,p_customer_requested boolean,p_for_order_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
DECLARE
  v_request marketplace.gaon_saathi_assisted_drafts;
  v_checkout marketplace.gaon_saathi_checkout_drafts;
  v_draft_id uuid;
  v_existing_origin uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'gaon_saathi_auth_required' USING ERRCODE='28000';
  END IF;
  IF p_checkout_id IS NULL OR p_customer_requested IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'gaon_saathi_order_draft_request_required' USING ERRCODE='22023';
  END IF;

  -- Use the same request lock as checkout preparation and confirmation.
  SELECT request.* INTO v_request FROM marketplace.gaon_saathi_assisted_drafts request
    JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.request_id=request.id
   WHERE checkout.id=p_checkout_id AND request.customer_user_id=auth.uid() FOR UPDATE OF request;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT v_checkout FROM marketplace.gaon_saathi_checkout_drafts WHERE id=p_checkout_id;
  IF NOT EXISTS (SELECT 1 FROM marketplace.gaon_saathi_checkout_confirmations confirmation
                  WHERE confirmation.request_id=v_request.id AND confirmation.checkout_id=v_checkout.id) THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_confirmation_required' USING ERRCODE='55000';
  END IF;

  -- A retry reads the existing draft. Only initial creation checks current eligibility.
  SELECT id,replacement_for_order_id INTO v_draft_id,v_existing_origin
    FROM marketplace.gaon_saathi_order_drafts WHERE checkout_id=p_checkout_id;
  IF FOUND THEN
    IF v_existing_origin IS DISTINCT FROM p_for_order_id THEN
      RAISE EXCEPTION 'gaon_saathi_order_draft_purpose_conflict' USING ERRCODE='22023';
    END IF;
    RETURN v_draft_id;
  END IF;
  IF marketplace.lock_gaon_saathi_checkout_terms(v_request,v_checkout.offer_id)
     IS DISTINCT FROM v_checkout.terms THEN
    RAISE EXCEPTION 'gaon_saathi_checkout_terms_changed' USING ERRCODE='55000';
  END IF;

  INSERT INTO marketplace.gaon_saathi_order_drafts (checkout_id,replacement_for_order_id) VALUES (p_checkout_id,p_for_order_id)
  RETURNING id INTO v_draft_id;
  RETURN v_draft_id;
END;
$$;

CREATE FUNCTION marketplace.create_my_gaon_saathi_order_draft(
  p_checkout_id uuid,p_customer_requested boolean
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT marketplace.create_gaon_saathi_order_draft(p_checkout_id,p_customer_requested,NULL);
$$;

REVOKE ALL ON FUNCTION marketplace.create_gaon_saathi_order_draft(uuid,boolean,uuid)
  FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION marketplace.read_my_gaon_saathi_order_handoff(p_request_id uuid)
RETURNS TABLE (checkout_id uuid,terms jsonb,confirmed_at timestamptz,order_draft_id uuid,order_drafted_at timestamptz,replacement_for_order_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, marketplace, pg_temp
AS $$
  SELECT checkout.id,checkout.terms,confirmation.confirmed_at,draft.id,draft.created_at,draft.replacement_for_order_id
    FROM marketplace.gaon_saathi_assisted_drafts request
    JOIN marketplace.gaon_saathi_checkout_confirmations confirmation ON confirmation.request_id=request.id
    JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=confirmation.checkout_id
    LEFT JOIN marketplace.gaon_saathi_order_drafts draft ON draft.checkout_id=checkout.id
   WHERE request.id=p_request_id AND request.customer_user_id=auth.uid();
$$;

REVOKE ALL ON marketplace.gaon_saathi_order_drafts FROM PUBLIC,anonymous,authenticated;
REVOKE ALL ON FUNCTION marketplace.create_my_gaon_saathi_order_draft(uuid,boolean),
  marketplace.read_my_gaon_saathi_order_handoff(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.create_my_gaon_saathi_order_draft(uuid,boolean),
  marketplace.read_my_gaon_saathi_order_handoff(uuid) TO authenticated;

COMMIT;
