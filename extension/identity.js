// identity.js — read the Restaurant Identity from a Google Maps place page.
//
// DOM-pure helpers (take a document + href) so they can be unit-tested against a
// saved fixture, like CheapBite's discovery.js. Loaded before content.js in the
// same content-script scope; exposes window.SafeBiteIdentity.
//
// Signals (verified live — see docs/santaclara-source-notes.md):
//   name    — the place <h1>
//   address — [data-item-id="address"] (text / "Address: …" aria-label)
//   lat/lng — from the URL: place coords !3d<lat>!4d<lng>, else map center @lat,lng
"use strict";

(function (global) {
  function isRestaurantPlace(loc) {
    return (loc || location).pathname.indexOf("/maps/place/") !== -1;
  }

  // Prefer the place pin coords (!3d!4d); fall back to the map center (@lat,lng).
  function parseLatLng(href) {
    var m = href.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (!m) m = href.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    return m ? { lat: parseFloat(m[1]), lng: parseFloat(m[2]) } : null;
  }

  // A STABLE identifier for the place, used to run the lookup exactly once per
  // restaurant. Maps rewrites the URL after a click (animating @center/zoom, then
  // appending the /data= block), so keying on href causes repeated re-lookups.
  // The place's own coords (!3d!4d), Google feature-id (!1s), and name segment do
  // NOT change during that churn. Returns null until the place has settled (its
  // coords are present) — which also means our geo lookup uses the real place
  // location, not the animating map center.
  function placeKey(href) {
    href = href || location.href;
    var coords = href.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (!coords) return null; // not settled yet
    var ftid = (href.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || [])[1] || "";
    var name = (href.match(/\/maps\/place\/([^/@]+)/) || [])[1] || "";
    return ftid + "|" + name + "|" + coords[1] + "," + coords[2];
  }

  // "2301 Stevens Creek Blvd, San Jose, CA 95128" → { address, city, state, zip }
  function parseAddress(str) {
    str = (str || "").replace(/^Address:\s*/i, "").replace(/\s+/g, " ").trim();
    if (!str) return null;
    var zip = (str.match(/\b(\d{5})(?:-\d{4})?\b/) || [])[1] || null;
    var state = (str.match(/\b([A-Z]{2})\b(?=\s*\d{5})/) || [])[1] || null;
    // City is the comma-segment before the "STATE ZIP" tail.
    var parts = str.split(",").map(function (s) { return s.trim(); });
    var city = null;
    for (var i = 0; i < parts.length; i++) {
      if (/[A-Z]{2}\s*\d{5}/.test(parts[i]) && i > 0) { city = parts[i - 1]; break; }
    }
    return { full: str, address: parts[0] || null, city: city, state: state, zip: zip };
  }

  function readName(doc) {
    var h1 = doc.querySelector("h1");
    return h1 ? h1.textContent.replace(/\s+/g, " ").trim() : null;
  }

  function readAddress(doc) {
    var el = doc.querySelector('[data-item-id="address"]');
    var raw = el ? (el.getAttribute("aria-label") || el.textContent) : null;
    return parseAddress(raw);
  }

  // Full Restaurant Identity, or null if this isn't a resolved place page yet.
  function readIdentity(doc, href) {
    doc = doc || document;
    href = href || location.href;
    if (!isRestaurantPlace({ pathname: new URL(href).pathname })) return null;
    var name = readName(doc);
    var addr = readAddress(doc);
    var geo = parseLatLng(href);
    if (!name) return null; // page not settled
    return {
      name: name,
      address: addr ? addr.full : null,
      city: addr ? addr.city : null,
      state: addr ? addr.state : null,
      zip: addr ? addr.zip : null,
      lat: geo ? geo.lat : null,
      lng: geo ? geo.lng : null
    };
  }

  global.SafeBiteIdentity = {
    isRestaurantPlace: isRestaurantPlace,
    parseLatLng: parseLatLng,
    parseAddress: parseAddress,
    placeKey: placeKey,
    readIdentity: readIdentity
  };
})(typeof window !== "undefined" ? window : this);
