/**
 * Álvaro's audios of 7 Dec 2026, in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): «=» in an amount in words and «Buscar valor»
 * keep the formula open, and every «=» after it keeps its bar (it opened and
 * closed at once); a new concept linked to the «Solicitante» of Datos shows
 * its datum. `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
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
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type Actor, type World } from "./support";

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

const block = (id: string, title: string, concepts: Concept[]): Block => ({ id, title, sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [], concepts });

/** A valuation with blocks of its own at the top of Datos (and, optionally, of the carátula). */
async function seed(actor: Actor, datos: Block, caratula?: Block) {
  const id = await createValuation(actor, "Editor 7 dic E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    if (caratula && section.id === "caratula") return { ...section, blocks: [...section.blocks, caratula] };
    if (getCanonicalSectionKey(section.id) !== "DATOS_GENERALES") return section;
    return { ...section, blocks: [datos, ...section.blocks] };
  });
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(sections) as never });
  return id;
}

async function openDatos(actor: Actor, id: string): Promise<Page> {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  await page.getByRole("tab", { name: /DATOS/ }).first().click();
  return page;
}

const row = (page: Page, conceptId: string) => page.locator(`[data-concept-id="${conceptId}"]`).first();
const valueField = (page: Page, conceptId: string) => row(page, conceptId).locator('input[placeholder="Dato"]').first();
const picker = (page: Page) => page.getByRole("dialog").filter({ hasText: "Buscar un valor del avalúo" });

test("«=» in an amount in words: «Buscar valor» stays open and the next «=» in any concept keeps its bar", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await seed(world.a.admin, block("e2e-formulas", "PRUEBA DE FÓRMULAS", [
    { id: "e2e-letra", label: "Monto en letra", value: "1500000", type: "text", valueFormat: "words", enabled: true },
    { id: "e2e-sup", label: "Superficie construida", value: "160", type: "number", enabled: true },
    { id: "e2e-otro", label: "Valor de prueba", value: "", type: "number", enabled: true },
  ]));
  const page = await openDatos(world.a.admin, id);
  await row(page, "e2e-letra").waitFor({ timeout: 60_000 });

  // The amount shows its words; entered, its figure, and «=» starts a formula.
  await row(page, "e2e-letra").locator("[data-value-in-words]").click();
  await valueField(page, "e2e-letra").waitFor();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("=");
  await page.locator("[data-formula-bar]").waitFor({ timeout: 10_000 });
  await page.getByRole("button", { name: "Buscar valor (número)" }).click();
  await page.waitForTimeout(800);
  await shoot(page, "dic07-1-despues-buscar-valor-desde-monto-en-letra");
  assert.equal(await picker(page).count(), 1, "the picker stays open");
  assert.equal(await page.locator("[data-formula-bar]").count(), 1, "and the formula with it");

  // A value is picked: its reference goes into the amount's formula.
  await picker(page).getByRole("button", { name: /Superficie construida/ }).click();
  await page.waitForTimeout(500);
  assert.equal(await picker(page).count(), 0);
  assert.match(await valueField(page, "e2e-letra").inputValue(), /^=.*Superficie construida/);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);

  // Now «=» in another concept: the bar stays, with nothing opening over it.
  await valueField(page, "e2e-otro").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("=");
  await page.waitForTimeout(1200);
  await shoot(page, "dic07-2-despues-igual-en-otro-concepto-se-queda");
  assert.equal(await page.locator("[data-formula-bar]").count(), 1, "the bar of the other concept stays");
  assert.equal(await picker(page).count(), 0, "no picker opens by itself");
  assert.equal(await valueField(page, "e2e-otro").inputValue(), "=");

  // And its «Buscar valor» opens and lets a value be chosen; also «Buscar texto» after closing it.
  await page.getByRole("button", { name: "Buscar valor (número)" }).click();
  await picker(page).waitFor({ timeout: 5_000 });
  await page.waitForTimeout(500);
  await shoot(page, "dic07-3-despues-buscar-valor-en-otro-concepto");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  assert.equal(await page.locator("[data-formula-bar]").count(), 1, "closing the picker leaves the formula open");
  await page.getByRole("button", { name: "Buscar texto" }).click();
  await page.getByRole("dialog").filter({ hasText: "Buscar un texto del avalúo" }).waitFor({ timeout: 5_000 });
  await page.keyboard.press("Escape");
  await page.context().close();
});

test("a new concept linked to the «Solicitante» of Datos shows its datum, also after saving", { skip: SKIP, timeout: 300_000 }, async () => {
  // As the template leaves them: concepts without a type.
  const id = await seed(
    world.a.admin,
    block("e2e-antecedentes", "ANTECEDENTES", [
      { id: "e2e-solicitante", label: "Solicitante", value: "Lourdes Inventada Gómez", enabled: true },
      { id: "e2e-propietario", label: "Propietario", value: "Luis Inventado Ruiz", enabled: true },
    ]),
    block("caratula-block-2-datos-del-solicitante", "DATOS DEL SOLICITANTE", [
      { id: "caratula-block-2-datos-del-solicitante-concept-1", label: "Propietario", value: "Luis Inventado Ruiz", enabled: true },
      { id: "caratula-block-2-datos-del-solicitante-concept-2", label: "Solicitante", value: "Lourdes Inventada Gómez", enabled: true },
    ]),
  );
  const page = await openDatos(world.a.admin, id);
  await row(page, "e2e-solicitante").waitFor({ timeout: 60_000 });
  const before = await page.locator("[data-concept-id]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-concept-id")));

  // «Agregar» › «Concepto» › «Fecha» (any type that is not a text), titled «Solicitante».
  const block1 = page.locator("[data-concept-id='e2e-solicitante']").locator("xpath=ancestor::*[.//button[normalize-space()='Agregar']][1]");
  await block1.getByRole("button", { name: "Agregar" }).first().click();
  await page.getByText("Concepto", { exact: true }).first().click();
  await page.locator("[data-slot=popover-content]").getByText("Fecha", { exact: true }).first().click();
  await page.waitForTimeout(800);
  const added = (await page.locator("[data-concept-id]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-concept-id")))).find((conceptId) => conceptId && !before.includes(conceptId));
  assert.ok(added, "a new concept");
  await row(page, added).locator("[data-concept-title]").fill("Solicitante");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(800);

  // ⋮ › «Vincular con…» › the «Solicitante» of Datos.
  await row(page, added).getByRole("button", { name: "Opciones del concepto" }).first().click();
  await page.getByRole("button", { name: "Vincular con…" }).click();
  const dialog = page.locator("[data-link-concept-dialog]");
  await dialog.locator('[data-link-candidate="e2e-solicitante"]').getByRole("button", { name: "Vincular dato" }).click();
  await page.waitForTimeout(1000);
  await row(page, added).scrollIntoViewIfNeeded();
  await shoot(page, "dic07-4-despues-concepto-nuevo-vinculado-muestra-el-dato");
  const shown = async () => row(page, added).locator("input, textarea").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
  assert.ok((await shown()).includes("Lourdes Inventada Gómez"), `the new concept shows the datum: ${JSON.stringify(await shown())}`);
  assert.ok(await row(page, added).getByRole("button", { name: /Vínculo parcial/ }).count(), "and says it is linked");

  // Saved and opened again, it still shows it.
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForFunction(() => !document.querySelector("[data-save-state='dirty'], [data-save-state='saving']"), undefined, { timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(2_500);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  await page.getByRole("tab", { name: /DATOS/ }).first().click();
  await row(page, added).waitFor({ timeout: 60_000 });
  assert.ok((await shown()).includes("Lourdes Inventada Gómez"), "after saving too");
  await page.context().close();
});
