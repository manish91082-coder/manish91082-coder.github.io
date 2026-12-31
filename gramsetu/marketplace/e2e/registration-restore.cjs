const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;
const { expect } = require("@playwright/test");

const base = new URL(process.env.GRAMSETU_BROWSER_FRONTEND);
const gateway = new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for (const url of [base, gateway]) {
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(url.port && !url.username && !url.password);
}
const actors = JSON.parse(process.env.GRAMSETU_BROWSER_ACTORS);
const target = process.env.GRAMSETU_BROWSER_DUMMY_INTAKE;
assert.match(target, /^[a-f0-9-]{36}$/);
const width = Number(process.env.GRAMSETU_BROWSER_VIEWPORT);
assert.ok([390, 1365].includes(width));
const emails = { producer: "fake-producer@example.test", reviewer: "fake-reviewer@example.test" };
const identities = Object.fromEntries(Object.entries(actors).map(([name, actor]) => [emails[name], { id: actor.id, email: emails[name] }]));
const routes = {
  producer: "?gs_backend=staging#/workspace/producer/overview",
  apply: "?gs_backend=staging#/apply/producer",
  reviewer: "?gs_backend=staging#/workspace/ops/verification"
};

const sdk = `
  const identities = ${JSON.stringify(identities)};
  const signedIn = () => sessionStorage.getItem("qa-login-email");
  async function api(kind, name, args) {
    const response = await fetch("/__synthetic_registration_qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name, args, email: signedIn() })
    });
    const result = await response.json();
    return response.ok ? { data: result } : { error: result };
  }
  export function createClient() {
    return {
      auth: {
        getSession: async () => ({ data: signedIn() ? { user: identities[signedIn()], session: { id: "dummy-local-session" } } : null }),
        signIn: { email: async ({email, password}) => {
          if (!identities[email] || password !== "synthetic-local-password") return { error: { message: "DUMMY_LOGIN_DENIED" } };
          sessionStorage.setItem("qa-login-email", email);
          return {data: null};
        }},
        signOut: async () => { sessionStorage.removeItem("qa-login-email"); return {data: null}; }
      },
      from: name => ({select: columns => ({
        eq: (column, value) => ({order: () => ({limit: limit => api("read", name, { columns, column, value, limit })})}),
        order: () => ({range: async () => ({data: []})})
      })}),
      rpc: (name, args) => api("rpc", name, args)
    };
  }
`;

async function verify(browser) {
  const context = await browser.newContext({viewport: { width, height: 800 }, serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.href === "https://esm.sh/@neon/neon-js@0.10.3") {
        return route.fulfill({ contentType: "application/javascript", headers: { "access-control-allow-origin": "*" }, body: sdk });
      }
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname.endsWith("/backend.js")) {
        const response = await route.fetch();
        const source = await response.text();
        const marker = "const DEPLOYED_STAGING_ORIGIN = null;";
        assert.ok(source.includes(marker));
        return route.fulfill({
          response,
          body: source.replace(marker, `const DEPLOYED_STAGING_ORIGIN = "${base.origin}";`)
        });
      }
      if (url.pathname !== "/__synthetic_registration_qa") return route.continue();

      const { kind, name, args, email } = route.request().postDataJSON();
      const actor = Object.keys(emails).find(key => emails[key] === email);
      assert.ok(actors[actor], "Test proxy can only use its own dummy identities");
      const headers = { Authorization: "Bearer " + actors[actor].token };
      let path;
      let options;
      if (kind === "read") {
        assert.equal(name, "registration_intakes");
        assert.equal(args.column, "applicant_user_id");
        path = name + "?" + new URLSearchParams({
          select: args.columns, applicant_user_id: "eq." + args.value, order: "submitted_at.desc", limit: args.limit
        });
        options = {headers: {...headers, "Accept-Profile": "marketplace"}};
      } else {
        assert.ok(["list_registration_review_queue", "review_registration"].includes(name));
        path = "rpc/" + name;
        options = { method: "POST", headers: {...headers,"Content-Type":"application/json","Content-Profile":"marketplace"},
          body: JSON.stringify(args) };
      }
      const response = await fetch(new URL(path, gateway), { ...options, redirect: "error", signal: AbortSignal.timeout(10000) });
      return route.fulfill({status:response.status, contentType:"application/json",body:await response.text()});
    });

    async function accessibility(selector) {
      const result = await new AxeBuilder({page}).include(selector)
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const failures = result.violations.map(item => ({id: item.id, nodes: item.nodes.map(n => n.target)}));
      assert.deepEqual(failures, [], selector + " automated WCAG violations");
    }

    async function login(role) {
      await page.goto(new URL(routes.apply, base).href);
      const form = page.locator("[data-gs-staging-login]");
      await form.locator('[name="email"]').fill(emails[role]);
      await form.locator('[name="password"]').fill("synthetic-local-password");
      const email = form.locator('[name="email"]');
      const password = form.locator('[name="password"]');
      const button = form.getByRole("button", { name: "Login", exact: true });
      await email.focus();
      await page.keyboard.press("Tab");
      await expect(password).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(button).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("[data-gs-staging-session]")).toHaveText("साइन-इन: " + emails[role]);
    }
    async function logout() {
      await page.goto(new URL(routes.apply, base).href);
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page.locator("[data-gs-staging-session]")).toHaveText("अभी sign in नहीं है");
    }

    await login("producer");
    const applicant = page.getByTestId("staging-applications-panel");
    await page.goto(new URL(routes.producer, base).href);
    await expect(applicant.getByText("Reference: " + target)).toBeVisible();
    await accessibility('[data-testid="staging-applications-panel"]');
    await page.reload();
    await expect(applicant.getByText("Reference: " + target)).toBeVisible();
    await page.goto(new URL(routes.reviewer, base).href);
    const queue = page.getByTestId("staging-review-queue");
    await expect(queue).toContainText("इस account को reviewer role नहीं दिया गया है।");
    await logout();
    await page.goto(new URL(routes.producer, base).href);
    await expect(applicant).toContainText("पहले ऊपर अपने verified Neon staging account से login करें।");

    await login("reviewer");
    await page.goto(new URL(routes.reviewer, base).href);
    const row = queue.locator(`[data-ops-record="${target}"]`);
    const start = row.getByRole("button", { name: "Review शुरू करें" });
    await expect(start).toBeVisible();
    await accessibility('[data-testid="staging-review-queue"]');
    await start.focus();
    await expect(start).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(start).toHaveCount(0);
    await row.getByRole("button", { name: "प्रारंभिक समीक्षा पूरी" }).click();
    await expect(row).toHaveCount(0);
    await logout();

    await login("producer");
    await page.goto(new URL(routes.producer, base).href);
    await expect(applicant.getByText("Reference: " + target)).toBeVisible();
    await expect(applicant).toContainText("सैद्धांतिक स्वीकृति");
    const [readback] = await Promise.all([
      page.waitForResponse(response => {
        if (new URL(response.url()).pathname !== "/__synthetic_registration_qa" || response.request().method() !== "POST") return false;
        const q = response.request().postDataJSON();
        return q.kind === "read" && q.name === "registration_intakes" && q.args.column === "applicant_user_id" &&
          q.args.value === actors.producer.id && q.email === emails.producer;
      }),
      page.reload()
    ]);
    assert.equal(new URL(page.url()).hash,"#/workspace/producer/overview");
    assert.equal(await page.evaluate(()=>innerWidth),width);
    assert.equal(readback.status(),200);
    const entries=await readback.json();
    assert.equal(entries.length,1);
    assert.deepEqual([entries[0].id,entries[0].application_type,entries[0].application_status],
      [target,"PRODUCER","APPROVED_IN_PRINCIPLE"]);
    await expect(applicant.getByText("Reference: " + target)).toBeVisible();
    await expect(applicant).toContainText("सैद्धांतिक स्वीकृति");
    console.log("PRODUCER_OVERVIEW_INTAKE "+width);
    await page.goto(new URL("?gs_backend=staging#/workspace/producer/profile",base).href);
    const profileRead = page.waitForResponse(response => {
      if (new URL(response.url()).pathname !== "/__synthetic_registration_qa" || response.request().method() !== "POST") return false;
      const q=response.request().postDataJSON();
      return q.kind==="read" && q.name==="registration_intakes" && q.email===emails.producer &&
        q.args.column==="applicant_user_id" && q.args.value===actors.producer.id;
    });
    await page.reload();
    const profileResponse = await profileRead;
    assert.equal(profileResponse.status(),200);
    const ownRows=await profileResponse.json();
    assert.deepEqual(ownRows.map(row=>[row.id,row.application_type,row.application_status]),
      [[target,"PRODUCER","APPROVED_IN_PRINCIPLE"]]);
    assert.equal(new URL(page.url()).hash,"#/workspace/producer/profile");
    assert.equal(await page.evaluate(()=>innerWidth),width);
    await expect(applicant.getByText("Reference: " + target)).toBeVisible();
    const editor=page.getByTestId("producer-local-profile-editor");
    const preview=editor.getByTestId("producer-profile-preview");
    const draftName="परीक्षण शिल्प समूह";
    const mutatingCalls=[];
    const observe = request => {
      if (new URL(request.url()).pathname==="/__synthetic_registration_qa" &&
          request.method()==="POST" && request.postDataJSON().kind!=="read") mutatingCalls.push(true);
    };
    page.on("request",observe);
    try {
      await editor.locator("#gs-producer-public-name").fill(draftName);
      await editor.locator("#gs-producer-kind").selectOption({label:"कारीगर / बुनकर"});
      await editor.locator("#gs-producer-summary").fill("केवल परीक्षण हेतु परिचय");
      await editor.getByRole("button",{name:"Local profile preview सहेजें"}).click();
      await expect(preview).toContainText(draftName);
      await expect(preview).toContainText("LOCAL_DRAFT_SAVED");
      await expect(preview).toContainText("NOT_CAPTURED");
      await expect(preview).toContainText("NOT_VERIFIED");
      await expect(preview).toHaveAttribute("data-publication-status","NOT_PUBLISHED");
      await page.evaluate(()=>{location.hash="#/producers";});
      const directory=page.getByTestId("producer-public-directory");
      await expect(directory).toBeVisible();
      await expect(directory).not.toContainText(draftName);
      assert.deepEqual(mutatingCalls,[]);
    } finally {
      page.off("request",observe);
    }
    console.log("PRODUCER_PROFILE_LOCAL_AND_INTAKE "+width);
    const verificationURL=new URL("?gs_backend=staging#/workspace/producer/verification",base).href;
    page.on("request",observe);
    try {
      await page.goto(verificationURL);
      await expect(applicant.getByText("Reference: " + target)).toBeVisible();
      const [response] = await Promise.all([
        page.waitForResponse(res => {
          if (new URL(res.url()).pathname!=="/__synthetic_registration_qa" || res.request().method()!=="POST") return false;
          const q=res.request().postDataJSON();
          return q.kind==="read" && q.name==="registration_intakes" && q.email===emails.producer &&
            q.args.column==="applicant_user_id" && q.args.value===actors.producer.id;
        }),
        page.reload()
      ]);
      assert.equal(response.status(),200);
      assert.deepEqual((await response.json()).map(row=>[row.id,row.application_type,row.application_status]),
        [[target,"PRODUCER","APPROVED_IN_PRINCIPLE"]]);
      assert.equal(page.url(),verificationURL);
      assert.equal(await page.evaluate(()=>innerWidth),width);
      await expect(applicant.getByText("Reference: " + target)).toBeVisible();
      await expect(applicant).toContainText("सैद्धांतिक स्वीकृति");
      await expect(applicant).toHaveCount(1);
      const checklist = page.locator('[data-role-demo="producer"][data-role-sub="verification"]');
      await expect(checklist.getByRole("heading",{name:"पहचान और उत्पत्ति जाँच",exact:true})).toBeVisible();
      await expect(checklist.getByText("आवेदक की पहचान",{exact:true})).toBeVisible();
      await expect(checklist.getByText("श्रेणी-विशेष सुरक्षा",{exact:true})).toBeVisible();
      await expect(checklist.getByRole("heading",{name:"मानवीय समीक्षा",exact:true})).toBeVisible();
      await expect(checklist).toContainText("आवेदन की स्थिति या AI का सुझाव इनकी स्वीकृति नहीं देता।");
      assert.deepEqual(mutatingCalls,[]);
    } finally {
      page.off("request",observe);
    }
    await logout();
    await page.goto(verificationURL);
    await expect(applicant).toContainText("पहले ऊपर अपने verified Neon staging account से login करें।");
    await expect(applicant).not.toContainText(target);
    console.log("PRODUCER_VERIFICATION_INTAKE "+width);
    console.log(`PASS: ${width}px browser, dummy session, keyboard, scoped Axe and real loopback registration permissions`);
  } finally { await context.close(); }
}

(async () => {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch({ executablePath });
  try {
    await verify(browser);
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
