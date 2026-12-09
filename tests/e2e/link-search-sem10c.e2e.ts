/**
 * Video 10.4 (02:25–06:35), in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): «Buscar un valor del avalúo (número)» lists a
 * surface written as a text with its unit («250.00 m²»), of Info terreno and
 * of the carátula, and «sup const» finds it; a concept deleted, brought back
 * with «Deshacer» and deleted again with «Rehacer» leaves and comes back in
 * the two searches at once («Usar concepto existente» and the formula's);
 * and «Vincular con…» takes the datum of the concept chosen.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Block, Concept } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const PREFIX = process.env.E2E_SHOT_PREFIX ?? "despues";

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
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${PREFIX}-${name}.png` });
};

const block = (id: string, title: string, concepts: Concept[]): Block => ({ id, title, sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [], concepts });
const text = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, type: "text", enabled: true, ...extra });

/** Info terreno as Álvaro had it: the surfaces written with their unit in concepts of type Texto. */
async function seed() {
  const actor = world.a.admin;
  const id = await createValuation(actor, "Buscar y vincular E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const terreno = block("e2e-terreno", "CONFIGURACIÓN Y TOPOGRAFÍA", [
    text("e2e-fondo", "Fondo del terreno (m)", "20.00 m", { valueFormat: "m" }),
    text("e2e-frente", "Frente del terreno (m)", "15.00 m", { valueFormat: "m" }),
    { id: "e2e-sup-t", label: "Superficie total de Terreno (m²)", value: "3857.5", type: "number", valueFormat: "m2", enabled: true },
    text("e2e-sup-c", "Sup. total de Construcción (m²)", "250.00 m²", { valueFormat: "m" }),
    { id: "e2e-formula", label: "Valor de prueba", value: "", type: "number", enabled: true },
    text("e2e-libre", "Frente que se vincula", ""),
  ]);
  const caratula = block("e2e-caracteristicas", "CARACTERÍSTICAS", [
    text("e2e-car-sup-c", "Superficie total de construcción", "250.00 m²"),
    { id: "e2e-factor", label: "Factor de ubicación", value: "Reconoce las diferencias de ubicación en la manzana: 1, 2, 3 o 4 frentes o sin frente.", type: "longText", enabled: true },
  ]);
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    if (section.id === "caratula") return { ...section, blocks: [...section.blocks, caratula] };
    if (getCanonicalSectionKey(section.id) !== "DATOS_GENERALES") return section;
    return { ...section, blocks: [terreno, ...section.blocks] };
  });
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(sections) as never });
  return id;
}

async function openDatos(id: string): Promise<Page> {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.admin.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 180_000 });
  await page.getByRole("tab", { name: /DATOS/ }).first().click();
  return page;
}

const row = (page: Page, conceptId: string) => page.locator(`[data-concept-id="${conceptId}"]`).first();
const valueField = (page: Page, conceptId: string) => row(page, conceptId).locator('input[placeholder="Dato"]').first();
const picker = (page: Page) => page.getByRole("dialog").filter({ hasText: "Buscar un valor del avalúo" });

/** The names «Buscar valor (número)» lists for `query`, from the formula of «Valor de prueba». */
async function formulaSearch(page: Page, query: string): Promise<string[]> {
  if (!(await page.locator("[data-formula-bar]").count())) {
    await valueField(page, "e2e-formula").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("=");
    await page.locator("[data-formula-bar]").waitFor({ timeout: 10_000 });
  }
  if (!(await picker(page).count())) await page.getByRole("button", { name: "Buscar valor (número)" }).click();
  await picker(page).waitFor({ timeout: 10_000 });
  await picker(page).getByPlaceholder("Buscar por nombre, sección o bloque").fill(query);
  await page.waitForTimeout(400);
  return picker(page).locator("section button span.truncate:first-child").allInnerTexts();
}

/** The titles «Usar concepto existente» of the block lists for `query`. */
async function existingSearch(page: Page, query: string): Promise<string[]> {
  const popover = page.locator("[data-concept-creation]");
  if (!(await popover.count())) {
    // «Agregar» of the first block of Datos: the one of the surfaces.
    await page.locator('[data-structural-action="add"]').first().click();
    await page.getByRole("button", { name: "Concepto", exact: true }).first().click();
  }
  await popover.waitFor({ timeout: 10_000 });
  await popover.getByRole("textbox", { name: "Buscar concepto existente" }).fill(query);
  await page.waitForTimeout(400);
  return popover.locator("[data-existing-concept] > div:first-child > span.font-medium").allInnerTexts();
}

test("10.4: the searches list every number of the valuation and only the concepts that exist", { skip: SKIP, timeout: 600_000 }, async () => {
  const id = await seed();
  const page = await openDatos(id);
  await row(page, "e2e-formula").waitFor({ timeout: 120_000 });

  // 1. «sup const» finds the surface written «250.00 m²», of Info terreno and of the carátula; «tot» lists the three totals.
  const supConst = await formulaSearch(page, "sup const");
  await shoot(page, "1-buscar-valor-sup-const");
  assert.ok(supConst.includes("Sup. total de Construcción (m²)"), `Info terreno: ${supConst.join(" | ")}`);
  assert.ok(supConst.includes("Superficie total de construcción"), `carátula: ${supConst.join(" | ")}`);
  const tot = await formulaSearch(page, "tot");
  for (const name of ["Superficie total de Terreno (m²)", "Sup. total de Construcción (m²)", "Superficie total de construcción"]) assert.ok(tot.includes(name), `${name}: ${tot.join(" | ")}`);
  // Chosen, its reference goes into the formula and the formula reads 250.
  await picker(page).getByRole("button", { name: /Sup\. total de Construcción/ }).click();
  assert.equal(await valueField(page, "e2e-formula").inputValue(), "=[Sup. total de Construcción (m²)]");
  await page.locator("[data-formula-bar]").getByRole("button", { name: "Aplicar" }).click();
  await page.waitForTimeout(800);
  await row(page, "e2e-libre").click();
  await page.waitForTimeout(500);
  assert.match(await valueField(page, "e2e-formula").inputValue(), /^250(\.0+)?$/, "the formula reads 250");

  // 2. «Fondo del terreno (m)» deleted: neither search offers it; «Deshacer» brings it back to both and «Rehacer» takes it away again.
  const formulaListed = async (query: string, shot?: string) => {
    const names = await formulaSearch(page, query);
    if (shot) await shoot(page, shot);
    await page.keyboard.press("Escape");
    await page.locator("[data-formula-bar]").getByRole("button", { name: "Cancelar" }).click().catch(() => {});
    return names.filter((name) => /fondo/i.test(name));
  };
  const existingListed = async (query: string, shot?: string) => {
    const names = await existingSearch(page, query);
    if (shot) await shoot(page, shot);
    await page.keyboard.press("Escape");
    await page.locator("[data-concept-creation]").waitFor({ state: "detached", timeout: 5_000 }).catch(() => {});
    return names.filter((name) => /fondo/i.test(name));
  };
  const both = async (shot: string) => ({ existing: await existingListed("fondo", `${shot}-usar-concepto-existente`), formula: await formulaListed("fondo", `${shot}-buscar-valor`) });
  assert.deepEqual(await both("2a-fondo-existe"), { existing: ["Fondo del terreno (m)"], formula: ["Fondo del terreno (m)"] });
  await row(page, "e2e-fondo").getByRole("button", { name: "Opciones del concepto" }).first().click();
  await page.getByRole("button", { name: "Eliminar concepto" }).click();
  await row(page, "e2e-fondo").waitFor({ state: "detached", timeout: 10_000 });
  assert.deepEqual(await both("2b-fondo-eliminado"), { existing: [], formula: [] }, "a deleted concept is offered by no search");
  await page.getByRole("button", { name: "Deshacer en el avalúo" }).click();
  await row(page, "e2e-fondo").waitFor({ timeout: 10_000 });
  assert.deepEqual(await both("2c-fondo-con-deshacer"), { existing: ["Fondo del terreno (m)"], formula: ["Fondo del terreno (m)"] }, "«Deshacer» brings it back to both");
  await page.getByRole("button", { name: "Rehacer en el avalúo" }).click();
  await row(page, "e2e-fondo").waitFor({ state: "detached", timeout: 10_000 });
  assert.deepEqual(await both("2d-fondo-con-rehacer"), { existing: [], formula: [] }, "«Rehacer» takes it away again");

  // 3. «frente»: the concepts called so come first, before the definition that only says the word.
  const frente = await existingSearch(page, "frente");
  await shoot(page, "3-usar-concepto-existente-frente");
  await page.keyboard.press("Escape");
  assert.equal(frente[0], "Frente del terreno (m)", frente.join(" | "));
  assert.ok(frente.includes("Factor de ubicación"), "the definition is still offered, after");

  // 4. «Vincular con…» of an empty concept: «frente» lists «Frente del terreno (m)» first and takes its datum, 15.00 m.
  await row(page, "e2e-libre").getByRole("button", { name: "Opciones del concepto" }).first().click();
  await page.getByRole("button", { name: "Vincular con…" }).click();
  const dialog = page.locator("[data-link-concept-dialog]");
  await dialog.getByRole("textbox", { name: "Buscar concepto para vincular" }).fill("frente");
  await page.waitForTimeout(400);
  const candidates = await dialog.locator("[data-link-candidate]").evaluateAll((items) => items.map((item) => item.getAttribute("data-link-candidate")));
  await shoot(page, "4-vincular-con-frente");
  assert.equal(candidates[0], "e2e-frente", candidates.join(" | "));
  assert.ok(!candidates.includes("e2e-fondo"));
  await dialog.locator('[data-link-candidate="e2e-frente"]').getByRole("button", { name: "Vincular dato" }).click();
  await page.waitForTimeout(600);
  assert.equal(await valueField(page, "e2e-libre").inputValue(), "15.00 m", "the datum of the concept chosen");
  await page.context().close();
});
