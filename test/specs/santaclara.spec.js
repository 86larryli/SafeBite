// Deterministic test of extension/sources/santaclara.js buildRecord() + helpers
// against the captured Socrata fixtures (the pure normalization path). The live
// query orchestration is exercised by the live e2e.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "..", "..", "extension", "sources", "santaclara.js");
const FIX = path.join(__dirname, "..", "fixtures", "santaclara");
const read = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), "utf8"));

test.describe("sources/santaclara.js", () => {
  test.beforeEach(async ({ page }) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(SRC, "utf8"));
  });

  test("placard mapping + date parsing", async ({ page }) => {
    const out = await page.evaluate(() => {
      const S = window.SafeBiteSources.santaclara;
      return {
        placards: ["G", "Y", "R", ""].map(S.placardFromResult),
        date: S.formatDate("20260105")
      };
    });
    expect(out.placards).toEqual(["pass", "conditional", "closed", "unknown"]);
    expect(out.date).toEqual({ iso: "2026-01-05", display: "Jan 5, 2026" });
  });

  test("buildRecord — clean latest inspection (score 100, no violations)", async ({ page }) => {
    const biz = read("business-within-100m-falafel.json")[0];
    const latest = read("inspections-PR0301190.json")[0];
    const viol = read("violations-DA0DUXDT5-latest.json");
    const rec = await page.evaluate((a) => window.SafeBiteSources.santaclara.buildRecord(a.biz, a.latest, a.viol),
      { biz, latest, viol });
    expect(rec.status).toBe("ok");
    expect(rec.placard).toBe("pass");
    expect(rec.score).toBe(100);
    expect(rec.dateDisplay).toBe("Jan 5, 2026");
    expect(rec.violations).toEqual([]);
    expect(rec.deepLink).toContain("ShowDetail/PR0301190");
  });

  test("buildRecord — inspection with violations (score 96, K34/K39)", async ({ page }) => {
    const biz = read("business-within-100m-falafel.json")[0];
    const prior = read("inspections-PR0301190.json")[1];
    const viol = read("violations-DADTU0XIF-prior.json");
    const rec = await page.evaluate((a) => window.SafeBiteSources.santaclara.buildRecord(a.biz, a.prior, a.viol),
      { biz, prior, viol });
    expect(rec.score).toBe(96);
    expect(rec.violations.map((v) => v.code)).toEqual(["K34", "K39"]);
    expect(rec.violations.every((v) => v.critical === false)).toBe(true);
  });

  test("buildRecord — past inspections listed (result + date + score, latest excluded)", async ({ page }) => {
    const biz = read("business-within-100m-falafel.json")[0];
    const insp = read("inspections-PR0301190.json"); // [0]=20260105 G 100, [1]=20250620 G 96
    const rec = await page.evaluate((a) => {
      const S = window.SafeBiteSources.santaclara;
      const history = a.insp.slice(1).map(S.historyEntry);
      return S.buildRecord(a.biz, a.insp[0], [], history);
    }, { biz, insp });
    expect(rec.dateDisplay).toBe("Jan 5, 2026"); // latest
    expect(rec.history).toHaveLength(1);
    expect(rec.history[0]).toEqual({ placard: "pass", dateIso: "2025-06-20", dateDisplay: "Jun 20, 2025", score: 96 });
  });

  test("buildRecord defaults history to [] when omitted", async ({ page }) => {
    const biz = read("business-within-100m-falafel.json")[0];
    const latest = read("inspections-PR0301190.json")[0];
    const hist = await page.evaluate((a) => window.SafeBiteSources.santaclara.buildRecord(a.biz, a.latest, []).history,
      { biz, latest });
    expect(hist).toEqual([]);
  });
});
