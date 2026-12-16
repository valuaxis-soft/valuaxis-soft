/**
 * Video of 15 Dec 2026 («Observación: alineación de recuadros de valores y
 * textos»), in a browser and with the mouse (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped). In «A) Terreno en estudio» of costs: the boxes
 * over the table offer what the ones under it do; a row dragged shows the
 * places a box goes to, joins another box and comes out again to a box of
 * its own; a box alone in its line goes to the left, the centre and the right
 * of it; each group keeps its own frame and width; «Alineación del recuadro»
 * moves the box sharing its line or fitted to what it holds, and «Alineación
 * del texto» places what it holds; «Alineación» of a cell of the calculation
 * shows in its field; the preview prints the same. In the rent
 * market, the two alignments once more. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, addRentMarket, call, costPayload, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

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

/** A valuation with costs and a rent market, open in the editor at 1512 px. */
async function open(section: RegExp): Promise<Page> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Recuadros alineación E2E");
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/costos`, { json: costPayload })).status, 200);
  await addRentMarket(actor, id);
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByText(section).first().click({ timeout: 120_000 });
  // The section's capture is laid in its tables a moment after it shows.
  await page.waitForTimeout(5_000);
  return page;
}

const shoot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

/** The handle pressed and moved enough for the drag to start. */
async function grab(page: Page, selector: string) {
  // In the middle of the window, clear of the bars that stay on top.
  await page.locator(selector).first().evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const box = (await page.locator(selector).first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2 + 8, { steps: 4 });
  await page.waitForTimeout(400);
}

/** Dropped on the middle of a place, which is seen marked first. */
async function dropOn(page: Page, selector: string, shot?: string) {
  const box = (await page.locator(selector).first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 20 });
  await page.waitForTimeout(400);
  if (shot) await shoot(page, shot);
  await page.mouse.up();
  await page.waitForTimeout(900);
}

/** The lines of a group: the id of each box, where it starts, how wide it is and its rows. */
const linesOf = (page: Page, group: string) => page.locator(group).evaluate((element) => [...element.querySelectorAll("[data-box-line-id]")].map((line) => ({
  align: line.getAttribute("data-box-line-align"),
  boxes: [...line.querySelectorAll(":scope > [data-box-editor]")].map((box) => {
    const rect = box.getBoundingClientRect();
    const room = line.getBoundingClientRect();
    return { id: box.getAttribute("data-box-editor")!, left: Math.round(rect.left - room.left), right: Math.round(room.right - rect.right), width: Math.round(rect.width), rows: [...box.querySelectorAll("[data-box-row]")].map((row) => row.getAttribute("data-box-row")!) };
  }),
})));

const chooseInBoxMenu = async (page: Page, group: string, box: string, item: string) => {
  await page.locator(`${group} [data-box-menu="${box}"]`).click();
  await page.locator(item).click();
  await page.waitForTimeout(700);
};

const TOP = '[data-conclusion-boxes="top"][data-boxes-table$="tabla-terreno"]';
const BOTTOM = '[data-conclusion-boxes="bottom"][data-boxes-table$="tabla-terreno"]';

test("costs: the same controls over and under the table, a row out of a box again, a box to every side, each group its frame, both alignments, and the preview the same", { skip: SKIP, timeout: 420_000 }, async () => {
  const page = await open(/ENF\. COSTOS/);
  const top = page.locator(TOP);
  const bottom = page.locator(BOTTOM);
  await top.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 250);
  await page.waitForTimeout(500);

  // 1. The group over the table offers what the one under it does.
  const controls = (group: string) => page.locator(`${group} > header`).evaluate((header) => [...header.querySelectorAll("button, select")].map((control) => (control.getAttribute("aria-label") || control.textContent || "").trim().replace(" de arriba de la tabla", "").replace(" de esta tabla", "")));
  assert.deepEqual(await controls(TOP), await controls(BOTTOM));
  assert.ok((await controls(TOP)).includes("Agregar recuadro de valores"));
  await shoot(page, "01-mismos-controles-arriba-y-abajo");
  await top.locator("[data-add-conclusion-box]").click();
  await page.keyboard.type("Dato inventado");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
  assert.equal((await linesOf(page, TOP)).flatMap((line) => line.boxes).length, 3, "a box of his own over the table");
  // Taken out with the trash of the group, only the ones over the table, and back with «Deshacer».
  await top.locator("[data-boxes-remove-all]").click();
  await page.getByRole("button", { name: "Quitar los recuadros", exact: true }).click();
  await page.waitForTimeout(800);
  assert.equal(await page.locator(TOP).count(), 0, "the group over the table is gone");
  assert.equal((await linesOf(page, BOTTOM)).flatMap((line) => line.boxes).length, 3, "the ones under the table stay");
  for (let step = 0; step < 3; step += 1) await bottom.locator("[data-boxes-undo]").click();
  await page.waitForTimeout(800);
  assert.deepEqual((await linesOf(page, TOP)).map((line) => line.boxes.map((box) => box.id)), [["lote-tipo", "valor-mercado"]]);

  // 3. Each group keeps its own frame and width.
  await top.locator("[data-box-frame-select]").selectOption("medium");
  await page.waitForTimeout(600);
  assert.equal(await bottom.locator("[data-box-frame-select]").inputValue(), "", "the frame of the group under the table is not touched");
  await bottom.locator("[data-box-frame-select]").selectOption("none");
  await page.waitForTimeout(600);
  assert.equal(await top.locator("[data-box-frame-select]").inputValue(), "medium");
  assert.equal(await top.locator("[data-box-editor]").first().evaluate((element) => getComputedStyle(element).borderTopWidth), "2px");
  await shoot(page, "03-marco-medio-arriba-sin-marco-abajo");

  // 2. A row dragged shows the places too; it joins the other box and comes out again.
  await grab(page, `${TOP} [data-sortable-handle="lote-tipo.0"]`);
  assert.ok(await page.locator(`${TOP} [data-box-new-line] [data-box-zone]`).count() >= 6, "the lines of its own show while a row is dragged");
  assert.equal(await page.locator(`${TOP} [data-box-line-room] [data-box-zone]`).count(), 3, "and the three sides of the line");
  await dropOn(page, `${TOP} [data-box-row="valor-mercado.0"]`, "04-arrastrar-renglon-muestra-zonas");
  assert.deepEqual((await linesOf(page, TOP)).map((line) => line.boxes.map((box) => box.rows)), [[["lote-tipo.0", "valor-mercado.0"]]], "joined to the other box");
  await grab(page, `${TOP} [data-sortable-handle="lote-tipo.0"]`);
  await dropOn(page, `${TOP} [data-box-line-room] [data-box-zone$="|start"]`, "05-sacar-renglon-a-la-izquierda");
  let lines = await linesOf(page, TOP);
  assert.deepEqual(lines.map((line) => line.boxes.map((box) => box.rows)), [[["lote-tipo.0"], ["valor-mercado.0"]]], "out again, in a box of its own at the left of the line");
  const own = lines[0].boxes[0].id;

  // By the handle of its only row, to a line of its own in the centre; then to the left and to the right of that line.
  await grab(page, `${TOP} [data-box-editor="${own}"] [data-sortable-handle]`);
  await dropOn(page, `${TOP} [data-box-new-line="final"] [data-box-zone$="|center"]`, "07-renglon-unico-a-renglon-propio-centro");
  lines = await linesOf(page, TOP);
  assert.equal(lines.length, 2);
  assert.equal(lines[1].align, "center");
  assert.ok(Math.abs(lines[1].boxes[0].left - lines[1].boxes[0].right) < 4, "in the middle of its line");
  await grab(page, `${TOP} [data-box-grip="${own}"]`);
  await dropOn(page, `${TOP} [data-box-line-id] >> nth=-1 >> [data-box-zone$="|start"]`, "08-regresar-a-la-izquierda-en-su-renglon");
  lines = await linesOf(page, TOP);
  assert.equal(lines[1].boxes[0].left, 0, "back at the left («lo moví al centro y ya no pude regresarlo»)");
  await grab(page, `${TOP} [data-box-grip="${own}"]`);
  await dropOn(page, `${TOP} [data-box-line-id] >> nth=-1 >> [data-box-zone$="|end"]`);
  lines = await linesOf(page, TOP);
  assert.equal(lines[1].boxes[0].right, 0, "and at the right");
  // And into the line of the other box again.
  await grab(page, `${TOP} [data-box-grip="${own}"]`);
  await dropOn(page, `${TOP} [data-box-line-id] >> nth=0 >> [data-box-zone$="|start"]`, "10-unir-al-renglon-del-otro");
  lines = await linesOf(page, TOP);
  assert.deepEqual(lines.map((line) => line.boxes.map((box) => box.id)), [[own, "valor-mercado"]]);

  // 4. «Alineación del recuadro», sharing the line («Repartir el renglón») and fitted («Ajustar al contenido»).
  for (const fitted of [false, true]) {
    if (fitted) {
      await top.locator("[data-box-width-select]").selectOption("fit");
      await page.waitForTimeout(600);
      assert.equal(await bottom.locator("[data-box-width-select]").inputValue(), "", "the width of the group under the table is not touched");
    }
    await chooseInBoxMenu(page, TOP, own, '[data-box-align-item="end"]');
    let line = (await linesOf(page, TOP))[0];
    assert.equal(line.boxes.at(-1)!.id, own);
    assert.equal(line.boxes.at(-1)!.right, 0, `at the right (${fitted ? "fitted" : "shared"})`);
    await chooseInBoxMenu(page, TOP, own, '[data-box-align-item="start"]');
    line = (await linesOf(page, TOP))[0];
    assert.equal(line.boxes[0].id, own);
    assert.equal(line.boxes[0].left, 0, `at the left (${fitted ? "fitted" : "shared"})`);
    await shoot(page, `11-alineacion-recuadro-izquierda-${fitted ? "ajustar" : "repartir"}`);
  }
  // Fitted, the centre too: with room on both sides.
  await chooseInBoxMenu(page, TOP, own, '[data-box-align-item="center"]');
  const centred = (await linesOf(page, TOP))[0].boxes.find((box) => box.id === own)!;
  assert.ok(centred.left > 40 && centred.right > 40, "in the middle, off both ends");
  await chooseInBoxMenu(page, TOP, own, '[data-box-align-item="start"]');

  // «Alineación del texto»: what a box wider than what it holds shows at its left or in its middle.
  await bottom.scrollIntoViewIfNeeded();
  const inside = (box: string) => bottom.locator(`[data-box-editor="${box}"]`).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const label = element.querySelector("[data-box-row] textarea")!.getBoundingClientRect();
    const value = element.querySelector("[data-box-row] [data-box-calculated-figure], [data-box-row] [data-capture-slot]")!.getBoundingClientRect();
    return { left: Math.round(label.left - rect.left), right: Math.round(rect.right - value.right) };
  });
  const asAlways = await inside("superficie");
  await chooseInBoxMenu(page, BOTTOM, "superficie", '[data-box-text-item="start"]');
  await chooseInBoxMenu(page, BOTTOM, "medio", '[data-box-text-item="center"]');
  const left = await inside("superficie");
  // As always, the name fills the box and its figure ends at the right; at the left, the figure follows the name.
  assert.ok(left.left < 40 && left.right > asAlways.right + 100, `the text at the left of its box (its figure ${left.right} px from the right end, it was ${asAlways.right})`);
  const middle = await inside("medio");
  assert.ok(middle.left > 100 && middle.right > 100, "the text in the middle of its box");
  await shoot(page, "13-alineacion-texto-izquierda-y-centro-editor");
  // The right click of a row offers both, as a table offers its «Alineación».
  await bottom.locator('[data-box-row="valor.0"]').click({ button: "right", position: { x: 40, y: 8 } });
  const offered = await page.getByRole("menuitem").allInnerTexts();
  for (const name of ["Alineación del recuadro", "Alineación del texto"]) assert.ok(offered.some((text) => text.trim() === name), name);
  await page.keyboard.press("Escape");

  // «Alineación» of a cell the calculation captures in shows in its field, as it prints («centro… no se centró»).
  const cell = page.locator('[data-generated-table$="tabla-terreno"] tbody td[data-cell]').nth(3);
  await cell.evaluate((element) => element.scrollIntoView({ block: "center" }));
  for (const [name, align] of [["Centro", "center"], ["Izquierda", "left"]] as const) {
    await cell.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Alineación" }).hover();
    await page.getByRole("menuitem", { name, exact: true }).click();
    await page.waitForTimeout(600);
    assert.equal(await cell.locator("input").first().evaluate((element) => getComputedStyle(element).textAlign), align, `the field of the cell, ${name}`);
  }
  await shoot(page, "14-alineacion-celda-del-calculo");

  // The preview prints what the editor shows.
  await page.getByRole("button", { name: "Vista previa" }).click();
  await page.locator("[data-table-summary]").first().waitFor({ timeout: 90_000 });
  await page.waitForTimeout(2_000);
  const printedCell = await page.evaluate(() => {
    // The row of the land's fraction, by its «Valor Parcial».
    const row = [...document.querySelectorAll("table tbody tr")].find((item) => item.querySelectorAll("td").length > 8 && /300,000/.test(item.textContent ?? ""));
    return row ? getComputedStyle(row.querySelectorAll("td")[3]).textAlign : null;
  });
  assert.equal(printedCell, "left", "the cell prints where its field shows it");
  const printed = await page.evaluate(() => [...document.querySelectorAll("[data-table-summary]")].slice(0, 2).map((group) => [...group.querySelectorAll("[data-conclusion-box]")].map((box) => {
    const rect = box.getBoundingClientRect();
    const room = group.getBoundingClientRect();
    const rows = box.querySelector("table")!.getBoundingClientRect();
    return { id: box.getAttribute("data-conclusion-box"), left: Math.round(rect.left - room.left), right: Math.round(room.right - rect.right), frame: getComputedStyle(box).borderTopWidth, textLeft: Math.round(rows.left - rect.left), textRight: Math.round(rect.right - rows.right) };
  })));
  await page.locator("[data-table-summary]").first().scrollIntoViewIfNeeded();
  await shoot(page, "15-vista-previa-costos");
  const [over, under] = printed;
  assert.deepEqual(over.map((box) => box.id), [own, "valor-mercado"]);
  assert.equal(over[0].left, 0, "the box placed at the left prints at the left");
  assert.equal(over[1].right, 0);
  assert.deepEqual(over.map((box) => box.frame), ["2px", "2px"], "the group over the table, its frame");
  assert.deepEqual(under.map((box) => box.frame), ["0px", "0px", "0px"], "the group under it, none");
  const [superficie, medio] = under;
  assert.ok(superficie.textLeft <= 2 && superficie.textRight > 40, "«Superficie valuada» prints at the left of its box");
  assert.ok(Math.abs(medio.textLeft - medio.textRight) <= 3 && medio.textLeft > 20, "«Valor Unitario Medio» prints in the middle of its box");
  await page.context().close();
});

test("rent market: «Alineación del recuadro» and «Alineación del texto» of a box, in the editor and in the preview", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(/MERCADO RENTAS/);
  const row = page.locator("[data-box-row]").filter({ has: page.locator("textarea[aria-label='Etiqueta Superficie rentable del sujeto (m²):']") }).first();
  await row.scrollIntoViewIfNeeded();
  const group = row.locator("xpath=ancestor::section[@data-conclusion-boxes][1]");
  const table = await group.getAttribute("data-boxes-table");
  const position = await group.getAttribute("data-conclusion-boxes");
  const GROUP = `[data-conclusion-boxes="${position}"][data-boxes-table="${table}"]`;
  const box = (await row.locator("xpath=ancestor::*[@data-box-editor][1]").getAttribute("data-box-editor"))!;
  const lineOf = async () => (await linesOf(page, GROUP)).find((line) => line.boxes.some((item) => item.id === box))!;
  const shared = (await lineOf()).boxes.length > 1;
  await chooseInBoxMenu(page, GROUP, box, '[data-box-align-item="end"]');
  let line = await lineOf();
  assert.equal(line.boxes.at(-1)!.id, box);
  assert.equal(line.boxes.at(-1)!.right, 0, "at the right of its line");
  await chooseInBoxMenu(page, GROUP, box, '[data-box-align-item="start"]');
  line = await lineOf();
  assert.equal(line.boxes[0].id, box);
  assert.equal(line.boxes[0].left, 0, "at the left of its line");
  await chooseInBoxMenu(page, GROUP, box, '[data-box-text-item="center"]');
  assert.equal(await page.locator(`${GROUP} [data-box-editor="${box}"]`).getAttribute("data-box-text"), "center");
  await shoot(page, `20-rentas-alineaciones-editor-${shared ? "renglon-compartido" : "renglon-propio"}`);

  await page.getByRole("button", { name: "Vista previa" }).click();
  const printed = page.locator("[data-conclusion-box]").filter({ hasText: "Superficie rentable del sujeto (m²):" }).first();
  await printed.waitFor({ timeout: 90_000 });
  await printed.scrollIntoViewIfNeeded();
  await shoot(page, "21-rentas-alineaciones-vista-previa");
  assert.equal(await printed.getAttribute("data-box-text"), "center");
  const place = await printed.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const room = element.parentElement!.getBoundingClientRect();
    return { left: Math.round(rect.left - room.left), first: element.parentElement!.firstElementChild === element };
  });
  assert.ok(place.first && place.left === 0, "printed at the left of its line");
  await page.context().close();
});
