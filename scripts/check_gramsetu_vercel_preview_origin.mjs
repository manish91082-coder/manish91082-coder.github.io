import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const scratch = await mkdtemp(join(tmpdir(), "gramsetu-preview-origin-"));
const script = join(scratch, "scripts", "configure-vercel-marketplace-preview.mjs");
const backend = join(scratch, "gramsetu", "marketplace", "backend.js");
const source = new URL("../gramsetu/marketplace/backend.js", import.meta.url);
const hostname = "gramsetu-marketplace-preview-933duijsm-manish91082-1603.vercel.app";
const allowedRoute = "/gramsetu/marketplace/?gs_backend=staging#/workspace/producer/overview";

function build(overrides) {
  return spawnSync(process.execPath, [script], {
    env: {
      VERCEL_ENV: "preview",
      VERCEL_PROJECT_ID: "prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9",
      VERCEL_URL: hostname,
      ...overrides
    },
    encoding: "utf8"
  });
}

async function readGuard() {
  const moduleText = await readFile(backend);
  const guards = await import(`data:text/javascript;base64,${moduleText.toString("base64")}`);
  return (url, check = "isBackendStagingEnabled") => {
    globalThis.window = { location: new URL(url) };
    return guards[check]();
  };
}


async function verifyGaonWorkspaceSession() {
  const client = join(scratch,"client");
  await mkdir(client);
  await writeFile(join(client,"package.json"),'{"type":"module"}');
  await copyFile(new URL("../gramsetu/marketplace/gaon-supplies-transport.js",import.meta.url),
    join(client,"gaon-supplies-transport.js"));
  await writeFile(join(client,"fixture-api.js"),`
    export function fixtureEnabled() { return false; }
    export function callFixtureRpc() { throw new Error("Unexpected fixture request"); }`);
  await writeFile(join(client,"backend.js"),`
    export function isHostedGaonEnabled() { return true; }
    export async function getStagingSession(fresh = false) {
      return globalThis.readGaonTestSession(fresh);
    }
    export async function callHostedGaonRpc(name,args) {
      return globalThis.callGaonTestRpc(name,args);
    }`);
  const { callGaonSuppliesRpc } = await import(pathToFileURL(join(client,"gaon-supplies-transport.js")));
  const readSession = () => callGaonSuppliesRpc("flag","namespace","session");
  const session = id => id ? {user:{id}} : null;
  const actor = "signed-in-buyer";
  const expected = {user_id:actor,roles:["customer","buyer"]};

  function setup(refreshedActor, codes) {
    const requests = [];
    globalThis.readGaonTestSession = fresh => {
      requests.push(fresh ? "refresh" : "session");
      return session(fresh ? refreshedActor : actor);
    };
    globalThis.callGaonTestRpc = name => {
      requests.push(name);
      const code = codes.shift();
      if (code) throw Object.assign(new Error("test response"),{code});
      return expected.roles;
    };
    return requests;
  }

  const roles = "read_my_gaon_saathi_workspace_roles";
  let requests = setup(actor,[]);
  assert.deepEqual(await readSession(),expected);
  assert.deepEqual(requests,["session",roles]);

  requests = setup(actor,["28000"]);
  assert.deepEqual(await readSession(),expected);
  assert.deepEqual(requests,["session",roles,"refresh",roles]);

  for (const refreshedActor of [null,"different-buyer"]) {
    requests = setup(refreshedActor,["28000"]);
    assert.equal(await readSession(),null);
    assert.deepEqual(requests,["session",roles,"refresh"]);
  }

  requests = setup(actor,["42501"]);
  await assert.rejects(readSession,{code:"42501"});
  assert.deepEqual(requests,["session",roles]);

  requests = setup(actor,["28000","28000"]);
  await assert.rejects(readSession,{code:"28000"});
  assert.deepEqual(requests,["session",roles,"refresh",roles]);

  requests = setup(actor,["28000"]);
  await assert.rejects(callGaonSuppliesRpc("flag","namespace","submit_my_gaon_saathi_sandbox_order"),{code:"28000"});
  assert.deepEqual(requests,["submit_my_gaon_saathi_sandbox_order"]);
}

async function verifyCityBuyerRead() {
  const sdk = join(scratch,"city-neon.mjs");
  await writeFile(sdk,`export function createClient() {
    return {
      auth: { getSession: options => globalThis.cityBuyerSession(options) },
      rpc: name => globalThis.cityBuyerRpc(name)
    };
  }`);
  const origin = `https://${hostname}`;
  const tester = (await readFile(source,"utf8"))
    .replace(/const SDK_URL = ".+";/,`const SDK_URL = ${JSON.stringify(pathToFileURL(sdk).href)};`)
    .replace("const HOSTED_P0_CONFIG = null;","const HOSTED_P0_CONFIG = {authUrl:'test',dataApiUrl:'test'};")
    .replace("const CITY_TESTER_BUILD = null;",`const CITY_TESTER_BUILD = ${JSON.stringify({origin})};`);
  const api = await import(`data:text/javascript;base64,${Buffer.from(tester).toString("base64")}`);
  globalThis.window = {location:new URL(origin + "/gramsetu/marketplace/?gs_backend=staging")};
  assert(api.isHostedP0Enabled());
  assert(!api.isHostedGaonEnabled());
  assert(!api.isBackendStagingEnabled());
  await assert.rejects(api.listRegistrationReviewQueueStaging(),/CITY_TESTER_RPC_UNAVAILABLE/);
  await assert.rejects(api.callHostedP0Rpc("list_registration_review_queue"),/CITY_TESTER_RPC_UNAVAILABLE/);
  await assert.rejects(api.signUpStaging("person@realcompany.com","test-only","test"),/काल्पनिक ईमेल/);
  const pilot = tester.replace(
    `const CITY_TESTER_BUILD = ${JSON.stringify({origin})};`,
    `const CITY_TESTER_BUILD = ${JSON.stringify({origin,enrolment:"managed"})};`
  );
  assert.notEqual(pilot,tester);
  const pilotApi = await import(`data:text/javascript;base64,${Buffer.from(pilot).toString("base64")}`);
  assert(pilotApi.isCityPilotEnrolmentManaged());
  await assert.rejects(pilotApi.signUpStaging("person@example.test","test-only","test"),/पहले से जारी खाते/);
  const buyer = {owner_id:"test-buyer",card_id:"test-card"};
  const read = "read_my_franchise_p0_buyer";
  function setup(actor,replies) {
    const calls = [];
    globalThis.cityBuyerRpc = name => { calls.push(name); return replies.shift(); };
    globalThis.cityBuyerSession = options => {
      assert.equal(options.query.disableCookieCache,true);
      calls.push("refresh");
      return {data:{user:{id:actor},session:{}}};
    };
    return calls;
  }
  let calls = setup("test-buyer",[{data:buyer}]);
  assert.deepEqual(await api.readHostedP0Buyer("test-buyer"),buyer);
  assert.deepEqual(calls,[read]);

  for (const first of [{data:null},{status:403,error:{code:"28000"}}]) {
    calls = setup("test-buyer",[first,{data:buyer}]);
    assert.deepEqual(await api.readHostedP0Buyer("test-buyer"),buyer);
    assert.deepEqual(calls,[read,"refresh",read]);
  }
  calls = setup("different-buyer",[{data:null}]);
  await assert.rejects(api.readHostedP0Buyer("test-buyer"),/P0_BUYER_SESSION_CHANGED/);
  assert.deepEqual(calls,[read,"refresh"]);

  calls = setup("test-buyer",[{status:403,error:{code:"42501"}}]);
  await assert.rejects(api.readHostedP0Buyer("test-buyer"),{code:"42501"});
  assert.deepEqual(calls,[read]);
  globalThis.window = {location:new URL("https://manish91082-coder.github.io/gramsetu/marketplace/?gs_backend=staging")};
  assert(!api.isHostedP0Enabled());
  assert(!api.isBackendStagingEnabled());
}

try {
  await mkdir(join(scratch, "scripts"));
  await mkdir(join(scratch, "gramsetu", "marketplace"), { recursive: true });
  await copyFile(new URL("./configure-vercel-marketplace-preview.mjs", import.meta.url), script);
  await copyFile(source, backend);
  const original = await readFile(backend, "utf8");

  for (const overrides of [{ VERCEL_ENV: "" }, { VERCEL_ENV: "production" }, { VERCEL_PROJECT_ID: "other" }]) {
    assert.equal(build(overrides).status, 0);
    assert.equal(await readFile(backend, "utf8"), original);
  }

  const rejected = build({ VERCEL_URL: `${hostname}.example.test` });
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /Expected the GramSetu Marketplace Preview deployment hostname/);
  assert.equal(await readFile(backend, "utf8"), original);

  const accepted = build({});
  assert.equal(accepted.status, 0, accepted.stderr);
  const allow = await readGuard();
  assert(allow(`https://${hostname}${allowedRoute}`));
  assert(allow(`https://manish91082-coder.github.io${allowedRoute}`));
  assert(!allow(`https://${hostname}.example.test${allowedRoute}`));
  assert(!allow(`https://${hostname.replace("933duijsm", "hmrwoluvb")}${allowedRoute}`));
  assert(!allow(`https://${hostname}/gramsetu/marketplace/`));
  assert(!allow(`https://${hostname}/?gs_backend=staging`));
  assert(!allow(`http://${hostname}${allowedRoute}`));
  await copyFile(source,backend);
  const cityAuth = "https://ep-city.neonauth.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_aaaaaaaaaaaa/auth";
  const cityApi = "https://ep-city.apirest.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_aaaaaaaaaaaa/rest/v1";
  const gaonAuth = "https://ep-gaon.neonauth.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_bbbbbbbbbbbb/auth";
  const gaonApi = "https://ep-gaon.apirest.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_bbbbbbbbbbbb/rest/v1";
  const env = {
    VERCEL_GIT_COMMIT_REF: "gramsetu-parallel-delivery-20261217",
    GRAMSETU_HOSTED_P0_AUTH_URL: cityAuth,
    GRAMSETU_HOSTED_P0_DATA_API_URL: cityApi,
    GRAMSETU_HOSTED_GAON_AUTH_URL: gaonAuth,
    GRAMSETU_HOSTED_GAON_DATA_API_URL: gaonApi
  };
  for (const overrides of [
    {GRAMSETU_HOSTED_GAON_DATA_API_URL:""},
    {GRAMSETU_HOSTED_GAON_AUTH_URL:cityAuth,GRAMSETU_HOSTED_GAON_DATA_API_URL:cityApi}
  ]) {
    const result = build({...env,...overrides});
    assert.notEqual(result.status,0);
    assert.equal(await readFile(backend,"utf8"),original);
  }
  const isolated = build(env);
  assert.equal(isolated.status,0,isolated.stderr);
  const hosted = await readGuard();
  const exact = mode => `https://${hostname}/gramsetu/marketplace/?gs_backend=${mode}`;
  assert(hosted(exact("hosted-p0"),"isHostedP0Enabled"));
  assert(!hosted(exact("hosted-p0"),"isHostedGaonEnabled"));
  assert(hosted(exact("hosted-gaon"),"isHostedGaonEnabled"));
  assert(!hosted(exact("hosted-gaon"),"isHostedP0Enabled"));
  assert(!hosted(exact("hosted-gaon").replace(hostname,"manish91082-coder.github.io"),"isHostedGaonEnabled"));
  assert(!hosted(exact("hosted-gaon"),"areHostedGaonServicesEnabled"));
  assert(!hosted(exact("hosted-p0"),"areHostedP0ReturnsEnabled"));
  assert(!hosted(exact("hosted-gaon"),"areHostedGaonReturnsEnabled"));

  await copyFile(source,backend);
  const services = build({...env,GRAMSETU_HOSTED_GAON_SERVICES:"true"});
  assert.equal(services.status,0,services.stderr);
  const serviceGuard = await readGuard();
  assert(serviceGuard(exact("hosted-gaon"),"areHostedGaonServicesEnabled"));
  assert(!serviceGuard(exact("hosted-p0"),"areHostedGaonServicesEnabled"));
  assert(!serviceGuard(exact("hosted-gaon").replace(hostname,"manish91082-coder.github.io"),"areHostedGaonServicesEnabled"));
  assert(!serviceGuard(exact("hosted-gaon"),"areHostedGaonReturnsEnabled"));

  const candidateCommit = "a".repeat(40);
  assert(!serviceGuard(exact("hosted-gaon"),"areHostedGaonCollectiveQuotesEnabled"));
  await copyFile(source,backend);
  const collective = build({...env,VERCEL_GIT_COMMIT_SHA:candidateCommit,
    GRAMSETU_HOSTED_GAON_COLLECTIVE_QUOTES_SHA:candidateCommit});
  assert.equal(collective.status,0,collective.stderr);
  const collectiveGuard = await readGuard();
  assert(collectiveGuard(exact("hosted-gaon"),"areHostedGaonCollectiveQuotesEnabled"));
  assert(!collectiveGuard(exact("hosted-p0"),"areHostedGaonCollectiveQuotesEnabled"));
  assert(!collectiveGuard(exact("hosted-gaon").replace(hostname,"manish91082-coder.github.io"),"areHostedGaonCollectiveQuotesEnabled"));
  await copyFile(source,backend);

  const sharedAuth = "https://ep-jolly-tooth-bihkf8an.neonauth.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_143d0a8f91f2/auth";
  const sharedApi = "https://ep-jolly-tooth-bihkf8an.apirest.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_143d0a8f91f2/rest/v1";
  const sharedEnv = {
    ...env,
    VERCEL_GIT_COMMIT_SHA: candidateCommit,
    GRAMSETU_SHARED_COMMERCE_SHA: candidateCommit
  };
  for (const overrides of [
    {VERCEL_GIT_COMMIT_SHA:"b".repeat(40)},
    {VERCEL_GIT_COMMIT_REF:"main"}
  ]) {
    await copyFile(source,backend);
    assert.notEqual(build({...sharedEnv,...overrides}).status,0);
    assert.equal(await readFile(backend,"utf8"),original);
  }
  const sharedBuild = build(sharedEnv);
  assert.equal(sharedBuild.status,0,sharedBuild.stderr);
  const sharedSource = await readFile(backend, "utf8");
  for (const target of [sharedAuth, sharedApi]) {
    assert.equal(sharedSource.split(target).length, 3);
  }
  assert(!sharedSource.includes(cityAuth));
  assert(!sharedSource.includes(gaonAuth));
  const shared = await readGuard();
  assert(shared(exact("hosted-p0"),"isHostedP0Enabled"));
  assert(shared(exact("hosted-gaon"),"isHostedGaonEnabled"));
  assert(!shared(`https://${hostname}${allowedRoute}`));
  assert(!shared(`https://manish91082-coder.github.io${allowedRoute}`));

  for (const [flag,mode,guard,otherMode,otherGuard] of [
    ["GRAMSETU_HOSTED_P0_RETURNS_SHA","hosted-p0","areHostedP0ReturnsEnabled","hosted-gaon","areHostedGaonReturnsEnabled"],
    ["GRAMSETU_HOSTED_GAON_RETURNS_SHA","hosted-gaon","areHostedGaonReturnsEnabled","hosted-p0","areHostedP0ReturnsEnabled"]
  ]) {
    await copyFile(source,backend);
    const configured = build({...env,VERCEL_GIT_COMMIT_SHA:candidateCommit,[flag]:candidateCommit});
    assert.equal(configured.status,0,configured.stderr);
    const enabled = await readGuard();
    assert(enabled(exact(mode),guard));
    assert(!enabled(exact(otherMode),guard));
    assert(!enabled(exact(otherMode),otherGuard));
    assert(!enabled(exact(mode).replace(hostname,"manish91082-coder.github.io"),guard));
    await copyFile(source,backend);
    const otherCommit = build({...env,VERCEL_GIT_COMMIT_SHA:"b".repeat(40),[flag]:candidateCommit});
    assert.equal(otherCommit.status,0,otherCommit.stderr);
    assert(!(await readGuard())(exact(mode),guard));
  }
  await verifyGaonWorkspaceSession();
  await verifyCityBuyerRead();
  console.log("Verified exact Preview origin, isolated return flags, tester boundaries and same-actor read recovery.");
} finally {
  await rm(scratch, { recursive: true, force: true });
}
