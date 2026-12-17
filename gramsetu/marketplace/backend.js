// GramSetu isolated Neon development backend. This module is inert unless the
// explicit ?gs_backend=staging switch is present on the published marketplace URL.
const AUTH_URL = "https://ep-plain-forest-bi4kdxxc.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth";
const DATA_API_URL = "https://ep-plain-forest-bi4kdxxc.apirest.c-5.ap-southeast-1.aws.neon.tech/neondb/rest/v1";
const SDK_URL = "https://esm.sh/@neon/neon-js@0.10.3";

let clientPromise = null;

export function isBackendStagingEnabled() {
  try {
    const url = new URL(window.location.href);
    const approvedMarketplacePath = url.pathname.startsWith("/gramsetu/marketplace/");
    const approvedOrigin =
      url.origin === "https://manish91082-coder.github.io" ||
      url.origin === "https://gramsetu-qa-preview.vercel.app" ||
      url.origin === "https://gramsetu-qa-preview-jztvkorbp-manish91082-1603.vercel.app" ||
      url.origin === "https://gramsetu-marketplace-preview-manish91082-1603.vercel.app";
    return url.searchParams.get("gs_backend") === "staging" &&
      approvedOrigin &&
      approvedMarketplacePath;
  } catch {
    return false;
  }
}

async function requireClient() {
  if (!isBackendStagingEnabled()) {
    throw new Error("STAGING_BACKEND_DISABLED");
  }
  if (!clientPromise) {
    clientPromise = import(SDK_URL).then(({ createClient }) => {
      if (typeof createClient !== "function") throw new Error("NEON_SDK_UNAVAILABLE");
      return createClient({
        auth: {
          url: AUTH_URL,
          // The Neon dev branch requires email OTP verification on sign-up.
          // Session handling remains in memory/cookies managed by Neon Auth.
        },
        dataApi: {
          url: DATA_API_URL,
          options: { db: { schema: "marketplace" } }
        }
      });
    }).catch(error => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

function throwIfError(result) {
  if (result && result.error) {
    const error = new Error(result.error.message || "Neon request failed");
    error.code = result.error.code || "NEON_REQUEST_FAILED";
    throw error;
  }
  return result ? result.data : null;
}

export async function getStagingSession() {
  const client = await requireClient();
  const response = await client.auth.getSession();
  const data = throwIfError(response);
  // The native Better Auth adapter returns { user, session }.
  // Return that pair: the Supabase adapter instead nests user inside session.
  return data && data.user && data.session ? data : null;
}

export async function signUpStaging(email, password, name) {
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

/** Read the signed-in applicant's own minimal application status projection. */
export async function listMyRegistrationIntakes() {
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
