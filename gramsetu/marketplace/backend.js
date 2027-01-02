// GramSetu isolated Neon development backend. This module is inert unless the
// marketplace URL explicitly selects an approved test backend.
const AUTH_URL = "https://ep-plain-forest-bi4kdxxc.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth";
const DATA_API_URL = "https://ep-plain-forest-bi4kdxxc.apirest.c-5.ap-southeast-1.aws.neon.tech/neondb/rest/v1";
const SDK_URL = "https://esm.sh/@neon/neon-js@0.10.3";
const DISCOVERY_EXPECTED_ROWS = 1196;
const DISCOVERY_PAGE_SIZE = 100;

// The isolated Vercel Preview build can inject its exact deployment origin.
const DEPLOYED_STAGING_ORIGIN = null;
const HOSTED_P0_CONFIG = null;
const HOSTED_GAON_CONFIG = null;
const SHARED_HOSTED_BUILD = null;
const CITY_TESTER_BUILD = null;
const cityTesterRpc = new Set([
  "list_franchise_p0_catalogue", "read_franchise_p0_pack",
  "register_my_franchise_p0_buyer", "read_my_franchise_p0_buyer",
  "list_my_reviewed_franchise_pickups", "read_my_reviewed_franchise_pickup",
  "submit_my_franchise_p0_pickup", "list_my_franchise_p0_orders", "read_my_franchise_p0_receipt",
  "list_franchise_p0_seller_queue", "read_franchise_p0_seller_work", "decide_franchise_p0_order",
  "record_my_p0_hosted_test_tender", "read_my_p0_hosted_pickup_proof",
  "read_franchise_sandbox_pickup_work", "pack_franchise_sandbox_pickup", "handover_franchise_sandbox_pickup",
  "read_my_franchise_p0_intake", "submit_my_franchise_p0_intake", "accept_my_franchise_p0_seller_agreement",
]);
const cityOperationalRpc = new Set([
  "list_franchise_p0_intake_queue","start_franchise_p0_intake_review","review_city_p0_test_seller",
  "admit_city_p0_test_seller","approve_city_p0_test_seller_draft_site","read_my_city_p0_seller_admission",
  "list_my_listing_draft_sites","list_listing_draft_queue","search_city_p0_listing_families",
  "save_listing_draft_revision","read_listing_review_revision","read_listing_correction_revision",
  "review_listing_draft_revision","approve_franchise_reviewed_listing","list_city_p0_test_reviewed_variant_queue",
  "materialize_city_p0_test_variant_draft","list_city_p0_test_variant_evidence_queue",
  "submit_city_p0_test_variant_evidence","review_city_p0_test_variant_evidence","publish_city_p0_test_variant",
  "revoke_city_p0_test_variant_evidence","list_city_p0_test_inbound_work","receive_city_p0_test_inventory",
  "inspect_city_p0_test_inventory","read_my_city_p0_test_payment_statement","list_city_pos_test_reconciliation_work","confirm_city_pos_test_reconciliation",
  "list_city_p0_test_franchise_queue","read_my_city_p0_franchise_admission","accept_my_city_p0_test_franchise_terms",
  "review_city_p0_test_franchise","admit_city_p0_test_franchise",
  "list_city_p0_test_distributor_queue","read_my_city_p0_distributor_admission","accept_my_city_p0_test_distributor_terms",
  "review_city_p0_test_distributor","admit_city_p0_test_distributor"
]);
const cityTesterReturnRpc = new Set([
  "request_my_franchise_sandbox_return", "read_my_franchise_sandbox_return",
  "list_franchise_sandbox_return_work", "approve_franchise_sandbox_return", "receive_franchise_sandbox_return",
]);
let clientPromise = null;
let reviewerMustRevalidate = false;

function matchesHostedPreview(mode, config) {
  return Boolean(config && window.location.origin === DEPLOYED_STAGING_ORIGIN &&
    window.location.pathname.startsWith("/gramsetu/marketplace/") &&
    new URLSearchParams(window.location.search).get("gs_backend") === mode);
}

export function isHostedP0Enabled() {
  if (CITY_TESTER_BUILD) return Boolean(HOSTED_P0_CONFIG && window.location.origin === CITY_TESTER_BUILD.origin &&
    window.location.pathname.startsWith("/gramsetu/marketplace/"));
  return matchesHostedPreview("hosted-p0",HOSTED_P0_CONFIG);
}

export function isCityTesterBuild() {
  return Boolean(CITY_TESTER_BUILD);
}

export function isHostedCityOperationalMvpEnabled() {
  return Boolean(CITY_TESTER_BUILD?.operationalMvp === true && CITY_TESTER_BUILD.enrolment === "managed" &&
    isHostedP0Enabled());
}

export function isCityOperationalPublicCandidate() {
  return Boolean(CITY_TESTER_BUILD?.operationalPublicCandidate === true);
}

export function isCityPilotEnrolmentManaged() {
  return CITY_TESTER_BUILD?.enrolment === "managed";
}

export function isHostedGaonEnabled() {
  if (CITY_TESTER_BUILD) return false;
  return matchesHostedPreview("hosted-gaon",HOSTED_GAON_CONFIG);
}

export function areHostedGaonCollectiveQuotesEnabled() {
  return isHostedGaonEnabled() && HOSTED_GAON_CONFIG.collectiveQuotes === true;
}

export function areHostedGaonServicesEnabled() {
  return isHostedGaonEnabled() && HOSTED_GAON_CONFIG.services === true;
}

export function areHostedP0ReturnsEnabled() {
  return isHostedP0Enabled() && HOSTED_P0_CONFIG.returns === true;
}

export function areHostedGaonReturnsEnabled() {
  return isHostedGaonEnabled() && HOSTED_GAON_CONFIG.returns === true;
}

export function isHostedMarketplaceEnabled() {
  return isHostedP0Enabled() || isHostedGaonEnabled();
}

export function isBackendStagingEnabled() {
  if (CITY_TESTER_BUILD) return false;
  if (isHostedMarketplaceEnabled()) return true;
  if (SHARED_HOSTED_BUILD) return false;
  try {
    const url = new URL(window.location.href);
    const approvedMarketplacePath = url.pathname.startsWith("/gramsetu/marketplace/");
    const approvedOrigin =
      url.origin === DEPLOYED_STAGING_ORIGIN ||
      url.origin === "https://manish91082-coder.github.io" ||
      url.origin === "https://gramsetu-qa-preview.vercel.app" ||
      url.origin === "https://gramsetu-qa-preview-jztvkorbp-manish91082-1603.vercel.app" ||
      url.origin === "https://gramsetu-marketplace-preview-manish91082-1603.vercel.app" ||
      url.origin === "https://gramsetu-marketplace-preview-git-gramse-ac415e-manish91082-1603.vercel.app";
    return url.searchParams.get("gs_backend") === "staging" &&
      approvedOrigin &&
      approvedMarketplacePath;
  } catch {
    return false;
  }
}

async function requireClient() {
  if (!isBackendStagingEnabled() && !isHostedMarketplaceEnabled()) {
    throw new Error("STAGING_BACKEND_DISABLED");
  }
  if (!clientPromise) {
    clientPromise = import(SDK_URL).then(({ createClient }) => {
      if (typeof createClient !== "function") throw new Error("NEON_SDK_UNAVAILABLE");
      const hosted = isHostedGaonEnabled() ? HOSTED_GAON_CONFIG :
        isHostedP0Enabled() ? HOSTED_P0_CONFIG : null;
      return createClient({
        auth: {
          url: hosted?.authUrl ?? AUTH_URL,
          // Permit unauthenticated reads only where database RLS and explicit
          // anonymous grants allow them. Private intake tables remain inaccessible.
          allowAnonymous: true,
          // The Neon dev branch requires email OTP verification on sign-up.
          // Session handling remains in memory/cookies managed by Neon Auth.
        },
        dataApi: {
          url: hosted?.dataApiUrl ?? DATA_API_URL,
          options: { db: { schema: "marketplace" } }
        }
      });
    }).catch(error => {
      clientPromise = null;
      // Stable client-init classification for read-only diagnostics. Never log
      // import/provider messages, tokens or URLs from a thrown exception.
      const initError = new Error("Neon client initialization failed");
      initError.code = "NEON_SDK_LOAD_FAILED";
      throw initError;
    });
  }
  return clientPromise;
}

function throwIfError(result) {
  if (result && result.error) {
    const error = new Error(result.error.message || "Neon request failed");
    error.code = result.error.code || "NEON_REQUEST_FAILED";
    error.status = result.status;
    throw error;
  }
  return result ? result.data : null;
}

export async function callHostedP0Rpc(name, args = {}) {
  if (!isHostedP0Enabled()) throw new Error("HOSTED_P0_DISABLED");
  if (CITY_TESTER_BUILD && !cityTesterRpc.has(name) &&
      !(isHostedCityOperationalMvpEnabled() && cityOperationalRpc.has(name)) &&
      !(areHostedP0ReturnsEnabled() && cityTesterReturnRpc.has(name))) {
    throw new Error("CITY_TESTER_RPC_UNAVAILABLE");
  }
  const client = await requireClient();
  return throwIfError(await client.rpc(name, args));
}

export async function readHostedP0Buyer(userId) {
  const read = () => callHostedP0Rpc("read_my_franchise_p0_buyer");
  try {
    const saved = await read();
    if (saved) return saved;
  } catch (error) {
    if (error.code !== "28000") throw error;
  }
  // An absent record can also be an out-of-date auth token. Never replay a write.
  if ((await getStagingSession(true))?.user.id !== userId) {
    throw new Error("P0_BUYER_SESSION_CHANGED");
  }
  return read();
}

export async function callHostedGaonRpc(name, args = {}) {
  if (!isHostedGaonEnabled()) throw new Error("HOSTED_GAON_DISABLED");
  return throwIfError(await (await requireClient()).rpc(name,args));
}

export async function getStagingSession(fresh = false) {
  const client = await requireClient();
  // The adapter consumes X-Force-Fetch locally; the query option asks the
  // session endpoint to validate the session instead of using its cookie cache.
  const options = fresh ? {
    query: { disableCookieCache: true },
    fetchOptions: { headers: { "X-Force-Fetch": "true" }, cache: "no-store" }
  } : undefined;
  const response = await client.auth.getSession(options);
  const data = throwIfError(response);
  // The native Better Auth adapter returns { user, session }.
  // Return that pair: the Supabase adapter instead nests user inside session.
  return data && data.user && data.session ? data : null;
}

export async function signUpStaging(email, password, name) {
  if (isCityPilotEnrolmentManaged()) {
    throw new Error("इस परीक्षण में पहले से जारी खाते से साइन इन करें।");
  }
  if (CITY_TESTER_BUILD && !/^[^@\s]+@(?:[a-z0-9-]+\.)*(?:example\.test|example\.invalid|example\.com)$/i.test(String(email).trim())) {
    throw new Error("परीक्षण के लिए example.test जैसा काल्पनिक ईमेल इस्तेमाल करें।");
  }
  const client = await requireClient();
  // Native Better Auth returns the verification-pending result without requiring
  // an authenticated session. The Supabase compatibility adapter incorrectly
  // treats the expected no-session state as "Failed to retrieve user session".
  const response = await client.auth.signUp.email({
    email: String(email || "").trim(),
    password: String(password || ""),
    name: String(name || "").trim()
  });
  return throwIfError(response);
}

export async function signInStaging(email, password) {
  const client = await requireClient();
  const response = await client.auth.signIn.email({
    email: String(email || "").trim(),
    password: String(password || "")
  });
  return throwIfError(response);
}

export async function verifyEmailOtpStaging(email, token) {
  if (CITY_TESTER_BUILD) throw new Error("CITY_TESTER_RPC_UNAVAILABLE");
  const client = await requireClient();
  // This is signup email verification, not passwordless email-OTP sign-in.
  const response = await client.auth.emailOtp.verifyEmail({
    email: String(email || "").trim(),
    otp: String(token || "").trim()
  });
  return throwIfError(response);
}

export async function signOutStaging() {
  const client = await requireClient();
  const response = await client.auth.signOut();
  return throwIfError(response);
}

export async function submitRegistrationStaging(payload, consentSnapshot, idempotencyKey) {
  if (CITY_TESTER_BUILD) throw new Error("CITY_TESTER_RPC_UNAVAILABLE");
  const client = await requireClient();
  const result = await client.rpc("submit_registration", {
    p_application_type: payload.application_type,
    p_form_schema_version: payload.schema_version,
    p_intake_payload: payload,
    p_consent_snapshot: consentSnapshot,
    p_idempotency_key: idempotencyKey
  });
  return throwIfError(result);
}

/**
 * Read the public-safe development discovery projection.
 * Uses anonymous RLS-backed SELECT only. It never reads raw seed records,
 * private registration intake, seller identity, prices, stock or orders.
 */
export async function listPublicDiscoveryCatalogue() {
  if (CITY_TESTER_BUILD) throw new Error("CITY_TESTER_RPC_UNAVAILABLE");
  const client = await requireClient();
  const columns = [
    "source_record_id", "family_name", "category_code", "category_group",
    "district_reference", "record_class", "seed_source_version",
    "source_name", "source_name_hi", "source_category_label", "source_kind",
    "source_description", "source_description_hi", "description_status",
    "media_review_state", "seller_verification_state", "product_state",
    "listing_state", "price_state", "inventory_state", "orderability_state"
  ].join(", ");

  const rows = [];
  const seen = new Set();
  for (let offset = 0; offset < DISCOVERY_EXPECTED_ROWS; offset += DISCOVERY_PAGE_SIZE) {
    const end = Math.min(offset + DISCOVERY_PAGE_SIZE - 1, DISCOVERY_EXPECTED_ROWS - 1);
    const result = await client
      .from("public_discovery_catalogue")
      .select(columns)
      .order("source_record_id", { ascending: true })
      .range(offset, end);
    const page = throwIfError(result);
    if (!Array.isArray(page)) throw new Error("NEON_DISCOVERY_INVALID_RESPONSE");
    for (const row of page) {
      const id = String(row && row.source_record_id || "");
      if (!id || seen.has(id)) throw new Error("NEON_DISCOVERY_DUPLICATE_OR_MISSING_SOURCE_ID");
      if (
        row.seller_verification_state !== "NOT_VERIFIED" ||
        row.product_state !== "DISCOVERY_ONLY" ||
        row.listing_state !== "NOT_PUBLISHED" ||
        row.price_state !== "NO_AUTHORISED_OFFER" ||
        row.inventory_state !== "NOT_RECORDED" ||
        row.orderability_state !== "NOT_ORDERABLE"
      ) {
        throw new Error("NEON_DISCOVERY_UNSAFE_STATE");
      }
      seen.add(id);
      rows.push(row);
    }
    if (page.length !== end - offset + 1 && rows.length !== DISCOVERY_EXPECTED_ROWS) {
      throw new Error("NEON_DISCOVERY_INCOMPLETE_PAGE");
    }
  }
  if (rows.length !== DISCOVERY_EXPECTED_ROWS) {
    throw new Error("NEON_DISCOVERY_ROW_COUNT_MISMATCH:" + rows.length);
  }
  return rows;
}

/**
 * Read the minimal reviewer queue through the role-gated server RPC.
 * No direct application or review-event table read is exposed to this module.
 */
export async function listRegistrationReviewQueueStaging(limit = 50) {
  if (CITY_TESTER_BUILD) throw new Error("CITY_TESTER_RPC_UNAVAILABLE");
  // A verified missing session can leave the SDK's previous cached value intact.
  // Require revalidation again until the session endpoint confirms a user.
  async function revalidateReviewer() {
    const current = await getStagingSession(true);
    reviewerMustRevalidate = !current?.user?.id;
    return current;
  }
  const cached = reviewerMustRevalidate ? null : await getStagingSession();
  const session = cached || await revalidateReviewer();
  const userId = session?.user?.id;
  if (!userId) {
    const error = new Error("AUTH_REQUIRED");
    error.code = "AUTH_REQUIRED";
    throw error;
  }
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const client = await requireClient();
  const readQueue = () => client.rpc("list_registration_review_queue", {p_limit: safeLimit});
  const roleDenied = error => error?.code === "42501" || error?.message === "REVIEWER_REQUIRED";
  const authDenied = result => {
    const error = result?.error;
    return !!error && !roleDenied(error) &&
      (result.status === 401 || error.code === "28000" || (!error.code && error.message === "AUTH_REQUIRED"));
  };
  const requireSameReviewer = current => {
    if (current?.user?.id === userId) return;
    if (!current?.user?.id) reviewerMustRevalidate = true;
    const code = current?.user?.id ? "REVIEWER_SESSION_CHANGED" : "AUTH_REQUIRED";
    const error = new Error(code);
    error.code = code;
    throw error;
  };
  let result = await readQueue();
  let retried = false;
  if (cached && authDenied(result)) {
    // Only the queue read can retry, and only after refreshing the same reviewer.
    requireSameReviewer(await revalidateReviewer());
    retried = true;
    result = await readQueue();
  }
  if (authDenied(result)) {
    const error = new Error("REVIEW_QUEUE_AUTH_REQUIRED");
    error.code = "REVIEW_QUEUE_AUTH_REQUIRED";
    // Record client time and response status without exposing payloads or identity.
    const status = Number.isInteger(result.status) && result.status >= 100 && result.status <= 599
      ? String(result.status) : "—";
    error.queueDiagnostic = {
      checkedAt: new Date().toISOString(),
      status,
      reads: retried ? 2 : 1
    };
    throw error;
  }
  if (roleDenied(result?.error)) {
    const error = new Error("REVIEWER_REQUIRED");
    error.code = "42501";
    throw error;
  }
  const rows = throwIfError(result);
  if (!Array.isArray(rows)) throw new Error("NEON_REVIEW_QUEUE_INVALID_RESPONSE");
  requireSameReviewer(await getStagingSession());
  return { userId: String(userId), rows };
}

/**
 * Submit one allow-listed, idempotent reviewer action through the database RPC.
 * The database validates reviewer role, state transition and event payload.
 */
export async function reviewRegistrationStaging(
  intakeId,
  eventType,
  decisionCode,
  idempotencyKey,
  eventPayload = {}
) {
  if (CITY_TESTER_BUILD) throw new Error("CITY_TESTER_RPC_UNAVAILABLE");
  const session = await getStagingSession();
  if (!session || !session.user || !session.user.id) {
    const error = new Error("AUTH_REQUIRED");
    error.code = "AUTH_REQUIRED";
    throw error;
  }
  const safeIntakeId = String(intakeId || "").trim();
  const safeEventType = String(eventType || "").trim();
  const safeDecisionCode = String(decisionCode || "").trim();
  const safeIdempotencyKey = String(idempotencyKey || "").trim();
  if (!safeIntakeId || !safeIdempotencyKey) throw new Error("REVIEW_IDENTITY_REQUIRED");
  const allowedEvents = [
    "STARTED_REVIEW",
    "NEEDS_INFORMATION",
    "APPROVED_IN_PRINCIPLE",
    "REJECTED",
    "NOTE_ADDED"
  ];
  if (!allowedEvents.includes(safeEventType)) throw new Error("UNSUPPORTED_REVIEW_EVENT");
  const payload = eventPayload && typeof eventPayload === "object" && !Array.isArray(eventPayload)
    ? eventPayload
    : {};
  const client = await requireClient();
  const result = await client.rpc("review_registration", {
    p_registration_intake_id: safeIntakeId,
    p_event_type: safeEventType,
    p_decision_code: safeDecisionCode,
    p_idempotency_key: safeIdempotencyKey,
    p_event_payload: payload
  });
  return throwIfError(result);
}

/** Read the signed-in applicant's own minimal application status projection. */
export async function listMyRegistrationIntakes() {
  if (CITY_TESTER_BUILD) return [];
  const session = await getStagingSession();
  if (!session || !session.user || !session.user.id) return { userId: null, rows: [] };
  const client = await requireClient();
  const result = await client
    .from("registration_intakes")
    .select("id, application_type, application_status, form_schema_version, submitted_at")
    .eq("applicant_user_id", session.user.id)
    .order("submitted_at", { ascending: false })
    .limit(20);
  const rows = throwIfError(result);
  return { userId: String(session.user.id), rows: Array.isArray(rows) ? rows : [] };
}
