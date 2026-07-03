# ADR-0003: Per-jurisdiction Sources, in two kinds (API and Scrape)

Status: Accepted (2026-07-02)

## Context
The three in-scope jurisdictions publish inspection data in fundamentally
different ways: SF and Santa Clara offer structured open-data JSON APIs;
San Mateo County has no live API at all — current data lives only behind a
Salesforce SPA lookup. A single uniform ingestion path cannot serve all three.

## Decision
Model each jurisdiction as a pluggable **Source** behind one contract (given a
Restaurant Identity, return a normalized Inspection Record + status). Sources
come in two kinds: **API Source** (Socrata JSON query — SF, Santa Clara) and
**Scrape Source** (drive the portal SPA — San Mateo). The core (Routing,
Matching, rendering) is source-agnostic; adding a jurisdiction means adding a
Source. This mirrors CheapBite's per-Adapter architecture.

## Consequences
- Heterogeneous jurisdictions are isolated behind one seam; the fragile ones
  (scrapers) can't destabilize the core or the API sources.
- Each Source normalizes its native shape into the common Inspection Record
  (Placard always; Score/Violations where available), so the UI stays uniform.
- Two code paths to maintain (JSON parsing vs. SPA scraping) with different
  reliability profiles — reflected in interaction (ADR-0007) and testing
  (fixture JSON vs. fixture HTML).
