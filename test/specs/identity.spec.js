// Deterministic test of extension/identity.js against a synthetic place fixture.
// readIdentity() takes (document, href), so we set the DOM from the fixture and
// pass a representative Maps place URL.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const EXT = path.join(__dirname, "..", "..", "extension");
const FIXTURE = path.join(__dirname, "..", "fixtures", "maps", "falafel-place.html");
const HREF = "https://www.google.com/maps/place/Falafel's+Drive+In/@37.3237033,-121.9350772,17z/data=!3m1!4b1!4m6!3m5!8m2!3d37.3237033!4d-121.9350772";

test.describe("identity.js", () => {
  test("reads name, address, ZIP, city, and place lat/lng", async ({ page }) => {
    await page.setContent(fs.readFileSync(FIXTURE, "utf8"), { waitUntil: "domcontentloaded" });
    await page.evaluate((s) => window.eval(s), fs.readFileSync(path.join(EXT, "identity.js"), "utf8"));

    const id = await page.evaluate((href) => window.SafeBiteIdentity.readIdentity(document, href), HREF);
    expect(id.name).toBe("Falafel's Drive In");
    expect(id.city).toBe("San Jose");
    expect(id.state).toBe("CA");
    expect(id.zip).toBe("95128");
    expect(id.lat).toBeCloseTo(37.3237033, 5);
    expect(id.lng).toBeCloseTo(-121.9350772, 5);
  });

  test("prefers place coords (!3d!4d) over the map center (@lat,lng)", async ({ page }) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(path.join(EXT, "identity.js"), "utf8"));
    const geo = await page.evaluate(() =>
      window.SafeBiteIdentity.parseLatLng("https://x/@37.10,-121.10,17z/data=!3d37.99!4d-121.99"));
    expect(geo.lat).toBeCloseTo(37.99, 2);
    expect(geo.lng).toBeCloseTo(-121.99, 2);
  });

  test("placeKey is stable across map churn, distinct per place, null until settled", async ({ page }) => {
    await page.setContent("<body></body>");
    await page.evaluate((s) => window.eval(s), fs.readFileSync(path.join(EXT, "identity.js"), "utf8"));
    const keys = await page.evaluate(() => {
      const k = window.SafeBiteIdentity.placeKey;
      const base = "https://www.google.com/maps/place/Falafel's+Drive+In";
      const ftid = "!1s0x808fcb5a149ff11b:0x989d65b1e391717c";
      return {
        // same place, different map center + zoom + entry params → SAME key
        a: k(base + "/@37.3237,-121.9351,17z/data=!3m1!4b1!4m6!3m5" + ftid + "!8m2!3d37.3237033!4d-121.9350772?entry=ttu"),
        b: k(base + "/@37.3300,-121.9000,15z/data=!4m6!3m5" + ftid + "!8m2!3d37.3237033!4d-121.9350772?entry=xyz&g_ep=abc"),
        // a different place → different key
        other: k("https://www.google.com/maps/place/Zuni+Cafe/@37.77,-122.42,17z/data=!3m1!8m2!3d37.7726!4d-122.4224"),
        // not settled yet (no !3d!4d place coords) → null
        unsettled: k("https://www.google.com/maps/place/Falafel's+Drive+In/@37.3237,-121.9351,17z")
      };
    });
    expect(keys.a).toBe(keys.b);          // stable across churn — the anti-flash invariant
    expect(keys.a).not.toBe(keys.other);  // distinct per place
    expect(keys.unsettled).toBeNull();    // wait until place coords appear
  });
});
