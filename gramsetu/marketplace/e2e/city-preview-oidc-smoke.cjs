const { chromium } = require("playwright");

const audience = "https://github.com/manish91082-coder";
const origin = "https://gramsetu-marketplace-preview-dhovkatxw-manish91082-1603.vercel.app";
const sourceSha = "b45067caeb18178c83efd836f06d9e6691b8314f";
const marketplace = "/gramsetu/marketplace/";

async function getJobIdentity() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: requestUrl, ACTIONS_ID_TOKEN_REQUEST_TOKEN: requestToken } = process.env;
  if (!requestUrl || !requestToken) {
    throw new Error("This check requires the manually dispatched GitHub OIDC job.");
  }

  const endpoint = new URL(requestUrl);
  if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".actions.githubusercontent.com")) {
    throw new Error("Unexpected GitHub OIDC issuer endpoint.");
  }
  endpoint.searchParams.set("audience", audience);
  const response = await fetch(endpoint, {
    headers: { authorization: `Bearer ${requestToken}` },
    redirect: "error",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`GitHub OIDC request returned HTTP ${response.status}.`);
  const { value } = await response.json();
  if (typeof value !== "string" || !value) throw new Error("GitHub did not issue a job identity.");
  return value;
}

async function checkPreview() {
  const identity = await getJobIdentity();
  const headers = { "x-vercel-trusted-oidc-idp-token": identity };
  const metadata = await fetch(origin + marketplace + "city-tester-build.json", {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(15000)
  });
  if (!metadata.ok) throw new Error(`Exact City Preview returned HTTP ${metadata.status}. Check the Preview-only Trusted Source rule.`);
  const build = await metadata.json();
  if (build.sourceSha !== sourceSha || build.origin !== origin || build.enrolment !== "managed") {
    throw new Error("The hosted City build differs from the pinned synthetic QA build.");
  }
  console.log(`Vercel accepted the job identity and returned City build ${sourceSha}.`);

  const browser = await chromium.launch();
  let context;
  try {
    context = await browser.newContext({ serviceWorkers: "block" });
    await context.route(url => url.origin === origin, async route => {
      if (!["GET", "HEAD"].includes(route.request().method())) {
        await route.abort();
        return;
      }
      try {
        const response = await route.fetch({
          headers: { ...route.request().headers(), ...headers },
          maxRedirects: 0,
          timeout: 15000
        });
        await route.fulfill({ response });
      } catch {
        // Navigation can cancel a resource. Abort without logging private request headers.
        await route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    await page.goto(origin + marketplace + "#/");
    const collections = page.locator("[data-p0-catalogue] section");
    await collections.nth(2).waitFor({ timeout: 18000 });
    if (new URL(page.url()).origin !== origin || await collections.count() !== 3) {
      throw new Error("City guest catalogue did not show its three expected collections.");
    }
    await page.goto(origin + marketplace + "#/apply/producer");
    await page.locator("[data-gs-staging-login]").waitFor({ timeout: 15000 });
    if (new URL(page.url()).origin !== origin || await page.locator("[data-gs-staging-signup]").count()) {
      throw new Error("The managed City Preview is showing a self-signup form.");
    }
  } finally {
    try {
      if (context) {
        await context.unrouteAll({ behavior: "wait" });
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
  console.log(`PASS: ${sourceSha}, protected browser access, three guest collections, managed login. No checkout ran.`);
}

if (require.main === module) {
  checkPreview().catch(error => {
    // Network/Playwright exceptions may contain request metadata. Print only controlled failure text.
    const safe = /^(?:This check requires|Unexpected GitHub|GitHub OIDC request|GitHub did not|Exact City Preview|The hosted City build|City guest catalogue|The managed City Preview)/;
    console.error(safe.test(error.message) ? error.message : "Protected City browser check did not complete.");
    process.exitCode = 1;
  });
}

module.exports = { getJobIdentity, origin, sourceSha, marketplace };
