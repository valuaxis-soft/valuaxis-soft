/**
 * Videos 9.4, 9.5 and 9.6 (3 Dec 2026), in a browser with the real mouse:
 * «Buscar comparables» over the firm's base. One «Tipo de inmueble», the
 * count that says what it found, the kind and status of each result, the
 * filters said when nothing is found, the «Estatus» filter, the map's
 * controls over it, the window that stays open and marks what was added,
 * a pin that cannot be added twice, «Ver mapa grande», the card over the
 * search and the arrows of the table that leave one notice. The machinery
 * panel's «Buscar comparables» has the same map and the quick filters of a
 * machine (QA of 6 dic 2026, video 9.17 obs. 5).
 *
 * Google refuses its key on localhost, so the page gets a stand-in for the
 * Maps JavaScript API (google-maps-stub.ts). Needs a Chromium (E2E_BROWSER,
 * or CHROMIUM_PATH) and a server with GOOGLE_MAPS_API_KEY (any value);
 * skipped without them. E2E_SHOTS=<dir> keeps the screenshots. All the data
 * is invented.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { DEFAULT_FACTOR_SLOTS, type ComparableType } from "../../src/features/valuations/calculation/market-types";
import { googleMapsStubScript } from "./google-maps-stub";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { BASE_URL, call, comparablePayload, createValuation, createWorld, describeCall, marketPayload, prisma, valuationCatalogIds, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const ORIGIN = BASE_URL.replace("127.0.0.1", "localhost");

const SUBJECT = [20.6344, -103.4024] as const;
const METER = 1 / 111_195;
const at = (north: number, east: number) => [SUBJECT[0] + north * METER, SUBJECT[1] + (east * METER) / Math.cos((SUBJECT[0] * Math.PI) / 180)] as const;
const ZONE = "Bugambilias Inventada";

/** Invented offers of the firm's base around the subject: land, houses for sale (one expired), an apartment and a house for rent. */
const BASE: Array<{ type: ComparableType; name: string; kind: string; point: readonly [number, number]; expired?: boolean }> = [
  { type: "TERRENO_VENTA", name: "Lote 1", kind: "TERRENO", point: at(300, 250) },
  { type: "TERRENO_VENTA", name: "Lote 2", kind: "TERRENO", point: at(-250, 400) },
  { type: "TERRENO_VENTA", name: "Lote 3", kind: "TERRENO", point: at(420, -500), expired: true },
  { type: "INMUEBLE_VENTA", name: "Casa 1", kind: "CASA_HABITACION", point: at(-400, -300) },
  { type: "INMUEBLE_VENTA", name: "Casa 2", kind: "CASA_HABITACION", point: at(150, 600) },
  { type: "INMUEBLE_VENTA", name: "Depto 1", kind: "DEPARTAMENTO", point: at(-150, 150) },
  { type: "INMUEBLE_RENTA", name: "Casa renta 1", kind: "CASA_HABITACION", point: at(500, 100) },
];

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

const location = (name: string) => `Calle ${name} ${ZONE}, Zapopan`;

/** The base, once; the expired one with its data of a year ago. */
let seeded: Promise<Map<string, string>> | null = null;
function seedBase() {
  seeded ??= (async () => {
    const ids = new Map<string, string>();
    for (const item of BASE) {
      const created = await call(world.a.admin, "POST", `/api/comparables?tipo=${item.type}`, {
        json: {
          ...comparablePayload,
          location: location(item.name),
          zone: ZONE,
          area: item.type === "TERRENO_VENTA" ? 300 : 120,
          price: item.type === "INMUEBLE_RENTA" ? 18_000 : 2_400_000,
          latitude: item.point[0],
          longitude: item.point[1],
          address: { municipality: "Zapopan", state: "Jalisco", street: `Calle ${item.name}`, number: "1" },
          propertyDetails: { kind: item.kind },
        },
      });
      assert.equal(created.status, 201, describeCall("POST comparable de la base", created));
      ids.set(item.name, String(created.data.id));
      if (item.expired) {
        const updated = await prisma.$executeRaw`UPDATE devpware_comparables_avaluos SET "DFechaActualizacionDatos" = now() - interval '400 days' WHERE "UIdentificadorPublico"::text = ${String(created.data.id)}`;
        assert.equal(updated, 1, "the expired comparable was aged");
      }
    }
    return ids;
  })();
  return seeded;
}

/** A valuation with the subject placed and the markets of land and of houses for sale, empty. */
async function seedValuation() {
  const actor = world.a.admin;
  await seedBase();
  const id = await createValuation(actor, "Buscador E2E");
  for (const type of ["TERRENO_VENTA", "INMUEBLE_VENTA"] as const) {
    const settings = await call(actor, "PUT", `/api/avaluos/${id}/mercado`, { json: { ...marketPayload, comparableType: type, factorSlots: DEFAULT_FACTOR_SLOTS } });
    assert.equal(settings.status, 200, describeCall("PUT mercado", settings));
  }
  const placed = await call(actor, "PUT", `/api/avaluos/${id}/ubicacion`, { json: { location: { point: SUBJECT, address: "Calle Inventada 100, Zapopan", source: "pin" } } });
  assert.equal(placed.status, 200, describeCall("PUT ubicacion", placed));
  return id;
}

async function openPage(id: string) {
  const context = await browser!.newContext({ viewport: { width: 1600, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.admin.token, url: ORIGIN }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: googleMapsStubScript(new URL(route.request().url()).searchParams.get("callback")!) }));
  await page.goto(`${ORIGIN}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByText(/ENF\. MERCADO VENTA/).first().click({ timeout: 120_000 });
  await page.locator("[data-search-open]").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2_000);
  return { page, errors };
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

const dialogOf = (page: Page) => page.locator("[data-search-comparables]");
const mapOf = (page: Page) => dialogOf(page).getByRole("application", { name: "Mapa de la base de comparables" });
const settle = (page: Page, ms = 1_200) => page.waitForTimeout(ms);

async function openSearch(page: Page) {
  await page.locator("[data-search-open]").first().click({ noWaitAfter: true });
  await dialogOf(page).waitFor();
  await page.locator("[data-stub-marker]").first().waitFor({ timeout: 60_000 });
  await settle(page);
}

async function search(page: Page, text: string) {
  const dialog = dialogOf(page);
  await dialog.locator("#comparable-search-text").fill(text);
  await dialog.getByRole("button", { name: "Buscar", exact: true }).click();
  await Promise.race([dialog.locator("[data-search-count]").waitFor(), dialog.locator("[data-search-empty]").waitFor()]);
  await settle(page, 600);
}

const countText = async (page: Page) => (await dialogOf(page).locator("[data-search-count]").innerText()).trim();
const row = (page: Page, name: string) => dialogOf(page).locator("[data-search-result]").filter({ hasText: location(name) });

/** Where a pin of the stand-in map is on the page, by the start of its title's location. */
async function pinOnScreen(page: Page, name: string) {
  await mapOf(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  return page.evaluate((text) => {
    const map = (window as unknown as { __stubMap: { div: HTMLElement; markers: Set<{ options: { title?: string }; position: unknown }>; toPixel: (at: unknown) => { x: number; y: number } } }).__stubMap;
    const rect = map.div.getBoundingClientRect();
    const marker = [...map.markers].find((item) => (item.options.title ?? "").includes(text));
    if (!marker) return null;
    const pixel = map.toPixel(marker.position);
    return { x: rect.left + pixel.x, y: rect.top + pixel.y };
  }, location(name));
}

const pinTitles = (page: Page) => page.locator("[data-stub-marker]").evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.stubMarker ?? ""));

test("«Buscar comparables»: one kind, what it found in words, its status, the filters said and «Estatus» (9.4: 5–10, 13 · 9.5: 11)", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seedValuation();
  const { page, errors } = await openPage(id);
  await openSearch(page);
  const dialog = dialogOf(page);

  // 9.4.6: «Tipo de inmueble» once; 9.4.8: the example is no client's town.
  assert.equal(await dialog.getByText("Tipo de inmueble", { exact: true }).count(), 1);
  const placeholder = await dialog.locator("#comparable-search-text").getAttribute("placeholder");
  assert.ok(placeholder && !/Arandas/i.test(placeholder), placeholder ?? "");
  // 9.4.5: the rest under «Más filtros», closed.
  assert.equal(await dialog.locator("[data-search-more]").getAttribute("open"), null);
  await shot(page, "despues-formulario-rapido-y-mas-filtros");

  // 9.4.13: «20 qué»; 9.4.10: kind, operation, validity and review without opening the card.
  await search(page, "Bugambilias");
  assert.match(await countText(page), /^3 terrenos en venta para «Bugambilias»/);
  const expired = row(page, "Lote 3").locator("[data-search-status]");
  assert.match(await expired.innerText(), /Terreno \/ Lote en venta[\s\S]*Vencido/);
  assert.match(await row(page, "Lote 1").locator("[data-search-status]").innerText(), /Terreno \/ Lote en venta[\s\S]*Vigente[\s\S]*(Sin revisar|Por revisar)/i);
  await shot(page, "despues-conteo-y-columna-tipo-estatus");

  // 9.5.11: «Estatus» vigente leaves the expired one out.
  await dialog.locator("#comparable-search-validity").selectOption("VIGENTE");
  await dialog.getByRole("button", { name: "Buscar", exact: true }).click();
  await settle(page);
  assert.match(await countText(page), /^2 terrenos en venta/);
  assert.equal(await row(page, "Lote 3").count(), 0);
  await shot(page, "despues-filtro-estatus-vigente");

  // 9.4.9: nothing found says with which filters, and offers to search without them.
  await dialog.locator("#comparable-search-validity").selectOption("");
  await dialog.locator("#comparable-search-kind").selectOption("CASA_HABITACION");
  await dialog.locator("[data-search-more] summary").click();
  await dialog.locator("#comparable-search-neighborhood").fill("Colonia Que No Existe");
  await search(page, "Bugambilias");
  const empty = dialog.locator("[data-search-empty]");
  assert.match(await empty.innerText(), /Tipo de inmueble: Casa habitación[\s\S]*Colonia: Colonia Que No Existe/);
  await shot(page, "despues-sin-resultados-dice-los-filtros");
  await dialog.locator("[data-search-clear]").click();
  await dialog.locator("[data-search-count]").waitFor();
  await settle(page, 600);
  assert.match(await countText(page), /^3 terrenos en venta/);
  assert.equal(await dialog.locator("#comparable-search-neighborhood").inputValue(), "");

  // Houses for sale: the kind of the card picks among them.
  await dialog.locator("#comparable-search-kind").selectOption("DEPARTAMENTO");
  await search(page, "Bugambilias");
  assert.match(await countText(page), /^1 casa en venta .*Departamento/);
  assert.match(await row(page, "Depto 1").locator("[data-search-status]").innerText(), /Departamento en venta/);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("adding keeps the window open and marks what the valuation has; a pin is not added twice (9.4: 2, 13, 16 · 9.5: 12, 13)", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seedValuation();
  const { page, errors } = await openPage(id);
  await openSearch(page);
  const dialog = dialogOf(page);
  await search(page, "Bugambilias");

  // From the list: the window stays, the row is marked and cannot be chosen again.
  await dialog.getByRole("checkbox", { name: `Elegir ${location("Lote 1")}` }).click();
  await dialog.locator("[data-add-selected] button").click();
  await row(page, "Lote 1").locator("[data-search-in-valuation]").waitFor({ timeout: 30_000 });
  await settle(page);
  assert.ok(await dialog.isVisible(), "the search stays open");
  assert.match(await row(page, "Lote 1").locator("[data-search-in-valuation]").innerText(), /Ya en este avalúo: terrenos en venta/);
  assert.equal(await row(page, "Lote 1").getAttribute("data-in-market"), "");
  assert.match(await countText(page), /^3 terrenos en venta/, "the list is still there");
  await shot(page, "despues-agregado-desde-lista-ventana-abierta");

  // From a pin: same window, the row marked.
  const pin = await pinOnScreen(page, "Lote 2");
  assert.ok(pin, "Lote 2 is on the map");
  await page.mouse.click(pin.x, pin.y);
  await settle(page);
  const add = page.getByRole("button", { name: "Agregar como comparable" });
  await add.waitFor();
  await add.click();
  await row(page, "Lote 2").locator("[data-search-in-valuation]").waitFor({ timeout: 30_000 });
  await settle(page);
  assert.ok(await dialog.isVisible(), "the search stays open after a pin");

  // 9.4.16: the same pin again says where it is and cannot be added.
  const again = await pinOnScreen(page, "Lote 2");
  await page.mouse.click(again!.x, again!.y);
  await page.locator("[data-pin-in-market]").waitFor();
  assert.ok(await page.getByRole("button", { name: "Agregar como comparable" }).isDisabled());
  await shot(page, "despues-pin-ya-en-el-avaluo");
  // And the server refuses it too.
  const lote2 = (await seedBase()).get("Lote 2")!;
  const twice = await call(world.a.admin, "POST", `/api/avaluos/${id}/mercado/comparables/reusar?tipo=TERRENO_VENTA`, { json: { comparableId: lote2 } });
  assert.equal(twice.status, 409, describeCall("POST reusar dos veces", twice));
  assert.match(String((twice.body as { error?: string } | null)?.error), /ya está en terrenos en venta de este avalúo/i);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("the map: its controls over it, quick filters, «Ver mapa grande» and the card over the search (9.4: 3, 4, 12, 14)", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seedValuation();
  const { page, errors } = await openPage(id);
  await openSearch(page);
  const dialog = dialogOf(page);
  await search(page, "Bugambilias");

  // 9.4.4: the layers, «Buscar alrededor de» and the radius in one band above the map.
  const toolbar = await dialog.locator("[data-map-toolbar]").boundingBox();
  const map = await mapOf(page).boundingBox();
  assert.ok(toolbar && map && toolbar.y + toolbar.height <= map.y + 1, "the controls are above the map");
  assert.ok(toolbar!.height < 220, `the band is short (${toolbar!.height}px)`);

  // 9.4.12: «Terrenos», «Casas», «Venta», «Renta» over the map; it starts with what was searched.
  const quick = (name: string) => dialog.locator(`[data-map-quick="${name.toLowerCase()}"]`);
  const layers = dialog.locator("[data-map-layers]");
  assert.match(await layers.innerText(), /Filtros aplicados: 1 de 4 tipos/);
  const landOnly = await pinTitles(page);
  assert.ok(!landOnly.some((title) => title.includes("Casa 1")), "houses are not shown at first");
  await quick("Casas").click();
  await settle(page);
  // The kinds with comparables: land, house and apartment for sale, house for rent.
  assert.match(await layers.innerText(), /Filtros aplicados: 3 de 4 tipos/);
  assert.ok((await pinTitles(page)).some((title) => title.includes("Casa 1")), "«Casas» shows the houses for sale");
  await quick("Renta").click();
  await settle(page);
  assert.ok((await pinTitles(page)).some((title) => title.includes("Casa renta 1")), "«Renta» shows the rent");
  assert.match(await layers.innerText(), /Filtros aplicados: 4 de 4 tipos/);
  await shot(page, "despues-filtros-rapidos-del-mapa");

  // 9.4.3: «Ver mapa grande» grows the window and the map.
  const before = await mapOf(page).boundingBox();
  await dialog.locator("[data-map-expand]").click();
  await settle(page);
  const after = await mapOf(page).boundingBox();
  assert.ok(after!.height > before!.height + 150, `the map grew (${before!.height} → ${after!.height})`);
  assert.ok(after!.width >= before!.width, "and is not narrower");
  await shot(page, "despues-ver-mapa-grande");
  await dialog.locator("[data-map-expand]").click();
  await settle(page);

  // 9.4.14: the card over the search covers it; its enlarge button is the card's.
  const behind = await dialog.getByRole("button", { name: "Agrandar la ventana" }).boundingBox();
  await row(page, "Lote 1").getByRole("button", { name: `Ver ficha de ${location("Lote 1")}` }).click();
  const card = page.locator("[data-comparable-card-dialog]");
  await card.waitFor();
  await settle(page);
  const covered = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return !element?.closest("[data-search-comparables]");
  }, { x: behind!.x + behind!.width / 2, y: behind!.y + behind!.height / 2 });
  assert.ok(covered, "the search behind cannot be pressed while the card is open");
  await card.getByRole("button", { name: "Agrandar la ventana" }).click();
  await settle(page);
  const cardBox = await card.boundingBox();
  assert.ok(cardBox!.width > 1500, `the card grew (${cardBox!.width}px)`);
  await shot(page, "despues-ficha-sobre-buscador-agrandada");
  await card.getByRole("button", { name: "Cerrar", exact: true }).first().click();
  await card.waitFor({ state: "detached" });
  assert.ok(await dialog.isVisible(), "closing the card leaves the search");
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("the arrows of the table leave one notice and light the row moved (9.6: 2)", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seedValuation();
  for (const index of [1, 2, 3]) {
    const created = await call(world.a.admin, "POST", `/api/avaluos/${id}/mercado/comparables?tipo=TERRENO_VENTA`, { json: { ...comparablePayload, location: `Comparable inventado ${index}` } });
    assert.equal(created.status, 201, describeCall("POST comparable", created));
  }
  const { page, errors } = await openPage(id);
  const down = page.getByRole("button", { name: /^Bajar el comparable/ }).first();
  await down.scrollIntoViewIfNeeded();
  await down.click();
  await page.locator("[data-sonner-toast]").first().waitFor();
  await page.getByRole("button", { name: /^Bajar el comparable/ }).nth(1).click();
  // The row moved is lit a moment, and kept in view.
  await page.locator("tr[data-row-moved]").first().waitFor({ timeout: 2_000 });
  assert.equal(await page.locator("tr[data-row-moved]").count(), 1, "one row is lit");
  await shot(page, "despues-flechas-un-aviso-y-renglon-resaltado");
  await settle(page, 1_500);
  assert.equal(await page.locator("[data-sonner-toast]").count(), 1, "one notice for the moves");
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("machinery: «Buscar comparables» has the map and the quick filters of a machine, and a pin comes in as an offer (9.17.5)", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.admin;
  const marker = world.suffix.slice(0, 6);
  const machines = [
    { name: `Retro ${marker}`, kind: "MAQUINARIA_CONSTRUCCION", brand: `Caterpillar${marker}`, model: "420F", year: 2018, type: "INMUEBLE_VENTA", point: at(200, 200) },
    { name: `Retro vieja ${marker}`, kind: "MAQUINARIA_CONSTRUCCION", brand: `Caterpillar${marker}`, model: "416", year: 2009, type: "INMUEBLE_VENTA", point: at(-300, 100) },
    { name: `Jimny ${marker}`, kind: "AUTOMOVIL", brand: `Suzuki${marker}`, model: "Jimny", year: 2021, type: "INMUEBLE_RENTA", point: at(100, -400) },
  ] as const;
  for (const machine of machines) {
    const created = await call(actor, "POST", `/api/comparables?tipo=${machine.type}`, {
      json: {
        ...comparablePayload, location: `${machine.name}, Zapopan`, area: null, price: 950_000, latitude: machine.point[0], longitude: machine.point[1],
        propertyDetails: { kind: machine.kind, assetClass: "MAQUINARIA" }, machinery: { brand: machine.brand, model: machine.model, year: machine.year },
      },
    });
    assert.equal(created.status, 201, describeCall("POST ficha de maquinaria", created));
  }
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const valuation = await call(actor, "POST", "/api/avaluos", { json: { title: "Retroexcavadora E2E", clientName: "Cliente Inventado", ...(await valuationCatalogIds()), propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Retroexcavadora" } });
  assert.equal(valuation.status, 201);
  const id = String((valuation.data as { publicId: string }).publicId);
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: workbookCost, market: workbookMarket } })).status, 200);

  const context = await browser!.newContext({ viewport: { width: 1600, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: ORIGIN }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: googleMapsStubScript(new URL(route.request().url()).searchParams.get("callback")!) }));
  await page.goto(`${ORIGIN}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByRole("tab", { name: /MERCADO/ }).first().click({ timeout: 120_000 });
  await page.locator("[data-machinery-search-comparables]").first().click({ timeout: 60_000 });
  const dialog = page.locator("[data-machinery-search-dialog]");
  await dialog.waitFor();

  // The filters of a machine in one row, and the same map with «Venta» and «Renta» (no land, no houses).
  for (const field of ["#machinery-base-text", "#machinery-base-kind", "#machinery-base-brand", "#machinery-base-year-min", "#machinery-base-year-max", "#machinery-base-operation"]) {
    assert.ok(await dialog.locator(field).isVisible(), field);
  }
  const form = await dialog.locator("[data-machinery-base-form]").boundingBox();
  assert.ok(form && form.height < 110, `the filters fit in one row (${form?.height}px)`);
  await dialog.locator("[data-machinery-base-map]").waitFor();
  await page.locator("[data-stub-marker]").first().waitFor({ timeout: 60_000 });
  assert.deepEqual(await dialog.locator("[data-map-quick]").evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.mapQuick)), ["venta", "renta"]);
  const titles = () => page.locator("[data-stub-marker]").evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.stubMarker ?? ""));
  await page.waitForTimeout(1_500);
  const first = await titles();
  assert.ok(machines.every((machine) => first.some((title) => title.includes(machine.name))), `every machine with a place is on the map: ${first.join(" | ")}`);

  // Brand and years narrow the list and the map alike.
  await dialog.locator("#machinery-base-brand").fill(`Caterpillar${marker}`);
  await dialog.locator("#machinery-base-year-min").fill("2015");
  await dialog.getByRole("button", { name: "Buscar", exact: true }).click();
  await dialog.locator("[data-machinery-base-count]").waitFor();
  await page.waitForTimeout(1_500);
  assert.match(await dialog.locator("[data-machinery-base-count]").innerText(), /^1 ficha de maquinaria/);
  const onMap = (await titles()).filter((title) => title.includes(marker));
  assert.equal(onMap.length, 1, onMap.join(" | "));
  assert.ok(onMap[0].includes(machines[0].name));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "despues-9175-buscar-comparables-maquinaria-mapa-y-filtros.png") });

  // A pin comes in as an offer; the same pin again says it is one already.
  const pinAt = () => page.evaluate((text) => {
    const map = (window as unknown as { __stubMap: { div: HTMLElement; markers: Set<{ options: { title?: string }; position: unknown }>; toPixel: (at: unknown) => { x: number; y: number } } }).__stubMap;
    const rect = map.div.getBoundingClientRect();
    const marker = [...map.markers].find((item) => (item.options.title ?? "").includes(text));
    if (!marker) return null;
    const pixel = map.toPixel(marker.position);
    return { x: rect.left + pixel.x, y: rect.top + pixel.y };
  }, machines[0].name);
  await dialog.locator("[data-machinery-base-map]").scrollIntoViewIfNeeded();
  let pin = await pinAt();
  assert.ok(pin, "the machine is on the map");
  await page.mouse.click(pin.x, pin.y);
  const take = page.locator("[data-pin-action]");
  await take.waitFor();
  assert.equal((await take.innerText()).trim(), "Agregar como oferta");
  await take.click();
  await page.getByText(/se agregó como oferta/).first().waitFor({ timeout: 30_000 });
  pin = await pinAt();
  await page.mouse.click(pin!.x, pin!.y);
  await page.locator("[data-pin-in-market]").waitFor();
  assert.ok(await page.locator("[data-pin-action]").isDisabled());
  assert.match(await dialog.locator(`[data-machinery-base-row]`).first().innerText(), /Ya es oferta de este enfoque/, "the list marks it too");
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "despues-9175-pin-agregado-como-oferta.png") });
  assert.deepEqual(errors, []);
  await context.close();
});

