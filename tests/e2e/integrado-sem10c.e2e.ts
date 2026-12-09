/**
 * Week 10c put together (videos 10.4–10.6, 8 Dec 2026), in a browser
 * (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped):
 *  - a concept named like a surface in hectares offers «¿Vincularlo?» with the
 *    datum as it is shown («00-38-57.50 ha»), and «Vincular» takes it;
 *  - a table with «Iniciar en nueva página» beside another prints, with the
 *    other, at the top of the next page of the preview.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Block, Concept, TableContent } from "../../src/features/valuations/model";
import { BASE_URL, call, createValuation, createWorld, describeCall, prisma, waitForServer, type World } from "./support";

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

const shoot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

const conceptRows = (concepts: Concept[]) => concepts.map((concept) => ({ id: `r-${concept.id}`, columns: [{ id: `k-${concept.id}`, items: [{ type: "concept" as const, id: concept.id }] }] }));

/** A table of his own with `count` rows, each naming it. */
function table(id: string, title: string, count: number, startOnNewPage = false): TableContent {
  return {
    id, title, version: 2, enabled: true,
    columns: [{ id: `${id}-a`, name: "Descripción" }, { id: `${id}-b`, name: "Cantidad" }],
    rows: Array.from({ length: count }, (_, index) => ({
      id: `${id}-r${index}`,
      cells: { [`${id}-a`]: { kind: "value", value: `${title} renglón ${index + 1}` }, [`${id}-b`]: { kind: "value", value: String(index + 1) } },
    })),
    schema: { zones: [], ...(startOnNewPage ? { startOnNewPage: true } : {}) },
  } as unknown as TableContent;
}

/** A surface in hectares and a concept to name like it; then a block of many concepts and two tables side by side. */
function sections(): AppSection[] {
  const surfaces: Concept[] = [
    { id: "sup-1", label: "Superficie del terreno", value: "0.38575", type: "text", valueFormat: "ha-a-ca" },
    { id: "sup-2", label: "", value: "", type: "text" },
  ];
  const filler: Concept[] = Array.from({ length: 6 }, (_, index) => ({ id: `dato-${index}`, label: `Dato inventado ${index + 1}`, value: `Valor inventado ${index + 1}` }));
  const left = table("tabla-izq", "Partidas", 6, true);
  const right = table("tabla-der", "Totales", 3);
  const blocks: Block[] = [
    { id: "superficies", title: "SUPERFICIES", sectionLabel: "", enabled: true, required: false, concepts: surfaces, apartados: [], tables: [], images: [], contentLayout: { version: 2, rows: conceptRows(surfaces) } },
    {
      id: "lado-a-lado", title: "TABLAS LADO A LADO", sectionLabel: "", enabled: true, required: false, concepts: filler, apartados: [], tables: [left, right], images: [],
      contentLayout: {
        version: 2,
        rows: [...conceptRows(filler), { id: "r-tablas", columns: [{ id: "k-izq", items: [{ type: "table", id: left.id }] }, { id: "k-der", items: [{ type: "table", id: right.id }] }] }],
      },
    },
  ];
  return [{ id: "terreno", label: "INFO TERRENO", title: "INFO TERRENO", sourceFile: "", enabled: true, required: false, blocks }];
}

async function openSeeded(name: string): Promise<{ page: Page; id: string }> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, name);
  const seeded = await call(actor, "PUT", `/api/avaluos/${id}/full`, { json: { sections: JSON.parse(JSON.stringify(buildSectionsPayload(sections()))) } });
  assert.equal(seeded.status, 200, describeCall("PUT full", seeded));
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 180_000 });
  await page.getByRole("tab", { name: /INFO TERRENO/ }).first().click({ timeout: 120_000 });
  await page.locator('[data-concept-id="sup-2"]').first().waitFor({ timeout: 60_000 });
  return { page, id };
}

const valueOf = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"] input:not([data-concept-title])`).first();
const titleOf = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"] [data-concept-title]`).first();

test("10.3 + 10.4: «¿Vincularlo?» shows a surface in hectares as it is shown, and «Vincular» takes it", { skip: SKIP, timeout: 400_000 }, async () => {
  const { page } = await openSeeded("Vincularlo en hectáreas E2E");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  assert.equal(await valueOf(page, "sup-1").inputValue(), "00-38-57.50 ha");
  const title = titleOf(page, "sup-2");
  await title.scrollIntoViewIfNeeded();
  await title.click();
  await page.keyboard.type("Superficie del terreno");
  await page.keyboard.press("Tab");
  const notice = page.locator("[data-sonner-toast]").filter({ hasText: "¿Vincularlo?" }).first();
  await notice.waitFor({ timeout: 15_000 });
  const text = await notice.innerText();
  // Once it has come in.
  await page.waitForTimeout(800);
  await shoot(page, "7-aviso-vincularlo-en-hectareas");
  assert.match(text, /Ahí dice «00-38-57\.50 ha»/);
  assert.doesNotMatch(text, /0\.38575/);
  await notice.getByRole("button", { name: "Vincular" }).click();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(500);
  assert.equal(await valueOf(page, "sup-2").inputValue(), "00-38-57.50 ha");
  await page.context().close();
});

/** The printed pages of the preview, without the page it measures on (number 0, out of sight). */
const PAGES = 'article[data-document-page]:not([data-document-page="0"])';

test("10.6 + 10.2: a table that starts on a new page beside another takes the two to the top of the next page", { skip: SKIP, timeout: 400_000 }, async () => {
  const { page, id } = await openSeeded("Salto de página lado a lado E2E");
  await page.waitForTimeout(3000);
  const preview = await page.context().newPage();
  await preview.setViewportSize({ width: 1512, height: 1500 });
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await preview.getByText("Partidas renglón 1", { exact: true }).first().waitFor({ timeout: 90_000 });
  await preview.waitForTimeout(2500);
  const where = await preview.locator(PAGES).evaluateAll((pages) => pages.map((element) => {
    const text = (element as HTMLElement).innerText;
    return { concept: text.includes("Valor inventado 6"), left: text.includes("Partidas renglón 6"), right: text.includes("Totales renglón 3") };
  }));
  const conceptPage = where.findIndex((entry) => entry.concept);
  const tablesPage = where.findIndex((entry) => entry.left);
  assert.ok(conceptPage >= 0 && tablesPage > conceptPage, `the tables after the concepts' page: ${JSON.stringify(where)}`);
  assert.ok(where[tablesPage].right, "the table beside it, on the same page");
  assert.ok(!where[conceptPage].left && !where[conceptPage].right, "nothing of the two tables before the break");
  const shown = preview.locator(PAGES).nth(tablesPage);
  await shown.scrollIntoViewIfNeeded();
  if (SHOTS) await shown.screenshot({ path: `${SHOTS}/8-tablas-lado-a-lado-en-nueva-pagina.png` });
  await page.context().close();
});
