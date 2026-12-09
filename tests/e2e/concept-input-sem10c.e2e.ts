/**
 * Video 10.4 (8 Dec 2026, 00:00–02:25), capturing concepts, in a browser
 * (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped):
 *  - a value written with its unit («3,857.50 m2») loses one character at a
 *    time with Backspace, never the whole value;
 *  - four rows pasted from Excel in the values and four in the titles: the
 *    titles pasted again (or after the values) leave the values as they are;
 *  - a pasted value that is not a number shows no unit, and one pasted in
 *    hectares («00-38-57.50 ha») is shown in hectares.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Block, Concept } from "../../src/features/valuations/model";
import { BASE_URL, call, createValuation, createWorld, describeCall, prisma, waitForServer, type World } from "./support";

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

/** The block of the video: four concepts, with the units they had before the paste (m², m², m, none). */
function characteristics(): AppSection[] {
  const concepts: Concept[] = [
    { id: "c-1", label: "Superficie total Terreno", value: "3,857.50 m2", type: "text", valueFormat: "m2" },
    { id: "c-2", label: "Superficie total de construcción", value: "250", type: "text", valueFormat: "m2" },
    { id: "c-3", label: "Uso actual del inmueble", value: "", type: "text", valueFormat: "m" },
    { id: "c-4", label: "Número de Niveles", value: "2 niveles", type: "text" },
  ];
  const block: Block = { id: "caracteristicas", title: "CARACTERÍSTICAS", sectionLabel: "", enabled: true, required: false, concepts, apartados: [], tables: [], images: [],
    // One concept a row, as the carátula's CARACTERÍSTICAS.
    contentLayout: { version: 2, rows: concepts.map((concept) => ({ id: `r-${concept.id}`, columns: [{ id: `k-${concept.id}`, items: [{ type: "concept" as const, id: concept.id }] }] })) } };
  return [{ id: "terreno", label: "INFO TERRENO", title: "INFO TERRENO", sourceFile: "", enabled: true, required: false, blocks: [block] }];
}

const valueOf = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"] input:not([data-concept-title])`).first();
const titleOf = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"] [data-concept-title]`).first();
const chipOf = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"] [data-concept-value-format-chip]`);

/**
 * A paste of several rows of one column of Excel: its text and its HTML
 * table. `merged`: cells merged across three columns, as the titles of a
 * sheet often are, which Excel copies with the empty cells after the text.
 */
async function pasteColumn(page: Page, field: ReturnType<typeof valueOf>, cells: string[], merged = false) {
  await field.click();
  await field.evaluate((element, { rows, merged }) => {
    const data = new DataTransfer();
    data.setData("text/plain", `${rows.map((row) => (merged ? `${row}\t\t` : row)).join("\r\n")}\r\n`);
    data.setData("text/html", `<table>${rows.map((row) => `<tr><td colspan="${merged ? 3 : 1}">${row}</td></tr>`).join("")}</table>`);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, { rows: cells, merged });
  await page.waitForTimeout(400);
}

const VALUES = ["3,857.50 m²", "00-38-57.50 ha", "Agrícola", "De temporal"];
const LABELS = ["Superficie total Terreno:", "Superficie total Terreno:", "Uso actual del terreno:", "Fuente Hídrica:"];

async function shownValues(page: Page) {
  // Out of the field, as the valuador reads them.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(300);
  return Promise.all(["c-1", "c-2", "c-3", "c-4"].map((id) => valueOf(page, id).inputValue()));
}

async function openSeeded(name: string): Promise<Page> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, name);
  const seeded = await call(actor, "PUT", `/api/avaluos/${id}/full`, { json: { sections: JSON.parse(JSON.stringify(buildSectionsPayload(characteristics()))) } });
  assert.equal(seeded.status, 200, describeCall("PUT full", seeded));
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 180_000 });
  await page.getByRole("tab", { name: /INFO TERRENO/ }).first().click({ timeout: 120_000 });
  const surface = valueOf(page, "c-1");
  await surface.waitFor({ timeout: 60_000 });
  await surface.scrollIntoViewIfNeeded();
  return page;
}

test("10.4: a value written with its unit loses one character at a time", { skip: SKIP, timeout: 400_000 }, async () => {
  const page = await openSeeded("Unidad borrada E2E");
  const surface = valueOf(page, "c-1");
  // «3,857.50 m2», clicked after its text as Álvaro did: Backspace takes the «2», then the «m», never the figure.
  await surface.click({ position: { x: 220, y: 20 } });
  assert.equal(await surface.inputValue(), "3,857.50 m2");
  const selected = await surface.evaluate((input: HTMLInputElement) => input.selectionEnd! - input.selectionStart!);
  await page.keyboard.press("Backspace");
  await shoot(page, "1-unidad-borrada-de-a-un-caracter");
  assert.equal(selected, 0, "the click selects nothing");
  assert.equal(await surface.inputValue(), "3,857.50 m", "one character erased, not the whole value");
  await page.keyboard.press("Backspace");
  assert.equal(await surface.inputValue(), "3,857.50 ", "one character erased, not the whole value");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  assert.equal(await surface.inputValue(), "3,857.5");
  assert.equal((await shownValues(page))[0], "3,857.5 m²", "out of the field, the figure with its unit");
  await page.context().close();
});

test("10.4: titles pasted again keep the values, and a pasted value brings its unit", { skip: SKIP, timeout: 400_000 }, async () => {
  const page = await openSeeded("Pegar de Excel E2E");
  // Values, then titles, then titles again (of merged cells, as in a section of the sheet): the values stay.
  await pasteColumn(page, valueOf(page, "c-1"), VALUES);
  await pasteColumn(page, titleOf(page, "c-1"), LABELS);
  await shoot(page, "2-valores-y-titulos-pegados");
  await pasteColumn(page, titleOf(page, "c-1"), LABELS, true);
  const afterTitles = await shownValues(page);
  await shoot(page, "3-titulos-pegados-otra-vez");
  assert.deepEqual(afterTitles, ["3,857.50 m²", "00-38-57.50 ha", "Agrícola", "De temporal"], "pasting the titles again leaves the values");
  assert.deepEqual(await Promise.all(["c-1", "c-2", "c-3", "c-4"].map((conceptId) => titleOf(page, conceptId).inputValue())), ["Superficie total Terreno", "Superficie total Terreno", "Uso actual del terreno", "Fuente Hídrica"]);

  // The units follow what was pasted: hectares for «00-38-57.50 ha», none for a text.
  assert.match((await chipOf(page, "c-2").innerText()).trim(), /^ha/);
  assert.equal(await chipOf(page, "c-3").count(), 0, "«Agrícola» shows no unit");
  await page.context().close();
});
