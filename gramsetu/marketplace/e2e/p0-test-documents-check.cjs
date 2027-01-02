const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const moduleSource = fs.readFileSync(path.join(__dirname, "../p0-test-documents.js"));
const server = http.createServer((request, response) => {
  if (request.url === "/p0-test-documents.js") {
    response.writeHead(200, { "Content-Type": "text/javascript" }).end(moduleSource);
    return;
  }
  response.writeHead(200, { "Content-Type": "text/html; charset=UTF-8" }).end(
    '<!doctype html><html lang="hi"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<body><p>साझा पेज की अलग जानकारी</p><main id="host"></main></body></html>'
  );
});
const issuedAt = "2026-12-20T18:00:00Z";
const acceptedAt = "2026-12-20T17:59:00Z";
const sample = {
  synthetic: true,
  ownerId: "buyer-a",
  role: "BUYER",
  kind: "REGISTRATION_CARD",
  id: "P0-CARD-BUYER-A",
  issuedAt,
  version: "p0-registration/1",
  status: "ISSUED"
};
const buyer = { id: "buyer-a", role: "BUYER" };

async function run() {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
    browser = await chromium.launch(executablePath ? { executablePath } : {});
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(() => {
      if (window === window.parent) {
        window.addEventListener("message", event => {
          if (event.origin === location.origin && event.data?.type === "test-print") window.capturedPrint = event.data;
        });
      } else {
        window.print = () => {
          window.parent.postMessage({
            type: "test-print",
            documentTitle: document.title,
            bodyText: document.body.textContent,
            buttons: document.querySelectorAll("button").length,
            lang: document.documentElement.lang
          }, window.parent.location.origin);
          window.dispatchEvent(new Event("afterprint"));
        };
      }
    });
    await page.goto(origin);
    const render = (viewer, records) => page.evaluate(async ({ viewer, records }) => {
      const { mountP0TestDocuments } = await import("/p0-test-documents.js");
      mountP0TestDocuments(document.getElementById("host"), { viewer, records });
    }, { viewer, records });
    const host = page.locator("#host");
    const literalTerms = "<img src=x onerror='window.exposed=1'>\nदर्ज परीक्षण शर्तें";
    await render(buyer, [
      sample,
      { ...sample, ownerId: "buyer-b", id: "WRONG-OWNER" },
      { ...sample, role: "SELLER", id: "WRONG-ROLE" },
      { ...sample, synthetic: false, id: "LIVE-DOCUMENT" },
      { ...sample, kind: "TERMS_COPY", id: "NO-CONSENT", status: "ACCEPTED", text: literalTerms },
      { ...sample, kind: "TERMS_COPY", id: "NO-TERMS", status: "ACCEPTED", acceptedAt },
      { ...sample, kind: "TERMS_COPY", id: "P0-TERMS-BUYER-A", status: "ACCEPTED", acceptedAt, text: literalTerms }
    ]);
    await expect(host.locator("article")).toHaveCount(2);
    await expect(host).not.toContainText(/WRONG-OWNER|WRONG-ROLE|LIVE-DOCUMENT|NO-CONSENT|NO-TERMS/);
    await expect(host.getByText("परीक्षण / वैध प्राधिकरण नहीं")).toHaveCount(2);
    await expect(host.getByText(literalTerms)).toBeVisible();
    await expect(host.locator("img")).toHaveCount(0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const print = host.getByRole("button", { name: "खरीदार की स्वीकार की गई शर्तें प्रिंट करें" });
    await print.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => window.capturedPrint?.documentTitle)).toBe(
      "खरीदार की स्वीकार की गई शर्तें"
    );
    const printed = await page.evaluate(() => window.capturedPrint);
    assert.match(printed.bodyText, /परीक्षण \/ वैध प्राधिकरण नहीं/);
    assert.match(printed.bodyText, /P0-TERMS-BUYER-A/);
    assert.doesNotMatch(printed.bodyText, /P0-CARD-BUYER-A|साझा पेज की अलग जानकारी/);
    assert.equal(printed.buttons, 0);
    assert.equal(printed.lang, "hi");

    await render({ id: "seller-a", role: "SELLER" }, [
      sample,
      { ...sample, ownerId: "seller-a", role: "SELLER", kind: "SELLER_AGREEMENT", id: "SELLER-DRAFT", status: "DRAFT" },
      { ...sample, ownerId: "seller-a", role: "SELLER", kind: "SELLER_AGREEMENT", id: "SELLER-ACCEPTED",
        version: "seller-agreement/2", status: "ACCEPTED", acceptedAt }
    ]);
    await expect(host.locator("article")).toHaveCount(2);
    await expect(host).toContainText("मसौदा");
    await expect(host).toContainText("seller-agreement/2");
    await expect(host).not.toContainText("P0-CARD-BUYER-A");

    for (const role of ["FRANCHISE", "DISTRIBUTOR"]) {
      const ackViewer = { id: "applicant-a", role };
      await render(ackViewer, [
        { ...sample, ownerId: ackViewer.id, role, kind: "APPLICATION_ACKNOWLEDGMENT", id: role + "-ACK", status: "SUBMITTED" }
      ]);
      await expect(host.locator("article")).toHaveCount(1);
      await expect(host).toContainText(role + "-ACK");
      await expect(host).toContainText("आवेदन प्राप्त");
    }
    await render(null, [sample]);
    await expect(host.getByRole("status")).toContainText("कोई परीक्षण दस्तावेज़ उपलब्ध नहीं है");
    await expect(host.locator("article")).toHaveCount(0);
    console.log("PASS: Hindi P0 test documents enforce actor/role and acceptance scope, render safely, and print an isolated sheet");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
