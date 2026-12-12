CREATE SCHEMA IF NOT EXISTS marketplace;

CREATE TABLE marketplace.organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_type text NOT NULL CHECK (organisation_type IN ('PRODUCER','SHG','FPO','MANUFACTURER','SELLER','LOCAL_PARTNER','FRANCHISE_OPERATOR')),
  legal_name text,
  public_name text NOT NULL,
  organisation_status text NOT NULL DEFAULT 'APPLICATION' CHECK (organisation_status IN ('APPLICATION','UNDER_REVIEW','VERIFIED','ACTIVE','SUSPENDED','REJECTED','CLOSED')),
  created_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.organisation_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
  member_role text NOT NULL CHECK (member_role IN ('OWNER','ADMIN','PRODUCER','SELLER_OPERATOR','INVENTORY_OPERATOR','FINANCE_VIEWER','PARTNER_OPERATOR')),
  membership_status text NOT NULL DEFAULT 'INVITED' CHECK (membership_status IN ('INVITED','ACTIVE','SUSPENDED','REMOVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id,user_id)
);

CREATE TABLE marketplace.platform_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  platform_role text NOT NULL CHECK (platform_role IN ('VERIFIER','MODERATOR','SUPPORT','FINANCE','OPERATIONS_ADMIN','SUPER_ADMIN')),
  granted_by uuid REFERENCES neon_auth."user"(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id,platform_role)
);

CREATE TABLE marketplace.seller_profiles (
  organisation_id uuid PRIMARY KEY REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  public_description text,
  contact_email text,
  public_contact_phone text,
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED','EXPIRED')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.producer_profiles (
  organisation_id uuid PRIMARY KEY REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  producer_type text NOT NULL CHECK (producer_type IN ('FARMER','SHG','FPO','ARTISAN','WEAVER','FOOD_MAKER','VILLAGE_MANUFACTURER','HOME_ENTERPRISE','OTHER')),
  production_summary text,
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED','EXPIRED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.producer_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  site_name text,
  village text NOT NULL,
  gram_panchayat text,
  block_or_tehsil text,
  district text NOT NULL,
  state text NOT NULL DEFAULT 'Madhya Pradesh',
  pincode text,
  activity_types text[] NOT NULL DEFAULT '{}',
  site_status text NOT NULL DEFAULT 'PENDING' CHECK (site_status IN ('PENDING','VERIFIED','REJECTED','SUSPENDED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.catalogue_seed_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name text NOT NULL,
  source_version text NOT NULL,
  source_generated_on date,
  imported_at timestamptz NOT NULL DEFAULT now(),
  source_record_count integer NOT NULL CHECK (source_record_count >= 0),
  checksum_sha256 text,
  import_notes text
);

CREATE TABLE marketplace.catalogue_families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seed_import_id uuid REFERENCES marketplace.catalogue_seed_imports(id),
  seed_record_id text,
  family_name text NOT NULL,
  category_code text NOT NULL,
  category_group text,
  district_reference text,
  record_class text NOT NULL CHECK (record_class IN ('LEGACY_PRODUCT_MASTER','MP_PRODUCT_VALUE_ADD','RURAL_OPPORTUNITY','LOCAL_SPECIALITY','HANDICRAFT_CRAFT','OWNER_SUPPLIED_PROFILE','NEW_VERIFIED_FAMILY')),
  family_status text NOT NULL DEFAULT 'DISCOVERY_ONLY' CHECK (family_status IN ('DISCOVERY_ONLY','SOURCE_REVIEWED','PRODUCER_LINKED','ARCHIVED')),
  source_name text,
  source_url text,
  evidence_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seed_import_id,seed_record_id)
);

CREATE TABLE marketplace.catalogue_seed_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seed_import_id uuid NOT NULL REFERENCES marketplace.catalogue_seed_imports(id),
  source_record_id text NOT NULL,
  raw_record jsonb NOT NULL,
  import_warnings text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seed_import_id,source_record_id)
);

CREATE TABLE marketplace.product_skus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalogue_family_id uuid REFERENCES marketplace.catalogue_families(id),
  sku_code text NOT NULL UNIQUE,
  product_name text NOT NULL,
  category_code text NOT NULL,
  category_group text,
  variant_name text,
  net_quantity numeric(12,3),
  quantity_unit text,
  product_status text NOT NULL DEFAULT 'DRAFT' CHECK (product_status IN ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','ACTIVE','SUSPENDED','RECALLED','ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.origin_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  producer_site_id uuid NOT NULL REFERENCES marketplace.producer_sites(id),
  product_sku_id uuid REFERENCES marketplace.product_skus(id),
  activity_claim text NOT NULL CHECK (activity_claim IN ('GROWN','HARVESTED','MADE','PROCESSED','PACKED','ASSEMBLED')),
  village text NOT NULL,
  gram_panchayat text,
  block_or_tehsil text,
  district text NOT NULL,
  state text NOT NULL DEFAULT 'Madhya Pradesh',
  claim_status text NOT NULL DEFAULT 'SUBMITTED' CHECK (claim_status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED','NEEDS_INFORMATION','REJECTED','EXPIRED')),
  verified_by uuid REFERENCES neon_auth."user"(id),
  verified_at timestamptz,
  valid_until date,
  public_claim_text text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.origin_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origin_claim_id uuid NOT NULL REFERENCES marketplace.origin_claims(id) ON DELETE CASCADE,
  evidence_type text NOT NULL,
  private_object_key text,
  source_url text,
  issuer_or_creator text,
  issued_on date,
  expires_on date,
  reviewer_note text,
  evidence_status text NOT NULL DEFAULT 'SUBMITTED' CHECK (evidence_status IN ('SUBMITTED','ACCEPTED','REJECTED','EXPIRED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.seller_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  private_object_key text NOT NULL,
  document_number_hash text,
  issued_on date,
  expires_on date,
  review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING','ACCEPTED','REJECTED','EXPIRED')),
  reviewed_by uuid REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.product_specifications (
  product_sku_id uuid PRIMARY KEY REFERENCES marketplace.product_skus(id) ON DELETE CASCADE,
  ingredients_or_materials text,
  allergens text[] NOT NULL DEFAULT '{}',
  storage_instructions text,
  shelf_life_days integer CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
  specification_json jsonb NOT NULL DEFAULT '{}',
  reviewed_status text NOT NULL DEFAULT 'PENDING' CHECK (reviewed_status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by uuid REFERENCES neon_auth."user"(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.product_compliance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id) ON DELETE CASCADE,
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  compliance_type text NOT NULL,
  licence_or_certificate_hash text,
  issuing_authority text,
  valid_from date,
  valid_until date,
  review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING','ACCEPTED','REJECTED','EXPIRED','NOT_APPLICABLE_REVIEWED')),
  reviewed_by uuid REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id) ON DELETE CASCADE,
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  object_key text NOT NULL,
  source_url text,
  creator_name text,
  rights_basis text,
  rights_status text NOT NULL DEFAULT 'PENDING' CHECK (rights_status IN ('PENDING','CLEARED','REJECTED','EXPIRED')),
  product_match_status text NOT NULL DEFAULT 'PENDING' CHECK (product_match_status IN ('PENDING','VERIFIED','REJECTED')),
  visual_status text NOT NULL DEFAULT 'PENDING' CHECK (visual_status IN ('PENDING','APPROVED','REJECTED')),
  media_status text NOT NULL DEFAULT 'PREVIEW_ONLY' CHECK (media_status IN ('UPLOADED','PREVIEW_ONLY','APPROVED_FOR_LISTING','REJECTED','QUARANTINED','EXPIRED')),
  reviewed_by uuid REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.seller_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  origin_claim_id uuid NOT NULL REFERENCES marketplace.origin_claims(id),
  seller_sku_reference text,
  currency char(3) NOT NULL DEFAULT 'INR',
  unit_price numeric(12,2) CHECK (unit_price IS NULL OR unit_price >= 0),
  tax_code text,
  listing_status text NOT NULL DEFAULT 'DRAFT' CHECK (listing_status IN ('DRAFT','SUBMITTED','MODERATION','APPROVED','PUBLISHED','PAUSED','SOLD_OUT','SUSPENDED','WITHDRAWN')),
  price_valid_from timestamptz,
  price_valid_until timestamptz,
  approved_by uuid REFERENCES neon_auth."user"(id),
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id,product_sku_id)
);

CREATE TABLE marketplace.price_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id) ON DELETE CASCADE,
  previous_price numeric(12,2),
  new_price numeric(12,2) NOT NULL CHECK (new_price >= 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  changed_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  effective_at timestamptz NOT NULL DEFAULT now(),
  change_reason text
);

CREATE TABLE marketplace.inventory_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  location_name text NOT NULL,
  village text,
  district text NOT NULL,
  pincode text,
  location_status text NOT NULL DEFAULT 'PENDING' CHECK (location_status IN ('PENDING','ACTIVE','SUSPENDED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.inventory_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  inventory_location_id uuid NOT NULL REFERENCES marketplace.inventory_locations(id),
  lot_code text NOT NULL,
  quantity_received numeric(14,3) NOT NULL CHECK (quantity_received >= 0),
  quantity_available numeric(14,3) NOT NULL CHECK (quantity_available >= 0),
  manufactured_on date,
  expires_on date,
  lot_status text NOT NULL DEFAULT 'QUARANTINE' CHECK (lot_status IN ('QUARANTINE','AVAILABLE','RESERVED','RECALLED','EXPIRED','CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id,lot_code)
);

CREATE TABLE marketplace.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_lot_id uuid NOT NULL REFERENCES marketplace.inventory_lots(id),
  movement_type text NOT NULL CHECK (movement_type IN ('RECEIVE','RESERVE','RELEASE','PICK','DISPATCH','RETURN','DAMAGE','ADJUSTMENT','RECALL')),
  quantity_delta numeric(14,3) NOT NULL CHECK (quantity_delta <> 0),
  reference_type text,
  reference_id uuid,
  actor_user_id uuid REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.service_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  partner_profile_id uuid,
  state text NOT NULL DEFAULT 'Madhya Pradesh',
  district text NOT NULL,
  block_or_tehsil text,
  pincode text,
  service_status text NOT NULL DEFAULT 'PENDING' CHECK (service_status IN ('PENDING','ACTIVE','SUSPENDED')),
  daily_capacity integer CHECK (daily_capacity IS NULL OR daily_capacity >= 0),
  service_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.partner_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id) ON DELETE CASCADE,
  partner_type text NOT NULL CHECK (partner_type IN ('COLLECTION','LOCAL_STORE','FULFILMENT','DELIVERY','DISTRICT_OPERATIONS','REGIONAL_OPERATIONS')),
  capability_status text NOT NULL DEFAULT 'PENDING' CHECK (capability_status IN ('PENDING','VERIFIED','ACTIVE','SUSPENDED','REJECTED')),
  capacity_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE marketplace.service_areas
  ADD CONSTRAINT service_areas_partner_profile_fk
  FOREIGN KEY (partner_profile_id) REFERENCES marketplace.partner_profiles(id);

CREATE TABLE marketplace.territories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  territory_type text NOT NULL CHECK (territory_type IN ('STATE','REGION','DISTRICT','BLOCK','VILLAGE','WARD','PINCODE')),
  territory_name text NOT NULL,
  parent_territory_id uuid REFERENCES marketplace.territories(id),
  district text,
  pincode text,
  territory_status text NOT NULL DEFAULT 'PROPOSED' CHECK (territory_status IN ('PROPOSED','AVAILABLE','ASSIGNED','SUSPENDED','CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.partner_territories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_profile_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id) ON DELETE CASCADE,
  territory_id uuid NOT NULL REFERENCES marketplace.territories(id),
  assignment_status text NOT NULL DEFAULT 'PROPOSED' CHECK (assignment_status IN ('PROPOSED','ACTIVE','SUSPENDED','ENDED')),
  valid_from date,
  valid_until date,
  UNIQUE (partner_profile_id,territory_id)
);

CREATE TABLE marketplace.partner_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_profile_id uuid NOT NULL REFERENCES marketplace.partner_profiles(id),
  order_id uuid,
  assignment_type text NOT NULL CHECK (assignment_type IN ('COLLECTION','PICKUP','FULFILMENT','DELIVERY','CUSTOMER_SUPPORT')),
  assignment_status text NOT NULL DEFAULT 'ASSIGNED' CHECK (assignment_status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS','COMPLETED','FAILED','CANCELLED')),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE marketplace.customer_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  display_name text,
  preferred_language text NOT NULL DEFAULT 'hi',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id) ON DELETE CASCADE,
  recipient_name text NOT NULL,
  phone_ciphertext text NOT NULL,
  address_line_ciphertext text NOT NULL,
  village_or_locality text,
  district text NOT NULL,
  state text NOT NULL DEFAULT 'Madhya Pradesh',
  pincode text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  cart_status text NOT NULL DEFAULT 'ACTIVE' CHECK (cart_status IN ('ACTIVE','CONVERTED','ABANDONED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES marketplace.carts(id) ON DELETE CASCADE,
  seller_listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  added_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cart_id,seller_listing_id)
);

CREATE TABLE marketplace.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  seller_organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  delivery_address_snapshot jsonb NOT NULL,
  currency char(3) NOT NULL DEFAULT 'INR',
  subtotal numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  tax_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  delivery_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  grand_total numeric(12,2) NOT NULL CHECK (grand_total >= 0),
  order_status text NOT NULL DEFAULT 'ORDER_CREATED' CHECK (order_status IN ('ORDER_CREATED','PAYMENT_PENDING','COD_REVIEW','CONFIRMED','SELLER_ACCEPTED','PICKING','PACKED','PARTNER_ACCEPTED','DISPATCHED','DELIVERED','SELLER_REJECTED','PAYMENT_FAILED','CANCEL_REQUESTED','CANCELLED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED')),
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE marketplace.partner_assignments
  ADD CONSTRAINT partner_assignments_order_fk
  FOREIGN KEY (order_id) REFERENCES marketplace.orders(id);

CREATE TABLE marketplace.order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id) ON DELETE CASCADE,
  product_sku_id uuid NOT NULL REFERENCES marketplace.product_skus(id),
  seller_listing_id uuid NOT NULL REFERENCES marketplace.seller_listings(id),
  product_name_snapshot text NOT NULL,
  sku_code_snapshot text NOT NULL,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price_snapshot numeric(12,2) NOT NULL CHECK (unit_price_snapshot >= 0),
  tax_snapshot numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_snapshot >= 0),
  line_total numeric(12,2) NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE marketplace.order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id) ON DELETE CASCADE,
  previous_status text,
  next_status text NOT NULL,
  actor_user_id uuid REFERENCES neon_auth."user"(id),
  event_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id),
  payment_provider text NOT NULL,
  provider_payment_reference text,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  payment_status text NOT NULL DEFAULT 'CREATED' CHECK (payment_status IN ('CREATED','PENDING','AUTHORIZED','CAPTURED','FAILED','CANCELLED','REFUNDED','PARTIALLY_REFUNDED')),
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES marketplace.payments(id) ON DELETE CASCADE,
  provider_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  signature_verified boolean NOT NULL DEFAULT false,
  raw_event_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES marketplace.payments(id),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  refund_status text NOT NULL DEFAULT 'REQUESTED' CHECK (refund_status IN ('REQUESTED','APPROVED','PROCESSING','REFUNDED','FAILED','REJECTED')),
  provider_refund_reference text,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id),
  partner_profile_id uuid REFERENCES marketplace.partner_profiles(id),
  courier_provider text,
  tracking_reference text,
  shipment_status text NOT NULL DEFAULT 'PENDING' CHECK (shipment_status IN ('PENDING','PARTNER_ACCEPTED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','FAILED','RETURNED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES marketplace.shipments(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  event_note text,
  evidence_object_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES marketplace.orders(id),
  order_line_id uuid NOT NULL REFERENCES marketplace.order_lines(id),
  customer_profile_id uuid NOT NULL REFERENCES marketplace.customer_profiles(id),
  return_reason text NOT NULL,
  return_status text NOT NULL DEFAULT 'REQUESTED' CHECK (return_status IN ('REQUESTED','UNDER_REVIEW','APPROVED','REJECTED','PICKUP_PENDING','RECEIVED','REFUND_PENDING','CLOSED')),
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  customer_profile_id uuid REFERENCES marketplace.customer_profiles(id),
  organisation_id uuid REFERENCES marketplace.organisations(id),
  order_id uuid REFERENCES marketplace.orders(id),
  subject text NOT NULL,
  description text NOT NULL,
  ticket_status text NOT NULL DEFAULT 'OPEN' CHECK (ticket_status IN ('OPEN','ASSIGNED','IN_PROGRESS','WAITING_CUSTOMER','RESOLVED','CLOSED')),
  assigned_to uuid REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.franchise_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  organisation_id uuid REFERENCES marketplace.organisations(id),
  territory_id uuid NOT NULL REFERENCES marketplace.territories(id),
  service_model text NOT NULL,
  application_status text NOT NULL DEFAULT 'SUBMITTED' CHECK (application_status IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE','REJECTED','WITHDRAWN')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.franchise_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_application_id uuid NOT NULL REFERENCES marketplace.franchise_applications(id),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  agreement_version text NOT NULL,
  agreement_object_key text,
  agreement_status text NOT NULL DEFAULT 'DRAFT' CHECK (agreement_status IN ('DRAFT','LEGAL_REVIEW','READY_TO_SIGN','EXECUTED','ACTIVE','EXPIRED','TERMINATED')),
  signed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.settlement_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES marketplace.organisations(id),
  period_start date NOT NULL,
  period_end date NOT NULL,
  settlement_status text NOT NULL DEFAULT 'CALCULATED' CHECK (settlement_status IN ('CALCULATED','REVIEWED','APPROVED','PAID','RECONCILIATION_HOLD')),
  gross_amount numeric(14,2) NOT NULL DEFAULT 0,
  deductions numeric(14,2) NOT NULL DEFAULT 0,
  net_amount numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start)
);

CREATE TABLE marketplace.settlement_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_batch_id uuid NOT NULL REFERENCES marketplace.settlement_batches(id) ON DELETE CASCADE,
  order_id uuid REFERENCES marketplace.orders(id),
  line_type text NOT NULL,
  amount numeric(14,2) NOT NULL,
  reference_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  purpose text NOT NULL,
  notice_version text NOT NULL,
  consent_state text NOT NULL CHECK (consent_state IN ('GRANTED','WITHDRAWN')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES neon_auth."user"(id),
  organisation_id uuid REFERENCES marketplace.organisations(id),
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid,
  request_id text,
  before_hash text,
  after_hash text,
  event_metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  delivery_status text NOT NULL DEFAULT 'PENDING' CHECK (delivery_status IN ('PENDING','PROCESSING','DELIVERED','FAILED','DEAD_LETTER')),
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.ai_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES neon_auth."user"(id),
  organisation_id uuid REFERENCES marketplace.organisations(id),
  subject_type text NOT NULL,
  subject_id uuid,
  model_provider text NOT NULL,
  model_version text,
  prompt_version text NOT NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]',
  suggestion jsonb NOT NULL,
  confidence numeric(5,4) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  human_disposition text NOT NULL DEFAULT 'PENDING' CHECK (human_disposition IN ('PENDING','ACCEPTED','REJECTED','AMENDED')),
  reviewed_by uuid REFERENCES neon_auth."user"(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION marketplace.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = marketplace, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM marketplace.organisation_members m
    WHERE m.organisation_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.membership_status = 'ACTIVE'
  )
$function$;

CREATE FUNCTION marketplace.has_platform_role(p_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = marketplace, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM marketplace.platform_roles r
    WHERE r.user_id = auth.uid()
      AND r.platform_role = p_role
      AND r.revoked_at IS NULL
  )
$function$;

ALTER TABLE marketplace.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.organisation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.platform_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.seller_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.producer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.producer_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.catalogue_seed_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.catalogue_families ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.catalogue_seed_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.product_skus ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.origin_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.origin_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.seller_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.product_specifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.product_compliance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.product_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.seller_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.inventory_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.inventory_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.service_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.partner_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.partner_territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.partner_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.shipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.franchise_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.settlement_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.settlement_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace.ai_suggestions ENABLE ROW LEVEL SECURITY;

CREATE POLICY organisations_member_read ON marketplace.organisations FOR SELECT TO authenticated USING (marketplace.is_org_member(id));
CREATE POLICY organisation_members_read ON marketplace.organisation_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR marketplace.is_org_member(organisation_id));
CREATE POLICY platform_roles_self_read ON marketplace.platform_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY seller_profiles_member_read ON marketplace.seller_profiles FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('VERIFIER'));
CREATE POLICY producer_profiles_member_read ON marketplace.producer_profiles FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('VERIFIER'));
CREATE POLICY producer_sites_member_read ON marketplace.producer_sites FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('VERIFIER'));
CREATE POLICY catalogue_families_moderator_read ON marketplace.catalogue_families FOR SELECT TO authenticated USING (marketplace.has_platform_role('MODERATOR') OR marketplace.has_platform_role('VERIFIER'));
CREATE POLICY seed_records_moderator_read ON marketplace.catalogue_seed_records FOR SELECT TO authenticated USING (marketplace.has_platform_role('MODERATOR'));
CREATE POLICY product_skus_member_read ON marketplace.product_skus FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.seller_listings l WHERE l.product_sku_id = id AND marketplace.is_org_member(l.organisation_id))
  OR marketplace.has_platform_role('MODERATOR') OR marketplace.has_platform_role('VERIFIER')
);
CREATE POLICY origin_claims_member_read ON marketplace.origin_claims FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('VERIFIER'));
CREATE POLICY origin_evidence_member_read ON marketplace.origin_evidence FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.origin_claims c WHERE c.id = origin_claim_id AND marketplace.is_org_member(c.organisation_id))
  OR marketplace.has_platform_role('VERIFIER')
);
CREATE POLICY seller_documents_member_read ON marketplace.seller_documents FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('VERIFIER'));
CREATE POLICY product_specs_member_read ON marketplace.product_specifications FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.seller_listings l WHERE l.product_sku_id = product_specifications.product_sku_id AND marketplace.is_org_member(l.organisation_id))
  OR marketplace.has_platform_role('MODERATOR')
);
CREATE POLICY compliance_member_read ON marketplace.product_compliance_records FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('MODERATOR'));
CREATE POLICY product_media_member_read ON marketplace.product_media FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('MODERATOR'));
CREATE POLICY seller_listings_member_read ON marketplace.seller_listings FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('MODERATOR'));
CREATE POLICY price_history_member_read ON marketplace.price_history FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.seller_listings l WHERE l.id = seller_listing_id AND marketplace.is_org_member(l.organisation_id))
);
CREATE POLICY inventory_locations_member_read ON marketplace.inventory_locations FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id));
CREATE POLICY inventory_lots_member_read ON marketplace.inventory_lots FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id));
CREATE POLICY inventory_movements_member_read ON marketplace.inventory_movements FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.inventory_lots l WHERE l.id = inventory_lot_id AND marketplace.is_org_member(l.organisation_id))
);
CREATE POLICY service_areas_member_read ON marketplace.service_areas FOR SELECT TO authenticated USING (
  (organisation_id IS NOT NULL AND marketplace.is_org_member(organisation_id))
  OR (partner_profile_id IS NOT NULL AND EXISTS (SELECT 1 FROM marketplace.partner_profiles p WHERE p.id = partner_profile_id AND marketplace.is_org_member(p.organisation_id)))
);
CREATE POLICY partner_profiles_member_read ON marketplace.partner_profiles FOR SELECT TO authenticated USING (marketplace.is_org_member(organisation_id));
CREATE POLICY territories_operations_read ON marketplace.territories FOR SELECT TO authenticated USING (marketplace.has_platform_role('OPERATIONS_ADMIN') OR marketplace.has_platform_role('SUPER_ADMIN'));
CREATE POLICY partner_territories_member_read ON marketplace.partner_territories FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.partner_profiles p WHERE p.id = partner_profile_id AND marketplace.is_org_member(p.organisation_id))
);
CREATE POLICY partner_assignments_member_read ON marketplace.partner_assignments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.partner_profiles p WHERE p.id = partner_profile_id AND marketplace.is_org_member(p.organisation_id))
);
CREATE POLICY customer_profiles_self_read ON marketplace.customer_profiles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY customer_addresses_self_read ON marketplace.customer_addresses FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.customer_profiles c WHERE c.id = customer_profile_id AND c.user_id = auth.uid())
);
CREATE POLICY carts_self_read ON marketplace.carts FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY cart_items_self_read ON marketplace.cart_items FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.carts c WHERE c.id = cart_id AND c.user_id = auth.uid())
);
CREATE POLICY orders_customer_or_seller_read ON marketplace.orders FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.customer_profiles c WHERE c.id = customer_profile_id AND c.user_id = auth.uid())
  OR marketplace.is_org_member(seller_organisation_id)
  OR marketplace.has_platform_role('SUPPORT')
);
CREATE POLICY order_lines_customer_or_seller_read ON marketplace.order_lines FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.orders o WHERE o.id = order_id AND (
    EXISTS (SELECT 1 FROM marketplace.customer_profiles c WHERE c.id = o.customer_profile_id AND c.user_id = auth.uid())
    OR marketplace.is_org_member(o.seller_organisation_id)
  ))
);
CREATE POLICY order_events_customer_or_seller_read ON marketplace.order_events FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.orders o WHERE o.id = order_id AND (
    EXISTS (SELECT 1 FROM marketplace.customer_profiles c WHERE c.id = o.customer_profile_id AND c.user_id = auth.uid())
    OR marketplace.is_org_member(o.seller_organisation_id)
  ))
);
CREATE POLICY payments_customer_read ON marketplace.payments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.orders o JOIN marketplace.customer_profiles c ON c.id = o.customer_profile_id WHERE o.id = order_id AND c.user_id = auth.uid())
);
CREATE POLICY payment_events_customer_read ON marketplace.payment_events FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.payments p JOIN marketplace.orders o ON o.id = p.order_id JOIN marketplace.customer_profiles c ON c.id = o.customer_profile_id WHERE p.id = payment_id AND c.user_id = auth.uid())
);
CREATE POLICY refunds_customer_read ON marketplace.refunds FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.orders o JOIN marketplace.customer_profiles c ON c.id = o.customer_profile_id WHERE o.id = order_id AND c.user_id = auth.uid())
);
CREATE POLICY shipments_customer_or_seller_read ON marketplace.shipments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.orders o WHERE o.id = order_id AND (
    EXISTS (SELECT 1 FROM marketplace.customer_profiles c WHERE c.id = o.customer_profile_id AND c.user_id = auth.uid())
    OR marketplace.is_org_member(o.seller_organisation_id)
  ))
);
CREATE POLICY shipment_events_customer_or_seller_read ON marketplace.shipment_events FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.shipments s JOIN marketplace.orders o ON o.id = s.order_id WHERE s.id = shipment_id AND (
    EXISTS (SELECT 1 FROM marketplace.customer_profiles c WHERE c.id = o.customer_profile_id AND c.user_id = auth.uid())
    OR marketplace.is_org_member(o.seller_organisation_id)
  ))
);
CREATE POLICY returns_customer_or_seller_read ON marketplace.returns FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM marketplace.customer_profiles c WHERE c.id = customer_profile_id AND c.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM marketplace.orders o WHERE o.id = order_id AND marketplace.is_org_member(o.seller_organisation_id))
);
CREATE POLICY support_ticket_creator_or_org_read ON marketplace.support_tickets FOR SELECT TO authenticated USING (
  created_by = auth.uid()
  OR (organisation_id IS NOT NULL AND marketplace.is_org_member(organisation_id))
  OR marketplace.has_platform_role('SUPPORT')
);
CREATE POLICY franchise_applicant_or_org_read ON marketplace.franchise_applications FOR SELECT TO authenticated USING (
  applicant_user_id = auth.uid()
  OR (organisation_id IS NOT NULL AND marketplace.is_org_member(organisation_id))
  OR marketplace.has_platform_role('OPERATIONS_ADMIN')
);
CREATE POLICY franchise_agreement_org_read ON marketplace.franchise_agreements FOR SELECT TO authenticated USING (
  marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role('OPERATIONS_ADMIN')
);
CREATE POLICY consent_self_read ON marketplace.consent_records FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY ai_suggestions_creator_or_org_read ON marketplace.ai_suggestions FOR SELECT TO authenticated USING (
  created_by = auth.uid()
  OR (organisation_id IS NOT NULL AND marketplace.is_org_member(organisation_id))
);

CREATE VIEW marketplace.public_catalogue
WITH (security_barrier = true)
AS
SELECT
  s.id AS product_sku_id,
  s.sku_code,
  s.product_name,
  s.category_code,
  s.category_group,
  s.variant_name,
  s.net_quantity,
  s.quantity_unit,
  o.public_name AS seller_name,
  oc.village AS origin_village,
  oc.district AS origin_district,
  oc.activity_claim AS verified_origin_activity,
  l.unit_price,
  l.currency,
  l.published_at
FROM marketplace.seller_listings l
JOIN marketplace.product_skus s ON s.id = l.product_sku_id
JOIN marketplace.organisations o ON o.id = l.organisation_id
JOIN marketplace.seller_profiles sp ON sp.organisation_id = o.id
JOIN marketplace.origin_claims oc ON oc.id = l.origin_claim_id AND oc.organisation_id = o.id
WHERE l.listing_status = 'PUBLISHED'
  AND l.unit_price IS NOT NULL
  AND (l.price_valid_until IS NULL OR l.price_valid_until > now())
  AND o.organisation_status IN ('VERIFIED','ACTIVE')
  AND sp.verification_status = 'VERIFIED'
  AND s.product_status = 'ACTIVE'
  AND oc.claim_status = 'VERIFIED'
  AND (oc.valid_until IS NULL OR oc.valid_until >= CURRENT_DATE)
  AND EXISTS (
    SELECT 1 FROM marketplace.product_media m
    WHERE m.product_sku_id = s.id
      AND m.organisation_id = o.id
      AND m.media_status = 'APPROVED_FOR_LISTING'
      AND m.rights_status = 'CLEARED'
      AND m.product_match_status = 'VERIFIED'
      AND m.visual_status = 'APPROVED'
  );

GRANT USAGE ON SCHEMA marketplace TO authenticated, anonymous;
GRANT SELECT ON ALL TABLES IN SCHEMA marketplace TO authenticated;
GRANT SELECT ON marketplace.public_catalogue TO anonymous;
REVOKE ALL ON FUNCTION marketplace.is_org_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION marketplace.has_platform_role(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION marketplace.is_org_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION marketplace.has_platform_role(text) TO authenticated;
