/**
 * The cookie banner in a browser (integral privacy notice, 9.1; matrix 1.10):
 * before «Aceptar» not one request goes to Meta or Google; «Rechazar» keeps
 * it so after a reload; «Preferencias de cookies» in the footer changes the
 * choice, and «Aceptar» loads Meta's pixel and Google's tag. Requests to
 * Meta and Google are answered here with an empty script, so the test never
 * reaches them; what the CSP blocks never becomes a request, so seeing them
 * also proves the page's CSP lets them in after «Aceptar».
 *
 * Needs a Chrome or Chromium (E2E_BROWSER or CHROMIUM_PATH) and a server
 * started with META_PIXEL_ID and GOOGLE_TAG_ID (any valid-looking ids);
 * without them it is skipped. E2E_SHOTS=<folder> keeps screenshots.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext } from "playwright-core";

import { BASE_URL, waitForServer } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SHOTS = process.env.E2E_SHOTS;
const OUTSIDE = /(^|\.)(facebook\.net|facebook\.com|googletagmanager\.com|google-analytics\.com|doubleclick\.net|googleadservices\.com|google\.com(\.mx)?)$/;

let browser: Browser | null = null;

before(async () => {
  if (!browserPath) return;
  await waitForServer();
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
});
after(async () => {
  await browser?.close();
});

/** A context whose requests to Meta and Google are counted and answered locally. */
async function countingContext(): Promise<{ context: BrowserContext; outside: string[] }> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 } });
  const outside: string[] = [];
  await context.route(
    (url) => OUTSIDE.test(url.hostname),
    (route) => {
      outside.push(route.request().url());
      return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
    },
  );
  return { context, outside };
}

test("nothing goes to Meta or Google before «Aceptar», and «Preferencias de cookies» changes the choice", { skip: browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH", timeout: 120_000 }, async (t) => {
  const { context, outside } = await countingContext();
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  const banner = page.locator("[data-cookie-banner]");
  if (!(await banner.isVisible())) {
    t.skip("El servidor no tiene META_PIXEL_ID ni GOOGLE_TAG_ID");
    await context.close();
    return;
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/E-banner-primera-visita.png` });

  // The two choices weigh the same.
  const [reject, accept] = [banner.getByRole("button", { name: "Rechazar" }), banner.getByRole("button", { name: "Aceptar" })];
  const [rejectBox, acceptBox] = [await reject.boundingBox(), await accept.boundingBox()];
  assert.equal(Math.round(rejectBox!.width), Math.round(acceptBox!.width));
  assert.equal(Math.round(rejectBox!.height), Math.round(acceptBox!.height));
  assert.equal(await reject.getAttribute("class"), await accept.getAttribute("class"));

  // Scrolling, waiting and moving to another page: nothing.
  await page.mouse.wheel(0, 2000);
  await page.getByRole("link", { name: "Blog" }).first().click();
  await page.waitForLoadState("networkidle");
  assert.deepEqual([...outside], [], "sin elegir");
  assert.equal(await page.locator('script[src*="facebook"], script[src*="googletagmanager"]').count(), 0);

  await banner.getByRole("button", { name: "Rechazar" }).click();
  await assert.doesNotReject(banner.waitFor({ state: "detached" }));
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await banner.count(), 0, "after «Rechazar» it is not asked again");
  assert.deepEqual([...outside], [], "rechazadas");

  // «Preferencias de cookies» in the footer reopens it; «Aceptar» reloads (the page's CSP had no Meta or Google) and loads them.
  await page.locator("footer [data-cookie-preferences]").click();
  await banner.waitFor();
  assert.match(await banner.innerText(), /Tu elección actual: los rechazaste/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/E-banner-preferencias.png` });
  await Promise.all([page.waitForEvent("load"), banner.getByRole("button", { name: "Aceptar" }).click()]);
  await page.waitForLoadState("networkidle");
  assert.ok(outside.some((url) => url.startsWith("https://connect.facebook.net/")), outside.join("\n"));
  assert.ok(outside.some((url) => url.startsWith("https://www.googletagmanager.com/gtag/js")), outside.join("\n"));
  assert.equal(await banner.count(), 0);
  await context.close();
});

test("«Aceptar» on a first visit loads the tags on the same page, without reloading", { skip: browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH", timeout: 60_000 }, async (t) => {
  const { context, outside } = await countingContext();
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  const banner = page.locator("[data-cookie-banner]");
  if (!(await banner.isVisible())) {
    t.skip("El servidor no tiene META_PIXEL_ID ni GOOGLE_TAG_ID");
    await context.close();
    return;
  }
  assert.deepEqual([...outside], []);
  let reloaded = false;
  page.on("load", () => (reloaded = true));
  await banner.getByRole("button", { name: "Aceptar" }).click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  assert.equal(reloaded, false);
  assert.ok(outside.some((url) => url.startsWith("https://connect.facebook.net/")), outside.join("\n"));
  assert.ok(outside.some((url) => url.startsWith("https://www.googletagmanager.com/gtag/js")), outside.join("\n"));
  const cookies = await context.cookies();
  assert.equal(cookies.find((cookie) => cookie.name === "valuaxis_cookies")?.value, "aceptadas");
  await context.close();
});
