// sources/sanmateo.js — San Mateo County: attempt Aura lookup, fall back to deep-link.
//
// San Mateo has no open API for current inspections; the data lives behind the
// MyEHS Salesforce Experience Cloud portal (smcehs.my.site.com), whose LWC search
// form ignores injected (untrusted) events. The only headless path is replicating
// the site's guest Aura Apex endpoint. That's brittle by nature (a release-
// versioned `fwuid`, hard-coded Apex classname/methods), so this Source FAILS SOFT
// in tiers — it never shows a wrong/guessed value (ADR-0005):
//   • no fwuid / no facility / no confident match  → deep-link (link-out).
//   • matched, but the inspection call fails        → placard-only.
//   • placard+date, but the violation call fails    → placard + date (violations unknown).
//
// Because the endpoint is fragile and its ToS is gray, the lookup is TAP-TO-LOAD
// (ADR-0007): it only runs when the user taps, which bounds request volume.
//
// Verified live (2026-07-03) — a three-call guest chain (all aura.token "null",
// classname smcehs_InspectionReportSearchHandler):
//   1. getBlaRecordList({fN,fS,fC,bN,vR}) → [{facilityName, facilityAddress,
//      name(BLA#), recordId, visitResult, status, type}].
//   2. getInspectionRecordList({blaId: recordId}) → per-visit [{visitName,
//      visitEndDateTime, visitResult, visitId, visitOpenViolations, visitComment}].
//   3. getViolationRecordList({visitRecId: visitId}) → per-violation
//      [{violationRegCodeCitation, violationComment, violationComplianceDueDate, ...}].
// No numeric score (like SF). Per-facility detail: /s/inspection-additional-details?applicationId=<recordId>.
"use strict";

(function (global) {
  var LABEL = "San Mateo County";
  var BASE = "https://smcehs.my.site.com";
  var SEARCH_URL = BASE + "/s/inspection-report-search?language=en_US";
  var SEARCH_PAGE_URI = "/s/inspection-report-search?language=en_US";
  var AURA_URL = BASE + "/s/sfsites/aura?r=1&aura.ApexAction.execute=1";
  var APEX_CLASS = "smcehs_InspectionReportSearchHandler";
  var MAX_HISTORY = 5; // past inspections listed under the latest result

  // visitResult → placard. San Mateo issues no numeric score.
  function placardFromVisitResult(vr) {
    var s = (vr || "").trim().toLowerCase();
    if (!s) return "unknown";
    if (s.indexOf("conditional") !== -1) return "conditional";
    if (s.indexOf("clos") !== -1) return "closed"; // "Closed" / "Closure"
    if (s.indexOf("pass") !== -1) return "pass";
    return "unknown";
  }

  // Reduce the Maps name to a short, high-recall query token (the server matches
  // fN loosely; the client-side match is the real gate). First "significant" word.
  function searchFN(name) {
    var n = (name || "").toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/^\s*the\s+/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!n) return "";
    var words = n.split(" ");
    for (var i = 0; i < words.length; i++) {
      if (words[i].length >= 3) return words[i];
    }
    return words[0];
  }

  // Parse any Aura ApexAction response → the returnValue array. Aura sometimes
  // prefixes the JSON with `while(1);`; strip it. [] on any error / non-SUCCESS.
  function parseReturn(responseText) {
    try {
      var text = String(responseText || "").replace(/^\s*while\s*\(1\);?/, "");
      var data = JSON.parse(text);
      var action = data && data.actions && data.actions[0];
      if (!action || action.state !== "SUCCESS") return [];
      var rv = action.returnValue && action.returnValue.returnValue;
      return Array.isArray(rv) ? rv : [];
    } catch (e) {
      return [];
    }
  }

  // Scrape the release-versioned framework id + app descriptor from the raw page
  // HTML (they rotate, so this must be read fresh per lookup). null if not found.
  function extractContext(html) {
    var fwuid = (String(html || "").match(/"fwuid":"([^"]+)"/) || [])[1];
    var appId = (String(html || "").match(/"APPLICATION@markup:\/\/siteforce:communityApp":"([^"]+)"/) || [])[1];
    return (fwuid && appId) ? { fwuid: fwuid, appId: appId } : null;
  }

  function detailPageUri(recordId) {
    return "/s/inspection-additional-details?applicationId=" +
      encodeURIComponent(recordId) + "&language=en_US";
  }
  function detailUrl(recordId) { return BASE + detailPageUri(recordId); }

  // "2025-05-07" → { iso, display:"May 7, 2025" } (parsed from parts to dodge TZ shifts).
  function formatDate(isoStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoStr || ""));
    if (!m) return { iso: null, display: null };
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return {
      iso: m[1] + "-" + m[2] + "-" + m[3],
      display: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    };
  }

  function todayIso() { return new Date().toISOString().slice(0, 10); }

  // Visits with a non-future date, newest-first (defensive future-date guard, like sf.js).
  function sortedVisits(visits) {
    if (!Array.isArray(visits) || !visits.length) return [];
    var today = todayIso();
    return visits.filter(function (v) {
      return String((v && v.visitEndDateTime) || "").slice(0, 10) <= today;
    }).sort(function (a, b) {
      return String(b.visitEndDateTime).localeCompare(String(a.visitEndDateTime));
    });
  }

  // The most recent past visit, or null.
  function latestVisit(visits) {
    var s = sortedVisits(visits);
    return s.length ? s[0] : null;
  }

  // One prior visit → a compact history entry (placard + date; no score).
  function historyEntry(visit) {
    var date = formatDate(visit && visit.visitEndDateTime);
    return {
      placard: placardFromVisitResult(visit && visit.visitResult),
      dateIso: date.iso,
      dateDisplay: date.display,
      score: null
    };
  }

  // Violation rows → card violations. We show the health-code citation as the line
  // (concise, like SF); no reliable "critical" signal, so critical:false.
  function parseViolations(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (v) {
      return { code: null, description: String((v && v.violationRegCodeCitation) || "").trim(), critical: false };
    }).filter(function (v) { return v.description; });
  }

  // Pure: (matched facility, latest visit | null, violations, violationsUnknown) →
  // Inspection Record. Placard from the latest visit (fall back to the search
  // summary); date from the latest visit; no numeric score.
  function buildRecord(facility, latest, violations, violationsUnknown, history) {
    var date = formatDate(latest && latest.visitEndDateTime);
    return {
      status: "ok",
      jurisdiction: LABEL,
      businessId: facility.name, // the BLA number, e.g. "BLA-0000016378"
      placard: placardFromVisitResult((latest && latest.visitResult) || facility.visitResult),
      score: null,
      dateIso: date.iso,
      dateDisplay: date.display,
      violations: violations || [],
      violationsUnknown: !!violationsUnknown, // true ⇒ don't claim "no violations"
      history: history || [],
      deepLink: facility.recordId ? detailUrl(facility.recordId) : SEARCH_URL
    };
  }

  // The graceful fallback: hand off to the county's own search portal.
  function linkOut() {
    return {
      status: "link-out",
      jurisdiction: LABEL,
      deepLink: SEARCH_URL,
      note: "San Mateo County posts inspection results on its own portal."
    };
  }

  function buildBody(ctx, method, params, pageURI) {
    var message = {
      actions: [{
        id: "1;a",
        descriptor: "aura://ApexActionController/ACTION$execute",
        callingDescriptor: "UNKNOWN",
        params: {
          namespace: "", classname: APEX_CLASS, method: method, params: params,
          cacheable: false, isContinuation: false
        }
      }]
    };
    var auraContext = {
      mode: "PROD",
      fwuid: ctx.fwuid,
      app: "siteforce:communityApp",
      loaded: { "APPLICATION@markup://siteforce:communityApp": ctx.appId }
    };
    return new URLSearchParams({
      message: JSON.stringify(message),
      "aura.context": JSON.stringify(auraContext),
      "aura.pageURI": pageURI,
      "aura.token": "null"
    }).toString();
  }

  // POST one Apex method → its returnValue array. Throws on HTTP/network error so
  // callers can tier their fallback; returns [] on a non-SUCCESS Aura state.
  // The Aura endpoint enforces its own CORS allowlist and rejects the SW's
  // chrome-extension:// Origin (401); a declarativeNetRequest rule (rules.json)
  // rewrites Origin/Referer to the site so the guest request is accepted.
  async function callApex(ctx, method, params, pageURI) {
    var resp = await fetch(AURA_URL, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: buildBody(ctx, method, params, pageURI)
    });
    if (!resp.ok) throw new Error("aura http " + resp.status);
    return parseReturn(await resp.text());
  }

  // Attempt the live Aura chain; fall back in tiers (see file header).
  async function lookup(identity) {
    try {
      var html = await fetch(SEARCH_URL, { credentials: "omit" }).then(function (r) { return r.text(); });
      var ctx = extractContext(html);
      if (!ctx) return linkOut();

      var fN = searchFN(identity && identity.name);
      if (!fN) return linkOut();

      var facilities = await callApex(ctx, "getBlaRecordList",
        { fN: fN, fS: "", fC: (identity && identity.city) || "", bN: "", vR: "" }, SEARCH_PAGE_URI);
      if (!facilities.length) return linkOut();

      var m = global.SafeBiteMatch.matchByNameAddress(
        identity, facilities,
        function (c) { return c.facilityName; },
        function (c) { return c.facilityAddress; });
      if (!m) return linkOut();
      var facility = m.facility;

      // Confident match. Enrich with the latest inspection's date + violations;
      // from here we degrade to placard-only rather than link-out.
      try {
        var visits = await callApex(ctx, "getInspectionRecordList",
          { blaId: facility.recordId }, detailPageUri(facility.recordId));
        var sorted = sortedVisits(visits);
        var latest = sorted.length ? sorted[0] : null;
        var history = sorted.slice(1, 1 + MAX_HISTORY).map(historyEntry);
        var violations = [];
        var violationsUnknown = false;

        if (latest && Number(latest.visitOpenViolations) > 0) {
          try {
            var vlist = await callApex(ctx, "getViolationRecordList",
              { visitRecId: latest.visitId }, detailPageUri(facility.recordId));
            violations = parseViolations(vlist);
            // The count says there ARE open violations; if we couldn't render any,
            // don't imply "none" — mark them unknown.
            if (!violations.length) violationsUnknown = true;
          } catch (eViol) {
            violationsUnknown = true;
          }
        }
        return buildRecord(facility, latest, violations, violationsUnknown, history);
      } catch (eInsp) {
        return buildRecord(facility, null, [], true, []); // placard-only
      }
    } catch (e) {
      return linkOut();
    }
  }

  global.SafeBiteSources = global.SafeBiteSources || {};
  global.SafeBiteSources.sanmateo = {
    jurisdiction: "sanmateo", label: LABEL, tapToLoad: true, lookup: lookup,
    // exposed for tests
    placardFromVisitResult: placardFromVisitResult,
    searchFN: searchFN,
    parseReturn: parseReturn,
    extractContext: extractContext,
    detailUrl: detailUrl,
    formatDate: formatDate,
    latestVisit: latestVisit,
    sortedVisits: sortedVisits,
    historyEntry: historyEntry,
    parseViolations: parseViolations,
    buildRecord: buildRecord,
    linkOut: linkOut
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
