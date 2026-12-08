/**
 * What the independent QA of 4 Dec 2026 found broken in the week 9 round, in
 * a browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped):
 * a new valuation, of a house or of a machine, opens clean (no «Cambios
 * pendientes», nothing saved) and prints no market nobody added; an aligned
 * concept prints its value at the size of the others, a paragraph takes its
 * alignment, and «Espacio antes» moves only its column. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Concept } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, addRentMarket, call, createValuation, createWorld, prisma, valuationCatalogIds, waitForServer, type Actor, type World } from "./support";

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

/** Opens the editor of a valuation, counting the document saves nobody asked for. */
async function openEditor(actor: Actor, id: string): Promise<{ page: Page; saves: string[] }> {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  const saves: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && /\/api\/avaluos\/[^/]+\/full$/.test(request.url())) saves.push(request.url());
  });
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.locator("[data-section-strip] button").first().waitFor({ timeout: 120_000 });
  return { page, saves };
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

/** Waits as the QA did, untouched, and says whether the editor asks to save. */
async function untouched(page: Page, saves: string[], label: string) {
  await page.waitForTimeout(12_000);
  assert.equal(await page.getByText("Cambios pendientes", { exact: true }).count(), 0, `${label}: «Cambios pendientes» without a change`);
  assert.deepEqual(saves, [], `${label}: nothing saved on opening`);
}

/** The text of the section's «Vista previa». */
async function previewText(page: Page, section: RegExp) {
  await page.locator("[data-section-strip] button", { hasText: section }).first().click();
  await page.waitForTimeout(3_000);
  await page.getByRole("button", { name: "Vista previa" }).first().click();
  const sheet = page.locator("[data-document-page]").first();
  await sheet.waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_500);
  return page.locator("[data-document-page]").allInnerTexts().then((texts) => texts.join("\n"));
}

test("a new house opens clean, and with a rent market of buildings prints no land for rent nor moves the numbering", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const fresh = await createValuation(actor, "Casa nueva QA E2E");
  const opened = await openEditor(actor, fresh);
  await shot(opened.page, "R2-casa-nueva-abre-limpia");
  await untouched(opened.page, opened.saves, "new house");
  await opened.page.context().close();

  const id = await createValuation(actor, "Casa con rentas QA E2E");
  await addRentMarket(actor, id);
  const { page } = await openEditor(actor, id);
  await page.waitForTimeout(4_000);
  const tabs = (await page.locator("[data-section-strip] button").allInnerTexts()).map((label) => label.trim());
  // As main numbers it: one chapter for the rents, the income right after it (with the ghost it was «X–XI.» and «XII–»).
  // The numerals themselves follow the chapters before them: since video 10.2 the costs print as one chapter.
  const roman = (text: string) => [...text].reduce((total, char, index, all) => {
    const value = ({ I: 1, V: 5, X: 10, L: 50 } as Record<string, number>)[char];
    return total + (value < (({ I: 1, V: 5, X: 10, L: 50 } as Record<string, number>)[all[index + 1]] ?? 0) ? -value : value);
  }, 0);
  const rents = tabs.map((label) => /^([IVXL]+)\. MERCADO RENTAS$/.exec(label)).find(Boolean);
  assert.ok(rents, `rents take one numeral: ${tabs.join(" | ")}`);
  const income = tabs.map((label) => /^([IVXL]+)(–[IVXL]+)?\. ENF\. INGRESOS$/.exec(label)).find(Boolean);
  assert.equal(income ? roman(income[1]) : 0, roman(rents[1]) + 1, `income follows: ${tabs.join(" | ")}`);
  const text = await previewText(page, /MERCADO RENTAS/);
  await shot(page, "R1-casa-rentas-sin-terrenos-en-renta");
  assert.match(text, /INMUEBLES EN RENTA/);
  assert.doesNotMatch(text, /TERRENOS EN RENTA/);
  await page.context().close();
});

test("a new machinery valuation opens clean and its market prints no real estate chapter", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Camioneta QA E2E", clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Automóvil" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  const { page, saves } = await openEditor(actor, id);
  await untouched(page, saves, "new machinery");
  const text = await previewText(page, /MERCADO VENTA/);
  await shot(page, "R1-maquinaria-mercado-sin-capitulos-de-inmuebles");
  for (const ghost of ["USO DE SUELO", "OFERTA $ (TERRENO)", "OFERTA $ (INMUEBLE)", "TERRENOS EN VENTA", "INMUEBLES EN VENTA"]) {
    assert.ok(!text.includes(ghost), `«${ghost}» printed in a machinery market`);
  }
  await page.context().close();
});

const concept = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, enabled: true, type: "text", ...extra });

test("an aligned concept prints at the size of the others, a paragraph is aligned, and «Espacio antes» moves only its column", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Conceptos QA E2E");
  const pairs: Array<[Concept, Concept]> = [
    [concept("qa-a1", "Marca", "MARCA INVENTADA"), concept("qa-b1", "Año", "2021", { align: "center" })],
    [concept("qa-a2", "Modelo", "MODELO X"), concept("qa-b2", "No. de serie", "INV0000000000000", { spacingBefore: 45 })],
    [concept("qa-a3", "País de origen", "México"), concept("qa-b3", "Tracción", "Delantera")],
    [concept("qa-a4", "Color", "Gris"), concept("qa-b4", "Placas", "ABC-123-D")],
  ];
  const paragraph = concept("qa-p", "", "Texto inventado del párrafo, alineado al centro.", { type: "paragraph", align: "center" });
  // 9.12.9: a shaded label pushed to the middle with a lone dot and spaces, as he writes it.
  const dotted = concept("qa-dot", "", ".          MOTOR Y SISTEMA INVENTADO", { type: "paragraph" });
  const rows = [
    ...pairs.map((pair, index) => ({ id: `qa-r${index}`, columns: pair.map((item) => ({ id: `qa-c-${item.id}`, items: [{ type: "concept" as const, id: item.id }] })) })),
    { id: "qa-rp", columns: [{ id: "qa-c-p", items: [{ type: "concept" as const, id: paragraph.id }] }] },
    { id: "qa-rd", tagStyle: "shaded" as const, columns: [{ id: "qa-c-dot", items: [{ type: "concept" as const, id: dotted.id }] }] },
  ];
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const sections = initialSectionsFor(detail).map((section) => getCanonicalSectionKey(section.id) !== "DATOS_GENERALES" ? section : {
    ...section,
    blocks: [{ id: "qa-datos", title: "DATOS", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [],
      apartados: [{ id: "qa-ident", title: "DATOS DE IDENTIFICACIÓN DEL BIEN", enabled: true, concepts: [...pairs.flat(), paragraph, dotted], tables: [], images: [], contentLayout: { version: 2, rows } }] }],
  } as AppSection);
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never, sections: buildSectionsPayload(sections) as never });

  const { page } = await openEditor(actor, id);
  await page.locator("[data-section-strip] button", { hasText: /DATOS/ }).first().click();
  await page.waitForTimeout(2_000);
  await page.getByRole("button", { name: "Vista previa" }).first().click();
  const sheet = page.locator("[data-document-page]", { hasText: "MARCA INVENTADA" }).first();
  await sheet.waitFor({ timeout: 60_000 }).catch(async (error) => {
    await page.screenshot({ path: `${SHOTS ?? "/tmp"}/debug-datos-vista-previa.png` });
    throw error;
  });
  await page.waitForTimeout(1_000);
  await sheet.getByText("MARCA INVENTADA").scrollIntoViewIfNeeded();
  if (SHOTS) await sheet.screenshot({ path: `${SHOTS}/9.8.2-9.8.10-vista-previa-despues.png` });

  // 9.8.10: the aligned «2021» at the size of «MARCA INVENTADA».
  const size = (text: string) => sheet.getByText(text, { exact: true }).first().evaluate((element) => getComputedStyle(element).fontSize);
  assert.equal(await size("2021"), await size("MARCA INVENTADA"));
  assert.equal(await size("2021"), "11px");
  const paragraphAlign = await sheet.getByText(paragraph.value).first().evaluate((element) => getComputedStyle(element).textAlign);
  assert.equal(paragraphAlign, "center");
  const label = await sheet.getByText("MOTOR Y SISTEMA INVENTADO").first().innerText();
  assert.doesNotMatch(label.trim(), /^\./, "the spacer dot prints blank (9.12.9)");

  // 9.8.2: the 45 px before «No. de serie» move the right column, not «País de origen» nor «Color» on the left.
  const top = (text: string) => sheet.getByText(text, { exact: true }).first().evaluate((element) => element.getBoundingClientRect().top);
  const leftStep = (await top("México")) - (await top("MODELO X"));
  const firstStep = (await top("MODELO X")) - (await top("MARCA INVENTADA"));
  assert.ok(Math.abs(leftStep - firstStep) <= 2, `the left column kept its step: ${firstStep} then ${leftStep}`);
  assert.ok((await top("INV0000000000000")) - (await top("MODELO X")) >= 40, "the right column moved by its room");
  await page.context().close();
});
