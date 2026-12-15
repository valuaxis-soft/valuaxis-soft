/**
 * A column with cells to fill in a table set to «Ajustar al contenido», in a
 * browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): the
 * «Datos Generales» of a valuation started from the base template «Equipo y
 * maquinaria» showed «Dato» 60 px wide (15 Dec 2026). E2E_SHOTS: a folder for
 * the screenshots, named with E2E_SHOT_PREFIX. Invented names.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { EDITOR_WRITING_COLUMN_PX } from "../../src/features/valuations/services/table-editor-widths";
import { BASE_URL, call, createWorld, describeCall, prisma, valuationCatalogIds, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const PREFIX = process.env.E2E_SHOT_PREFIX ?? "ancho-minimo-";
const origin = BASE_URL.replace("127.0.0.1", "localhost");
/** The only table of the template fitted to its content. */
const FITTED = '[data-table-editor]:has(table[data-width-mode="content"])';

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

/** A valuation of an automobile started from the base template «Equipo y maquinaria», as «Nuevo avalúo» sends it. */
async function machineryValuation(actor: Actor): Promise<string> {
  const type = await prisma.tipoInmueble.findUniqueOrThrow({ where: { SClave: "MAQUINARIA_EQUIPO" } });
  const response = await call(actor, "POST", "/api/avaluos", {
    json: {
      title: "Automóvil inventado", clientName: "Cliente Inventado", ...(await valuationCatalogIds()),
      propertyTypeId: type.IdTipoInmueble, baseTemplate: "EQUIPO_MAQUINARIA", appraisalClass: "MAQUINARIA", essence: "Automóvil",
    },
  });
  assert.equal(response.status, 201, describeCall("POST /api/avaluos", response));
  return String(response.data.publicId);
}

/** What every table of the section measures on the screen: its width, the room it has and each header by its name. */
const measure = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-table-editor]")].flatMap((section) => {
  const table = section.querySelector<HTMLElement>("table[data-width-mode]");
  if (!table) return [];
  const scroller = table.parentElement as HTMLElement;
  return [{
    mode: table.getAttribute("data-width-mode"),
    table: Math.round(table.getBoundingClientRect().width),
    room: Math.round(scroller.getBoundingClientRect().width),
    overflow: scroller.scrollWidth - scroller.clientWidth,
    headers: Object.fromEntries([...section.querySelectorAll<HTMLElement>("thead th[data-grid-col]")].map((th) => [
      (th.querySelector("textarea, input") as HTMLTextAreaElement | null)?.value ?? th.innerText.trim(),
      Math.round(th.getBoundingClientRect().width),
    ])),
  }];
}));

const write = async (page: Page, row: number, text: string) => {
  await page.locator(`${FITTED} td[data-grid-row="${row}"][data-grid-col="1"] input`).first().fill(text);
  await page.keyboard.press("Tab");
  await page.waitForTimeout(400);
};

test("«Datos Generales» de la plantilla base de maquinaria: «Dato» vacía tiene ancho para escribir y, llena, sigue a su contenido", { skip: SKIP, timeout: 600_000 }, async () => {
  const actor = world.a.valuador;
  const id = await machineryValuation(actor);
  const context = await browser!.newContext({ viewport: { width: 1512, height: 900 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.locator("[data-section-strip] button", { hasText: /\. DATOS$/ }).first().click({ timeout: 180_000 });
  await page.locator(FITTED).first().waitFor({ timeout: 180_000 });
  await page.waitForTimeout(3_000);
  await page.locator(FITTED).first().scrollIntoViewIfNeeded();

  const fitted = async () => (await measure(page)).find((table) => table.mode === "content")!;
  const pageWide = async () => (await measure(page)).filter((table) => table.mode === "page");
  const empty = await fitted();
  await shoot(page, "datos-generales-vacia");
  // It measured 157 and 60 px: five characters of room in every cell of data.
  assert.ok(empty.headers["Dato"] >= EDITOR_WRITING_COLUMN_PX, `«Dato» has room to write: ${JSON.stringify(empty)}`);
  assert.ok(empty.headers["Concepto"] < 200, `«Concepto» is as wide as its names: ${JSON.stringify(empty)}`);
  assert.ok(empty.table < empty.room && empty.overflow === 0, `still fitted to its content, not to the page: ${JSON.stringify(empty)}`);
  // The tables at the width of the page are as they were.
  const others = await pageWide();
  assert.ok(others.length > 0 && others.every((table) => table.table === table.room), JSON.stringify(others));

  // The first datum written leaves the rest of the column with its room.
  await write(page, 0, "Sí");
  assert.ok((await fitted()).headers["Dato"] >= EDITOR_WRITING_COLUMN_PX, "three cells are still to fill");
  // Filled, the column follows what it holds, as «Ajustar al contenido» always did: narrower with short data, wider with long.
  for (const row of [1, 2, 3]) await write(page, row, "No");
  const short = await fitted();
  await shoot(page, "datos-generales-llena-corta");
  assert.ok(short.headers["Dato"] < 80, `filled with short data it is as narrow as before: ${JSON.stringify(short)}`);
  await write(page, 3, "Avenida Inventada 1234, colonia Ejemplo, Villa Inventada");
  const long = await fitted();
  await shoot(page, "datos-generales-llena-larga");
  assert.ok(long.headers["Dato"] > 350, `and as wide as its longest line: ${JSON.stringify(long)}`);
  assert.deepEqual(await pageWide(), others, "nothing else moved");
  await context.close();
});
