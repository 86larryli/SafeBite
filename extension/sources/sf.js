// sources/sf.js — San Francisco API Source (placard-only).
//
// Queries DataSF's Socrata feed live from the service worker (CORS-open,
// PDDL public domain; ADR-0002/0003). SF is a SINGLE table (tvy3-wexg) with one
// row per inspection, and — unlike Santa Clara — issues NO numeric score, only
// the placard (facility_rating_status: Pass / Conditional Pass / Closure). See
// docs/santaclara-source-notes.md for the cross-source picture. SF-specific
// handling:
//   • one row per inspection ⇒ within_circle returns duplicate rows per
//     facility → dedupe by permit_number before matching.
//   • lat/lng is sometimes a shared block centroid ⇒ distinct facilities can
//     collide at identical coords → matchFacility leans on the name tiebreaker.
//   • occasional future-dated data errors ⇒ "latest" ignores dates after today.
//   • violations are a single delimited string (violation_codes), parsed into
//     items on the "<end of description>., <codes>" boundary.
"use strict";

(function (global) {
  var URL_BASE = "https://data.sfgov.org/resource/tvy3-wexg.json?";
  var RADIUS_M = 100;
  var MAX_HISTORY = 5; // past inspections listed under the latest result
  var LABEL = "San Francisco";
  var SEARCH_URL = "https://inspections.myhealthdepartment.com/san-francisco";

  function placardFromStatus(status) {
    switch ((status || "").trim().toLowerCase()) {
      case "pass": return "pass";
      case "conditional pass": return "conditional";
      case "closure": case "closed": return "closed";
      default: return "unknown";
    }
  }

  // ISO "2025-02-18T00:00:00.000" → { iso, display } (parsed from parts to dodge TZ shifts).
  function formatDate(isoStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoStr || ""));
    if (!m) return { iso: null, display: null };
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return {
      iso: m[1] + "-" + m[2] + "-" + m[3],
      display: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    };
  }

  // "codes - desc., codes - desc., …" → [{ code, description, critical }].
  // Violations are separated by "<end of description>., <digits>"; within a unit,
  // the first " - " splits the code list from the description.
  function parseViolations(vcodes) {
    var s = (vcodes || "").trim();
    if (!s) return [];
    return s.split(/(?<=\.),\s*(?=\d)/).map(function (unit) {
      var i = unit.indexOf(" - ");
      if (i === -1) return { code: null, description: unit.trim(), critical: false };
      return { code: unit.slice(0, i).trim(), description: unit.slice(i + 3).trim(), critical: false };
    }).filter(function (v) { return v.description; });
  }

  // Collapse within_circle inspection rows to one representative row per facility.
  function dedupeByPermit(rows) {
    var seen = {}, out = [];
    (rows || []).forEach(function (r) {
      if (r.permit_number && !seen[r.permit_number]) { seen[r.permit_number] = 1; out.push(r); }
    });
    return out;
  }

  // One prior inspection row → a compact history entry (placard + date; no score).
  function historyEntry(row) {
    var date = formatDate(row.inspection_date);
    return {
      placard: placardFromStatus(row.facility_rating_status),
      dateIso: date.iso,
      dateDisplay: date.display,
      score: null
    };
  }

  // Pure: (facility, latest inspection row, history[]) → Inspection Record. SF has
  // no score; `history` is the past inspections (excludes latest).
  function buildRecord(facility, latest, history) {
    var date = formatDate(latest.inspection_date);
    return {
      status: "ok",
      jurisdiction: LABEL,
      businessId: facility.permit_number,
      placard: placardFromStatus(latest.facility_rating_status),
      score: null,
      dateIso: date.iso,
      dateDisplay: date.display,
      violations: parseViolations(latest.violation_codes),
      history: history || [],
      deepLink: SEARCH_URL
    };
  }

  function url(where, extra) {
    return URL_BASE + new URLSearchParams(Object.assign({ "$where": where }, extra || {})).toString();
  }
  function getJson(u) { return fetch(u).then(function (r) { return r.json(); }); }
  function todayIso() { return new Date().toISOString().slice(0, 10); }

  async function lookup(identity) {
    var notFound = { status: "not-found", jurisdiction: LABEL, deepLink: SEARCH_URL };
    try {
      if (typeof identity.lat !== "number" || typeof identity.lng !== "number") return notFound;

      var rows = await getJson(url(
        "within_circle(point, " + identity.lat + ", " + identity.lng + ", " + RADIUS_M + ")",
        { "$limit": "50" }));
      if (!Array.isArray(rows)) return { status: "error", jurisdiction: LABEL };

      var m = global.SafeBiteMatch.matchFacility(identity, dedupeByPermit(rows), function (c) { return c.dba; });
      if (!m) return notFound;
      var facility = m.facility;

      var insp = await getJson(url("permit_number='" + facility.permit_number + "'",
        { "$order": "inspection_date DESC", "$limit": "10" }));
      if (!Array.isArray(insp) || !insp.length) return notFound;

      // Ignore future-dated data errors when choosing the latest inspection.
      var today = todayIso();
      var valid = insp.filter(function (r) { return String(r.inspection_date || "").slice(0, 10) <= today; });
      var latest = valid[0];
      if (!latest) return notFound;
      var history = valid.slice(1, 1 + MAX_HISTORY).map(historyEntry);

      return buildRecord(facility, latest, history);
    } catch (e) {
      return { status: "error", jurisdiction: LABEL, error: String((e && e.message) || e) };
    }
  }

  global.SafeBiteSources = global.SafeBiteSources || {};
  global.SafeBiteSources.sf = {
    jurisdiction: "sf", label: LABEL, lookup: lookup,
    // exposed for tests
    buildRecord: buildRecord, placardFromStatus: placardFromStatus,
    formatDate: formatDate, parseViolations: parseViolations, dedupeByPermit: dedupeByPermit,
    historyEntry: historyEntry
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
