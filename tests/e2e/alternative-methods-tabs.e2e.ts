/**
 * Audio of Álvaro (7 Dec 2026) in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): «Métodos alternativos» has a tab per method,
 * on the markets' «Estás en» bar; each tab shows only its method, every
 * market in order (terrenos, then inmuebles en venta), each with its own
 * comparables; the switch of a tab turns the method off; the dictamen prints
 * every regression and then every goal programming. `E2E_SHOTS=<carpeta>`
 * keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import type { StatisticalCalculationDto } from "../../src/features/valuations/calculation/statistical-types";
import { BASE_URL, call, createWorld, prisma, valuationCatalogIds, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;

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

const KEYS = ["area", "custom:plantas", "custom:edad"];
/** Area, floors, age and price of invented houses and lots. */
const HOUSES = [[120, 2, 10, 2_400_000], [150, 2, 5, 3_100_000], [90, 1, 20, 1_500_000], [200, 3, 8, 4_200_000], [110, 2, 15, 2_000_000], [170, 2, 3, 3_700_000]];
const LOTS = [[300, 1, 0, 1_800_000], [250, 1, 0, 1_600_000], [400, 1, 0, 2_300_000], [350, 1, 0, 2_100_000], [280, 1, 0, 1_750_000]];

/** Saved as before 7 Dec 2026: both methods on the same comparables, shown in the dictamen. */
function payload(type: string, rows: number[][], variables: string[]) {
  return {
    settings: {
      comparableType: type,
      fields: [{ key: "area", label: "SUPERFICIE" }, { key: "custom:plantas", label: "PLANTAS" }, { key: "custom:edad", label: "EDAD" }],
      subject: { area: "140", "custom:plantas": "2", "custom:edad": "7" },
      dependent: "PRICE",
      variables: variables.map((key) => ({ key, coding: "DIRECT" })),
      regression: { enabled: true, showInDictamen: true, title: null, showResidual: false },
      goal: { enabled: true, showInDictamen: true, title: null },
      showComparison: true,
    },
    comparables: rows.map((row, index) => ({ id: `c-${index + 1}`, reference: index + 1, price: row[3], values: Object.fromEntries(KEYS.map((key, j) => [key, String(row[j])])) })),
  };
}

const read = async (actor: Actor, id: string, type: string) => (await call(actor, "GET", `/api/avaluos/${id}/estadistico?tipo=${type}`)).data as unknown as StatisticalCalculationDto;

async function waitFor(check: () => Promise<boolean>, what: string, page: Page) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await check()) return;
    await page.waitForTimeout(500);
  }
  assert.fail(`No se cumplió: ${what}`);
}

const generatedBlocks = (page: Page) => page.locator('[data-block-id^="motor-estadistico-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-block-id")));

test("métodos alternativos: una pestaña por método, los mercados en orden, comparables propios y el dictamen por método", { skip: SKIP, timeout: 500_000 }, async () => {
  const actor = world.a.valuador;
  const created = await call(actor, "POST", "/api/avaluos", { json: { title: "Métodos alternativos E2E", clientName: "Cliente Inventado", ...(await valuationCatalogIds()) } });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  for (const [type, rows, variables] of [["INMUEBLE_VENTA", HOUSES, ["area", "custom:edad"]], ["TERRENO_VENTA", LOTS, ["area"]]] as const) {
    const saved = await call(actor, "PUT", `/api/avaluos/${id}/estadistico?tipo=${type}`, { json: payload(type, rows, [...variables]) });
    assert.equal(saved.status, 200, JSON.stringify(saved.data).slice(0, 300));
  }

  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1600, height: 1300 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /M[EÉ]TODOS ALTERNATIVOS/ }).first().click({ timeout: 180_000 });

  // The markets' bar, with a tab per method; the regression's open.
  const bar = page.locator("[data-methods-here]");
  await bar.waitFor({ timeout: 60_000 });
  assert.equal(await bar.getAttribute("data-methods-here"), "regression");
  assert.deepEqual(await bar.getByRole("tab").allTextContents(), ["Regresión lineal múltiple", "Programación por metas"]);
  assert.equal(await page.locator("[data-approach-here]").count(), 0, "one bar, not two");
  const regressionTab = page.locator('[data-method-tab="regression"]');
  await regressionTab.locator('[data-comparable-type="INMUEBLE_VENTA"] table[aria-label="Comparables de los métodos alternativos"]').waitFor({ timeout: 60_000 });
  // Land first, then buildings; only the regression in this tab.
  assert.deepEqual(await regressionTab.locator("[data-comparable-type]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-comparable-type"))), ["TERRENO_VENTA", "INMUEBLE_VENTA"]);
  assert.equal(await regressionTab.getByText("Regresión lineal múltiple (RLM)", { exact: false }).count() > 0, true);
  assert.equal(await regressionTab.getByText("Programación por metas (PM)").count(), 0);
  // Below, only the regression's pages, of both markets.
  await waitFor(async () => (await generatedBlocks(page)).length === 2, "las páginas de la regresión", page);
  assert.deepEqual(await generatedBlocks(page), ["motor-estadistico-terreno_venta-metodo-regresion", "motor-estadistico-inmueble_venta-metodo-regresion"]);
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/1-pestana-regresion.png` });
    await regressionTab.locator('[data-comparable-type="INMUEBLE_VENTA"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/2-regresion-inmuebles-en-venta.png` });
    await page.locator('[data-block-id="motor-estadistico-terreno_venta-metodo-regresion"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/3-regresion-paginas-del-dictamen.png` });
  }

  // The goal programming's tab: only it, with its own comparables.
  await bar.getByRole("tab", { name: "Programación por metas" }).click();
  await page.locator("[data-methods-here=goal]").waitFor();
  const goalTab = page.locator('[data-method-tab="goal"]');
  await goalTab.locator('[data-comparable-type="TERRENO_VENTA"][data-method="goal"]').waitFor();
  assert.equal(await goalTab.getByText("Regresión lineal múltiple (RLM)").count(), 0);
  await waitFor(async () => JSON.stringify(await generatedBlocks(page)) === JSON.stringify(["motor-estadistico-terreno_venta-metodo-metas", "motor-estadistico-inmueble_venta-metodo-metas"]), "las páginas de la programación por metas", page);
  await page.evaluate(() => window.scrollTo(0, 0));
  // The bar sticks over the section while it scrolls and is opaque: the tables' headers under it never show through.
  const layers = await page.locator("[data-here-bar]").evaluate((node) => [node, node.firstElementChild as Element].map((layer) => getComputedStyle(layer).backgroundColor));
  // A colour with an alpha below 1 («/ 0.15», «rgba(…, 0.15)») or «transparent» would let them show.
  for (const color of layers) assert.doesNotMatch(color, /transparent|\/\s*0?\.\d|,\s*0?\.\d+\)$/, `la barra «Estás en» es opaca: ${layers.join(" · ")}`);
  if (SHOTS) {
    await goalTab.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/4-pestana-programacion-por-metas.png` });
  }
  // A lot out of the goal programming only: the regression keeps its five.
  const land = goalTab.locator('[data-comparable-type="TERRENO_VENTA"]');
  await land.getByRole("button", { name: "Quitar comparable 5" }).click();
  await waitFor(async () => (await read(actor, id, "TERRENO_VENTA")).settings.goalCapture?.comparables.length === 4, "el guardado de la programación por metas", page);
  const landSaved = await read(actor, id, "TERRENO_VENTA");
  assert.equal(landSaved.comparables.length, 5, "the regression's comparables stay");
  await bar.getByRole("tab", { name: "Regresión lineal múltiple" }).click();
  assert.equal(await regressionTab.locator('[data-comparable-type="TERRENO_VENTA"] [aria-label="Quitar comparable 5"]').count(), 1);
  await bar.getByRole("tab", { name: "Programación por metas" }).click();
  assert.equal(await goalTab.locator('[data-comparable-type="TERRENO_VENTA"] [aria-label="Quitar comparable 5"]').count(), 0);

  // The dictamen: every regression first, then every goal programming, land before buildings.
  const save = page.locator("button[data-save-state]:visible").first();
  await save.click();
  await page.waitForFunction(() => [...document.querySelectorAll("button[data-save-state]")].some((element) => element.getAttribute("data-save-state") === "saved"), null, { timeout: 60_000 });
  const preview = await context.newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const titles = [
    "REGRESIÓN LINEAL MÚLTIPLE (TERRENOS EN VENTA)", "REGRESIÓN LINEAL MÚLTIPLE (INMUEBLES EN VENTA)",
    "PROGRAMACIÓN POR METAS (TERRENOS EN VENTA)", "PROGRAMACIÓN POR METAS (INMUEBLES EN VENTA)",
  ];
  await preview.locator("article[data-document-page]", { hasText: titles[3] }).first().waitFor({ timeout: 120_000 });
  const text = await preview.locator("article[data-document-page]").allInnerTexts().then((pages) => pages.join("\n"));
  const at = titles.map((title) => text.indexOf(title));
  assert.ok(at.every((index) => index >= 0), at.join(", "));
  assert.deepEqual([...at].sort((a, b) => a - b), at, "in the order of the tabs");
  if (SHOTS) {
    await preview.locator("article[data-document-page]", { hasText: titles[0] }).first().scrollIntoViewIfNeeded();
    await preview.waitForTimeout(1_000);
    await preview.screenshot({ path: `${SHOTS}/5-dictamen-regresion.png` });
    await preview.locator("article[data-document-page]", { hasText: titles[2] }).first().scrollIntoViewIfNeeded();
    await preview.waitForTimeout(1_000);
    await preview.screenshot({ path: `${SHOTS}/6-dictamen-programacion-por-metas.png` });
  }
  await preview.close();

  // A market added from the goal programming's tab starts with it on, after the markets for sale; the regression stays off in it.
  await goalTab.getByRole("button", { name: "Inmuebles en renta" }).click();
  const rent = goalTab.locator('[data-comparable-type="INMUEBLE_RENTA"]');
  await rent.locator('table[aria-label="Comparables de los métodos alternativos"]').waitFor({ timeout: 30_000 });
  assert.deepEqual(await goalTab.locator("[data-comparable-type]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-comparable-type"))), ["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA"]);
  await waitFor(async () => {
    const saved = await read(actor, id, "INMUEBLE_RENTA");
    return saved.configured && saved.settings.goal.enabled && !saved.settings.regression.enabled;
  }, "el mercado nuevo con la programación por metas", page);
  await bar.getByRole("tab", { name: "Regresión lineal múltiple" }).click();
  await regressionTab.locator('[data-comparable-type="INMUEBLE_RENTA"] [data-method-off]').waitFor();
  await bar.getByRole("tab", { name: "Programación por metas" }).click();

  // «Calcular por programación por metas» off: no market calculates it nor prints it; the capture stays.
  await goalTab.getByRole("switch", { name: "Calcular por programación por metas" }).click();
  await waitFor(async () => {
    const all = await Promise.all(["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA"].map((type) => read(actor, id, type)));
    return all.every((item) => !item.settings.goal.enabled);
  }, "la programación por metas apagada en los tres mercados", page);
  await waitFor(async () => (await generatedBlocks(page)).length === 0, "sin páginas de la programación por metas", page);
  assert.equal(await goalTab.locator("[data-method-off]").count(), 3);
  assert.equal((await read(actor, id, "TERRENO_VENTA")).settings.goalCapture?.comparables.length, 4, "what was captured stays");
  if (SHOTS) {
    await goalTab.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/7-programacion-por-metas-apagada.png` });
  }
  // The regression is untouched.
  await bar.getByRole("tab", { name: "Regresión lineal múltiple" }).click();
  await waitFor(async () => (await generatedBlocks(page)).length === 2, "las páginas de la regresión siguen", page);
  assert.equal((await read(actor, id, "INMUEBLE_VENTA")).settings.regression.enabled, true);
  await context.close();
});
