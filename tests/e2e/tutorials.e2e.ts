/**
 * «Tutoriales» in a browser: the page lists the videos of the channel
 * without one request to any host but the app's; «Ver en YouTube» opens
 * another tab; from an editor the footer's «Tutoriales» opens in another tab.
 * With the player on (a server started with TUTORIALS_EMBED_ENABLED=true),
 * «Ver aquí» mounts the one iframe of that video and the page's CSP lets it
 * in, while the same iframe on another page is blocked. With it off, the
 * iframe is blocked on «Tutoriales» too. Requests to YouTube are answered
 * here with an empty page, so the test never reaches it; what the CSP
 * blocks never becomes a request.
 *
 * Needs a Chrome or Chromium (E2E_BROWSER or CHROMIUM_PATH); without it, it
 * is skipped. E2E_SHOTS=<folder> keeps screenshots.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { TUTORIALS, TUTORIALS_EMBED_ORIGIN, tutorialEmbedUrl, tutorialWatchUrl } from "../../src/features/tutorials/tutorial-catalog";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const origin = BASE_URL.replace("127.0.0.1", "localhost");

let world: World;
let browser: Browser | null = null;

before(async () => {
  if (SKIP) return;
  await waitForServer();
  world = await createWorld();
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
});
after(async () => {
  await browser?.close();
  await prisma.$disconnect();
});

/** A signed-in context that records every request to a host other than the app's and answers it locally. */
async function countingContext(viewport = { width: 1440, height: 900 }): Promise<{ context: BrowserContext; outside: string[] }> {
  const context = await browser!.newContext({ viewport });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const outside: string[] = [];
  const own = new URL(origin).hostname;
  await context.route(
    (url) => /^https?:$/.test(url.protocol) && url.hostname !== own && url.hostname !== "127.0.0.1",
    (route) => {
      outside.push(route.request().url());
      return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>video</title>" });
    },
  );
  return { context, outside };
}

/** Records what the document's CSP blocks, from the first script on. */
async function watchViolations(page: Page) {
  await page.addInitScript(() => {
    const blocked: string[] = [];
    (window as unknown as { __blocked: string[] }).__blocked = blocked;
    document.addEventListener("securitypolicyviolation", (event) => blocked.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { __blocked: string[] }).__blocked);

/** Mounts the player's iframe by hand, as a page that is not «Tutoriales» would have to. */
async function mountFrame(page: Page, src: string) {
  await page.evaluate((address) => {
    const frame = document.createElement("iframe");
    frame.src = address;
    document.body.append(frame);
  }, src);
  await page.waitForTimeout(800);
}

test("the page lists the fourteen tutorials and asks nothing of any other host", { skip: SKIP, timeout: 120_000 }, async () => {
  const { context, outside } = await countingContext();
  const page = await context.newPage();
  await page.goto(`${origin}/tutoriales`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.getByRole("heading", { level: 1, name: "Tutoriales" }).waitFor();
  assert.equal(await page.locator("[data-tutorial]").count(), 14);
  assert.equal(await page.locator("[data-tutorial-topic]").count(), 6);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/T1-tutoriales-1440.png`, fullPage: true });

  // Every video links to YouTube in another tab; the list and the channel too.
  const first = page.locator(`[data-tutorial="${TUTORIALS[0].id}"] a`);
  assert.equal(await first.getAttribute("href"), tutorialWatchUrl(TUTORIALS[0]));
  assert.equal(await first.getAttribute("target"), "_blank");
  assert.equal(await first.getAttribute("rel"), "noopener noreferrer");
  for (const name of ["Lista completa", "Canal de YouTube"]) {
    const link = page.getByRole("link", { name });
    assert.match((await link.getAttribute("href")) ?? "", /^https:\/\/www\.youtube\.com\//);
    assert.equal(await link.getAttribute("target"), "_blank");
  }

  // The search narrows the list, accents aside.
  await page.getByRole("searchbox", { name: "Buscar un tutorial" }).fill("busqueda");
  assert.deepEqual(await page.locator("[data-tutorial]").evaluateAll((items) => items.map((item) => item.getAttribute("data-tutorial"))), [TUTORIALS[10].id]);
  assert.equal(await page.locator("[data-tutorial-count]").innerText(), "1 de 14 tutoriales");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/T2-tutoriales-busqueda-1440.png` });
  await page.getByRole("searchbox", { name: "Buscar un tutorial" }).fill("");
  await page.mouse.wheel(0, 3000);
  await page.waitForLoadState("networkidle");

  assert.deepEqual([...outside], [], "nothing leaves the app before a click");
  assert.equal(await page.locator("iframe, img[src^='http'], script[src*='youtube'], link[href*='youtube']").count(), 0);
  await context.close();

  // On a phone: no sideways scroll, the actions within reach.
  const phone = await countingContext({ width: 390, height: 844 });
  const small = await phone.context.newPage();
  await small.goto(`${origin}/tutoriales`, { waitUntil: "networkidle", timeout: 90_000 });
  assert.equal(await small.locator("[data-tutorial]").count(), 14);
  assert.ok(await small.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll at 390 px");
  if (SHOTS) await small.screenshot({ path: `${SHOTS}/T3-tutoriales-390.png`, fullPage: true });
  assert.deepEqual([...phone.outside], []);
  await phone.context.close();
});

test("«Ver aquí» frames that video only on «Tutoriales»; off, nothing frames YouTube anywhere", { skip: SKIP, timeout: 180_000 }, async () => {
  const { context, outside } = await countingContext();
  const page = await context.newPage();
  await watchViolations(page);
  await page.goto(`${origin}/tutoriales`, { waitUntil: "networkidle", timeout: 90_000 });
  const tutorial = TUTORIALS[6];
  const item = page.locator(`[data-tutorial="${tutorial.id}"]`);
  const play = item.locator("[data-tutorial-play]");
  const embed = tutorialEmbedUrl(tutorial);

  if ((await play.count()) === 0) {
    // The player is off: no notice, no «Ver aquí», and the page's CSP blocks the frame like any other page's.
    assert.equal(await page.locator("[data-tutorial-embed-notice]").count(), 0);
    assert.equal(await page.getByRole("button", { name: /Ver aquí/ }).count(), 0);
    await mountFrame(page, embed);
    assert.deepEqual(await violations(page), [`frame-src ${TUTORIALS_EMBED_ORIGIN}`]);
    assert.deepEqual([...outside], []);
    await context.close();
    return;
  }

  // Before the click: the notice, and nothing asked of YouTube.
  assert.match(await page.locator("[data-tutorial-embed-notice]").innerText(), /Los videos los sirve YouTube, un servicio de Google/);
  assert.deepEqual([...outside], []);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/T4-reproductor-antes-del-clic.png` });

  await play.click();
  const frame = item.locator("[data-tutorial-player] iframe");
  await frame.waitFor();
  await page.waitForLoadState("networkidle");
  assert.equal(await frame.getAttribute("src"), embed);
  assert.equal(await frame.getAttribute("title"), `Tutorial ${tutorial.number}: ${tutorial.title}`);
  assert.equal(await frame.getAttribute("sandbox"), "allow-scripts allow-same-origin allow-presentation");
  assert.equal(await frame.getAttribute("referrerpolicy"), "strict-origin");
  assert.deepEqual([...outside], [embed], "one request, to the privacy-enhanced domain");
  assert.deepEqual(await violations(page), []);
  assert.equal(await page.locator("iframe").count(), 1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/T5-reproductor-despues-del-clic.png` });

  // «Cerrar video» takes the iframe away; another video replaces it.
  await item.getByRole("button", { name: "Cerrar video" }).click();
  assert.equal(await page.locator("iframe").count(), 0);

  // The same iframe on another page of the app: blocked, and never requested.
  const other = await context.newPage();
  await watchViolations(other);
  await other.goto(`${origin}/soporte`, { waitUntil: "networkidle", timeout: 90_000 });
  outside.length = 0;
  await mountFrame(other, embed);
  assert.deepEqual(await violations(other), [`frame-src ${TUTORIALS_EMBED_ORIGIN}`]);
  assert.deepEqual([...outside], []);

  // Arriving from that page without a load, its document has no YouTube frame source: «Ver aquí» loads «Tutoriales» whole, and then plays.
  await other.locator("[data-support-tutorials] a").click();
  await other.getByRole("heading", { level: 1, name: "Tutoriales" }).waitFor();
  const again = other.locator(`[data-tutorial="${tutorial.id}"]`);
  await Promise.all([other.waitForEvent("load"), again.locator("[data-tutorial-play]").click()]);
  assert.equal(new URL(other.url()).hash, `#tutorial-${tutorial.number}`);
  assert.deepEqual([...outside], []);
  await again.locator("[data-tutorial-play]").click();
  await again.locator("[data-tutorial-player] iframe").waitFor();
  await other.waitForLoadState("networkidle");
  assert.deepEqual([...outside], [embed]);
  assert.deepEqual(await violations(other), []);
  await context.close();
});

test("from the editor, «Tutoriales» in the footer opens in another tab", { skip: SKIP, timeout: 180_000 }, async () => {
  const id = await createValuation(world.a.valuador, "Tutoriales E2E");
  const { context, outside } = await countingContext({ width: 1512, height: 900 });
  const page = await context.newPage();
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  const link = page.locator('[data-private-footer="strip"] [data-tutorials-link]');
  await link.waitFor({ timeout: 60_000 });
  assert.equal(await link.getAttribute("target"), "_blank");
  assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
  if (SHOTS) {
    await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => undefined);
    await page.screenshot({ path: `${SHOTS}/T6-editor-pie-tutoriales.png` });
  }
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await tab.waitForLoadState("domcontentloaded");
  await tab.getByRole("heading", { level: 1, name: "Tutoriales" }).waitFor({ timeout: 60_000 });
  // The valuation stays open where it was.
  assert.match(page.url(), new RegExp(`/workspace\\?id=${id}`));
  assert.equal(outside.some((url) => /youtube|ytimg|googlevideo/.test(url)), false);
  await context.close();
});
