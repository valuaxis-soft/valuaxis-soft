/**
 * The preview in its own window follows the editor whatever the editor shows
 * (videos 9.7, 16:39, and 9.11, 00:55: «no está actualizada»): the editor
 * used to close its channel when it left «2 pantallas», and a window still
 * open kept the last state. In a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped).
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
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

async function valuationWithConcept(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Ventana aparte E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => getCanonicalSectionKey(section.id) !== "DATOS_GENERALES" ? section : {
    ...section,
    blocks: [{
      id: "e2e-ventana", title: "DATOS INVENTADOS", sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [],
      concepts: [{ id: "e2e-ventana-1", label: "Marca", value: "Marca inventada", enabled: true }],
    }],
  });
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return id;
}

test("the preview window follows what is typed while the editor shows the editor alone", { skip: SKIP, timeout: 240_000 }, async () => {
  const id = await valuationWithConcept();
  const context = await browser!.newContext({ viewport: { width: 1500, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const editor = await context.newPage();
  await editor.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  // A click before the page is interactive does nothing: the Datos tab is clicked until its concept shows.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await editor.getByRole("tab", { name: /DATOS/ }).first().click({ timeout: 120_000 });
    await editor.waitForTimeout(1500);
    if (await editor.evaluate(() => [...document.querySelectorAll("textarea, input")].some((element) => (element as HTMLInputElement).value === "Marca inventada"))) break;
  }
  // The concept's value: the field of the concept that holds it.
  await editor.waitForFunction(() => [...document.querySelectorAll("textarea, input")].some((element) => (element as HTMLInputElement).value === "Marca inventada"), undefined, { timeout: 120_000 });
  const handle = await editor.evaluateHandle(() => [...document.querySelectorAll("textarea, input")].find((element) => (element as HTMLInputElement).value === "Marca inventada")!);
  const field = handle.asElement()!;

  // The window opened on its own (or left open from «2 pantallas»): the editor is not in that layout.
  const window = await context.newPage();
  await window.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await window.getByText("Marca inventada").first().waitFor({ timeout: 60_000 });

  await editor.bringToFront();
  await field.click();
  await field.fill("Marca cambiada");
  await window.getByText("Marca cambiada").first().waitFor({ timeout: 20_000 });
  await context.close();
});
