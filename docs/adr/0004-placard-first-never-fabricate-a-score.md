# ADR-0004: Placard-first; never fabricate a numeric score

Status: Accepted (2026-07-02)

## Context
Users associate "restaurant health score" with a number or letter grade. But of
the in-scope jurisdictions only Santa Clara issues a numeric 0–100 score; SF
*discontinued* its numeric score in 2020, and San Mateo never had one — both now
issue only the California placard (Pass / Conditional Pass / Closed). Some
aggregators (Yelp/Hazel) paper over this by *estimating* a 100-point score for
placard-only areas.

## Decision
The **Placard** is SafeBite's universal headline in every jurisdiction. The
numeric **Score** is shown only where the Source genuinely issues one (Santa
Clara). SafeBite never estimates, normalizes, or fabricates a number where the
jurisdiction doesn't publish one.

## Consequences
- Honest and consistent with the strict-matching posture (ADR-0005): we never
  put a made-up number on a real business.
- Sets user expectations against the common "give me a 94" mental model — the
  UI must make Pass/Conditional/Closed legible and meaningful on its own
  (color, label, plain-English explanation).
- Cross-jurisdiction comparison is qualitative (placard + violations), not a
  single sortable number. Accepted as the price of not lying.
