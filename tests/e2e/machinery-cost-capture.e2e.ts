/**
 * The machinery cost approach captured in the dictamen's tables (video 9.9,
 * 04:15–10:17), in a browser (E2E_BROWSER or CHROMIUM_PATH; without one it
 * is skipped): the quotation option is marked with a click, the V.R.N. por
 * indexación gives the book's 4,349,544.59 and «No aplica» as exchange rate
 * counts at 1 without a numeric warning; all of it is saved. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { EMPTY_MACHINERY_ITEM } from "../../src/features/valuations/calculation/machinery-types";
import { BASE_URL, call, createWorld, prisma, valuationCatalogIds, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";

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

type SavedCost = { item: { quotationKind: string; exchangeRateApplies?: boolean }; indexation?: { enabled: boolean; currentIndex: number | null } | null };

test("costos de maquinaria: cotización con un clic, indexación y «No aplica» en sus tablas", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Costos de maquinaria E2E", clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Automóvil" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  const item = { ...EMPTY_MACHINERY_ITEM, name: "Automóvil", quotedPrice: 25_000, exchangeRate: 17.65, otherFactor: 1, age: 4, usefulLife: 30, rating: 8, conservation: 0.975, maintenance: 0.95, technological: 1, economic: 0.8 };
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: { item, attachments: [], rounding: -4, conservationTwice: true } } })).status, 200);

  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByRole("tab", { name: /ENF\. COSTOS/ }).first().click({ timeout: 120_000 });
  await page.waitForTimeout(5_000);

  // The quotation options are a table of the block, each clicked to mark it «( X )».
  const options = page.locator("[data-quotation-kind]");
  assert.equal(await options.count(), 4);
  await options.nth(1).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-quotation-kind][aria-pressed=true]").length === 1);
  assert.equal(await options.nth(1).getAttribute("aria-pressed"), "true");
  assert.match((await options.nth(1).textContent()) ?? "", /X/);

  // V.R.N. por indexación: on in the section's configuration, its indices in its own table.
  await page.locator("[data-machinery-indexation-toggle]").click();
  const fill = async (label: string, value: string) => {
    const field = page.locator(`[aria-label="${label}"]`).first();
    await field.fill(value);
    await field.press("Enter");
    await page.waitForTimeout(400);
  };
  await fill("Año de origen", "1966");
  await fill("Índice de costo del año de origen", "31.40");
  await fill("Año actual", "2025");
  await fill("Índice de costo actual", "309.52");
  const shows = (figure: string) => page.waitForFunction(
    // The figures of the calculation are drawn in read-only fields.
    (text) => (document.body.textContent ?? "").includes(text) || [...document.querySelectorAll("input")].some((input) => input.value.includes(text)),
    figure,
    { timeout: 20_000 },
  );
  // The tables far from the view are drawn when they come into it.
  await page.locator('[aria-label="Índice de costo actual"]').first().scrollIntoViewIfNeeded();
  await shows("4,349,544.59");

  // «No aplica»: a national quotation, at 1, without the numeric warning.
  await fill("Tipo de cambio", "No aplica");
  await page.locator('[aria-label="Tipo de cambio"]').first().scrollIntoViewIfNeeded();
  await shows("246,433.12");
  assert.equal(await page.locator('[aria-label="Tipo de cambio"]').first().inputValue(), "No aplica");
  assert.equal(await page.getByText("Este campo es numérico").count(), 0);

  // Saved as captured.
  let saved: SavedCost | null = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await call(actor, "GET", `/api/avaluos/${id}/maquinaria`);
    saved = (response.data as { cost: SavedCost }).cost;
    if (saved.item.exchangeRateApplies === false && saved.indexation?.currentIndex === 309.52) break;
    await page.waitForTimeout(1_000);
  }
  assert.equal(saved?.item.quotationKind, "Usado Igual");
  assert.equal(saved?.item.exchangeRateApplies, false);
  assert.equal(saved?.indexation?.enabled, true);
  assert.equal(saved?.indexation?.currentIndex, 309.52);
  await context.close();
});
