/**
 * The preview of sections that share their pages names the one scrolled to,
 * and forgets it when another is shown (Álvaro, video 9.1, 8:13). In a
 * browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped).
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

/** A block long enough to scroll over, with invented data. */
const block = (id: string): Block => ({
  id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [],
  concepts: Array.from({ length: 45 }, (_, index) => ({ id: `${id}-${index}`, label: `Dato ${index + 1}`, value: "Inventado", enabled: true })),
});

async function joinedSections(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Vista previa E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const joined: Record<string, string | undefined> = { DATOS_GENERALES: "e2e-datos", TERRENO: "e2e-terreno", CONSTRUCCION: "e2e-construccion" };
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    const blockId = joined[getCanonicalSectionKey(section.id)];
    return blockId ? { ...section, blocks: [block(blockId)], ...(blockId === "e2e-datos" ? {} : { pageBreak: "continue" as const }) } : section;
  });
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return id;
}

test("scrolling over joined sections names the one in view; coming back to a section names that one", { skip: SKIP, timeout: 180_000 }, async () => {
  const id = await joinedSections();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 900 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  const press = (label: string) => page.locator(`[aria-label="${label}"]:visible, [title="${label}"]:visible`).first().click();
  const open = (title: string) => page.getByRole("tab", { name: title }).or(page.locator("button", { hasText: title })).first().click();
  await press("Formulario y vista");
  const place = page.locator("[data-preview-section-navigation]");
  const names = (text: string) => place.filter({ hasText: text }).waitFor({ timeout: 15_000 });
  const toTheEnd = async () => {
    await page.locator('[data-document-pagination="ready"]').first().waitFor({ timeout: 30_000 });
    const box = (await page.locator("[data-preview-scroller]").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let turn = 0; turn < 40; turn += 1) {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(40);
    }
  };

  await open("I. DATOS");
  await names("DATOS");
  await toTheEnd();
  await names("INF CONSTRUCCIONES");
  await open("CARATULA");
  await names("CARATULA");
  await open("I. DATOS");
  await names("DATOS");
  await page.waitForTimeout(1500);
  assert.match(await place.innerText(), /DATOS/, "not the one scrolled to before");

  await toTheEnd();
  for (const title of ["INFO TERRENO", "DATOS", "CARATULA"]) {
    await press("Sección anterior");
    await names(title);
    await page.waitForTimeout(1500);
  }
  await context.close();
});
