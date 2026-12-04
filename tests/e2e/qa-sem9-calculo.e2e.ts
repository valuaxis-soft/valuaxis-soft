/**
 * QA of 4 Dec 2026, calculation and machinery, in a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped): in a machine's market without a
 * cost capture, the subject's Edad and V.U.T. are typed in their cells and
 * V.U.R. follows (video 9.11, 00:00); a rent market writes its justification
 * by factor (video 9.5, 04:20). All of it is saved. E2E_SHOTS: a folder for
 * the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { workbookMarket } from "../machinery-workbook.fixture";
import { BASE_URL, addRentMarket, call, createWorld, prisma, valuationCatalogIds, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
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

async function machine(title: string): Promise<string> {
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(world.a.valuador, "POST", "/api/avaluos", {
    json: { title, clientName: "Cliente Inventado", ...(await valuationCatalogIds()), propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Retroexcavadora" },
  });
  assert.equal(created.status, 201);
  return String((created.data as { publicId: string }).publicId);
}

async function open(id: string, tab: RegExp): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByRole("tab", { name: tab }).first().click({ timeout: 120_000 });
  await page.waitForTimeout(4_000);
  return page;
}

const shoot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

test("9.11.1: without a cost capture the subject's Edad and V.U.T. are typed in the market and V.U.R. follows", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await machine("Sujeto sin costos E2E");
  assert.equal((await call(world.a.valuador, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { market: workbookMarket } })).status, 200);
  const page = await open(id, /MERCADO VENTA/);
  const age = page.getByRole("textbox", { name: "Edad, sujeto" });
  await age.scrollIntoViewIfNeeded();
  await age.click();
  await page.keyboard.type("4");
  await page.keyboard.press("Tab");
  await page.getByRole("textbox", { name: "V.U.T., sujeto" }).click();
  await page.keyboard.type("30");
  await page.keyboard.press("Tab");
  await page.getByRole("textbox", { name: "Sujeto: Marca" }).click();
  await page.keyboard.type("Caterpillar");
  await page.keyboard.press("Tab");
  // V.U.R. of the subject is 30 − 4, in its cell of the table.
  await page.waitForFunction(() => [...document.querySelectorAll("tr")].some((row) => {
    // The concept and the figures of the editor's table are fields or text, as each cell is.
    const texts = [...row.querySelectorAll("td, th")].map((cell) => [...cell.querySelectorAll("input, textarea")].map((field) => (field as HTMLInputElement).value).join("") || (cell.textContent ?? "").trim());
    return texts.includes("V.U.R.") && texts.includes("26");
  }), undefined, { timeout: 30_000 });
  await shoot(page, "9.11.1-sujeto-capturado");
  await page.waitForTimeout(3_000);
  const saved = await call(world.a.valuador, "GET", `/api/avaluos/${id}/maquinaria`);
  assert.deepEqual((saved.data as { market: { subject?: Record<string, unknown> } }).market.subject, { age: 4, usefulLife: 30, brand: "Caterpillar" });
  await page.context().close();
});

test("9.5.5: the justification of a market is written by factor and kept", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await machine("Justificación por factor E2E");
  await addRentMarket(world.a.valuador, id);
  const page = await open(id, /MERCADO RENTAS/);
  const fold = page.locator("[data-justification-fold] summary").first();
  await fold.scrollIntoViewIfNeeded();
  await fold.click();
  await page.getByLabel("Por factor").first().check();
  const negotiation = page.getByLabel("Justificación del factor Negociación");
  await negotiation.waitFor({ timeout: 30_000 });
  await negotiation.click();
  await page.keyboard.type("Oferta de contado.");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(3_000);
  await shoot(page, "9.5.5-justificacion-por-factor");
  const saved = await call(world.a.valuador, "GET", `/api/avaluos/${id}/mercado?tipo=INMUEBLE_RENTA`);
  const settings = (saved.data as { settings: { justificationBy?: string; factorJustifications?: Record<string, string> } }).settings;
  assert.equal(settings.justificationBy, "factor");
  assert.equal(settings.factorJustifications?.NEGOCIACION, "Oferta de contado.");
  // The rent market of a machine has no land use column (video 9.11, 16:53).
  assert.equal(await page.getByText("USO DE SUELO", { exact: true }).count(), 0);
  await page.context().close();
});
