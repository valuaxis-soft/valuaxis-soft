/**
 * Audio of 15 Dec 2026, in a browser: houses found with «Buscar con IA» were
 * added to «Terrenos en venta» by mistake and, from «Inmuebles en venta», the
 * same listings were blocked as «Ya está en este avalúo». A listing in one
 * market of the valuation can be chosen from another; only the market that
 * has it shows it as taken. From the market of rents too: its card is created
 * without the sale price. The search is kept in the history beforehand, so no
 * AI is called.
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
import { DEFAULT_FACTOR_SLOTS } from "../../src/features/valuations/calculation/market-types";
import { recordWebSearch } from "../../src/features/valuations/comparable-search/web-search-history";
import type { WebListingCandidate } from "../../src/features/valuations/comparable-search/web-listings";
import { googleMapsStubScript } from "./google-maps-stub";
import { BASE_URL, call, createValuation, createWorld, describeCall, marketPayload, prisma, waitForServer, type World } from "./support";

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

const house = (name: string, overrides: Partial<WebListingCandidate> = {}): WebListingCandidate => {
  const url = `https://portal-inventado.example/propiedades/${name.toLowerCase().replace(/\s+/g, "-")}-${world.suffix}`;
  return {
    key: url.replace("https://", ""), title: name, propertyType: "casa", operation: "VENTA", landArea: 300, builtArea: 220, price: 4_400_000, currency: "MXN",
    unitValue: null, neighborhood: "Colonia Inventada", municipality: "Villa Ejemplo", state: "Jalisco", reference: null, portal: "Portal Inventado", url, listingDate: null, notes: null,
    street: null, streetNumber: null, subdivision: null, postalCode: null, bedrooms: 3, bathrooms: 2, parking: null, levels: null, floor: null, age: null,
    frontage: null, depth: null, frontCount: null, landUse: null, topography: null, services: null, shape: null, conservation: null, amenities: null,
    publicationId: null, brand: null, model: null, year: null, mileage: null, hours: null,
    urlConfirmed: true, pageRead: true, listedInPage: false, verifiedFields: [], ...overrides,
  };
};

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

type Market = "TERRENO_VENTA" | "INMUEBLE_VENTA" | "INMUEBLE_RENTA";
const comparablesOf = async (id: string, type: Market) => {
  const response = await call(world.a.admin, "GET", `/api/avaluos/${id}/mercado?tipo=${type}`);
  assert.equal(response.status, 200, describeCall("GET mercado", response));
  return (response.data as { comparables: Array<{ id: string; folio: number | null; url: string | null; price: number | null; area: number | null; factors: unknown[] }> }).comparables;
};

test("un anuncio que ya está en «Terrenos en venta» se elige y se agrega desde «Inmuebles en venta» y desde rentas (15 dic 2026)", { skip: SKIP, timeout: 300_000 }, async (t) => {
  const actor = world.a.admin;
  const id = await createValuation(actor, "Reuso entre enfoques E2E");
  for (const type of ["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA"] as const) {
    const settings = await call(actor, "PUT", `/api/avaluos/${id}/mercado`, { json: { ...marketPayload, comparableType: type, factorSlots: DEFAULT_FACTOR_SLOTS } });
    assert.equal(settings.status, 200, describeCall("PUT mercado", settings));
  }
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id }, select: { IdAvaluo: true, IdVersionTrabajo: true, IdVersionFinal: true } });
  const kept = await recordWebSearch({
    valuation, organizationId: actor.organizationId, userId: actor.userId,
    search: {
      type: "TERRENO_VENTA", target: "market", request: "Casas en venta en la colonia Inventada, Villa Ejemplo", previous: [], kind: { key: "CASA_HABITACION", label: "Casa habitación", class: "INMUEBLE" },
      count: 5, marketNote: null, discards: { listingPage: 0, unpublished: 0, extra: 0, other: 0 }, searches: 8, elapsedSeconds: 90,
      candidates: [house("Casa Inventada Uno"), house("Casa Inventada Dos", { price: 5_100_000, builtArea: 260 })],
    },
  });
  assert.ok(kept);

  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: ORIGIN }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript("globalThis.__name = (target) => target");
  // Google refuses its key on localhost: the page gets the stand-in for the Maps JavaScript API.
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: googleMapsStubScript(new URL(route.request().url()).searchParams.get("callback")!) }));
  await page.goto(`${ORIGIN}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByText(/ENF\. MERCADO VENTA/).first().click({ timeout: 120_000 });
  await page.locator("[data-search-open]").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2_000);

  const market = (name: string) => page.getByRole("tab", { name }).first();
  const openAi = async () => {
    await page.locator("[data-search-open]").first().click({ noWaitAfter: true });
    const dialog = page.getByRole("dialog").last();
    const aiTab = dialog.getByRole("button", { name: "Buscar con IA en la web" });
    if (!(await aiTab.waitFor({ timeout: 15_000 }).then(() => true, () => false))) return null;
    await aiTab.click();
    await dialog.locator("tr[data-ai-row-band]").first().waitFor({ timeout: 30_000 });
    return dialog;
  };

  // The mistake of the audio: the houses go into «Terrenos en venta».
  await market("Terrenos en venta").click();
  await page.waitForTimeout(1_000);
  const land = await openAi();
  if (!land) {
    t.skip("«Buscar con IA» está apagada en este servidor");
    await context.close();
    return;
  }
  await land.getByRole("checkbox", { name: "Elegir Casa Inventada Uno" }).click();
  await land.getByRole("checkbox", { name: "Elegir Casa Inventada Dos" }).click();
  await land.getByRole("button", { name: /Crear fichas/ }).click();
  await land.waitFor({ state: "detached", timeout: 30_000 });
  for (let attempt = 0; attempt < 30 && (await comparablesOf(id, "TERRENO_VENTA")).length < 2; attempt += 1) await page.waitForTimeout(500);
  const inLand = await comparablesOf(id, "TERRENO_VENTA");
  assert.equal(inLand.length, 2);

  // In the market that has them they are taken: not twice in the same market.
  const again = await openAi();
  assert.ok(again);
  const takenRow = again.locator("tr[data-ai-row-band]").filter({ hasText: "Casa Inventada Uno" });
  assert.match(await takenRow.innerText(), /Ya está en este mercado/);
  assert.equal(await takenRow.getByRole("checkbox", { name: /^Elegir/ }).isDisabled(), true);
  await shot(page, "01-terrenos-ya-en-este-mercado");
  await page.keyboard.press("Escape");
  await again.waitFor({ state: "detached", timeout: 15_000 });

  // From «Inmuebles en venta» the same listings are chosen and added; the notice says where else they are.
  await market("Inmuebles en venta").click();
  await page.waitForTimeout(1_000);
  const buildings = await openAi();
  assert.ok(buildings);
  const row = buildings.locator("tr[data-ai-row-band]").filter({ hasText: "Casa Inventada Uno" });
  await shot(page, "02-inmuebles-anuncio-de-terrenos");
  assert.match(await row.innerText(), /También está en: terrenos en venta/);
  assert.equal(await row.getByRole("checkbox", { name: /^Elegir/ }).isDisabled(), false);
  await row.getByRole("checkbox", { name: /^Elegir/ }).click();
  assert.match(await buildings.getByRole("button", { name: /Crear fichas/ }).innerText(), /\(1\)/);
  await shot(page, "03-inmuebles-anuncio-elegido");
  await buildings.getByRole("button", { name: /Crear fichas/ }).click();
  await buildings.waitFor({ state: "detached", timeout: 30_000 });
  for (let attempt = 0; attempt < 30 && !(await comparablesOf(id, "INMUEBLE_VENTA")).length; attempt += 1) await page.waitForTimeout(500);
  const inBuildings = await comparablesOf(id, "INMUEBLE_VENTA");
  assert.equal(inBuildings.length, 1);
  const first = inLand.find((item) => item.url === inBuildings[0].url);
  assert.ok(first, "the comparable of the buildings market is the listing of the land market");
  // One listing, one number; each market measures it its way: by its land there, by its construction here.
  assert.equal(inBuildings[0].folio, first.folio);
  assert.equal(first.area, 300);
  assert.equal(inBuildings[0].area, 220);
  assert.equal((await comparablesOf(id, "TERRENO_VENTA")).length, 2);
  await page.waitForTimeout(1_500);
  await shot(page, "04-inmuebles-comparable-agregado");

  // The same house may be for rent too: from the market of rents it is chosen as well, and the sale price is not taken as its rent.
  await page.getByText(/MERCADO RENTAS/).first().click();
  await page.locator("[data-search-open]").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2_000);
  const rents = await openAi();
  assert.ok(rents);
  assert.match(await rents.locator("[data-ai-other-operation]").innerText(), /Son anuncios en venta: puedes usarlos aquí, pero su ficha se crea sin precio\. Captura la renta mensual si el anuncio la publica\./);
  const rentRow = rents.locator("tr[data-ai-row-band]").filter({ hasText: "Casa Inventada Uno" });
  assert.match(await rentRow.innerText(), /También está en: terrenos en venta, inmuebles en venta/);
  assert.equal(await rentRow.getByRole("checkbox", { name: /^Elegir/ }).isDisabled(), false);
  await rentRow.getByRole("checkbox", { name: /^Elegir/ }).click();
  await shot(page, "05-rentas-anuncio-de-venta-elegido");
  await rents.getByRole("button", { name: /Crear fichas/ }).click();
  await rents.waitFor({ state: "detached", timeout: 30_000 });
  for (let attempt = 0; attempt < 30 && !(await comparablesOf(id, "INMUEBLE_RENTA")).length; attempt += 1) await page.waitForTimeout(500);
  const inRents = await comparablesOf(id, "INMUEBLE_RENTA");
  assert.equal(inRents.length, 1);
  assert.equal(inRents[0].folio, first.folio);
  assert.equal(inRents[0].price, null, "a sale price is never a monthly rent");
  assert.equal(inRents[0].area, 220);
  // The sale markets keep theirs.
  assert.equal((await comparablesOf(id, "INMUEBLE_VENTA"))[0].price, 4_400_000);
  await page.waitForTimeout(1_500);
  await shot(page, "06-rentas-comparable-sin-renta");

  // «Buscar comparables» in the firm's base: the other house, which only the land market has, is marked and can be chosen for the rents.
  await page.locator("[data-search-open]").first().click({ noWaitAfter: true });
  const base = page.locator("[data-search-comparables]");
  await base.getByRole("button", { name: "En la base del despacho" }).click();
  await base.locator("#comparable-search-text").fill("Inventada");
  await base.locator("#comparable-search-kind").selectOption({ label: "Cualquiera (terrenos y construcciones)" });
  await base.locator("#comparable-search-operation").selectOption({ label: "Venta" });
  await base.getByRole("button", { name: "Buscar", exact: true }).click();
  const other = inLand.find((item) => item.url !== first.url);
  assert.ok(other);
  const baseRow = base.locator(`tr[data-search-result="${other.folio}"]`);
  await baseRow.waitFor({ timeout: 30_000 });
  assert.match(await baseRow.locator("[data-search-in-valuation]").innerText(), /Ya en este avalúo: terrenos en venta/);
  assert.equal(await baseRow.getByRole("checkbox").isDisabled(), false);
  await baseRow.getByRole("checkbox").click();
  await baseRow.scrollIntoViewIfNeeded();
  await shot(page, "07-rentas-base-del-despacho-elegido");
  await base.getByRole("button", { name: /Agregar seleccionados \(1\)/ }).click();
  for (let attempt = 0; attempt < 30 && (await comparablesOf(id, "INMUEBLE_RENTA")).length < 2; attempt += 1) await page.waitForTimeout(500);
  const rentsNow = await comparablesOf(id, "INMUEBLE_RENTA");
  assert.deepEqual(rentsNow.map((item) => [item.folio, item.price]), [[first.folio, null], [other.folio, null]]);
  // In the market that has it now, its box is off.
  assert.equal(await baseRow.getByRole("checkbox").isDisabled(), true);
  await shot(page, "08-rentas-base-del-despacho-agregado");
  assert.deepEqual(errors, []);
  await context.close();
});
