// Live end-to-end (excluded from CI). Loads the unpacked extension, opens a real
// SF restaurant on Google Maps, and asserts the card shows an SF placard with NO
// numeric score (SF discontinued scores in 2020 — the placard-only path).
const { test, expect, chromium } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");

const EXT = path.join(__dirname, "..", "..", "extension");

test("live: Tartine Bakery (San Francisco) shows a placard, no score", async () => {
  test.setTimeout(180_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safebite-e2e-"));
  const ctx = await chromium.launchPersistentContext(dir, {
    headless: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  try {
    const page = await ctx.newPage();
    await page.goto("https://www.google.com/maps/search/" + encodeURIComponent("Tartine Bakery Guerrero San Francisco"),
      { waitUntil: "domcontentloaded" });

    await page.waitForSelector("#safebite-card", { timeout: 60_000 });
    await page.waitForFunction(() => {
      const e = document.getElementById("safebite-card");
      return e && !/Checking health inspection/i.test(e.innerText);
    }, { timeout: 60_000 });

    const text = await page.locator("#safebite-card").innerText();
    console.log("\n===== SafeBite CARD (Tartine Bakery) =====\n" + text + "\n==========================================\n");

    expect(text).toMatch(/Pass|Conditional|Closed/i);
    expect(text).toMatch(/San Francisco/i);
    expect(text).not.toMatch(/Score/i); // SF is placard-only (latest + history)
    expect(text).toMatch(/Past inspections/i); // prior results listed (Tartine has history)
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
