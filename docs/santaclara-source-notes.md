# Santa Clara Source — implementation notes (from the recon spike, 2026-07-02)

Concrete facts the `santaclara.js` Source and `match.js` implement. Verified live
against `data.sccgov.org` and a real Google Maps place page (Falafel's Drive In).

## Socrata tables & the exact query chain
Origin: `https://data.sccgov.org/resource/` (CORS **open**, `ACAO: *`; and the
extension fetches from the service worker with host_permissions anyway).

1. **BUSINESS** `vuw7-jmjk` — geo candidate query:
   `?$where=within_circle(geo_address, <lat>, <lng>, <meters>)`
   Fields: `business_id` (PR#, stable), `name`, `address`, `city`, `state`,
   `postal_code`, `latitude`, `longitude`, `geo_address` (Point), `phone_number`.
2. **INSPECTIONS** `2u2d-8jej` — `?$where=business_id='<PR#>'&$order=date DESC`
   Fields: `business_id`, **`inpsection_id`** (sic — misspelled), `date`
   (**`YYYYMMDD` string**), `result` (`G`/`Y`/`R`), `score` (**optional**, 0–100
   string), `type`, `inspection_comment` (optional).
3. **VIOLATIONS** `wkaa-4ccv` — `?$where=inspection_id='<id>'`
   Fields: **`inspection_id`** (sic — spelled correctly here), `code` (e.g. K34),
   `description`, `critical` (bool), `violation_comment`.

### Gotchas (each already bit us during recon)
- **Join key is spelled differently across tables:** INSPECTIONS.`inpsection_id`
  === VIOLATIONS.`inspection_id`. Do not assume one spelling.
- **`date` is `YYYYMMDD`** (e.g. `"20260105"`), not ISO. Lexicographic `$order`
  works; parse for display.
- **`score` is optional** — many inspections have only a placard, no number.
  Show the number only when present (consistent with ADR-0004).
- **`result` vocabulary:** `G` (green = Pass), `Y` (yellow = Conditional Pass),
  `R` (red = Closed); ~73 rows blank → treat as Unknown.
- A Socrata SoQL error returns a JSON **object**, not an array — guard with
  `Array.isArray()` and treat non-array as an error status.

Deep link to the official record: `https://eservices.sccgov.org/FacilityInspection/Home/ShowDetail/<business_id>`

## Restaurant Identity from the Google Maps place page
- **name** — `document.querySelector("h1").textContent` (also decodable from the
  `/maps/place/<name>/` URL segment).
- **address (incl. ZIP + city)** — `[data-item-id="address"]` (textContent or the
  `aria-label` "Address: …"). Parse ZIP `\b\d{5}\b`, city from the segment.
- **lat/lng** — from `location.href`: prefer the place coords
  `!3d(<lat>)!4d(<lng>)`, fall back to the map center `@<lat>,<lng>`.

## Matching strategy (geo-primary; NOT CheapBite's 0.85 name gate)
Measured reality at Falafel's: Maps coords vs county coords differ ~10 m; a 25 m
circle uniquely returns FALAFEL'S, 50 m adds Korean Palace (41 m), 100 m adds a
market (67 m). Meanwhile the **names diverge**: Maps "Falafel's Drive In" vs
county "FALAFEL'S" scores only ~0.6 on bigram-dice — so a 0.85 name gate would
wrongly reject the correct record.

Therefore `match.js`:
1. Query BUSINESS within ~100 m of the place coords → candidates (with distance).
2. If the nearest candidate is close (≤ ~30 m) and clearly the nearest (next is
   meaningfully farther) → accept it (geo is decisive; name may differ a lot).
3. Otherwise disambiguate by name similarity (reuse `normalizeName` +
   `diceCoefficient` + `similarity` from CheapBite `compare.js`), requiring the
   best to clear a modest floor **and** beat the runner-up by a margin.
4. Else → `not-found` (strict; never guess — ADR-0005).
Exact thresholds to be tuned against a few more real examples during `match.js`.

## Fixtures captured (`test/fixtures/santaclara/`)
- `business-within-100m-falafel.json` — 3 candidates in 100 m (matching test).
- `inspections-PR0301190.json` — latest 2026-01-05 score 100 `G`; prior score 96.
- `violations-DA0DUXDT5-latest.json` — `[]` (clean latest → no-violations path).
- `violations-DADTU0XIF-prior.json` — 2 minor violations (violations UI path).
