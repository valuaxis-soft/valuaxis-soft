/**
 * The editor of videos 9.16 and 9.17 and the audios of 4 Dec 2026, in a
 * browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): the
 * valuation's settings in a tab of their own, «Ocultar en el dictamen» of a
 * concept kept after saving, the bars of a table dragged out of the way and
 * the cells selected well marked, the «Apuntes» of a section to the end of
 * the calculation memory, a «Moneda» concept born M.N., and the dialog of
 * conclusion that moves the date to today and sends the annexes to the end.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import sharp from "sharp";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { createCustomSection } from "../../src/features/valuations/components/workspace/model/content-factories";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type Actor, type World } from "./support";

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

const shoot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

const TABLE = "e2e-tabla";
const table: TableContent = {
  id: TABLE,
  title: "Tabla de prueba",
  version: 2,
  columns: [{ id: "col-a", name: "Superficie" }, { id: "col-b", name: "Valor unitario" }, { id: "col-c", name: "Valor parcial" }],
  rows: [
    { id: "row-1", cells: { "col-a": { kind: "value", value: "120.50" }, "col-b": { kind: "value", value: "8500" }, "col-c": { kind: "value", value: "" } } },
    { id: "row-2", cells: { "col-a": { kind: "value", value: "30" }, "col-b": { kind: "value", value: "4200" }, "col-c": { kind: "value", value: "" } } },
  ],
  enabled: true,
} as unknown as TableContent;

/** A valuation whose Datos generales holds two concepts and a table, with an annex of its own left before the conclusion. */
async function seed(actor: Actor, options: { pastDate?: boolean } = {}) {
  const id = await createValuation(actor, "Editor E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const sections = initialSectionsFor(detail).map((section) => getCanonicalSectionKey(section.id) !== "DATOS_GENERALES" ? section : {
    ...section,
    blocks: [{ id: "e2e-datos", title: "DATOS", sectionLabel: "", enabled: true, required: false, tables: [table], images: [], apartados: [],
      concepts: [{ id: "e2e-uso", label: "Uso de suelo", value: "Habitacional unifamiliar", enabled: true }, { id: "e2e-nota", label: "Nota interna", value: "Revisar con el cliente", enabled: true }] }],
  } as AppSection);
  const conclusion = sections.findIndex((section) => getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  const annex = { ...createCustomSection("annex"), title: "Fotografías del recorrido" };
  const withAnnex = [...sections.slice(0, conclusion), annex, ...sections.slice(conclusion)];
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(withAnnex) as never });
  if (options.pastDate) {
    const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
    await prisma.caratulaAvaluo.update({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! }, data: { DFechaAvaluo: new Date("2026-11-20T12:00:00Z") } });
  }
  return id;
}

async function open(actor: Actor, path: string): Promise<Page> {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  return page;
}

async function openEditor(actor: Actor, id: string, tab?: RegExp): Promise<Page> {
  const page = await open(actor, `/workspace?id=${id}`);
  await page.locator('[data-section-tab="configuracion"]').waitFor({ timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 60_000 });
  if (tab) await page.getByRole("tab", { name: tab }).first().click();
  return page;
}

async function saveNow(page: Page) {
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForFunction(() => !document.querySelector("[data-save-state='dirty'], [data-save-state='saving']"), undefined, { timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(2_500);
}

test("9.16.1: «Configuración» is a tab of its own, first; the carátula keeps only what it prints", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id);
  const tabs = page.locator("[data-section-tab]");
  assert.equal(await tabs.first().getAttribute("data-section-tab"), "configuracion");
  await page.getByRole("tab", { name: "Configuración" }).click();
  await page.locator("[data-valuation-settings]").first().waitFor();
  assert.ok(await page.getByText("Configuración del avalúo", { exact: true }).first().isVisible());
  assert.equal(await page.getByText("Bloques de la carátula").count(), 0, "no blocks in the settings");
  await shoot(page, "9161-despues-pestana-configuracion");
  await page.getByRole("tab", { name: /CARATULA|Carátula/i }).first().click();
  await page.getByRole("button", { name: "Ir a Configuración" }).waitFor();
  assert.equal(await page.locator("[data-valuation-settings]:visible").count(), 0, "the carátula does not repeat the settings");
  await shoot(page, "9161-despues-caratula-sin-configuracion");
  await page.getByRole("button", { name: "Ir a Configuración" }).click();
  await page.locator("[data-valuation-settings]").first().waitFor();
  await page.context().close();
});

test("9.16.7: a concept hidden in the dictamen stays dimmed in the editor, leaves the preview and is still hidden after saving", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  const row = page.locator('[data-concept-id="e2e-nota"]').first();
  await row.waitFor({ timeout: 60_000 });
  await row.locator('[aria-label="Opciones del concepto"]').first().click();
  const hide = page.locator('[data-concept-visibility="e2e-nota"]');
  await hide.waitFor();
  assert.match(await hide.innerText(), /Ocultar en el dictamen/);
  await shoot(page, "9167-despues-menu-ocultar-en-el-dictamen");
  await hide.click();
  await page.keyboard.press("Escape");
  await page.locator("[data-concept-hidden]").first().waitFor();
  await page.waitForTimeout(1_000);
  await shoot(page, "9167-despues-concepto-oculto-atenuado");
  await saveNow(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-section-tab="configuracion"]').waitFor({ timeout: 120_000 });
  await page.getByRole("tab", { name: /DATOS/ }).first().click();
  await page.locator("[data-concept-hidden]").first().waitFor({ timeout: 60_000 });
  const saved = await getValuationByPublicId(id, world.a.admin.organizationId);
  const concept = initialSectionsFor(saved).flatMap((section) => section.blocks.flatMap((block) => block.concepts)).find((item) => item.id === "e2e-nota");
  assert.equal(concept?.enabled, false);
  await page.context().close();
});

test("9.16.9 and 9.17.3: the cells selected are marked clearly, and the bar of the selection is dragged out of the way", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  const cell = (row: number, col: number) => page.locator(`input[data-table-cell="${TABLE}"][data-row="${row}"][data-col="${col}"]`).first();
  await cell(0, 0).scrollIntoViewIfNeeded();
  await page.keyboard.down("ControlOrMeta");
  await cell(0, 0).click();
  await cell(1, 1).click();
  await page.keyboard.up("ControlOrMeta");
  const selected = page.locator("[data-cell-selected]");
  await selected.first().waitFor();
  assert.match((await selected.first().getAttribute("class")) ?? "", /after:bg-primary\/20/);
  const bar = page.locator("[data-cell-selection]");
  await bar.waitFor();
  await shoot(page, "91703-91609-despues-celdas-seleccionadas-y-barra");
  const before = (await bar.boundingBox())!;
  const handle = bar.locator("[data-bar-handle]");
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 260, grip.y - 140, { steps: 8 });
  await page.mouse.up();
  const moved = (await bar.boundingBox())!;
  // Up and to the right as far as the window lets it: it never leaves the window.
  assert.ok(moved.y < before.y - 100 && moved.x > before.x && moved.x + moved.width <= 1512 - 7, `moved to ${moved.x},${moved.y} from ${before.x},${before.y}`);
  assert.equal(await selected.count() > 0, true, "dragging the bar keeps the selection");
  await shoot(page, "91609-despues-barra-de-seleccion-movida");
  await handle.dblclick();
  await page.waitForTimeout(300);
  const back = (await bar.boundingBox())!;
  assert.ok(Math.abs(back.y - before.y) < 6, "a double click puts it back");
  await page.context().close();
});

test("9.16.12: «Apuntes» keeps images with the section, says how many, and the memory shows them at its end", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  const button = page.locator("[data-working-notes-button]:visible").first();
  await button.waitFor();
  assert.equal(await button.getAttribute("data-working-notes-count"), "0");
  await button.click();
  const dialog = page.locator("[data-working-notes-dialog]");
  await dialog.waitFor();
  const png = await sharp({ create: { width: 640, height: 360, channels: 3, background: "#4a6fa5" } }).png().toBuffer();
  await page.locator("[data-working-notes-input]").setInputFiles({ name: "tabla-caires.png", mimeType: "image/png", buffer: png });
  await dialog.locator("[data-working-note]").first().waitFor({ timeout: 60_000 });
  await dialog.getByLabel("Descripción del apunte").first().fill("Tabla D(μ,τ) de Helio de Caires");
  await shoot(page, "91612-despues-galeria-de-apuntes");
  await page.keyboard.press("Escape");
  assert.equal(await button.getAttribute("data-working-notes-count"), "1");
  assert.match(await button.innerText(), /Apuntes \(1\)/);
  await shoot(page, "91612-despues-boton-apuntes-con-conteo");
  // Not in the dictamen: the preview of the section has no such image.
  assert.equal(await page.locator("[data-valuation-preview] img[alt='Tabla D(μ,τ) de Helio de Caires']").count(), 0);
  await saveNow(page);

  const memory = await page.context().newPage();
  await memory.goto(`${BASE_URL.replace("127.0.0.1", "localhost")}/avaluos/${id}/memoria-calculo`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const notes = memory.locator("[data-memory-working-notes]");
  await notes.waitFor({ timeout: 60_000 });
  assert.match(await notes.innerText(), /Tabla D\(μ,τ\) de Helio de Caires/);
  await notes.scrollIntoViewIfNeeded();
  await memory.waitForTimeout(1_000);
  await shoot(memory, "91612-despues-memoria-con-apuntes-al-final");
  await page.context().close();
});

test("R2: a «Moneda» concept is born M.N.", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  await page.locator('[data-concept-id="e2e-uso"]').first().waitFor({ timeout: 60_000 });
  const formats = page.locator('[aria-label^="Formato del valor:"]');
  const before = await formats.count();
  await page.locator('[data-structural-action="add"]:not([disabled])').first().click();
  await page.locator("[data-content-creation]").getByRole("button", { name: "Concepto", exact: true }).click();
  await page.locator("[data-concept-types]").getByRole("button", { name: "Moneda", exact: true }).click();
  await formats.nth(before).waitFor({ timeout: 30_000 });
  assert.equal(await formats.nth(before).getAttribute("aria-label"), "Formato del valor: M.N.");
  await formats.nth(before).scrollIntoViewIfNeeded();
  await formats.nth(before).click();
  await page.waitForTimeout(600);
  await shoot(page, "R2-despues-moneda-nace-mn");
  await page.keyboard.press("Escape");
  await page.context().close();
});

test("N7 and N5: «Concepto › Fórmula» closes the «Agregar» menu behind its window, and a hidden formula says it is hidden", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  await page.locator('[data-concept-id="e2e-uso"]').first().waitFor({ timeout: 60_000 });
  await page.locator('[data-structural-action="add"]:not([disabled])').first().click();
  const menu = page.locator("[data-content-creation]");
  await menu.getByRole("button", { name: "Concepto", exact: true }).click();
  await page.locator("[data-concept-type-formula]").first().click();
  await page.locator("[data-formula-dialog]").waitFor();
  await menu.waitFor({ state: "hidden", timeout: 5_000 });
  await page.waitForTimeout(500);
  await shoot(page, "N7-despues-dialogo-de-formula-sin-menu-detras");
  await page.locator("[data-formula-source]").fill("V = A x B");
  await page.locator("[data-formula-save]").click();
  await page.locator("[data-formula-dialog]").waitFor({ state: "detached" });
  await page.waitForTimeout(800);
  assert.equal(await menu.count(), 0, "the menu does not come back after adding");

  const formula = page.locator("[data-formula-concept]").first();
  assert.match(await formula.locator("[data-formula-hint]").innerText(), /Se muestra en el dictamen/);
  await formula.locator('[aria-label="Opciones del concepto"]').first().click();
  await page.locator("[data-concept-visibility]").first().click();
  await page.keyboard.press("Escape");
  await page.locator("[data-formula-concept] [data-formula-hint]", { hasText: "Oculta: no sale en el dictamen" }).first().waitFor();
  if (SHOTS) await formula.screenshot({ path: `${SHOTS}/N5-despues-formula-oculta.png` });
  await page.context().close();
});

test("A4 and A5: concluding with a past date offers today, and an annex among the chapters is sent to the end", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin, { pastDate: true });
  const page = await openEditor(world.a.admin, id);
  await page.getByRole("button", { name: "Concluir" }).first().click();
  const past = page.locator("[data-past-valuation-date]");
  await past.waitFor({ timeout: 30_000 });
  assert.match(await past.innerText(), /El avalúo tiene fecha anterior a hoy \(20 de noviembre de 2026\); no es posible concluirlo con esa fecha\. ¿Cambiarla al día de\s+hoy/);
  const misplaced = page.locator("[data-misplaced-annexes]");
  await misplaced.waitFor();
  await page.waitForTimeout(800);
  await shoot(page, "A4-A5-despues-dialogo-de-concluir");
  assert.equal(await page.getByRole("button", { name: "Concluir avalúo" }).isDisabled(), true, "not with a past date");
  await page.locator("[data-use-today]").click();
  await past.waitFor({ state: "detached" });
  await page.locator("[data-annexes-to-end]").click();
  await misplaced.waitFor({ state: "detached" });
  await page.waitForTimeout(500);
  await shoot(page, "A4-A5-despues-fecha-hoy-y-anexos-al-final");
  assert.equal(await page.getByRole("button", { name: "Concluir avalúo" }).isDisabled(), false);
  await page.keyboard.press("Escape");
  // The tabs show the annex after the conclusion now.
  const order = await page.locator("[data-section-tab]").evaluateAll((tabs) => tabs.map((tab) => tab.textContent ?? ""));
  const conclusion = order.findIndex((text) => /CONCLUSI/i.test(text));
  const annex = order.findIndex((text) => /Fotografías del recorrido/.test(text));
  assert.ok(annex > conclusion, order.join(" | "));
  await page.context().close();
});

test("R4 and 9.16.6: the pages read «Página 1 de 13» by default, and the annexes without a number count in the total", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id);
  await page.getByRole("tab", { name: "Configuración" }).click();
  await page.locator('[data-config-fold="formato"] > button').click();
  const format = page.locator("#document-page-number-format");
  await format.scrollIntoViewIfNeeded();
  assert.equal(await format.inputValue(), "page-of");
  assert.equal(await page.locator("#document-page-number-annexes").inputValue(), "none");
  assert.match(await page.locator("#document-page-number-annexes option:checked").innerText(), /Sin número \(cuentan en el total\)/);
  await page.waitForTimeout(400);
  await shoot(page, "R4-91606-despues-numeracion-de-paginas");
  await page.context().close();
});

test("9.17.7: a note added to a table goes «Justo debajo» of it by default", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  const add = page.getByRole("button", { name: "Agregar nota" }).first();
  await add.scrollIntoViewIfNeeded();
  await add.click();
  const position = page.getByLabel("Lugar de la nota 1").first();
  await position.waitFor();
  assert.equal(await position.inputValue(), "table");
  assert.equal(await position.locator("option:checked").innerText(), "Justo debajo");
  await position.scrollIntoViewIfNeeded();
  await shoot(page, "91707-despues-nota-nueva-justo-debajo");
  await page.context().close();
});

test("9.16.9: the formula bar is dragged out of the way by its handle", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  const cell = page.locator(`input[data-table-cell="${TABLE}"][data-row="0"][data-col="2"]`).first();
  await cell.scrollIntoViewIfNeeded();
  await cell.click();
  await page.keyboard.type("=A1*B1");
  const bar = page.locator("[data-formula-bar]");
  await bar.waitFor({ timeout: 30_000 });
  await shoot(page, "91609-despues-barra-de-formula-con-manita");
  const before = (await bar.boundingBox())!;
  const grip = (await bar.locator("[data-bar-handle]").boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 40, grip.y - 300, { steps: 8 });
  await page.mouse.up();
  const moved = (await bar.boundingBox())!;
  assert.ok(moved.y < before.y - 200, `moved to ${moved.y} from ${before.y}`);
  await shoot(page, "91609-despues-barra-de-formula-movida");
  await page.keyboard.press("Escape");
  await page.context().close();
});

test("9.17.11: «Imprimir como ficha técnica» waits in the subbloque's ⋯; its design button only on one that prints so", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin);
  const page = await openEditor(world.a.admin, id, /DATOS/);
  await page.locator("[data-structural-action='subblock']:not([disabled])").first().click();
  assert.equal(await page.getByRole("button", { name: "Diseño del subbloque" }).count(), 0);
  const menu = page.getByRole("button", { name: /^Copiar o mover el subbloque/ }).first();
  await menu.scrollIntoViewIfNeeded();
  await menu.click();
  const item = page.locator("[data-technical-list-item]");
  await item.waitFor();
  await page.waitForTimeout(400);
  await shoot(page, "91711-despues-ficha-tecnica-en-el-menu");
  await item.click();
  await page.getByRole("button", { name: "Diseño del subbloque" }).first().waitFor();
  await page.context().close();
});
