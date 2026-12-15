/**
 * «Buscar con IA» of a vehicle, in a browser (QA of 4 dic 2026, video 9.10.5):
 * a listing nobody could read during the search (it may be sold, a 404 or lead
 * to a list) cannot be chosen until the appraiser marks «Lo abrí y sigue
 * publicado»; then it becomes an offer with its brand, model, year and km. One
 * whose page was read is chosen at once. The search is kept in the history
 * beforehand, so no AI is called. The stored listing carries the advertiser's
 * name, agency and phone as one kept before 12 Dec 2026 did: neither the row
 * nor the offer shows them (AI annex 3.1 and 3.3).
 *
 * Needs a Chromium (E2E_BROWSER, or CHROMIUM_PATH) and a server where «Buscar
 * con IA» is on (ANTHROPIC_API_KEY and AI_COMPARABLE_SEARCH_ENABLED=true);
 * skipped without them. E2E_SHOTS=<dir> keeps the screenshots. All the data is
 * invented.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { EMPTY_MACHINERY_ITEM } from "../../src/features/valuations/calculation/machinery-types";
import { recordWebSearch } from "../../src/features/valuations/comparable-search/web-search-history";
import type { WebListingCandidate } from "../../src/features/valuations/comparable-search/web-listings";
import { BASE_URL, call, createWorld, describeCall, prisma, valuationCatalogIds, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const ORIGIN = BASE_URL.replace("127.0.0.1", "localhost");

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

const car = (overrides: Partial<WebListingCandidate>): WebListingCandidate => ({
  key: "", title: "Auto Inventado 2021", propertyType: "automóvil", operation: "VENTA", landArea: null, builtArea: null, price: 349_900, currency: "MXN",
  unitValue: null, neighborhood: null, municipality: "Villa Ejemplo", state: "Jalisco", reference: null, portal: "Portal Ejemplo", url: "", listingDate: null, notes: null,
  street: null, streetNumber: null, subdivision: null, postalCode: null, bedrooms: null, bathrooms: null, parking: null, levels: null, floor: null, age: null,
  frontage: null, depth: null, frontCount: null, landUse: null, topography: null, services: null, shape: null, conservation: null, amenities: null,
  publicationId: null, brand: "Marca Inventada", model: "Modelo X", year: 2021, mileage: 41_000, hours: null,
  urlConfirmed: true, pageRead: false, listedInPage: false, verifiedFields: [], ...overrides,
});

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

test("«Buscar con IA» de vehículos: un anuncio sin confirmar se elige solo con «Lo abrí y sigue publicado» (9.10.5)", { skip: SKIP, timeout: 300_000 }, async (t) => {
  const actor = world.a.admin;
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Vehículo IA E2E", clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Automóvil" },
  });
  assert.equal(created.status, 201, describeCall("POST /api/avaluos", created));
  const id = String((created.data as { publicId: string }).publicId);
  const item = { ...EMPTY_MACHINERY_ITEM, name: "Auto Inventado", brand: "Marca Inventada", model: "Modelo X", year: "2021" };
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: { item, attachments: [], rounding: -4, conservationTwice: true } } })).status, 200);
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id }, select: { IdAvaluo: true, IdVersionTrabajo: true, IdVersionFinal: true } });
  const read = car({ key: "agencia.example/usado/auto-inventado-2021-gris", url: "https://agencia.example/usado/auto-inventado-2021-gris", pageRead: true, title: "Auto Inventado 2021 gris" });
  // As a search kept before 12 Dec 2026 stored it: with the advertiser, which the history drops on read.
  const advertiser = { contactName: "Persona Inventada", agency: "Autos Inventados", contactPhone: "33 0000 0000" };
  const unread = car({
    key: "seminuevos.example/vehicle/auto-inventado-2022/4742999", url: "https://seminuevos.example/vehicle/auto-inventado-2022/4742999", title: "Auto Inventado 2022 amarillo", year: 2022, mileage: 19_000, price: 379_900,
    ...(advertiser as object),
  });
  const kept = await recordWebSearch({
    valuation, organizationId: actor.organizationId, userId: actor.userId,
    search: {
      type: "INMUEBLE_VENTA", target: "machinery", request: "Auto Inventado 2019 a 2022 en venta en Jalisco", previous: [], kind: { key: "AUTOMOVIL", label: "Automóvil", class: "MAQUINARIA" },
      count: 5, marketNote: null, discards: { listingPage: 0, unpublished: 0, extra: 0, other: 0 }, searches: 8, elapsedSeconds: 90, candidates: [read, unread],
    },
  });
  assert.ok(kept);

  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: ORIGIN }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${ORIGIN}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByText("ENF. MERCADO VENTA").locator("visible=true").first().click({ timeout: 120_000 });
  const open = page.locator("[data-machinery-search-comparables]").first();
  const shown = await open.waitFor({ timeout: 30_000 }).then(() => true, () => false);
  if (!shown) {
    t.skip("«Buscar con IA» está apagada en este servidor");
    await context.close();
    return;
  }
  await open.click();
  const dialog = page.getByRole("dialog").last();
  // «Buscar comparables» opens on the firm's base, as in the markets of real estate (video 9.17): the AI search is its other tab.
  const aiTab = dialog.getByRole("button", { name: "Buscar con IA en la web" });
  if (!(await aiTab.isVisible().catch(() => false))) {
    t.skip("«Buscar con IA» está apagada en este servidor");
    await context.close();
    return;
  }
  await aiTab.click();
  const rows = dialog.locator("tr[data-ai-row-band]");
  const ready = await rows.first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
  if (!ready) {
    t.skip("«Buscar con IA» está apagada en este servidor");
    await context.close();
    return;
  }
  // The kind starts as what the valuation appraises, not «Maquinaria y equipo» (9.10.8).
  assert.match(await dialog.locator("#ai-search-kind").innerText(), /Automóvil/);

  const readRow = rows.filter({ hasText: "Auto Inventado 2021 gris" });
  const unreadRow = rows.filter({ hasText: "Auto Inventado 2022 amarillo" });
  assert.equal(await readRow.getAttribute("data-unconfirmed"), null);
  assert.equal(await unreadRow.getAttribute("data-unconfirmed"), "true");
  await unreadRow.scrollIntoViewIfNeeded();
  // The car of a site nobody could read says so, and cannot be chosen, not even with «Elegir todos».
  assert.match(await unreadRow.innerText(), /No se pudo confirmar que siga publicado: puede estar vendido, vencido o llevar a un listado/);
  // The row shows the data of the car and where it was found, and nothing of the advertiser the stored listing carries (AI annex 3.1 and 3.3).
  assert.match(await unreadRow.innerText(), /Datos del anuncio \(4\): Marca Marca Inventada · Modelo Modelo X · Año 2022 · Kilometraje 19,000 km/);
  assert.match(await unreadRow.innerText(), /Portal Ejemplo/);
  assert.doesNotMatch(await dialog.innerText(), /Anunciante|Autos Inventados|Persona Inventada|33 0000 0000/);
  assert.equal(await unreadRow.getByRole("checkbox", { name: /^Elegir/ }).isDisabled(), true);
  await dialog.getByRole("checkbox", { name: "Elegir todos los anuncios" }).click();
  assert.match(await dialog.getByRole("button", { name: /Crear ofertas/ }).innerText(), /\(1\)/);
  await shot(page, "9.10.5-e2e-sin-confirmar");
  await dialog.getByRole("checkbox", { name: "Elegir todos los anuncios" }).click();

  // Opened and confirmed: it is chosen, and it becomes an offer with its data in their columns.
  await unreadRow.locator("[data-confirm-live]").click();
  assert.equal(await unreadRow.getByRole("checkbox", { name: /^Elegir/ }).isDisabled(), false);
  assert.match(await dialog.getByRole("button", { name: /Crear ofertas/ }).innerText(), /\(1\)/);
  await shot(page, "9.10.5-e2e-confirmado");
  await dialog.getByRole("button", { name: /Crear ofertas/ }).click();
  await dialog.waitFor({ state: "detached", timeout: 30_000 });

  let offers: Array<{ brand?: string; model?: string; year?: unknown; price?: unknown; contact?: string; phone?: string; company?: string; notes?: string }> = [];
  for (let attempt = 0; attempt < 30 && !offers.length; attempt += 1) {
    await page.waitForTimeout(1_000);
    const machinery = await call(actor, "GET", `/api/avaluos/${id}/maquinaria`);
    offers = ((machinery.data as { market?: { offers?: typeof offers } }).market?.offers ?? []);
  }
  assert.equal(offers.length, 1);
  assert.equal(offers[0].brand, "Marca Inventada");
  assert.equal(offers[0].model, "Modelo X");
  assert.equal(Number(offers[0].year), 2022);
  assert.equal(Number(offers[0].price), 379_900);
  // The offer keeps the portal as its source, and no contact, phone nor agency of the advertiser.
  assert.equal(offers[0].company, "Portal Ejemplo");
  assert.equal(offers[0].contact, "");
  assert.equal(offers[0].phone, "");
  assert.doesNotMatch(JSON.stringify(offers[0]), /Autos Inventados|Persona Inventada|33 0000 0000/);
  assert.deepEqual(errors, []);
  await context.close();
});
