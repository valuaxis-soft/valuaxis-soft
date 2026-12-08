/**
 * Video 10.2 (dic 2026), in a browser with the real mouse.
 * 00:40–01:32: opened from the macro croquis, «Proponer macro y micro» only
 * moved the macro and there was nowhere to choose the micro. Both proposals
 * show, each with its box to mark, and «Generar» makes the one marked, as an
 * image of its own.
 * 14:12–14:47: «Agregar → Croquis de localización» was off in DATOS.
 *
 * Google refuses its key on localhost: the page gets the stand-in of the Maps
 * JavaScript API (google-maps-stub.ts); the server draws the croquis with
 * OpenStreetMap as always, unless E2E_OSM_STUB=1: then OpenStreetMap (unreachable
 * from some machines) is replaced by one stored image per croquis kind,
 * uploaded through the real upload service, and no streets. Needs a Chromium (E2E_BROWSER or CHROMIUM_PATH) and
 * a server with GOOGLE_MAPS_API_KEY (any value). E2E_SHOTS=<dir> keeps the
 * screenshots. The location is invented.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import sharp from "sharp";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { DEFAULT_CROQUIS_SETTINGS } from "../../src/features/maps/croquis";
import { googleMapsStubScript } from "./google-maps-stub";
import { BASE_URL, call, createValuation, createWorld, describeCall, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const ORIGIN = BASE_URL.replace("127.0.0.1", "localhost");
const OSM_STUB = process.env.E2E_OSM_STUB === "1";

let world: World;
let browser: Browser | null = null;

before(async () => {
  if (SKIP) return;
  await waitForServer();
  world = await createWorld();
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
after(async () => {
  await browser?.close();
  await prisma.$disconnect();
});

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

/** A valuation with its subject placed (invented address and point). */
async function seed() {
  const actor = world.a.admin;
  const id = await createValuation(actor, "Croquis 10.2 E2E");
  const placed = await call(actor, "PUT", `/api/avaluos/${id}/ubicacion`, {
    json: { location: { point: [20.6512, -103.3911], address: "Calle Inventada 245, Guadalajara", source: "pin" }, croquis: DEFAULT_CROQUIS_SETTINGS },
  });
  assert.equal(placed.status, 200, describeCall("PUT ubicacion", placed));
  return id;
}

/** A stored image per kind, drawn here: what the server would store after drawing it with OpenStreetMap. */
async function stubOpenStreetMap(page: Page) {
  const stored: Record<string, unknown> = {};
  for (const [kind, color] of [["macro", "#cfd8e3"], ["micro", "#e3dccf"]] as const) {
    const png = await sharp({ create: { width: 1280, height: 720, channels: 3, background: color } })
      .composite([{ input: Buffer.from(`<svg width="1280" height="720"><text x="640" y="380" font-size="64" text-anchor="middle" font-family="sans-serif">${kind}</text></svg>`) }])
      .png()
      .toBuffer();
    const form = new FormData();
    form.append("file", new File([new Uint8Array(png)], `croquis-${kind}.png`, { type: "image/png" }));
    const uploaded = await call(world.a.admin, "POST", "/api/uploads", { form });
    assert.ok(uploaded.status < 300, describeCall("POST uploads", uploaded));
    stored[kind] = uploaded.data;
  }
  await page.route("**/api/mapas/calles?**", (route) => route.fulfill({ json: { data: { ways: [] } } }));
  await page.route("**/api/avaluos/*/croquis", (route) => {
    const kind = (route.request().postDataJSON() as { kind: string }).kind;
    return route.fulfill({ status: 201, json: { data: { image: stored[kind], omittedStreets: [], omittedPins: [] } } });
  });
}

async function openSection(id: string, tab: RegExp) {
  const context = await browser!.newContext({ viewport: { width: 1600, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.admin.token, url: ORIGIN }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: googleMapsStubScript(new URL(route.request().url()).searchParams.get("callback")!) }));
  if (OSM_STUB) await stubOpenStreetMap(page);
  await page.goto(`${ORIGIN}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: tab }).first().click({ timeout: 180_000 });
  await page.waitForTimeout(2_000);
  return { page, errors };
}

/** «Agregar» of the section's first block, open. */
async function openAddMenu(page: Page) {
  const add = page.locator("[data-structural-action='add']:not([disabled])").first();
  for (let attempt = 0; attempt < 10 && !(await page.locator("[data-content-creation]").count()); attempt += 1) {
    await add.click();
    await page.waitForTimeout(500);
  }
  return page.locator("[data-content-creation-croquis]");
}

async function waitForGenerator(page: Page) {
  await page.locator("[data-croquis-dialog]").waitFor();
  await page.locator("[data-stub-marker='Inmueble sujeto']").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_200);
}

const dialog = (page: Page) => page.locator("[data-croquis-dialog]");
const chooseBox = (page: Page, kind: "macro" | "micro") => dialog(page).locator(`[data-croquis-choose='${kind}'] [role='checkbox']`);
const croquisImages = (page: Page) => page.locator("[data-croquis-open]");

async function closeGenerator(page: Page) {
  await page.waitForTimeout(400);
  await dialog(page).locator("[data-slot=dialog-close]").last().click();
  await dialog(page).waitFor({ state: "detached" });
}

async function generate(page: Page, label: string) {
  const button = dialog(page).getByRole("button", { name: label, exact: true });
  await button.click();
  await dialog(page).locator("[data-croquis-done]").waitFor({ timeout: 120_000 });
}

test("video 10.2, 00:40: from the macro croquis both proposals show; marking the micro generates it as an image of its own beside the macro", { skip: SKIP, timeout: 600_000 }, async () => {
  const id = await seed();
  const { page, errors } = await openSection(id, /TERRENO/);

  // A macro first, from «Agregar → Croquis de localización»: the two proposals show, both marked; the micro is unmarked.
  await (await openAddMenu(page)).click();
  await waitForGenerator(page);
  assert.equal(await chooseBox(page, "macro").getAttribute("aria-checked"), "true");
  assert.equal(await chooseBox(page, "micro").getAttribute("aria-checked"), "true");
  await chooseBox(page, "micro").click();
  await generate(page, "Generar croquis de macrolocalización");
  await closeGenerator(page);
  assert.equal(await croquisImages(page).count(), 1);

  // As in the video: «Croquis» of the macro image. Both proposals are there, the micro to mark.
  await croquisImages(page).first().click();
  await waitForGenerator(page);
  await shot(page, "despues-1-desde-el-macro-se-ven-las-dos-propuestas");
  assert.equal(await dialog(page).locator("[data-croquis-frame]").count(), 2);
  assert.match(await dialog(page).locator("[data-croquis-choose-note]").innerText(), /Marca el croquis que quieres generar/);
  assert.equal(await chooseBox(page, "macro").getAttribute("aria-checked"), "true");
  assert.equal(await chooseBox(page, "micro").getAttribute("aria-checked"), "false");

  await dialog(page).getByRole("button", { name: "Proponer macro y micro" }).click();
  await page.waitForTimeout(600);
  assert.match(await dialog(page).locator("[data-croquis-frame='macro']").innerText(), /zoom 13\.25/);
  assert.match(await dialog(page).locator("[data-croquis-frame='micro']").innerText(), /zoom 15/);

  // Only the micro: the macro stays as it is.
  await chooseBox(page, "micro").click();
  await chooseBox(page, "macro").click();
  assert.equal(await chooseBox(page, "micro").getAttribute("aria-checked"), "true");
  assert.equal(await chooseBox(page, "macro").getAttribute("aria-checked"), "false");
  // The micro marked is the one the map frames.
  assert.equal(await dialog(page).locator("[data-croquis-frame-box]").getAttribute("data-croquis-frame-box"), "micro");
  await shot(page, "despues-2-micro-marcado-generar-micro");
  await generate(page, "Generar croquis de microlocalización");
  await closeGenerator(page);

  assert.equal(await croquisImages(page).count(), 2, "the macro and the micro, each an image");
  const titles = await page.locator("input[aria-label='Descripción de la imagen']").evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
  assert.ok(titles.includes("Croquis de macrolocalización") && titles.includes("Croquis de microlocalización"), titles.join(" | "));
  await croquisImages(page).last().scrollIntoViewIfNeeded();
  await shot(page, "despues-3-macro-y-micro-en-el-bloque");
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("video 10.2, 14:12: «Agregar → Croquis de localización» works in DATOS and the croquis lands there", { skip: SKIP, timeout: 600_000 }, async () => {
  const id = await seed();
  const { page, errors } = await openSection(id, /DATOS/);
  const option = await openAddMenu(page);
  await page.waitForTimeout(400);
  await shot(page, "datos-1-agregar-croquis-de-localizacion");
  assert.equal(await option.isDisabled(), false, "the croquis is offered in DATOS");
  await option.click();
  await waitForGenerator(page);
  assert.match(await dialog(page).locator("[data-croquis-controls]").innerText(), /Se coloca en DATOS/i);
  await chooseBox(page, "macro").click();
  await generate(page, "Generar croquis de microlocalización");
  await closeGenerator(page);
  assert.equal(await croquisImages(page).count(), 1);
  await croquisImages(page).first().scrollIntoViewIfNeeded();
  await shot(page, "datos-2-croquis-en-datos");
  assert.deepEqual(errors, []);
  await page.context().close();
});
