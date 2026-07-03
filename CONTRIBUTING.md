# Contributing to SafeBite

Thanks for your interest! SafeBite is a plain-JavaScript Manifest V3 Chrome
extension with **no build step** — you load it unpacked and iterate. This guide
covers the dev setup, the test suite, and the most common contribution: adding
support for a new county (a **Source**).

By participating you agree to abide by our [Code of Conduct](./CODE_OF_CONDUCT.md).

## Development setup

```bash
git clone https://github.com/86larryli/SafeBite.git
cd SafeBite
npm ci
npx playwright install --with-deps chromium   # for the test suite
```

Load it in Chrome: open `chrome://extensions`, enable **Developer mode**, click
**Load unpacked**, and select the `extension/` folder.

## Tests & linting

| Command | What it runs |
| --- | --- |
| `npm run lint` | ESLint over the whole repo (must pass) |
| `npm run test:ci` | The deterministic, hermetic Playwright suite (the CI gate) |
| `npm test` | Everything, including the live tests |

The suite has two kinds of tests:

- **Deterministic** specs run each Source's normalization and the routing +
  matching logic against captured API **fixtures** (`test/fixtures/`) with the
  network blocked. These are fast, reliable, and **required** to pass.
- **Live** specs (titled `live:`, filenamed `e2e-*.spec.js`) drive real Google
  Maps and real county data in a headed browser. They're flaky by nature and are
  **excluded from CI** — treat them as manual smoke tests.

Please keep `npm run lint` and `npm run test:ci` green in every PR.

## Project layout

```
extension/            the unpacked extension (what ships)
  manifest.json
  identity.js         read the Restaurant Identity from a Maps place page
  routing.js          map a city/ZIP to the county that inspects it
  match.js            strictly link a Maps place to one facility (never guess)
  background.js       service worker: route → run a Source → return a record
  content.js          place detection + the inspection card
  content.css
  rules.json          declarativeNetRequest rule (San Mateo portal request)
  sources/*.js        one Source per county (API or portal)
docs/adr/             architecture decision records (the "why")
test/specs/           Playwright tests
test/fixtures/        captured county API / portal responses
```

Start with [`CONTEXT.md`](./CONTEXT.md) (glossary) and the ADRs in
[`docs/adr/`](./docs/adr) before changing core logic. The guiding rules:
**placard-first, never fabricate a score** ([ADR-0004](./docs/adr/0004-placard-first-never-fabricate-a-score.md))
and **strict, never-guess matching** ([ADR-0005](./docs/adr/0005-strict-never-guess-matching.md)).

## Adding a Source (the common case)

Each county has one Source that turns the county's data into a normalized
**Inspection Record**. The contract (see any file in `extension/sources/`):

```js
window.SafeBiteSources.<key> = {
  jurisdiction: "<key>",
  label: "<County> County",
  lookup(identity) { /* return an Inspection Record (may be async) */ }
  // optional: tapToLoad: true  — don't auto-fire; wait for a user tap
};
```

An Inspection Record is `{ status, placard, score, dateDisplay, violations[],
history[], deepLink, jurisdiction }` (see the existing Sources for the exact
shape and the `not-found` / `link-out` / `needs-tap` statuses).

Steps:

1. **Recon the data first.** Does the county publish an open-data API (Socrata is
   common) or only a portal? Is there lat/lng (geo matching) or only a
   name/address? Is there a numeric score, or placard-only? A per-facility deep
   link? (The existing Sources document the quirks they hit — misspelled join
   keys, block-centroid coordinates, future-dated rows, etc.)
2. **Write `extension/sources/<key>.js`.** Keep the pure helpers
   (`placardFrom…`, `formatDate`, `buildRecord`, history/violation mappers)
   separate and unit-testable. Reuse `SafeBiteMatch` for matching — geo-primary
   (`matchFacility`) when you have coordinates, `matchByNameAddress` when you
   don't. **Never guess** — return `not-found` / `link-out` when unsure.
3. **Wire it up:**
   - Add the city/ZIP → county mapping in `extension/routing.js`.
   - Register the Source in `extension/background.js` (`importScripts` + the
     `SOURCES` map).
   - Add any hosts you fetch to `host_permissions` in `manifest.json`.
4. **Capture a fixture + add a spec.** Save the raw county response to
   `test/fixtures/<key>/` and add a deterministic test in `test/specs/` asserting
   the placard/score/date/violations/history your `buildRecord` produces (mirror
   an existing `*.spec.js`). Add routing/match cases if you touched those.
5. `npm run lint && npm run test:ci` → green.

## Pull requests

- Keep changes focused; one Source or one fix per PR where practical.
- Match the surrounding code style (2-space indent, `"use strict"`, the existing
  comment density). `.editorconfig` + ESLint enforce the basics.
- Write clear commit messages (imperative mood; a short subject + a body if the
  change is non-obvious).
- Describe how you tested the change in the PR (and which live restaurant, if any).

Thank you for contributing!
