/**
 * The round of the videos 10.2 and 10.3 put together, in a browser
 * (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): in Info terreno
 * the blocks and subbloques alternate white and blue with the boxes of values
 * too, two boxes share a line each with its own frame and place and the
 * dictamen prints them so, boxes go «Al lado de la tabla» inside the
 * alternation, and a hidden section goes to the end of the tabs.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { Apartado, AppSection, Block, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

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

const row = (id: string, a: string, b: string) => ({ id, cells: { c1: { kind: "value", value: a }, c2: { kind: "value", value: b } } });

/** Two boxes in one line under the table: the left one with a thick frame of its own, the right one placed at the right. */
const linedTable = {
  id: "e2e-int-renglon", title: "Superficies inventadas", version: 2, enabled: true,
  columns: [{ id: "c1", name: "Fracción" }, { id: "c2", name: "Superficie" }],
  rows: [row("f1", "Fracción norte", "12,500.00 m²"), row("f2", "Fracción sur", "8,300.00 m²")],
  schema: {
    zones: [],
    ownBoxes: {
      boxes: {
        own: [{ id: "izquierda" }, { id: "derecha" }],
        lines: [{ id: "fila-abajo", position: "bottom", boxes: ["izquierda", "derecha"] }],
        looks: { izquierda: { frame: "thick", fit: true }, derecha: { align: "end", fit: true } },
      },
      boxRows: {
        izquierda: { extra: [{ id: "propio-1", label: "Superficie total:", value: "20,800.00 m²" }] },
        derecha: { extra: [{ id: "propio-1", label: "Valor unitario:", value: "$ 1,250.00" }] },
      },
    },
  },
} as unknown as TableContent;

/** A table with one box under it, to put «Al lado de la tabla». */
const besideTable = {
  id: "e2e-int-lado", title: "Valores inventados", version: 2, enabled: true,
  columns: [{ id: "c1", name: "Concepto" }, { id: "c2", name: "Valor" }],
  rows: [row("g1", "Terreno", "$ 26,000,000.00"), row("g2", "Obras", "$ 450,000.00")],
  schema: {
    zones: [],
    ownBoxes: {
      boxes: { own: [{ id: "recuadro-1" }], lines: [{ id: "fila-1", position: "bottom", boxes: ["recuadro-1"] }] },
      boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: "Valor total:", value: "$ 26,450,000.00" }] } },
    },
  },
} as unknown as TableContent;

const apartado = (id: string, title: string, tables: TableContent[], labels: string[] = []): Apartado => ({
  id, title, enabled: true, tables, images: [],
  concepts: labels.map((label, index) => ({ id: `${id}-${index}`, label, value: "Dato inventado", enabled: true })),
});
const block = (id: string, title: string, apartados: Apartado[]): Block => ({ id, title, sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [], apartados });

async function valuation(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Ronda 10.2 y 10.3 integrada E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    const key = getCanonicalSectionKey(section.id);
    // Hidden from the dictamen: its tab goes after all the others (video 10.2, 14:47).
    if (key === "CONSIDERACIONES") return { ...section, enabled: false };
    if (key !== "TERRENO") return section;
    return {
      ...section,
      blocks: [
        block("e2e-int-valores", "VALORES DEL TERRENO", [
          apartado("e2e-int-visita", "VISITA", [], ["Fecha de visita"]),
          apartado("e2e-int-superficies", "SUPERFICIES", [linedTable]),
          apartado("e2e-int-totales", "TOTALES", [besideTable]),
        ]),
        ...section.blocks,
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

test("10.2 y 10.3 juntos: colores alternados con recuadros al lado de la tabla, recuadros con marco y lugar propios en un renglón, y la sección oculta al final", { skip: SKIP, timeout: 400_000 }, async () => {
  const id = await valuation();
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  const terreno = page.getByRole("tab", { name: /INFO TERRENO/ });
  await terreno.or(page.getByRole("button", { name: "Continuar aquí" })).first().waitFor({ timeout: 180_000 });
  const here = page.getByRole("button", { name: "Continuar aquí" });
  if (await here.isVisible().catch(() => false)) await here.click();

  // The hidden section is the last tab.
  const tabs = await page.getByRole("tab").allInnerTexts();
  assert.match(tabs.at(-1) ?? "", /CONSIDERACIONES/, `the hidden section last: ${tabs.join(" | ")}`);
  await shoot(page.locator('[role="tablist"]').first(), "09-pestanas-seccion-oculta-al-final");

  await terreno.first().click();
  const lined = page.locator('[data-table-editor="e2e-int-renglon"]');
  await lined.waitFor({ timeout: 90_000 });

  // Two boxes in one line, each with its own frame and place.
  const left = page.locator('[data-box-editor="izquierda"]');
  const right = page.locator('[data-box-editor="derecha"]');
  assert.equal(await left.getAttribute("data-box-frame"), "thick");
  assert.equal(await right.getAttribute("data-box-align"), "end");
  const leftBox = (await left.boundingBox())!;
  const rightBox = (await right.boundingBox())!;
  assert.ok(Math.abs(leftBox.y - rightBox.y) < 4, "the same line");
  assert.ok(rightBox.x > leftBox.x + leftBox.width, "the right one after the left one");

  // «Al lado de la tabla»: the boxes of the second table go beside it, inside the alternation.
  const totals = page.locator('[data-boxes-table="e2e-int-lado"][data-conclusion-boxes="bottom"]');
  await totals.scrollIntoViewIfNeeded();
  await totals.locator('[data-boxes-beside-table="bottom"]').click();
  await page.waitForTimeout(1_500);
  const block = page.locator('[data-surface-tone]').filter({ has: page.locator('[data-table-editor="e2e-int-lado"]') }).first();
  await block.waitFor({ timeout: 30_000 });
  // The tones alternate: the subbloques of a block one after the other, and the frame of a table or of its boxes
  // takes the other tone from its subbloque, also beside the table.
  const tones = await page.evaluate(() => {
    const surface = (id: string) => document.querySelector(`[data-apartado-surface="${id}"]`)?.getAttribute("data-surface-tone") ?? "";
    const frame = (selector: string) => document.querySelector(selector)?.closest("[data-surface-tone]")?.getAttribute("data-surface-tone") ?? "";
    return {
      subbloques: ["e2e-int-visita", "e2e-int-superficies", "e2e-int-totales"].map(surface),
      table: frame('[data-table-editor="e2e-int-renglon"]'),
      boxes: frame('[data-boxes-table="e2e-int-renglon"][data-conclusion-boxes="bottom"]'),
    };
  });
  assert.equal(tones.subbloques[0] === tones.subbloques[1] || tones.subbloques[1] === tones.subbloques[2], false, `subbloques alternate: ${tones.subbloques.join(",")}`);
  assert.notEqual(tones.table, tones.subbloques[1], "the table's frame takes the other tone");
  assert.notEqual(tones.boxes, tones.table, "the boxes under the grid take the other tone of the table's frame");
  const valuesBlock = page.locator('[data-bf-apartado-inside="e2e-int-superficies"]').locator("xpath=ancestor::*[@data-surface-tone][last()]");
  await valuesBlock.scrollIntoViewIfNeeded();
  await page.mouse.move(5, 5);
  await shoot(page, "01-colores-alternados-recuadros-al-lado-de-la-tabla");
  await lined.locator("..").scrollIntoViewIfNeeded();
  await shoot(lined.locator(".."), "02a-recuadros-marco-y-lugar-propios-mismo-renglon-editor");

  // The preview prints them in one line, each with its frame and place.
  await page.waitForTimeout(4_000);
  const preview = await context.newPage();
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const printedLeft = preview.locator('[data-conclusion-box="izquierda"]').first();
  const printedRight = preview.locator('[data-conclusion-box="derecha"]').first();
  await printedRight.waitFor({ timeout: 90_000 });
  assert.equal(await printedRight.getAttribute("data-box-align"), "end");
  assert.notEqual(await printedLeft.getAttribute("data-box-frame"), await printedRight.getAttribute("data-box-frame"), "the left one prints its own frame");
  const pl = (await printedLeft.boundingBox())!;
  const pr = (await printedRight.boundingBox())!;
  const line = (await printedRight.locator("..").boundingBox())!;
  assert.ok(Math.abs(pl.y - pr.y) < 4, "printed in one line");
  assert.ok(Math.abs(pr.x + pr.width - (line.x + line.width)) < 3, "printed at the right");
  const printedTable = printedLeft.locator("xpath=ancestor::*[@data-table-summary][1]/..");
  await printedTable.scrollIntoViewIfNeeded();
  await shoot(printedTable, "02b-recuadros-marco-y-lugar-propios-mismo-renglon-vista-previa");
  await context.close();
});
