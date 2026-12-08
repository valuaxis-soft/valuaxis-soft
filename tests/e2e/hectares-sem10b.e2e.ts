/**
 * Video 10.3 (8 Dec 2026), hectares, in a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped): a rural land valued in
 * hectares. A concept «=» a surface in m² shown in hectares reads
 * «00-38-57.50 ha» (it read 3,857.5 ha); a surface kept in m² and shown in
 * hectares is written in hectares; the land's value follows ($7,000,000/ha →
 * $2,700,250.00); the comparables' table gives the surface in hectares and
 * the unit value per hectare; and the ficha of a land comparable its
 * surface and its $/ha. `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented
 * data; the figures are those of the firm's Excel.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import { applyConceptFormulaEverywhere } from "../../src/features/valuations/concept-links";
import type { AppSection, Block, Concept, TableContent } from "../../src/features/valuations/model";
import { buildFormulaIndex, compileFormula } from "../../src/features/valuations/services/formula-references";
import { ensureTableV2, setCellFormula, type TableV2 } from "../../src/features/valuations/services/table";
import { applyValuationFormulas } from "../../src/features/valuations/services/valuation-formulas";
import { BASE_URL, call, comparablePayload, createValuation, createWorld, describeCall, prisma, waitForServer, type Actor, type World } from "./support";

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
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/despues-${name}.png` });
};

async function open(actor: Actor, path: string): Promise<Page> {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  return page;
}

/** The rural land of the video: the subject's surface, the value adopted per hectare, and four comparables. */
function ruralLand(): AppSection[] {
  const comparables: TableV2 = {
    id: "tbl-rurales",
    title: "Homologación de terrenos rurales",
    version: 2,
    columns: [
      { id: "col-oferta", name: "Oferta $", format: { type: "currency", precision: 2 } },
      { id: "col-m2", name: "Sup. terreno (m²)", format: { type: "measurement", unit: "m2", precision: 2 } },
      { id: "col-ha", name: "Sup. terreno (ha)", format: { type: "measurement", unit: "ha-a-ca" } },
      { id: "col-vu", name: "Valor unitario $/ha", format: { type: "currency", unit: "mxn-ha", precision: 2 } },
    ],
    rows: [["3120000", "4780"], ["2900000", "4700"], ["2500000", "3200"], ["2100000", "2800"]].map(([price, area], index) => ({
      id: `row-${index + 1}`,
      cells: { "col-oferta": { kind: "value", value: price }, "col-m2": { kind: "value", value: area }, "col-ha": { kind: "value", value: "" }, "col-vu": { kind: "value", value: "" } },
    })),
  };
  const concepts: Concept[] = [
    { id: "sup-m2", label: "Superficie de sujeto (m²)", value: "3857.5", type: "number", valueFormat: "m2", sourceUnit: "m2" },
    { id: "sup-ha", label: "Superficie de sujeto (ha)", value: "", type: "number", valueFormat: "ha-a-ca", sourceUnit: "m" },
    { id: "sup-capturada", label: "Superficie capturada", value: "3857.5", type: "number", valueFormat: "ha", sourceUnit: "m2" },
    { id: "vu-ha", label: "Valor homologado a utilizar ($/ha)", value: "7000000", type: "number", valueFormat: "mxn-ha", sourceUnit: "mxn-ha" },
    { id: "vu-m2", label: "Valor homologado a utilizar ($/m²)", value: "", type: "number", valueFormat: "mxn-m2", sourceUnit: "mxn-m2" },
    { id: "subtotal", label: "Subtotal", value: "", type: "currency", valueFormat: "mxn" },
  ];
  const block: Block = { id: "bloque-rural", title: "Valor del terreno rural", sectionLabel: "", enabled: true, required: false, concepts, apartados: [], tables: [comparables as unknown as TableContent], images: [] };
  let sections: AppSection[] = [{ id: "terreno", label: "INFO TERRENO", title: "INFO TERRENO", sourceFile: "", enabled: true, required: false, blocks: [block] }];
  const write = (target: { concept: string } | { row: number; column: number }, text: string) => {
    const index = buildFormulaIndex(sections);
    sections = applyValuationFormulas(sections.map((section) => ({
      ...section,
      blocks: section.blocks.map((item) => {
        if ("concept" in target) {
          const compiled = compileFormula(text, { index });
          assert.ok(compiled.ok, text);
          return { ...item, concepts: applyConceptFormulaEverywhere(item.concepts, target.concept, compiled.formula) };
        }
        const v2 = ensureTableV2(item.tables[0]);
        const compiled = compileFormula(text, { index, table: v2 });
        assert.ok(compiled.ok, text);
        return { ...item, tables: [setCellFormula(v2, v2.rows[target.row - 1].id, v2.columns[target.column - 1].id, compiled.formula) as unknown as TableContent] };
      }),
    })));
  };
  write({ concept: "sup-ha" }, "=[Superficie de sujeto (m²)]");
  write({ concept: "vu-m2" }, "=[Valor homologado a utilizar ($/ha)]");
  write({ concept: "subtotal" }, "=[Superficie capturada]*[Valor homologado a utilizar ($/ha)]");
  for (const row of [1, 2, 3, 4]) {
    write({ row, column: 3 }, `=B${row}`);
    write({ row, column: 4 }, `=A${row}/B${row}`);
  }
  return sections;
}

const fieldOf = (page: Page, conceptId: string) => page.locator(`[data-concept-id="${conceptId}"] input[inputmode="decimal"]`).first();

test("10.3: hectares in concepts, formulas and tables of the editor", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Rancho en hectáreas E2E");
  const seeded = await call(actor, "PUT", `/api/avaluos/${id}/full`, { json: { sections: JSON.parse(JSON.stringify(buildSectionsPayload(ruralLand()))) } });
  assert.equal(seeded.status, 200, describeCall("PUT full", seeded));

  const page = await open(actor, `/workspace?id=${id}`);
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 180_000 });
  await page.getByRole("tab", { name: /INFO TERRENO/ }).first().click({ timeout: 120_000 });
  const surfaceInHectares = fieldOf(page, "sup-ha");
  await surfaceInHectares.waitFor({ timeout: 60_000 });
  await surfaceInHectares.scrollIntoViewIfNeeded();

  // «=» the surface in m², shown in hectares: «00-38-57.50 ha», not «3,857.5 ha».
  assert.equal(await surfaceInHectares.inputValue(), "00-38-57.50 ha");
  assert.equal(await fieldOf(page, "sup-capturada").inputValue(), "0.38575 ha");
  assert.equal(await fieldOf(page, "vu-m2").inputValue(), "$700.00/m²");
  assert.equal(await fieldOf(page, "subtotal").inputValue(), "$2,700,250.00");
  await shoot(page, "1-conceptos-en-hectareas");

  // The comparables' table: the surface in hectares and the unit value per hectare, as the Excel.
  const cellText = async (row: number, column: number) => {
    const cell = page.locator(`[data-table-cell="tbl-rurales"][data-row="${row}"][data-col="${column}"]`).first();
    return cell.inputValue();
  };
  await page.locator(`[data-table-cell="tbl-rurales"][data-row="3"]`).first().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 200);
  assert.deepEqual([await cellText(0, 2), await cellText(1, 2), await cellText(2, 2), await cellText(3, 2)], ["00-47-80.00 ha", "00-47-00.00 ha", "00-32-00.00 ha", "00-28-00.00 ha"]);
  assert.deepEqual([await cellText(0, 3), await cellText(1, 3), await cellText(2, 3), await cellText(3, 3)], ["$6,527,196.65/ha", "$6,170,212.77/ha", "$7,812,500.00/ha", "$7,500,000.00/ha"]);
  await shoot(page, "2-tabla-comparables-en-hectareas");

  // A surface kept in m² and shown in hectares is written in hectares: 0.5 ha is 5,000 m², and the value follows.
  const captured = fieldOf(page, "sup-capturada");
  await captured.scrollIntoViewIfNeeded();
  await captured.click();
  assert.equal(await captured.inputValue(), "0.38575", "written in the unit it shows");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("0.5");
  await shoot(page, "3-superficie-escrita-en-hectareas");
  await page.locator('[data-concept-id="sup-m2"]').first().click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(600);
  assert.equal(await captured.inputValue(), "0.5 ha");
  assert.equal(await fieldOf(page, "subtotal").inputValue(), "$3,500,000.00");
  await shoot(page, "4-valor-recalculado");

  // Saved: the surface is kept in m².
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForTimeout(3_000);
  const stored = await prisma.valorNodoDocumento.findMany({ where: { nodoDocumento: { SClave: "sup-capturada" } }, select: { SValorTexto: true, NValorNumerico: true } });
  assert.ok(stored.some((value) => value.SValorTexto === "5000" || Number(value.NValorNumerico) === 5000), JSON.stringify(stored));
  await page.context().close();
});

test("10.3: the ficha of a land comparable gives its surface in hectares and its $/ha", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const created = await call(actor, "POST", "/api/comparables?tipo=TERRENO_VENTA", {
    json: { ...comparablePayload, location: "Rancho Inventado, km 6, Jalisco", area: 4_780, price: 3_120_000, landUse: "Agrícola" },
  });
  assert.equal(created.status, 201, describeCall("POST comparable", created));
  const comparableId = String((created.data as { id?: string; comparable?: { id: string } }).comparable?.id ?? (created.data as { id: string }).id);
  const page = await open(actor, `/comparables/${comparableId}`);
  const card = page.locator("[data-comparable-card]").first();
  await card.waitFor({ timeout: 120_000 });
  const text = await card.innerText();
  assert.match(text, /0\.478 ha \(00-47-80\.00\)/);
  assert.match(text, /\$6,527,196\.65/);
  await page.locator("[data-card-per-hectare]").first().scrollIntoViewIfNeeded();
  await shoot(page, "5-ficha-oferta-con-valor-por-hectarea");
  await page.locator("[data-card-hectares]").first().scrollIntoViewIfNeeded();
  await shoot(page, "6-ficha-terreno-en-hectareas");
  await page.context().close();
});
