/**
 * Video obs1 (14 Dec 2026) in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): the widths of the comparables table of a
 * market, at 1920 and 1366 px. E2E_SHOTS: a folder for the screenshots,
 * named with E2E_SHOT_PREFIX. Invented addresses.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { DEFAULT_FACTOR_SLOTS } from "../../src/features/valuations/calculation/market-types";
import { BASE_URL, call, comparablePayload, createValuation, createWorld, describeCall, marketPayload, prisma, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const PREFIX = process.env.E2E_SHOT_PREFIX ?? "anchos-";
const origin = BASE_URL.replace("127.0.0.1", "localhost");
const TABLE = '[data-table-editor$="-tabla-caracteristicas"]';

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

const shoot = async (target: Page | Locator, name: string) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await target.screenshot({ path: join(SHOTS, `${PREFIX}${name}.png`) });
};

const ok = (label: string, response: Awaited<ReturnType<typeof call>>) => assert.ok(response.status < 300, describeCall(label, response));

const STREETS = [
  "Avenida del Roble Poniente 2, col. Jardines del Ejemplo, fracc. Jardines del Ejemplo, Villa Inventada, Jalisco",
  "Avenida del Cedro 3242, col. Jardines del Ejemplo, fracc. Jardines del Ejemplo, Villa Inventada, Jalisco",
  "Avenida del Roble Poniente 130, col. Jardines del Ejemplo, fracc. Jardines del Ejemplo, Villa Inventada, Jalisco",
  "Calle Paseo de los Fresnos 1, col. Jardines del Ejemplo, fracc. Jardines del Ejemplo, Villa Inventada, Jalisco",
  "Circuito del Encino Oriente, col. Jardines del Ejemplo, Segunda sección, Villa Inventada, Jalisco",
];

/** A market of land for sale with five comparables whose characteristics make a long line. */
async function landMarket(actor: Actor, title: string): Promise<string> {
  const id = await createValuation(actor, title);
  ok("mercado", await call(actor, "PUT", `/api/avaluos/${id}/mercado`, { json: { ...marketPayload, subjectArea: 360, adoptedUnitValue: 9_000, factorSlots: DEFAULT_FACTOR_SLOTS } }));
  for (const [index, location] of STREETS.entries()) {
    ok("comparable", await call(actor, "POST", `/api/avaluos/${id}/mercado/comparables?tipo=TERRENO_VENTA`, {
      json: {
        ...comparablePayload,
        location,
        area: 360 + index * 30,
        price: 3_700_000 + index * 250_000,
        landUse: "AU-I/H-2 (AU/H2-U)",
        shape: "Regular",
        zone: index < 3 ? "Calle Superior" : "Calle Tipo",
        frontage: 12 + index,
        depth: 30,
        topography: index ? "Plano (<6%)" : "Mayor a 5%",
        services: "Completos",
        notes: "El predio contiene rocas y suelo vegetal encima que habría que retirar. Vista panorámica de la ciudad.",
      },
    }));
  }
  return id;
}

async function openMarket(actor: Actor, id: string, width: number): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /MERCADO VENTA/ }).first().click({ timeout: 180_000 });
  await page.locator(TABLE).waitFor({ timeout: 180_000 });
  await page.locator(`${TABLE} tbody tr`).nth(4).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(4_000);
  await page.locator(TABLE).scrollIntoViewIfNeeded();
  return page;
}

/** What the table measures on the screen: its scroller, each header by its name and the row actions. */
const measure = (page: Page) => page.locator(TABLE).evaluate((section) => {
  const scroller = section.querySelector("table")!.parentElement as HTMLElement;
  const headers = Object.fromEntries([...section.querySelectorAll<HTMLElement>("thead th[data-grid-col]")].map((th) => [
    (th.querySelector("input, textarea") as HTMLInputElement | null)?.value ?? th.innerText.trim(),
    Math.round(th.getBoundingClientRect().width),
  ]));
  const actions = [...section.querySelectorAll("tbody tr:first-child button")].find((button) => /Ver ficha/.test(button.textContent ?? ""))?.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  return { headers, overflow: scroller.scrollWidth - scroller.clientWidth, actionsRight: actions ? Math.round(actions.right) : null, viewRight: Math.round(view.right), viewLeft: Math.round(view.left) };
});

for (const width of [1920, 1366]) {
  test(`${width} px: la tabla de comparables cabe y sus acciones se alcanzan`, { skip: SKIP, timeout: 600_000 }, async () => {
    const actor = world.a.valuador;
    const id = await landMarket(actor, `Anchos de comparables ${width}`);
    const page = await openMarket(actor, id, width);
    await shoot(page, `tabla-${width}`);
    const measured = await measure(page);
    assert.equal(measured.overflow, 0, `the table fits at ${width} px: ${JSON.stringify(measured)}`);
    assert.ok(measured.actionsRight !== null && measured.actionsRight <= measured.viewRight, "«Ver ficha» is in view without scrolling");
    // The line of characteristics was 2,377 px wide; the address a third wider than its text.
    assert.ok(measured.headers["CARACTERÍSTICAS"] <= 400, `CARACTERÍSTICAS is cut: ${measured.headers["CARACTERÍSTICAS"]} px`);
    assert.ok(measured.headers["UBICACIÓN"] <= 680, `UBICACIÓN fits its text: ${measured.headers["UBICACIÓN"]} px`);
    // Cut, with the whole text at hand.
    const line = page.locator(TABLE).getByLabel("Texto libre de características, comparable 1");
    assert.match((await line.getAttribute("title")) ?? "", /OBSERVACIONES: El predio contiene rocas/);
    assert.equal(await line.evaluate((input) => getComputedStyle(input).textOverflow), "ellipsis");
    await page.context().close();
  });
}

const header = (page: Page, name: string) => page.locator(`${TABLE} thead th`).filter({ has: page.locator(`textarea[aria-label="Encabezado de la columna ${name}"]`) });
const widthOf = async (page: Page, name: string) => Math.round((await header(page, name).boundingBox())!.width);
const columnMenu = async (page: Page, name: string, item: string | RegExp) => {
  await header(page, name).click({ button: "right" });
  await page.getByRole("menuitem", { name: item }).click();
};
async function saveNow(page: Page) {
  await page.locator("button[data-save-state]:visible").first().click();
  await page.waitForFunction(() => [...document.querySelectorAll("button[data-save-state]")].some((element) => element.getAttribute("data-save-state") === "saved"), null, { timeout: 30_000 });
}

test("«Ancho de columna…» en su ventana, el ancho fijo se conserva y «Autoajustar» lo suelta en un paso", { skip: SKIP, timeout: 600_000 }, async () => {
  const actor = world.a.valuador;
  const id = await landMarket(actor, "Anchos fijos y autoajuste");
  const page = await openMarket(actor, id, 1600);
  let native = 0;
  page.on("dialog", (dialog) => { native += 1; void dialog.dismiss(); });
  const natural = await widthOf(page, "UBICACIÓN");

  // The header's menu offers both, and every menu of the table the one for all its columns.
  await header(page, "UBICACIÓN").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Autoajustar ancho de columna" }).waitFor();
  await page.getByRole("menuitem", { name: "Autoajustar todas las columnas" }).waitFor();
  await page.waitForTimeout(400);
  await shoot(page, "menu-encabezado");
  await page.getByRole("menuitem", { name: "Ancho de columna…" }).click();

  // Its own window, not the browser's; an emptied field is refused instead of dropping the width.
  const dialog = page.locator("[data-column-width-dialog]");
  await dialog.waitFor();
  const field = dialog.getByLabel("Ancho en píxeles");
  await field.fill("");
  await dialog.getByRole("button", { name: "Aplicar ancho" }).click();
  await dialog.getByRole("alert").waitFor();
  await field.fill("180");
  await shoot(page, "ventana-ancho");
  await dialog.getByRole("button", { name: "Aplicar ancho" }).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(native, 0, "no dialog of the browser");
  await page.waitForTimeout(800);
  assert.equal(await widthOf(page, "UBICACIÓN"), 180, "exactly the width typed, though the table fills the page");
  await shoot(page, "ancho-fijo-180");

  // It stays: on what is typed after it, on another section and back, saved and opened again.
  const location = page.locator(TABLE).getByLabel("Ubicación, comparable 1");
  await location.click();
  await location.press("End");
  await location.pressSequentially(" entre Calle Inventada y Privada del Ejemplo");
  await location.press("Tab");
  await page.waitForTimeout(1_500);
  assert.equal(await widthOf(page, "UBICACIÓN"), 180);
  await page.getByRole("tab", { name: /ENF\. COSTOS/ }).first().click();
  await page.waitForTimeout(2_000);
  await page.getByRole("tab", { name: /MERCADO VENTA/ }).first().click();
  await page.locator(`${TABLE} tbody tr`).nth(4).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2_000);
  assert.equal(await widthOf(page, "UBICACIÓN"), 180);
  await saveNow(page);
  await page.reload({ waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /MERCADO VENTA/ }).first().click({ timeout: 180_000 });
  await page.locator(`${TABLE} tbody tr`).nth(4).waitFor({ timeout: 180_000 });
  await page.waitForTimeout(4_000);
  await page.locator(TABLE).scrollIntoViewIfNeeded();
  assert.equal(await widthOf(page, "UBICACIÓN"), 180, "the width given by hand is saved");

  // «Autoajustar ancho de columna»: back to its content, and one Ctrl+Z brings the width back.
  await columnMenu(page, "UBICACIÓN", "Autoajustar ancho de columna");
  await page.waitForTimeout(800);
  assert.ok(await widthOf(page, "UBICACIÓN") > 300, "it follows its content again");
  await page.locator(`${TABLE} input[aria-label="Título de la tabla"], ${TABLE} input`).first().focus();
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(1_000);
  assert.equal(await widthOf(page, "UBICACIÓN"), 180, "one step of undo");

  // «Autoajustar todas las columnas» from a cell's right click, with two widths given.
  await columnMenu(page, "CARACTERÍSTICAS", "Ancho de columna…");
  await dialog.getByLabel("Ancho en píxeles").fill("120");
  await dialog.getByRole("button", { name: "Aplicar ancho" }).click();
  await page.waitForTimeout(800);
  assert.equal(await widthOf(page, "CARACTERÍSTICAS"), 120);
  await page.locator(`${TABLE} tbody tr`).first().locator("td").nth(1).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Autoajustar todas las columnas" }).waitFor();
  await page.getByRole("menuitem", { name: "Autoajustar todas las columnas" }).scrollIntoViewIfNeeded();
  await page.getByRole("menuitem", { name: "Autoajustar todas las columnas" }).hover();
  await page.waitForTimeout(400);
  await shoot(page, "menu-celda");
  await page.getByRole("menuitem", { name: "Autoajustar todas las columnas" }).click();
  await page.waitForTimeout(800);
  assert.ok(await widthOf(page, "UBICACIÓN") > 300 && await widthOf(page, "CARACTERÍSTICAS") > 200, "no column keeps its width");
  assert.ok(Math.abs(await widthOf(page, "UBICACIÓN") - natural) <= 60, "as it was before any width");

  // «Formato de la tabla → Ajustar al contenido»: the table measures what its columns do, no more.
  // On a screen wide enough for all of it.
  await page.setViewportSize({ width: 1920, height: 950 });
  await page.waitForTimeout(1_000);
  const before = await page.locator(`${TABLE} table`).evaluate((table) => Math.round(table.getBoundingClientRect().width));
  await page.locator(TABLE).getByRole("button", { name: "Formato de la tabla" }).click();
  await page.getByLabel("Ancho de la tabla").selectOption("content");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1_000);
  const after = await page.locator(`${TABLE} table`).evaluate((table) => Math.round(table.getBoundingClientRect().width));
  assert.ok(after < before - 40, `the table narrows to its content: ${before} → ${after}`);
  assert.ok(await widthOf(page, "CARACTERÍSTICAS") <= 262, "CARACTERÍSTICAS at its 250 px");
  await shoot(page, "ajustar-al-contenido");

  // A table wider than the screen all the same (a column made wide by hand): the row's actions stay at the visible edge.
  await page.setViewportSize({ width: 1366, height: 950 });
  await columnMenu(page, "UBICACIÓN", "Ancho de columna…");
  await dialog.getByLabel("Ancho en píxeles").fill("1100");
  await dialog.getByRole("button", { name: "Aplicar ancho" }).click();
  await page.waitForTimeout(1_200);
  const wide = await measure(page);
  assert.ok(wide.overflow > 200, `the table scrolls sideways: ${JSON.stringify(wide)}`);
  assert.ok(wide.actionsRight !== null && wide.actionsRight <= wide.viewRight, "«Ver ficha» is still in view");
  await shoot(page, "acciones-a-la-mano-1366");
  assert.equal(native, 0);
  await page.context().close();
});
