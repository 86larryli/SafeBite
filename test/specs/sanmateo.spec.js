// Deterministic test of extension/sources/sanmateo.js — the Aura source. The live
// fetch path (fwuid scrape + the 3-call Aura chain) is covered by e2e; here we test
// the pure pieces against captured getBlaRecordList / getInspectionRecordList /
// getViolationRecordList responses, plus the fallback shape.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const EXT = path.join(__dirname, "..", "..", "extension");
const SRC = path.join(EXT, "sources", "sanmateo.js");
const MATCH = path.join(EXT, "match.js");
const ROUTING = path.join(EXT, "routing.js");
const FX = path.join(__dirname, "..", "fixtures", "sanmateo");
const BLA = fs.readFileSync(path.join(FX, "getblarecordlist-kajiken.json"), "utf8");
const INSP = fs.readFileSync(path.join(FX, "getinspectionrecordlist-kajiken.json"), "utf8");
const VIOL = fs.readFileSync(path.join(FX, "getviolationrecordlist-kajiken.json"), "utf8");

const load = async (page) => {
  await page.setContent("<body></body>");
  await page.evaluate((s) => window.eval(s), fs.readFileSync(SRC, "utf8"));
};

test.describe("sources/sanmateo.js — Aura source (pure pieces)", () => {
  test("placardFromVisitResult maps the county's visit results", async ({ page }) => {
    await load(page);
    const out = await page.evaluate(() => {
      const f = window.SafeBiteSources.sanmateo.placardFromVisitResult;
      return { pass: f("Pass"), cond: f("Conditional Pass"), closed: f("Closed"), closure: f("Closure"), empty: f(""), weird: f("Xyz") };
    });
    expect(out).toEqual({ pass: "pass", cond: "conditional", closed: "closed", closure: "closed", empty: "unknown", weird: "unknown" });
  });

  test("searchFN reduces a Maps name to a high-recall token", async ({ page }) => {
    await load(page);
    const out = await page.evaluate(() => {
      const f = window.SafeBiteSources.sanmateo.searchFN;
      return { kaji: f("Kajiken"), the: f("The Melt"), punct: f("Tacos El Grullense #3"), empty: f("") };
    });
    expect(out.kaji).toBe("kajiken");
    expect(out.the).toBe("melt");     // leading article stripped
    expect(out.punct).toBe("tacos");  // punctuation stripped, first significant word
    expect(out.empty).toBe("");
  });

  test("parseReturn extracts the returnValue array for each Apex method", async ({ page }) => {
    await load(page);
    const out = await page.evaluate((fx) => {
      const f = window.SafeBiteSources.sanmateo.parseReturn;
      return {
        bla: f(fx.bla).map((r) => r.facilityName),
        insp: f(fx.insp).map((r) => r.visitName),
        viol: f(fx.viol).length
      };
    }, { bla: BLA, insp: INSP, viol: VIOL });
    expect(out.bla).toEqual(["KAJIKEN USA"]);
    expect(out.insp).toEqual(["00400747", "00394059", "00369338"]);
    expect(out.viol).toBe(2);
  });

  test("parseReturn tolerates a while(1); prefix and returns [] on garbage", async ({ page }) => {
    await load(page);
    const out = await page.evaluate(() => {
      const f = window.SafeBiteSources.sanmateo.parseReturn;
      const ok = f('while(1);{"actions":[{"state":"SUCCESS","returnValue":{"returnValue":[{"x":1}]}}]}');
      return {
        prefixed: ok.length,
        error: f('{"actions":[{"state":"ERROR","returnValue":null}]}').length,
        junk: f("not json").length,
        empty: f("").length
      };
    });
    expect(out).toEqual({ prefixed: 1, error: 0, junk: 0, empty: 0 });
  });

  test("latestVisit picks the most recent past visit and skips future dates", async ({ page }) => {
    await load(page);
    const out = await page.evaluate((insp) => {
      const S = window.SafeBiteSources.sanmateo;
      const visits = S.parseReturn(insp).concat([{ visitEndDateTime: "2099-01-01", visitName: "FUTURE", visitResult: "Pass", visitOpenViolations: "0" }]);
      const latest = S.latestVisit(visits);
      return { name: latest.visitName, date: latest.visitEndDateTime, none: S.latestVisit([]) };
    }, INSP);
    expect(out.name).toBe("00400747"); // 2025-05-07, not the 2099 future row
    expect(out.date).toBe("2025-05-07");
    expect(out.none).toBeNull();
  });

  test("parseViolations shows the health-code citation as the line", async ({ page }) => {
    await load(page);
    const out = await page.evaluate((viol) => {
      const vs = window.SafeBiteSources.sanmateo.parseViolations(window.SafeBiteSources.sanmateo.parseReturn(viol));
      return vs;
    }, VIOL);
    expect(out).toHaveLength(2);
    expect(out[0].code).toBeNull();
    expect(out[0].critical).toBe(false);
    expect(out[0].description).toMatch(/Potentially hazardous foods/);
  });

  test("buildRecord → placard from latest visit, date, violations, per-facility deep link", async ({ page }) => {
    await load(page);
    const rec = await page.evaluate(() => {
      const S = window.SafeBiteSources.sanmateo;
      const facility = { facilityName: "KAJIKEN USA", name: "BLA-0000016378", recordId: "0f08y0000000Qi2AAE", visitResult: "Pass" };
      const latest = { visitEndDateTime: "2025-05-07", visitResult: "Pass", visitOpenViolations: "2" };
      const violations = [{ code: null, description: "Citation A", critical: false }, { code: null, description: "Citation B", critical: false }];
      return S.buildRecord(facility, latest, violations, false);
    });
    expect(rec.status).toBe("ok");
    expect(rec.jurisdiction).toBe("San Mateo County");
    expect(rec.placard).toBe("pass");
    expect(rec.score).toBeNull();
    expect(rec.dateDisplay).toBe("May 7, 2025");
    expect(rec.violations).toHaveLength(2);
    expect(rec.violationsUnknown).toBe(false);
    expect(rec.businessId).toBe("BLA-0000016378");
    expect(rec.deepLink).toContain("applicationId=0f08y0000000Qi2AAE");
  });

  test("buildRecord placard-only fallback (no inspection data) has no date and violationsUnknown", async ({ page }) => {
    await load(page);
    const rec = await page.evaluate(() => window.SafeBiteSources.sanmateo.buildRecord(
      { name: "BLA-1", recordId: "abc", visitResult: "Conditional Pass" }, null, [], true));
    expect(rec.placard).toBe("conditional"); // falls back to the search summary result
    expect(rec.dateDisplay).toBeNull();
    expect(rec.violations).toEqual([]);
    expect(rec.violationsUnknown).toBe(true);
  });

  test("sortedVisits + historyEntry → past inspections (latest excluded, newest-first)", async ({ page }) => {
    await load(page);
    const out = await page.evaluate((insp) => {
      const S = window.SafeBiteSources.sanmateo;
      const sorted = S.sortedVisits(S.parseReturn(insp));
      return { latest: sorted[0].visitName, history: sorted.slice(1).map(S.historyEntry) };
    }, INSP);
    expect(out.latest).toBe("00400747"); // 2025-05-07
    expect(out.history).toHaveLength(2);
    expect(out.history[0]).toEqual({ placard: "conditional", dateIso: "2025-05-05", dateDisplay: "May 5, 2025", score: null });
    expect(out.history[1]).toEqual({ placard: "pass", dateIso: "2025-02-10", dateDisplay: "Feb 10, 2025", score: null });
  });

  test("end-to-end pure path: bla → match → inspection → latest + history → violations → record", async ({ page }) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(MATCH, "utf8"));
    await page.evaluate((s) => window.eval(s), fs.readFileSync(SRC, "utf8"));
    const rec = await page.evaluate((fx) => {
      const S = window.SafeBiteSources.sanmateo;
      const facilities = S.parseReturn(fx.bla);
      const m = window.SafeBiteMatch.matchByNameAddress(
        { name: "Kajiken", address: "112 S B St, San Mateo, CA 94401" }, facilities,
        (c) => c.facilityName, (c) => c.facilityAddress);
      const sorted = S.sortedVisits(S.parseReturn(fx.insp));
      const history = sorted.slice(1).map(S.historyEntry);
      const violations = S.parseViolations(S.parseReturn(fx.viol));
      return S.buildRecord(m.facility, sorted[0], violations, false, history);
    }, { bla: BLA, insp: INSP, viol: VIOL });
    expect(rec.placard).toBe("pass");
    expect(rec.dateDisplay).toBe("May 7, 2025");
    expect(rec.violations).toHaveLength(2);
    expect(rec.violations[0].description).toMatch(/Potentially hazardous foods/);
    expect(rec.history).toHaveLength(2);
    expect(rec.history[0].dateDisplay).toBe("May 5, 2025");
    expect(rec.deepLink).toContain("applicationId=0f08y0000000Qi2AAE");
  });

  test("linkOut is the graceful fallback shape", async ({ page }) => {
    await load(page);
    const rec = await page.evaluate(() => window.SafeBiteSources.sanmateo.linkOut());
    expect(rec.status).toBe("link-out");
    expect(rec.jurisdiction).toBe("San Mateo County");
    expect(rec.deepLink).toContain("smcehs.my.site.com");
  });

  test("source advertises tapToLoad", async ({ page }) => {
    await load(page);
    const tap = await page.evaluate(() => window.SafeBiteSources.sanmateo.tapToLoad);
    expect(tap).toBe(true);
  });

  test("a San Mateo city routes to the sanmateo jurisdiction", async ({ page }) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(ROUTING, "utf8"));
    const key = await page.evaluate(() => {
      const r = window.SafeBiteRouting.route({ city: "Redwood City" });
      return r && r.key;
    });
    expect(key).toBe("sanmateo");
  });
});
