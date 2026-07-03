// Live end-to-end (excluded from CI). San Mateo is tap-to-load (ADR-0007): the
// card first shows a "Check … inspection" button; tapping it attempts the MyEHS
// Aura lookup and, on success, shows the inline placard with a per-facility deep
// link. On any failure it falls back to the county-portal link-out (not asserted
// here — the live endpoint normally succeeds; the fallback is covered by units).
const { test, expect, chromium } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");

const EXT = path.join(__dirname, "..", "..", "extension");

test("live: Kajiken (San Mateo) — tap loads the inline placard", async () => {
  test.setTimeout(180_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safebite-e2e-"));
  const ctx = await chromium.launchPersistentContext(dir, {
    headless: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  try {
    const page = await ctx.newPage();
    await page.goto("https://www.google.com/maps/search/" + encodeURIComponent("Kajiken San Mateo CA"),
      { waitUntil: "domcontentloaded" });

    await page.waitForSelector("#safebite-card", { timeout: 60_000 });

    // First state: a tap-to-load button (not an inline result yet).
    const tapBtn = page.locator("#safebite-card button.safebite-load");
    await tapBtn.waitFor({ timeout: 60_000 });
    expect(await page.locator("#safebite-card").innerText()).toMatch(/San Mateo/i);

    // Tap → attempt the Aura lookup → inline placard.
    await tapBtn.click();
    await page.waitForFunction(() => {
      const e = document.getElementById("safebite-card");
      return e && !/Checking health inspection/i.test(e.innerText) && !e.querySelector("button.safebite-load");
    }, { timeout: 60_000 });

    const text = await page.locator("#safebite-card").innerText();
    console.log("\n===== SafeBite CARD (Kajiken, San Mateo, after tap) =====\n" + text + "\n========================================================\n");

    expect(text).toMatch(/Pass/i);
    expect(text).toMatch(/San Mateo County/i);
    expect(text).toMatch(/as of .*\d{4}/i);       // inspection date (from getInspectionRecordList)
    expect(text).toMatch(/Recent violations \(\d+\)/i); // violations fetched inline
    expect(text).toMatch(/Past inspections/i);    // prior results listed
    expect(text).toMatch(/May 5, 2025/);          // a prior visit date
    expect(text).toMatch(/Feb 10, 2025/);         // another prior visit date

    // Expand the violations and confirm a real citation is shown.
    await page.locator("#safebite-card details.safebite-violations summary").click();
    expect(await page.locator("#safebite-card").innerText()).toMatch(/hazardous foods/i);

    const href = await page.locator("#safebite-card a.safebite-link").getAttribute("href");
    expect(href).toContain("inspection-additional-details");
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
