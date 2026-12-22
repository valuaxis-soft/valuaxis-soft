/**
 * The public landing on a phone (21 Dec 2026, from an Instagram ad): no
 * width scrolls sideways at 360, 390 or 412 px, the approaches' tables read
 * as records and the hero's covers stay inside the screen. Needs no data;
 * in a browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped).
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";

let browser: Browser | null = null;

before(async () => {
  if (SKIP) return;
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
});
after(async () => {
  await browser?.close();
});

for (const width of [360, 390, 412]) {
  test(`the landing fits a ${width} px phone`, { skip: SKIP }, async () => {
    const context = await browser!.newContext({ viewport: { width, height: 760 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `the page is ${overflow}px wider than the screen`);

    const stacked = page.locator("#enfoques [data-stacked-table]").first();
    assert.ok(await stacked.isVisible(), "the terrain table reads as records");
    assert.equal(await page.locator("#enfoques table").first().isVisible(), false);

    const covers = await page.locator("[data-hero-fan] > div").evaluateAll((pages) =>
      pages.map((element) => {
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }),
    );
    for (const box of covers) {
      assert.ok(box.left >= 0 && box.right <= width, `a cover leaves the screen: ${JSON.stringify(box)}`);
    }
    await context.close();
  });
}
