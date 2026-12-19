import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
  const { isBackendStagingEnabled } = await import(`data:text/javascript;base64,${moduleText.toString("base64")}`);
  return url => {
    globalThis.window = { location: { href: url } };
    return isBackendStagingEnabled();
  };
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
  console.log("Verified exact Preview origin and staging route guards.");
} finally {
  await rm(scratch, { recursive: true, force: true });
}
