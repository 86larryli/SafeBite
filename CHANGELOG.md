# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-07-03

Initial public release.

### Added
- Show a restaurant's health-inspection result on its Google Maps listing:
  detect the place, route it to the county that inspects it, look up the facility,
  and render an inline card with the **placard** (Pass / Conditional Pass /
  Closed), the inspection date, the latest inspection's violations, and a list of
  past inspection results.
- **County Sources:**
  - **San Francisco** — DataSF open data (placard-only; SF discontinued numeric
    scores in 2020).
  - **Santa Clara County** — county open data with a numeric score (0–100).
  - **San Mateo County** — the MyEHS portal, **tap-to-load**: it attempts a live
    lookup and falls back to a deep link on any failure.
- **Strict, never-guess matching:** geo-primary with a name/address tiebreak
  (`matchFacility`), and a no-coordinates name+address matcher
  (`matchByNameAddress`) for San Mateo; no confident match ⇒ "no verified record"
  with a link out, never a wrong result.
- Placard-first display that **never fabricates a numeric score**.
- Deterministic Playwright test suite over captured fixtures, plus live
  end-to-end smoke tests.

[Unreleased]: https://github.com/86larryli/SafeBite/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/86larryli/SafeBite/releases/tag/v0.1.0
