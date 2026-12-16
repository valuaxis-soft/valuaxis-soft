/**
 * Video 9.15 (3 Dec 2026) in a browser (E2E_BROWSER or CHROMIUM_PATH; without
 * one it is skipped), on a machine's «Métodos alternativos»: the rows and the
 * title of the boxes offer the same format (units with «En letra», decimals,
 * rounding, size, shade), «+ Renglón» adds a row at once, a row passes to the
 * boxes of another group, and «Método» offers the goal programming, solved as
 * LINGO. E2E_SHOTS: a folder for the screenshots. Invented data; the goal
 * programming's figures are the client's workbook's.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
import { goalProgrammingBlock } from "../../src/features/valuations/services/method-templates";
import { ensureTableV2, type TableV2 } from "../../src/features/valuations/services/table";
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

const CRITERIA = ["M2T", "M2C", "NoPlantas", "VUR", "NoRec", "EdoCon", "Colonia"];
const SUBJECT = [137.24, 146.52, 2, 40, 3, 3, 1];
const HOUSES = [
  [3450000, 106, 136, 2, 42, 3, 3, 4], [3850000, 204, 229, 2, 30, 5, 2, 1], [5150000, 176, 260, 2, 35, 3, 3, 3],
  [2490000, 77, 114, 2, 55, 3, 4, 1], [4850000, 180, 216, 2, 55, 4, 4, 4], [5500000, 140, 194, 3, 50, 3, 3, 4],
];

/** The goal programming block with the client's workbook typed in. */
function goalBlock(): Block {
  const block = goalProgrammingBlock(randomUUID, CRITERIA);
  return {
    ...block,
    apartados: block.apartados.map((apartado) => ({
      ...apartado,
      tables: apartado.tables.map((content) => {
        const table = ensureTableV2(content);
        if (table.schema?.goalProgram !== "comparables") return content;
        return {
          ...table,
          rows: table.rows.map((row, index) => {
            const data = index === 0 ? ["", ...SUBJECT] : HOUSES[index - 1];
            if (!data) return row;
            return { ...row, cells: Object.fromEntries(table.columns.map((column, at) => [column.id, at === 0 ? row.cells[column.id] : { kind: "value" as const, value: String(data[at - 1]) }])) };
          }),
        } as unknown as TableContent;
      }),
    })),
  };
}

const boxesTable = (id: string, title: string, rows: Array<[string, string]>): TableContent => ({
  id, title: "Recuadro de valores", version: 2, enabled: true,
  columns: [{ id: `${id}-c`, name: "Concepto" }], rows: [],
  schema: {
    zones: [], hideCaption: true, boxesOnly: true,
    ownBoxes: {
      ...(title ? { boxLabels: { "recuadro-1.caption": title } } : {}),
      boxes: { own: [{ id: "recuadro-1" }] },
      boxRows: { "recuadro-1": { extra: rows.map(([label, value], index) => ({ id: `propio-${index + 1}`, label, value })) } },
    },
  },
} as unknown as TableContent);

/** A comparables' table of costo-capacidad with the subject in bold, narrow enough to share the page. */
function boldTable(): TableContent {
  const id = `tabla-negrita-${randomUUID().slice(0, 6)}`;
  const names = ["REF.", "Descripción", "Marca", "Modelo", "Año", "Capacidad", "Costo", "Factor", "Exponente", "Costo equivalente", "Fuente"];
  const data = [
    ["SUJ", "Retroexcavadora", "Inventada", "X-100", "2019", "80 hp", "$1,200,000.00", "1.00", "0.60", "$1,250,000.00", "Cotización inventada"],
    ["C1", "Retroexcavadora", "Inventada", "X-90", "2018", "75 hp", "$1,100,000.00", "1.04", "0.60", "$1,150,000.00", "Cotización inventada"],
  ];
  const table: TableV2 = {
    id, title: "Información de comparables y cálculo del costo equivalente del sujeto", version: 2, enabled: true,
    columns: names.map((name, index) => ({ id: `${id}-c${index}`, name })),
    rows: data.map((cells, row) => ({ id: `${id}-r${row}`, cells: Object.fromEntries(cells.map((value, at) => [`${id}-c${at}`, { kind: "value" as const, value }])) })),
    schema: { zones: [], cellStyles: Object.fromEntries(names.map((_, at) => [`${id}-r0:${id}-c${at}`, { bold: true }])) },
  } as TableV2;
  return table as unknown as TableContent;
}

function boxesBlock(): Block {
  return {
    id: "e2e-recuadros", title: "MÉTODO DE COSTO-CAPACIDAD", sectionLabel: "", enabled: true, required: false, startOnNewPage: false, concepts: [], tables: [], images: [],
    apartados: [{
      id: "e2e-recuadros-a", title: "Conclusión", enabled: true, startOnNewPage: false, concepts: [], images: [],
      tables: [
        boldTable(),
        boxesTable("e2e-grupo-1", "VALOR ESTIMADO POR COSTO-CAPACIDAD", [
          ["VALOR DE REPOSICIÓN NUEVO (V.R.N.)", "$1,417,402.49"],
          ["VALOR NETO DE REPOSICIÓN (V.N.R.)", "$859,620.64"],
          ["Cifra en letras", "860000"],
        ]),
        boxesTable("e2e-grupo-2", "", [["", ""]]),
      ],
    }],
  } as unknown as Block;
}

async function machineryValuation(): Promise<string> {
  const actor = world.a.valuador;
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Métodos alternativos E2E", clientName: "Cliente Inventado", ...(await valuationCatalogIds()), propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Automóvil" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => (getCanonicalSectionKey(section.id) !== "METODOS_ALTERNATIVOS" ? section : {
    ...section,
    removed: false,
    enabled: true,
    blocks: [boxesBlock(), goalBlock()],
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
    if (await page.locator("[data-box-editor]").count()) break;
  }
  await page.locator("[data-box-editor]").first().waitFor({ timeout: 60_000 });
  return page;
}

const group = (page: Page, tableId: string) => page.locator(`[data-boxes-table="${tableId}"]`);
const rowOf = (page: Page, tableId: string, key: string) => group(page, tableId).locator(`[data-box-row="${key}"]`);
const valueOf = (page: Page, tableId: string, key: string) => rowOf(page, tableId, key).locator("input[data-box-own-value]").inputValue();

async function rowMenu(page: Page, tableId: string, key: string, path: string[]) {
  await rowOf(page, tableId, key).locator("[data-box-row-format]").click();
  for (const [index, item] of path.entries()) {
    const option = page.getByRole("menuitem", { name: item, exact: true }).last();
    if (index < path.length - 1) await option.hover();
    else await option.click();
    await page.waitForTimeout(250);
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
}

test("video 9.15: the boxes offer the same on every row and on their title, and a row passes to another group", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await machineryValuation();
  const page = await open(id);
  const first = group(page, "e2e-grupo-1");
  await first.scrollIntoViewIfNeeded();
  await shoot(first, "01-recuadros-antes");

  // Obs. 9 and 10: the written row «Cifra en letras» has «Unidades de valor» with «En letra», as the others.
  await rowOf(page, "e2e-grupo-1", "recuadro-1.propio-3").locator("[data-box-row-format]").click();
  await page.getByRole("menuitem", { name: "Unidades de valor" }).hover();
  await page.getByRole("menuitem", { name: "En letra" }).waitFor();
  await shoot(page, "02-renglon-escrito-unidades-en-letra");
  await page.getByRole("menuitem", { name: "En letra" }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  assert.equal(await valueOf(page, "e2e-grupo-1", "recuadro-1.propio-3"), "(OCHOCIENTOS SESENTA MIL PESOS 00/100 M.N.)");

  // Obs. 8: «Redondeo» on the value: a miles.
  await rowMenu(page, "e2e-grupo-1", "recuadro-1.propio-2", ["Redondeo", "A miles"]);
  assert.equal(await valueOf(page, "e2e-grupo-1", "recuadro-1.propio-2"), "$860,000.00");
  // Obs. 7: «Tamaño» Muy grande on it.
  await rowMenu(page, "e2e-grupo-1", "recuadro-1.propio-2", ["Tamaño", "Muy grande"]);
  assert.equal(await rowOf(page, "e2e-grupo-1", "recuadro-1.propio-2").getAttribute("data-box-row-size"), "xlarge");

  // Obs. 5: the title takes its format with the right click: a soft shade, not bold.
  await first.locator("[data-box-title]").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Sombreado pastel" }).click();
  await page.waitForTimeout(400);
  assert.equal(await first.locator("[data-box-title]").first().getAttribute("data-box-title-shade"), "pastel");
  await shoot(first, "03-recuadros-titulo-tenue-tamano-redondeo-letra");

  // Obs. 4: «+ Renglón» adds a row at once, its name to write.
  const before = await first.locator("[data-box-row]").count();
  await first.locator("[data-box-add-row]").first().click();
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole("menuitem").count(), 0, "no menu of «Dato escrito» or «Fórmula»");
  assert.equal(await first.locator("[data-box-row]").count(), before + 1);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Etiqueta del renglón");
  await page.keyboard.press("Escape");

  // Obs. 6: «Mover al recuadro» lists the other group; and a row dragged onto it passes there.
  await rowOf(page, "e2e-grupo-1", "recuadro-1.propio-1").locator("[data-box-row-format]").click();
  await page.getByRole("menuitem", { name: "Mover al recuadro" }).hover();
  await page.locator('[data-box-move-elsewhere="e2e-grupo-2:recuadro-1"]').waitFor();
  await shoot(page, "04-mover-al-recuadro-de-otro-grupo");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const handle = rowOf(page, "e2e-grupo-1", "recuadro-1.propio-2").locator("[data-sortable-handle]");
  const target = group(page, "e2e-grupo-2").locator("[data-box-editor]").first();
  // In the middle of the window: at its foot the editor scrolls while dragging and the box leaves the pointer.
  await target.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const from = (await handle.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 20, { steps: 5 });
  await page.waitForTimeout(300);
  // Where the box is once the drag started: the places a row can go to open over it and move it down.
  for (let step = 0; step < 2; step += 1) {
    const to = (await target.boundingBox())!;
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
    await page.waitForTimeout(300);
  }
  assert.equal(await target.getAttribute("data-box-transfer-over"), "", "the box it goes to is marked");
  await shoot(page, "05-arrastre-a-otro-grupo");
  await page.mouse.up();
  await page.waitForTimeout(800);
  const second = group(page, "e2e-grupo-2");
  await second.getByText("VALOR NETO DE REPOSICIÓN (V.N.R.)").first().waitFor({ timeout: 5_000 }).catch(async () => {
    // The label is in a field: read the fields.
    await page.waitForFunction(() => [...document.querySelectorAll('[data-boxes-table="e2e-grupo-2"] textarea')].some((field) => (field as HTMLTextAreaElement).value === "VALOR NETO DE REPOSICIÓN (V.N.R.)"));
  });
  assert.equal(await first.locator('textarea[aria-label^="Etiqueta VALOR NETO"]').count(), 0, "it left the first group");
  const moved = second.locator('textarea[aria-label^="Etiqueta VALOR NETO"]');
  assert.equal(await moved.count(), 1);
  const movedRow = second.locator("[data-box-row]").filter({ has: page.locator('textarea[aria-label^="Etiqueta VALOR NETO"]') });
  assert.equal(await movedRow.getAttribute("data-box-row-size"), "xlarge", "its format went with it");
  assert.equal(await movedRow.locator("input[data-box-own-value]").inputValue(), "$860,000.00");
  await shoot(page.locator("[data-boxes-table]").first().locator(".."), "06-renglon-pasado-al-otro-grupo");
  await page.context().close();
});

test("video 9.15: «Método» offers the goal programming, and «Resolver como LINGO» gives the workbook's value", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await machineryValuation();
  const page = await open(id);
  await page.locator("[data-add-method]").first().click();
  await page.getByRole("button", { name: "Programación por metas", exact: true }).waitFor();
  await shoot(page, "07-menu-metodo-con-programacion-por-metas");
  await page.keyboard.press("Escape");

  const solve = page.locator("[data-goal-program-solve]").first();
  await solve.scrollIntoViewIfNeeded();
  await solve.click();
  await page.getByText("Pesos calculados como en LINGO").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  // The value, rounded to tens of thousands: 2,874,584.35 → 2,870,000 (LINGO's solution of the workbook).
  await page.waitForFunction(() => [...document.querySelectorAll("input, textarea")].some((field) => /2,870,000\.00/.test((field as HTMLInputElement).value)) || /2,870,000\.00/.test(document.body.textContent ?? ""), undefined, { timeout: 30_000 });
  await page.locator("[data-goal-program-solve]").first().scrollIntoViewIfNeeded();
  await shoot(page, "08-programacion-por-metas-resuelta");
  await page.context().close();
});
