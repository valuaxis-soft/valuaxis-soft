/**
 * QA of the week-10 calculation (videos 10.2 and 10.3), in a browser
 * (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): the cost
 * approach of land only with its installations in INFO TERRENO, a row added
 * with the table's own «Agregar fila» counted in the calculation, the
 * structure of a calculation never configured, the two methods of the income
 * approach and the market buttons that agree with the switch.
 * E2E_SHOTS: a folder for the screenshots. Invented data.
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
import { BASE_URL, call, createValuation, createWorld, prisma, waitForServer, type Actor, type World } from "./support";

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

async function openSection(actor: Actor, id: string, tab: RegExp): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: tab }).or(page.getByRole("button", { name: "Continuar aquí" })).first().waitFor({ timeout: 180_000 });
  const here = page.getByRole("button", { name: "Continuar aquí" });
  if (await here.isVisible().catch(() => false)) await here.click();
  await page.getByRole("tab", { name: tab }).first().click({ timeout: 180_000 });
  await page.waitForTimeout(5_000);
  return page;
}

const asUser = (actor: Actor) => ({ id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" }) as never;

/** A land valuation as in video 10.2: no INF. CONSTRUCCIÓN, its installations in a table of INFO TERRENO. */
async function landValuation(actor: Actor): Promise<string> {
  const id = await createValuation(actor, "Terreno con obras complementarias E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const headers = ["#", "Tipo", "Descripción", "Unidad", "Cant.", "Edad", "VUT", "VUR", "Conservación", "Mantenimiento"];
  const table = {
    version: 2,
    id: "tbl-ie-terreno-e2e",
    title: "Tabla configurable",
    enabled: true,
    columns: headers.map((name, index) => ({ id: `c${index}`, name })),
    rows: [["1", "O.C.", "Barda perimetral de block", "ml", "40", "8", "40", "32", "Bueno", "Bueno"]]
      .map((values, row) => ({ id: `r${row}`, cells: Object.fromEntries(values.map((value, index) => [`c${index}`, { kind: "value", value }])) })),
  } as unknown as TableContent;
  const sections = initialSectionsFor(detail)
    // «Eliminar sección»: deleted, kept aside to restore, as in video 10.2.
    .map((section): AppSection => (getCanonicalSectionKey(section.id) === "CONSTRUCCION" ? { ...section, removed: true } : section))
    .map((section): AppSection => (getCanonicalSectionKey(section.id) !== "TERRENO" ? section : {
      ...section,
      blocks: [...section.blocks, {
        id: "terreno-obras-e2e",
        title: "IV. OBRAS",
        sectionLabel: "",
        enabled: true,
        required: false,
        concepts: [],
        tables: [],
        images: [],
        apartados: [{ id: "terreno-obras-e2e-1", title: "IV.1 INSTALACIONES ESPECIALES, ELEMENTOS ACCESORIOS Y OBRAS COMPLEMENTARIAS", enabled: true, concepts: [], images: [], tables: [table] }],
      }],
    }));
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: asUser(actor), sections: buildSectionsPayload(sections) as never });
  return id;
}

test("10.2/10.3: costos de solo terreno toman las obras de INFO TERRENO, el botón dice «Agregar apartado…» y «Agregar fila» cuenta en el cálculo", { skip: SKIP, timeout: 500_000 }, async () => {
  const actor = world.a.valuador;
  const id = await landValuation(actor);
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  const installations = page.locator('[data-table-editor$="instalaciones-partidas"]').first();
  await installations.waitFor({ timeout: 90_000 });
  // Linked on its own with the table of INFO TERRENO: its row is in the calculation.
  await page.waitForFunction(() => [...document.querySelectorAll('[data-table-editor$="instalaciones-partidas"]')].some((table) =>
    (table.textContent ?? "").includes("Barda perimetral") || [...table.querySelectorAll("input, textarea")].some((input) => (input as HTMLInputElement).value.includes("Barda perimetral"))), null, { timeout: 60_000 })
    .catch(async (error) => {
      if (process.env.E2E_DEBUG) {
        await installations.scrollIntoViewIfNeeded();
        await page.screenshot({ path: process.env.E2E_DEBUG });
      }
      throw error;
    });
  await page.getByRole("button", { name: "Agregar apartado de instalaciones especiales, elementos accesorios y obras complementarias" }).first().waitFor({ timeout: 30_000 });
  await installations.scrollIntoViewIfNeeded();
  await shoot(page, "costos-solo-terreno-instalaciones-despues");

  const rowsBefore = await installations.locator('td[data-grid-col="0"]').count();
  await installations.getByRole("button", { name: "Agregar fila" }).click();
  await page.waitForFunction(([count]) => document.querySelectorAll('[data-table-editor$="instalaciones-partidas"] td[data-grid-col="0"]').length > count, [rowsBefore] as const, { timeout: 30_000 });
  // The row is the calculation's: saved with the costs, with its reference.
  await page.waitForFunction(async (valuation) => {
    const response = await fetch(`/api/avaluos/${valuation}/costos`);
    const body = await response.json() as { data?: { installations?: unknown[] }; installations?: unknown[] };
    return ((body.data ?? body).installations ?? []).length >= 2;
  }, id, { timeout: 60_000, polling: 1_000 });
  await installations.scrollIntoViewIfNeeded();
  await shoot(installations, "costos-fila-agregada-cuenta-despues");
  await page.context().close();
});

test("1: un enfoque de costos nunca configurado muestra sus tablas en el editor, sin «Aún no se imprime»", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Estructura de costos E2E");
  const page = await openSection(actor, id, /ENF\. COSTOS/);
  await page.locator('[data-table-editor$="tabla-terreno"]').first().waitFor({ timeout: 90_000 });
  await page.locator('[data-table-editor$="instalaciones-partidas"]').first().waitFor({ timeout: 30_000 });
  assert.equal(await page.getByText("Aún no se imprime").count(), 0);
  await shoot(page, "costos-sin-configurar-estructura-despues");
  await page.context().close();
});

test("10.2: ingresos ofrece Bravo Armejo y «Construye tu propia tasa», con bloques de inicio editables", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Tasa propia E2E");
  const page = await openSection(actor, id, /ENF\. INGRESOS/);
  const select = page.locator("#income-method");
  await select.waitFor({ timeout: 90_000 });
  const options = await select.locator("option").evaluateAll((items) => items.map((item) => [(item as HTMLOptionElement).textContent, (item as HTMLOptionElement).disabled]));
  assert.deepEqual(options, [["Cálculo de tasa por Bravo Armejo", false], ["Construye tu propia tasa", false]]);
  await select.selectOption("propia");
  await page.locator("[data-income-own-rate]").waitFor({ timeout: 30_000 });
  // Its starting blocks are ordinary tables of the editor.
  await page.locator(`[data-table-editor="ingresos-tasa-propia-tasa"]`).first().waitFor({ timeout: 60_000 });
  await shoot(page, "ingresos-tasa-propia-despues");
  const saved = await call(actor, "GET", `/api/avaluos/${id}/ingresos`);
  assert.equal((saved.data as { method: string }).method, "propia");
  await page.context().close();
});

test("10.3: un mercado no agregado tiene «Agregar…» y su interruptor apagado; «Quitar este mercado» se ve deshabilitado si es el único", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Botones de mercado E2E");
  const page = await openSection(actor, id, /ENF\. MERCADO VENTA/);
  const add = page.getByRole("button", { name: /^Agregar mercado de venta de / }).first();
  await add.waitFor({ timeout: 90_000 });
  assert.equal(await add.isEnabled(), true);
  const remove = page.locator("[data-remove-market]").first();
  await remove.waitFor({ timeout: 30_000 });
  assert.equal(await remove.isDisabled(), true, "the only market cannot be removed");
  await shoot(page, "mercado-botones-despues");
  // Added, the other one can be removed and the button of the added one is gone.
  const label = (await add.textContent())?.trim() ?? "";
  await add.click();
  await page.getByRole("button", { name: label }).waitFor({ state: "detached", timeout: 30_000 });
  await page.waitForFunction(() => [...document.querySelectorAll("[data-remove-market]")].some((button) => !(button as HTMLButtonElement).disabled), null, { timeout: 30_000 });
  await shoot(page, "mercado-agregado-despues");
  await page.context().close();
});
