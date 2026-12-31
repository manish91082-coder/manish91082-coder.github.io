const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../experience.js"), "utf8");
function declaration(name) {
  const pattern = new RegExp("^ *function " + name + "\\([^]*?^  }$", "m");
  const match = source.match(pattern);
  assert.ok(match, "missing renderer " + name);
  return match[0];
}
const page = declaration("rolePage");
const state = {stagingApplicationsUserId: "fixture-owner", stagingApplications: [
  {id: "fixture-producer", application_type: "PRODUCER", application_status: "APPROVED_IN_PRINCIPLE"},
  {id: "fixture-seller", application_type: "SELLER"}
]};
const context = vm.createContext({
  state, staging: true, regionByDistrict: {}, selectedDistrict: () => "परीक्षण",
  referenceRecords: () => [], getRoleDemo: () => ({producer: {checks: {}, events: []}}),
  esc: String, renderCrossRoleJourneyPanel: () => "", roleDemoButton: () => "",
  chip: () => "", banner: () => ""
});
context.legacyStagingEnabled = () => context.staging;
// Other optional fixture panels remain disabled in this renderer-only test.
for (const [name] of page.matchAll(/\b\w+Enabled(?=\()/g)) context[name] = () => false;
const functions = ["rolePage","renderRoleDemo","renderStagingApplicationsPanel","stagingApplicationsForRole",
  "stagingApplicationKindsForRole","stagingApplicationStatus","stagingApplicationDate","pageHead","card","roleDemoChecklist"];
vm.runInContext(functions.map(declaration).join("\n"), context);
const panel = /data-testid="staging-applications-panel"/g;
const render = () => context.rolePage("producer", "verification");
const html = render();
assert.equal((html.match(panel) || []).length, 1);
for (const value of ['data-role-sub="verification"', 'Reference: fixture-producer', 'सैद्धांतिक स्वीकृति',
  'पहचान और उत्पत्ति जाँच', 'आवेदक की पहचान', 'मानवीय समीक्षा', 'श्रेणी-विशेष सुरक्षा']) assert.ok(html.includes(value), value);
assert.ok(!html.includes("fixture-seller"));
state.stagingApplicationsUserId = "";
assert.ok(!render().includes("Reference: fixture-producer"));
context.staging = false;
assert.equal((render().match(panel) || []).length, 0);

// Exercise the actual shared inclusion condition across prior and unrelated routes.
const gates = page.split("\n").filter(line => line.includes("out += renderStagingApplicationsPanel(role)"));
assert.equal(gates.length, 1);
const gate = new Function("role","sub","renderStagingApplicationsPanel","let out='';"+gates[0]+";return out;");
for (const role of ["producer","seller","partner","franchise","ops","customer"]) {
  for (const sub of ["overview","application","profile","delivery-application","verification","orders","products"]) {
    const allowed = !["customer","ops"].includes(role) && (["overview","application","profile","delivery-application"].includes(sub)
      || (role === "producer" && sub === "verification"));
    assert.equal(gate(role,sub,() => "panel"),allowed ? "panel" : "", role + "/" + sub);
  }
}
console.log("Producer verification active renderer, session states and 42 shared route conditions passed");
