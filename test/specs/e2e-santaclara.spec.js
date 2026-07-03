// Live end-to-end (excluded from CI via the "live:" title). Loads the unpacked
// extension, opens a real San Jose restaurant on Google Maps, and asserts the
// card renders the Santa Clara placard. Flaky by nature (live Maps + live API);
// run locally with `npm run test:e2e` or `npx playwright test e2e-santaclara`.
const { test, expect, chromium } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");

const EXT = path.join(__dirname, "..", "..", "extension");

test("live: Falafel's Drive In (San Jose) shows a Santa Clara placard", async () => {
  test.setTimeout(180_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safebite-e2e-"));
  const ctx = await chromium.launchPersistentContext(dir, {
    headless: false, // extensions don't load in classic headless
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  try {
    const page = await ctx.newPage();
    await page.goto("https://www.google.com/maps/search/" + encodeURIComponent("Falafel's Drive-In San Jose CA"),
      { waitUntil: "domcontentloaded" });

    await page.waitForSelector("#safebite-card", { timeout: 60_000 });
    // Wait past the loading state.
    await page.waitForFunction(() => {
      const e = document.getElementById("safebite-card");
      return e && !/Checking health inspection/i.test(e.innerText);
    }, { timeout: 60_000 });

    const text = await page.locator("#safebite-card").innerText();
    console.log("\n===== SafeBite CARD (Falafel's Drive In) =====\n" + text + "\n=============================================\n");

    expect(text).toMatch(/Pass/i);
    expect(text).toMatch(/Santa Clara/i);
    expect(text).toMatch(/Score\s*100/i);
    expect(text).toMatch(/Past inspections/i); // prior results listed (Falafel has history)
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
