// Deterministic test of extension/match.js against the real Falafel candidate set
// (3 businesses within 100 m). The key case: geo picks FALAFEL'S even though the
// Maps name "Falafel's Drive In" scores only ~0.6 vs county "FALAFEL'S".
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const MATCH = path.join(__dirname, "..", "..", "extension", "match.js");
const CAND = path.join(__dirname, "..", "fixtures", "santaclara", "business-within-100m-falafel.json");

test.describe("match.js — strict, geo-primary", () => {
  test("geo picks the right facility despite a low name score; strict elsewhere", async ({ page }) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(MATCH, "utf8"));
    const candidates = JSON.parse(fs.readFileSync(CAND, "utf8"));

    const run = (identity) => page.evaluate(
      (args) => window.SafeBiteMatch.matchFacility(args.identity, args.candidates),
      { identity, candidates });

    // Name alone is below CheapBite's 0.85 gate — geo must carry it.
    const nameSim = await page.evaluate(() => window.SafeBiteMatch.similarity("Falafel's Drive In", "FALAFEL'S"));
    expect(nameSim).toBeLessThan(0.85);

    const hit = await run({ name: "Falafel's Drive In", lat: 37.3237033, lng: -121.9350772 });
    expect(hit).not.toBeNull();
    expect(hit.facility.business_id).toBe("PR0301190");
    expect(hit.reason).toBe("geo");
    expect(hit.distance).toBeLessThanOrEqual(35);

    // Far from every candidate → no match (never guess).
    expect(await run({ name: "Falafel's Drive In", lat: 37.40, lng: -121.90 })).toBeNull();

    // No geo + a vague name → no match.
    expect(await run({ name: "Some Random Cafe" })).toBeNull();
  });
});

test.describe("match.js — matchByNameAddress (no-geo, San Mateo)", () => {
  // Kajiken's live getBlaRecordList row (facilityName + facilityAddress).
  const CANDS = [{
    facilityName: "KAJIKEN USA",
    facilityAddress: "112 S B ST, SAN MATEO, CA 94401",
    name: "BLA-0000016378"
  }];

  const setup = async (page) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(MATCH, "utf8"));
  };
  const run = (page, identity, candidates) => page.evaluate(
    (args) => window.SafeBiteMatch.matchByNameAddress(
      args.identity, args.candidates,
      (c) => c.facilityName, (c) => c.facilityAddress),
    { identity, candidates });

  test("street number + name → confident match", async ({ page }) => {
    await setup(page);
    const hit = await run(page,
      { name: "Kajiken", address: "112 S B St, San Mateo, CA 94401" }, CANDS);
    expect(hit).not.toBeNull();
    expect(hit.facility.name).toBe("BLA-0000016378");
    expect(hit.reason).toBe("name+address");
  });

  test("known street with no candidate there → null (never guess)", async ({ page }) => {
    await setup(page);
    const hit = await run(page,
      { name: "Kajiken", address: "999 Foo Ave, San Mateo, CA 94401" }, CANDS);
    expect(hit).toBeNull();
  });

  test("no street info + a middling name → null", async ({ page }) => {
    await setup(page);
    // "Kajiken" vs "KAJIKEN USA" is ~0.75 — below the name-only bar (0.85).
    const hit = await run(page, { name: "Kajiken" }, CANDS);
    expect(hit).toBeNull();
  });

  test("empty candidate set → null", async ({ page }) => {
    await setup(page);
    expect(await run(page, { name: "Kajiken", address: "112 S B St" }, [])).toBeNull();
  });

  test("streetNumber parses the leading house number", async ({ page }) => {
    await setup(page);
    const nums = await page.evaluate(() => [
      window.SafeBiteMatch.streetNumber("112 S B ST, SAN MATEO, CA 94401"),
      window.SafeBiteMatch.streetNumber("No number here"),
      window.SafeBiteMatch.streetNumber("")
    ]);
    expect(nums).toEqual(["112", null, null]);
  });
});
