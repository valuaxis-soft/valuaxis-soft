/**
 * Images chosen together in a block and moved to another section in one
 * step (Álvaro, video 9.9, 01:31: «poder seleccionar varias imágenes… y
 * llevarlos a otro lado, moverlas en conjunto»). In a browser (E2E_BROWSER
 * or CHROMIUM_PATH; without one it is skipped); E2E_SHOTS=<carpeta> keeps the
 * screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Block } from "../../src/features/valuations/model";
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

const photosBlock: Block = {
  id: "e2e-fotos", title: "FOTOGRAFÍAS DEL TERRENO", sectionLabel: "", enabled: true, required: false, apartados: [], tables: [],
  concepts: [{ id: "e2e-nota", label: "Nota", value: "Vistas del predio", enabled: true }],
  images: ["vista-norte", "vista-sur", "vista-calle"].map((id) => ({ id: `e2e-${id}`, title: id, src: "brand/icon-192.png", layoutWidth: "normal" as const })),
  contentLayout: {
    version: 2,
    rows: [
      { id: "r-0", columns: [{ id: "c-0-0", items: [{ type: "concept", id: "e2e-nota" }] }] },
      { id: "r-1", columns: [{ id: "c-1-0", items: [{ type: "image", id: "e2e-vista-norte" }] }, { id: "c-1-1", items: [{ type: "image", id: "e2e-vista-sur" }] }] },
      { id: "r-2", columns: [{ id: "c-2-0", items: [{ type: "image", id: "e2e-vista-calle" }] }] },
    ],
  },
};

const destinationBlock: Block = {
  id: "e2e-anexo", title: "ANEXO DE FOTOGRAFÍAS", sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [],
  concepts: [{ id: "e2e-anexo-nota", label: "Nota del anexo", value: "Inventado", enabled: true }],
};

async function valuationWithPhotos(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Selección E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    const key = getCanonicalSectionKey(section.id);
    if (key === "TERRENO") return { ...section, blocks: [photosBlock] };
    if (key === "CONSTRUCCION") return { ...section, blocks: [destinationBlock] };
    return section;
  });
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return id;
}

test("two images chosen with «Seleccionar conceptos» move together to a block of another section", { skip: SKIP, timeout: 240_000 }, async () => {
  const id = await valuationWithPhotos();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const open = (title: string) => page.getByRole("tab", { name: title }).or(page.locator("button", { hasText: title })).first().click({ timeout: 120_000 });

  await open("INFO TERRENO");
  const start = page.locator("[data-concept-selection-start]").first();
  await start.waitFor({ timeout: 60_000 });
  await start.click();
  const bar = page.locator("[data-concept-selection]");
  await bar.waitFor();
  await assert.doesNotReject(bar.getByText("0 de 4 seleccionados").waitFor({ timeout: 5_000 }));
  await page.locator('[data-item-selection="image:e2e-vista-norte"] [role="checkbox"], [data-item-selection="image:e2e-vista-norte"] button').first().click();
  await page.locator('[data-item-selection="image:e2e-vista-sur"] [role="checkbox"], [data-item-selection="image:e2e-vista-sur"] button').first().click();
  await bar.getByText("2 de 4 seleccionados").waitFor({ timeout: 5_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/99-02-antes-dos-imagenes-seleccionadas.png` });

  await bar.locator('[data-selection-transfer="move"]').click();
  const picker = page.locator("[data-destination-picker]");
  await picker.waitFor();
  await picker.getByRole("button", { name: /ANEXO DE FOTOGRAFÍAS/ }).first().click();
  // The destination holds a concept: the second step asks where; «Al final».
  await page.locator("[data-destination-picker]").getByRole("button", { name: /Al final/ }).click({ timeout: 10_000 });
  await page.getByText("Selección movida.").waitFor({ timeout: 10_000 });

  // Gone from Terreno, with the third photo and the note still there.
  assert.equal(await page.locator('[data-item-selection^="image:e2e-vista-"]').count(), 0, "the selection ended");
  await start.click();
  await bar.getByText("0 de 2 seleccionados").waitFor({ timeout: 5_000 });
  assert.equal(await page.locator('[data-item-selection="image:e2e-vista-calle"]').count(), 1);
  assert.equal(await page.locator('[data-item-selection="image:e2e-vista-norte"]').count(), 0);
  await page.locator("[data-concept-selection-done]").click();

  // In Construcciones, side by side as they were, after its note.
  await open("INF CONSTRUCCIONES");
  const destStart = page.locator("[data-concept-selection-start]").first();
  await destStart.waitFor({ timeout: 60_000 });
  await destStart.click();
  await page.locator("[data-concept-selection]").getByText("0 de 3 seleccionados").waitFor({ timeout: 10_000 });
  const north = page.locator('[data-item-selection="image:e2e-vista-norte"]');
  const south = page.locator('[data-item-selection="image:e2e-vista-sur"]');
  await north.waitFor();
  const [northBox, southBox] = [await north.boundingBox(), await south.boundingBox()];
  assert.ok(northBox && southBox);
  assert.ok(Math.abs(northBox.y - southBox.y) < 4, "they still share their row");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/99-02-despues-imagenes-en-otra-seccion.png` });
  await context.close();
});
