// background.js — SafeBite service worker: owns the Lookup.
//
// The content script sends a Restaurant Identity; we route it to its county
// Source, run the Source (a cross-origin fetch here uses host_permissions;
// ADR-0002/0003), and return a normalized Inspection Record. Sources run here,
// off the page, so the fragile network work stays isolated.
"use strict";

importScripts("routing.js", "match.js", "sources/santaclara.js", "sources/sf.js", "sources/sanmateo.js");

// Jurisdiction key → Source. Santa Clara + SF query live APIs; San Mateo attempts
// its Salesforce portal on tap and falls back to a deep-link (ADR-0006/0007).
var SOURCES = {
  santaclara: self.SafeBiteSources && self.SafeBiteSources.santaclara,
  sf: self.SafeBiteSources && self.SafeBiteSources.sf,
  sanmateo: self.SafeBiteSources && self.SafeBiteSources.sanmateo
};

chrome.runtime.onInstalled.addListener(function () {
  console.log("[SafeBite] installed — health-inspection lookups run here.");
});

async function handleLookup(identity, force) {
  if (!identity) return { status: "error" };
  var routed = self.SafeBiteRouting.route(identity);
  if (!routed) return { status: "unsupported" }; // outside the covered counties
  var source = SOURCES[routed.key];
  if (!source) return { status: "unsupported", jurisdiction: routed.label }; // county known, Source not built yet
  // Tap-to-load Sources (San Mateo's fragile/gray portal) don't fire on their own;
  // the first pass returns needs-tap, and the user's tap re-requests with force.
  if (source.tapToLoad && !force) return { status: "needs-tap", jurisdiction: routed.label };
  return await source.lookup(identity);
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.type !== "LOOKUP") return;
  handleLookup(msg.identity, msg.force)
    .then(sendResponse)
    .catch(function (e) { sendResponse({ status: "error", error: String((e && e.message) || e) }); });
  return true; // keep the message channel open for the async response
});
