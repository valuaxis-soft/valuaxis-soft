/**
 * QA of 6 Dec 2026 on calculation and machinery (videos 9.16 and 9.17), in a
 * browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped):
 * a formula that reads another table of the calculation (machinery and a
 * property), the check boxes of any table, the label of the expenses row,
 * «Valor de cotización en MXN» with the indexation on, the range of the
 * factors' annex, the resumen de valores and «Restaurar el recuadro».
 * E2E_SHOTS: a folder for the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { CONCLUSION_KEYS, conceptCalculationKey } from "../../src/features/valuations/calculation/conclusion-document";
import { EMPTY_MACHINERY_INDEXATION, type MachineryCostDto } from "../../src/features/valuations/calculation/machinery-types";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Concept } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { BASE_URL, call, costPayload, createValuation, createWorld, prisma, valuationCatalogIds, waitForServer, type Actor, type World } from "./support";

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

const shoot = async (target: Page | Locator, name: string) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await target.screenshot({ path: join(SHOTS, `${name}.png`) });
};

/** A machine with the firm's example cost and market, saved as the editor saves them. */
async function machineValuation(actor: Actor, title: string, cost: MachineryCostDto = workbookCost): Promise<string> {
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title, clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Retroexcavadora" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost, market: workbookMarket } })).status, 200);
  return id;
}

async function openSection(actor: Actor, id: string, tab: RegExp): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: tab }).or(page.getByRole("button", { name: "Continuar aquí" })).first().waitFor({ timeout: 180_000 });
  await continueHere(page);
  await page.getByRole("tab", { name: tab }).first().click({ timeout: 180_000 }).catch(async (error) => {
    if (process.env.E2E_DEBUG) await page.screenshot({ path: process.env.E2E_DEBUG, fullPage: false });
    throw error;
  });
  await page.waitForTimeout(5_000);
  return page;
}

/** The workspace opened by an earlier page of the test asks where to edit: here. */
async function continueHere(page: Page) {
  const here = page.getByRole("button", { name: "Continuar aquí" });
  if (await here.isVisible().catch(() => false)) await here.click();
}

async function saveNow(page: Page) {
  await page.locator("button[data-save-state]:visible").first().click();
  await page.waitForFunction(() => [...document.querySelectorAll("button[data-save-state]")].some((element) => element.getAttribute("data-save-state") === "saved"), null, { timeout: 30_000 });
}

const gridCell = (page: Page, table: string, row: number, col: number) =>
  page.locator(`[data-table-editor$="${table}"] td[data-grid-row="${row}"][data-grid-col="${col}"]`);
const cellText = (cell: Locator) => cell.evaluate((td) => [...td.querySelectorAll("input")].map((input) => (input as HTMLInputElement).value).join("/"));

/** Adds a row to a table of the calculation with «Agregar fila»; its index. */
async function addRow(page: Page, table: string): Promise<number> {
  const editor = page.locator(`[data-table-editor$="${table}"]`).first();
  await editor.scrollIntoViewIfNeeded();
  const before = await editor.locator('td[data-grid-col="0"]').count();
  await editor.getByRole("button", { name: "Agregar fila" }).click();
  await page.waitForFunction(([selector, count]) => document.querySelectorAll(selector).length > count, [`[data-table-editor$="${table}"] td[data-grid-col="0"]`, before] as const, { timeout: 20_000 })
    .catch(async (error) => {
      if (process.env.E2E_DEBUG) await editor.screenshot({ path: process.env.E2E_DEBUG });
      throw error;
    });
  return before;
}

async function typeIn(page: Page, cell: Locator, text: string) {
  await cell.click();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
}

test("9.16.18: una fórmula de un renglón propio lee otra tabla del cálculo de maquinaria, escrita o con clic, y se imprime", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Fórmula entre tablas E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  const row = await addRow(page, "tabla-vrn-instalado");
  // A captured cell (D1, $65,000.00) and a calculated one (I1, $1,147,250.00), typed.
  await typeIn(page, gridCell(page, "tabla-vrn-instalado", row, 0), "=[V.R.N. unitario del bien]!D1");
  await typeIn(page, gridCell(page, "tabla-vrn-instalado", row, 1), "=A1*[V.R.N. unitario del bien]!I1");
  // Chosen with «=» and a click on the other table.
  await gridCell(page, "tabla-vrn-instalado", row, 2).click();
  await page.keyboard.type("=");
  await gridCell(page, "tabla-vrn-unitario", 0, 3).click();
  await page.keyboard.type("*3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(([selector]) => (document.querySelector(selector) as HTMLInputElement | null)?.value === "$195,000.00", [`[data-table-editor$="tabla-vrn-instalado"] td[data-grid-row="${row}"][data-grid-col="2"] input`] as const, { timeout: 20_000 });
  assert.equal(await cellText(gridCell(page, "tabla-vrn-instalado", row, 0)), "$65,000.00");
  assert.equal(await cellText(gridCell(page, "tabla-vrn-instalado", row, 1)), "$11,472.50", "1 % × $1,147,250.00");
  assert.equal(await page.locator('[data-table-editor$="tabla-vrn-instalado"]').getByText("#REF!").count(), 0);
  await gridCell(page, "tabla-vrn-instalado", row, 2).scrollIntoViewIfNeeded();
  await shoot(page, "9.16.18-despues-formula-a-otra-tabla-del-calculo");
  await saveNow(page);

  const preview = await page.context().newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await preview.getByText("$195,000.00").first().waitFor({ timeout: 90_000 });
  assert.equal(await preview.getByText("#REF!").count(), 0);
  await page.context().close();
});

test("9.16.18: en un inmueble, un renglón propio de «Valor de las construcciones» lee el terreno", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Fórmula entre tablas inmueble E2E");
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/costos`, {
    json: { ...costPayload, constructions: [{ ref: "T-1", description: "Casa habitación", classification: "Moderno", quality: "Media", area: 120, age: 10, usefulLife: 60, conservation: 1, otherFactor: 1, completion: 1, undivided: 1, unitReplacementCost: 12000 }] },
  })).status, 200);
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByText(/ENF\. COSTOS/).first().click({ timeout: 120_000 });
  await page.locator('[data-table-editor$="tabla-terreno"]').first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(4_000);
  // B1 of «Terreno» is its surface, 200 m².
  assert.match(await cellText(gridCell(page, "tabla-terreno", 0, 1)), /^200/);
  const row = await addRow(page, "tabla-construcciones-valores");
  await typeIn(page, gridCell(page, "tabla-construcciones-valores", row, 0), "=[Terreno]!B1*2");
  const computed = gridCell(page, "tabla-construcciones-valores", row, 0);
  await page.waitForFunction(([selector]) => /(^|\D)400(\.00)?$/.test((document.querySelector(selector) as HTMLInputElement | null)?.value ?? ""), [`[data-table-editor$="tabla-construcciones-valores"] td[data-grid-row="${row}"][data-grid-col="0"] input`] as const, { timeout: 20_000 })
    .catch(async (error) => { throw new Error(`${error}: ${await cellText(computed)}`); });
  await gridCell(page, "tabla-construcciones-valores", row, 0).scrollIntoViewIfNeeded();
  await shoot(page, "9.16.18-despues-inmueble-formula-al-terreno");
  await context.close();
});

test("9.16.14: la casilla «( X ) / ( )» se marca con un clic en una columna nueva y en una columna de casillas", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Casillas E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  // A column inserted beside the options of «Cotización» brings its box, and a click marks it.
  const header = page.locator('[data-table-editor$="tabla-cotizacion"] th[data-grid-col="3"]').first();
  await header.scrollIntoViewIfNeeded();
  await header.click({ button: "right" });
  await page.getByText("Insertar columna a la derecha", { exact: true }).last().click();
  const box = page.locator('[data-table-editor$="tabla-cotizacion"] td[data-grid-row="0"][data-grid-col="4"] [data-check-box]');
  await box.waitFor({ timeout: 20_000 });
  assert.equal(await box.getAttribute("data-check-box"), "off");
  await box.click();
  await page.waitForFunction(() => document.querySelector('[data-table-editor$="tabla-cotizacion"] td[data-grid-row="0"][data-grid-col="4"] [data-check-box]')?.getAttribute("data-check-box") === "on", null, { timeout: 20_000 });
  await shoot(page.locator('[data-table-editor$="tabla-cotizacion"]').first(), "9.16.14-despues-columna-nueva-con-casilla-marcada");
  await box.click();
  await page.waitForFunction(() => document.querySelector('[data-table-editor$="tabla-cotizacion"] td[data-grid-row="0"][data-grid-col="4"] [data-check-box]')?.getAttribute("data-check-box") === "off", null, { timeout: 20_000 });

  // «Columna de casillas» on a column of the appraiser's in «V.R.N. instalado del bien».
  const last = page.locator('[data-table-editor$="tabla-vrn-instalado"] th[data-grid-col="7"]').first();
  await last.scrollIntoViewIfNeeded();
  await last.click({ button: "right" });
  await page.getByText("Insertar columna a la derecha", { exact: true }).last().click();
  const added = page.locator('[data-table-editor$="tabla-vrn-instalado"] th[data-grid-col="8"]').first();
  await added.waitFor({ timeout: 20_000 });
  await added.click({ button: "right" });
  await page.getByText("Columna de casillas ( X ) / ( )", { exact: true }).last().click();
  const boxes = page.locator('[data-table-editor$="tabla-vrn-instalado"] td[data-grid-col="8"] [data-check-box]');
  await page.waitForFunction(() => document.querySelectorAll('[data-table-editor$="tabla-vrn-instalado"] td[data-grid-col="8"] [data-check-box]').length >= 2, null, { timeout: 20_000 });
  await boxes.first().click();
  await page.waitForFunction(() => document.querySelector('[data-table-editor$="tabla-vrn-instalado"] td[data-grid-row="0"][data-grid-col="8"] [data-check-box]')?.getAttribute("data-check-box") === "on", null, { timeout: 20_000 });
  await shoot(page.locator('[data-table-editor$="tabla-vrn-instalado"]').first(), "9.16.14-despues-columna-de-casillas");
  await page.context().close();
});

test("9.16.16: el renglón 2 de «V.R.N. instalado del bien» dice qué es y se oculta del dictamen como cualquier renglón", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Renglón de gastos E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  const label = gridCell(page, "tabla-vrn-instalado", 1, 7);
  await label.scrollIntoViewIfNeeded();
  assert.equal(await cellText(label), "Importe de los gastos (MXN)");
  assert.equal(await label.locator("input[aria-invalid]").count(), 0, "not marked red");
  await shoot(page.locator('[data-table-editor$="tabla-vrn-instalado"]').first(), "9.16.16-despues-renglon-2-con-rotulo");
  await page.locator('[data-table-editor$="tabla-vrn-instalado"] td[title="Fila 2 en las fórmulas"]').click({ button: "right" });
  await page.getByText("Ocultar fila en el dictamen", { exact: true }).last().click();
  await page.locator('[data-table-editor$="tabla-vrn-instalado"] tr[data-row-hidden]').waitFor({ timeout: 20_000 });
  await page.context().close();
});

test("con la indexación encendida, «Valor de cotización en MXN» es D×E y el V.R.N. unitario dice que viene de la indexación", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const cost: MachineryCostDto = {
    ...workbookCost,
    item: { ...workbookCost.item, quotedPrice: 525_000, exchangeRate: 1 },
    indexation: { ...EMPTY_MACHINERY_INDEXATION, price: 2_500, originYear: "1966", originIndex: 31.4, currentYear: "2025", currentIndex: 309.52 },
  };
  const id = await machineValuation(actor, "Indexación E2E", cost);
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  const quoted = gridCell(page, "tabla-vrn-unitario", 0, 6);
  await quoted.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => /525,000\.00/.test(([...document.querySelectorAll('[data-table-editor$="tabla-vrn-unitario"] td[data-grid-row="0"][data-grid-col="6"] input')] as HTMLInputElement[]).map((input) => input.value).join("")), null, { timeout: 30_000 });
  const unit = page.getByRole("textbox", { name: "V.R.N. unitario (de la indexación)", exact: true });
  await unit.waitFor({ timeout: 20_000 });
  assert.match((await unit.getAttribute("title")) ?? "", /Viene de la indexación/);
  await shoot(page.locator('[data-table-editor$="tabla-vrn-unitario"]').first(), "indexacion-despues-cotizacion-mxn-es-DxE");
  await page.context().close();
});

test("9.17.19: el rango de «Edad FEd» del anexo de factores no sale en rojo", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Rango de factores E2E");
  const page = await openSection(actor, id, /FACT\. HOMOLOGACI[OÓ]N/);
  await page.waitForFunction(() => [...document.querySelectorAll("[data-table-editor] input")].some((input) => /\d\s*–\s*\d/.test((input as HTMLInputElement).value)), null, { timeout: 90_000 });
  const handle = await page.evaluateHandle(() => [...document.querySelectorAll("[data-table-editor] input")].find((input) => /\d\s*–\s*\d/.test((input as HTMLInputElement).value))!);
  const range = page.locator("[data-qa-range]");
  await handle.evaluate((input) => (input as HTMLElement).setAttribute("data-qa-range", ""));
  await range.scrollIntoViewIfNeeded();
  assert.equal(await range.getAttribute("aria-invalid"), null);
  await shoot(page, "9.17.19-despues-rango-edad-fed-sin-rojo");
  await page.context().close();
});

test("resumen de valores: «Sin calcular» no viene marcado y «Restaurar el recuadro» trae su cifra sin recargar", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Resumen y recuadro E2E");
  // Opened once so the calculation writes the conclusion; then its concluded value is deleted.
  let page = await openSection(actor, id, /CONCLUSI[OÓ]N/);
  await page.locator("[data-concluded-value-frame]").first().waitFor({ timeout: 90_000 });
  await saveNow(page);
  await page.context().close();
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const concluded = new Set<string>([CONCLUSION_KEYS.value, CONCLUSION_KEYS.words]);
  const keep = (concept: Concept) => !concluded.has(conceptCalculationKey(concept) ?? "");
  const sections = initialSectionsFor(detail).map((section): AppSection => ({
    ...section,
    blocks: section.blocks.map((block) => ({ ...block, concepts: block.concepts.filter(keep), apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: apartado.concepts.filter(keep) })) })),
  }));
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(sections) as never });

  page = await openSection(actor, id, /CONCLUSI[OÓ]N/);
  const summary = page.locator("[data-conclusion-summary]");
  await summary.waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => Boolean(document.querySelector('[data-summary-source="costos"] [data-summary-value]')?.getAttribute("data-summary-value")), null, { timeout: 60_000 });
  assert.equal(await summary.locator('[data-summary-source="ingresos"] [data-summary-value]').getAttribute("data-summary-value"), "");
  assert.notEqual(await summary.locator('[data-summary-source="ingresos"]').getByRole("checkbox").getAttribute("aria-checked"), "true");
  assert.equal(await summary.locator('[data-summary-source="costos"]').getByRole("checkbox").getAttribute("aria-checked"), "true");
  await shoot(summary, "resumen-despues-sin-calcular-no-marcado");

  assert.equal(await page.locator("[data-concluded-value-frame]").count(), 0);
  await page.getByRole("button", { name: "Restaurar el recuadro" }).click();
  const frame = page.locator("[data-concluded-value-frame]").first();
  await frame.waitFor({ timeout: 30_000 });
  // Its figure at once, without reloading.
  await page.waitForFunction(() => [...document.querySelectorAll("[data-concluded-value-frame] input, [data-concluded-value-frame] textarea")].some((field) => /\d/.test((field as HTMLInputElement).value)), null, { timeout: 30_000 });
  await frame.scrollIntoViewIfNeeded();
  await shoot(page, "9.17.18-despues-restaurado-con-cifra-sin-recargar");
  await page.context().close();
});

test("9.16.4: un recuadro «Con fondo tenue» deja ver su tinte en el editor, también detrás de sus campos", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Fondo tenue editor E2E");
  const page = await openSection(actor, id, /MERCADO/);
  const relief = page.locator("[data-box-relief-select]").first();
  await relief.scrollIntoViewIfNeeded();
  await relief.selectOption("tone");
  const box = page.locator('[data-box-editor][data-box-relief="tone"]').first();
  await box.waitFor({ timeout: 20_000 });
  const backgrounds = await box.evaluate((element) => ({
    box: getComputedStyle(element).backgroundColor,
    fields: [...element.querySelectorAll("input, textarea")].filter((field) => field !== document.activeElement).map((field) => getComputedStyle(field).backgroundColor),
  }));
  assert.notEqual(backgrounds.box, "rgb(255, 255, 255)");
  assert.ok(backgrounds.fields.every((color) => color === "rgba(0, 0, 0, 0)"), backgrounds.fields.join(" | "));
  await shoot(page.locator("section", { has: relief }).first(), "9.16.4-despues-fondo-tenue-en-el-editor");
  await page.context().close();
});
