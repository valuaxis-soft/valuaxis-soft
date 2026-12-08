/**
 * Several rows deleted at once in a table of the calculation (video 10.2,
 * 01:35: «solo me elimina una… tengo que hacerla uno por uno»), in a browser
 * (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): in Costos, four
 * installations selected by their row numbers go with «Eliminar filas (4)»,
 * asked first; «Deshacer» brings them back; two go at once, without asking,
 * with a notice that offers «Deshacer». E2E_SHOTS: a folder for the
 * screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const origin = BASE_URL.replace("127.0.0.1", "localhost");
const TABLE = '[data-table-editor$="instalaciones-partidas"]';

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

const asUser = (actor: Actor) => ({ id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" }) as never;

/** A land valuation with five installations in a table of INFO TERRENO, which the cost approach links on its own. */
async function landWithInstallations(actor: Actor): Promise<string> {
  const id = await createValuation(actor, "Filas del cálculo E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const headers = ["#", "Tipo", "Descripción", "Unidad", "Cant.", "Edad", "VUT", "VUR", "Conservación", "Mantenimiento"];
  const works = ["Barda perimetral de block", "Malla ciclónica", "Pozo profundo", "Cisterna", "Portón de herrería"];
  const table = {
    version: 2,
    id: "tbl-ie-filas-e2e",
    title: "Tabla configurable",
    enabled: true,
    columns: headers.map((name, index) => ({ id: `c${index}`, name })),
    rows: works.map((work, row) => [String(row + 1), "O.C.", work, "pza", "1", "8", "40", "32", "Bueno", "Bueno"])
      .map((values, row) => ({ id: `r${row}`, cells: Object.fromEntries(values.map((value, index) => [`c${index}`, { kind: "value", value }])) })),
  } as unknown as TableContent;
  const sections = initialSectionsFor(detail)
    .map((section): AppSection => (getCanonicalSectionKey(section.id) === "CONSTRUCCION" ? { ...section, removed: true } : section))
    .map((section): AppSection => (getCanonicalSectionKey(section.id) !== "TERRENO" ? section : {
      ...section,
      blocks: [...section.blocks, {
        id: "terreno-obras-filas-e2e",
        title: "IV. OBRAS",
        sectionLabel: "",
        enabled: true,
        required: false,
        concepts: [],
        tables: [],
        images: [],
        apartados: [{ id: "terreno-obras-filas-e2e-1", title: "IV.1 INSTALACIONES ESPECIALES, ELEMENTOS ACCESORIOS Y OBRAS COMPLEMENTARIAS", enabled: true, concepts: [], images: [], tables: [table] }],
      }],
    }));
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: asUser(actor), sections: buildSectionsPayload(sections) as never });
  return id;
}

async function openCosts(actor: Actor, id: string): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  const tab = page.getByRole("tab", { name: /ENF\. COSTOS/ });
  await tab.or(page.getByRole("button", { name: "Continuar aquí" })).first().waitFor({ timeout: 180_000 });
  const here = page.getByRole("button", { name: "Continuar aquí" });
  if (await here.isVisible().catch(() => false)) await here.click();
  await tab.first().click({ timeout: 180_000 });
  return page;
}

/** The installations the cost approach has saved. */
const savedInstallations = (page: Page, id: string) => page.evaluate(async (valuation) => {
  const response = await fetch(`/api/avaluos/${valuation}/costos`);
  const body = await response.json() as { data?: { installations?: Array<{ description: string }> }; installations?: Array<{ description: string }> };
  return ((body.data ?? body).installations ?? []).map((row) => row.description);
}, id);

const waitForSaved = (page: Page, id: string, count: number) => page.waitForFunction(async ([valuation, expected]) => {
  const response = await fetch(`/api/avaluos/${valuation}/costos`);
  const body = await response.json() as { data?: { installations?: unknown[] }; installations?: unknown[] };
  return ((body.data ?? body).installations ?? []).length === expected;
}, [id, count] as const, { timeout: 60_000, polling: 1_000 });

/** Selects the rows `from`…`to` by their numbers and opens the right click of the first one's description. */
async function selectRows(page: Page, table: Locator, from: number, to: number) {
  await table.locator(`[data-row-number="${from}"]`).click();
  await table.locator(`[data-row-number="${to}"]`).click({ modifiers: ["Shift"] });
  await table.locator(`td[data-grid-row="${from - 1}"][data-grid-col="2"]`).click({ button: "right" });
}

test("10.2: varias filas de una tabla del cálculo se eliminan a la vez: más de tres piden confirmación, hasta tres no, y «Deshacer» las regresa", { skip: SKIP, timeout: 500_000 }, async () => {
  const actor = world.a.valuador;
  const id = await landWithInstallations(actor);
  const page = await openCosts(actor, id);
  const table = page.locator(TABLE).first();
  await table.waitFor({ timeout: 90_000 });
  await waitForSaved(page, id, 5);
  await table.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1_500);

  // Rows 2 to 5: «Eliminar filas (4)», asked first.
  await selectRows(page, table, 2, 5);
  const four = page.getByRole("menuitem", { name: "Eliminar filas (4)" });
  await four.waitFor({ timeout: 15_000 });
  await page.waitForTimeout(400);
  await shoot(page, "calculo-eliminar-filas-menu");
  await four.click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByText("¿Eliminar 4 filas?").waitFor({ timeout: 15_000 });
  await dialog.getByText(/Se quitan del cálculo/).waitFor({ timeout: 5_000 });
  await page.waitForTimeout(600);
  await shoot(page, "calculo-eliminar-filas-confirmacion");
  await dialog.getByRole("button", { name: "Eliminar filas" }).click();
  // All four leave the calculation, not only the first of them.
  await waitForSaved(page, id, 1);
  assert.deepEqual(await savedInstallations(page, id), ["Barda perimetral de block"]);
  // The cost approach says it, with «Deshacer»: they come back in their places.
  const notice = page.locator("[data-sonner-toast]").filter({ hasText: "Se quitaron 4 instalaciones del cálculo" });
  await notice.waitFor({ timeout: 15_000 });
  await shoot(page, "calculo-eliminar-filas-aviso-deshacer");
  await notice.getByRole("button", { name: "Deshacer" }).click();
  await waitForSaved(page, id, 5);
  assert.deepEqual(await savedInstallations(page, id), ["Barda perimetral de block", "Malla ciclónica", "Pozo profundo", "Cisterna", "Portón de herrería"]);

  // Two rows: they go at once, without asking.
  await page.waitForTimeout(1_500);
  await table.scrollIntoViewIfNeeded();
  await selectRows(page, table, 2, 3);
  await page.getByRole("menuitem", { name: "Eliminar filas (2)" }).click();
  await waitForSaved(page, id, 3);
  assert.equal(await page.getByRole("alertdialog").count(), 0, "no dialog for two rows");
  assert.deepEqual(await savedInstallations(page, id), ["Barda perimetral de block", "Cisterna", "Portón de herrería"]);
  await page.locator("[data-sonner-toast]").filter({ hasText: "Se quitaron 2 instalaciones del cálculo" }).waitFor({ timeout: 15_000 });
  await table.scrollIntoViewIfNeeded();
  await shoot(page, "calculo-eliminar-dos-filas-sin-preguntar");
  await page.context().close();
});
