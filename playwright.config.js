// Playwright config for SafeBite tests.
//   npm test          → all tests
//   npm run test:ci   → deterministic tests only (excludes live: specs) — the CI gate
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./test/specs",
  timeout: 90_000,
  fullyParallel: false,
  reporter: [["list"]],
  use: { headless: true }
});
