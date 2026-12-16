/**
 * Video 8.16 (30 nov 2026), 1:55 to 3:55, in a browser with the real mouse:
 * the boxes of «Comparables en cada mapa» decide the pins on screen and the
 * ones the image prints, each stays as it was left, and the street names are
 * moved and turned on the map itself, where they print.
 *
 * Google refuses its key on localhost, so the page gets a stand-in for the
 * Maps JavaScript API (google-maps-stub.ts): the component, the panel, the
 * server and the stored image are the real ones. Needs a Chromium
 * (E2E_BROWSER, or CHROMIUM_PATH) and a server with GOOGLE_MAPS_API_KEY (any
 * value); skipped without them. E2E_SHOTS=<dir> keeps the screenshots.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import sharp from "sharp";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { COMPARABLE_PIN_COLORS, DEFAULT_CROQUIS_SETTINGS, printedLabels, type CroquisSettings } from "../../src/features/maps/croquis";
import { DEFAULT_HIGHLIGHT_STYLES } from "../../src/features/maps/highlights";
import { frameCenter } from "../../src/features/maps/map-styles";
import { STATIC_MAP_SCALE, STATIC_MAP_SIZE, imagePixel } from "../../src/features/maps/static-map";
import type { ComparableType } from "../../src/features/valuations/calculation/market-types";
import { DEFAULT_FACTOR_SLOTS } from "../../src/features/valuations/calculation/market-types";
import { googleMapsStubScript } from "./google-maps-stub";
import { BASE_URL, call, comparablePayload, createValuation, createWorld, describeCall, marketPayload, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;

const SUBJECT = [20.6344, -103.4024] as const;
const METER = 1 / 111_195;
const at = (north: number, east: number) => [SUBJECT[0] + north * METER, SUBJECT[1] + (east * METER) / Math.cos((SUBJECT[0] * Math.PI) / 180)] as const;
const LINE = "Avenida Inventada";

/** Invented: five of land, five for sale (two far away), four for rent, as in his frame. */
const COMPARABLES: Record<string, (readonly [number, number])[]> = {
  TERRENO_VENTA: [at(350, 300), at(-260, 420), at(420, -520), at(-380, -600), at(120, 640)],
  INMUEBLE_VENTA: [at(-900, 2300), at(700, 2100), at(200, -350), at(-200, 160), at(380, 560)],
  INMUEBLE_RENTA: [at(-420, 200), at(260, -700), at(-120, -420), at(440, 60)],
};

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

async function seed(croquis: Partial<CroquisSettings> = {}) {
  const actor = world.a.admin;
  const id = await createValuation(actor, "Croquis E2E");
  for (const [type, points] of Object.entries(COMPARABLES)) {
    const settings = await call(actor, "PUT", `/api/avaluos/${id}/mercado`, { json: { ...marketPayload, comparableType: type, factorSlots: DEFAULT_FACTOR_SLOTS } });
    assert.equal(settings.status, 200, describeCall("PUT mercado", settings));
    for (const [index, [latitude, longitude]] of points.entries()) {
      const created = await call(actor, "POST", `/api/avaluos/${id}/mercado/comparables?tipo=${type}`, { json: { ...comparablePayload, location: `${type} inventado ${index + 1}`, latitude, longitude } });
      assert.equal(created.status, 201, describeCall("POST comparable", created));
    }
  }
  const placed = await call(actor, "PUT", `/api/avaluos/${id}/ubicacion`, {
    json: {
      location: { point: SUBJECT, address: "Calle Inventada 100, Zapopan", source: "pin" },
      croquis: {
        ...DEFAULT_CROQUIS_SETTINGS,
        // The frames these tests measure pins and names in (macro 15, micro 17): the proposal for a new croquis
        // became 13.25 and 15 with video 9.6, and a croquis framed before keeps its own.
        macro: { offset: [0, 0], zoom: 15 },
        micro: { offset: [0, 0], zoom: 17 },
        includeComparables: true,
        streets: { front: "Avenida Tabachines", streets: [{ name: "Avenida Mariano Otero", category: "principal" }], styles: DEFAULT_HIGHLIGHT_STYLES, names: true },
        lines: [{ id: "l1", color: "#7d10a8", weight: 6, points: [at(-150, 250), at(-190, 420), at(-60, 560)], name: LINE }],
        ...croquis,
      },
    },
  });
  assert.equal(placed.status, 200, describeCall("PUT ubicacion", placed));
  return id;
}

const storedSettings = async (id: string) => (await call(world.a.admin, "GET", `/api/avaluos/${id}/ubicacion`)).data.croquis as CroquisSettings;

async function openPage(id: string) {
  const context = await browser!.newContext({ viewport: { width: 1600, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.admin.token, url: BASE_URL.replace("127.0.0.1", "localhost") }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: googleMapsStubScript(new URL(route.request().url()).searchParams.get("callback")!) }));
  await page.goto(`${BASE_URL.replace("127.0.0.1", "localhost")}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  return { page, errors };
}

/** The Croquis section's own access (macro and micro) or the annex's (map of comparables). */
async function openGenerator(page: Page, comparables = false) {
  const access = page.getByRole("button", { name: comparables ? "Abrir generador del mapa de comparables" : "Abrir generador de croquis" });
  // A click before the page is interactive does nothing: it is tried again.
  for (let attempt = 0; attempt < 20 && !(await access.count()); attempt += 1) {
    await page.getByRole("tab", { name: comparables ? /MAPA COMPARABLES/ : /CROQUIS/ }).click({ timeout: 90_000 });
    await page.waitForTimeout(1000);
  }
  await access.click();
  await page.locator("[data-stub-marker='Inmueble sujeto']").waitFor();
  await page.waitForTimeout(1500);
}

/** Closes the window; with changes that are not in the image it asks, and `answer` is the button pressed. Without `answer`, it must not ask. */
async function closeGenerator(page: Page, answer?: string) {
  await page.waitForTimeout(400);
  await page.locator("[data-croquis-dialog] [data-slot=dialog-close]").last().click();
  if (answer) {
    const dialog = page.locator("[data-croquis-close-dialog]");
    await dialog.getByText("Hay cambios que aún no están en la imagen").waitFor();
    // Its entrance, so the capture shows it.
    await page.waitForTimeout(600);
    await shot(page, `pregunta-${answer.toLowerCase().replaceAll(" ", "-")}`);
    await dialog.getByRole("button", { name: answer }).click();
  }
  await page.locator("[data-croquis-dialog]").waitFor({ state: "detached" });
}

/** How many pins of each market the map shows, by their color. */
const pinsOnScreen = (page: Page) =>
  page.evaluate((colors) => {
    const map = (window as unknown as { __stubMap: { markers: Set<{ options: { icon?: { fillColor?: string } } }> } }).__stubMap;
    const count: Record<string, number> = {};
    for (const [type, color] of Object.entries(colors)) {
      const total = [...map.markers].filter((marker) => marker.options.icon?.fillColor === color).length;
      if (total) count[type] = total;
    }
    return count;
  }, COMPARABLE_PIN_COLORS as Record<string, string>);

const box = (page: Page, kind: string, name: string | RegExp) => page.locator(`[data-comparable-markets-kind='${kind}']`).getByRole("checkbox", { name });
const ticked = async (page: Page, kind: string) =>
  Promise.all(["Incluir comparables", "Terrenos en venta", "Inmuebles en venta", "Inmuebles en renta"].map(async (name) => (await box(page, kind, new RegExp(name)).getAttribute("aria-checked")) === "true"));
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};
const settle = (page: Page) => page.waitForTimeout(1200);

/** The center, on the page, of a name's band and of its handle. */
async function labelOnScreen(page: Page, name: string) {
  return page.evaluate((label) => {
    const map = (window as unknown as { __stubMap: { div: HTMLElement; markers: Set<{ options: { title?: string }; position: unknown }>; toPixel: (at: unknown) => { x: number; y: number } } }).__stubMap;
    const rect = map.div.getBoundingClientRect();
    const find = (title: (value: string) => boolean) => {
      const marker = [...map.markers].find((item) => title(item.options.title ?? ""));
      if (!marker) return null;
      const pixel = map.toPixel(marker.position);
      return { x: rect.left + pixel.x, y: rect.top + pixel.y };
    };
    return { center: find((value) => value.startsWith(`${label}:`)), handle: find((value) => value === `Girar «${label}»`) };
  }, name);
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

/** «Generar», confirming the replacement when asked; the images the server stored, in order. */
async function generate(page: Page, name: string) {
  const bodies: { kind: string; url: string; request: { center: [number, number]; zoom: number; markets?: string[]; includeComparables: boolean } }[] = [];
  const onResponse = async (response: import("playwright-core").Response) => {
    if (response.request().method() === "POST" && /\/croquis$/.test(response.url())) {
      const request = response.request().postDataJSON();
      bodies.push({ kind: request.kind, request, url: (await response.json()).data.image.url });
    }
  };
  page.on("response", onResponse);
  await page.getByRole("button", { name: /^Generar (croquis de localización|mapa de comparables)$/ }).click();
  const replace = page.getByRole("button", { name: "Reemplazar", exact: true });
  await Promise.race([replace.waitFor().then(() => replace.click()), page.locator("[data-croquis-done]").waitFor()]).catch(() => undefined);
  await page.locator("[data-croquis-done]").waitFor({ timeout: 60_000 });
  page.off("response", onResponse);
  return Promise.all(bodies.map(async (item) => {
    const response = await fetch(new URL(item.url, BASE_URL), { headers: { cookie: `${AUTH_SESSION_COOKIE}=${world.a.admin.token}` } });
    // Local storage: a built server does not serve the files written after it started; they are on disk.
    const jpeg = response.headers.get("content-type")?.startsWith("image/") ? Buffer.from(await response.arrayBuffer()) : readFileSync(join("public", item.url));
    if (SHOTS) writeFileSync(join(SHOTS, `${name}-${item.kind}.jpg`), jpeg);
    return { ...item, jpeg };
  }));
}

/** Whether the stored image has this comparable's circle where it falls; null when it falls out of it or under something. */
async function printedPins(image: { jpeg: Buffer; request: { center: [number, number]; zoom: number } }) {
  const { data, info } = await sharp(image.jpeg).raw().toBuffer({ resolveWithObject: true });
  const printed: Record<string, number> = {};
  for (const [type, points] of Object.entries(COMPARABLES)) {
    const color = [1, 3, 5].map((index) => parseInt(COMPARABLE_PIN_COLORS[type as ComparableType].slice(index, index + 2), 16));
    for (const point of points) {
      // Left of the center: the number sits to the right of the circle.
      const { x, y } = imagePixel(image.request.center, image.request.zoom, point);
      const px = Math.round((x - 5) * STATIC_MAP_SCALE);
      const py = Math.round(y * STATIC_MAP_SCALE);
      if (px < 0 || py < 0 || px >= info.width || py >= info.height) continue;
      const offset = (py * info.width + px) * info.channels;
      if (color.every((value, index) => Math.abs(data[offset + index] - value) < 40)) printed[type] = (printed[type] ?? 0) + 1;
    }
  }
  return printed;
}

test("the boxes of each map: the pins on screen are the ones the image prints, and each box stays as it was left", { skip: SKIP, timeout: 240_000 }, async (t) => {
  const id = await seed();
  const { page, errors } = await openPage(id);
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  assert.deepEqual(await pinsOnScreen(page), { TERRENO_VENTA: 5, INMUEBLE_VENTA: 5, INMUEBLE_RENTA: 4 });
  await shot(page, "01-todos");

  // His frame at 2:45: only «Inmuebles en venta» ticked.
  await box(page, "macro", /Terrenos en venta/).click();
  await box(page, "macro", /Inmuebles en renta/).click();
  assert.deepEqual(await pinsOnScreen(page), { INMUEBLE_VENTA: 5 }, "the green and the purple pins leave at once");
  assert.deepEqual(await ticked(page, "macro"), [true, false, true, false]);
  assert.deepEqual(await ticked(page, "micro"), [true, true, true, true], "the micro keeps its own");
  assert.match(await page.locator("[data-comparables-outside='macro']").innerText(), /^2 de 5 comparables quedan fuera de este encuadre: Inmuebles en venta: C-1, C-2\./);
  await settle(page);
  assert.deepEqual(await ticked(page, "macro"), [true, false, true, false], "after saving, as he left them");
  await shot(page, "02-solo-inmuebles-en-venta");

  // Unticking the last one used to bring the three back.
  await box(page, "macro", /Inmuebles en venta/).click();
  assert.deepEqual(await ticked(page, "macro"), [false, false, false, false]);
  assert.deepEqual(await pinsOnScreen(page), {});
  assert.equal(await page.locator("[data-comparables-outside='macro']").count(), 0);
  await settle(page);
  assert.deepEqual(await ticked(page, "macro"), [false, false, false, false]);
  await shot(page, "03-ninguno");
  await box(page, "macro", /Incluir comparables/).click();
  assert.deepEqual(await ticked(page, "macro"), [true, false, true, false], "«Incluir comparables» brings back his choice");
  assert.deepEqual(await pinsOnScreen(page), { INMUEBLE_VENTA: 5 });

  // The micro shows its own pins when the map frames it, and changes alone.
  await page.locator("[data-croquis-frame='micro']").getByRole("button", { name: "Encuadrar en el mapa" }).click();
  await settle(page);
  assert.deepEqual(await pinsOnScreen(page), { TERRENO_VENTA: 5, INMUEBLE_VENTA: 5, INMUEBLE_RENTA: 4 });
  await box(page, "micro", /Inmuebles en venta/).click();
  assert.deepEqual(await pinsOnScreen(page), { TERRENO_VENTA: 5, INMUEBLE_RENTA: 4 });
  assert.deepEqual(await ticked(page, "macro"), [true, false, true, false]);
  await shot(page, "04-micro-sus-casillas");
  await page.locator("[data-croquis-frame='macro']").getByRole("button", { name: "Encuadrar en el mapa" }).click();
  await settle(page);
  assert.deepEqual(await pinsOnScreen(page), { INMUEBLE_VENTA: 5 });
  // «Encuadrar los comparables» fits the five it carries, not the fourteen.
  await page.locator("[data-croquis-frame='macro']").getByRole("button", { name: "Encuadrar los comparables" }).click();
  await settle(page);
  assert.equal(await page.locator("[data-comparables-outside='macro']").count(), 0);
  await shot(page, "05-encuadrados");

  const images = await generate(page, "06-imagen");
  const macro = images.find((image) => image.kind === "macro")!;
  const micro = images.find((image) => image.kind === "micro")!;
  assert.deepEqual(await printedPins(macro), { INMUEBLE_VENTA: 5 });
  assert.equal((await printedPins(micro)).INMUEBLE_VENTA, undefined);
  await shot(page, "06-generado");

  // Saved and opened again, everything is as he left it.
  await closeGenerator(page);
  await page.getByRole("button", { name: /^(Guardar cambios|Cambios pendientes)/ }).click();
  await page.waitForTimeout(3000);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openGenerator(page);
  assert.deepEqual(await ticked(page, "macro"), [true, false, true, false]);
  assert.deepEqual(await ticked(page, "micro"), [true, true, false, true]);
  assert.deepEqual(await pinsOnScreen(page), { INMUEBLE_VENTA: 5 });
  await shot(page, "07-reabierto");

  // A change made on a croquis already in the document, closed without generating, is also as he left it.
  await box(page, "macro", /Terrenos en venta/).click();
  await closeGenerator(page, "Cerrar y conservar los cambios");
  await openGenerator(page);
  assert.deepEqual(await ticked(page, "macro"), [true, true, true, false]);
  assert.deepEqual(await ticked(page, "micro"), [true, true, false, true]);
  assert.deepEqual(await pinsOnScreen(page), { TERRENO_VENTA: 5, INMUEBLE_VENTA: 5 });
  await shot(page, "07b-cerrado-sin-generar");

  // Opened from its image («Croquis»), as he does, the same boxes.
  await closeGenerator(page);
  await page.getByRole("button", { name: "Croquis", exact: true }).first().click();
  await page.locator("[data-stub-marker='Inmueble sujeto']").waitFor();
  await page.waitForTimeout(1500);
  assert.deepEqual(await ticked(page, "macro"), [true, true, true, false]);
  assert.equal(await page.locator("[data-comparable-markets-kind='micro']").count(), 0);
  assert.deepEqual(await pinsOnScreen(page), { TERRENO_VENTA: 5, INMUEBLE_VENTA: 5 });
  await box(page, "macro", /Terrenos en venta/).click();
  assert.deepEqual(await pinsOnScreen(page), { INMUEBLE_VENTA: 5 });
  await shot(page, "07c-desde-su-imagen");

  // The map of comparables has its own boxes. Back to what its image has: nothing to ask.
  await closeGenerator(page);
  await openGenerator(page, true);
  assert.deepEqual(await ticked(page, "comparables"), [true, true, true, true]);
  await box(page, "comparables", /Terrenos en venta/).click();
  assert.deepEqual(await pinsOnScreen(page), { INMUEBLE_VENTA: 5, INMUEBLE_RENTA: 4 });
  await settle(page);
  const [map] = await generate(page, "08-imagen");
  assert.deepEqual(await printedPins(map), { INMUEBLE_VENTA: 5, INMUEBLE_RENTA: 4 });
  await shot(page, "08-mapa-de-comparables");
  await closeGenerator(page);
  await page.getByRole("button", { name: /^(Guardar cambios|Cambios pendientes)/ }).click();
  await page.waitForTimeout(3000);
  if (SHOTS) {
    await page.getByRole("tab", { name: /CROQUIS/ }).click();
    await page.getByLabel("Modo de vista del espacio de trabajo").locator("label, button, [role=radio]").nth(1).click().catch(() => undefined);
    await page.getByLabel("Diseño de formulario y vista").locator("label, button, [role=radio]").nth(1).click().catch(() => undefined);
    await page.waitForTimeout(4000);
    await page.locator("article img[alt*='macro' i]").first().scrollIntoViewIfNeeded().catch(() => undefined);
    await shot(page, "09-dos-ventanas");
    await page.goto(`${BASE_URL.replace("127.0.0.1", "localhost")}/avaluos/${id}/dictamen`, { waitUntil: "networkidle", timeout: 90_000 });
    await page.getByRole("img", { name: /macrolocalización/i }).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await shot(page, "09-dictamen");
  }
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("the names are moved and turned on the map with the mouse, and the image prints them there", { skip: SKIP, timeout: 240_000 }, async (t) => {
  // Two names in the micro frame placed first, so what moves is only what the mouse moves.
  const id = await seed({ includeComparables: false });
  const { page, errors } = await openPage(id);
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  assert.equal(await page.locator("[data-croquis-labels]").count(), 0, "the small «Letreros» window is gone");

  // The free line's name: moved, then turned with its handle.
  const before = await labelOnScreen(page, LINE);
  assert.ok(before.center && before.handle, "the name and its handle are on the map");
  const target = { x: before.center.x - 60, y: before.center.y + 70 };
  await drag(page, before.center, target);
  const moved = await labelOnScreen(page, LINE);
  assert.ok(Math.hypot(moved.center!.x - target.x, moved.center!.y - target.y) < 1, "it stays where it was left");
  await shot(page, "10-movido");
  const pointer = { x: moved.center!.x + 60, y: moved.center!.y - 60 };
  // Half way through, the band already shows the angle.
  await page.mouse.move(moved.handle!.x, moved.handle!.y);
  await page.mouse.down();
  await page.mouse.move(pointer.x, pointer.y, { steps: 6 });
  await shot(page, "11-girando");
  await page.mouse.up();
  await settle(page);
  const toolbar = page.locator(`[data-croquis-label-toolbar="${LINE}"]`);
  assert.equal(await toolbar.getByLabel("Ángulo").inputValue(), "-45");
  await shot(page, "12-girado");
  const placement = (await storedSettings(id)).labels.macro!.find((item) => item.name === LINE)!;
  assert.ok(Math.abs(placement.angle + 45) < 1, `saved at ${placement.angle}°`);
  assert.equal((await storedSettings(id)).labels.micro?.length ?? 0, 0, "the micro keeps its own names");

  // A street's name too, without moving the other.
  const street = "Avenida Tabachines";
  const own = await labelOnScreen(page, street);
  assert.ok(own.center && own.handle);
  await drag(page, own.handle, { x: own.center.x + 10, y: own.center.y + 80 });
  await settle(page);
  const angles = new Map((await storedSettings(id)).labels.macro!.map((item) => [item.name, item.angle]));
  assert.ok(Math.abs(angles.get(street)! - (Math.atan2(80, 10) * 180) / Math.PI) < 1.5, `${angles.get(street)}°`);
  assert.equal(angles.get(LINE), placement.angle);

  // The keyboard and the way back, with undo.
  await page.locator(`[data-croquis-label-toolbar="${street}"]`).getByRole("button", { name: "Seguir la calle" }).click();
  await settle(page);
  assert.deepEqual((await storedSettings(id)).labels.macro!.map((item) => item.name), [LINE]);
  const again = await labelOnScreen(page, LINE);
  await page.mouse.click(again.center!.x, again.center!.y);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("]");
  await settle(page);
  const nudged = await labelOnScreen(page, LINE);
  assert.ok(Math.abs(nudged.center!.x - again.center!.x - 2) < 0.5);
  assert.equal(await toolbar.getByLabel("Ángulo").inputValue(), "-40");
  await page.getByRole("button", { name: "Todos siguen su calle" }).click();
  await settle(page);
  assert.deepEqual((await storedSettings(id)).labels.macro, []);
  await page.getByRole("button", { name: "Deshacer" }).last().click();
  await settle(page);
  assert.equal((await storedSettings(id)).labels.macro!.length, 1);

  // Closed right after a move: the last one is saved too.
  const last = await labelOnScreen(page, LINE);
  await drag(page, last.center!, { x: last.center!.x - 40, y: last.center!.y });
  await closeGenerator(page);
  await settle(page);
  const kept = (await storedSettings(id)).labels.macro!.find((item) => item.name === LINE)!;
  const settings = await storedSettings(id);
  const shown = imagePixel(frameCenter(settings.macro, SUBJECT), settings.macro.zoom, kept.point);
  assert.ok(shown.x > 0 && shown.x < STATIC_MAP_SIZE.width && kept.point[1] < placement.point[1], "the move made just before closing is kept");
  await openGenerator(page);
  const reopened = await labelOnScreen(page, LINE);
  assert.ok(Math.abs(reopened.center!.x - (last.center!.x - 40)) < 1.5);
  await shot(page, "12b-reabierto");

  // What is on the map is what prints: every name where the image draws it.
  await page.getByRole("checkbox", { name: "Ver como se imprime" }).click();
  await page.waitForFunction(() => (document.querySelector("[data-croquis-base]") as HTMLImageElement | null)?.naturalWidth === 1280 || (document.querySelector("[data-croquis-base]") as HTMLImageElement | null)?.naturalWidth === 640, null, { timeout: 60_000 });
  await page.waitForTimeout(500);
  await shot(page, "13-como-se-imprime");
  const onScreen = { [LINE]: await labelOnScreen(page, LINE), [street]: await labelOnScreen(page, street) };
  const frame = await page.locator("[data-croquis-frame-box]").boundingBox();
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "14-recuadro-en-pantalla.png"), clip: frame! });
  const [image] = await generate(page, "14-imagen");
  const request = image.request as unknown as { center: [number, number]; zoom: number; labels: { name: string; point: [number, number]; angle: number }[] };
  for (const [name, screen] of Object.entries(onScreen)) {
    const label = request.labels.find((item) => item.name === name)!;
    const [printed] = printedLabels(request.center, request.zoom, [{ ...label, color: "#000000", size: 11 }]);
    const pixel = imagePixel(request.center, request.zoom, printed.at);
    assert.ok(Math.hypot(screen.center!.x - frame!.x - pixel.x, screen.center!.y - frame!.y - pixel.y) < 1.5, `${name}: on screen and on the image`);
    // The white band is there in the stored image, at its angle: two points along it, off the letters' line.
    const { data, info } = await sharp(image.jpeg).raw().toBuffer({ resolveWithObject: true });
    const cos = Math.cos((label.angle * Math.PI) / 180);
    const sin = Math.sin((label.angle * Math.PI) / 180);
    for (const along of [-printed.width / 2 + 8, printed.width / 2 - 8]) {
      const x = Math.round((pixel.x + along * cos - 5.6 * sin) * STATIC_MAP_SCALE);
      const y = Math.round((pixel.y + along * sin + 5.6 * cos) * STATIC_MAP_SCALE);
      const offset = (y * info.width + x) * info.channels;
      assert.ok([0, 1, 2].every((index) => data[offset + index] > 225), `${name}: its band at ${along.toFixed(0)} px (${data[offset]},${data[offset + 1]},${data[offset + 2]})`);
    }
  }
  assert.deepEqual(errors, []);
  await page.context().close();
});

/** The images as the valuations worked on before have them: their markers say only the kind, the frame and the names. */
async function withOldMarkers(id: string) {
  const { IdVersionTrabajo } = await prisma.avaluo.findFirstOrThrow({ where: { UIdentificadorPublico: id }, select: { IdVersionTrabajo: true } });
  let stripped = 0;
  for (const section of await prisma.seccionDocumento.findMany({ where: { IdVersionAvaluo: IdVersionTrabajo! }, select: { IdSeccionDocumento: true, JConfiguracion: true } })) {
    const text = JSON.stringify(section.JConfiguracion, function (this: unknown, key, value) {
      if (key !== "croquis" || typeof value !== "object" || value === null || !("kind" in value)) return value;
      stripped += 1;
      const { kind, frame, labels } = value as Record<string, unknown>;
      return { kind, frame, labels };
    });
    await prisma.seccionDocumento.update({ where: { IdSeccionDocumento: section.IdSeccionDocumento }, data: { JConfiguracion: JSON.parse(text ?? "null") ?? undefined } });
  }
  return stripped;
}

const pendingOf = async (page: Page) => {
  const notice = page.locator("[data-croquis-pending]");
  return (await notice.count()) ? Promise.all((await notice.locator("li").all()).map((item) => item.innerText())) : [];
};

test("nothing arranged on a generated croquis is lost on closing: it is kept, said, discarded with undo or generated", { skip: SKIP, timeout: 300_000 }, async (t) => {
  const id = await seed();
  const { page, errors } = await openPage(id);
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  await generate(page, "20-imagen");
  assert.deepEqual(await pendingOf(page), [], "just generated");
  await closeGenerator(page);
  await page.getByRole("button", { name: /^(Guardar cambios|Cambios pendientes)/ }).click();
  await page.waitForTimeout(3000);
  const openImage = async (index = 0) => {
    await page.getByRole("button", { name: "Croquis", exact: true }).nth(index).click();
    await page.locator("[data-stub-marker='Inmueble sujeto']").waitFor();
    await page.waitForTimeout(1500);
  };

  // Opened and closed without touching anything: no question.
  await openImage();
  assert.deepEqual(await pendingOf(page), []);
  await closeGenerator(page);

  // A name turned, the frame moved, a box and the width of the streets.
  await openImage();
  const start = await labelOnScreen(page, LINE);
  await drag(page, start.handle!, { x: start.center!.x + 60, y: start.center!.y - 60 });
  await page.mouse.move(400, 800);
  await drag(page, { x: 400, y: 800 }, { x: 440, y: 770 });
  await box(page, "macro", /Terrenos en venta/).click();
  await page.getByLabel("Grosor de calle de frente").fill("9");
  await settle(page);
  assert.deepEqual(await pendingOf(page), ["Macrolocalización: encuadre, letreros, comparables y calles resaltadas."]);
  await page.locator("[data-croquis-pending]").scrollIntoViewIfNeeded();
  await shot(page, "21-cambios-pendientes");
  const left = { line: await labelOnScreen(page, LINE), boxes: await ticked(page, "macro"), pins: await pinsOnScreen(page) };
  // Closed at once after another move, the question first; «Seguir editando» stays.
  await page.locator("[data-croquis-dialog] [data-slot=dialog-close]").last().click();
  await page.getByRole("button", { name: "Seguir editando" }).click();
  assert.equal(await page.locator("[data-croquis-dialog]").count(), 1);
  await page.waitForTimeout(500);
  await closeGenerator(page, "Cerrar y conservar los cambios");

  const asLeft = async (why: string) => {
    const line = await labelOnScreen(page, LINE);
    assert.ok(Math.hypot(line.center!.x - left.line.center!.x, line.center!.y - left.line.center!.y) < 1.5 && Math.hypot(line.handle!.x - left.line.handle!.x, line.handle!.y - left.line.handle!.y) < 1.5, why);
    assert.deepEqual([await ticked(page, "macro"), await pinsOnScreen(page)], [left.boxes, left.pins], why);
    assert.deepEqual(await pendingOf(page), ["Macrolocalización: encuadre, letreros, comparables y calles resaltadas."], why);
  };
  // Right after closing, and after loading the page again.
  await openImage();
  await asLeft("reopened");
  await shot(page, "22-reabierto-pendiente");
  await closeGenerator(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: /CROQUIS/ }).click({ timeout: 90_000 });
  await openGenerator(page);
  await asLeftFromSection();
  await closeGenerator(page);
  async function asLeftFromSection() {
    // The section's access names each one: the micro shares the streets only.
    assert.deepEqual(await pendingOf(page), ["Macrolocalización: encuadre, letreros, comparables y calles resaltadas.", "Microlocalización: calles resaltadas."]);
  }

  // Discarded: as its image; «Deshacer» brings it all back.
  await openImage();
  await asLeft("after the reload");
  await box(page, "macro", /Inmuebles en renta/).click();
  await settle(page);
  await closeGenerator(page, "Descartar cambios");
  await page.getByText("Cambios descartados").waitFor();
  await openImage();
  assert.deepEqual(await ticked(page, "macro"), [true, true, true, true]);
  assert.deepEqual(await pendingOf(page), ["Macrolocalización: calles resaltadas."], "the streets changed another day are the whole valuation's");
  const back = await labelOnScreen(page, LINE);
  assert.ok(Math.hypot(back.center!.x - start.center!.x, back.center!.y - start.center!.y) < 1.5 && Math.hypot(back.handle!.x - start.handle!.x, back.handle!.y - start.handle!.y) < 1.5, "the name and the frame are the image's");
  await shot(page, "23-descartado");
  await page.getByRole("button", { name: "Deshacer" }).last().click();
  await page.waitForTimeout(3000);
  assert.deepEqual(await ticked(page, "macro"), [true, false, true, false]);
  assert.match((await pendingOf(page))[0], /encuadre, letreros, comparables/);
  await shot(page, "24-descarte-deshecho");

  // «Generar ahora» when closing: the image takes them and nothing is pending.
  const turned = await labelOnScreen(page, LINE);
  await drag(page, turned.center!, { x: turned.center!.x, y: turned.center!.y + 40 });
  await settle(page);
  const stored = page.waitForResponse((response) => response.request().method() === "POST" && /\/croquis$/.test(response.url()));
  await closeGenerator(page, "Generar ahora");
  const request = (await stored).request().postDataJSON();
  assert.deepEqual([request.kind, request.markets], ["macro", ["INMUEBLE_VENTA", "TERRENO_RENTA"]]);
  assert.ok(Math.abs(request.labels.find((item: { name: string }) => item.name === LINE).angle + 45) < 1.5);
  await openImage();
  assert.deepEqual(await pendingOf(page), []);
  await closeGenerator(page);

  // A croquis just added: what is arranged after generating is its own too.
  await openImage();
  await page.getByRole("button", { name: "Generar croquis de localización" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Agregar como croquis nuevo" }).click();
  await page.locator("[data-croquis-done]").waitFor({ timeout: 60_000 });
  await settle(page);
  const added = await labelOnScreen(page, LINE);
  await drag(page, added.handle!, { x: added.center!.x + 80, y: added.center!.y + 10 });
  await settle(page);
  assert.deepEqual(await pendingOf(page), ["Macrolocalización: letreros."]);
  await closeGenerator(page, "Cerrar y conservar los cambios");
  const count = await page.getByRole("button", { name: "Croquis", exact: true }).count();
  const pending: string[][] = [];
  for (let index = 0; index < count; index += 1) {
    await openImage(index);
    pending.push(await pendingOf(page));
    await closeGenerator(page);
  }
  assert.equal(pending.filter((items) => items.join() === "Macrolocalización: letreros.").length, 1, JSON.stringify(pending));
  assert.deepEqual(pending[0], [], "the first macro is not touched");
  await page.getByRole("button", { name: /^(Guardar cambios|Cambios pendientes)/ }).click();
  await page.waitForTimeout(2500);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("a croquis generated before this keeps its changes too, and says which", { skip: SKIP, timeout: 240_000 }, async (t) => {
  const id = await seed();
  const { page, errors } = await openPage(id);
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  await generate(page, "30-imagen");
  await closeGenerator(page);
  await page.getByRole("button", { name: /^(Guardar cambios|Cambios pendientes)/ }).click();
  await page.waitForTimeout(3000);
  assert.ok((await withOldMarkers(id)) >= 2);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openGenerator(page);
  assert.deepEqual(await pendingOf(page), []);
  assert.deepEqual(await ticked(page, "macro"), [true, true, true, true]);
  const start = await labelOnScreen(page, LINE);
  await box(page, "macro", /Terrenos en venta/).click();
  await drag(page, start.center!, { x: start.center!.x - 50, y: start.center!.y + 60 });
  await page.getByLabel("Grosor de calle de frente").fill("9");
  await settle(page);
  await closeGenerator(page, "Cerrar y conservar los cambios");
  await openGenerator(page);
  assert.deepEqual(await pendingOf(page), ["Macrolocalización: letreros, comparables y calles resaltadas.", "Microlocalización: calles resaltadas."]);
  assert.deepEqual(await ticked(page, "macro"), [true, false, true, true]);
  const kept = await labelOnScreen(page, LINE);
  assert.ok(Math.hypot(kept.center!.x - start.center!.x + 50, kept.center!.y - start.center!.y - 60) < 1.5);
  await shot(page, "31-croquis-de-antes");
  await page.locator("[data-croquis-pending]").getByRole("button", { name: "Descartar cambios" }).click();
  await page.getByText("Cambios descartados").waitFor();
  await page.waitForTimeout(3000);
  assert.deepEqual(await ticked(page, "macro"), [true, true, true, true]);
  assert.ok(!(await pendingOf(page)).join().includes("letreros"));
  assert.deepEqual(errors, []);
  await page.context().close();
});

const UNDER = "Calle Debajo";
/** One invented street under every point of the map: whatever goes through a name lands on it. */
async function streetEverywhere(page: Page) {
  const ways = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, n: UNDER, r: 1, g: [at((index - 30) * 45, -2600), at((index - 30) * 45, 2600)] }));
  await page.route("**/api/mapas/calles?**", (route) => route.fulfill({ json: { data: { ways } } }));
}
/** The name in the note beside the mouse (since video 9.6 it is ours, not Google's bubble), or "" when none shows. */
const bubble = async (page: Page) => {
  const note = page.locator("[data-croquis-tip]");
  return (await note.isVisible()) ? (await note.locator("[data-croquis-tip-name]").innerText()).trim() : "";
};

test("a click on a name, on its handle or ending a drag never reaches the street under it (1 Dec 2026)", { skip: SKIP, timeout: 240_000 }, async (t) => {
  // At the zoom this was written for (the default became 13.25 with video 9.6): the name and the streets under it at their distances.
  const id = await seed({ includeComparables: false, macro: { offset: [0, 0], zoom: 15 } });
  const { page, errors } = await openPage(id);
  await streetEverywhere(page);
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  const painted = async () => {
    await settle(page);
    return (await storedSettings(id)).streets.streets.map((street) => street.name);
  };
  const before = await painted();
  const toolbar = page.locator(`[data-croquis-label-toolbar="${LINE}"]`);

  // Over the street, its bubble; over the name that lies on it, none.
  const label = (await labelOnScreen(page, LINE)).center!;
  await page.mouse.move(label.x, label.y - 120);
  assert.equal(await bubble(page), UNDER);
  await page.mouse.move(label.x, label.y, { steps: 12 });
  assert.equal(await bubble(page), "", "on the name");
  await page.mouse.click(label.x, label.y);
  await toolbar.waitFor();
  await page.waitForTimeout(400);
  assert.equal(await bubble(page), "", "selecting the name opens no bubble");
  await page.mouse.move(label.x + 1, label.y + 1);
  assert.equal(await bubble(page), "");
  await shot(page, "40-letrero-elegido");
  assert.equal(await toolbar.count(), 1, "and the map does not take the selection away");
  assert.deepEqual(await painted(), before);

  // Its handle.
  const { handle } = await labelOnScreen(page, LINE);
  await page.mouse.move(handle!.x, handle!.y, { steps: 6 });
  await page.mouse.click(handle!.x, handle!.y);
  await page.waitForTimeout(300);
  assert.equal(await bubble(page), "", "the handle");
  assert.deepEqual(await painted(), before);

  // The click that ends a drag: of the name, and of its handle released where the handle will not stay.
  await drag(page, label, { x: label.x - 70, y: label.y + 60 });
  assert.equal(await bubble(page), "", "moving the name");
  await page.mouse.move(label.x - 70, label.y + 61);
  assert.equal(await bubble(page), "");
  await page.waitForTimeout(300);
  const moved = await labelOnScreen(page, LINE);
  assert.ok(Math.hypot(moved.center!.x - label.x + 70, moved.center!.y - label.y - 60) < 1.5);
  await drag(page, moved.handle!, { x: moved.center!.x + 130, y: moved.center!.y - 130 });
  await page.mouse.move(moved.center!.x + 131, moved.center!.y - 130);
  await page.waitForTimeout(300);
  assert.equal(await bubble(page), "", "turning the name");
  await shot(page, "41-letrero-girado");
  assert.equal(await toolbar.count(), 1);
  assert.deepEqual(await painted(), before);

  // The streets still answer, once the mouse is on them.
  await page.mouse.move(label.x - 40, label.y - 150, { steps: 4 });
  assert.equal(await bubble(page), UNDER);
  await page.mouse.click(label.x - 40, label.y - 150);
  assert.ok((await painted()).includes(UNDER));
  await page.mouse.click(label.x - 40, label.y - 150);
  assert.ok(!(await painted()).includes(UNDER));

  // The subject's pin, dragged, paints nothing either.
  const pin = (await page.locator("[data-stub-marker='Inmueble sujeto']").boundingBox())!;
  await drag(page, { x: pin.x + 15, y: pin.y + 15 }, { x: pin.x + 45, y: pin.y + 15 });
  await page.waitForTimeout(600);
  assert.ok(!(await painted()).includes(UNDER), "the pin's drag");
  assert.deepEqual(errors, []);
  await page.context().close();
});

/** Where each control of the panel is on the screen, in pixels; the buttons of the notices are not controls to miss. */
const controls = (page: Page) =>
  page.evaluate(() => {
    const panel = document.querySelector("[data-croquis-generator]")!.children[1];
    const tops: Record<string, number> = {};
    for (const element of panel.querySelectorAll<HTMLElement>("button, input:not([aria-hidden]), select, [role=checkbox]")) {
      if (element.closest("[data-croquis-pending], [data-croquis-done], [data-croquis-status], [data-comparables-outside]")) continue;
      const group = element.closest<HTMLElement>("[data-comparable-markets-kind], [data-croquis-frame]");
      const own = element.getAttribute("aria-label") || element.closest("label")?.innerText.replace(/\s+/g, " ").trim() || element.innerText.trim() || element.id;
      const key = `${group?.dataset.comparableMarketsKind ?? group?.dataset.croquisFrame ?? ""} ${own}`.trim();
      if (key) tops[key] = Math.round(element.getBoundingClientRect().top);
    }
    return tops;
  });
const movedControls = (before: Record<string, number>, after: Record<string, number>) =>
  Object.keys(before).filter((key) => key in after && Math.abs(after[key] - before[key]) > 1).map((key) => `${key}: ${before[key]} → ${after[key]}`);

test("no notice of the panel moves the controls while he works (1 Dec 2026)", { skip: SKIP, timeout: 300_000 }, async (t) => {
  for (const viewport of [{ width: 1600, height: 950 }, { width: 1366, height: 700 }]) {
    const id = await seed();
    const { page, errors } = await openPage(id);
    await page.setViewportSize(viewport);
    // The streets take their time, as with a slow line: what arrives late moves nothing either.
    await page.route("**/api/mapas/calles?**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      await route.continue();
    });
    await openGenerator(page);
    if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
    const size = `${viewport.height}`;
    await page.getByText("Buscando las calles alrededor del inmueble…").waitFor();
    const loading = await controls(page);
    await page.getByText("Buscando las calles alrededor del inmueble…").waitFor({ state: "detached" });
    await settle(page);
    assert.deepEqual(movedControls(loading, await controls(page)), [], "the streets arrived");
    await page.unroute("**/api/mapas/calles?**");
    await generate(page, `50-imagen-${size}`);
    assert.deepEqual(await pendingOf(page), []);
    await shot(page, `50-recien-generado-${size}`);

    // Two clicks in a row at the same place are two clicks on the same box.
    const firstBox = box(page, "macro", /Inmuebles en venta/);
    await firstBox.scrollIntoViewIfNeeded();
    const cleanMap = page.getByRole("checkbox", { name: "Mapa limpio" });
    const cleanBefore = await cleanMap.getAttribute("aria-checked");
    const spot = (await firstBox.boundingBox())!;
    let start = await controls(page);
    await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await settle(page);
    assert.deepEqual(await pendingOf(page), ["Macrolocalización: comparables."]);
    assert.deepEqual(movedControls(start, await controls(page)), [], "the pending notice");
    await shot(page, `51-con-aviso-${size}`);
    await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await settle(page);
    assert.deepEqual(await ticked(page, "macro"), [true, true, true, true], "the second click is on the same box");
    assert.equal(await cleanMap.getAttribute("aria-checked"), cleanBefore);
    assert.deepEqual(movedControls(start, await controls(page)), [], "the notice gone");

    // Out of the frame, the satellite view, the other croquis on the map.
    const include = box(page, "macro", /Incluir comparables/);
    await include.scrollIntoViewIfNeeded();
    start = await controls(page);
    await include.click();
    await settle(page);
    assert.deepEqual(movedControls(start, await controls(page)), [], "no comparables: nothing out of the frame");
    await include.click();
    const closer = page.getByRole("button", { name: "Acercar un cuarto de zoom (Macrolocalización)" });
    await closer.scrollIntoViewIfNeeded();
    start = await controls(page);
    for (let step = 0; step < 4; step += 1) await closer.click();
    await settle(page);
    assert.equal(await page.locator("[data-comparables-outside='macro']").count(), 1);
    assert.deepEqual(movedControls(start, await controls(page)), [], "comparables out of the frame");
    const other = page.locator("[data-croquis-frame='micro']").getByRole("button", { name: "Encuadrar en el mapa" });
    await other.scrollIntoViewIfNeeded();
    start = await controls(page);
    await other.click();
    await settle(page);
    assert.deepEqual(movedControls(start, await controls(page)), [], "the other croquis on the map");
    const view = page.getByLabel("Vista en pantalla");
    await view.scrollIntoViewIfNeeded();
    start = await controls(page);
    await view.selectOption("satellite");
    await page.locator("[data-satellite-notice]").waitFor();
    assert.deepEqual(movedControls(start, await controls(page)), [], "the satellite notice");
    await shot(page, `52-satelite-y-fuera-${size}`);
    await view.selectOption("roadmap");
    await page.locator("[data-croquis-frame='macro']").getByRole("button", { name: "Encuadrar en el mapa" }).click();
    await settle(page);

    // The same at the end of the panel: a line chosen, a name left out of the box.
    const toEnd = () => page.locator("[data-croquis-generator] > div").nth(1).evaluate((panel) => {
      for (const element of [panel, ...panel.children]) element.scrollTop = element.scrollHeight;
    });
    await toEnd();
    const line = page.getByRole("button", { name: /^Trazo 1/ });
    await line.scrollIntoViewIfNeeded();
    start = await controls(page);
    await line.click();
    await settle(page);
    assert.deepEqual(movedControls(start, await controls(page)), [], "a line chosen");
    await line.click();
    await page.getByRole("button", { name: "Alejar un cuarto de zoom (Macrolocalización)" }).click();
    await settle(page);
    const frame = (await page.locator("[data-croquis-frame-box]").boundingBox())!;
    const name = (await labelOnScreen(page, LINE)).center!;
    await toEnd();
    start = await controls(page);
    await drag(page, name, { x: frame.x + 200, y: frame.y + frame.height + 30 });
    await settle(page);
    assert.equal(await page.locator("[data-labels-outside]").count(), 1);
    await shot(page, `53-letrero-fuera-${size}`);
    assert.deepEqual(movedControls(start, await controls(page)), [], "a name out of the box");
    assert.match((await pendingOf(page)).join(), /letreros/);
    // The drag may end over a message, or past the edge of the window: it is not a click outside, and nothing asks to close.
    assert.equal(await page.locator("[data-croquis-close-dialog]").count(), 0);
    const onEdge = { x: frame.x + 300, y: viewport.height - 4 };
    await drag(page, (await labelOnScreen(page, LINE)).center!, onEdge);
    await settle(page);
    assert.equal(await page.locator("[data-croquis-close-dialog]").count(), 0);

    // «Descartar cambios» is in the same strip.
    await page.locator("[data-croquis-pending]").getByRole("button", { name: "Descartar cambios" }).click();
    await page.getByText("Cambios descartados").waitFor();
    await page.waitForTimeout(2000);
    assert.ok(!(await pendingOf(page)).join().includes("letreros"));
    assert.deepEqual(errors, []);
    await page.context().close();
  }
});

/** Video 9.6 (3 Dec 2026), 9:07 to 15:30: three invented streets, the subject facing one of them. */
const FRONT = "Calle Frente Inventada";
const NORTH = "Avenida Norte Inventada";
const SOUTH = "Calle Sur Inventada";
async function threeStreets(page: Page) {
  const ways = [
    { id: 1, n: FRONT, r: 4, g: [at(-25, -2500), at(-25, 2500)] },
    { id: 2, n: NORTH, r: 1, g: [at(600, -2500), at(600, 2500)] },
    { id: 3, n: SOUTH, r: 4, g: [at(-700, -2500), at(-700, 2500)] },
  ];
  await page.route("**/api/mapas/calles?**", (route) => route.fulfill({ json: { data: { ways } } }));
}

/** Where a point of the map is on the page. */
const onPage = (page: Page, point: readonly [number, number]) =>
  page.evaluate((target) => {
    const map = (window as unknown as { __stubMap: { div: HTMLElement; toPixel: (at: unknown) => { x: number; y: number } } }).__stubMap;
    const rect = map.div.getBoundingClientRect();
    const pixel = map.toPixel({ lat: () => target[0], lng: () => target[1] });
    return { x: rect.left + pixel.x, y: rect.top + pixel.y };
  }, point as [number, number]);

test("video 9.6: the street's note only informs, a street taken away stays away, and the croquis has two clear buttons", { skip: SKIP, timeout: 300_000 }, async (t) => {
  const id = await seed({
    includeComparables: false,
    lines: [],
    streets: { front: FRONT, streets: [{ name: NORTH, category: "principal" }], styles: DEFAULT_HIGHLIGHT_STYLES, names: true },
  });
  const { page, errors } = await openPage(id);
  await threeStreets(page);
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  const painted = async () => {
    await settle(page);
    return (await storedSettings(id)).streets.streets.map((street) => street.name);
  };
  assert.deepEqual(await painted(), [NORTH]);

  // 11: over a street, a small note beside the mouse with its name and what a click does; it takes no click.
  const north = await onPage(page, at(600, 700));
  await page.mouse.move(north.x - 30, north.y + 40);
  await page.mouse.move(north.x, north.y, { steps: 6 });
  const note = page.locator("[data-croquis-tip]");
  await note.waitFor();
  assert.equal(await bubble(page), NORTH);
  assert.match(await note.innerText(), /Avenida principal · clic: quitar/);
  assert.equal(await note.evaluate((element) => getComputedStyle(element).pointerEvents), "none");
  const box = (await note.boundingBox())!;
  assert.ok(box.x > north.x || box.x + box.width < north.x || box.y > north.y || box.y + box.height < north.y, "beside the mouse, not under it");
  assert.ok(box.height < 48, `small: ${box.height}px`);
  assert.equal(await page.locator("[data-stub-bubble]").count(), 0, "no Google bubble with its ✕");
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "croquis-letrero-informativo-despues.png") });
  // The click goes to the street under the note: it is taken away, and the note says the next click paints it again.
  await page.mouse.click(north.x, north.y);
  assert.deepEqual(await painted(), []);
  assert.match(await note.innerText(), /Clic: resaltar como avenida principal/);
  await page.getByText(`${NORTH}: ya no se resalta`).waitFor();

  // 12: the subject's pin dragged by mistake brings back no street; its notice undoes the drag.
  const pin = (await page.locator("[data-stub-marker='Inmueble sujeto']").boundingBox())!;
  const before = (await call(world.a.admin, "GET", `/api/avaluos/${id}/ubicacion`)).data.location.point as [number, number];
  await drag(page, { x: pin.x + 15, y: pin.y + 30 }, { x: pin.x + 60, y: pin.y + 30 });
  await page.getByText("Pin del inmueble movido").waitFor();
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "croquis-pin-movido-deshacer.png") });
  await settle(page);
  assert.deepEqual((await storedSettings(id)).streets.streets.map((street) => street.name), [], "the avenue taken away stays away");
  assert.equal((await storedSettings(id)).streets.front, FRONT);
  await page.getByRole("button", { name: "Deshacer" }).last().click();
  await settle(page);
  const back = (await call(world.a.admin, "GET", `/api/avaluos/${id}/ubicacion`)).data.location.point as [number, number];
  assert.ok(Math.abs(back[0] - before[0]) < 1e-9 && Math.abs(back[1] - before[1]) < 1e-9, "the pin is back");
  assert.deepEqual(await painted(), []);

  // 16: the proposal, macro at 13.25 and micro at 15 on the subject.
  await page.getByRole("button", { name: "Proponer macro y micro" }).click();
  await settle(page);
  const proposed = await storedSettings(id);
  assert.deepEqual([proposed.macro, proposed.micro], [{ offset: [0, 0], zoom: 13.25 }, { offset: [0, 0], zoom: 15 }]);
  assert.match(await page.locator("[data-croquis-frame='macro']").innerText(), /zoom 13\.25/);
  // 15 (QA, 4 Dec 2026): the note of the croquis on the map reads in one line, as tall as the other's button.
  const note915 = (await page.locator("[data-croquis-frame-active]").boundingBox())!;
  const other915 = (await page.locator("[data-croquis-frame='micro']").getByRole("button", { name: "Encuadrar en el mapa" }).boundingBox())!;
  assert.ok(note915.height <= 32 && Math.abs(note915.height - other915.height) < 1, `one line: ${note915.height}px`);
  await page.locator("[data-croquis-frame='micro']").scrollIntoViewIfNeeded();
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "croquis-encuadres-propuestos.png") });

  // 14: no button of its own in the notices; «Generar» places the croquis and «Agregar como croquis nuevo» adds another beside it.
  const actions = page.locator("[data-croquis-actions]");
  assert.equal(await actions.getByRole("button", { name: "Agregar como croquis nuevo" }).isDisabled(), true, "nothing to keep yet");
  for (const gone of ["Generar ahora", "Generar otro croquis", "Cerrar el generador"]) {
    assert.equal(await page.locator("[data-croquis-generator]").getByRole("button", { name: gone }).count(), 0, gone);
  }
  // The server draws with OpenStreetMap's streets (Overpass); when every mirror is down it answers 503 and nothing more can be seen here.
  const first = page.waitForResponse((response) => response.request().method() === "POST" && /\/croquis$/.test(response.url()));
  await page.getByRole("button", { name: "Generar croquis de localización" }).click();
  if ((await first).status() === 503) {
    t.diagnostic("Overpass no respondió (503): no se pudo generar la imagen; lo de antes sí se probó");
    await page.context().close();
    return;
  }
  const done = page.locator("[data-croquis-done]");
  await done.waitFor({ timeout: 60_000 });
  assert.match(await done.innerText(), /Listo\./);
  assert.equal(await done.getByRole("button").count(), 0);
  for (const gone of ["Generar ahora", "Generar otro croquis", "Cerrar el generador"]) {
    assert.equal(await page.locator("[data-croquis-generator]").getByRole("button", { name: gone }).count(), 0, gone);
  }
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "croquis-botones-despues.png") });
  const added = page.waitForResponse((response) => response.request().method() === "POST" && /\/croquis$/.test(response.url()));
  await actions.getByRole("button", { name: "Agregar como croquis nuevo" }).click();
  await added;
  await page.getByText(/agregado junto al anterior/).first().waitFor({ timeout: 60_000 });
  await closeGenerator(page);
  // Macro and micro twice: the first pair and the one added beside it.
  await page.waitForTimeout(800);
  assert.equal(await page.getByRole("button", { name: "Croquis", exact: true }).count(), 4);
  assert.deepEqual(errors, []);
  await page.context().close();
});

/**
 * Video «OBS CROQUIS» (15 Dec 2026): «le puse a buscar Guadalajara, Jalisco,
 * me marcó tantas calles… prefiero que no salga ni una; si acaso la de
 * enfrente y nada más». The search is answered here as Google answers a city
 * (an area, its centroid on a street) and an address.
 */
const CITY_QUERY = "Ciudad Inventada, Jalisco.";
const CITY_POINT = at(-25, 300);
const ADDRESS_POINT = at(0, 200);
test("15 Dec 2026: placing the subject highlights no street on its own, the front one at most; a city searched leaves the pin alone", { skip: SKIP, timeout: 300_000 }, async (t) => {
  // As a croquis of before opens: its front street and an avenue that was proposed around the pin.
  const id = await seed({
    includeComparables: false,
    lines: [],
    streets: { front: FRONT, streets: [{ name: NORTH, category: "principal" }], styles: DEFAULT_HIGHLIGHT_STYLES, names: true },
  });
  const { page, errors } = await openPage(id);
  await threeStreets(page);
  await page.route("**/api/mapas/geocodificar?**", (route) => {
    const city = new URL(route.request().url()).searchParams.get("q") === CITY_QUERY;
    return route.fulfill({
      json: {
        data: [city
          ? { address: "Ciudad Inventada, Jal., México", point: CITY_POINT, precision: "APPROXIMATE", approximate: true }
          : { address: "Calle Frente Inventada 10, Ciudad Inventada, Jal., México", point: ADDRESS_POINT, precision: "ROOFTOP", approximate: false }],
      },
    });
  });
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  const highlighted = async () => {
    await settle(page);
    const { front, streets } = (await storedSettings(id)).streets;
    return { front, streets: streets.map((street) => street.name) };
  };
  const located = async () => (await call(world.a.admin, "GET", `/api/avaluos/${id}/ubicacion`)).data.location as { source: string; approximate?: boolean };
  const search = async (query: string) => {
    await page.getByLabel("Buscar dirección").fill(query);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await page.getByText(/^Pin colocado en/).waitFor();
  };
  // Opening it changes nothing: what he had stays.
  assert.deepEqual(await highlighted(), { front: FRONT, streets: [NORTH] });

  // A whole city: the pin and not one street, though its centroid falls on one; the avenue of the other place goes, with its way back.
  await search(CITY_QUERY);
  await page.getByText("Se quitó la calle resaltada del lugar anterior.").waitFor();
  assert.deepEqual(await highlighted(), { front: null, streets: [] });
  assert.equal((await located()).approximate, true);
  await shot(page, "sin-calles-1-ciudad");
  await page.locator("[data-sonner-toast]", { hasText: "Pin colocado en" }).getByRole("button", { name: "Deshacer" }).click();
  assert.deepEqual(await highlighted(), { front: null, streets: [NORTH] }, "«Deshacer» brings back his streets, not a front street");

  // An address with its street: the front street, and nothing proposed around it (the avenue 600 m north used to be).
  await search("Calle Frente Inventada 10");
  assert.deepEqual(await highlighted(), { front: FRONT, streets: [] });
  assert.equal((await located()).approximate, undefined);
  await shot(page, "sin-calles-2-direccion");

  // The rest is his: two streets painted by hand stay when the pin is dragged.
  for (const [name, north] of [[NORTH, 600], [SOUTH, -700]] as const) {
    const point = await onPage(page, at(north, 250));
    await page.mouse.click(point.x, point.y);
    await page.getByText(`${name}: avenida principal`).waitFor();
  }
  assert.deepEqual(await highlighted(), { front: FRONT, streets: [NORTH, SOUTH] });
  const pin = (await page.locator("[data-stub-marker='Inmueble sujeto']").boundingBox())!;
  await drag(page, { x: pin.x + 15, y: pin.y + 30 }, { x: pin.x + 60, y: pin.y + 30 });
  await page.getByText("Pin del inmueble movido").waitFor();
  assert.deepEqual(await highlighted(), { front: FRONT, streets: [NORTH, SOUTH] });
  assert.equal((await located()).source, "pin");
  await shot(page, "sin-calles-3-pin-movido");

  // «Quitar todas» leaves the front street alone in one click, and its notice undoes it.
  // Once the notice of the pin is gone, so the next one is the one in front.
  await page.getByText("Pin del inmueble movido").waitFor({ state: "detached", timeout: 20_000 });
  const all = page.locator("[data-croquis-remove-all-streets]");
  await all.scrollIntoViewIfNeeded();
  await all.click();
  await page.getByText("Se quitaron las 2 calles pintadas").waitFor();
  assert.deepEqual(await highlighted(), { front: FRONT, streets: [] });
  assert.equal(await all.count(), 0);
  await page.locator("[data-sonner-toast]", { hasText: "Se quitaron las 2 calles pintadas" }).getByRole("button", { name: "Deshacer" }).click();
  assert.deepEqual(await highlighted(), { front: FRONT, streets: [NORTH, SOUTH] });
  assert.deepEqual(errors, []);
  await page.context().close();
});

/**
 * Test of 16 Dec 2026: «Av. Chapultepec Sur 480» put the pin on a corner and
 * the croquis highlighted the side street, the closest, as the front one. The
 * search gives the street of the address (Google's «route») and it wins among
 * the streets within range, however OpenStreetMap spells it. Invented streets.
 */
const CORNER_SIDE = "Calle Vidrio Inventada";
const CORNER_AVENUE = "Avenida Bosque Inventado";
test("16 Dec 2026: on a corner the front street is the street of the address, not the closest", { skip: SKIP, timeout: 300_000 }, async (t) => {
  const id = await seed({ includeComparables: false, lines: [], streets: { front: null, streets: [], styles: DEFAULT_HIGHLIGHT_STYLES, names: true } });
  const { page, errors } = await openPage(id);
  // The pin 6 m from the side street and 18 m from the avenue of its address.
  const ways = [
    { id: 1, n: CORNER_SIDE, r: 4, g: [at(6, -2500), at(6, 2500)] },
    { id: 2, n: CORNER_AVENUE, r: 2, g: [at(-2500, -18), at(2500, -18)] },
  ];
  await page.route("**/api/mapas/calles?**", (route) => route.fulfill({ json: { data: { ways } } }));
  await page.route("**/api/mapas/geocodificar?**", (route) => route.fulfill({
    json: { data: [{ address: "Av. Bosque Inventado Sur 480, Col. Inventada, Ciudad Inventada, Jal., México", point: SUBJECT, precision: "ROOFTOP", approximate: false, street: "Avenida Bosque Inventado Sur" }] },
  }));
  await openGenerator(page);
  if (!(await page.locator("[data-croquis-generator]").count())) return t.skip("El servidor no tiene GOOGLE_MAPS_API_KEY");
  await page.getByLabel("Buscar dirección").fill("Av. Bosque Inventado Sur 480");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByText(/^Pin colocado en/).waitFor();
  await settle(page);
  const stored = await storedSettings(id);
  assert.equal(stored.streets.front, CORNER_AVENUE);
  assert.deepEqual(stored.streets.streets, [], "only the front street is highlighted on its own");
  assert.equal((await call(world.a.admin, "GET", `/api/avaluos/${id}/ubicacion`)).data.location.street, "Avenida Bosque Inventado Sur");
  await shot(page, "esquina-calle-de-frente");
  assert.deepEqual(errors, []);
  await page.context().close();
});
