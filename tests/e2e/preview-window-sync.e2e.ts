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
import { BASE_URL, call, costPayload, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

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

/** A construction of 120 m² of an invented type, so Costos has a row whose description is typed in its table. */
const construction = { ref: "T-1", description: "Tipo inventado", area: 120, age: 10, usefulLife: 60, conservation: 1, conservationRating: null, conservationState: null, maintenance: "", ageFactor: null, otherFactor: 1, resultantFactor: null, completion: 1, undivided: 1, unitReplacementCost: 9_000 };

test("the preview window follows the text typed in a cell of Costos that also takes formulas, without leaving it (QA of video 9.11)", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Ventana aparte Costos E2E");
  const saved = await call(actor, "PUT", `/api/avaluos/${id}/costos`, { json: { ...costPayload, constructions: [construction] } });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const context = await browser!.newContext({ viewport: { width: 1500, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const editor = await context.newPage();
  await editor.addInitScript("globalThis.__name = (target) => target");
  editor.on("dialog", (dialog) => void dialog.accept());
  await editor.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await editor.getByText(/VII\. ENF\. COSTOS/).first().click({ timeout: 120_000 });
  const description = editor.locator('[data-cost-cell="constructions.0.description"]');
  await description.waitFor({ timeout: 90_000 });
  await editor.waitForTimeout(4_000);

  const window = await context.newPage();
  await window.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await window.getByText("Tipo inventado").first().waitFor({ timeout: 90_000 });

  await editor.bringToFront();
  await description.click();
  await editor.keyboard.press(process.platform === "darwin" ? "Meta+a" : "Control+a");
  await editor.keyboard.type("Concreto armado inventado", { delay: 30 });
  // Still in the cell: no Enter, no Tab.
  await window.getByText("Concreto armado inventado").first().waitFor({ timeout: 15_000 });
  assert.equal(await description.evaluate((element) => element === document.activeElement), true, "the cell was never left");
  if (process.env.E2E_SHOTS) {
    await window.getByText("Concreto armado inventado").first().scrollIntoViewIfNeeded();
    await window.screenshot({ path: `${process.env.E2E_SHOTS}/9.11.2-ventana-aparte-costos-sin-salir-de-la-celda.png` });
    await editor.screenshot({ path: `${process.env.E2E_SHOTS}/9.11.2-editor-costos-escribiendo.png` });
  }
  await context.close();
});

test("video 9.7 (16:39): the window apart changes section with its arrows, there and back", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuationWithConcept();
  const context = await browser!.newContext({ viewport: { width: 1500, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const editor = await context.newPage();
  await editor.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await editor.getByRole("tab", { name: /DATOS/ }).first().click({ timeout: 120_000 });
    await editor.waitForTimeout(1500);
    if (await editor.evaluate(() => [...document.querySelectorAll("textarea, input")].some((element) => (element as HTMLInputElement).value === "Marca inventada"))) break;
  }
  const window = await context.newPage();
  await window.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await window.getByText("Marca inventada").first().waitFor({ timeout: 60_000 });
  const place = window.locator("header, [data-slot=card-header]").filter({ has: window.getByRole("button", { name: "Sección siguiente" }) }).first();
  const before = await place.innerText();
  assert.match(before, /DATOS/);
  await window.getByRole("button", { name: "Sección siguiente" }).click();
  await window.waitForFunction((text) => {
    const button = [...document.querySelectorAll("button")].find((element) => element.getAttribute("aria-label") === "Sección siguiente");
    return Boolean(button?.parentElement && !button.parentElement.textContent?.includes(text));
  }, before.match(/[IVX]+\.\s*DATOS[^(]*/)?.[0]?.trim() ?? "DATOS", { timeout: 20_000 });
  await window.getByRole("button", { name: "Sección anterior" }).click();
  await window.getByText("Marca inventada").first().waitFor({ timeout: 20_000 });
  if (process.env.E2E_SHOTS) await window.screenshot({ path: `${process.env.E2E_SHOTS}/9.7.22-ventana-aparte-cambia-de-seccion.png` });
  await context.close();
});
