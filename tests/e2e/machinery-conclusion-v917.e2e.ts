/**
 * Video 9.17 in a browser (E2E_BROWSER or CHROMIUM_PATH; without one it is
 * skipped), on a machinery valuation with the firm's workbook: the resumen
 * de valores shows the equipment's values instead of «Sin calcular» (obs.
 * 13), every value is in one table with «Mostrar» and «Concluir con este»
 * (obs. 15 and 17), and choosing the market concludes with it; the concluded
 * value is framed in the editor as it prints (obs. 18). In costs, a table
 * hidden in the dictamen says so in a band with «Mostrar en el dictamen»
 * (obs. 2). A block of «Métodos alternativos» is one more value (obs. 14),
 * and a photo whose file is gone says so instead of a broken icon (obs. 12).
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { BASE_URL, call, createWorld, prisma, valuationCatalogIds, waitForServer, type World } from "./support";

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

type Conclusion = { concludeWith?: string; available?: Record<string, number | null> };

test("maquinaria: resumen con todos los valores, concluir con uno, recuadro enmarcado y tabla oculta a la vista", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Retroexcavadora E2E", clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Retroexcavadora" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: workbookCost, market: workbookMarket } })).status, 200);
  // A method of the appraiser's own with its value, and a photo whose file the storage no longer has.
  const seeded = await call(actor, "PUT", `/api/avaluos/${id}/full`, { json: { sections: [
    {
      id: "metodosAlternativos", label: "MÉTODOS ALTERNATIVOS", title: "MÉTODOS ALTERNATIVOS", enabled: true,
      blocks: [{ id: "bloque-helio", title: "Helio de Caires", concepts: [{ id: "valor-helio", label: "Valor del equipo a valor actual", value: "$850,000.00", type: "currency" }], images: [] }],
    },
    {
      id: "fotosSujeto", label: "FOTOGRAFÍAS SUJETO", title: "FOTOGRAFÍAS SUJETO", enabled: true,
      blocks: [{ id: "bloque-fotos", title: "Reporte fotográfico del bien", concepts: [], images: [{ id: "foto-perdida", title: "20250101_000000.jpg", src: "uploads/2025-01/archivo-que-ya-no-existe.jpg", enabled: true }] }],
    },
  ] } });
  assert.equal(seeded.status, 200, JSON.stringify(seeded.data).slice(0, 300));

  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /CONCLUSI[OÓ]N/ }).first().click({ timeout: 180_000 });

  // Obs. 13: the equipment's values, not «Sin calcular».
  const summary = page.locator("[data-conclusion-summary]");
  await summary.waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector('[data-summary-source="costos"] [data-summary-value]')?.getAttribute("data-summary-value") === "933000", null, { timeout: 60_000 });
  assert.equal(await summary.locator('[data-summary-source="mercado-inmuebles"] [data-summary-value]').getAttribute("data-summary-value"), "980000");
  // Obs. 15: the weighting is one more choice of the same table.
  assert.equal(await summary.getByLabel("Concluir con la ponderación de enfoques").count(), 1);

  // Obs. 14: the method is a value of the resumen, with the figure of its block.
  await page.waitForFunction(() => document.querySelector('[data-summary-source="metodo:bloque-helio"] [data-summary-value]')?.getAttribute("data-summary-value") === "850000", null, { timeout: 60_000 });

  // Obs. 17: shown in the resumen and concluded with the market.
  const market = summary.locator('[data-summary-source="mercado-inmuebles"]');
  const show = market.getByRole("checkbox");
  if ((await show.getAttribute("aria-checked")) !== "true") await show.click();
  await market.locator('input[type="radio"]').check();
  let saved: Conclusion | null = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    saved = (await call(actor, "GET", `/api/avaluos/${id}/conclusion`)).data as Conclusion;
    if (saved.concludeWith === "mercado-inmuebles") break;
    await page.waitForTimeout(1_000);
  }
  assert.equal(saved?.concludeWith, "mercado-inmuebles");
  if (SHOTS) await summary.screenshot({ path: `${SHOTS}/9.17.13-17-despues-resumen-con-metodo-y-concluir-con-mercado.png` });
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
  const resumen = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! } });
  assert.equal(Number(resumen.NValorConcluido), 980_000);

  // Obs. 18: the concluded value is framed in the editor, with its caption.
  await page.locator("[data-concluded-value-frame]").first().waitFor({ timeout: 60_000 });
  assert.ok(await page.locator("[data-concluded-value-caption]").count() >= 1);

  // Obs. 12: the photo whose file is gone says so.
  await page.getByRole("tab", { name: /FOTOGRAF[IÍ]AS SUJETO/ }).first().click();
  const missing = page.locator("[data-image-missing-file]").first();
  await missing.waitFor({ timeout: 60_000 });
  assert.match((await missing.textContent()) ?? "", /ya no está disponible/);
  if (SHOTS) {
    await missing.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/9.17.12-despues-foto-sin-archivo-dice-que-se-reemplace.png` });
  }

  // Obs. 2: a hidden table is seen as hidden, with its button to show it again.
  await page.getByRole("tab", { name: /ENF\. COSTOS/ }).first().click();
  const table = "motor-maquinaria-costos-tabla-vrn-instalado";
  const hide = page.locator(`[data-hide-table="${table}"]`).first();
  await hide.waitFor({ timeout: 60_000 });
  await hide.scrollIntoViewIfNeeded();
  await hide.click();
  const band = page.locator(`[data-table-editor="${table}"] [data-table-hidden]`);
  await band.waitFor({ timeout: 20_000 });
  assert.match((await band.textContent()) ?? "", /Tabla oculta: no sale en el dictamen/);
  await band.locator(`[data-show-table="${table}"]`).click();
  await band.waitFor({ state: "detached", timeout: 20_000 });
  assert.equal(await hide.getAttribute("aria-pressed"), "false");
  await context.close();
});
