-- 0200: seller-issued fiscal document contract, reviewed scope, private QA drafts.
-- No GSTIN, IRN, fiscal document, government signature, external fiscal API
-- or actual sale created. Existing historical payment receipts untouched.
BEGIN;
CREATE TABLE marketplace.city_commercial_fiscal_policies(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),offer_scope_id uuid NOT NULL REFERENCES marketplace.city_commercial_offer_scopes(id),
 issuer_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 disclosure_id uuid REFERENCES marketplace.city_commercial_public_offer_disclosures(id),
 mode text NOT NULL CHECK(mode IN('test','live')),version integer NOT NULL CHECK(version>0),
 document_kind text NOT NULL CHECK(document_kind IN('TAX_INVOICE','BILL_OF_SUPPLY','OTHER_REVIEW_REQUIRED')),
 issuer_legal_review_sha256 text NOT NULL CHECK(issuer_legal_review_sha256~'^[a-f0-9]{64}$'),
 registration_review_sha256 text NOT NULL CHECK(registration_review_sha256~'^[a-f0-9]{64}$'),
 tax_classification_review_sha256 text NOT NULL CHECK(tax_classification_review_sha256~'^[a-f0-9]{64}$'),
 template_sha256 text NOT NULL CHECK(template_sha256~'^[a-f0-9]{64}$'),
 numbering_review_sha256 text NOT NULL CHECK(numbering_review_sha256~'^[a-f0-9]{64}$'),
 recipient_privacy_review_sha256 text NOT NULL CHECK(recipient_privacy_review_sha256~'^[a-f0-9]{64}$'),
 credit_note_review_sha256 text NOT NULL CHECK(credit_note_review_sha256~'^[a-f0-9]{64}$'),
 e_invoice_applicability text NOT NULL CHECK(e_invoice_applicability IN('REQUIRED','NOT_REQUIRED','UNRESOLVED')),
 e_invoice_review_sha256 text NOT NULL CHECK(e_invoice_review_sha256~'^[a-f0-9]{64}$'),
 private_evidence_reference uuid NOT NULL UNIQUE,
 verifier_id uuid NOT NULL REFERENCES neon_auth."user"(id),finance_id uuid NOT NULL REFERENCES neon_auth."user"(id),ops_id uuid NOT NULL REFERENCES neon_auth."user"(id),
 reviewed_at timestamptz NOT NULL CHECK(isfinite(reviewed_at)),expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 CHECK(reviewed_at<expires_at AND verifier_id<>finance_id AND verifier_id<>ops_id AND finance_id<>ops_id),
 CHECK(mode='test' OR disclosure_id IS NOT NULL),
 UNIQUE(offer_scope_id,mode,version)
);
CREATE TABLE marketplace.city_commercial_fiscal_policy_revocations(
 policy_id uuid PRIMARY KEY REFERENCES marketplace.city_commercial_fiscal_policies(id),reason_sha256 text NOT NULL CHECK(reason_sha256~'^[a-f0-9]{64}$'),revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- QA sequence is intentionally not a fiscal serial. Separate from legal series.
CREATE SEQUENCE marketplace.city_commercial_fiscal_qa_sequence AS bigint START 1;
CREATE TABLE marketplace.city_commercial_fiscal_qa_drafts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL UNIQUE REFERENCES marketplace.orders(id),
 payment_receipt_id uuid NOT NULL UNIQUE REFERENCES marketplace.city_commercial_customer_receipts(id),
 policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_fiscal_policies(id),issuer_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 issuer_actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),request_id uuid NOT NULL UNIQUE,
 qa_number text NOT NULL UNIQUE CHECK(qa_number~'^QA-DRAFT-[0-9]+$'),
 document_kind text NOT NULL CHECK(document_kind IN('TAX_INVOICE','BILL_OF_SUPPLY','OTHER_REVIEW_REQUIRED')),
 mode text NOT NULL DEFAULT 'test' CHECK(mode='test'),issued_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Immutable reviewed source reference (actual seller-issued external document
-- future path). It is deliberately not a document-issuance or retrieval API.
CREATE TABLE marketplace.city_commercial_reviewed_fiscal_documents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid UNIQUE NOT NULL REFERENCES marketplace.orders(id),
 policy_id uuid NOT NULL REFERENCES marketplace.city_commercial_fiscal_policies(id),
 issuer_org_id uuid NOT NULL REFERENCES marketplace.organisations(id),
 issue_fiscal_year text NOT NULL CHECK(issue_fiscal_year~'^[0-9]{4}-[0-9]{2}$'),
 issued_serial text NOT NULL CHECK(issued_serial~'^[A-Za-z0-9/-]{1,16}$'),
 issued_at timestamptz NOT NULL CHECK(isfinite(issued_at)),
 currency char(3) NOT NULL CHECK(currency='INR'),
 subtotal_minor bigint NOT NULL CHECK(subtotal_minor>=0),tax_minor bigint NOT NULL CHECK(tax_minor>=0),
 fulfilment_minor bigint NOT NULL CHECK(fulfilment_minor>=0),total_minor bigint NOT NULL CHECK(total_minor>0),
 verified_document_sha256 text NOT NULL CHECK(verified_document_sha256~'^[a-f0-9]{64}$'),
 private_document_reference uuid NOT NULL UNIQUE,
 issuer_signature_review_sha256 text NOT NULL CHECK(issuer_signature_review_sha256~'^[a-f0-9]{64}$'),
 irp_review_sha256 text CHECK(irp_review_sha256~'^[a-f0-9]{64}$'),
 CHECK(subtotal_minor+tax_minor+fulfilment_minor=total_minor),
 UNIQUE(issuer_org_id,issue_fiscal_year,issued_serial)
);
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['city_commercial_fiscal_policies','city_commercial_fiscal_policy_revocations','city_commercial_fiscal_qa_drafts','city_commercial_reviewed_fiscal_documents'] LOOP
 EXECUTE format('ALTER TABLE marketplace.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON TABLE marketplace.%I FROM PUBLIC,anonymous,authenticated',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON marketplace.%I FOR EACH STATEMENT EXECUTE FUNCTION marketplace.reject_city_commercial_history_rewrite()',t||'_immutable',t);
 END LOOP;
END $$;
REVOKE ALL ON SEQUENCE marketplace.city_commercial_fiscal_qa_sequence FROM PUBLIC,anonymous,authenticated;
-- Real fiscal document ingestion needs a future independently verified
-- issuer/IRP and secure artifact delivery service; forbid all rows now.
CREATE FUNCTION marketplace.reject_unreleased_fiscal_document() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
 BEGIN RAISE EXCEPTION 'real_fiscal_document_service_not_released' USING ERRCODE='55000'; END
$$;
CREATE TRIGGER real_fiscal_document_closed BEFORE INSERT ON marketplace.city_commercial_reviewed_fiscal_documents FOR EACH ROW EXECUTE FUNCTION marketplace.reject_unreleased_fiscal_document();
CREATE FUNCTION marketplace.city_commercial_fiscal_policy_current(p_policy uuid,p_scope uuid,p_issuer uuid,p_mode text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE p marketplace.city_commercial_fiscal_policies; s marketplace.city_commercial_offer_scopes; issuer uuid;
BEGIN
 SELECT * INTO p FROM marketplace.city_commercial_fiscal_policies WHERE id=p_policy AND offer_scope_id=p_scope AND issuer_org_id=p_issuer AND mode=p_mode FOR SHARE;
 IF NOT FOUND OR NOT marketplace.commercial_payment_mode_matches_database(p_mode) OR p.reviewed_at>clock_timestamp() OR p.expires_at<=clock_timestamp() OR EXISTS(SELECT FROM marketplace.city_commercial_fiscal_policy_revocations WHERE policy_id=p.id) THEN RETURN false; END IF;
 SELECT * INTO s FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope AND mode=p_mode FOR SHARE;
 SELECT organisation_id INTO issuer FROM marketplace.seller_listings WHERE id=s.listing_id FOR SHARE;
 IF s.id IS NULL OR issuer IS DISTINCT FROM p_issuer OR NOT marketplace.lock_city_public_disclosure_staff(p.verifier_id,p.ops_id,p_issuer)
 OR NOT EXISTS(SELECT FROM marketplace.platform_roles WHERE user_id=p.finance_id AND platform_role='FINANCE' AND revoked_at IS NULL AND granted_at<=p.reviewed_at)
 OR EXISTS(SELECT FROM marketplace.organisation_members WHERE organisation_id=p_issuer AND user_id=p.finance_id AND membership_status='ACTIVE') THEN RETURN false; END IF;
 IF p_mode='live' THEN RETURN false; END IF;
 RETURN p.document_kind<>'OTHER_REVIEW_REQUIRED' AND p.e_invoice_applicability<>'UNRESOLVED';
END $$;
-- Seller operator issues only an explicitly labeled QA candidate, based on
-- existing immutable, verified original-payment snapshot. Buyer cannot issue.
CREATE FUNCTION marketplace.issue_city_commercial_fiscal_qa_draft(p_order uuid,p_policy uuid,p_request uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
DECLARE u uuid:=marketplace.current_auth_user_id();o marketplace.orders;r marketplace.city_commercial_customer_receipts;p marketplace.city_commercial_fiscal_policies;d marketplace.city_commercial_fiscal_qa_drafts;rid uuid;
BEGIN
 IF u IS NULL OR p_confirmed IS DISTINCT FROM true OR p_request IS NULL OR current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$' THEN RAISE EXCEPTION 'fiscal_qa_only' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO r FROM marketplace.city_commercial_customer_receipts WHERE order_id=o.id AND mode='test';
 IF r.id IS NULL OR r.issuer_org_id<>o.seller_organisation_id OR NOT EXISTS(SELECT FROM marketplace.organisation_members WHERE organisation_id=r.issuer_org_id AND user_id=u AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR')) OR EXISTS(SELECT FROM marketplace.customer_profiles WHERE id=o.customer_profile_id AND user_id=u) THEN RAISE EXCEPTION 'fiscal_qa_seller_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM marketplace.city_commercial_fiscal_qa_drafts WHERE order_id=o.id;
 IF FOUND THEN IF (d.policy_id,d.issuer_actor_id,d.request_id) IS DISTINCT FROM(p_policy,u,p_request) THEN RAISE EXCEPTION 'fiscal_qa_replay_conflict' USING ERRCODE='22023'; END IF;RETURN d.id; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_fiscal_policies WHERE id=p_policy;
 IF p.id IS NULL OR u IN(p.verifier_id,p.finance_id,p.ops_id) OR NOT marketplace.city_commercial_fiscal_policy_current(p_policy,r.offer_scope_id,r.issuer_org_id,'test') THEN RAISE EXCEPTION 'fiscal_qa_policy_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_fiscal_qa_drafts(order_id,payment_receipt_id,policy_id,issuer_org_id,issuer_actor_id,request_id,qa_number,document_kind)
 VALUES(o.id,r.id,p.id,r.issuer_org_id,u,p_request,'QA-DRAFT-'||nextval('marketplace.city_commercial_fiscal_qa_sequence'),p.document_kind) RETURNING id INTO rid;
 RETURN rid;
END $$;
CREATE FUNCTION marketplace.read_my_city_commercial_fiscal_qa_draft(p_order uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$
 SELECT jsonb_build_object('draftId',d.id,'draftNumber',d.qa_number,'orderId',d.order_id,'orderNumber',r.order_number,'issuerName',r.seller_name,
 'productName',r.product_name,'sku',r.sku_code,'quantity',r.quantity,'unitMinor',r.unit_minor,'subtotalMinor',r.subtotal_minor,'taxMinor',r.tax_minor,'fulfilmentMinor',r.fulfilment_minor,'totalMinor',r.capture_minor,'currency',r.currency,'createdAt',d.issued_at,'testOnly',true,'taxInvoice',false,'governmentValidated',false,'fiscalSerial',false)
 FROM marketplace.city_commercial_fiscal_qa_drafts d JOIN marketplace.city_commercial_customer_receipts r ON r.id=d.payment_receipt_id AND r.order_id=d.order_id AND r.issuer_org_id=d.issuer_org_id
 JOIN marketplace.customer_profiles cp ON cp.id=r.customer_profile_id AND cp.user_id=marketplace.current_auth_user_id()
 WHERE d.order_id=p_order AND current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'
$$;
REVOKE ALL ON FUNCTION marketplace.reject_unreleased_fiscal_document(),marketplace.city_commercial_fiscal_policy_current(uuid,uuid,uuid,text),marketplace.issue_city_commercial_fiscal_qa_draft(uuid,uuid,uuid,boolean),marketplace.read_my_city_commercial_fiscal_qa_draft(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.issue_city_commercial_fiscal_qa_draft(uuid,uuid,uuid,boolean),marketplace.read_my_city_commercial_fiscal_qa_draft(uuid) TO authenticated;
COMMIT;
