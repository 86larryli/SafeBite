# ADR-0001: Standalone repo, sibling to CheapBite (not a monorepo or shared core)

Status: Accepted (2026-07-02)

## Context
SafeBite reuses CheapBite's core idea and its most fragile asset — detecting a
restaurant on a Google Maps place page and injecting UI there. Three structures
were considered: (a) a brand-new standalone repo that copies/adapts CheapBite's
Maps-detection; (b) a shared-core monorepo where both extensions consume a
common `maps-detection` package; (c) a second feature inside CheapBite itself.

## Decision
Build SafeBite as its own standalone repo (own manifest, store listing,
permissions, CI/CD), reusing CheapBite's approach by **copying and adapting the
one file that matters** (place detection), not by coupling to it.

## Consequences
- Fastest to ship; zero risk to the just-published CheapBite repo; independent
  release cadence, permissions, and store identity.
- The Google-Maps place-detection logic is duplicated across two repos; when
  Google's DOM drifts, both may need the same fix. Accepted as a small,
  well-understood tax versus the upfront cost and coupling of a monorepo.
- If a third Maps-based extension ever appears, revisit extracting a shared
  `maps-detection` package (reversible — it's a refactor, not a rewrite).
