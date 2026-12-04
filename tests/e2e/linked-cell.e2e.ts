/**
 * Video 9.12 (08:27), in a browser (E2E_BROWSER or CHROMIUM_PATH; without
 * one it is skipped): «=» → «Buscar texto» in a cell of a table brings the
 * solicitante and the cell stays linked, with the green chain; when the
 * solicitante changes, the cell and the dictamen change with it, and
 * «Desvincular» leaves the text. `E2E_SHOTS=<carpeta>` keeps the screenshots.
 * Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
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

const TABLE = "e2e-datos-generales";

/** A valuation whose first section after the carátula holds «Solicitante» and a table «DATOS GENERALES» to fill. */
async function valuation(): Promise<{ id: string; sectionTitle: string }> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Celda vinculada E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const initial = initialSectionsFor(detail);
  const target = initial.find((section) => section.id !== "caratula")!;
  const table = {
    id: TABLE, title: "DATOS GENERALES", version: 2,
    columns: [{ id: "concepto", name: "Concepto" }, { id: "dato", name: "Dato" }],
    rows: [{ id: "r1", cells: { concepto: { kind: "value", value: "Solicitante" }, dato: { kind: "value", value: "" } } }],
  } as unknown as TableContent;
  const sections = initial.map((section): AppSection => (section.id !== target.id ? section : {
    ...section,
    blocks: [{
      id: "e2e-datos", title: "DATOS DEL SOLICITANTE", sectionLabel: "", enabled: true, required: false,
      concepts: [{ id: "e2e-solicitante", label: "Solicitante", value: "Pedro Ejemplo Ruiz", enabled: true, labelKey: "e2e-sol-label", valueKey: "e2e-sol-value" }],
      apartados: [], tables: [table], images: [],
    }, {
      // Video 9.12, 06:38: the shaded labels he centres with a dot and spaces.
      id: "e2e-etiquetas", title: "ESTADO DEL BIEN", sectionLabel: "", enabled: true, required: false,
      concepts: ["VIDA ÚTIL DEL BIEN", "ESTRUCTURA Y CHASIS"].map((title, index) => ({ id: `e2e-etiqueta-${index}`, label: "", value: `.          ${title}`, type: "paragraph" as const, enabled: true })),
      contentLayout: { version: 2, rows: [{ id: "r-etiquetas", tagStyle: "shaded", columns: [0, 1].map((index) => ({ id: `c-etiqueta-${index}`, items: [{ type: "concept" as const, id: `e2e-etiqueta-${index}` }] })) }] },
      apartados: [], tables: [], images: [],
    }, ...section.blocks],
  }));
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return { id, sectionTitle: target.title || target.label };
}

test("a cell brought with «Buscar texto» stays linked and follows the solicitante, in the editor and in the dictamen", { skip: SKIP, timeout: 300_000 }, async () => {
  const { id, sectionTitle } = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  await page.getByText(new RegExp(`\\. ${sectionTitle}$`)).first().click();

  const cell = page.locator(`input[data-table-cell="${TABLE}"][data-row-id="r1"][data-column-id="dato"]`);
  await cell.waitFor({ timeout: 120_000 });
  await cell.scrollIntoViewIfNeeded();
  // «=» opens the bar; «Buscar texto» lists the texts of the valuation.
  await cell.click();
  await page.keyboard.type("=");
  await page.getByRole("button", { name: "Buscar texto" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Buscar por nombre, sección o bloque").fill("solici");
  await dialog.getByText(/la celda queda vinculada/).waitFor();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/912-12-buscar-texto-vincula.png` });
  await dialog.getByRole("button", { name: /Solicitante.*Pedro Ejemplo Ruiz/ }).first().click();
  await page.waitForTimeout(600);
  assert.equal(await cell.inputValue(), "Pedro Ejemplo Ruiz");
  const chain = page.locator(`td:has(input[data-table-cell="${TABLE}"][data-column-id="dato"]) [data-cell-link]`);
  await chain.waitFor({ timeout: 10_000 });
  assert.equal(await chain.getAttribute("data-cell-link"), "value:e2e-sol-value");
  if (SHOTS) await cell.locator("xpath=ancestor::table[1]").screenshot({ path: `${SHOTS}/912-12-antes-celda-vinculada.png` });

  // The solicitante changes: the cell follows.
  const source = page.locator('[data-concept-id="e2e-solicitante"]').locator("textarea, input").filter({ hasNot: page.locator("[readonly]") });
  const value = page.locator('[data-concept-id="e2e-solicitante"] textarea').last();
  await (await value.count() ? value : source.last()).fill("Pedro Ejemplo");
  await page.waitForTimeout(800);
  assert.equal(await cell.inputValue(), "Pedro Ejemplo");
  await chain.click();
  await page.locator("[data-cell-link-source]").waitFor();
  assert.match(await page.locator("[data-cell-link-source]").innerText(), /Solicitante/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/912-12-despues-celda-sigue-al-solicitante.png` });
  await page.keyboard.press("Escape");

  // The dictamen prints it as it is now.
  await page.getByRole("button", { name: "Vista previa" }).click();
  const printed = page.locator("td:visible", { hasText: "Pedro Ejemplo" }).first();
  await printed.waitFor({ timeout: 60_000 });
  assert.equal((await printed.innerText()).trim(), "Pedro Ejemplo");
  if (SHOTS) await printed.locator("xpath=ancestor::table[1]").screenshot({ path: `${SHOTS}/912-12-despues-dictamen.png` });

  // The shaded labels print without the dot at their left (obs. 9), in their place.
  const label = page.locator("[data-concept-tag]:visible", { hasText: "VIDA ÚTIL DEL BIEN" }).first();
  await label.scrollIntoViewIfNeeded();
  const text = await label.innerText();
  assert.ok(!text.includes("."), JSON.stringify(text));
  // The spaces after the dot stay, so the title keeps its place in the bar.
  const left = await label.evaluate((element) => {
    const range = document.createRange();
    const node = [...element.querySelectorAll("*"), element].flatMap((item) => [...item.childNodes]).find((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.includes("VIDA"))!;
    const at = node.textContent!.indexOf("VIDA");
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    return range.getBoundingClientRect().left - element.getBoundingClientRect().left;
  });
  assert.ok(left > 20, `the title starts ${left}px in`);
  if (SHOTS) await label.locator("xpath=..").screenshot({ path: `${SHOTS}/912-09-despues-etiquetas-sin-punto.png` });
  await context.close();
});
