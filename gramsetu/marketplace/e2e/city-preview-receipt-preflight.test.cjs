const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

const runner = path.join(__dirname, "city-preview-receipt-replay.cjs");
const offlineGuard = `
  const Module = require("node:module");
  const load = Module._load;
  const unexpected = () => process.exit(79);
  global.fetch = unexpected;
  Module._load = function (specifier, ...args) {
    if (specifier === "playwright") return { chromium: { launch: unexpected } };
    return load.call(this, specifier, ...args);
  };
  Module.runMain();
`;

function execute(env = {}) {
  const child = spawnSync(process.execPath, ["-e", offlineGuard, runner], {
    env, encoding: "utf8", timeout: 5000
  });
  assert.ifError(child.error);
  assert.equal(child.status, 1, "Expected local precondition failure without network or browser access");
  assert.equal(child.stdout, "");
  return child.stderr.trim();
}

test("missing protected bindings fail with field names and no network access", () => {
  assert.equal(execute(),
    "Missing protected City QA bindings: CITY_QA_AUTH_URL, CITY_QA_DATA_URL, " +
    "CITY_QA_BUYER_EMAIL, CITY_QA_BUYER_PASSWORD, CITY_QA_OTHER_BUYER_EMAIL, CITY_QA_OTHER_BUYER_PASSWORD.");
});

test("blank bindings fail without exposing any supplied values", () => {
  const diagnostic = execute({
    CITY_QA_AUTH_URL: "https://placeholder.example.test",
    CITY_QA_DATA_URL: "https://another.example.test",
    CITY_QA_BUYER_EMAIL: "fixture@example.test",
    CITY_QA_BUYER_PASSWORD: "synthetic-value-not-for-logs",
    CITY_QA_OTHER_BUYER_EMAIL: "other-fixture@example.test",
    CITY_QA_OTHER_BUYER_PASSWORD: "   "
  });
  assert.equal(diagnostic, "Missing protected City QA bindings: CITY_QA_OTHER_BUYER_PASSWORD.");
});

test("complete but invalid endpoint bindings fail before OIDC, with values redacted", () => {
  const diagnostic = execute({
    CITY_QA_AUTH_URL: "https://placeholder.example.test",
    CITY_QA_DATA_URL: "https://another.example.test",
    CITY_QA_BUYER_EMAIL: "fixture@example.test",
    CITY_QA_BUYER_PASSWORD: "synthetic-value-not-for-logs",
    CITY_QA_OTHER_BUYER_EMAIL: "other-fixture@example.test",
    CITY_QA_OTHER_BUYER_PASSWORD: "another-synthetic-fixture-value"
  });
  assert.equal(diagnostic, "Protected City receipt replay did not complete at: protected QA environment credentials.");
});
