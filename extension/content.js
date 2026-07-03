// content.js — SafeBite on the Google Maps place page.
//
// Detects a restaurant listing (reusing CheapBite's steady-poll approach, since
// Maps is an SPA whose churn starves MutationObservers), reads the Restaurant
// Identity, and renders the health-inspection card. The actual Lookup (route →
// query/scrape the county Source → strict Match) runs in the service worker and
// is wired in a later step; for now the card renders from a placeholder record
// so we can verify injection + SPA survival + the UI.
"use strict";

(function () {
  var CARD_ID = "safebite-card";
  var ID = window.SafeBiteIdentity;

  function removeCard() {
    var el = document.getElementById(CARD_ID);
    if (el) el.remove();
  }

  var PLACARD = {
    pass: { cls: "safebite-pass", label: "Pass" },
    conditional: { cls: "safebite-conditional", label: "Conditional Pass" },
    closed: { cls: "safebite-closed", label: "Closed" },
    unknown: { cls: "safebite-unknown", label: "Result unavailable" }
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function shell() {
    removeCard();
    var card = el("div");
    card.id = CARD_ID;
    var header = el("div", "safebite-header");
    header.appendChild(el("span", "safebite-title", "SafeBite"));
    var close = el("button", "safebite-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", removeCard);
    header.appendChild(close);
    card.appendChild(header);
    var body = el("div", "safebite-body");
    card.appendChild(body);
    document.body.appendChild(card);
    return body;
  }

  function renderLoading() {
    var body = shell();
    body.appendChild(el("div", "safebite-note", "Checking health inspection…"));
  }

  // record: { status, placard, score, dateDisplay, violations[], history[], deepLink, jurisdiction }
  // onTap (optional) is invoked when the user taps a "needs-tap" Source's button.
  function renderRecord(record, onTap) {
    var body = shell();

    if (record.status === "unsupported") {
      body.appendChild(el("div", "safebite-note",
        "Health inspections aren't covered in this area yet."));
      return;
    }
    if (record.status === "needs-tap") {
      body.appendChild(el("div", "safebite-note",
        (record.jurisdiction || "This county") + " keeps inspections on its own portal. " +
        "We can try to fetch the latest result."));
      var tap = el("button", "safebite-load",
        "Check " + (record.jurisdiction || "county") + " inspection →");
      tap.type = "button";
      tap.addEventListener("click", function () { if (onTap) onTap(); });
      body.appendChild(tap);
      return;
    }
    if (record.status === "link-out") {
      body.appendChild(el("div", "safebite-note",
        record.note || ((record.jurisdiction || "This county") + " posts inspection results on its own portal.")));
      if (record.deepLink) body.appendChild(link(record.deepLink, "Look up on the county portal →"));
      return;
    }
    if (record.status === "not-found") {
      body.appendChild(el("div", "safebite-note",
        "No verified inspection record found for this restaurant."));
      if (record.deepLink) body.appendChild(link(record.deepLink, "Search the county lookup →"));
      return;
    }
    if (record.status === "error") {
      body.appendChild(el("div", "safebite-note",
        "Couldn't read the inspection record right now."));
      return;
    }

    // status === "ok"
    var p = PLACARD[record.placard] || PLACARD.unknown;
    var row = el("div");
    var chip = el("span", "safebite-placard " + p.cls, p.label);
    row.appendChild(chip);
    if (record.score != null) row.appendChild(el("span", "safebite-score", "Score " + record.score + "/100"));
    body.appendChild(row);

    var meta = record.jurisdiction || "";
    if (record.dateDisplay) meta += (meta ? " · " : "") + "as of " + record.dateDisplay;
    if (meta) body.appendChild(el("div", "safebite-meta", meta));

    if (record.violations && record.violations.length) {
      var det = el("details", "safebite-violations");
      det.appendChild(el("summary", null, "Recent violations (" + record.violations.length + ")"));
      var ul = el("ul");
      record.violations.forEach(function (v) {
        var li = el("li", v.critical ? "critical" : null,
          (v.code ? v.code + " — " : "") + (v.description || ""));
        ul.appendChild(li);
      });
      det.appendChild(ul);
      body.appendChild(det);
    } else if (record.placard === "pass" && !record.violationsUnknown) {
      body.appendChild(el("div", "safebite-meta", "No violations on the latest inspection."));
    }

    // Past inspections (results only; violations are latest-only above).
    if (record.history && record.history.length) {
      body.appendChild(el("div", "safebite-history-title", "Past inspections"));
      var hul = el("ul", "safebite-history");
      record.history.forEach(function (h) {
        var hp = PLACARD[h.placard] || PLACARD.unknown;
        var txt = hp.label +
          (h.dateDisplay ? " · " + h.dateDisplay : "") +
          (h.score != null ? " · " + h.score + "/100" : "");
        hul.appendChild(el("li", "safebite-hist safebite-hist-" + (h.placard || "unknown"), txt));
      });
      body.appendChild(hul);
    }

    if (record.deepLink) body.appendChild(link(record.deepLink, "View full record →"));
  }

  function link(href, text) {
    var a = el("a", "safebite-link", text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  }

  // ---- Detection + SPA navigation ----
  // Maps is an SPA whose constant DOM churn can starve a MutationObserver, so we
  // poll. We run the lookup exactly once per place, keyed by a STABLE placeKey
  // (not location.href, which Maps rewrites repeatedly after a click — that churn
  // was causing a Checking→result→Checking flash). The card is cleared only when
  // the /maps/place/<name> path actually changes (navigating to another place).
  var handledKey = null;
  var lastPlacePath = null;

  function placePath() {
    var m = location.pathname.match(/\/maps\/place\/[^/]+/);
    return m ? m[0] : null;
  }

  // Run the lookup and render the result. `force` re-requests a tap-to-load Source
  // (San Mateo) after the user taps its button. Every render is guarded by the
  // place `key` so a stale response/tap can't clobber a newer place's card.
  function runLookup(identity, key, force) {
    renderLoading();
    chrome.runtime.sendMessage({ type: "LOOKUP", identity: identity, force: force }, function (record) {
      if (handledKey !== key) return; // a newer place/lookup took over
      var rec = (chrome.runtime.lastError || !record) ? { status: "error" } : record;
      renderRecord(rec, function () {
        if (handledKey !== key) return; // ignore a tap after navigating away
        runLookup(identity, key, true);
      });
    });
  }

  function tick() {
    var path = placePath();
    if (path !== lastPlacePath) { // navigated to a different place, or away
      lastPlacePath = path;
      handledKey = null;
      removeCard();
    }
    if (!path) return; // not on a place listing

    var key = ID.placeKey(location.href);
    if (!key || key === handledKey) return; // not settled yet, or already handled
    var identity = ID.readIdentity(document, location.href);
    if (!identity) return;
    handledKey = key;

    runLookup(identity, key, false);
  }

  window.addEventListener("popstate", tick);
  window.addEventListener("hashchange", tick);
  setInterval(tick, 700);
  tick();
})();
