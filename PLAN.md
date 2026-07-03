# SafeBite — Design & Build Plan

A Chrome (Manifest V3) extension that, when you're viewing a restaurant on
Google Maps, shows its **health inspection result** — the California placard
(Pass / Conditional Pass / Closed), a numeric score where the county issues one,
recent violations, and a link to the official record.

Sibling to **CheapBite**. The vocabulary lives in [`CONTEXT.md`](./CONTEXT.md);
the decisions and their rationale live in [`docs/adr/`](./docs/adr). Read those
for the "why"; this for the "what" and "in what order."

## Why this exists
Restaurant health inspection results are public but scattered across clunky
county portals nobody checks in the moment of choosing where to eat. SafeBite
surfaces the result **inline on the Google Maps listing you're already looking
at** — no extra site, no search. It's the safety companion to CheapBite's price
companion.

## The flow
1. **Detect** — the user is on a restaurant's Google Maps place page (reuse
   CheapBite's place detection). Read the **Restaurant Identity** (name,
   address, ZIP, lat/lng where present).
2. **Route** — map the ZIP/city to a **Jurisdiction** → its **Source**. Outside
   the three supported jurisdictions ⇒ show an honest "not covered yet."
3. **Lookup** — the service worker runs the Source: an **API Source** (SF, Santa
   Clara) queries the county Socrata JSON API filtered by geo/name; the
   **Scrape Source** (San Mateo) drives the MyEHS portal. *(ADR-0002, ADR-0003)*
4. **Match** — strictly link the restaurant to one facility record; no confident
   match ⇒ "no verified record" + deep link, never a guess. *(ADR-0005)*
5. **Show** — an inline card: **Placard** (color + label), **Score** if the
   county issues one, latest inspection date, expandable recent **Violations**
   where structured, and "View full record →". Auto for API Sources; tap-to-load
   for the Scrape Source. *(ADR-0004, ADR-0007)*

## Scope
**In (MVP):**
- Chrome / Manifest V3 only; plain JS, no build step (mirror CheapBite).
- Google Maps place page only (one surface to harden).
- Three jurisdictions: **San Francisco**, **Santa Clara County** (San Jose),
  **San Mateo County**.
- DB-free: live Lookups from the browser; no backend, no bundled dataset.

**Out (deliberate non-goals for MVP):**
- Search-results-list badges, Google Search / Yelp surfaces (later).
- Any fabricated/normalized numeric score for placard-only counties. *(ADR-0004)*
- Bundled/offline dataset; backend service. *(ADR-0002)*
- Jurisdictions beyond the three (each is a new Source).

## Architecture (Manifest V3)
- **Content script** (Maps place page) — detect the listing, read Restaurant
  Identity, render the card, handle SPA navigation (reuse CheapBite's steady-poll
  detection; do **not** rely on Google's minified classes).
- **Service worker** — runs Lookups (cross-origin `fetch` for API Sources; the
  scrape for San Mateo) with `host_permissions`, keeping fragile network work off
  the page.
- **Sources** (`extension/sources/*.js`) — one per jurisdiction behind a common
  contract `{ jurisdiction, matches(identity), lookup(identity) → Record }`.
  First: `sf.js`, `santaclara.js` (API), then `sanmateo.js` (scrape).
- **Routing** (`routing.js`) — small static ZIP/city→jurisdiction table (the
  analog of CheapBite's `families.js`).
- **Matching** (`match.js`) — name normalization + fuzzy similarity + geo
  bounding-box filtering; reuse CheapBite `compare.js` techniques; strict
  threshold. *(ADR-0005)*
- **Injected card UI** — placard-first, expandable violations, deep link.

### The three Sources (verified 2026-07-02)
- **San Francisco — API.** DataSF Socrata `tvy3-wexg` (2024–present),
  `https://data.sfgov.org/resource/tvy3-wexg.json` (SoQL: `$where`, geo). Fields:
  `dba`, `street_address_clean`, `latitude`/`longitude` (~99%), `permit_number`,
  `facility_rating_status` (Pass/Conditional Pass/Closure), `violation_count`,
  `violation_codes`, `inspection_date`. **PDDL public domain.** Placard only.
- **Santa Clara — API.** Socrata on `data.sccgov.org`: BUSINESS `vuw7-jmjk`,
  INSPECTIONS `2u2d-8jej`, VIOLATIONS `wkaa-4ccv` (join `business_id` /
  `inspection_id`). Fields: name, address, `latitude`/`longitude`, PR
  `business_id`, `score` (0–100), placard color/result, per-violation `code`/
  `description`/`critical`. Deep link:
  `https://eservices.sccgov.org/FacilityInspection/Home/ShowDetail/{business_id}`.
  **Confirm reuse terms** at `home.sccgov.org/terms-of-use` before store launch.
- **San Mateo — Scrape.** MyEHS Salesforce SPA: search
  `https://smcehs.my.site.com/s/inspection-report-search` → detail
  `…/s/inspection-additional-details?applicationId={id}`. Placard + narrative,
  BLA number, **no lat/lng** (name+address Match only). Fragile; tap-to-load.

## Phased build
- **Phase 0 — Scaffold.** MV3 skeleton adapted from CheapBite (manifest, content
  script + place detection, service worker, ESLint, package scripts). Card
  renders a hardcoded record on a Maps listing. *Verify:* card injects and
  survives SPA navigation.
- **Phase 1 — First API Source end-to-end.** Routing table + `match.js` + one API
  Source (**Santa Clara**, the richest — score + placard + violations + lat/lng)
  + auto-load card. *Verify:* real placard/score on a San Jose restaurant;
  strict "not found" when appropriate.
- **Phase 2 — Second API Source + polish.** Add **SF** (placard-only path,
  exercises the no-score UI). Violation expander; "as of" date; unsupported-area
  message. *Verify:* correct results across SF + Santa Clara.
- **Phase 3 — Scrape Source.** **San Mateo** tap-to-load via the service worker.
  *Verify:* live result on a San Mateo restaurant; graceful failure.
- **Phase 4 — OSS + store.** Mirror CheapBite's setup: MIT + README/CONTRIBUTING/
  CODE_OF_CONDUCT/SECURITY/PRIVACY/CHANGELOG, icons, GitHub Actions CI
  (lint + deterministic tests) + Chrome Web Store CD on `dev`/`prod`.

## Verification (end-to-end)
- **Deterministic (the gate):** Playwright over captured fixtures — saved Socrata
  JSON responses (SF, Santa Clara) and saved MyEHS HTML (San Mateo) — asserting
  each Source parses to a correct normalized Record, routing picks the right
  jurisdiction, and Matching is strict (a near-miss yields "not found," never a
  wrong record). Mirror CheapBite's fixture-test discipline.
- **Live smoke (`e2e-*`, excluded from CI):** load unpacked, open real Maps
  listings in each county, confirm the card shows the right placard and deep
  link.

## Risks & posture
- **Wrong-restaurant match** is the trust killer — mitigated by strict matching
  + never-guess (ADR-0005).
- **Scrape/API fragility** — isolated behind Sources; the fragile San Mateo
  scrape can't destabilize the core (ADR-0003).
- **Expectation gap** (users expect a number) — mitigated by a legible
  placard-first UI (ADR-0004).
- **Terms of use** — SF is PDDL (clear); confirm Santa Clara ToU and keep San
  Mateo scraping low-volume/user-initiated before any scaled or paid use.
