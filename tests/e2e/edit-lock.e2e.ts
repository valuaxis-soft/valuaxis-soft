/**
 * One person editing a valuation at a time (video 9.3, 00:00), in a browser
 * (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): somebody else is
 * denied with who is inside; the same person goes on in another tab and the
 * first one pauses with what was written; F5 does not leave oneself out.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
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

async function signIn(actor: Actor): Promise<BrowserContext> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 900 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  await context.addInitScript("globalThis.__name = (target) => target");
  return context;
}

const inside = (page: Page) => page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 60_000 });
const screen = (page: Page, kind: string) => page.locator(`[data-edit-lock-screen="${kind}"]`);
async function open(page: Page, id: string) {
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
}
const titleField = (page: Page) => page.getByLabel("Título del bien").first();

test("another person is denied with who is inside, without the editor, and enters once the first one leaves", { skip: SKIP, timeout: 240_000 }, async () => {
  const id = await createValuation(world.a.valuador, "Candado E2E");
  const first = await signIn(world.a.valuador);
  const second = await signIn(world.a.admin);
  const pageA = await first.newPage();
  await open(pageA, id);
  await inside(pageA);

  const pageB = await second.newPage();
  await open(pageB, id);
  await screen(pageB, "taken").waitFor({ timeout: 60_000 });
  const text = await screen(pageB, "taken").innerText();
  assert.match(text, /Acceso denegado: otro usuario está dentro de este avalúo en este momento/);
  assert.match(text, /E2E VALUADOR/);
  assert.match(text, /Está dentro desde hoy a las/);
  assert.equal(await pageB.locator("[data-valuation-workspace]").count(), 0, "no editor");
  // «Reintentar» while she is inside says the same.
  await pageB.waitForLoadState("networkidle");
  await pageB.locator('[data-edit-lock-action="reintentar"]').click();
  await pageB.waitForTimeout(800);
  assert.equal(await screen(pageB, "taken").count(), 1);

  // F5 of the one inside: in again, and the other one still out.
  await pageA.reload({ waitUntil: "domcontentloaded" });
  await inside(pageA);
  assert.equal(await pageA.locator("[data-edit-lock-screen]").count(), 0, "a reload does not deny oneself");
  await pageB.reload({ waitUntil: "domcontentloaded" });
  await screen(pageB, "taken").waitFor({ timeout: 30_000 });

  // Out through the app, and «Reintentar» enters.
  await pageA.locator('[aria-label^="Volver"]').first().click();
  await pageA.waitForURL((url) => !url.pathname.startsWith("/workspace"), { timeout: 60_000 });
  await pageA.waitForTimeout(600);
  await pageB.locator('[data-edit-lock-action="reintentar"]').click();
  await inside(pageB);
  await first.close();
  await second.close();
});

test("the same person in another tab: «Continuar aquí» saves the first one, pauses it and keeps what it writes", { skip: SKIP, timeout: 240_000 }, async () => {
  const id = await createValuation(world.a.valuador, "Dos pestañas E2E");
  const context = await signIn(world.a.valuador);
  const one = await context.newPage();
  await open(one, id);
  await inside(one);
  await titleField(one).fill("Escrito en la primera");

  const two = await context.newPage();
  await open(two, id);
  await screen(two, "taken").waitFor({ timeout: 60_000 });
  assert.match(await screen(two, "taken").innerText(), /Ya tienes abierto este avalúo en otra pestaña o equipo/);
  await two.locator('[data-edit-lock-action="continuar"]').click();
  await inside(two);
  assert.equal(await titleField(two).inputValue(), "Escrito en la primera", "the first tab saved it before pausing");
  await screen(one, "taken").waitFor({ timeout: 30_000 });
  assert.match(await screen(one, "taken").innerText(), /En pausa: continuaste este avalúo en otra pestaña/);
  assert.equal(await titleField(one).inputValue(), "Escrito en la primera", "still there, under the pause");

  // Back to the first one: what the second saved is what it shows.
  await titleField(two).fill("Escrito en la segunda");
  await one.locator('[data-edit-lock-action="continuar"]').click();
  await inside(one);
  assert.equal(await titleField(one).inputValue(), "Escrito en la segunda");
  await screen(two, "taken").waitFor({ timeout: 30_000 });
  const stored = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
  assert.equal(stored.STitulo, "Escrito en la segunda", "the title of the document is the list's");
  await context.close();
});

test("on another computer it cannot save first: the page left out pauses with its changes and offers them on coming back", { skip: SKIP, timeout: 240_000 }, async () => {
  const id = await createValuation(world.a.valuador, "Dos equipos E2E");
  const office = await signIn(world.a.valuador);
  const home = await signIn(world.a.valuador);
  const one = await office.newPage();
  await open(one, id);
  await inside(one);
  await titleField(one).click();
  await titleField(one).pressSequentially(" sin guardar");
  const written = await titleField(one).inputValue();
  const two = await home.newPage();
  await open(two, id);
  await two.locator('[data-edit-lock-action="continuar"]').click({ timeout: 60_000 });
  await inside(two);
  // Its next save (or heartbeat) is refused: paused, nothing lost, nothing written over.
  await screen(one, "taken").waitFor({ timeout: 60_000 });
  assert.equal(await titleField(one).inputValue(), written);
  await one.locator('[data-edit-lock-action="continuar"]').click();
  await inside(one);
  await one.locator("[data-local-draft]").waitFor({ timeout: 30_000 });
  await one.getByRole("button", { name: "Restaurar cambios" }).click();
  assert.equal(await titleField(one).inputValue(), written);
  await office.close();
  await home.close();
});

test("an administrator lets it go: the one inside pauses; the preview window and a concluded one take no lock", { skip: SKIP, timeout: 240_000 }, async () => {
  const id = await createValuation(world.a.valuador, "Liberar E2E");
  const first = await signIn(world.a.valuador);
  const admin = await signIn(world.a.admin);
  const one = await first.newPage();
  await open(one, id);
  await inside(one);
  const preview = await admin.newPage();
  await preview.goto(`${origin}/workspace/preview-window?id=${id}`, { waitUntil: "domcontentloaded" });
  await preview.goto(`${origin}/avaluos/${id}/dictamen`, { waitUntil: "domcontentloaded" });
  assert.equal(await preview.locator("[data-edit-lock-screen]").count(), 0);

  const two = await admin.newPage();
  await open(two, id);
  const letGo = two.getByRole("button", { name: "Liberar y entrar" });
  // The denied screen comes from the server: its button answers once the page is ready.
  await assert.doesNotReject(async () => {
    for (let turn = 0; turn < 30 && !(await letGo.isVisible()); turn += 1) {
      await two.locator('[data-edit-lock-action="liberar"]').click({ timeout: 60_000 });
      await two.waitForTimeout(1000);
    }
  });
  await letGo.click();
  await inside(two);
  await screen(one, "taken").waitFor({ timeout: 40_000 });
  assert.equal(await prisma.auditoria.count({ where: { SIdentificadorEntidad: id, SAccion: "VALUATION_LOCK_RELEASE" } }), 1);
  await first.close();
  await admin.close();
});
