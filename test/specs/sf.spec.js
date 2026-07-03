// Deterministic test of extension/sources/sf.js against captured DataSF fixtures.
// SF is placard-only (no score); exercises violation-string parsing, permit
// dedupe, and the coordinate-collision match (Tartine vs Delfina share coords).
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const EXT = path.join(__dirname, "..", "..", "extension");
const FIX = path.join(__dirname, "..", "fixtures", "sf");
const read = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), "utf8"));

test.describe("sources/sf.js", () => {
  test.beforeEach(async ({ page }) => {
    await page.setContent("<body></body>");
    // match.js is needed for the collision match test.
    await page.evaluate((s) => window.eval(s), fs.readFileSync(path.join(EXT, "match.js"), "utf8"));
    await page.evaluate((s) => window.eval(s), fs.readFileSync(path.join(EXT, "sources", "sf.js"), "utf8"));
  });

  test("placard mapping (incl. Conditional/Closure) + ISO date", async ({ page }) => {
    const out = await page.evaluate(() => {
      const S = window.SafeBiteSources.sf;
      return {
        placards: ["Pass", "Conditional Pass", "Closure", ""].map(S.placardFromStatus),
        date: S.formatDate("2025-02-18T00:00:00.000")
      };
    });
    expect(out.placards).toEqual(["pass", "conditional", "closed", "unknown"]);
    expect(out.date).toEqual({ iso: "2025-02-18", display: "Feb 18, 2025" });
  });

  test("parseViolations splits the code/description blob into items", async ({ page }) => {
    const latest = read("permit-34000-inspections.json")[0];
    const items = await page.evaluate((vc) => window.SafeBiteSources.sf.parseViolations(vc), latest.violation_codes);
    expect(items.length).toBe(4);
    expect(items[0].code).toContain("114259");
    expect(items[0].description).toMatch(/infestation/i);
    expect(items[0].description).not.toMatch(/114067/); // next violation's codes didn't bleed in
    expect(items.every((v) => v.description && !/^\d/.test(v.description))).toBe(true);
  });

  test("dedupeByPermit collapses duplicate facility rows", async ({ page }) => {
    const rows = read("within-100m-tartine.json"); // 5 rows, permit 34000 twice
    const n = await page.evaluate((r) => window.SafeBiteSources.sf.dedupeByPermit(r).length, rows);
    expect(n).toBe(4);
  });

  test("buildRecord — placard-only (no score), violations parsed", async ({ page }) => {
    const facility = read("within-100m-tartine.json")[0];
    const latest = read("permit-34000-inspections.json")[0];
    const rec = await page.evaluate((a) => window.SafeBiteSources.sf.buildRecord(a.facility, a.latest),
      { facility, latest });
    expect(rec.status).toBe("ok");
    expect(rec.placard).toBe("pass");
    expect(rec.score).toBeNull();               // SF issues no numeric score
    expect(rec.dateDisplay).toBe("Feb 18, 2025");
    expect(rec.violations.length).toBe(4);
    expect(rec.deepLink).toContain("myhealthdepartment.com/san-francisco");
  });

  test("buildRecord — past inspections listed (result + date, no score, latest excluded)", async ({ page }) => {
    const facility = read("within-100m-tartine.json")[0];
    const insp = read("permit-34000-inspections.json"); // [0]=2025-02-18, [1]=2024-05-13, both Pass
    const rec = await page.evaluate((a) => {
      const S = window.SafeBiteSources.sf;
      const history = a.insp.slice(1).map(S.historyEntry);
      return S.buildRecord(a.facility, a.insp[0], history);
    }, { facility, insp });
    expect(rec.dateDisplay).toBe("Feb 18, 2025"); // latest
    expect(rec.history).toHaveLength(1);
    expect(rec.history[0]).toEqual({ placard: "pass", dateIso: "2024-05-13", dateDisplay: "May 13, 2024", score: null });
  });

  test("buildRecord defaults history to [] when omitted", async ({ page }) => {
    const facility = read("within-100m-tartine.json")[0];
    const latest = read("permit-34000-inspections.json")[0];
    const hist = await page.evaluate((a) => window.SafeBiteSources.sf.buildRecord(a.facility, a.latest).history,
      { facility, latest });
    expect(hist).toEqual([]);
  });

  test("match disambiguates coordinate-colliding facilities by name", async ({ page }) => {
    const rows = read("within-100m-tartine.json");
    const hit = await page.evaluate((r) => {
      const facilities = window.SafeBiteSources.sf.dedupeByPermit(r);
      // Tartine & Delfina share 37.761363,-122.424201 — geo ties, name must decide.
      return window.SafeBiteMatch.matchFacility(
        { name: "Tartine Bakery", lat: 37.761363, lng: -122.424201 }, facilities, (c) => c.dba);
    }, rows);
    expect(hit).not.toBeNull();
    expect(hit.facility.permit_number).toBe("34000");
    expect(hit.reason).toBe("geo+name");
  });
});
