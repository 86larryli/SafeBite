// Live regression test (excluded from CI) for the card-flashing bug: after
// clicking a restaurant the card must settle monotonically (Checking → result)
// and never flash back to "Checking" once a result has shown.
const { test, expect, chromium } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");

const EXT = path.join(__dirname, "..", "..", "extension");

test("live: card settles without flashing back to Checking", async () => {
  test.setTimeout(180_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safebite-e2e-"));
  const ctx = await chromium.launchPersistentContext(dir, {
    headless: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  try {
    const page = await ctx.newPage();
    await page.goto("https://www.google.com/maps/search/" + encodeURIComponent("Falafel's Drive-In San Jose CA"),
      { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#safebite-card", { timeout: 60_000 });

    // Sample the card state ~every 250ms for 8s.
    const samples = [];
    for (let i = 0; i < 32; i++) {
      const t = await page.evaluate(() => {
        const e = document.getElementById("safebite-card");
        return e ? e.innerText : "";
      });
      const kind = /Checking health inspection/i.test(t) ? "loading"
        : /(Pass|Conditional|Closed|No verified|not covered|Look up|Couldn't)/i.test(t) ? "terminal"
          : "other";
      if (!samples.length || samples[samples.length - 1] !== kind) samples.push(kind);
      await page.waitForTimeout(250);
    }
    console.log("card state transitions:", samples.join(" → "));

    // Once a terminal state appears, "loading" must never appear again.
    const firstTerminal = samples.indexOf("terminal");
    expect(firstTerminal).toBeGreaterThanOrEqual(0); // it did settle
    expect(samples.slice(firstTerminal).includes("loading")).toBe(false); // no flash back
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
