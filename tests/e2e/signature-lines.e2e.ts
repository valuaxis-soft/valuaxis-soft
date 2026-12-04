/**
 * Videos 9.6 (22:19–23:29) and 9.7 (03:30–05:22), in a browser (E2E_BROWSER
 * or CHROMIUM_PATH; without one it is skipped): in «Firmas» of the carátula
 * the appraiser names the cédula, adds a datum of his own, moves the
 * specialty up and puts a line in bold with a right click; the preview prints
 * them so, with the colon after the cédula and the specialty on one line.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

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

const SPECIALTY = "Maestría en Valuación Inmobiliaria, Industrial y de Bienes Nacionales";

/** A valuation signed by one invented appraiser with a long specialty. */
async function valuation(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Firmas E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(initialSectionsFor(detail)) as never,
    caratula: { firmas: [{ name: "M. en Val. Ing. Persona Inventada", cedula: "11223344", role: "Perito valuador", specialty: SPECIALTY }] },
  });
  return id;
}

test("the cédula is named, a datum added, the order and the bold chosen, and the preview prints them so", { skip: SKIP, timeout: 300_000 }, async () => {
  const id = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const editor = page.locator("[data-signatures-editor]").first();
  await editor.waitFor({ timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 60_000 });
  await editor.scrollIntoViewIfNeeded();

  await editor.getByLabel("Nombre de la cédula", { exact: true }).fill("Cédula federal");
  await editor.getByRole("button", { name: "Agregar dato" }).click();
  await editor.getByLabel("Dato adicional 1", { exact: true }).fill("Registro INDAABIN");
  await editor.getByLabel("Valor", { exact: true }).fill("R-0099");
  // Especialidad first, then the cédula (video 9.6, 22:19).
  await editor.getByRole("button", { name: "Subir Especialidad de la firma 1" }).click();
  // Bold with a right click on its line, as the text's (video 9.6, 23:19).
  await editor.locator('[data-signature-line-row="specialty"]').click({ button: "right" });
  await page.getByRole("menuitemcheckbox", { name: "Negritas" }).click();
  await page.keyboard.press("Escape");
  await editor.locator('[data-signature-line-row="specialty"] button[aria-pressed="true"]').waitFor({ timeout: 5_000 });
  if (SHOTS) await editor.screenshot({ path: `${SHOTS}/96-28-despues-editor-firmas-dato-orden-negritas.png` });

  await page.getByRole("button", { name: "Vista previa" }).click();
  const printed = page.locator("[data-caratula-signatures]:visible").first();
  await printed.waitFor({ timeout: 60_000 });
  await printed.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  if (SHOTS) {
    const box = (await printed.boundingBox())!;
    await page.screenshot({ path: `${SHOTS}/97-07-despues-firma-especialidad-en-un-renglon.png`, clip: { x: box.x - 40, y: box.y - 10, width: box.width + 80, height: box.height + 20 } });
  }
  const lines = await printed.locator("[data-signature-line]").evaluateAll((elements) => elements.map((element) => ({
    key: element.getAttribute("data-signature-line"),
    text: element.textContent,
    bold: getComputedStyle(element).fontWeight === "700",
    height: element.getBoundingClientRect().height,
    lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
  })));
  assert.deepEqual(lines.map((line) => line.key), ["name", "specialty", "cedula", "role", "extra:d1"]);
  assert.equal(lines[2].text, "Cédula federal: 11223344");
  assert.equal(lines[4].text, "Registro INDAABIN: R-0099");
  assert.deepEqual(lines.filter((line) => line.bold).map((line) => line.key), ["name", "specialty"]);
  // The specialty reads on one line, from side to side.
  assert.ok(lines[1].height < lines[1].lineHeight * 1.5, `the specialty takes one line (${lines[1].height}px)`);
  await context.close();
});
