# ADR-0006: Include San Mateo County via a live Scrape Source

Status: Accepted (2026-07-02)

## Context
San Mateo County (the builder's home county, and first in the requested scope)
has no live inspection API: current data lives only behind the MyEHS Salesforce
SPA, reached as a per-restaurant HTML/Aura lookup, with no lat/lng and awkward
multi-permit disambiguation. Its open-data set is frozen at Jan 2022. This
breaks the clean DB-free/API model (ADR-0002) that SF and Santa Clara fit. The
alternatives were to defer San Mateo, or use its stale 2022 snapshot.

## Decision
Include San Mateo in v1 via a **Scrape Source** that drives the MyEHS portal
live from the browser (ADR-0003's second kind) — accepting the fragility to keep
the home county covered with *current* data. The stale 2022 snapshot is rejected
(showing 4-year-old health status is misleading for a safety feature).

## Consequences
- The home county is covered with current data from day one.
- It is the least reliable Source: no lat/lng (Match on name + address only, so
  more "not found" per ADR-0005), SPA/anti-bot fragility, and reuse of
  undocumented Aura endpoints that can change without notice.
- Justifies the tap-to-load interaction for scrape Sources (ADR-0007) — we don't
  fire this heavy, fragile scrape unbidden on every San Mateo page view.
- Its ToS is a gray area (public records via a Salesforce site, not an open-data
  grant); keep volume low (per-view, user-initiated) and revisit before any
  paid/scaled use.

## Revision (2026-07-02) — scrape infeasible; ship a deep-link instead

Recon of the MyEHS portal disproved the "live scrape" assumption. The portal is a
Salesforce Experience Cloud site where: (1) the LWC search form **ignores injected
(untrusted) events** — an extension can't drive it (Search stays disabled); (2)
inputs live in **shadow DOM**; (3) the only headless path is **replicating the
Aura Apex endpoint** (`smcehs_InspectionReportSearchHandler.getBlaRecordList`),
which needs a release-versioned `fwuid` scraped at runtime and a hardcoded Apex
descriptor — brittle (breaks on every Salesforce release) and gray-area ToS; and
(4) there's **no lat/lng** (name+address match only).

**Revised decision (user, 2026-07-02): ship a deep-link (link-out) Source** —
`sources/sanmateo.js` returns `status:"link-out"` with the county portal URL; the
card shows "San Mateo County posts inspection results on its own portal — Look up
→". Honest, robust, zero-maintenance. The Aura-replication source remains a
possible future enhancement if inline San Mateo data is worth the fragility.
This makes ADR-0007's tap-to-load moot for now (no scrape Source exists — the two
API Sources auto-load and San Mateo link-out renders instantly).

## Revision (2026-07-03) — attempt the Aura lookup on tap, fall back to the deep-link

The deep-link is honest but a worse UX than the inline placards SF/Santa Clara
show. Re-examined the Aura path and found it viable **as an attempt with a
guaranteed fallback**, which neutralizes the fragility that got it rejected above.

**Verified live (2026-07-03):**
- `fwuid` + app descriptor are in the **raw search-page HTML** (rotating, so
  scraped fresh per call via a regex on a plain `fetch()`).
- `POST /s/sfsites/aura?...aura.ApexAction.execute=1` calling
  `smcehs_InspectionReportSearchHandler.getBlaRecordList({fN,fS,fC,bN,vR})` with
  `aura.token=null` (guest, no auth) → `200 SUCCESS`, returning
  `{facilityName, facilityAddress, name(BLA#), recordId, visitResult, status,
  type}`. `visitResult` is the **placard**; there is no numeric score (like SF).
- Per-facility detail deep link
  `…/s/inspection-additional-details?applicationId=<recordId>` loads the facility.

**CORS gotcha (the real blocker, found during build):** `host_permissions` lets
the SW *read* a cross-origin response, but it does **not** stop the server from
enforcing its own CORS allowlist. Salesforce rejects the SW's
`Origin: chrome-extension://…` with `401 "CORS policy violation — CORS origin not
on the allowlist"`. Fix: a **declarativeNetRequest** rule (`rules.json`, permission
`declarativeNetRequestWithHostAccess` so it's scoped to the host we already have —
no broad-permission warning) that rewrites `Origin`/`Referer` to the site for the
`smcehs.my.site.com/s/sfsites/aura` endpoint, making the guest request look
same-origin. Verified: 401 → 200 SUCCESS, card renders "Pass · San Mateo County ·
View full record →".

**Revised decision (user, 2026-07-03): attempt → fallback, tap-to-load.**
`sources/sanmateo.js` is `tapToLoad:true`. On tap it attempts the Aura lookup and,
on **any** failure (fetch/HTTP error, missing fwuid, non-SUCCESS/empty Aura
response, or no confident name+address match), returns the **same link-out record**
as before. The fallback is what makes the brittle endpoint acceptable — a break
degrades to the previous behavior, never a wrong/guessed placard (ADR-0005 holds).
This **reactivates ADR-0007's tap-to-load** (there is now a real scrape Source).

**Scope v1:** placard + per-facility deep link only. Date/violations are deferred
(would need a second reverse-engineered Aura call); the record carries
`violationsUnknown:true` so the card never claims "no violations" for San Mateo.

The gray-area-ToS caution stands: tap-only keeps volume low; revisit before any
scaled/paid use.

## Addendum (2026-07-03) — inline violations + inspection date

The placard-only card was worse UX than SF/Santa Clara (no violations, no date).
Reverse-engineered the portal's detail page (each result row's Violation-column
"View" button) and found the data reachable via the **same guest Aura handler**,
as a three-call chain (all `smcehs_InspectionReportSearchHandler`, `aura.token=null`,
same `/s/sfsites/aura` endpoint the DNR rule already covers):

1. `getBlaRecordList({fN,fS,fC,bN,vR})` → facility + `recordId` *(already used)*.
2. `getInspectionRecordList({blaId: recordId})` → per-visit `{visitName,
   visitEndDateTime, visitResult, visitId, visitOpenViolations, visitComment}`.
3. `getViolationRecordList({visitRecId: visitId})` → per-violation
   `{violationRegCodeCitation, violationComment, violationComplianceDueDate, …}`.

All three verified `200 SUCCESS` with `credentials:"omit"` (guest, no session).

**Decision (user, 2026-07-03):** show the **latest inspection's** violations inline,
each line = the **health-code citation** (`violationRegCodeCitation`; concise, like
SF). Also surface the **inspection date** from `getInspectionRecordList` (the card
gains an "as of <date>" line it never had). `visitComment`/`violationComment` are
ignored in v1 (verbose); no numeric score, no "critical" flag (no reliable signal).

**Tiered graceful degradation** (the key robustness property, extends the attempt→
fallback above): a confident match is never thrown away. If `getInspectionRecordList`
fails → placard-only (no date; `violationsUnknown`). If `getViolationRecordList`
fails, or the open-violation count says >0 but nothing renders → placard + date with
`violationsUnknown:true` (never claim "no violations"). Only a failure *before* a
confident match falls all the way to link-out. The violation call is gated on
`visitOpenViolations > 0`, so clean inspections skip the 3rd request.

Cost: up to 4 sequential requests per tap (HTML + 3 Apex). Still tap-only; the
ToS caution is unchanged. Chrome writes a generated `_metadata/` folder into the
unpacked extension dir when it loads the DNR ruleset — excluded from `npm run package`
(and should be git-ignored in Phase 4).
