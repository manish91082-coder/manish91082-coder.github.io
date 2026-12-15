const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: ".",
  testMatch: ["**/webkit-smoke.spec.cjs"],
  timeout: 60000,
  expect: { timeout: 12000 },
  fullyParallel: true,
  forbidOnly: true,
  retries: 1,
  workers: process.env.CI ? 2 : undefined,
  reporter: [["list"]],
  outputDir: "artifacts/webkit-test-results",
  use: {
    baseURL: process.env.GRAMSETU_BASE_URL || "https://manish91082-coder.github.io/gramsetu/marketplace/",
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    actionTimeout: 15000
  },
  projects: [
    {
      name: "desktop-webkit",
      use: {
        ...devices["Desktop Safari"],
        browserName: "webkit",
        viewport: { width: 1365, height: 900 }
      }
    },
    {
      name: "mobile-webkit",
      use: {
        ...devices["iPhone 13"],
        browserName: "webkit",
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true
      }
    }
  ]
});
