// routing.js — map a Restaurant Identity to its county Jurisdiction.
//
// Health inspections are county-jurisdiction, so each restaurant belongs to
// exactly one. Google Maps reliably gives the city, which maps cleanly to a
// county (each incorporated city sits in one county), so we route city-first and
// fall back to ZIP for the unambiguous cases. Small static config (ADR-0002);
// the analog of CheapBite's families.js. Runs in the service worker.
//
// Returns a jurisdiction KEY; whether that jurisdiction has a working Source is a
// separate concern (the source registry) — so SF/San Mateo route correctly even
// before their Sources exist.
"use strict";

(function (global) {
  var JURISDICTIONS = {
    sf: "San Francisco",
    santaclara: "Santa Clara County",
    sanmateo: "San Mateo County"
  };

  // Normalized city name → jurisdiction key.
  var CITY_TO_JURISDICTION = {
    // San Francisco (city = county)
    "san francisco": "sf",
    // Santa Clara County
    "san jose": "santaclara", "santa clara": "santaclara", "sunnyvale": "santaclara",
    "mountain view": "santaclara", "cupertino": "santaclara", "milpitas": "santaclara",
    "palo alto": "santaclara", "campbell": "santaclara", "los gatos": "santaclara",
    "saratoga": "santaclara", "los altos": "santaclara", "los altos hills": "santaclara",
    "morgan hill": "santaclara", "gilroy": "santaclara", "monte sereno": "santaclara",
    "stanford": "santaclara", "alviso": "santaclara",
    // San Mateo County
    "san mateo": "sanmateo", "redwood city": "sanmateo", "daly city": "sanmateo",
    "south san francisco": "sanmateo", "san bruno": "sanmateo", "pacifica": "sanmateo",
    "millbrae": "sanmateo", "burlingame": "sanmateo", "foster city": "sanmateo",
    "san carlos": "sanmateo", "belmont": "sanmateo", "menlo park": "sanmateo",
    "east palo alto": "sanmateo", "half moon bay": "sanmateo", "brisbane": "sanmateo",
    "colma": "sanmateo", "atherton": "sanmateo", "woodside": "sanmateo",
    "portola valley": "sanmateo", "hillsborough": "sanmateo", "montara": "sanmateo",
    "moss beach": "sanmateo", "el granada": "sanmateo", "pescadero": "sanmateo",
    "la honda": "sanmateo"
  };

  function normalizeCity(city) {
    return (city || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function routeByCity(city) {
    return CITY_TO_JURISDICTION[normalizeCity(city)] || null;
  }

  // ZIP fallback for the two unambiguous ranges only. 94xxx is shared across SF,
  // San Mateo, and north Santa Clara, so we never guess a county from it — city
  // handles those.
  function routeByZip(zip) {
    var z = parseInt(String(zip || "").slice(0, 5), 10);
    if (!z) return null;
    if (z >= 94100 && z <= 94188) return "sf";
    if (z >= 95001 && z <= 95196) return "santaclara";
    return null;
  }

  // identity → { key, label } | null (null = unsupported area).
  function route(identity) {
    identity = identity || {};
    var key = routeByCity(identity.city) || routeByZip(identity.zip);
    return key ? { key: key, label: JURISDICTIONS[key] } : null;
  }

  global.SafeBiteRouting = {
    JURISDICTIONS: JURISDICTIONS,
    normalizeCity: normalizeCity,
    routeByCity: routeByCity,
    routeByZip: routeByZip,
    route: route
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
