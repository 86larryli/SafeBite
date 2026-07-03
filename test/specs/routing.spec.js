// Deterministic test of extension/routing.js — city-first, ZIP fallback.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const ROUTING = path.join(__dirname, "..", "..", "extension", "routing.js");

test.describe("routing.js", () => {
  test("routes cities and ZIPs to the right county; unsupported otherwise", async ({ page }) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(ROUTING, "utf8"));

    const key = (identity) => page.evaluate((id) => {
      const r = window.SafeBiteRouting.route(id);
      return r ? r.key : null;
    }, identity);

    expect(await key({ city: "San Jose" })).toBe("santaclara");
    expect(await key({ city: "San Francisco" })).toBe("sf");
    expect(await key({ city: "San Mateo" })).toBe("sanmateo");
    // Adjacent-county trap: Palo Alto is Santa Clara, East Palo Alto is San Mateo.
    expect(await key({ city: "Palo Alto" })).toBe("santaclara");
    expect(await key({ city: "East Palo Alto" })).toBe("sanmateo");
    // ZIP fallback (unambiguous ranges only).
    expect(await key({ zip: "95128" })).toBe("santaclara");
    expect(await key({ zip: "94110" })).toBe("sf");
    // Unsupported.
    expect(await key({ city: "Oakland" })).toBeNull();
    expect(await key({ zip: "94402" })).toBeNull(); // San Mateo 94xxx not guessed by ZIP alone
  });
});
