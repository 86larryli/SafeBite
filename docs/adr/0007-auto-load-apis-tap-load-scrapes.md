# ADR-0007: Auto-load for API Sources, tap-to-load for Scrape Sources

Status: Accepted (2026-07-02)

## Context
CheapBite made its comparison strictly user-initiated (its ADR-0015) because a
gather was slow and intrusive. SafeBite is different: a Placard is a passive,
glanceable safety signal, and for the API Sources (SF, Santa Clara) a Lookup is
a single instant JSON query — so auto-showing it is the whole value. But the
San Mateo Scrape Source is slow, fragile, and rate-limit-sensitive; auto-firing
it on every place view is wasteful and breakage-prone.

## Decision
Split interaction by Source kind. On **API Source** restaurants, auto-run the
Lookup and render the card inline as soon as a supported place page is detected.
On **Scrape Source** restaurants, show a compact "Check health inspection"
affordance that runs the Lookup only on tap.

## Consequences
- Best-possible UX where data is cheap (most restaurants), without firing the
  expensive scrape unbidden.
- The UX differs by county — a restaurant in SF shows its Placard automatically
  while one in San Mateo needs a tap. Accepted; the affordance makes the extra
  step clear, and it protects both the user and the county portal.
- Reversible per Source: if San Mateo scraping ever becomes cheap/reliable, flip
  it to auto with a one-line change.

## Note (2026-07-03) — reactivated

Briefly moot when San Mateo shipped as a plain deep-link (ADR-0006 revision
2026-07-02: no scrape Source existed). The 2026-07-03 revision of ADR-0006 makes
San Mateo a real attempt-Aura-then-fallback Source, so this decision is live
again: San Mateo is the one `tapToLoad:true` Source. Implemented as
`source.tapToLoad` in `background.js` (returns `status:"needs-tap"` on the first
pass) and a `needs-tap` card state in `content.js` whose button re-requests the
lookup with `force:true`.
