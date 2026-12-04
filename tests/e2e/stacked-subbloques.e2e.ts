/**
 * Video 9.7 (01:11 and 16:53), in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): dragging a subbloque of the carátula shows its
 * place on the left of another as on the right, and two short subbloques
 * stack on one side beside a long one, in the editor and in the dictamen.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { Apartado, AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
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

const DATA_BLOCK = "e2e-datos-del-bien";

const apartado = (id: string, title: string, labels: string[]): Apartado => ({
  id, title, enabled: true, tables: [], images: [],
  concepts: labels.map((label, index) => ({ id: `${id}-${index}`, label, value: "Dato inventado", enabled: true })),
});

/** A carátula whose «DATOS DEL BIEN» holds a long subbloque and two short ones, one under another. */
async function valuation(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Subbloques E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => (section.id !== "caratula" ? section : {
    ...section,
    blocks: [...section.blocks, {
      id: DATA_BLOCK, title: "DATOS DEL BIEN A VALUAR", sectionLabel: "", enabled: true, required: false,
      concepts: [], tables: [], images: [],
      apartados: [
        apartado("e2e-general", "DATOS GENERALES DEL BIEN", ["Tipo", "Marca", "Submarca", "Modelo", "Línea", "Color", "Número de serie", "Placas", "Kilometraje", "Año"]),
        apartado("e2e-solicitante", "DATOS DEL SOLICITANTE", ["Solicitante", "Propietario"]),
        apartado("e2e-avaluo", "DATOS DEL AVALÚO", ["Fecha", "Propósito"]),
      ],
    }],
  }));
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return id;
}

const card = (page: Page, apartadoId: string) => page.locator(`[data-bf-apartado-inside="${apartadoId}"]`).locator("..");

/** Drags a subbloque by its handle to the zone named, step by step, as a hand does. */
async function drag(page: Page, apartadoId: string, zone: string, shot?: string) {
  const handle = card(page, apartadoId).getByRole("button", { name: "Reordenar subbloque" }).first();
  // The block in the middle of the screen: near its edges the editor scrolls while dragging.
  await page.locator(`[data-bf-apartado-inside="${apartadoId}"]`).evaluate((element) => element.closest("[data-content-dnd-block]")?.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const from = (await handle.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 12, { steps: 4 });

  const target = page.locator(zone).first();
  await target.waitFor({ timeout: 10_000 });
  // The places open around the whole section as the drag starts: aim again until the place stays still.
  for (let turn = 0; turn < 6; turn += 1) {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
    await page.waitForTimeout(150);
  }
  if (SHOTS && shot) await page.screenshot({ path: `${SHOTS}/${shot}.png` });
  assert.equal(await target.getAttribute("data-slot-state"), "target", `${zone} is the place it lands`);
  await page.mouse.up();
  await page.waitForTimeout(800);
}

test("a subbloque goes to the left of another as to the right, and two short ones stack beside a long one", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await card(page, "e2e-general").waitFor({ timeout: 120_000 });
  // The editor takes its turn to edit before it lets anything move.
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 60_000 });
  await card(page, "e2e-general").scrollIntoViewIfNeeded();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/03-antes-subbloques-uno-bajo-otro.png` });

  // While it is dragged, the left of the long one is a place as visible as its right.
  await drag(page, "e2e-solicitante", '[data-bf-apartado-left="e2e-general"]', "03-despues-lugar-a-la-izquierda-visible");
  const pair = page.locator("[data-paired]").filter({ has: page.locator('[data-bf-apartado-inside="e2e-general"]') });
  await pair.waitFor({ timeout: 10_000 });
  const left = (await card(page, "e2e-solicitante").boundingBox())!;
  const right = (await card(page, "e2e-general").boundingBox())!;
  assert.ok(left.x + left.width <= right.x + 2, "the solicitante is on the left of the long one");

  // Under the short one, on its side: a stack beside the long one.
  await drag(page, "e2e-avaluo", '[data-bf-apartado-below="e2e-solicitante"]', "23-despues-lugar-debajo-en-la-columna");
  const stack = page.locator('[data-apartado-stack="2"]');
  await stack.waitFor({ timeout: 10_000 });
  const solicitante = (await card(page, "e2e-solicitante").boundingBox())!;
  const avaluo = (await card(page, "e2e-avaluo").boundingBox())!;
  const general = (await card(page, "e2e-general").boundingBox())!;
  assert.ok(Math.abs(solicitante.x - avaluo.x) < 2, "the two short ones share a column");
  assert.ok(avaluo.y > solicitante.y, "one under the other");
  assert.ok(avaluo.x + avaluo.width <= general.x + 2, "beside the long one");
  if (SHOTS) await pair.screenshot({ path: `${SHOTS}/23-despues-editor-dos-junto-a-uno-largo.png` });

  // The dictamen prints them the same way.
  await page.getByRole("button", { name: "Vista previa" }).click();
  const printed = page.locator("[data-apartado-stack='2']:visible").filter({ hasText: "DATOS DEL AVALÚO" }).first();
  await printed.waitFor({ timeout: 60_000 });
  await printed.scrollIntoViewIfNeeded();
  const printedRow = printed.locator("xpath=..");
  const printedStack = (await printed.boundingBox())!;
  const printedLong = (await printedRow.getByText("DATOS GENERALES DEL BIEN").boundingBox())!;
  assert.ok(printedStack.x + printedStack.width <= printedLong.x + 2, "printed on the left of the long one");
  assert.ok(Math.abs(printedStack.y - printedLong.y) < 30, "at the same height");
  if (SHOTS) await printedRow.screenshot({ path: `${SHOTS}/23-despues-dictamen-dos-junto-a-uno-largo.png` });
  await context.close();
});
