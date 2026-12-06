/**
 * The carátula of videos 9.6 and 9.7, in a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped): the zoom of «Encuadre en la
 * carátula» follows the mouse without jumping and the panel stays where it
 * is; the title prints as written; «Encabezado del documento» shows the
 * firm's data; a caption takes bold with Ctrl+B and prints it; «Datos del
 * despacho» says what is not saved and the valuation reads what is; and
 * «Diseño del subbloque», chosen in the ⋯, says when the list serves. `E2E_SHOTS=<carpeta>`
 * keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import sharp from "sharp";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, call, createValuation, createWorld, describeCall, prisma, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;

let world: World;
let browser: Browser | null = null;
let valuationId = "";

const FIRM = { address: "Calle Inventada 2046, Col. Ficticia, Guadalajara, Jalisco", phone: "3312345678", email: "despacho@ejemplo.test" };
const TITLE = "Automóvil SUV, marca Ficticia, submarca Prueba, modelo 2021";

before(async () => {
  if (SKIP) return;
  await waitForServer();
  world = await createWorld();
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
  const firm = await call(world.a.admin, "GET", "/api/organizacion/despacho");
  const saved = await call(world.a.admin, "PUT", "/api/organizacion/despacho", {
    json: { legalName: "Despacho Ficticio de Prueba", rfc: "", address: FIRM.address, phone: FIRM.phone, email: FIRM.email, signers: [], validityMonths: 6, folioPrefix: firm.data.folioPrefix },
  });
  assert.equal(saved.status, 200, describeCall("firm data (setup)", saved));
  valuationId = await createValuation(world.a.admin, "Carátula E2E");
  // A wide photograph, as a vehicle's: filling the box it pans sideways only until it is zoomed in.
  const png = await sharp({ create: { width: 1600, height: 420, channels: 3, background: "#5b7083" } }).png().toBuffer();
  const form = new FormData();
  form.set("file", new File([new Uint8Array(png)], "vehiculo.png", { type: "image/png" }));
  const uploaded = await call(world.a.admin, "POST", `/api/avaluos/${valuationId}/caratula/imagen-principal`, { form });
  assert.equal(uploaded.status, 201, describeCall("cover image (setup)", uploaded));
});
after(async () => {
  await browser?.close();
  await prisma.$disconnect();
});

async function open(actor: Actor, path: string): Promise<Page> {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  return page;
}

async function openEditor(): Promise<Page> {
  const page = await open(world.a.admin, `/workspace?id=${valuationId}`);
  // The test before left its page open: this one takes the valuation over, as «Continuar aquí» does.
  const takeOver = page.getByRole("button", { name: "Continuar aquí" });
  await Promise.race([page.locator("[data-cover-image]").waitFor({ timeout: 120_000 }), takeOver.waitFor({ timeout: 120_000 })]);
  if (await takeOver.isVisible()) await takeOver.click();
  await page.locator("[data-cover-image]").waitFor({ timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 60_000 });
  return page;
}

const shoot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test("the zoom follows the mouse from 100 % to 150 % without jumping back, and the panel keeps its place", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await openEditor();
  const row = page.locator("[data-cover-image]");
  await row.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Encuadre de la imagen principal" }).click();
  const panel = page.locator("[data-cover-image-framing]");
  await panel.waitFor();
  const zoom = panel.locator("#caratula-imagen-tamano");
  const slider = (await zoom.boundingBox())!;
  // 50–200 in steps of 5: 100 % is a third of the way.
  const at = (scale: number) => slider.x + 8 + ((slider.width - 16) * (scale - 50)) / 150;
  await page.mouse.move(at(100), slider.y + slider.height / 2);
  await page.mouse.down();
  const seen: number[] = [];
  const places: number[] = [];
  for (let scale = 100; scale <= 150; scale += 1) {
    await page.mouse.move(at(scale), slider.y + slider.height / 2, { steps: 2 });
    await page.waitForTimeout(40);
    seen.push(Number(await zoom.inputValue()));
    places.push(Math.round((await panel.boundingBox())!.y));
    if (scale === 120) await shoot(page, "97-02-despues-zoom-120-panel-quieto");
  }
  await page.mouse.up();
  // As the mouse goes right the zoom never goes back, and the panel never moves.
  for (let index = 1; index < seen.length; index += 1) assert.ok(seen[index] >= seen[index - 1], `the zoom went back: ${seen.join(",")}`);
  assert.ok(seen.at(-1)! >= 145, `the zoom reached ${seen.at(-1)}`);
  assert.equal(new Set(places).size, 1, `the panel moved: ${[...new Set(places)].join(",")}`);
  await shoot(page, "97-02-despues-zoom-150");
  await page.keyboard.press("Escape");
  await page.context().close();
});

test("the title prints as written, the header shows the firm's data, and a caption takes bold with Ctrl+B", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await openEditor();
  // The title of the property, in capitals and small letters.
  const title = page.locator('[data-cover-field="Título del bien"] input');
  await title.fill(TITLE);
  // The firm's data where the valuation has none: in the tab «Configuración» (video 9.16, 0:40).
  await page.getByRole("tab", { name: "Configuración" }).click();
  await page.getByText("Encabezado del documento").first().click();
  const address = page.getByRole("textbox", { name: "Dirección del encabezado" });
  await address.waitFor();
  assert.equal(await address.inputValue(), FIRM.address);
  assert.equal(await page.getByRole("textbox", { name: "Correo" }).first().inputValue(), FIRM.email);
  await address.scrollIntoViewIfNeeded();
  await shoot(page, "97-19-despues-encabezado-con-datos-del-despacho");

  // A caption in bold, with the keys, back in the carátula.
  await page.getByRole("tab", { name: /CARATULA|Carátula/i }).first().click();
  const row = page.locator("[data-cover-image]");
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Agregar leyenda" }).click();
  const caption = row.getByRole("textbox", { name: "Leyenda 1" });
  await caption.fill("Vista lateral del vehículo");
  await caption.press("ControlOrMeta+a");
  await caption.press("ControlOrMeta+b");
  await row.locator("[data-text-marks-preview] strong").waitFor({ timeout: 10_000 });
  assert.equal(await caption.inputValue(), "Vista lateral del vehículo", "the field shows the text, not its tags");
  // Italics from the right-click menu, on the same words.
  await caption.press("ControlOrMeta+a");
  await caption.click({ button: "right" });
  await page.locator("[data-caption-mark='italic']").click();
  await row.locator("[data-text-marks-preview] em").waitFor({ timeout: 10_000 });
  await shoot(page, "96-26-despues-leyenda-en-negrita-y-cursiva");

  await page.getByRole("button", { name: "Vista previa" }).click();
  const printedTitle = page.locator("[data-cover-title]:visible").first();
  await printedTitle.waitFor({ timeout: 60_000 });
  assert.equal(await printedTitle.evaluate((element) => getComputedStyle(element).textTransform), "none");
  assert.equal((await printedTitle.innerText()).trim(), TITLE);
  const printedCaption = page.locator("p:visible", { hasText: "Vista lateral del vehículo" }).first();
  assert.equal(await printedCaption.locator("strong").count() > 0, true, "the caption prints bold");
  assert.equal(await printedCaption.locator("em").count() > 0, true, "and italic");
  await printedTitle.scrollIntoViewIfNeeded();
  await shoot(page, "97-01-despues-titulo-como-se-escribio");
  await page.context().close();
});

test("«Datos del despacho» says what is not saved, saves at the first click, and the valuation's header reads it", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(world.a.admin, "/organizacion/despacho");
  const legalName = page.locator("#firm-legal-name");
  await legalName.waitFor({ timeout: 120_000 });
  await legalName.fill("Ing. Nombre Ficticio Apellido");
  const bar = page.locator("[data-firm-save-bar='pendiente']");
  await bar.waitFor({ timeout: 5_000 });
  // At the top of the page the bar is in sight, with its button.
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.ok(await bar.getByRole("button", { name: "Guardar datos del despacho" }).isVisible());
  await shoot(page, "97-04-despues-aviso-de-cambios-sin-guardar");
  await bar.getByRole("button", { name: "Guardar datos del despacho" }).click();
  await page.getByText("Datos del despacho guardados.").waitFor({ timeout: 30_000 });
  await page.locator("[data-firm-save-bar='guardado']").waitFor();
  const stored = await call(world.a.admin, "GET", "/api/organizacion/despacho");
  assert.equal(stored.data.legalName, "Ing. Nombre Ficticio Apellido");

  // Back to the valuation: its header prints the new name.
  await page.goto(page.url().replace("/organizacion/despacho", `/workspace?id=${valuationId}`), { waitUntil: "domcontentloaded" });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  await page.getByRole("button", { name: "Vista previa" }).click();
  const header = page.locator("[data-document-preview-header]:visible").first();
  await header.waitFor({ timeout: 60_000 });
  assert.match(await header.innerText(), /Ing\. Nombre Ficticio Apellido/);
  await header.scrollIntoViewIfNeeded();
  await shoot(page, "97-04-despues-encabezado-con-el-nombre-nuevo");
  await page.context().close();
});

test("«Diseño del subbloque» says when the list of one column serves", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await openEditor();
  // A subbloque of its own, wherever the template has none.
  const add = page.locator("[data-structural-action='subblock']:not([disabled])").first();
  await add.scrollIntoViewIfNeeded();
  await add.click();
  // Video 9.17, 10:37: the technical list is chosen in the subbloque's ⋯; the design button shows only on one that prints so.
  assert.equal(await page.getByRole("button", { name: "Diseño del subbloque" }).count(), 0);
  const menu = page.getByRole("button", { name: /^Copiar o mover el subbloque/ }).last();
  await menu.scrollIntoViewIfNeeded();
  await menu.click();
  await page.locator("[data-technical-list-item]").click();
  // A choice of the menu keeps it open: it closes as any menu.
  await page.keyboard.press("Escape");
  const design = page.getByRole("button", { name: "Diseño del subbloque" }).first();
  await design.scrollIntoViewIfNeeded();
  await design.click();
  const help = page.locator("[data-subblock-design-help]");
  await help.waitFor();
  assert.match(await help.innerText(), /ficha técnica de una máquina o un vehículo/);
  await shoot(page, "97-13-despues-diseno-del-subbloque-explicado");
  await page.context().close();
});
