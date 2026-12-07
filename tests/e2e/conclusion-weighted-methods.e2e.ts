/**
 * Audio of Álvaro (7 Dec 2026) in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): «Ponderación de enfoques» weighs a block of
 * «Métodos alternativos» too, under its name, and the dictamen prints the
 * weighted value. `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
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

test("ponderación: los enfoques y un método alternativo con su peso dan el valor concluido del dictamen", { skip: SKIP, timeout: 400_000 }, async () => {
  const actor = world.a.valuador;
  const ids = await valuationCatalogIds();
  const type = await prisma.tipoInmueble.findFirstOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const created = await call(actor, "POST", "/api/avaluos", {
    json: { title: "Ponderación con métodos E2E", clientName: "Cliente Inventado", ...ids, propertyTypeId: type.IdTipoInmueble, appraisalClass: "MAQUINARIA", essence: "Retroexcavadora" },
  });
  assert.equal(created.status, 201);
  const id = String((created.data as { publicId: string }).publicId);
  // Costs 933,000 and market 980,000 (the firm's workbook), and a method of the appraiser's own of 850,000.
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/maquinaria`, { json: { cost: workbookCost, market: workbookMarket } })).status, 200);
  const seeded = await call(actor, "PUT", `/api/avaluos/${id}/full`, { json: { sections: [{
    id: "metodosAlternativos", label: "MÉTODOS ALTERNATIVOS", title: "MÉTODOS ALTERNATIVOS", enabled: true,
    blocks: [{ id: "bloque-depreciacion", title: "Método de depreciación lineal", concepts: [{ id: "valor-depreciacion", label: "Valor del equipo", value: "$850,000.00", type: "currency" }], images: [] }],
  }] } });
  assert.equal(seeded.status, 200, JSON.stringify(seeded.data).slice(0, 300));

  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1600, height: 1300 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /CONCLUSI[OÓ]N/ }).first().click({ timeout: 180_000 });
  const summary = page.locator("[data-conclusion-summary]");
  await summary.waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector('[data-summary-source="metodo:bloque-depreciacion"] [data-summary-value]')?.getAttribute("data-summary-value") === "850000", null, { timeout: 60_000 });

  await summary.getByLabel("Concluir con la ponderación de enfoques").check();
  const weights = summary.locator("[data-conclusion-weights]");
  await weights.waitFor({ timeout: 20_000 });
  const type_ = async (selector: string, text: string) => {
    const input = weights.locator(selector);
    await input.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(text);
    // Each weight is saved when it loses the focus: wait for it, as the appraiser does between fields.
    await page.locator("#conclusion-title").click();
    await page.waitForTimeout(500);
    await page.locator('[aria-label="Guardando"]').waitFor({ state: "detached", timeout: 30_000 });
  };
  await type_("#conclusion-weight-costos", "40");
  await type_("#conclusion-weight-mercado", "30");
  await type_('[data-weight-source="metodo:bloque-depreciacion"] input', "30");

  // 933,000 × 40 % + 980,000 × 30 % + 850,000 × 30 % = 922,200 → 920,000 with the conclusion's rounding.
  let value = 0;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
    const resumen = await prisma.resumenValor.findUnique({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! } });
    value = Number(resumen?.NValorConcluido ?? 0);
    if (value === 920_000) break;
    await page.waitForTimeout(1_000);
  }
  assert.equal(value, 920_000);
  const link = page.locator("[data-concluded-value-link]");
  await link.waitFor({ timeout: 20_000 });
  assert.match((await link.textContent()) ?? "", /Método de depreciación lineal 30 %/);
  assert.match((await link.textContent()) ?? "", /920,000\.00/);
  if (SHOTS) {
    // The panel lives in a pane that scrolls: the weights and the concluded value, as the appraiser sees them.
    await weights.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/1-panel-ponderacion-con-metodo-alternativo.png` });
    await link.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/2-panel-valor-concluido-ponderado.png` });
  }

  // The dictamen prints the weighted value.
  const save = page.locator("button[data-save-state]:visible").first();
  if ((await save.getAttribute("data-save-state")) !== "saved") {
    await save.click();
    await page.waitForFunction(() => [...document.querySelectorAll("button[data-save-state]")].some((element) => element.getAttribute("data-save-state") === "saved"), null, { timeout: 30_000 });
  }
  const preview = await context.newPage();
  await preview.addInitScript("globalThis.__name = (target) => target");
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const page920 = preview.locator("article[data-document-page]", { hasText: "920,000.00" }).last();
  await page920.waitFor({ timeout: 90_000 });
  const concluded = page920.getByText(/920,000\.00/).last();
  await concluded.scrollIntoViewIfNeeded();
  await preview.waitForTimeout(1_500);
  if (SHOTS) await preview.screenshot({ path: `${SHOTS}/3-dictamen-valor-concluido-ponderado.png` });
  await context.close();
});
