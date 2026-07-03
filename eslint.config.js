// Flat ESLint config for SafeBite (plain JS, no build step).
// The code runs in several contexts, each with its own globals:
//   • extension/** — content scripts (browser DOM + extension APIs).
//   • extension/background.js + extension/sources/** — the MV3 service worker.
//   • test/**, tools/**, *.config.js — Node + Playwright.
"use strict";

const js = require("@eslint/js");
const globals = require("globals");

const rules = {
  "no-empty": ["error", { allowEmptyCatch: true }],
  "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
};

module.exports = [
  { ignores: ["node_modules/", "dist/", "test-results/", "playwright-report/", "coverage/", "test/fixtures/"] },

  js.configs.recommended,

  // Content scripts (browser context).
  {
    files: ["extension/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser, ...globals.webextensions },
    },
    rules,
  },

  // Service-worker context: background + the Sources it runs.
  {
    files: ["extension/background.js", "extension/sources/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.serviceworker, ...globals.webextensions },
    },
    rules,
  },

  // Node + Playwright (tests, tools, config). Specs embed browser-context
  // callbacks (page.evaluate(() => … window … document …)), so browser globals too.
  {
    files: ["test/**/*.js", "tools/**/*.js", "*.config.js", "eslint.config.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: { ...globals.node, ...globals.browser },
    },
    rules,
  },
];
