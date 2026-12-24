import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFile, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const marketplace = "gramsetu/marketplace";
const script = "scripts/package-gramsetu-city-tester.mjs";
const repo = fileURLToPath(new URL("../", import.meta.url));
const fixture = await mkdtemp(join(tmpdir(), "gramsetu-city-package-"));
const git = (...args) => execFileSync("git", args, {cwd: fixture, encoding: "utf8"});
const fixtureMarket = join(fixture, marketplace);
const serverHost = "gramsetu-marketplace-preview-abc123xyz-manish91082-1603.vercel.app";
const authOrigin = "https://ep-tester.neonauth.us-east-2.aws.neon.tech";
const apiOrigin = "https://ep-tester.apirest.us-east-2.aws.neon.tech";
const database = "gramsetu_stock_test_92a4ce0738fd";
const outfile = join(fixture, ".gramsetu-city-tester", marketplace);
const env = {
  ...process.env,
  VERCEL: "1",
  VERCEL_ENV: "preview",
  VERCEL_PROJECT_ID: "prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9",
  VERCEL_GIT_COMMIT_REF: "gramsetu-city-tester-20261221",
  VERCEL_URL: serverHost,
  GRAMSETU_HOSTED_P0_AUTH_URL: `${authOrigin}/${database}/auth`,
  GRAMSETU_HOSTED_P0_DATA_API_URL: `${apiOrigin}/${database}/rest/v1`
};
const build = (overrides = {}) => spawnSync(process.execPath, [script], {
  cwd: fixture, env: {...env, ...overrides}, encoding: "utf8"
});

try {
  await mkdir(fixtureMarket, {recursive: true});
  await mkdir(join(fixture, "scripts"));
  for (const entry of await readdir(join(repo, marketplace), {withFileTypes: true})) {
    if (!entry.isFile() || !/\.(m?js|html|css|svg|json|webmanifest)$/.test(entry.name)) continue;
    await copyFile(join(repo, marketplace, entry.name), join(fixtureMarket, entry.name));
  }
  await copyFile(join(repo, script), join(fixture, script));
  const vendorPath="scripts/vendor-neon-browser";
  await mkdir(join(fixture,vendorPath));
  for(const name of ["neon-browser-sdk-0.10.3.mjs","neon-browser-sdk-NOTICES.txt","package-lock.json"])
    await copyFile(join(repo,vendorPath,name),join(fixture,vendorPath,name));
  await writeFile(join(fixture, "INTERNAL.md"), "Internal test sentinel.");
  await mkdir(join(fixtureMarket, "product-images"));
  await writeFile(join(fixtureMarket, "product-images", "excluded.webp"), "Image test sentinel.");
  const sampleImages = ["clay-decor.webp", "village-tote.webp", "woven-pack.webp"];
  await mkdir(join(fixtureMarket, "city-sample-images"));
  for (const name of sampleImages) {
    await copyFile(join(repo, marketplace, "city-sample-images", name), join(fixtureMarket, "city-sample-images", name));
  }
  await writeFile(join(fixtureMarket, "city-sample-images", "excluded.webp"), "Unexpected sample sentinel.");
  git("init", "--quiet");
  git("add", ".");
  git("-c", "user.name=City Tester QA", "-c", "user.email=city-tester@example.invalid", "commit", "--quiet", "-m", "Packaging fixture");
  env.VERCEL_GIT_COMMIT_SHA = git("rev-parse", "HEAD").trim();

  for (const [overrides, expected] of [
    [{VERCEL_GIT_COMMIT_SHA: "0".repeat(40)}, /full Vercel Git commit SHA/],
    [{VERCEL_GIT_COMMIT_REF: "gramsetu-parallel-delivery-20261217"}, /City Tester Git branch/],
    [{VERCEL_ENV: "production"}, /City Tester Git branch/],
    [{VERCEL_URL: "gramsetu-marketplace-preview-manish91082-1603.vercel.app"}, /exact generated deployment hostname/],
    [{VERCEL_PROJECT_ID: "prj_wrong"}, /verified Marketplace Preview project/],
    [{GRAMSETU_HOSTED_P0_DATA_API_URL: env.GRAMSETU_HOSTED_P0_DATA_API_URL.replace("ep-tester", "ep-wrong")}, /matching isolated City Tester/],
    [{
      GRAMSETU_HOSTED_P0_AUTH_URL: env.GRAMSETU_HOSTED_P0_AUTH_URL.replace(database, "gramsetu_stock_test_001122aabbcc"),
      GRAMSETU_HOSTED_P0_DATA_API_URL: env.GRAMSETU_HOSTED_P0_DATA_API_URL.replace(database, "gramsetu_stock_test_001122aabbcc")
    }, /matching isolated City Tester/]
  ]) {
    const rejected = build(overrides);
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, expected);
  }
  await appendFile(join(fixtureMarket, "backend.js"), "\n// Dirty-source test.\n");
  const dirty = build();
  assert.equal(dirty.status, 1);
  assert.match(dirty.stderr, /clean tracked sources/);
  git("restore", "--", marketplace);

  const packaged = build();
  assert.equal(packaged.status, 0, packaged.stderr);
  const files = (await readdir(outfile)).sort();
  assert.deepEqual(files, [
    "app.js", "backend.js", "catalogue-v0.5.json", "city-checkout.js", "city-orders.js",
    "city-pickup-work.js", "city-sample-images", "city-tester-build.json", "experience.css", "experience.js", "icon.svg",
    "index.html", "local-hindi-speech.js", "manifest.webmanifest", "mp-administrative-master-v1.json",
    "p0-city-catalogue.js", "p0-pickup-transport.js", "p0-role-intake.js", "p0-test-documents.js",
    "pickup-window-review.js", "registrations.js", "rich-home-concepts.mjs", "styles.css"
  ]);
  assert.deepEqual((await readdir(join(outfile, "city-sample-images"))).sort(), sampleImages);
  for (const name of sampleImages) {
    assert.deepEqual(await readFile(join(outfile, "city-sample-images", name)),
      await readFile(join(fixtureMarket, "city-sample-images", name)));
  }
  assert.deepEqual(await readdir(join(fixture, ".gramsetu-city-tester")), ["gramsetu"]);
  assert.deepEqual(await readdir(join(fixture, ".gramsetu-city-tester", "gramsetu")), ["marketplace"]);
  const origin = `https://${serverHost}`;
  const read = name => readFile(join(outfile, name), "utf8");
  assert.deepEqual(JSON.parse(await read("city-tester-build.json")), {sourceSha: env.VERCEL_GIT_COMMIT_SHA, origin});
  assert.match(await read("backend.js"),/const SDK_URL = "https:\/\/esm\.sh\/@neon\/neon-js@0\.10\.3";/);
  const backend = await read("backend.js");
  assert.ok(backend.includes(`const CITY_TESTER_BUILD = ${JSON.stringify({sourceSha: env.VERCEL_GIT_COMMIT_SHA, origin})};`));
  assert.ok(backend.includes("const HOSTED_GAON_CONFIG = null;"));
  assert.ok(backend.includes("const AUTH_URL = null;"));
  assert.ok(backend.includes("const DATA_API_URL = null;"));
  assert.doesNotMatch(backend, /ep-plain-forest/);
  const html = await read("index.html");
  assert.ok(html.includes(`connect-src 'self' https://esm.sh ${authOrigin} ${apiOrigin}`));
  assert.doesNotMatch(html, /serviceWorker|catalogue-image-index/);
  const experience = await read("experience.js");
  assert.doesNotMatch(experience, /fetch\("\.\/[^"]*(?:image|media)[^"]*\.json"\)/);
  assert.match(experience, /from "\.\/city-checkout\.js"/);
  const catalogue = JSON.parse(await read("catalogue-v0.5.json"));
  assert.equal(catalogue.records.length, 1197);
  assert.ok(catalogue.records.every(record => !("image" in record) && !("source_url" in record)));
  assert.ok(catalogue.categories.every(category => !("image" in category)));
  for (const file of files.filter(name => /\.m?js$/.test(name))) {
    const js = await read(file);
    const checked = spawnSync(process.execPath, ["--input-type=module", "--check"], {input: js, encoding: "utf8"});
    assert.equal(checked.status, 0, `${file}: ${checked.stderr}`);
  }
  assert.equal(git("status", "--porcelain=v1", "--untracked-files=no"), "");
  await rm(join(fixture, ".gramsetu-city-tester"), {recursive: true, force: true});
  const pilot = build({GRAMSETU_CITY_PUBLIC_PILOT:"true",GRAMSETU_CITY_TESTER_RETURNS:"true"});
  assert.equal(pilot.status, 0, pilot.stderr);
  assert.deepEqual(JSON.parse(await read("city-tester-build.json")), {
    sourceSha:env.VERCEL_GIT_COMMIT_SHA, origin, enrolment:"managed"
  });
  const pilotBackend = await read("backend.js");
  const pilotDatabase = "gramsetu_stock_test_72fa50c13be8";
  assert.match(pilotBackend, new RegExp(`ep-fragrant-pond-bibg9a5j\\.neonauth\\.[^/]+/${pilotDatabase}/auth`));
  assert.match(pilotBackend, new RegExp(`ep-fragrant-pond-bibg9a5j\\.apirest\\.[^/]+/${pilotDatabase}/rest/v1`));
  assert.doesNotMatch(pilotBackend, new RegExp(`(?:ep-tester|${database}|"returns":true)`));
  await rm(join(fixture, ".gramsetu-city-tester"), {recursive:true,force:true});
  const operationalBranch="gramsetu-city-operational-mvp-20261223";
  const badOperational=build({GRAMSETU_CITY_OPERATIONAL_MVP:"true",VERCEL_GIT_COMMIT_REF:operationalBranch});
  assert.equal(badOperational.status,1);
  assert.match(badOperational.stderr,/exact approved operational QA SHA/);
  const mixed=build({GRAMSETU_CITY_OPERATIONAL_MVP:"true",GRAMSETU_CITY_OPERATIONAL_MVP_SHA:env.VERCEL_GIT_COMMIT_SHA,
    VERCEL_GIT_COMMIT_REF:operationalBranch,GRAMSETU_CITY_PUBLIC_PILOT:"true"});
  assert.equal(mixed.status,1);
  const operational=build({GRAMSETU_CITY_OPERATIONAL_MVP:"true",GRAMSETU_CITY_OPERATIONAL_MVP_SHA:env.VERCEL_GIT_COMMIT_SHA,
    VERCEL_GIT_COMMIT_REF:operationalBranch});
  assert.equal(operational.status,0,operational.stderr);
  assert.deepEqual(JSON.parse(await read("city-tester-build.json")),{sourceSha:env.VERCEL_GIT_COMMIT_SHA,origin,enrolment:"managed",operationalMvp:true,sdkVersion:"0.10.3",sdkSource:"same-origin"});
  const operationalFiles=await readdir(outfile);
  for(const name of ["city-mvp-transport.js","p0-intake-queue.js","listing-queue-fixture.js","city-variant-fixture.js","city-variant-evidence-fixture.js","city-inbound-fixture.js","city-payment-statement.js","city-pos-review.js"])assert.ok(operationalFiles.includes(name),name);
  assert.ok(!operationalFiles.includes("fixture-api.js")&&!operationalFiles.includes("city-pos-fixture.js"));
  const operationalBackend=await read("backend.js");
  const verifyLocalSdk=async()=>{
    assert.match(await read("backend.js"),/const SDK_URL = "\.\/neon-browser-sdk-0\.10\.3\.mjs";/);
    assert.doesNotMatch(await read("index.html"),/https:\/\/esm\.sh/);
    const hash=async file=>createHash("sha256").update(await readFile(join(outfile,file))).digest("hex");
    assert.equal(await hash("neon-browser-sdk-0.10.3.mjs"),"ad1e4fcf83c310b981c0125292b0dd15b0fa2b5014fcf20ceec3df06f5141034");
    assert.equal(await hash("neon-browser-sdk-NOTICES.txt"),"668f474ae661d6474a4b127b72f255e7aba43fa5d19984c1e373bccd4a17da3c");
    assert(!((await readdir(outfile)).includes("package-lock.json")));
  };
  await verifyLocalSdk();
  assert.match(operationalBackend,/read_my_city_p0_test_payment_statement/);
  assert.match(operationalBackend,/list_city_pos_test_reconciliation_work/);
  assert.match(operationalBackend,/confirm_city_pos_test_reconciliation/);
  assert.match(await read("experience.js"),/from "\.\/city-pos-review\.js"/);
  assert.match(operationalBackend,/list_city_p0_test_franchise_queue/);
  assert.match(operationalBackend,/list_city_p0_test_distributor_queue/);
  assert.match(await read("p0-role-intake.js"),/from "\.\/city-mvp-transport\.js"/);
  assert.match(await read("city-orders.js"),/from "\.\/city-payment-statement\.js"/);
  assert.match(operationalBackend,/ep-odd-darkness-bihiu2ot\.neonauth/);
  assert.match(operationalBackend,/ep-odd-darkness-bihiu2ot\.apirest/);
  assert.doesNotMatch(operationalBackend,/ep-fragrant-pond|ep-orange-bonus|ep-plain-forest/);
  assert.doesNotMatch(await read("city-mvp-transport.js"),/from "\.\/fixture-api\.js"/);
  for(const name of operationalFiles.filter(x=>/\.m?js$/.test(x))){
    const js=await read(name);
    const checked=spawnSync(process.execPath,["--input-type=module","--check"],{input:js,encoding:"utf8"});
    assert.equal(checked.status,0,`${name}: ${checked.stderr}`);
  }
  await rm(join(fixture, ".gramsetu-city-tester"), {recursive:true,force:true});
  const publicEnv={GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE:"true",VERCEL_GIT_COMMIT_REF:operationalBranch};
  const approvedPublic={...publicEnv,GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE_SHA:env.VERCEL_GIT_COMMIT_SHA};
  for(const bad of [publicEnv,{...approvedPublic,GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE_SHA:"0".repeat(40)},
      {...approvedPublic,GRAMSETU_CITY_PUBLIC_PILOT:"true"},
      {...approvedPublic,GRAMSETU_CITY_OPERATIONAL_MVP:"true",GRAMSETU_CITY_OPERATIONAL_MVP_SHA:env.VERCEL_GIT_COMMIT_SHA},
      {...approvedPublic,VERCEL_GIT_COMMIT_REF:env.VERCEL_GIT_COMMIT_REF}]){
    assert.equal(build(bad).status,1);
  }
  const candidate=build(approvedPublic);
  assert.equal(candidate.status,0,candidate.stderr);
  assert.deepEqual(JSON.parse(await read("city-tester-build.json")),{
    sourceSha:env.VERCEL_GIT_COMMIT_SHA,origin,enrolment:"managed",operationalPublicCandidate:true,sdkVersion:"0.10.3",sdkSource:"same-origin"
  });
  assert.deepEqual((await readdir(outfile)).sort(),[...files,"neon-browser-sdk-0.10.3.mjs","neon-browser-sdk-NOTICES.txt"].sort());
  await verifyLocalSdk();
  const customerCopy=await read("app.js");
  assert.ok(customerCopy.includes('const managedCityCustomer=role==="customer"&&["cart","orders"].includes(sub)&&isHostedP0Enabled()&&(isHostedCityOperationalMvpEnabled()||isCityOperationalPublicCandidate());'));
  assert.ok(customerCopy.includes('managedCityCustomer?"परीक्षण खाता · सर्वर से जुड़ा":"डेमो · login जुड़ा नहीं"'));
  assert.ok(customerCopy.includes('managedCityCustomer?"परीक्षण खाते से साइन इन करके अपना थैला और ऑर्डर देखें। सर्वर पर केवल काल्पनिक रिकॉर्ड और परीक्षण भुगतान हैं; वास्तविक बिक्री चालू नहीं है।"'));
  const candidateBackend=await read("backend.js");
  assert.match(candidateBackend,/ep-odd-darkness-bihiu2ot\.neonauth/);
  assert.match(candidateBackend,/ep-odd-darkness-bihiu2ot\.apirest/);
  assert.match(candidateBackend,/const cityOperationalRpc = new Set\(\);/);
  assert.doesNotMatch(candidateBackend,/ep-fragrant-pond|ep-orange-bonus|ep-plain-forest|list_franchise_p0_intake_queue|inspect_city_p0_test_inventory|publish_city_p0_test_variant|read_my_city_p0_test_payment_statement|list_city_p0_test_franchise_queue|admit_city_p0_test_franchise|list_city_p0_test_distributor_queue|admit_city_p0_test_distributor|list_city_pos_test_reconciliation_work|confirm_city_pos_test_reconciliation/);
  assert.doesNotMatch(await read("city-orders.js"),/from "\.\/city-payment-statement\.js"/);
  assert.doesNotMatch(await read("p0-role-intake.js"),/from "\.\/city-mvp-transport\.js"/);
  assert.doesNotMatch(await read("experience.js"),/from "\.\/city-pos-review\.js"/);
  assert.doesNotMatch(await read("experience.js"),/from "\.\/(?:city-mvp-transport|city-inbound-fixture|city-pos-fixture)\.js"/);
  await rm(join(fixture, ".gramsetu-city-tester"), {recursive:true,force:true});
  await appendFile(join(fixture,vendorPath,"neon-browser-sdk-0.10.3.mjs"),"\n// tampered vendor regression\n");
  git("add",vendorPath);
  git("-c","user.name=City Tester QA","-c","user.email=city-tester@example.invalid","commit","--quiet","-m","Tampered vendor regression");
  env.VERCEL_GIT_COMMIT_SHA=git("rev-parse","HEAD").trim();
  const tampered=build({...approvedPublic,GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE_SHA:env.VERCEL_GIT_COMMIT_SHA});
  assert.equal(tampered.status,1);
  assert.match(tampered.stderr,/Pinned Neon SDK integrity mismatch/);
  console.log("PASS exact isolated public candidate: distinct SHA and mode, same child, managed signup, no protected operational workqueue or POS modules");
  console.log("PASS exact isolated City operational QA package, explicit source SHA, protected-only synthetic mode, no fixture transport or private POS server functions, CSP and sample asset allowlist");
  console.log("PASS City Tester package: exact Git SHA/branch/project/origin, three allowlisted synthetic illustrations, no fixtures or other image assets, isolated CSP, clean immutable source");
} finally {
  await rm(fixture, {recursive: true, force: true});
}
