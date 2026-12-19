import { createClient } from "@neon/neon-js";

const authUrl = process.env.NEON_AUTH_URL;
const dataApiUrl = process.env.NEON_DATA_API_URL;
if (!authUrl || !dataApiUrl) {
  throw new Error("Missing Neon discovery smoke connection URL.");
}

const expectedRows = 1196;
const pageSize = 100;
const columns = [
  "source_record_id",
  "family_name",
  "category_code",
  "category_group",
  "district_reference",
  "record_class",
  "seed_source_version",
  "source_name",
  "source_name_hi",
  "source_category_label",
  "source_kind",
  "source_description",
  "source_description_hi",
  "description_status",
  "media_review_state",
  "seller_verification_state",
  "product_state",
  "listing_state",
  "price_state",
  "inventory_state",
  "orderability_state"
].join(", ");

const client = createClient({
  auth: {
    url: authUrl,
    allowAnonymous: true
  },
  dataApi: {
    url: dataApiUrl,
    options: { db: { schema: "marketplace" } }
  }
});

async function readAllPages() {
  const rows = [];
  for (let offset = 0; offset < expectedRows; offset += pageSize) {
    const end = Math.min(offset + pageSize - 1, expectedRows - 1);
    const { data, error } = await client
      .from("public_discovery_catalogue")
      .select(columns)
      .order("source_record_id", { ascending: true })
      .range(offset, end);
    if (error) {
      throw new Error("Neon discovery page " + offset + " failed: " + (error.message || "unknown error"));
    }
    if (!Array.isArray(data)) {
      throw new Error("Neon discovery page " + offset + " returned a non-array payload.");
    }
    rows.push(...data);
  }
  return rows;
}

const rows = await readAllPages();
const ids = new Set();
const categories = new Set();
let aiConcepts = 0;
let imageReconciliation = 0;
let researchPending = 0;

for (const row of rows) {
  const id = String(row.source_record_id || "");
  if (!id || ids.has(id)) throw new Error("Missing or duplicate public source ID: " + id);
  ids.add(id);

  if (
    row.seller_verification_state !== "NOT_VERIFIED" ||
    row.product_state !== "DISCOVERY_ONLY" ||
    row.listing_state !== "NOT_PUBLISHED" ||
    row.price_state !== "NO_AUTHORISED_OFFER" ||
    row.inventory_state !== "NOT_RECORDED" ||
    row.orderability_state !== "NOT_ORDERABLE"
  ) {
    throw new Error("Unsafe commercial state returned for source ID " + id);
  }

  if (row.category_group) categories.add(row.category_group);
  if (row.media_review_state === "AI_CONCEPT_ONLY_NOT_A_SELLER_PHOTO") aiConcepts += 1;
  if (row.media_review_state === "IMAGE_SOURCE_RECONCILIATION_REQUIRED") imageReconciliation += 1;
  if (row.description_status === "RESEARCH_PENDING") researchPending += 1;

  for (const prohibitedField of [
    "raw_record", "intake_payload", "consent_snapshot", "source_url",
    "seller_email", "seller_phone", "applicant_user_id", "organisation_id",
    "unit_price", "quantity_available", "pincode", "object_key"
  ]) {
    if (Object.prototype.hasOwnProperty.call(row, prohibitedField)) {
      throw new Error("Private/operational field leaked through discovery view: " + prohibitedField);
    }
  }
}

if (rows.length !== expectedRows || ids.size !== expectedRows) {
  throw new Error("Expected " + expectedRows + " unique discovery rows, got " + rows.length);
}
if (categories.size !== 16) {
  throw new Error("Expected 16 public product discovery categories, got " + categories.size);
}
if (ids.has("MP-0030")) {
  throw new Error("Service-only reference MP-0030 must not appear in the tangible product discovery view.");
}

const privateRegistrationReads = [
  ["registration intake", client.from("registration_intakes").select("id").limit(0)],
  ["registration review events", client.from("registration_review_events").select("id").limit(0)],
  ["reviewer queue", client.rpc("list_registration_review_queue", { p_limit: 1 })]
];
for (const [label, request] of privateRegistrationReads) {
  const { status, error } = await request;
  if ((status !== 401 && status !== 403) || error?.code !== "42501") {
    throw new Error(`Anonymous ${label} did not return permission denied (${status}, ${error?.code || "no error code"}).`);
  }
}

console.log(JSON.stringify({
  result: "PASS",
  access_mode: "ANONYMOUS_RLS_READ_ONLY",
  rows: rows.length,
  unique_source_ids: ids.size,
  categories: categories.size,
  ai_concepts_not_photos: aiConcepts,
  image_reconciliation_holds: imageReconciliation,
  descriptions_research_pending: researchPending,
  service_only_excluded: "MP-0030",
  seller_verified: 0,
  orderable: 0,
  private_or_operational_fields_exposed: 0,
  private_registration_checks_denied: privateRegistrationReads.length
}, null, 2));
