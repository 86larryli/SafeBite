// match.js — strictly link a Restaurant Identity to one facility in a Source.
//
// A wrong match is the trust killer (ADR-0005), so this never guesses: it returns
// a facility only on a confident, unambiguous match, else null.
//
// The recon (docs/santaclara-source-notes.md) showed geo is the strong signal
// (Maps vs county coords agree to ~10 m; a tight circle isolates the place) while
// names can diverge badly (Maps "Falafel's Drive In" vs county "FALAFEL'S" ≈ 0.6
// on bigram-dice). So this is GEO-PRIMARY with name as tiebreaker — deliberately
// NOT CheapBite's 0.85 name gate. Name primitives are ported from CheapBite
// compare.js (normalize + bigram-dice + per-script max). Runs in the service worker.
"use strict";

(function (global) {
  // Tunables (metres / similarity). Candidates are pre-filtered by the Source's
  // geo query (~100 m); these decide confidence.
  var NEAR_M = 35;        // "clearly at this spot"
  var SEPARATION_M = 20;  // nearest must beat the runner-up by this to be decisive on geo alone
  var MAX_M = 120;        // ignore anything farther (defensive)
  var NAME_FLOOR = 0.6;   // min name similarity to accept on the name path
  var NAME_MARGIN = 0.15; // best name must beat runner-up by this
  var NAME_ONLY = 0.85;   // high bar when there is no geo at all

  // ---- name similarity (ported from CheapBite compare.js) ----
  function normalizeName(s) {
    s = (s || "");
    if (s.normalize) s = s.normalize("NFKC");
    return s.toLowerCase().replace(/\s+/g, " ").trim();
  }
  function bigrams(s) {
    var out = {};
    for (var i = 0; i < s.length - 1; i++) { var g = s.slice(i, i + 2); out[g] = (out[g] || 0) + 1; }
    return out;
  }
  function diceCoefficient(a, b) {
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    var A = bigrams(a), B = bigrams(b), overlap = 0, total = 0, g;
    for (g in A) total += A[g];
    for (g in B) { total += B[g]; if (A[g]) overlap += Math.min(A[g], B[g]); }
    return (2 * overlap) / total;
  }
  var CJK_RE = /[㐀-䶿一-鿿豈-﫿぀-ヿ가-힣]/;
  function scriptParts(s) {
    var cjk = "", other = "";
    for (var i = 0; i < s.length; i++) { var ch = s.charAt(i); if (CJK_RE.test(ch)) cjk += ch; else other += ch; }
    return { cjk: cjk, latin: other.replace(/\s+/g, " ").trim() };
  }
  function hasLatin(s) { return (s.match(/[a-z]/g) || []).length >= 2; }
  function similarity(a, b) {
    var na = normalizeName(a), nb = normalizeName(b);
    if (na === nb) return 1;
    var best = diceCoefficient(na, nb);
    var pa = scriptParts(na), pb = scriptParts(nb);
    if (pa.cjk && pb.cjk) best = Math.max(best, diceCoefficient(pa.cjk, pb.cjk));
    if (hasLatin(pa.latin) && hasLatin(pb.latin)) best = Math.max(best, diceCoefficient(pa.latin, pb.latin));
    return best;
  }

  // ---- geo ----
  function haversineMeters(lat1, lng1, lat2, lng2) {
    if ([lat1, lng1, lat2, lng2].some(function (v) { return typeof v !== "number" || isNaN(v); })) return null;
    var R = 6371000, tr = function (x) { return x * Math.PI / 180; };
    var dLa = tr(lat2 - lat1), dLo = tr(lng2 - lng1);
    var a = Math.sin(dLa / 2) * Math.sin(dLa / 2) +
            Math.cos(tr(lat1)) * Math.cos(tr(lat2)) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }

  // identity: { name, lat, lng }.  candidates: [{ name, latitude, longitude, ... }].
  // Returns { facility, distance, nameSim, reason } | null. getName(c) lets a
  // Source map its own field to the display name.
  function matchFacility(identity, candidates, getName) {
    if (!candidates || !candidates.length) return null;
    getName = getName || function (c) { return c.name; };
    var haveGeo = typeof identity.lat === "number" && typeof identity.lng === "number";

    var scored = candidates.map(function (c) {
      var clat = parseFloat(c.latitude), clng = parseFloat(c.longitude);
      var dist = haveGeo ? haversineMeters(identity.lat, identity.lng, clat, clng) : null;
      return { facility: c, distance: dist, nameSim: similarity(identity.name, getName(c)) };
    });

    var geoScored = scored.filter(function (s) { return s.distance != null && s.distance <= MAX_M; });

    // Geo path: nearest is close AND clearly nearest → decisive (names may differ).
    if (geoScored.length) {
      geoScored.sort(function (a, b) { return a.distance - b.distance; });
      var near = geoScored[0], next = geoScored[1];
      if (near.distance <= NEAR_M && (!next || (next.distance - near.distance) >= SEPARATION_M)) {
        return { facility: near.facility, distance: near.distance, nameSim: near.nameSim, reason: "geo" };
      }
      // Clustered candidates → disambiguate by name (within the geo set).
      var byName = geoScored.slice().sort(function (a, b) { return b.nameSim - a.nameSim; });
      var top = byName[0], runner = byName[1];
      if (top.nameSim >= NAME_FLOOR && (!runner || (top.nameSim - runner.nameSim) >= NAME_MARGIN)) {
        return { facility: top.facility, distance: top.distance, nameSim: top.nameSim, reason: "geo+name" };
      }
      return null; // too close to call → strict not-found
    }

    // No geo at all (e.g. a Source without coordinates): require a high, clearly-best name.
    var n = scored.slice().sort(function (a, b) { return b.nameSim - a.nameSim; });
    var best = n[0], second = n[1];
    if (best.nameSim >= NAME_ONLY && (!second || (best.nameSim - second.nameSim) >= NAME_MARGIN)) {
      return { facility: best.facility, distance: null, nameSim: best.nameSim, reason: "name-only" };
    }
    return null;
  }

  // ---- name + address (no-geo) ----
  // Leading house number of an address string ("112 S B ST, …" → "112"), or null.
  function streetNumber(addr) {
    var m = String(addr || "").trim().match(/^(\d+)/);
    return m ? m[1] : null;
  }

  // The no-lat/lng analog of matchFacility, for Sources without coordinates (San
  // Mateo). Same strictness (ADR-0005): if we know the identity's street number,
  // the match MUST be on that street; name then confirms + disambiguates. With no
  // street to anchor on, require a high, clearly-best name. Else null.
  // candidates: [{ ... }]; getName/getAddr map a candidate to its name/address.
  function matchByNameAddress(identity, candidates, getName, getAddr) {
    if (!candidates || !candidates.length) return null;
    getName = getName || function (c) { return c.name; };
    getAddr = getAddr || function (c) { return c.address; };

    var scored = candidates.map(function (c) {
      return {
        facility: c,
        nameSim: similarity(identity.name, getName(c)),
        street: streetNumber(getAddr(c))
      };
    });

    var idStreet = streetNumber(identity && identity.address);
    if (idStreet) {
      var onStreet = scored.filter(function (s) { return s.street === idStreet; });
      if (!onStreet.length) return null; // we know the street; nothing there → not our place
      onStreet.sort(function (a, b) { return b.nameSim - a.nameSim; });
      var top = onStreet[0], runner = onStreet[1];
      if (top.nameSim >= NAME_FLOOR && (!runner || (top.nameSim - runner.nameSim) >= NAME_MARGIN)) {
        return { facility: top.facility, distance: null, nameSim: top.nameSim, reason: "name+address" };
      }
      return null; // same street, can't tell them apart → strict not-found
    }

    // No street to anchor on → require a high, clearly-best name.
    var n = scored.slice().sort(function (a, b) { return b.nameSim - a.nameSim; });
    var best = n[0], second = n[1];
    if (best.nameSim >= NAME_ONLY && (!second || (best.nameSim - second.nameSim) >= NAME_MARGIN)) {
      return { facility: best.facility, distance: null, nameSim: best.nameSim, reason: "name-only" };
    }
    return null;
  }

  global.SafeBiteMatch = {
    normalizeName: normalizeName,
    diceCoefficient: diceCoefficient,
    similarity: similarity,
    haversineMeters: haversineMeters,
    matchFacility: matchFacility,
    streetNumber: streetNumber,
    matchByNameAddress: matchByNameAddress
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
