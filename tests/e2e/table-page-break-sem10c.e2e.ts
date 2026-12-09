/**
 * Video 10.6 (8 Dec 2026, 00:17) in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): a long table that the page leaves cut or with a
 * gap starts on the next page with «Iniciar en nueva página», the same control
 * «Salto de página» of a block, in its toolbar and in its right click, and
 * prints whole there; a table of the calculation keeps the choice when saved
 * and opened again; and the «Recuadros de valores» go by that name (video
 * 10.2). E2E_SHOTS: a folder for the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Block, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { BASE_URL, call, createWorld, prisma, valuationCatalogIds, waitForServer, type World } from "./support";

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

const FIRST = "e2e-partidas";
const LONG = "e2e-instalaciones";
const label = (index: number) => `Instalación inventada ${String(index + 1).padStart(2, "0")}`;

/** A table of his own with `count` rows; `text` names each one. */
function table(id: string, title: string, count: number, text: (index: number) => string): TableContent {
  return {
    id, title, version: 2, enabled: true,
    columns: [{ id: `${id}-a`, name: "Descripción" }, { id: `${id}-b`, name: "Unidad" }, { id: `${id}-c`, name: "Cantidad" }],
    rows: Array.from({ length: count }, (_, index) => ({
      id: `${id}-r${index}`,
      cells: { [`${id}-a`]: { kind: "value", value: text(index) }, [`${id}-b`]: { kind: "value", value: "Lote" }, [`${id}-c`]: { kind: "value", value: String(index + 1) } },
    })),
    schema: { zones: [] },
  } as unknown as TableContent;
}

/** A first table that fills most of a page, and under it a long one that the page cuts (C of video 10.6). */
function tablesBlock(): Block {
  return {
    id: "e2e-tablas", title: "INSTALACIONES INVENTADAS", sectionLabel: "", enabled: true, required: false, startOnNewPage: false, concepts: [], images: [],
    tables: [table(FIRST, "Partidas", 14, (index) => `Partida inventada ${index + 1}`), table(LONG, "Instalaciones especiales", 20, label)],
    contentLayout: {
      version: 2,
      rows: [FIRST, LONG].map((id) => ({ id: `fila-${id}`, columns: [{ id: `col-${id}`, items: [{ type: "table", id }] }] })),
    },
    apartados: [],
  } as unknown as Block;
}

/** A machine with the firm's example cost (its tables of the calculation) and the block of tables in «Métodos alternativos». */
async function valuation(): Promise<string> {
  const actor = world.a.valuador;
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Tablas en nueva página E2E", clientName: "Cliente Inventado", ...(await valuationCatalogIds()), propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Retroexcavadora" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: workbookCost, market: workbookMarket } })).status, 200);
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => (getCanonicalSectionKey(section.id) !== "METODOS_ALTERNATIVOS" ? section : {
    ...section, removed: false, enabled: true, blocks: [tablesBlock()],
  }));
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return id;
}

async function open(id: string, tab: RegExp, ready: string): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await page.getByRole("tab", { name: tab }).first().click({ timeout: 120_000 });
    await page.waitForTimeout(1500);
    if (await page.locator(ready).count()) break;
  }
  await page.locator(ready).first().waitFor({ timeout: 60_000 });
  return page;
}

/** «Guardar cambios» of the top bar, and its confirmation. */
async function saveNow(page: Page) {
  await page.locator("button[data-save-state]:visible").first().click();
  await page.waitForFunction(() => [...document.querySelectorAll("button[data-save-state]")].some((element) => element.getAttribute("data-save-state") === "saved"), null, { timeout: 30_000 });
}

/** The printed pages of the preview, without the page it measures on (number 0, out of sight). */
const PAGES = 'article[data-document-page]:not([data-document-page="0"])';

/** The pages of the preview that print a row of the long table, by number, and whether the first table ends on it too. */
async function pagesOfLongTable(preview: Page) {
  return preview.locator(PAGES).evaluateAll((pages, first) => pages.flatMap((page, index) => {
    const text = (page as HTMLElement).innerText;
    return text.includes("Instalación inventada") ? [{ page: index, rows: (text.match(/Instalación inventada \d+/g) ?? []).length, withFirst: text.includes(first) }] : [];
  }), "Partida inventada 14");
}

async function openPreview(page: Page, id: string): Promise<Page> {
  await page.waitForTimeout(4000);
  const preview = await page.context().newPage();
  // A whole letter page in sight, for its screenshot.
  await preview.setViewportSize({ width: 1512, height: 1500 });
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await preview.getByText(label(0), { exact: true }).first().waitFor({ timeout: 90_000 });
  await preview.waitForTimeout(2500);
  return preview;
}

test("10.6 00:17: a long table starts on the next page with «Iniciar en nueva página» and prints whole there", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuation();
  const page = await open(id, /MÉTODOS ALTERNATIVOS/, `[data-table-editor="${LONG}"]`);
  const editor = page.locator(`[data-table-editor="${LONG}"]`);
  await editor.scrollIntoViewIfNeeded();

  // As it was: the page cuts the table and its rows go on to the next one.
  let preview = await openPreview(page, id);
  const cut = await pagesOfLongTable(preview);
  assert.ok(cut.length >= 2 && cut[0].withFirst, `the table starts under the first one and is cut: ${JSON.stringify(cut)}`);
  const firstPage = preview.locator(PAGES).nth(cut[0].page);
  await firstPage.scrollIntoViewIfNeeded();
  await shoot(firstPage, "antes-01-vista-previa-tabla-partida");
  await preview.close();

  // The same «Salto de página» of a block, in the table's toolbar after «Ocultar».
  await shoot(editor, "antes-02-barra-de-la-tabla");
  const control = editor.locator('[data-structural-action="pageBreak"]');
  assert.equal(await control.getAttribute("data-page-break"), "auto");
  await control.click();
  const menu = page.getByRole("radiogroup", { name: "Salto de página de la tabla" });
  assert.deepEqual(await menu.getByRole("radio").allInnerTexts().then((texts) => texts.map((text) => text.split("\n")[0])), ["Automático", "Iniciar en nueva página"]);
  await shoot(page, "despues-01-salto-de-pagina-de-la-tabla");
  await menu.getByRole("radio", { name: /Iniciar en nueva página/ }).click();
  await page.keyboard.press("Escape");
  assert.equal(await control.getAttribute("data-page-break"), "new-page");
  await shoot(editor, "despues-02-barra-de-la-tabla-con-el-salto");

  // On the pages: the first table where it was, the long one whole at the top of the next page.
  preview = await openPreview(page, id);
  const whole = await pagesOfLongTable(preview);
  assert.equal(whole.length, 1, `on one page: ${JSON.stringify(whole)}`);
  assert.equal(whole[0].rows, 20);
  assert.equal(whole[0].withFirst, false, "not under the first table");
  const nextPage = preview.locator(PAGES).nth(whole[0].page);
  await nextPage.scrollIntoViewIfNeeded();
  await shoot(nextPage, "despues-03-vista-previa-tabla-completa-en-nueva-pagina");
  await preview.close();

  // The right click of a cell says so with its check, and takes it off.
  await page.locator(`input[data-table-cell="${LONG}"][data-row-id="${LONG}-r1"]`).first().click({ button: "right" });
  const item = page.getByRole("menuitemcheckbox", { name: "Iniciar en nueva página" }).or(page.getByRole("menuitem", { name: /Iniciar en nueva página/ }));
  await item.first().waitFor();
  await shoot(page, "despues-04-clic-derecho-iniciar-en-nueva-pagina");
  await item.first().click();
  await page.waitForTimeout(500);
  assert.equal(await control.getAttribute("data-page-break"), "auto");
  await page.context().close();
});

test("10.6: a table of the calculation keeps «Iniciar en nueva página» when saved and opened again", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuation();
  const ready = '[data-table-editor] [data-structural-action="pageBreak"]';
  let page = await open(id, /ENF\. COSTOS/, ready);
  const control = page.locator(ready).first();
  const tableId = await control.locator("xpath=ancestor::*[@data-table-editor][1]").getAttribute("data-table-editor");
  assert.ok(tableId);
  await control.scrollIntoViewIfNeeded();
  await control.click();
  await page.getByRole("radiogroup", { name: "Salto de página de la tabla" }).getByRole("radio", { name: /Iniciar en nueva página/ }).click();
  await page.keyboard.press("Escape");
  await saveNow(page);
  await page.context().close();

  page = await open(id, /ENF\. COSTOS/, `[data-table-editor="${tableId}"]`);
  const again = page.locator(`[data-table-editor="${tableId}"] [data-structural-action="pageBreak"]`);
  await again.scrollIntoViewIfNeeded();
  assert.equal(await again.getAttribute("data-page-break"), "new-page");
  await shoot(page.locator(`[data-table-editor="${tableId}"]`), "despues-05-tabla-del-calculo-con-salto-guardado");
  await page.context().close();
});

test("10.2 05:42: the boxes are «Recuadros de valores» in the editor, in «+ Agregar» and under every table", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuation();
  const page = await open(id, /ENF\. COSTOS/, "[data-conclusion-boxes]");
  const text = await page.locator("main").innerText();
  assert.match(text, /Recuadros de valores/);
  assert.doesNotMatch(text, /conclusión de valores|recuadro de conclusión/i);
  const group = page.locator("[data-conclusion-boxes]").first();
  await group.scrollIntoViewIfNeeded();
  await shoot(group, "despues-06-recuadros-de-valores");
  // «+ Agregar» of a block: «Recuadro de valores» and its hint.
  const add = page.locator('[data-structural-action="add"]:not([disabled]):visible').first();
  await add.click();
  const option = page.getByText("Recuadro de valores", { exact: true }).first();
  await option.waitFor();
  assert.equal(await page.getByText(/Recuadro de conclusión/).count(), 0);
  await shoot(page, "despues-07-agregar-recuadro-de-valores");
  await page.context().close();
});
