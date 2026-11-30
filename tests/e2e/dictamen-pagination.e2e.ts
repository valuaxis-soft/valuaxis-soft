/**
 * The server PDF prints the pages the dictamen paginates: a table longer than
 * a page splits by rows and every row, and what follows it, prints. Opens the
 * dictamen in Chromium (CHROMIUM_PATH; skipped without it) and asks the
 * server for its PDF. The server needs CHROMIUM_PATH and INTERNAL_APP_URL too.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";
import { figureColumn, generatedTable, textColumn } from "../../src/features/valuations/calculation/generated-content";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { PAGINATION_PENDING_SELECTOR } from "../../src/features/valuations/services/pagination-state";
import { serializeTableForSave } from "../../src/features/valuations/services/table-persistence";
import { BASE_URL, call, createValuation, createWorld, describeCall, prisma, waitForServer, type World } from "./support";

const ROWS = 45;
const LAST_TEXT = "Concepto después de la tabla";

let world: World;
let browser: Browser | null = null;

before(async () => {
  await waitForServer();
  world = await createWorld();
});
after(async () => {
  await browser?.close();
  await prisma.$disconnect();
});

/** A section with a table of ROWS rows and a block after it. */
const longSection = () => ({
  id: "costos",
  label: "ENF. COSTOS",
  title: "ENF. COSTOS",
  blocks: [
    {
      id: "bloque-tabla-larga",
      title: "Tabla larga",
      tables: [serializeTableForSave(generatedTable("tabla-larga", "Comparables",
        [figureColumn("REF."), textColumn("UBICACIÓN")],
        Array.from({ length: ROWS }, (_, index) => [String(index + 1), `Fila ${index + 1} de la tabla`])))],
    },
    {
      id: "bloque-posterior",
      title: "Bloque posterior",
      concepts: [{ id: "concepto-posterior", label: LAST_TEXT, value: "Presente", enabled: true }],
    },
  ],
});

test("the server PDF prints every row of a table that splits across pages, and the blocks after it", { skip: !process.env.CHROMIUM_PATH }, async () => {
  const actor = world.a.admin;
  const id = await createValuation(actor, "Paginación E2E");
  const saved = await call(actor, "PUT", `/api/avaluos/${id}/full`, { json: { sections: [longSection()] } });
  assert.equal(saved.status, 200, describeCall("PUT full", saved));

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const context = await browser.newContext();
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: BASE_URL }]);
  const page = await context.newPage();
  // tsx names the functions passed to evaluate with a helper the page does not have.
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${BASE_URL}/avaluos/${id}/dictamen`, { waitUntil: "networkidle" });
  // The page says when its pages follow a measurement of the content.
  await page.waitForFunction((pending) => !document.querySelector(pending), PAGINATION_PENDING_SELECTOR, { timeout: 30_000 });

  const screen = await page.evaluate(({ rows, lastText }) => {
    const pages = Array.from(document.querySelectorAll<HTMLElement>("main[data-print-document] article"));
    // Shown means inside the page's box: a page cuts what overflows it.
    const shown = (text: string) => pages.some((article) => {
      const box = article.getBoundingClientRect();
      const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.includes(text)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        if (rect.height > 0 && rect.top >= box.top && rect.bottom <= box.bottom) return true;
      }
      return false;
    });
    const missing = Array.from({ length: rows }, (_, index) => `Fila ${index + 1} de la tabla`).filter((text) => !shown(text));
    if (!shown(lastText)) missing.push(lastText);
    const tablePages = pages.filter((article) => article.textContent?.includes("de la tabla")).length;
    return { pages: pages.length, missing, tablePages };
  }, { rows: ROWS, lastText: LAST_TEXT });
  assert.deepEqual(screen.missing, [], "every row and the block after the table are on a page");
  assert.ok(screen.tablePages >= 2, `the table splits across pages (${screen.tablePages})`);

  // The PDF comes with the conclusion.
  const concluded = await call(actor, "POST", `/api/avaluos/${id}/conclude`);
  assert.equal(concluded.status, 200, describeCall("POST conclude", concluded));
  const pdf = await call(actor, "POST", `/api/avaluos/${id}/dictamen/pdf`);
  assert.equal(pdf.status, 200, describeCall("POST dictamen/pdf", pdf));
  const printedPages = (Buffer.from(pdf.body as ArrayBuffer).toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  assert.equal(printedPages, screen.pages, "one PDF page per page of the dictamen");
});

/** Video 8.16, 19:06: a long, narrow table of the alternative methods prints in two halves, page by page, and loses no row. */
test("a long, narrow table of the alternative methods prints in two halves on every page", { skip: !process.env.CHROMIUM_PATH }, async () => {
  const actor = world.a.admin;
  const id = await createValuation(actor, "Mitades E2E");
  const rows = 90;
  const table = (key: string, name: string) => ({
    id: `bloque-${key}`,
    title: name,
    tables: [serializeTableForSave(generatedTable(`tabla-${key}`, name, [figureColumn("N"), figureColumn("YZ")],
      Array.from({ length: rows }, (_, index) => [`${key}${index + 1}`, String((index + 1) * 1000)]), { widthMode: "content" }))],
  });
  const saved = await call(actor, "PUT", `/api/avaluos/${id}/full`, { json: { sections: [
    { id: "costos", label: "ENF. COSTOS", title: "ENF. COSTOS", blocks: [table("c", "Tabla de costos")] },
    { id: "metodosAlternativos", label: "MÉTODOS ALTERNATIVOS", title: "MÉTODOS ALTERNATIVOS", blocks: [table("m", "Tabla de métodos")] },
  ] } });
  assert.equal(saved.status, 200, describeCall("PUT full", saved));

  const launched = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const context = await launched.newContext();
    await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: BASE_URL }]);
    const page = await context.newPage();
    await page.addInitScript("globalThis.__name = (target) => target");
    await page.goto(`${BASE_URL}/avaluos/${id}/dictamen`, { waitUntil: "networkidle" });
    await page.waitForFunction((pending) => !document.querySelector(pending), PAGINATION_PENDING_SELECTOR, { timeout: 30_000 });
    const grids = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLTableElement>("main[data-print-document] article table[data-split-table]")).map((grid) => ({
      halves: grid.hasAttribute("data-table-halves"),
      headers: Array.from(grid.tHead?.rows[0]?.cells ?? []).map((cell) => cell.textContent ?? ""),
      left: Array.from(grid.tBodies[0].rows).map((row) => row.cells[0].textContent ?? ""),
      right: Array.from(grid.tBodies[0].rows).map((row) => row.cells[3]?.textContent ?? "").filter(Boolean),
    })));
    const methods = grids.filter((grid) => grid.left[0]?.startsWith("m"));
    assert.ok(methods.length >= 2, "90 rows take more than a page even in halves");
    assert.ok(methods.every((grid) => grid.halves && grid.headers.filter((text) => text === "YZ").length === 2));
    assert.ok(methods.every((grid) => grid.left.length - grid.right.length <= 1), "each page splits its rows evenly");
    assert.deepEqual(methods.flatMap((grid) => [...grid.left, ...grid.right]), Array.from({ length: rows }, (_, index) => `m${index + 1}`));
    assert.ok(grids.filter((grid) => grid.left[0]?.startsWith("c")).every((grid) => !grid.halves), "the other sections stay as they are");

    // Concluded with the print rules of before, it reprints as it was issued; concluded now, in halves.
    const concluded = await call(actor, "POST", `/api/avaluos/${id}/conclude`);
    assert.equal(concluded.status, 200, describeCall("POST conclude", concluded));
    const halves = async () => {
      await page.goto(`${BASE_URL}/avaluos/${id}/dictamen`, { waitUntil: "networkidle" });
      await page.waitForFunction((pending) => !document.querySelector(pending), PAGINATION_PENDING_SELECTOR, { timeout: 30_000 });
      return page.locator("main[data-print-document] article [data-table-halves]").count();
    };
    assert.ok(await halves() > 0);
    await prisma.versionAvaluo.updateMany({ where: { avaluo: { UIdentificadorPublico: id } }, data: { JConfiguracionCalculo: { dictamenPrintVersion: 1 } } });
    assert.equal(await halves(), 0);
  } finally {
    await launched.close();
  }
});
