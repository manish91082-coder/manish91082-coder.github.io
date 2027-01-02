const { defineConfig, devices } = require("@playwright/test");

const baseURL = process.env.GRAMSETU_BASE_URL || "https://manish91082-coder.github.io/gramsetu/marketplace/";
const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(new URL(baseURL).hostname);

module.exports = defineConfig({
  testDir: ".",
  testMatch: [
    "**/marketplace.spec.cjs",
    "**/city-catalogue-recovery.spec.cjs",
    "**/city-franchise-admission.spec.cjs",
    "**/city-distributor-admission.spec.cjs",
    "**/city-commercial-bag.spec.cjs",
    "**/city-commercial-support.spec.cjs",
    "**/city-commercial-membership-documents.spec.cjs",
    "**/city-commercial-evidence-intake.spec.cjs",
    "**/city-commercial-catalogue-import.spec.cjs",
    "**/city-commercial-public-disclosure.spec.cjs",
    "**/city-commercial-enrollment-review.spec.cjs",
    ...(loopback ? ["**/city-commercial-enrollment.spec.cjs", "**/city-commercial-catalogue.spec.cjs"] : [])
  ],
  timeout: 60000,
  expect: { timeout: 10000 },
  fullyParallel: true,
  forbidOnly: true,
  retries: 1,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ["list"],
    ["html", { outputFolder: "artifacts/html-report", open: "never" }]
  ],
  outputDir: "artifacts/test-results",
  use: {
    baseURL,
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    actionTimeout: 15000
  },
  projects: [
    {
      name: "desktop-chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1365, height: 900 }
      }
    },
    {
      name: "mobile-chromium",
      use: {
        ...devices["iPhone 13"],
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true
      }
    }
  ]
});
