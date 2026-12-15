/**
 * Álvaro, 15 Dec 2026, in a browser (E2E_BROWSER or CHROMIUM_PATH; without
 * one it is skipped): a title of a section, block or subbloque and a name of
 * a box of values that values intangibles goes back to what it was, with the
 * notice; «Marca y modelo», «Valor del terreno» and a free text that mentions
 * a trademark are kept, and the document saves. E2E_SHOTS: a folder for the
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
import type { AppSection, Block, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { INTANGIBLE_REFUSAL_MESSAGE } from "../../src/features/valuations/services/intangible-labels";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const origin = BASE_URL.replace("127.0.0.1", "localhost");
const SECTION_ID = "seccion-e2e-equipo";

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

const boxes: TableContent = {
  id: "e2e-recuadros", title: "Recuadro de valores", version: 2, enabled: true,
  columns: [{ id: "e2e-recuadros-c", name: "Concepto" }], rows: [],
  schema: {
    zones: [], hideCaption: true, boxesOnly: true,
    ownBoxes: {
      boxLabels: { "recuadro-1.caption": "VALORES" },
      boxes: { own: [{ id: "recuadro-1" }] },
      boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: "Valor físico", value: "$100,000.00" }] } },
    },
  },
} as unknown as TableContent;

const block: Block = {
  id: "e2e-bloque", title: "DATOS DEL EQUIPO", sectionLabel: "", enabled: true, required: false, startOnNewPage: false, images: [],
  concepts: [{ id: "e2e-observaciones", label: "Observaciones", value: "", type: "text", enabled: true }],
  tables: [boxes],
  apartados: [{ id: "e2e-apartado", title: "CARACTERÍSTICAS", enabled: true, startOnNewPage: false, concepts: [], images: [], tables: [] }],
} as unknown as Block;

async function valuation(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Candado de intangibles E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const own: AppSection = {
    id: SECTION_ID, label: "", title: "DESCRIPCIÓN DEL EQUIPO", sourceFile: "", enabled: true, required: false, custom: true, titleEdited: true, documentRole: "chapter", blocks: [block],
  } as AppSection;
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload([...initialSectionsFor(detail), own]) as never,
  });
  return id;
}

async function open(id: string): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await page.locator(`[data-section-tab="${SECTION_ID}"] [role=tab]`).click({ timeout: 120_000 });
    await page.waitForTimeout(1000);
    if (await page.locator("[data-boxes-table]").count()) break;
  }
  await page.locator("[data-boxes-table]").first().waitFor({ timeout: 60_000 });
  return page;
}

const notice = (page: Page) => page.locator("[data-sonner-toast]").filter({ hasText: INTANGIBLE_REFUSAL_MESSAGE });
/** The notice shows, and goes before the next case starts. */
async function refusedWith(page: Page, name: string) {
  await notice(page).first().waitFor({ timeout: 10_000 });
  // Once it has slid in.
  await page.waitForTimeout(700);
  await shoot(page, name);
  await page.mouse.move(5, 5);
  await notice(page).first().waitFor({ state: "detached", timeout: 30_000 });
}

async function renameSection(page: Page, sectionId: string, title: string) {
  const tab = page.locator(`[data-section-tab="${sectionId}"]`);
  await tab.getByRole("button", { name: /^Renombrar sección/ }).click();
  const field = tab.getByRole("textbox", { name: "Título de la sección" });
  await field.fill(title);
  await field.press("Enter");
}

const savedTitles = async (id: string) => {
  const { IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
  const sections = await prisma.seccionDocumento.findMany({
    where: { IdVersionAvaluo: IdVersionTrabajo!, SClave: { startsWith: "seccion-" } },
    select: { SNombre: true, JConfiguracion: true },
    orderBy: { IOrden: "asc" },
  });
  return sections.map((section) => ({ title: section.SNombre, text: JSON.stringify(section.JConfiguracion) }));
};

test("titles and boxes of values refuse to value intangibles, keep ordinary headings, and the document saves", { skip: SKIP, timeout: 600_000 }, async () => {
  const id = await valuation();
  const page = await open(id);
  const blockCard = page.locator("[data-block-surface]").filter({ has: page.locator("[data-boxes-table]") });
  const blockTitle = blockCard.locator("[data-block-title-band]").getByRole("textbox", { name: "Título de la sección" });

  // 1. Renaming a section to «Valor de la marca»: the tab keeps its name.
  await renameSection(page, SECTION_ID, "Valor de la marca");
  await refusedWith(page, "01-seccion-valor-de-la-marca-rechazado");
  await page.locator(`[data-section-tab="${SECTION_ID}"] [role=tab]`).filter({ hasText: "DESCRIPCIÓN DEL EQUIPO" }).waitFor();

  // 2. A section of his own named «Negocio en marcha»: it stays «NUEVA SECCIÓN».
  await page.getByRole("button", { name: "Sección", exact: true }).click();
  await page.locator("[data-add-section-menu]").getByText("Capítulo", { exact: true }).click();
  const added = page.locator('[data-section-tab^="seccion-"]').filter({ hasText: "NUEVA SECCIÓN" });
  await added.waitFor({ timeout: 10_000 });
  const addedId = (await added.getAttribute("data-section-tab"))!;
  await renameSection(page, addedId, "Negocio en marcha");
  await refusedWith(page, "02-seccion-nueva-negocio-en-marcha-rechazado");
  await page.locator(`[data-section-tab="${addedId}"] [role=tab]`).filter({ hasText: "NUEVA SECCIÓN" }).waitFor();
  // A name of tangible goods is kept.
  await renameSection(page, addedId, "Equipo de cómputo y software");
  await page.locator(`[data-section-tab="${addedId}"] [role=tab]`).filter({ hasText: /EQUIPO DE CÓMPUTO Y SOFTWARE/i }).waitFor();

  // 3. A block titled «Marca y modelo» is kept; «Valor de la marca» is said under the field and goes back on leaving it.
  await page.locator(`[data-section-tab="${SECTION_ID}"] [role=tab]`).click();
  await blockCard.waitFor();
  await blockTitle.fill("Marca y modelo");
  assert.equal(await blockTitle.inputValue(), "MARCA Y MODELO");
  await blockTitle.blur();
  assert.equal(await notice(page).count(), 0, "«Marca y modelo» raises no notice");
  await shoot(page, "03-bloque-marca-y-modelo-aceptado");
  await blockTitle.fill("Valor de la marca");
  assert.equal(await blockTitle.getAttribute("aria-invalid"), "true");
  await blockTitle.blur();
  await refusedWith(page, "04-bloque-valor-de-la-marca-rechazado");
  assert.equal(await blockTitle.inputValue(), "MARCA Y MODELO");

  // The subbloque too.
  const partTitle = page.locator('[data-apartado-surface="e2e-apartado"]').getByRole("textbox", { name: "Título del apartado" });
  await partTitle.fill("Crédito mercantil");
  await partTitle.blur();
  await refusedWith(page, "05-subbloque-credito-mercantil-rechazado");
  assert.equal(await partTitle.inputValue(), "CARACTERÍSTICAS");
  await partTitle.fill("Marca del equipo");
  await partTitle.blur();
  assert.equal(await partTitle.inputValue(), "MARCA DEL EQUIPO");

  // 4. A box of values: «Valor de intangibles» is refused, in its title and in a row; «Valor del terreno» is kept.
  const group = page.locator('[data-boxes-table="e2e-recuadros"]');
  const boxTitle = group.locator('[data-box-title="recuadro-1"] textarea');
  await boxTitle.fill("Valor de intangibles");
  await boxTitle.press("Enter");
  await refusedWith(page, "06-recuadro-titulo-valor-de-intangibles-rechazado");
  assert.equal(await boxTitle.inputValue(), "VALORES");
  const rowName = group.locator('[data-box-row="recuadro-1.propio-1"] textarea').first();
  await rowName.fill("Valor de intangibles");
  await rowName.press("Enter");
  await refusedWith(page, "07-recuadro-renglon-valor-de-intangibles-rechazado");
  assert.equal(await rowName.inputValue(), "Valor físico");
  await rowName.fill("Valor del terreno");
  await rowName.press("Enter");
  await page.waitForTimeout(300);
  assert.equal(await rowName.inputValue(), "Valor del terreno");
  assert.equal(await notice(page).count(), 0, "«Valor del terreno» raises no notice");
  await shoot(page, "08-recuadro-valor-del-terreno-aceptado");

  // 5. A free text may mention a trademark and intangibles.
  const text = "la marca del equipo y los intangibles de la empresa";
  const value = page.locator('[data-concept-id="e2e-observaciones"]').locator("input, textarea").last();
  await value.fill(text);
  await value.blur();
  await page.waitForTimeout(300);
  assert.equal(await notice(page).count(), 0, "a free text raises no notice");
  await shoot(page, "09-texto-libre-aceptado");

  // What was kept is saved, and nothing of what was refused.
  let saved = await savedTitles(id);
  for (let attempt = 0; attempt < 40 && !saved.some((section) => section.text.includes(text)); attempt += 1) {
    await page.waitForTimeout(1000);
    saved = await savedTitles(id);
  }
  const own = saved.find((section) => section.text.includes(text));
  assert.ok(own, "the document saved with the free text");
  assert.equal(own.title, "DESCRIPCIÓN DEL EQUIPO");
  for (const kept of ["MARCA Y MODELO", "MARCA DEL EQUIPO", "Valor del terreno", "VALORES"]) assert.ok(own.text.includes(kept), kept);
  for (const refused of ["VALOR DE LA MARCA", "CRÉDITO MERCANTIL", "Valor de intangibles"]) assert.ok(!own.text.includes(refused), refused);
  assert.deepEqual(saved.map((section) => section.title).filter((title) => /NEGOCIO|VALOR DE LA MARCA/i.test(title)), []);
  await shoot(page, "10-documento-guardado");
  await page.context().close();
});
