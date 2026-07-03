// sources/santaclara.js — Santa Clara County (San Jose) API Source.
//
// Queries the county's Socrata open-data feed live from the service worker
// (CORS-open; ADR-0002/0003) and normalizes to an Inspection Record. Query chain
// and field gotchas are documented in docs/santaclara-source-notes.md:
//   BUSINESS vuw7-jmjk  — within_circle(geo_address, lat, lng, R) → candidates
//   INSPECTIONS 2u2d-8jej — business_id=… order by `date` (YYYYMMDD) DESC
//       (NB: its inspection key is misspelled `inpsection_id`)
//   VIOLATIONS wkaa-4ccv — inspection_id=…  (correctly spelled here)
// result: G=Pass / Y=Conditional Pass / R=Closed; `score` (0–100) is optional.
"use strict";

(function (global) {
  var BASE = "https://data.sccgov.org/resource/";
  var BUSINESS = "vuw7-jmjk", INSPECTIONS = "2u2d-8jej", VIOLATIONS = "wkaa-4ccv";
  var RADIUS_M = 100;
  var MAX_HISTORY = 5; // past inspections listed under the latest result
  var LABEL = "Santa Clara County";
  var SEARCH_URL = "https://eservices.sccgov.org/facilityinspection";

  function detailUrl(businessId) {
    return "https://eservices.sccgov.org/FacilityInspection/Home/ShowDetail/" + encodeURIComponent(businessId);
  }

  function placardFromResult(result) {
    switch ((result || "").toUpperCase()) {
      case "G": return "pass";
      case "Y": return "conditional";
      case "R": return "closed";
      default: return "unknown";
    }
  }

  // "20260105" → { iso: "2026-01-05", display: "Jan 5, 2026" }
  function formatDate(yyyymmdd) {
    var m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(yyyymmdd || ""));
    if (!m) return { iso: null, display: null };
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return {
      iso: m[1] + "-" + m[2] + "-" + m[3],
      display: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    };
  }

  // One prior inspection row → a compact history entry (placard + date + score).
  function historyEntry(row) {
    var date = formatDate(row.date);
    var hasScore = row.score != null && row.score !== "";
    return {
      placard: placardFromResult(row.result),
      dateIso: date.iso,
      dateDisplay: date.display,
      score: hasScore ? Number(row.score) : null
    };
  }

  // Pure: (business row, latest inspection, violations[], history[]) → Inspection
  // Record. `history` is the past inspections (excludes latest); violations are
  // latest-only.
  function buildRecord(biz, latest, violations, history) {
    var date = formatDate(latest.date);
    var hasScore = latest.score != null && latest.score !== "";
    return {
      status: "ok",
      jurisdiction: LABEL,
      businessId: biz.business_id,
      placard: placardFromResult(latest.result),
      score: hasScore ? Number(latest.score) : null,
      dateIso: date.iso,
      dateDisplay: date.display,
      violations: (violations || []).map(function (v) {
        return { code: v.code || null, description: v.description || "", critical: !!v.critical };
      }),
      history: history || [],
      deepLink: detailUrl(biz.business_id)
    };
  }

  function url(resource, where, extra) {
    var params = new URLSearchParams(Object.assign({ "$where": where }, extra || {}));
    return BASE + resource + ".json?" + params.toString();
  }
  function getJson(u) { return fetch(u).then(function (r) { return r.json(); }); }

  // identity: { name, lat, lng, ... } → Inspection Record (with status).
  async function lookup(identity) {
    var notFound = { status: "not-found", jurisdiction: LABEL, deepLink: SEARCH_URL };
    try {
      if (typeof identity.lat !== "number" || typeof identity.lng !== "number") return notFound;

      var candidates = await getJson(url(BUSINESS,
        "within_circle(geo_address, " + identity.lat + ", " + identity.lng + ", " + RADIUS_M + ")",
        { "$limit": "25" }));
      if (!Array.isArray(candidates)) return { status: "error", jurisdiction: LABEL };

      var m = global.SafeBiteMatch.matchFacility(identity, candidates);
      if (!m) return notFound;
      var biz = m.facility;

      var insp = await getJson(url(INSPECTIONS, "business_id='" + biz.business_id + "'",
        { "$order": "date DESC", "$limit": "6" }));
      if (!Array.isArray(insp) || !insp.length) {
        return { status: "not-found", jurisdiction: LABEL, deepLink: detailUrl(biz.business_id) };
      }
      var latest = insp[0];
      var history = insp.slice(1, 1 + MAX_HISTORY).map(historyEntry);

      var viol = await getJson(url(VIOLATIONS, "inspection_id='" + latest.inpsection_id + "'", { "$limit": "50" }));
      return buildRecord(biz, latest, Array.isArray(viol) ? viol : [], history);
    } catch (e) {
      return { status: "error", jurisdiction: LABEL, error: String((e && e.message) || e) };
    }
  }

  global.SafeBiteSources = global.SafeBiteSources || {};
  global.SafeBiteSources.santaclara = {
    jurisdiction: "santaclara", label: LABEL, lookup: lookup,
    // exposed for tests
    buildRecord: buildRecord, placardFromResult: placardFromResult, formatDate: formatDate,
    historyEntry: historyEntry
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
