/**
 * QA of video 9.6: the preview of a section numbers its pages as the dictamen
 * prints them. Its foot said «Página 1 de 2» for what the dictamen prints as
 * pages 5 and 6. In a browser (E2E_BROWSER or CHROMIUM_PATH; without one it
 * is skipped).
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, call, costPayload, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const origin = BASE_URL.replace("127.0.0.1", "localhost");
const shots = process.env.E2E_SHOTS;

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

/** The numbers each part of the page prints, in order (the foot of every page in `scope`). */
const footers = (page: Page, scope: string) => page.evaluate((selector) => [...document.querySelectorAll(selector)].filter((part) => !part.querySelector(selector))
  .map((part) => [...part.querySelectorAll("article[data-document-page] [data-document-page-footer]")].map((foot) => foot.textContent?.trim() ?? "")), scope);

test("the preview of a section numbers its pages with the numbers the dictamen prints them with", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Números de página E2E");
  // The cost approach prints pages of its own, after the parts before it.
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/costos`, { json: costPayload })).status, 200);
  const context = await browser!.newContext({ viewport: { width: 1500, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);

  // The preview of the cost approach beside the editor. The editor writes the tables of the calculations when it opens.
  const editor = await context.newPage();
  await editor.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await editor.locator('[aria-label="Formulario y vista"]:visible, [title="Formulario y vista"]:visible').first().click({ timeout: 120_000 });
    await editor.getByRole("tab", { name: /COSTO/i }).first().click({ timeout: 120_000 });
    await editor.waitForTimeout(1500);
    if ((await footers(editor, "div#valuation-preview")).flat().length) break;
  }
  // Saved: the button of the save reads «Guardado …».
  await editor.waitForFunction(() => /Guardado/.test(document.body.innerText), undefined, { timeout: 60_000 });
  await editor.waitForTimeout(5000);

  // The dictamen as saved: the numbers of every page, by part.
  const dictamen = await context.newPage();
  await dictamen.goto(`${origin}/avaluos/${id}/dictamen`, { waitUntil: "networkidle", timeout: 120_000 });
  await dictamen.waitForFunction(() => document.querySelector("[data-document-pagination]") && !document.querySelector('[data-document-pagination]:not([data-document-pagination="ready"])'), undefined, { timeout: 120_000 });
  await dictamen.waitForTimeout(2000);
  const printed = (await footers(dictamen, "[data-document-section]")).filter((labels) => labels.length);
  const costs = await dictamen.evaluate(() => [...document.querySelectorAll("[data-document-section]")]
    .filter((part) => part.querySelector("article[data-document-page]"))
    .findIndex((part) => /COSTO/i.test(part.getAttribute("data-document-section") ?? "")));
  assert.ok(costs > 0, "the dictamen prints the cost approach after other parts");
  const costLabels = printed[costs];
  assert.ok(costLabels?.[0] && !/^Página 1 de/.test(costLabels[0]), `the cost approach is not page 1 of the dictamen: ${JSON.stringify(printed)}`);

  // The preview numbers the pages of the cost approach as the dictamen does, not from 1.
  await editor.bringToFront();
  await editor.waitForFunction((expected) => {
    const labels = [...document.querySelectorAll("div#valuation-preview article[data-document-page] [data-document-page-footer]")].map((foot) => foot.textContent?.trim());
    return JSON.stringify(labels) === JSON.stringify(expected);
  }, costLabels, { timeout: 60_000 }).catch(async () => {
    assert.deepEqual((await footers(editor, "div#valuation-preview")).flat(), costLabels);
  });
  if (shots) {
    await editor.locator("div#valuation-preview [data-document-page-footer]").first().scrollIntoViewIfNeeded();
    await editor.screenshot({ path: `${shots}/N4-vista-previa-numera-como-el-dictamen.png` });
  }
  await context.close();
});
