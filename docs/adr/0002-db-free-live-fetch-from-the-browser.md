# ADR-0002: DB-free — fetch inspection data live from the browser (no backend, no bundled dataset)

Status: Accepted (2026-07-02)

## Context
Inspection data could be delivered three ways: a prebuilt index bundled in the
extension and refreshed on a schedule; a backend service the extension calls; or
querying each jurisdiction's public data directly from the user's browser at view
time. Health inspections change only every ~6–12 months, so "freshness" is not
the deciding factor. What is: SF and Santa Clara both expose CORS-enabled,
public-domain **Socrata JSON APIs**, and a Manifest V3 service worker with
`host_permissions` can fetch cross-origin directly — exactly CheapBite's
"read live in the browser, no backend" model.

## Decision
No backend and no bundled inspection dataset. Each Lookup queries (or scrapes)
the jurisdiction's live source directly from the extension's service worker.

## Consequences
- No server to run, no data pipeline to maintain, no stale bundle to ship, and
  minimal redistribution-licensing exposure (we query public APIs, we don't
  ship their data).
- Availability tracks the upstream source: if a county API is down, that
  Lookup fails (flagged, per ADR-0005) rather than falling back to cached data.
- Puts CORS/anti-bot handling on the client. Fine for the JSON APIs; it is the
  central difficulty for the San Mateo Scrape Source (see ADR-0006).
- A small static config (ZIP→jurisdiction routing table) is bundled — that is
  configuration, not a data DB, and does not violate this decision.
