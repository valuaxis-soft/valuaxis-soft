/**
 * Video 9.7 (04:15–11:01), in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): «Vincular con…» finds «Cédula profesional»
 * written «cedula»; «Seleccionar conceptos» changes the link of two concepts
 * at once; a date linked to the header shows the chain icon of every link;
 * and the link to a signer offers the same «Relación».
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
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

const BLOCK = "e2e-vinculos";
const concept = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, type: "text", enabled: true, ...extra });

/** Datos with a datum and two concepts linked to it, a date linked to the header, a signer's cédula and one to link. */
async function valuation(): Promise<{ id: string; sectionTitle: string }> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Vínculos E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail);
  const datos = sections.find((section) => getCanonicalSectionKey(section.id) === "DATOS_GENERALES") ?? sections.find((section) => section.id !== "caratula")!;
  const next = sections.map((section): AppSection => (section.id !== datos.id ? section : {
    ...section,
    blocks: [...section.blocks, {
      id: BLOCK, title: "VÍNCULOS DE PRUEBA", sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [],
      concepts: [
        concept("e2e-src", "Solicitante", "Ana Inventada Ruiz", { labelKey: "e2e-src-label", valueKey: "e2e-shared" }),
        concept("e2e-a", "Propietario", "Ana Inventada Ruiz", { labelKey: "e2e-a-label", valueKey: "e2e-shared" }),
        concept("e2e-b", "Cliente", "Ana Inventada Ruiz", { labelKey: "e2e-b-label", valueKey: "e2e-shared" }),
        concept("e2e-fecha", "Fecha del Avalúo", "2026-12-02", { type: "date", headerDate: "valuation" }),
        concept("e2e-ced", "Cédula Federal", "12345678", { calculationKey: "signer:f1:cedula" }),
        concept("e2e-libre", "Cédula del perito", ""),
      ],
    }],
  }));
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(next) as never,
  });
  // Who signs: an invented appraiser with his cédula.
  const row = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
  const version = await prisma.versionAvaluo.findFirstOrThrow({ where: { IdAvaluo: row.IdAvaluo }, orderBy: { IdVersionAvaluo: "desc" } });
  const firmas = [{ id: "f1", name: "Ing. Perito Inventado", cedula: "12345678", role: "" }];
  await prisma.caratulaAvaluo.upsert({
    where: { IdVersionAvaluo: version.IdVersionAvaluo },
    update: { JFirmas: firmas },
    create: { IdVersionAvaluo: version.IdVersionAvaluo, JFirmas: firmas },
  });
  return { id, sectionTitle: datos.title };
}

const row = (page: Page, conceptId: string) => page.locator(`[data-concept-id="${conceptId}"]`).first();
const shoot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test("links: search without accents, the same «Relación» everywhere and «Vínculo» for several at once", { skip: SKIP, timeout: 300_000 }, async () => {
  const { id, sectionTitle } = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  await page.getByText(sectionTitle, { exact: false }).first().click();
  await row(page, "e2e-libre").waitFor({ timeout: 60_000 });
  await row(page, "e2e-libre").scrollIntoViewIfNeeded();

  // 8: «cedula», without its accent, finds the signer's «Cédula profesional».
  await row(page, "e2e-libre").getByRole("button", { name: "Opciones del concepto" }).first().click();
  await page.getByRole("button", { name: "Vincular con…" }).click();
  const dialog = page.locator("[data-link-concept-dialog]");
  await dialog.getByRole("textbox", { name: "Buscar concepto para vincular" }).fill("cedula");
  await dialog.locator('[data-link-signer="signer:f1:cedula"]').waitFor({ timeout: 10_000 });
  assert.equal(await dialog.getByText("Ningún concepto coincide con la búsqueda.").count(), 0);
  assert.ok(await dialog.locator("[data-link-candidate='e2e-ced']").count(), "the concept «Cédula Federal» too");
  await shoot(page, "97-08-despues-cedula-sin-acento-encuentra");
  await page.keyboard.press("Escape");

  // 16: the date linked to the header shows the chain, with «Relación».
  const dateIcon = row(page, "e2e-fecha").locator('[data-header-date-linked="valuation"]');
  await dateIcon.click();
  await page.locator("[data-link-relation]").first().waitFor();
  assert.equal(await page.getByText(/Vinculada con la fecha del avalúo del encabezado: cambia/).count(), 0, "no line of text under the date");
  await page.waitForTimeout(600);
  await shoot(page, "97-16-despues-fecha-con-icono-de-vinculo");
  await page.keyboard.press("Escape");

  // 17: the signer's datum offers the same «Relación».
  await row(page, "e2e-ced").locator('[data-calculation-link="linked"]').click();
  const relation = page.locator("[data-link-relation]").last();
  await relation.waitFor();
  for (const label of ["Vincular concepto", "Vincular solo dato", "Copiar concepto", "Copiar solo dato", "Desvincular"]) {
    assert.equal(await relation.getByRole("button", { name: label }).count(), 1, label);
  }
  assert.equal(await relation.getByRole("button", { name: "Vincular concepto" }).isDisabled(), true);
  await page.waitForTimeout(600);
  await shoot(page, "97-17-despues-firma-con-las-mismas-opciones");
  await page.keyboard.press("Escape");

  // 15: two concepts linked by their datum (green) become fully linked (blue) at once.
  const partial = "Vínculo parcial: solo el campo vinculado se actualiza en todos lados.";
  const full = "Vínculo completo: título y dato se actualizan en todos lados.";
  assert.equal(await row(page, "e2e-a").getByRole("button", { name: partial }).count(), 1);
  // «Seleccionar conceptos» of the block that holds them: the nearest one above them.
  await row(page, "e2e-a").evaluate((element) => {
    let node: Element | null = element;
    while (node && !node.querySelector("[data-concept-selection-start]")) node = node.parentElement;
    node?.querySelector<HTMLElement>("[data-concept-selection-start]")?.click();
  });
  await page.getByRole("checkbox", { name: "Seleccionar Propietario" }).click();
  await page.getByRole("checkbox", { name: "Seleccionar Cliente" }).click();
  await shoot(page, "97-15-antes-dos-verdes-seleccionados");
  await page.locator("[data-selection-link-relation]").click();
  await page.locator("[data-selection-linked-count]").waitFor();
  await page.locator("[data-selection-linked-count]").locator("..").getByRole("button", { name: "Vincular concepto" }).click();
  await page.waitForTimeout(500);
  await page.locator("[data-concept-selection-done]").click();
  for (const conceptId of ["e2e-a", "e2e-b"]) {
    assert.equal(await row(page, conceptId).getByRole("button", { name: full }).count(), 1, `${conceptId} fully linked`);
  }
  await shoot(page, "97-15-despues-dos-azules-a-la-vez");
  await context.close();
});
