/**
 * Videos 9.16 and 9.17 (6 Dec 2026) in a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped). E2E_SHOTS: a folder for the
 * screenshots. Invented data (the firm's example machine of its book).
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import type { MachineryCostDto } from "../../src/features/valuations/calculation/machinery-types";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { BASE_URL, call, createValuation, createWorld, prisma, valuationCatalogIds, waitForServer, type Actor, type World } from "./support";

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
async function machineValuation(actor: Actor, title: string): Promise<string> {
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title, clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Retroexcavadora" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: workbookCost, market: workbookMarket } })).status, 200);
  return id;
}

async function openSection(actor: Actor, id: string, tab: RegExp): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: tab }).first().click({ timeout: 180_000 });
  await page.waitForTimeout(5_000);
  return page;
}

/** «Guardar cambios» of the top bar, and its confirmation. */
async function saveNow(page: Page) {
  const button = page.locator("button[data-save-state]:visible").first();
  await button.click();
  await page.waitForFunction(() => [...document.querySelectorAll("button[data-save-state]")].some((element) => element.getAttribute("data-save-state") === "saved"), null, { timeout: 30_000 });
}

async function savedCost(actor: Actor, id: string, done: (cost: MachineryCostDto) => boolean): Promise<MachineryCostDto> {
  let cost: MachineryCostDto | null = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    cost = ((await call(actor, "GET", `/api/avaluos/${id}/maquinaria`)).data as { cost: MachineryCostDto }).cost;
    if (done(cost)) return cost;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return cost!;
}

test("9.17.1: las cifras del enfoque de costos de maquinaria se escriben encima, el cálculo sigue con ellas y vuelven a su fórmula", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Costos escribibles E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);

  const unit = page.getByRole("textbox", { name: "V.R.N. unitario", exact: true });
  await unit.scrollIntoViewIfNeeded();
  // The calculation's figure, open to be typed over: 65,000 × 17.65.
  assert.match(await unit.inputValue(), /1,147,250\.00/);
  assert.equal(await unit.isEditable(), true);
  await shoot(page, "9.17.1-antes-costos-vrn-unitario-escribible");
  await unit.click();
  await page.keyboard.type("1000000");
  await page.keyboard.press("Enter");

  // What follows is calculated with it: the installed V.R.N. is 1,000,000 × 1.09.
  const installed = page.getByRole("textbox", { name: "V.R.N. instalado", exact: true });
  await installed.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll("input")].some((input) => input.getAttribute("aria-label") === "V.R.N. instalado" && input.value.includes("1,090,000.00")), null, { timeout: 20_000 });
  await shoot(page, "9.17.1-despues-costos-vrn-unitario-escrito");
  let cost = await savedCost(actor, id, (saved) => saved.item.figures?.newReplacementValue === 1_000_000);
  assert.equal(cost.item.figures?.newReplacementValue, 1_000_000);

  // The FEd, the FRe and the box of the V.N.R. too: nothing of the calculation is locked.
  const box = page.getByRole("textbox", { name: "Valor neto de reposición del bien (V.N.R.)", exact: true });
  await box.scrollIntoViewIfNeeded();
  assert.equal(await box.isEditable(), true);
  const physical = page.getByRole("textbox", { name: "Valor físico del bien V.N.R.", exact: true });
  await physical.scrollIntoViewIfNeeded();
  await physical.click();
  await page.keyboard.type("950000");
  await page.keyboard.press("Enter");
  cost = await savedCost(actor, id, (saved) => saved.figures?.physicalValue === 950_000);
  assert.equal(cost.figures?.physicalValue, 950_000);
  // The amount in words follows the figure written, with its mark.
  await page.waitForFunction(() => (document.body.textContent ?? "").includes("NOVECIENTOS CINCUENTA MIL PESOS"), null, { timeout: 20_000 });
  assert.equal(await page.locator("[data-physical-value] [data-figure-typed]").count(), 1);
  await shoot(page, "9.17.1-despues-valor-fisico-escrito");

  // Emptied, the system's formula is back.
  await unit.scrollIntoViewIfNeeded();
  await unit.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  cost = await savedCost(actor, id, (saved) => saved.item.figures?.newReplacementValue === undefined);
  assert.equal(cost.item.figures?.newReplacementValue, undefined);
  await page.context().close();
});

test("9.17.1: una cifra gris de una tabla del cálculo se escribe encima, queda marcada, se guarda y vacía regresa la del sistema", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Celdas del sistema E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  // The amounts of the expenses (second row of «V.R.N. instalado del bien») are the calculation's, in gray.
  const amount = () => page.locator('[data-table-cell$="tabla-vrn-instalado"][data-row="1"][data-col="0"]');
  await amount().scrollIntoViewIfNeeded();
  assert.equal(await amount().getAttribute("data-calculated"), "");
  assert.equal(await amount().getAttribute("readonly"), null);
  await amount().click();
  await page.keyboard.type("12345");
  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-table-cell$="tabla-vrn-instalado"][data-row="1"][data-col="0"][data-typed-over]', { timeout: 20_000 });
  await shoot(page, "9.17.1-despues-cifra-gris-escrita-encima");
  // Kept with the table: the page opened again shows it, marked.
  await saveNow(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: /ENF\. COSTOS/ }).first().click({ timeout: 180_000 });
  await page.waitForTimeout(5_000);
  await amount().scrollIntoViewIfNeeded();
  await page.waitForSelector('[data-table-cell$="tabla-vrn-instalado"][data-row="1"][data-col="0"][data-typed-over]', { timeout: 30_000 });
  assert.match(await amount().inputValue(), /12,?345/);
  // Emptied, it is the calculation's again.
  await amount().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-table-cell$="tabla-vrn-instalado"][data-row="1"][data-col="0"][data-calculated]', { timeout: 20_000 });
  assert.match(await amount().inputValue(), /\$\s?11,472\.50/);
  await page.context().close();
});

test("9.17.1: una cifra que el cálculo escribe en un recuadro se escribe encima, se marca, se imprime y vuelve a la del sistema", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Cifra de recuadro escrita E2E");
  const page = await openSection(actor, id, /MERCADO/);
  const figure = page.locator('[data-box-calculated-figure="valores.mean"]').first();
  await figure.scrollIntoViewIfNeeded();
  const system = await figure.inputValue();
  assert.match(system, /\d/);
  await shoot(figure.locator("xpath=ancestor::section[1]"), "9.17.1-antes-cifra-del-recuadro-del-sistema");
  await figure.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("$1,234,567.00");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('[data-box-calculated-figure="valores.mean"]')?.hasAttribute("data-typed-over") === true, null, { timeout: 10_000 });
  assert.equal(await figure.inputValue(), "$1,234,567.00");
  await shoot(figure.locator("xpath=ancestor::section[1]"), "9.17.1-despues-cifra-del-recuadro-escrita-encima");
  await saveNow(page);
  const preview = await page.context().newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await preview.getByText("$1,234,567.00").first().waitFor({ timeout: 90_000 });
  await preview.close();
  // Its menu gives the system's back.
  await figure.locator("xpath=ancestor::*[@data-box-row][1]").click({ button: "right" });
  await page.locator("[data-box-restore-system]:visible").first().click();
  await page.waitForFunction(() => !document.querySelector('[data-box-calculated-figure="valores.mean"]')?.hasAttribute("data-typed-over"), null, { timeout: 10_000 });
  assert.equal(await figure.inputValue(), system);
  await page.context().close();
});

test("9.16.11 y 9.17.10: los recuadros de una tabla se quitan con su bote y el grupo vacío se reduce a «Agregar recuadro de conclusión»", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Recuadros quitados E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  const trash = page.locator("[data-boxes-remove-all]").first();
  await trash.scrollIntoViewIfNeeded();
  const group = page.locator("section", { has: trash }).first();
  await shoot(group, "9.17.10-antes-grupo-de-la-tabla-con-bote");
  const before = await page.locator("[data-boxes-remove-all]").count();
  await trash.click();
  await page.getByRole("button", { name: "Quitar los recuadros", exact: true }).click();
  // The frame goes: only «Agregar recuadro de conclusión» and what was taken out, to put it back.
  const collapsed = page.locator("[data-boxes-collapsed]").first();
  await collapsed.waitFor({ timeout: 20_000 });
  assert.equal(await page.locator("[data-boxes-remove-all]").count(), before - 1);
  await collapsed.scrollIntoViewIfNeeded();
  await shoot(collapsed.locator("xpath=.."), "9.16.11-despues-grupo-vacio-reducido");
  await collapsed.locator("[data-boxes-removed-menu]").click();
  await page.getByRole("menuitem").first().click();
  await page.waitForFunction((count) => document.querySelectorAll("[data-boxes-remove-all]").length === count, before, { timeout: 20_000 });
  await page.context().close();
});

test("9.16.5: una fórmula se guarda solo con su leyenda y en su lugar no se imprime nada", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Leyenda sin fórmula E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  // The first «Agregar» of a block or subblock that offers «Fórmula».
  const adds = page.locator('[data-structural-action="add"]:not([disabled]):visible');
  for (let at = 0; at < (await adds.count()); at += 1) {
    await adds.nth(at).scrollIntoViewIfNeeded();
    await adds.nth(at).click();
    const formula = page.locator("[data-content-creation-formula]:visible");
    if (await formula.count()) {
      await formula.first().click();
      break;
    }
    await page.keyboard.press("Escape");
  }
  const dialog = page.locator("[data-formula-dialog]");
  await dialog.waitFor({ timeout: 20_000 });
  const save = dialog.locator("[data-formula-save]");
  assert.equal(await save.isDisabled(), true, "empty, nothing to save");
  await dialog.locator("[data-formula-legend-field]").fill("Donde las variables son:\nt0 = Instante inicial\nD0 = 1");
  assert.equal(await save.isDisabled(), false, "the legend alone is saved");
  await shoot(dialog, "9.16.5-despues-dialogo-solo-leyenda");
  await save.click();
  const field = page.locator("[data-formula-field]").filter({ hasText: "Instante inicial" }).first();
  await field.waitFor({ timeout: 20_000 });
  assert.equal(await field.locator("math").count(), 0, "nothing printed in the formula's place");
  await field.scrollIntoViewIfNeeded();
  await shoot(field, "9.16.5-despues-concepto-solo-leyenda");
  await page.context().close();
});

test("9.16.2: «Cifra en letras» en la tercera columna de un renglón, con la guía de la etiqueta muy a la derecha, no sale del margen", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Cifra en letras al margen E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  // As in the video: two «.» to push it, and the amount in words in the third column, its label guide moved right.
  const concepts = [
    { id: "e2e-d1", label: "", value: ".", enabled: true, type: "paragraph" as const },
    { id: "e2e-d2", label: "", value: ".", enabled: true, type: "paragraph" as const },
    { id: "e2e-cifra", label: "Cifra en letras", value: "(SETECIENTOS VEINTE MIL PESOS 00/100 M.N.)", enabled: true, type: "text" as const },
  ];
  const rows = [{ id: "e2e-r0", columns: concepts.map((concept) => ({ id: `e2e-c-${concept.id}`, conceptPresentation: { mode: "custom" as const, labelGuideOffsetPx: 120 }, items: [{ type: "concept" as const, id: concept.id }] })) }];
  const sections = initialSectionsFor(detail).map((section) => getCanonicalSectionKey(section.id) !== "DATOS_GENERALES" ? section : {
    ...section,
    blocks: [{ id: "e2e-datos", title: "DATOS", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [],
      apartados: [{ id: "e2e-van", title: "CÁLCULO DEL VALOR ACTUAL NETO (VAN)", enabled: true, concepts, tables: [], images: [], contentLayout: { version: 2, rows } }] }],
  } as AppSection);
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(sections) as never });

  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const editor = await context.newPage();
  await editor.addInitScript("globalThis.__name = (target) => target");
  await editor.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await editor.getByRole("tab", { name: /DATOS/ }).first().click({ timeout: 180_000 });
  await editor.waitForTimeout(4_000);
  const preview = await context.newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const label = preview.getByText("Cifra en letras").first();
  await label.waitFor({ timeout: 90_000 });
  await preview.waitForTimeout(1_500);
  const overflow = await preview.evaluate(() => {
    const page = document.querySelector("article[data-document-page]")!.getBoundingClientRect();
    const value = [...document.querySelectorAll("article[data-document-page] span")].find((element) => element.children.length === 0 && element.textContent?.includes("SETECIENTOS"))!.getBoundingClientRect();
    return { right: value.right - page.right, width: value.width };
  });
  await shoot(preview, "9.16.2-despues-cifra-en-letras-dentro-del-margen");
  assert.ok(overflow.right <= 0, `the amount in words ends ${overflow.right}px past the page`);
  assert.ok(overflow.width > 60, "and reads in lines, not one letter per line");
  await context.close();
});

test("9.16.3: «Alineación → Derecha» de «Seleccionar conceptos» lleva un concepto a la derecha, sin conceptos con «.» para empujarlo", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Alineación de concepto E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const concepts = [
    { id: "e2e-valor", label: "Valor actual neto", value: "$720,000.00", enabled: true, type: "text" as const },
    { id: "e2e-cifra", label: "Cifra en letras", value: "(SETECIENTOS VEINTE MIL PESOS 00/100 M.N.)", enabled: true, type: "text" as const },
  ];
  const sections = initialSectionsFor(detail).map((section) => getCanonicalSectionKey(section.id) !== "DATOS_GENERALES" ? section : {
    ...section,
    blocks: [{ id: "e2e-datos", title: "DATOS", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [],
      apartados: [{ id: "e2e-van", title: "CÁLCULO DEL VALOR ACTUAL NETO (VAN)", enabled: true, concepts, tables: [], images: [] }] }],
  } as AppSection);
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(sections) as never });

  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /DATOS/ }).first().click({ timeout: 180_000 });
  const start = page.locator("[data-concept-selection-start]").last();
  await start.waitFor({ timeout: 60_000 });
  await start.scrollIntoViewIfNeeded();
  await start.click();
  const bar = page.locator("[data-concept-selection]");
  await bar.waitFor();
  await page.getByRole("checkbox", { name: "Seleccionar Cifra en letras" }).click();
  await bar.getByText("1 de 2 seleccionados").waitFor({ timeout: 5_000 });
  await bar.getByRole("combobox", { name: "Alineación de los seleccionados" }).selectOption("=right");
  await shoot(page, "9.16.3-despues-seleccionar-conceptos-alineacion-derecha");
  await page.locator("[data-concept-selection-done]").click();
  await saveNow(page);
  const saved = await getValuationByPublicId(id, actor.organizationId);
  assert.match(JSON.stringify(saved), /"align":"right"/);

  const preview = await context.newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const aligned = preview.locator('article[data-document-page] [data-concept-align="right"]').first();
  await aligned.waitFor({ timeout: 90_000 });
  await aligned.scrollIntoViewIfNeeded();
  await preview.waitForTimeout(1_500);
  // Its text ends at the right of its space, not after the guide of the label.
  const place = await aligned.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    return { gapRight: box.right - text.right, gapLeft: text.left - box.left };
  });
  assert.ok(place.gapRight < 4, `it ends ${place.gapRight}px before the right`);
  assert.ok(place.gapLeft > 40, `and starts ${place.gapLeft}px from the left`);
  await shoot(aligned.locator("xpath=ancestor::article[1]"), "9.16.3-despues-vista-previa-concepto-a-la-derecha");
  await context.close();
});

test("9.17.9: «Con sombra» se ve en todos los recuadros del grupo, también en el de sombreado sólido", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Sombra de recuadros E2E");
  const page = await openSection(actor, id, /MERCADO/);
  const relief = page.locator("[data-box-relief-select]").first();
  await relief.scrollIntoViewIfNeeded();
  await relief.selectOption("shadow");
  const group = page.locator("section", { has: relief }).first();
  // The boxes of the group: give the last a solid shade, as the green «VALOR COMPARATIVO DE MERCADO».
  const shaded = group.locator("[data-box-shade=solid]");
  if (!(await shaded.count())) {
    const lastRow = group.locator("[data-box-row]").last();
    await lastRow.click({ button: "right" });
    await page.locator("[data-box-shade-option=solid]:visible").first().click();
  }
  await shoot(group, "9.17.9-editor-grupo-con-sombra");
  await saveNow(page);
  const preview = await page.context().newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const box = preview.locator("article[data-document-page] [data-conclusion-box][data-box-relief=shadow]").last();
  await box.waitFor({ timeout: 90_000 });
  await box.scrollIntoViewIfNeeded();
  await preview.waitForTimeout(1_500);
  const shadows = await preview.locator("article[data-document-page] [data-conclusion-box][data-box-relief=shadow]").evaluateAll((boxes) => boxes.map((element) => getComputedStyle(element).boxShadow));
  assert.ok(shadows.length >= 2, `boxes with shadow: ${shadows.length}`);
  assert.ok(shadows.every((shadow) => shadow !== "none" && /2px 2px 0px/.test(shadow)), shadows.join(" | "));
  await preview.getByRole("button", { name: "Última página" }).click();
  await preview.waitForTimeout(1_500);
  await shoot(preview, "9.17.9-despues-vista-previa-sombra-en-todos");
  await page.context().close();
});

test("9.16.4: con «Con fondo tenue» el menú del renglón dice que el fondo es del recuadro, y la vista previa lo imprime igual", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Fondo tenue E2E");
  const page = await openSection(actor, id, /MERCADO/);
  const relief = page.locator("[data-box-relief-select]").first();
  await relief.scrollIntoViewIfNeeded();
  await relief.selectOption("tone");
  const group = page.locator("section", { has: relief }).first();
  const row = group.locator("[data-box-row]").last();
  await row.click({ button: "right" });
  const none = page.locator("[data-box-shade-option=none]:visible").first();
  await none.waitFor({ timeout: 10_000 });
  assert.match((await none.textContent()) ?? "", /fondo tenue del recuadro/);
  await shoot(page, "9.16.4-despues-menu-sin-sombreado-propio-fondo-tenue");
  await page.keyboard.press("Escape");
  await saveNow(page);
  const preview = await page.context().newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const toned = preview.locator("article[data-document-page] [data-conclusion-box][data-box-relief=tone]");
  await toned.first().waitFor({ timeout: 90_000 });
  const backgrounds = await toned.evaluateAll((boxes) => boxes.map((element) => getComputedStyle(element).backgroundColor));
  assert.ok(backgrounds.every((color) => color !== "rgba(0, 0, 0, 0)" && color !== "transparent"), backgrounds.join(" | "));
  await preview.getByRole("button", { name: "Última página" }).click();
  await preview.waitForTimeout(1_500);
  await shoot(preview, "9.16.4-despues-vista-previa-fondo-tenue");
  await page.context().close();
});

test("9.17.6: «VALOR COMPARATIVO DE MERCADO» se arrastra a otro grupo de recuadros y el «=» toma su cifra", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Renglón del cálculo a otro grupo E2E");
  const page = await openSection(actor, id, /MERCADO/);
  // A second group of boxes in the block of the market's boxes, as in the video.
  const groups = page.locator("[data-boxes-table]");
  const calculated = groups.filter({ has: page.locator("textarea[aria-label^='Etiqueta VALOR COMPARATIVO']") }).first();
  await calculated.scrollIntoViewIfNeeded();
  const calculatedTable = (await calculated.getAttribute("data-boxes-table"))!;
  const before = await groups.count();
  const adds = page.locator('[data-structural-action="add"]:not([disabled]):visible');
  for (let at = (await adds.count()) - 1; at >= 0; at -= 1) {
    await adds.nth(at).scrollIntoViewIfNeeded();
    await adds.nth(at).click();
    const boxes = page.locator("[data-content-creation-boxes]:visible");
    if (await boxes.count()) {
      await boxes.first().click();
      break;
    }
    await page.keyboard.press("Escape");
  }
  await page.waitForFunction((count) => document.querySelectorAll("[data-boxes-table]").length > count, before, { timeout: 20_000 });
  const tables = await groups.evaluateAll((elements) => elements.map((element) => element.getAttribute("data-boxes-table")));
  const freeTable = tables.find((table) => table && table !== calculatedTable && !table.startsWith("motor-"))!;
  const free = page.locator(`[data-boxes-table="${freeTable}"]`);
  await free.scrollIntoViewIfNeeded();
  let target = free.locator("[data-box-editor]").first();
  if (!(await target.count())) {
    await free.locator("[data-add-conclusion-box]").first().click();
    target = free.locator("[data-box-editor]").first();
  }
  await target.waitFor({ timeout: 10_000 });

  // The «=» in a row of the new group picks the calculation's figure, though it is a field of the capture (a portal).
  await free.locator("[data-box-add-row]").first().click().catch(() => undefined);
  const own = free.locator("input[data-box-own-value]").first();
  await own.click();
  await page.keyboard.type("=");
  const figure = calculated.locator("[data-box-row]").filter({ has: page.locator("textarea[aria-label^='Etiqueta VALOR COMPARATIVO']") }).locator("[data-capture-slot], [data-box-formula], span.tabular-nums").last();
  await figure.click();
  await page.waitForTimeout(300);
  assert.match(await own.inputValue(), /^=.+/, "the reference is written");
  await shoot(page, "9.17.6-despues-igual-toma-la-cifra-del-calculo");
  await page.keyboard.press("Escape");

  // Dragged to the other group, it goes: a row there reads it, and it is hidden where it was.
  const row = calculated.locator("[data-box-row]").filter({ has: page.locator("textarea[aria-label^='Etiqueta VALOR COMPARATIVO']") });
  const handle = row.locator("[data-sortable-handle]");
  await handle.scrollIntoViewIfNeeded();
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 20, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.waitForFunction((table) => [...document.querySelectorAll(`[data-boxes-table="${table}"] textarea`)].some((field) => (field as HTMLTextAreaElement).value.startsWith("VALOR COMPARATIVO")), freeTable, { timeout: 10_000 });
  await page.waitForTimeout(1500);
  assert.equal(await row.getAttribute("data-box-row-hidden"), "", "hidden where it was, never lost");
  const moved = free.locator("[data-box-row]").filter({ has: page.locator("textarea[aria-label^='Etiqueta VALOR COMPARATIVO']") });
  assert.match(await moved.locator("input[data-box-own-value]").inputValue(), /\$\s?[\d,]+\.\d{2}/, "its figure, the calculation's");
  await moved.scrollIntoViewIfNeeded();
  await shoot(page, "9.17.6-despues-renglon-del-calculo-en-otro-grupo");
  await page.context().close();
});

test("9.16.14: «Duplicar» de una tabla del cálculo hace una copia propia, y una columna nueva toma la casilla ( X ) / ( )", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineValuation(actor, "Duplicar tabla del cálculo E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  const quotation = page.locator('[data-table-editor$="tabla-cotizacion"]').first();
  await quotation.scrollIntoViewIfNeeded();
  // His valuation has the block in the dictamen already: a first edit puts it there (its title written).
  const title = quotation.locator("input, textarea").first();
  await title.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" del bien");
  await page.keyboard.press("Tab");
  await quotation.locator("[data-content-item-menu]").first().waitFor({ timeout: 20_000 });
  const before = await page.locator("[data-table-editor]").count();
  await quotation.locator("[data-content-item-menu]").first().click();
  await shoot(page, "9.16.14-despues-menu-duplicar-tabla-del-calculo");
  await page.locator("[data-content-item-duplicate]:visible").first().click();
  await page.waitForFunction((count) => document.querySelectorAll("[data-table-editor]").length > count, before, { timeout: 20_000 });
  const copy = page.locator('[data-table-editor^="tbl-"]').last();
  await copy.scrollIntoViewIfNeeded();
  // The copy is his: its cells take typing, with the marks the calculation printed.
  assert.match((await copy.textContent()) ?? "", /Nuevo igual/i);
  const values = await copy.locator("input, textarea").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
  assert.ok(values.some((value) => /\(\s*X\s*\)/.test(value)), values.join(" | "));
  // A column of his own beside, its cell marked with the right click.
  const firstCell = copy.locator("td[data-grid-row='0'][data-grid-col='0']").first();
  await firstCell.click({ button: "right" });
  await page.getByText("Insertar columna a la derecha", { exact: true }).last().click();
  await page.waitForTimeout(500);
  const fresh = copy.locator("td[data-grid-row='0'][data-grid-col='1']").first();
  await fresh.click({ button: "right" });
  await page.getByText("Casilla ( X ) / ( )", { exact: true }).last().click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-table-editor^="tbl-"] td[data-grid-row="0"][data-grid-col="1"] input, [data-table-editor^="tbl-"] td[data-grid-row="0"][data-grid-col="1"] textarea')].some((field) => (field as HTMLInputElement).value === "( X )"), null, { timeout: 10_000 });
  await shoot(copy, "9.16.14-despues-copia-propia-con-casilla");
  await page.context().close();
});
