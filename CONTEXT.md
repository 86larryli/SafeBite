# SafeBite

The domain glossary for a browser extension that, when you're viewing a
restaurant on Google Maps, shows its **health inspection result**. Sibling to
CheapBite (which finds the cheapest ordering channel). This file is a glossary
only — no implementation details.

## Language

**Placard**:
The California public-health inspection *result*, expressed as the statewide
placard: **Pass** (green), **Conditional Pass** (yellow), or **Closed** (red).
The one signal every supported jurisdiction issues, so it is SafeBite's
universal headline.
_Avoid_: Grade, rating, status (overloaded)

**Score**:
An optional numeric compliance grade (0–100) issued by *some* jurisdictions
(Santa Clara County) on top of the Placard. Not universal — San Francisco and
San Mateo County issue no number. Shown only where the Source actually provides
it, and **never fabricated** or estimated.
_Avoid_: Rating, grade (ambiguous with Placard)

**Inspection**:
A single dated visit by a county health inspector, producing a Placard (and a
Score where the jurisdiction issues one) plus any Violations. A restaurant has a
history of Inspections; SafeBite headlines the most recent.
_Avoid_: Visit, report, audit

**Violation**:
A specific coded finding recorded on an Inspection (e.g. improper holding
temperature), sometimes flagged **critical/major**. Where a Source exposes
Violations as structured data (SF, Santa Clara) SafeBite can list them; where it
is only narrative (San Mateo) SafeBite links out instead.
_Avoid_: Infraction, issue

**Inspection Record**:
The normalized bundle SafeBite displays for one restaurant: the latest Placard,
the Score if any, the inspection date, recent Violations, and a deep link to the
official county record. The output of a Lookup.
_Avoid_: Result, data, profile

**Jurisdiction**:
The county health authority with inspection authority over a restaurant — in
scope: **San Francisco**, **Santa Clara County** (San Jose), **San Mateo
County**. Each restaurant belongs to exactly one Jurisdiction, and each
Jurisdiction is served by exactly one Source.
_Avoid_: County (sometimes; SF is a city-county), region, area

**Source**:
A per-Jurisdiction reader that, given a Restaurant Identity, returns its
Inspection Record. The unit of work and of fragility (the analog of CheapBite's
Adapter). Two kinds: an **API Source** queries the jurisdiction's open-data JSON
API (SF, Santa Clara); a **Scrape Source** drives the jurisdiction's lookup
portal live in the browser (San Mateo). Adding a jurisdiction means adding a
Source, not changing the core.
_Avoid_: Provider, adapter (CheapBite's term), backend, feed

**Restaurant Identity**:
The signals SafeBite reads from the Google Maps place to find the right record —
business **name**, **address** (incl. ZIP), and **lat/lng** where available. The
input to Routing and Matching.
_Avoid_: Place, listing, business (alone)

**Routing**:
Determining a restaurant's Jurisdiction (and therefore its Source) from its
Restaurant Identity — primarily the address ZIP/city. A restaurant outside every
supported Jurisdiction is **unsupported**, and told so honestly.
_Avoid_: Dispatch, lookup (reserved below), geocoding

**Match**:
The confident link between the Google Maps restaurant and a specific facility in
a Source. **Strict**: established only when identity signals agree; never
guessed. No confident Match ⇒ SafeBite shows "no verified record," never a
possibly-wrong Placard.
_Avoid_: Mapping, pairing, best guess

**Lookup**:
The whole act of turning a viewed restaurant into a displayed Inspection Record:
Route → query/scrape the Source → Match → normalize, returning a status
(`ok` / `not-found` / `unsupported` / `error`) so an unreadable case is flagged,
never faked. The analog of CheapBite's Gather.
_Avoid_: Fetch, scrape, query (these are steps within a Lookup)
