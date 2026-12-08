/**
 * Videos 10.2 and 10.3 (8 Dec 2026) in a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped): the «Recuadros de valores» (their
 * name, the same options over and under the table and in each box, a box at
 * the left and another at the right fitted to what they hold, as printed, and
 * the eye of the group) and the table operations (select all, the format of a
 * selection from a header, several rows deleted at once, no text cut in the
 * editor nor in the preview). E2E_SHOTS: a folder for the screenshots.
 * Invented data.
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

const LONG = "Vialidad principal de la zona a 1550 mts al norte del inmueble";
const TABLE = "e2e-vialidades";

/** A table of his own «ajustada al contenido» with a long text, a box over it with a title and two boxes under it. */
function roadsTable(): TableContent {
  const rows = [["Carretera inventada", LONG], ["Camino a Los Sauces", "Vialidad secundaria"], ["Camino interno", "Vialidad terciaria"], ["Brecha", "Sin pavimento"], ["Andador", "Peatonal"]];
  return {
    id: TABLE, title: "Vialidades", version: 2, enabled: true,
    columns: [{ id: "c-via", name: "Vialidad" }, { id: "c-imp", name: "Importancia, distancia y orientación" }],
    rows: rows.map(([via, imp], index) => ({ id: `r${index}`, cells: { "c-via": { kind: "value", value: via }, "c-imp": { kind: "value", value: imp } } })),
    schema: {
      zones: [], widthMode: "content",
      ownBoxes: {
        boxLabels: { "arriba.caption": "Homologación de acuerdo a:" },
        boxes: {
          own: [{ id: "arriba", position: "top" }, { id: "izquierda" }, { id: "derecha" }],
          lines: [
            { id: "fila-arriba", position: "top", boxes: ["arriba"] },
            { id: "fila-abajo", position: "bottom", boxes: ["izquierda", "derecha"] },
          ],
        },
        boxRows: {
          arriba: { extra: [{ id: "propio-1", label: "Lote Sujeto:", value: "120.00 m²" }] },
          izquierda: { extra: [{ id: "propio-1", label: "Superficie del sujeto (m²):", value: "120.00 m²" }] },
          derecha: { extra: [{ id: "propio-1", label: "Valor homologado a utilizar ($/m²):", value: "$ 22,000.00" }] },
        },
      },
    },
  } as unknown as TableContent;
}

function roadsBlock(): Block {
  return {
    id: "e2e-vias", title: "VÍAS DE ACCESO", sectionLabel: "", enabled: true, required: false, startOnNewPage: false, concepts: [], tables: [], images: [],
    apartados: [{ id: "e2e-vias-a", title: "Vías de acceso", enabled: true, startOnNewPage: false, concepts: [], images: [], tables: [roadsTable()] }],
  } as unknown as Block;
}

async function valuationWithRoads(): Promise<string> {
  const actor = world.a.valuador;
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Recuadros de valores E2E", clientName: "Cliente Inventado", ...(await valuationCatalogIds()), propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Automóvil" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => (getCanonicalSectionKey(section.id) !== "METODOS_ALTERNATIVOS" ? section : {
    ...section, removed: false, enabled: true, blocks: [roadsBlock()],
  }));
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return id;
}

async function open(id: string): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await page.getByRole("tab", { name: /MÉTODOS ALTERNATIVOS/ }).first().click({ timeout: 120_000 });
    await page.waitForTimeout(1500);
    if (await page.locator(`[data-table-editor="${TABLE}"]`).count()) break;
  }
  await page.locator(`[data-table-editor="${TABLE}"]`).waitFor({ timeout: 60_000 });
  return page;
}

const boxes = (page: Page, position: "top" | "bottom") => page.locator(`[data-boxes-table="${TABLE}"][data-conclusion-boxes="${position}"]`);
const boxCard = (page: Page, id: string) => page.locator(`[data-box-editor="${id}"]`);

async function boxMenu(page: Page, id: string, item: string) {
  await page.locator(`[data-box-menu="${id}"]`).click();
  await page.getByRole("menuitem", { name: item, exact: true }).first().click();
  await page.waitForTimeout(400);
}

test("10.2 and 10.3: «Recuadros de valores» with the options of a concept, placed left and right as printed, and their eye", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuationWithRoads();
  const page = await open(id);
  const editor = page.locator(`[data-table-editor="${TABLE}"]`).locator("..");
  await editor.scrollIntoViewIfNeeded();
  await shoot(editor, "despues-01-recuadros-y-tabla");

  // 05:42: the name.
  assert.match(await boxes(page, "top").innerText(), /Recuadros de valores · arriba de la tabla/);
  assert.match(await boxes(page, "bottom").innerText(), /Agregar recuadro de valores/);
  assert.doesNotMatch(await page.locator("main").innerText(), /conclusión de valores|recuadro de conclusión/i);

  // 18:46: the box over the table has frames and width too.
  assert.equal(await boxes(page, "top").locator("[data-box-frame-select]").count(), 1);
  assert.equal(await boxes(page, "top").locator("[data-box-width-select]").count(), 1);

  // 10:07: «Ajustar al contenido» for all: the first one at the left, the second at the right.
  await boxes(page, "bottom").locator("[data-box-width-select]").selectOption("fit");
  await page.waitForTimeout(500);
  assert.equal(await boxCard(page, "izquierda").getAttribute("data-box-align"), "start");
  assert.equal(await boxCard(page, "derecha").getAttribute("data-box-align"), "end");
  const line = (await boxCard(page, "derecha").locator("..").boundingBox())!;
  const right = (await boxCard(page, "derecha").boundingBox())!;
  const left = (await boxCard(page, "izquierda").boundingBox())!;
  assert.ok(Math.abs(right.x + right.width - (line.x + line.width)) < 3, "the right one ends at the right edge");
  assert.ok(Math.abs(left.x - line.x) < 3, "the left one starts at the left edge");
  // Each box its own place and frame from its menu: the right one to the middle and back, the one over the table without frame.
  await boxMenu(page, "derecha", "Centro");
  assert.equal(await boxCard(page, "derecha").getAttribute("data-box-align"), "center");
  await boxMenu(page, "derecha", "Derecha");
  await boxMenu(page, "arriba", "Sin marco");
  assert.equal(await boxCard(page, "arriba").getAttribute("data-box-frame"), "none");
  await shoot(editor, "despues-02-recuadros-izquierda-derecha-sin-marco");

  // 10.3 10:16: the eye of the group hides both boxes under the table, and shows them back.
  await page.locator(`[data-boxes-table="${TABLE}"] [data-boxes-eye="bottom"]`).click();
  await page.waitForTimeout(400);
  assert.equal(await boxCard(page, "izquierda").getAttribute("data-box-hidden"), "");
  assert.equal(await boxCard(page, "derecha").getAttribute("data-box-hidden"), "");
  await shoot(boxes(page, "bottom"), "despues-03-ojo-del-grupo-ocultos");
  await page.locator(`[data-boxes-table="${TABLE}"] [data-boxes-eye="bottom"]`).click();
  await page.waitForTimeout(400);
  assert.equal(await boxCard(page, "derecha").getAttribute("data-box-hidden"), null);

  // 00:12: the long text reads whole in the editor.
  const longField = page.locator(`input[data-table-cell="${TABLE}"][data-row-id="r0"][data-column-id="c-imp"]`);
  assert.equal(await longField.evaluate((field) => (field as HTMLInputElement).scrollWidth <= (field as HTMLInputElement).clientWidth + 1), true, "not cut in the editor");

  // The preview prints what the editor shows: placed, fitted, no rule under the title, the long text whole.
  await page.waitForTimeout(4000);
  const preview = await page.context().newPage();
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await preview.locator('[data-conclusion-box="derecha"]').first().waitFor({ timeout: 90_000 });
  assert.equal(await preview.locator('[data-conclusion-box="derecha"]').first().getAttribute("data-box-align"), "end");
  assert.equal(await preview.locator('[data-conclusion-box="izquierda"]').first().getAttribute("data-box-align"), "start");
  assert.equal(await preview.locator('[data-conclusion-box="arriba"]').first().getAttribute("data-box-frame"), "0");
  assert.equal(await preview.locator("[data-box-title-rule]").count(), 0);
  const printedRight = (await preview.locator('[data-conclusion-box="derecha"]').first().boundingBox())!;
  const printedLine = (await preview.locator('[data-conclusion-box="derecha"]').first().locator("..").boundingBox())!;
  assert.ok(Math.abs(printedRight.x + printedRight.width - (printedLine.x + printedLine.width)) < 3, "printed at the right");
  const cell = preview.getByText(LONG, { exact: true }).first();
  assert.equal(await cell.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), true, "not cut in the dictamen");
  const printed = preview.locator('[data-conclusion-box="arriba"]').first().locator("xpath=ancestor::*[@data-table-summary][1]/..");
  await printed.scrollIntoViewIfNeeded();
  await shoot(printed, "despues-04-vista-previa-recuadros-y-tabla");
  await page.context().close();
});

test("10.2: select all, the format of the whole selection from a header, several rows deleted at once", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuationWithRoads();
  const page = await open(id);
  const grid = page.locator(`[data-table-editor="${TABLE}"]`);
  await grid.scrollIntoViewIfNeeded();

  // 16:19: «Seleccionar todo» from the right click of a cell: every cell, the headers and the title.
  await page.locator(`input[data-table-cell="${TABLE}"][data-row-id="r1"][data-column-id="c-via"]`).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Seleccionar todo (Ctrl+A)" }).click();
  await page.waitForTimeout(400);
  assert.match(await page.locator("[data-cell-selection-count]").innerText(), /Título y 12 celdas/);
  await shoot(grid.locator(".."), "despues-05-seleccionar-todo");

  // 18:05: right click on a selected header: «Alineación → Derecha» goes to every cell and header selected.
  await grid.locator('th[data-grid-row="-1"][data-grid-col="1"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Alineación" }).hover();
  await page.getByRole("menuitem", { name: "Derecha", exact: true }).click();
  await page.waitForTimeout(600);
  const aligned = await grid.evaluate((element) => [...element.querySelectorAll<HTMLInputElement>("input[data-table-cell]")].map((field) => getComputedStyle(field).textAlign));
  assert.ok(aligned.length >= 10 && aligned.every((align) => align === "right"), `every cell to the right: ${aligned.join(",")}`);
  // And bold from the header too: on all of them.
  await grid.locator('th[data-grid-row="-1"][data-grid-col="0"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Cursiva", exact: true }).click();
  await page.waitForTimeout(600);
  const italic = await grid.evaluate((element) => [...element.querySelectorAll<HTMLInputElement>("input[data-table-cell]")].every((field) => getComputedStyle(field).fontStyle === "italic"));
  assert.equal(italic, true, "italic on every cell, from a header");
  await shoot(grid.locator(".."), "despues-06-formato-desde-un-titulo");
  await page.keyboard.press("Escape");

  // 01:35: rows 2 to 5 selected by their numbers: «Eliminar filas (4)», asked first (more than three, as the concepts), all four go.
  await grid.locator('[data-row-number="2"]').click();
  await grid.locator('[data-row-number="5"]').click({ modifiers: ["Shift"] });
  await page.locator(`input[data-table-cell="${TABLE}"][data-row-id="r2"][data-column-id="c-via"]`).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Eliminar filas (4)" }).waitFor();
  await shoot(page, "despues-07-menu-eliminar-filas");
  await page.getByRole("menuitem", { name: "Eliminar filas (4)" }).click();
  await page.getByRole("alertdialog").getByText("¿Eliminar 4 filas?").waitFor();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar filas" }).click();
  await page.waitForTimeout(600);
  const left = await grid.locator("input[data-table-cell]").evaluateAll((fields) => [...new Set(fields.map((field) => field.getAttribute("data-row-id")))]);
  assert.deepEqual(left, ["r0"]);
  await shoot(grid.locator(".."), "despues-08-filas-eliminadas");
  await page.context().close();
});
