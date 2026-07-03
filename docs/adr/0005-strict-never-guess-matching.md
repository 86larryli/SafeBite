# ADR-0005: Strict, never-guess matching (fail safe to "no verified record")

Status: Accepted (2026-07-02)

## Context
SafeBite must link the Google Maps restaurant to a specific facility in a
Source. A health result is reputational: attaching the *wrong* facility's
Placard to a business could label a clean kitchen as closed-for-hazards, or
vice-versa — an accuracy and defamation risk far graver than CheapBite showing a
slightly-off price. Identity signals are imperfect (name variants, address
formats, chains with many locations) and uneven across Sources (SF/Santa Clara
provide lat/lng; San Mateo does not).

## Decision
Only display an Inspection Record on a **high-confidence Match** (identity
signals — name + address, plus geo where available — agree). On low or no
confidence, show an honest "No verified inspection record found" with a deep link
to the official county lookup. Never show a guessed or best-effort Placard.

## Consequences
- Correctness and trust over coverage: some restaurants will show "not found"
  even when a record probably exists. Accepted deliberately.
- Matching logic (name normalization + fuzzy similarity, geo bounding-box
  filtering, thresholds) can reuse CheapBite's `compare.js` techniques.
- San Mateo, lacking lat/lng, must clear the confidence bar on name + address
  alone — so it will legitimately fall back to "not found" more often.
