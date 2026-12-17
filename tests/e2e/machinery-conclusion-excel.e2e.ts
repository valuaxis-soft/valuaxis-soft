/**
 * Requests of 16 Dec 2026 in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped), on a machinery valuation of an automobile
 * created from the base template: the conclusion names the good («Valor
 * comercial del automóvil») in the editor and in the dictamen; the market's
 * offers export to Excel, the file edited imports back with a preview that
 * says each row's errors, and the offers ready land in the tables and are
 * saved. `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import ExcelJS from "exceljs";
import { chromium, type Browser } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { emptyOffer } from "../../src/features/valuations/calculation/machinery-types";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { BASE_URL, call, createWorld, prisma, valuationCatalogIds, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;

let world: World;
let browser: Browser | null = null;

before(async () => {
  if (SKIP) return;
  await waitForServer(120_000);
  world = await createWorld();
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
});
after(async () => {
  await browser?.close();
  await prisma.$disconnect();
});

type Market = { market: { offers: Array<{ ref: string; description: string; price: number | null }> } };

test("maquinaria: la conclusión nombra el bien; las ofertas se exportan, se editan en Excel y se importan", { skip: SKIP, timeout: 600_000 }, async () => {
  const actor = world.a.valuador;
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: {
      title: "Automóvil E2E", clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble,
      appraisalClass: "MAQUINARIA", essence: "Automóvil", baseTemplate: "EQUIPO_MAQUINARIA",
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data).slice(0, 300));
  const id = String((created.data as { publicId: string }).publicId);
  const market = {
    ...workbookMarket,
    offers: [
      { ...emptyOffer(0), ref: "C1", description: "Sedán de prueba", brand: "Marca Uno", model: "S-1", year: "2021", hours: "45000", price: 310_000, age: 3 },
      { ...emptyOffer(1), ref: "C2", description: "Sedán usado", brand: "Marca Dos", model: "S-2", year: "2020", hours: "60000", price: 280_000, age: 4 },
    ],
    characteristics: [],
  };
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: workbookCost, market } })).status, 200);

  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 }, acceptDownloads: true });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  const shot = async (name: string) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

  // A) The conclusion names the good, in the editor and in the dictamen.
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /CONCLUSI[OÓ]N/ }).first().click({ timeout: 180_000 });
  const label = page.getByText(/Valor comercial del automóvil/i).first();
  await label.waitFor({ timeout: 60_000 });
  await label.scrollIntoViewIfNeeded();
  await shot("01-editor-conclusion");
  assert.equal(await page.getByText("Valor comercial de la maquinaria", { exact: false }).count(), 0);

  const dictamen = await context.newPage();
  await dictamen.goto(`${origin}/avaluos/${id}/dictamen`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  // The concluded value's box of the conclusion prints the good's name (the carátula's title already did).
  const printed = dictamen.getByText("VALOR COMERCIAL DEL AUTOMÓVIL", { exact: true }).filter({ visible: true });
  await printed.last().waitFor({ timeout: 120_000 });
  assert.ok((await printed.count()) >= 2, "the carátula and the conclusion");
  await printed.last().scrollIntoViewIfNeeded();
  if (SHOTS) await dictamen.screenshot({ path: path.join(SHOTS, "02-dictamen-conclusion.png") });
  assert.equal(await dictamen.getByText(/de la maquinaria/i).count(), 0);
  await dictamen.close();

  // B) Export, edit in Excel, import.
  await page.getByRole("tab", { name: /MERCADO/ }).first().click({ timeout: 120_000 });
  const exportLink = page.locator("[data-machinery-export]");
  await exportLink.waitFor({ timeout: 60_000 });
  await exportLink.scrollIntoViewIfNeeded();
  await shot("03-mercado-botones");
  const [download] = await Promise.all([page.waitForEvent("download"), exportLink.click()]);
  const exportedPath = path.join(tmpdir(), `ofertas-${id}.xlsx`);
  await download.saveAs(exportedPath);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await readFile(exportedPath)) as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  const headers = (sheet.getRow(2).values as unknown[]).slice(1) as string[];
  assert.deepEqual(headers.slice(0, 4), ["Ref.", "ID del despacho", "Descripción", "Marca"]);
  const at = (header: string) => headers.indexOf(header) + 1;
  sheet.getRow(3).getCell(at("Precio")).value = 315_000;
  sheet.addRow(headers.map((header) => ({ "Ref.": "C3", Descripción: "Sedán importado", Marca: "Marca Tres", Modelo: "S-3", Año: 2022, Precio: 345_000, Edad: 2 } as Record<string, unknown>)[header] ?? null));
  sheet.addRow(headers.map((header) => ({ "Ref.": "C 4", Descripción: "Renglón con errores", Precio: "sin precio" } as Record<string, unknown>)[header] ?? null));
  const editedPath = path.join(tmpdir(), `ofertas-editadas-${id}.xlsx`);
  await writeFile(editedPath, Buffer.from(await workbook.xlsx.writeBuffer()));

  await page.locator("[data-machinery-import-file]").setInputFiles(editedPath);
  const dialog = page.locator("[data-machinery-import-dialog]");
  await dialog.locator("[data-machinery-import-summary]").waitFor({ timeout: 60_000 });
  assert.match(await dialog.locator("[data-machinery-import-summary]").innerText(), /3 ofertas listas para importar · 1 renglón con errores/);
  assert.match(await dialog.locator('[data-machinery-import-row="6"]').innerText(), /no lleva espacios ni puntos/);
  await shot("04-importar-vista-previa");

  // Replacing asks first; the offers of the file take the place of the market's.
  await dialog.locator("[data-machinery-import-replace]").click();
  await page.getByRole("button", { name: "Reemplazar ofertas" }).click({ timeout: 30_000 });
  await page.getByText(/3 ofertas importadas desde Excel/).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  await shot("05-importadas-en-tabla");

  const deadline = Date.now() + 30_000;
  let saved: Market["market"]["offers"] = [];
  while (Date.now() < deadline) {
    saved = ((await call(actor, "GET", `/api/avaluos/${id}/maquinaria`)).data as unknown as Market).market.offers;
    if (saved.length === 3) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.deepEqual(saved.map((offer) => [offer.ref, offer.description, offer.price]), [
    ["C1", "Sedán de prueba", 315_000], ["C2", "Sedán usado", 280_000], ["C3", "Sedán importado", 345_000],
  ]);
  await context.close();
});
