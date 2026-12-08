/**
 * Videos 10.2 and 10.3 (8 Dec 2026), in a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped): a subbloque goes beside one of
 * another Block, a box of values joins another's line, «Al lado de la tabla»
 * puts boxes beside their table, and the table of «Medidas y colindancias»
 * prints beside the appraiser's table in the order of the editor; the
 * dictamen prints all of it as the editor shows it. `E2E_SHOTS=<carpeta>`
 * keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { Apartado, AppSection, Block, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { ensureTerrenoSection, findBoundaryTable, isTerrenoMainBlock, terrenoSection } from "../../src/features/valuations/sections/terreno";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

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

const apartado = (id: string, title: string, labels: string[], tables: TableContent[] = []): Apartado => ({
  id, title, enabled: true, tables, images: [],
  concepts: labels.map((label, index) => ({ id: `${id}-${index}`, label, value: "Dato inventado", enabled: true })),
});
const block = (id: string, title: string, apartados: Apartado[]): Block => ({ id, title, sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [], apartados });

/** A table of the appraiser's with two boxes of values, one on each line. */
const boxedTable = {
  id: "e2e-tabla-valores", title: "Valores inventados", version: 2,
  columns: [{ id: "c1", name: "Concepto" }, { id: "c2", name: "Valor" }],
  rows: [{ id: "f1", cells: { c1: { kind: "value", value: "Terreno" }, c2: { kind: "value", value: "$ 1,000.00" } } }],
  schema: {
    zones: [],
    ownBoxes: {
      boxes: {
        own: [{ id: "recuadro-1" }, { id: "recuadro-2" }],
        lines: [{ id: "fila-1", position: "bottom", boxes: ["recuadro-1"] }, { id: "fila-2", position: "bottom", boxes: ["recuadro-2"] }],
      },
      boxRows: {
        "recuadro-1": { extra: [{ id: "propio-1", label: "Mínimo:", value: "$ 900.00" }] },
        "recuadro-2": { extra: [{ id: "propio-1", label: "Máximo:", value: "$ 1,100.00" }] },
      },
    },
  },
} as unknown as TableContent;

const ownTable = { id: "e2e-tabla-propia", title: "Tabla configurable", columns: ["Lado", "Nota"], rows: [["A", "Barda inventada"]] } as TableContent;

/** Info terreno with the measures beside a table of his own, and two Blocks of his own. */
async function valuation(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Lado a lado E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    if (section.id !== "terreno") return section;
    // The template's «TERRENO» with its «MEDIDAS Y COLINDANCIAS», whatever the valuation started with.
    const [main] = ensureTerrenoSection({ ...structuredClone(terrenoSection), label: section.label }).blocks;
    const rest = section.blocks.filter((item) => !isTerrenoMainBlock(item));
    const medidas = main.apartados[0];
    const measures = findBoundaryTable(medidas)!;
    const withOwn: Apartado = {
      ...medidas,
      tables: [...medidas.tables, ownTable],
      contentLayout: {
        version: 2,
        rows: [
          { id: "e2e-r1", columns: [{ id: "e2e-c1", items: [{ type: "table", id: ownTable.id }] }, { id: "e2e-c2", items: [{ type: "table", id: measures.id }] }] },
          ...medidas.concepts.map((concept, index) => ({ id: `e2e-rc${index}`, columns: [{ id: `e2e-cc${index}`, items: [{ type: "concept" as const, id: concept.id }] }] })),
        ],
      },
    };
    return {
      ...section,
      blocks: [
        { ...main, apartados: [withOwn, ...main.apartados.slice(1)] },
        ...rest,
        block("e2e-otro", "ACCESOS", [apartado("e2e-acceso", "VÍAS DE ACCESO", ["Calle", "Distancia"])]),
        block("e2e-valores", "VALORES", [apartado("e2e-visita", "VISITA", ["Fecha de visita"]), apartado("e2e-cajas", "VALORES INVENTADOS", [], [boxedTable])]),
      ],
    };
  });
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return id;
}

const card = (page: Page, apartadoId: string) => page.locator(`[data-bf-apartado-inside="${apartadoId}"]`).locator("..");

/** Moves the pointer from `from` onto `zone` step by step, as a hand does, until the zone stays under it. */
async function dragTo(page: Page, from: Locator, zone: string) {
  const start = (await from.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 12, start.y + start.height / 2 + 12, { steps: 4 });
  const target = page.locator(zone).first();
  await target.waitFor({ state: "attached", timeout: 10_000 });
  for (let turn = 0; turn < 6; turn += 1) {
    await target.scrollIntoViewIfNeeded().catch(() => undefined);
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 6 });
    await page.waitForTimeout(150);
  }
  return target;
}

const shoot = async (target: Page | Locator, name: string) => {
  if (SHOTS) await target.screenshot({ path: `${SHOTS}/${name}.png` });
};

test("subbloques, boxes and tables side by side in Info terreno print as the editor shows them", { skip: SKIP, timeout: 400_000 }, async () => {
  const id = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByText(/INFO TERRENO/).first().click({ timeout: 120_000 });
  await card(page, "e2e-acceso").waitFor({ timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 60_000 });
  await page.waitForTimeout(1_500);

  // 1. A subbloque of «VALORES» beside one of «ACCESOS» (video 10.3, 03:55).
  await card(page, "e2e-visita").scrollIntoViewIfNeeded();
  await shoot(page, "01-antes-subbloques-en-dos-bloques");
  const handle = card(page, "e2e-visita").getByRole("button", { name: "Reordenar subbloque" }).first();
  const side = await dragTo(page, handle, '[data-bf-apartado-right="e2e-acceso"]');
  await shoot(page, "01-durante-lugar-a-la-derecha-de-otro-bloque");
  assert.equal(await side.getAttribute("data-slot-state"), "target", "the right of a subbloque of another Block is a place");
  await page.mouse.up();
  await page.waitForTimeout(1_000);
  const acceso = (await card(page, "e2e-acceso").boundingBox())!;
  const visita = (await card(page, "e2e-visita").boundingBox())!;
  assert.ok(Math.abs(acceso.y - visita.y) < 4 && visita.x > acceso.x + acceso.width - 4, "the subbloque sits on the right, on the same row");
  await shoot(page, "01-despues-subbloque-al-lado-en-otro-bloque");

  // 2. A box of values joins the other box's line (video 10.2, 02:23).
  const boxes = page.locator('[data-boxes-table="e2e-tabla-valores"]').first();
  await boxes.scrollIntoViewIfNeeded();
  await shoot(boxes, "02-antes-recuadros-en-dos-renglones");
  const grip = boxes.locator('[data-box-grip="recuadro-2"]');
  const room = await dragTo(page, grip, '[data-box-line-room="fila-1"]');
  await shoot(page, "02-durante-en-este-renglon");
  assert.ok(await room.isVisible());
  await page.mouse.up();
  await page.waitForTimeout(800);
  await boxes.locator('[data-box-line="2"]').waitFor({ timeout: 10_000 });
  const minimo = (await boxes.locator('[data-box-editor="recuadro-1"]').boundingBox())!;
  const maximo = (await boxes.locator('[data-box-editor="recuadro-2"]').boundingBox())!;
  assert.ok(maximo.x > minimo.x, "dropped on the right of the line, it goes on the right");
  await shoot(boxes, "02-despues-recuadros-en-el-mismo-renglon");

  // 3. «Al lado de la tabla»: the boxes go to a table of boxes beside it (video 10.2, 13:21).
  await boxes.locator('[data-boxes-beside-table="bottom"]').click();
  await page.waitForTimeout(1_000);
  await shoot(page, "03-durante-al-lado-de-la-tabla");
  const moved = card(page, "e2e-cajas").locator('[data-boxes-table]:not([data-boxes-table="e2e-tabla-valores"]) [data-box-editor]');
  await moved.nth(1).waitFor({ timeout: 10_000 });
  assert.equal(await page.locator('[data-boxes-table="e2e-tabla-valores"] [data-box-editor]').count(), 0, "they left the table");
  await shoot(card(page, "e2e-cajas"), "03-despues-recuadros-al-lado-de-la-tabla");

  // 4. The dictamen: everything where the editor has it.
  await page.getByRole("button", { name: "Vista previa" }).click();
  const boundary = page.locator("[data-boundary-table]:visible").first();
  await boundary.waitFor({ timeout: 60_000 });
  await boundary.scrollIntoViewIfNeeded();
  const printedOwn = (await page.getByText("Barda inventada").locator("visible=true").first().boundingBox())!;
  const printedMeasures = (await boundary.boundingBox())!;
  assert.ok(printedOwn.x < printedMeasures.x, "the appraiser's table prints on the left, as in the editor");
  assert.ok(printedOwn.y < printedMeasures.y + printedMeasures.height && printedMeasures.y < printedOwn.y + printedOwn.height, "beside it, not under it");
  const source = (await page.getByText(/Linderos y colindancias según/).locator("visible=true").first().boundingBox())!;
  assert.ok(source.y > printedMeasures.y, "its source prints under the table");
  await shoot(boundary.locator("xpath=ancestor::*[@data-flow-item or @data-page][1]").first().or(boundary), "04-despues-dictamen-medidas-al-lado");
  const printedAcceso = (await page.getByText("VÍAS DE ACCESO").locator("visible=true").first().boundingBox())!;
  const printedVisita = (await page.getByText(/VISITA/).locator("visible=true").first().boundingBox())!;
  assert.ok(Math.abs(printedAcceso.y - printedVisita.y) < 6 && printedVisita.x > printedAcceso.x, "the subbloques print side by side");
  await page.getByText("VÍAS DE ACCESO").locator("visible=true").first().scrollIntoViewIfNeeded();
  await shoot(page, "04-despues-dictamen-subbloques-y-recuadros");
  const printedMin = (await page.getByText("Mínimo:").locator("visible=true").first().boundingBox())!;
  const printedMax = (await page.getByText("Máximo:").locator("visible=true").first().boundingBox())!;
  assert.ok(Math.abs(printedMin.y - printedMax.y) < 6, "the two boxes print on one line");
  await context.close();
});
