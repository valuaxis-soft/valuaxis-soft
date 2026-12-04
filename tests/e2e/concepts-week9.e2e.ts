/**
 * The concepts and tables of the videos 9.7, 9.8 and 9.12 in a browser
 * (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): rows pasted
 * from Excel fill the concepts down their column, «Formato de celda» of the
 * right click marks the concept, «Quitar huecos por columna» prints the
 * columns on their own, «Insertar tabla debajo» puts the table under the
 * concept, and «Duplicar» of the table puts a copy after it. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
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

const concept = (id: string, label: string, value: string) => ({ id, label, value, enabled: true, type: "text" as const });
const PAIRS: Array<[ReturnType<typeof concept>, ReturnType<typeof concept>]> = [
  [concept("e2e-a1", "", ""), concept("e2e-b1", "Color", "Rosa cromo mate con franjas laterales en negro y detalles plateados en espejos y defensas")],
  [concept("e2e-a2", "", ""), concept("e2e-b2", "Matrícula", "ABC1234")],
  [concept("e2e-a3", "País de origen", "México"), concept("e2e-b3", "Tracción", "Delantera")],
];

/** A valuation whose Datos generales holds a subbloque of two columns of concepts, open in the editor. */
async function open(): Promise<Page> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Conceptos E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const concepts = PAIRS.flat();
  const rows = PAIRS.map((pair, index) => ({ id: `e2e-r${index}`, columns: pair.map((item) => ({ id: `e2e-c-${item.id}`, items: [{ type: "concept" as const, id: item.id }] })) }));
  const sections = initialSectionsFor(detail).map((section) => getCanonicalSectionKey(section.id) !== "DATOS_GENERALES" ? section : {
    ...section,
    blocks: [{ id: "e2e-datos", title: "DATOS", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [],
      apartados: [{ id: "e2e-ident", title: "DATOS DE IDENTIFICACIÓN DEL BIEN", enabled: true, concepts, tables: [], images: [], contentLayout: { version: 2, rows } }] }],
  } as AppSection);
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(sections) as never });

  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByRole("tab", { name: /DATOS/ }).first().click({ timeout: 120_000 });
  await page.locator('[data-concept-id="e2e-a1"]').first().waitFor({ timeout: 60_000 });
  return page;
}

const titleOf = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"] input`).first();
const valueOf = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"]`).first().locator("input, textarea").nth(1);

test("rows pasted from Excel fill the concepts down their column, and the right click gives a concept its own cell format", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open();
  assert.equal(await titleOf(page, "e2e-a1").inputValue(), "");
  await titleOf(page, "e2e-a1").focus();
  await titleOf(page, "e2e-a1").evaluate((input) => {
    const data = new DataTransfer();
    data.setData("text/plain", "Marca\tMARCA INVENTADA\nModelo\tMODELO X\nAño\t2021\nSerie\tGLX");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(800);
  assert.equal(await titleOf(page, "e2e-a1").inputValue(), "Marca");
  assert.equal(await valueOf(page, "e2e-a1").inputValue(), "MARCA INVENTADA");
  assert.equal(await titleOf(page, "e2e-a2").inputValue(), "Modelo");
  assert.equal(await titleOf(page, "e2e-a3").inputValue(), "Año", "the next concept of its column, written over");
  assert.ok(await page.locator('input[value="Serie"]').count() > 0, "the missing one is added");
  assert.equal(await titleOf(page, "e2e-b1").inputValue(), "Color", "the other column is not touched");

  await valueOf(page, "e2e-b2").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Formato de celda" }).hover();
  await page.getByRole("menuitemradio", { name: "Sombreado", exact: true }).click();
  await page.locator("[data-concept-format-note]").first().waitFor({ timeout: 10_000 });
  if (SHOTS) await page.locator('[data-concept-id="e2e-b2"]').first().locator("../../..").screenshot({ path: `${SHOTS}/despues-formato-de-celda-editor.png` });
  await page.context().close();
});

test("«Quitar huecos por columna», «Insertar tabla debajo» and «Duplicar» of a table", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open();
  const subbloque = page.locator("[data-concept-id='e2e-a3']").first();
  await subbloque.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Sangría de conceptos" }).last().click();
  await page.getByRole("radio", { name: "Todas las columnas" }).click();
  assert.equal(await page.locator("[data-column-gaps]").getAttribute("data-column-gaps"), "all");
  if (SHOTS) await page.locator("[data-column-gaps]").locator("..").screenshot({ path: `${SHOTS}/despues-quitar-huecos-popover.png` });
  await page.keyboard.press("Escape");

  await page.locator('[data-concept-id="e2e-a1"]').first().getByRole("button", { name: "Opciones del concepto" }).click();
  await page.locator('[data-insert-table-below="e2e-a1"]').click();
  const table = page.locator("[data-table-title]").first();
  await table.waitFor({ timeout: 10_000 });
  const below = async (upper: string, lower: { boundingBox: () => Promise<{ y: number } | null> }) =>
    ((await page.locator(`[data-concept-id="${upper}"]`).first().boundingBox())!.y) < (await lower.boundingBox())!.y;
  assert.ok(await below("e2e-a1", table), "under the concept");
  assert.ok(!(await below("e2e-a2", table)), "before the next row, not at the end");

  await page.locator("[data-content-item-menu]").first().click();
  await page.getByRole("menuitem", { name: "Duplicar" }).click();
  await page.waitForTimeout(500);
  assert.equal(await page.locator("[data-table-title]").count(), 2);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/despues-tabla-insertada-y-duplicada.png` });
  await page.context().close();
});
