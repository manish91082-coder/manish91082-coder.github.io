import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const marketplace = "gramsetu/marketplace";
const outputName = ".gramsetu-city-tester";
const generatedHost = /^gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\.vercel\.app$/;
const previewProject = "prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9";
const testerBranch = "gramsetu-city-tester-20261221";
const cityDatabase = "gramsetu_stock_test_92a4ce0738fd";
const cityEndpoint = "ep-orange-bonus-bir238oz";
const cityRegion = "c-5.ap-southeast-1.aws.neon.tech";
const pilotDatabase = "gramsetu_stock_test_72fa50c13be8";
const pilotEndpoint = "ep-fragrant-pond-bibg9a5j";
const operationalBranch = "gramsetu-city-operational-mvp-20261223";
const operationalEndpoint = "ep-odd-darkness-bihiu2ot";
const operationalMode = process.env.GRAMSETU_CITY_OPERATIONAL_MVP === "true";
const operationalPublicCandidate = process.env.GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE === "true";
// Only the new isolated operational modes receive a pinned same-origin SDK.
const localSdk = operationalMode || operationalPublicCandidate;
const sdkPath = "scripts/vendor-neon-browser";
const sdkFiles = new Map([
  ["neon-browser-sdk-0.10.3.mjs","ad1e4fcf83c310b981c0125292b0dd15b0fa2b5014fcf20ceec3df06f5141034"],
  ["neon-browser-sdk-NOTICES.txt","668f474ae661d6474a4b127b72f255e7aba43fa5d19984c1e373bccd4a17da3c"],
  ["package-lock.json","b673f34d424df0f0ca6c0a38ead71b51d68defb4b4f21d2d1e83a72e64e90224"]
]);
const marketplaceAssets = [
  "index.html", "styles.css", "experience.css", "icon.svg", "manifest.webmanifest",
  "catalogue-v0.5.json", "mp-administrative-master-v1.json",
  "app.js", "experience.js", "rich-home-concepts.mjs", "backend.js", "registrations.js", "local-hindi-speech.js",
  "p0-city-catalogue.js", "p0-pickup-transport.js", "p0-role-intake.js", "p0-test-documents.js",
  "franchise-orders-fixture.js", "franchise-pickup-fixture.js", "franchise-return-work-fixture.js",
  "pickup-window-review.js"
];
// Operational synthetic preview ships only these extra scoped modules. POS
// disconnected queue is deliberately excluded while its trusted device server is pending.
if (operationalMode) marketplaceAssets.push("city-mvp-transport.js","p0-intake-queue.js","listing-queue-fixture.js",
  "city-variant-fixture.js","city-variant-evidence-fixture.js","city-inbound-fixture.js","city-payment-statement.js","city-pos-review.js");
const citySampleImages = ["village-tote.webp", "clay-decor.webp", "woven-pack.webp"];
const deployedAssets = {
  "franchise-orders-fixture.js": "city-orders.js",
  "franchise-pickup-fixture.js": "city-checkout.js",
  "franchise-return-work-fixture.js": "city-pickup-work.js"
};
const deployedFiles = new Set(marketplaceAssets.map(file => `./${deployedAssets[file] ?? file}`));
const disabledModules = new Set([
  "./gaon-collective-quotes.js", "./fixture-api.js", "./assisted-request.js", "./assisted-intake-fixture.js",
  "./city-pos-fixture.js","./city-pos-review.js", "./city-mvp-transport.js", "./city-payment-statement.js", "./city-variant-fixture.js", "./city-variant-evidence-fixture.js", "./city-inbound-fixture.js",
  "./city-stock-interest-fixture.js", "./cod-shift-fixture.js", "./customer-data-request-fixture.js", "./demand-signals-fixture.js",
  "./gaon-lifecycle-fixture.js", "./gaon-walkin-fixture.js", "./gaon-supplies-transport.js",
  "./listing-queue-fixture.js", "./local-discovery-fixture.js", "./p0-box-suggestions.js",
  "./p0-campaign-calendar.js", "./p0-intake-queue.js", "./p0-offer-funding.js",
  "./p0-offer-hub.js", "./p0-offer-preview.js", "./p0-split-pickup.js", "./pickup-finance-fixture.js",
  "./pickup-notice-fixture.js", "./pickup-operations-fixture.js", "./pickup-ratings-fixture.js", "./pilot-pickup-fixture.js",
  "./return-custody-fixture.js", "./support-triage-fixture.js", "./transfer-reconciliation-fixture.js",
  "./wholesale-rfq-fixture.js", "./workspace-suggestions-fixture.js"
]);
const emptyImagePayloads = {
  "image-review-manifest.json": {assets: []},
  "legacy-hosted-image-manifest.json": {assets: []},
  "catalogue-image-index-v1.json": {schema_version: "gramsetu-catalogue-image-index/1.0", version: "2.7.0", records: []},
  "v26-image-candidates.json": {assets: []},
  "product-image-manifest-v2.json": {schema_version: "gramsetu-product-image-manifest/2.0", records: []}
};
const catalogueFields = [
  "id", "name", "name_hi", "category", "category_group", "district", "kind", "description",
  "description_hi", "description_status", "delivery", "price_status", "listing_status",
  "gi_registered", "record_type", "seller_verified", "is_local_speciality", "is_gi_claim",
  "craft_data_status", "craft_subcategory", "craft_subcategory_id", "market_status", "product_kind"
];

function runGit(cwd, ...args) {
  return execFileSync("git", args, {cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024});
}

function replaceOnce(source, pattern, replacement, label) {
  const matches = [...source.matchAll(new RegExp(pattern.source, pattern.flags.replace("g", "") + "g"))];
  if (matches.length !== 1) throw new Error(`Expected one City Tester source marker: ${label}.`);
  return source.replace(pattern, replacement);
}

function selectFields(record, fields) {
  return Object.fromEntries(fields.filter(field => Object.hasOwn(record, field)).map(field => [field, record[field]]));
}

function sanitizedCatalogue(source) {
  const catalogue = JSON.parse(source);
  return JSON.stringify({
    ...selectFields(catalogue, ["version", "record_count", "description_language"]),
    categories: catalogue.categories.map(category => selectFields(category, ["id", "title", "group", "subtitle"])),
    district_directory: catalogue.district_directory.map(district => typeof district === "string" ? district :
      selectFields(district, ["district", "odop_table_status"])),
    records: catalogue.records.map(record => selectFields(record, catalogueFields))
  });
}

function inactiveBinding(binding) {
  const match = /^(\w+)(?:\s+as\s+(\w+))?$/.exec(binding.trim());
  if (!match) throw new Error("Unsupported inactive City Tester import.");
  const [, name, alias = name] = match;
  if (name === "callFixtureRpc" || name === "callGaonSuppliesRpc" || name === "callCityMvpRpc") {
    return `const ${alias} = async () => { throw new Error("CITY_TESTER_TRANSPORT_DISABLED"); };`;
  }
  if (name === "fixtureEnabled" || /Enabled$/.test(name)) return `const ${alias} = () => false;`;
  if (/^render/.test(name)) return `const ${alias} = () => "";`;
  if (/^mount/.test(name)) return `const ${alias} = () => undefined;`;
  throw new Error(`Unreviewed inactive City Tester import: ${name}.`);
}

function filterImports(source) {
  const staticImports = /^import\s+(?:\{([^}]+)\}\s+from\s+)?["'](\.\/[^"']+)["'];\s*$/gm;
  return source.replace(staticImports, (declaration, named, path) => {
    const file = path.slice(2);
    if (marketplaceAssets.includes(file)) return declaration.replace(path, `./${deployedAssets[file] ?? file}`);
    if (!disabledModules.has(path) || !named) throw new Error(`Unreviewed City Tester module: ${path}.`);
    return named.split(",").filter(binding => binding.trim()).map(inactiveBinding).join("\n");
  });
}

function withoutImageReads(source) {
  let configured = source;
  for (const [file, contents] of Object.entries(emptyImagePayloads)) {
    const filePattern = file.replaceAll(".", "\\.");
    const requestLine = new RegExp(`^([ \\t]*)fetch\\("\\./${filePattern}"[^\\n]*?(,?)$`, "m");
    configured = replaceOnce(configured, requestLine,
      (_, indent, comma) => `${indent}Promise.resolve(${JSON.stringify(contents)})${comma}`, file);
  }
  if (configured.includes("product-media-manifest-v1.json")) {
    throw new Error("Unexpected retired City Tester media manifest reference.");
  }
  return configured;
}

function backendConfig(env, sourceSha) {
  const { VERCEL_PROJECT_ID: projectId, VERCEL_URL: hostname } = env;
  if (env.VERCEL !== "1" || env.VERCEL_ENV !== "preview" || !generatedHost.test(hostname ?? "") ||
      projectId !== previewProject || env.VERCEL_GIT_COMMIT_REF !== ((operationalMode || operationalPublicCandidate) ? operationalBranch : testerBranch)) {
    throw new Error("Expected the City Tester Git branch, verified Marketplace Preview project and exact generated deployment hostname.");
  }
  const origin = `https://${hostname}`;
  if (operationalMode && (env.GRAMSETU_CITY_PUBLIC_PILOT === "true" || env.GRAMSETU_CITY_OPERATIONAL_MVP_SHA !== sourceSha)) {
    throw new Error("Expected exact approved operational QA SHA, without public pilot mode.");
  }
  if (operationalPublicCandidate && (operationalMode || env.GRAMSETU_CITY_PUBLIC_PILOT === "true" ||
      env.GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE_SHA !== sourceSha)) {
    throw new Error("Expected exact operational public-candidate SHA without protected QA or legacy pilot mode.");
  }
  const managedPilot = operationalMode || operationalPublicCandidate || env.GRAMSETU_CITY_PUBLIC_PILOT === "true";
  const endpoint = operationalMode || operationalPublicCandidate ? operationalEndpoint : pilotEndpoint;
  const authUrl = managedPilot
    ? `https://${endpoint}.neonauth.${cityRegion}/${pilotDatabase}/auth`
    : env.GRAMSETU_HOSTED_P0_AUTH_URL ?? `https://${cityEndpoint}.neonauth.${cityRegion}/${cityDatabase}/auth`;
  const dataApiUrl = managedPilot
    ? `https://${endpoint}.apirest.${cityRegion}/${pilotDatabase}/rest/v1`
    : env.GRAMSETU_HOSTED_P0_DATA_API_URL ?? `https://${cityEndpoint}.apirest.${cityRegion}/${cityDatabase}/rest/v1`;
  const auth = /^https:\/\/(ep-[a-z0-9-]+)\.neonauth\.([a-z0-9.-]+)\.neon\.tech\/(gramsetu_stock_test_[a-f0-9]{12})\/auth$/.exec(authUrl ?? "");
  const api = /^https:\/\/(ep-[a-z0-9-]+)\.apirest\.([a-z0-9.-]+)\.neon\.tech\/(gramsetu_stock_test_[a-f0-9]{12})\/rest\/v1$/.exec(dataApiUrl ?? "");
  if (!auth || !api || auth[3] !== (managedPilot ? pilotDatabase : cityDatabase) ||
      auth.slice(1).some((part, index) => part !== api[index + 1])) {
    throw new Error("Expected matching isolated City Tester Auth and Data API endpoints.");
  }
  const metadata = {sourceSha, origin, ...(managedPilot && {enrolment:"managed"}), ...(operationalMode && {operationalMvp:true}), ...(operationalPublicCandidate && {operationalPublicCandidate:true}), ...(localSdk && {sdkVersion:"0.10.3",sdkSource:"same-origin"})};
  return {
    metadata,
    declarations: {
      CITY_TESTER_BUILD: metadata,
      DEPLOYED_STAGING_ORIGIN: origin,
      HOSTED_P0_CONFIG: {authUrl, dataApiUrl, ...(!managedPilot && env.GRAMSETU_CITY_TESTER_RETURNS === "true" && {returns:true})}
    }
  };
}

function transform(name, source, declarations) {
  if (name === "index.html") {
    const withoutPreload = replaceOnce(source, /^\s*<link rel="preload" href="\.\/catalogue-image-index-v1\.json"[^>]*>$/m, "", "image preload");
    const withoutWorker = replaceOnce(withoutPreload, /\n\s*<script>\s*if \("serviceWorker" in navigator[\s\S]*?<\/script>/, "", "service worker registration");
    const {authUrl, dataApiUrl} = declarations.HOSTED_P0_CONFIG;
    const policy = [
      "default-src 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'",
      `script-src 'self'${localSdk?"":" https://esm.sh"}`, `connect-src 'self'${localSdk?"":" https://esm.sh"} ${new URL(authUrl).origin} ${new URL(dataApiUrl).origin}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:", "frame-src 'self'", "manifest-src 'self'"
    ].join("; ");
    return replaceOnce(withoutWorker, /<\/head>/,
      `  <meta name="robots" content="noindex,nofollow">\n  <meta http-equiv="Content-Security-Policy" content="${policy}">\n</head>`, "document head");
  }
  if (name === "catalogue-v0.5.json") return sanitizedCatalogue(source);
  if (name === "mp-administrative-master-v1.json") {
    return JSON.stringify(selectFields(JSON.parse(source), ["schema_version", "state", "districts", "blocks", "subdistricts"]));
  }
  if (!/\.m?js$/.test(name)) return source;
  let sanitized = filterImports(source);
  if (name === "experience.js") sanitized = withoutImageReads(sanitized);
  if (name === "registrations.js") {
    sanitized = replaceOnce(sanitized, /await import\("\.\/registration-ocr\.js"\)/,
      'await Promise.reject(new Error("CITY_TESTER_PHOTO_DISABLED"))', "OCR import");
  }
  const localImports = /\b(?:from\s+|import\s*(?:\(\s*)?)["'](\.{1,2}\/[^"']+)["']/g;
  for (const [, path] of sanitized.matchAll(localImports)) {
    if (!deployedFiles.has(path)) throw new Error(`Unexpected local City Tester dependency: ${path}.`);
  }
  if (name !== "backend.js") return sanitized;
  if (localSdk) sanitized = replaceOnce(sanitized, /^const SDK_URL = "https:\/\/esm\.sh\/@neon\/neon-js@0\.10\.3";$/m,
    'const SDK_URL = "./neon-browser-sdk-0.10.3.mjs";', "same-origin pinned SDK");
  if (operationalPublicCandidate) {
    // Public candidate must not ship the internal QA RPC client allowlist.
    // This is defense in depth, not a substitute for server-side grants.
    sanitized = replaceOnce(sanitized, /^const cityOperationalRpc = new Set\(\[[\s\S]*?\]\);$/m,
      "const cityOperationalRpc = new Set();", "protected operational RPC allowlist");
  }
  for (const [declaration, value] of Object.entries(declarations)) {
    sanitized = replaceOnce(sanitized, new RegExp(`^const ${declaration} = null;$`, "m"),
      `const ${declaration} = ${JSON.stringify(value)};`, declaration);
  }
  for (const declaration of ["AUTH_URL", "DATA_API_URL"]) {
    sanitized = replaceOnce(sanitized, new RegExp(`^const ${declaration} = "[^"\\n]+";$`, "m"),
      `const ${declaration} = null;`, declaration);
  }
  if (!/^const HOSTED_GAON_CONFIG = null;$/m.test(sanitized)) throw new Error("City Tester requires a disabled Gaon backend.");
  return sanitized;
}

const buildRoot = process.cwd();
const root = runGit(buildRoot, "rev-parse", "--show-toplevel").trim();
const sourceSha = process.env.VERCEL_GIT_COMMIT_SHA;
if (!/^[a-f0-9]{40}$/.test(sourceSha ?? "") || sourceSha !== runGit(root, "rev-parse", "HEAD").trim()) {
  throw new Error("The City Tester source must match the full Vercel Git commit SHA.");
}
if (runGit(root, "status", "--porcelain=v1", "--untracked-files=no").trim()) {
  throw new Error("The City Tester build requires clean tracked sources.");
}
const script = "scripts/package-gramsetu-city-tester.mjs";
if (fileURLToPath(import.meta.url) !== join(root, script)) throw new Error("Run the City Tester packager from its Git checkout.");
runGit(root, "cat-file", "-e", `${sourceSha}:${script}`);
const config = backendConfig(process.env, sourceSha);
const staging = await mkdtemp(join(buildRoot, `${outputName}-`));
try {
  const target = join(staging, marketplace);
  await mkdir(target, {recursive: true});
  for (const name of marketplaceAssets) {
    const source = runGit(root, "show", `${sourceSha}:${marketplace}/${name}`);
    await writeFile(join(target, deployedAssets[name] ?? name), transform(name, source, config.declarations), {flag: "wx"});
  }
  if (localSdk) {
    for (const [file,expected] of sdkFiles) {
      const bytes = execFileSync("git", ["show", `${sourceSha}:${sdkPath}/${file}`], {cwd:root});
      if (createHash("sha256").update(bytes).digest("hex") !== expected) throw new Error("Pinned Neon SDK integrity mismatch: "+file);
      // The reproducibility lock is verified but never deployed as app content.
      if (file !== "package-lock.json") await writeFile(join(target,file),bytes,{flag:"wx"});
    }
  }
  await mkdir(join(target, "city-sample-images"));
  for (const name of citySampleImages) {
    const source = execFileSync("git", ["show", `${sourceSha}:${marketplace}/city-sample-images/${name}`], {cwd: root});
    await writeFile(join(target, "city-sample-images", name), source, {flag: "wx"});
  }
  await writeFile(join(target, "city-tester-build.json"), `${JSON.stringify(config.metadata)}\n`, {flag: "wx"});
  await rename(staging, join(buildRoot, outputName));
  console.log(`Packaged City Tester ${sourceSha} for ${config.metadata.origin}`);
} finally {
  await rm(staging, {recursive: true, force: true});
}
