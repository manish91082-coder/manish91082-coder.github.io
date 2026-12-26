import { readFile, writeFile } from "node:fs/promises";

const hostedBranch = "gramsetu-parallel-delivery-20261217";
const sharedDatabase = "gramsetu_stock_test_143d0a8f91f2";
const sharedEndpoint = "ep-jolly-tooth-bihkf8an";
const sharedRegion = "c-5.ap-southeast-1.aws.neon.tech";

function hostedConfig(authUrl, dataApiUrl) {
  if (process.env.VERCEL_GIT_COMMIT_REF !== hostedBranch || (!authUrl && !dataApiUrl)) return null;
  const auth = /^https:\/\/(ep-[a-z0-9-]+)\.neonauth\.([a-z0-9.-]+)\.neon\.tech\/(gramsetu_stock_test_[a-f0-9]{12})\/auth$/.exec(authUrl ?? "");
  const api = /^https:\/\/(ep-[a-z0-9-]+)\.apirest\.([a-z0-9.-]+)\.neon\.tech\/(gramsetu_stock_test_[a-f0-9]{12})\/rest\/v1$/.exec(dataApiUrl ?? "");
  if (!auth || !api || auth.slice(1).some((part, index) => part !== api[index + 1])) {
    throw new Error("Expected matching isolated GramSetu hosted Auth and Data API endpoints.");
  }
  return {authUrl, dataApiUrl};
}

const previewProject = "prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9";
if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_PROJECT_ID === previewProject) {
  const deployment = process.env.VERCEL_URL ?? "";
  const hostname = /^gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\.vercel\.app$/;
  if (!hostname.test(deployment)) {
    throw new Error("Expected the GramSetu Marketplace Preview deployment hostname.");
  }

  const backendModule = new URL("../gramsetu/marketplace/backend.js", import.meta.url);
  const source = await readFile(backendModule, "utf8");
  const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
  const sharedSha = process.env.GRAMSETU_SHARED_COMMERCE_SHA;
  if (sharedSha && (!/^[0-9a-f]{40}$/.test(commit) || sharedSha !== commit ||
    process.env.VERCEL_GIT_COMMIT_REF !== hostedBranch)) {
    throw new Error("Expected the exact GramSetu feature-branch SHA for the shared synthetic backend.");
  }
  const shared = sharedSha ? {
    authUrl: `https://${sharedEndpoint}.neonauth.${sharedRegion}/${sharedDatabase}/auth`,
    dataApiUrl: `https://${sharedEndpoint}.apirest.${sharedRegion}/${sharedDatabase}/rest/v1`
  } : null;
  const p0 = shared ? {...shared} : hostedConfig(process.env.GRAMSETU_HOSTED_P0_AUTH_URL,process.env.GRAMSETU_HOSTED_P0_DATA_API_URL);
  const gaon = shared ? {...shared} : hostedConfig(process.env.GRAMSETU_HOSTED_GAON_AUTH_URL,process.env.GRAMSETU_HOSTED_GAON_DATA_API_URL);
  if (!shared && p0 && gaon && p0.authUrl === gaon.authUrl && p0.dataApiUrl === gaon.dataApiUrl) {
    throw new Error("Expected separate city pickup and Gaon Saathi test backends.");
  }

  if (process.env.GRAMSETU_HOSTED_GAON_SERVICES === "true" && gaon) gaon.services = true;
  if (/^[0-9a-f]{40}$/.test(commit)) {
    if (p0 && process.env.GRAMSETU_HOSTED_P0_RETURNS_SHA === commit) p0.returns = true;
    if (gaon && process.env.GRAMSETU_HOSTED_GAON_RETURNS_SHA === commit) gaon.returns = true;
    if (!shared && gaon && process.env.GRAMSETU_HOSTED_GAON_COLLECTIVE_QUOTES_SHA === commit) gaon.collectiveQuotes = true;
  }

  const declarations = {
    DEPLOYED_STAGING_ORIGIN: `https://${deployment}`,
    HOSTED_P0_CONFIG: p0,
    HOSTED_GAON_CONFIG: gaon,
    SHARED_HOSTED_BUILD: shared ? true : null
  };
  let configured = source;
  for (const [name, value] of Object.entries(declarations)) {
    const marker = `const ${name} = null;`;
    if (configured.split(marker).length !== 2) {
      throw new Error(`Expected one GramSetu Preview declaration for ${name}.`);
    }
    configured = configured.replace(marker,`const ${name} = ${JSON.stringify(value)};`);
  }
  await writeFile(backendModule, configured);
  if (shared) console.log(`GramSetu protected shared-commerce configuration built for ${commit}.`);
}
