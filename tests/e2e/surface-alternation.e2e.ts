/**
 * Video 10.3 (8 Dec 2026), in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): the editor is white again, and its blocks,
 * subbloques and the frames inside them alternate white and soft blue
 * («intercálenos de color porque me pierdo»), in a section of his own
 * content (Datos) as in a calculation's (Costos). `E2E_SHOTS=<carpeta>`
 * keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { Apartado, AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, call, costPayload, createValuation, createWorld, describeCall, prisma, waitForServer, type World } from "./support";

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

const apartado = (id: string, title: string, labels: string[]): Apartado => ({
  id, title, enabled: true, tables: [], images: [],
  concepts: labels.map((label, index) => ({ id: `${id}-${index}`, label, value: "Dato inventado", enabled: true })),
});

/** Datos with two blocks (three subbloques and one), and the costs captured. */
async function valuation(): Promise<string> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Colores alternados E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    if (section.id !== "datosGenerales") return section;
    const [first, ...rest] = section.blocks;
    return {
      ...section,
      blocks: [
        { ...first, apartados: [
          apartado("e2e-infra", "INFRAESTRUCTURA", ["Agua", "Drenaje"]),
          apartado("e2e-servicios", "SERVICIOS PÚBLICOS", ["Alumbrado"]),
          apartado("e2e-otros", "OTROS SERVICIOS", ["Gas"]),
        ] },
        { ...first, id: "e2e-segundo", title: "SEGUNDO BLOQUE", concepts: [], tables: [], images: [], apartados: [apartado("e2e-colindancias", "COLINDANCIAS", ["Norte"])] },
        ...rest,
      ],
    };
  });
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  const costs = await call(actor, "PUT", `/api/avaluos/${id}/costos`, { json: costPayload });
  assert.ok(costs.status < 300, describeCall("costos", costs));
  return id;
}

type Surface = { tone: string; background: string; parentTone: string | null; parentBackground: string | null; kind: string };

/** Every alternating surface on screen: its tone, its painted colour and its nearest surface's. */
const surfaces = (page: Page) => page.locator("[data-surface-tone]").evaluateAll((nodes) => nodes.map((node): Surface => {
  const parent = node.parentElement?.closest("[data-surface-tone]") ?? null;
  return {
    tone: node.getAttribute("data-surface-tone") ?? "",
    background: getComputedStyle(node).backgroundColor,
    parentTone: parent?.getAttribute("data-surface-tone") ?? null,
    parentBackground: parent ? getComputedStyle(parent).backgroundColor : null,
    kind: node.hasAttribute("data-block-surface") ? "block" : node.hasAttribute("data-apartado-surface") ? "apartado" : "frame",
  };
}));

/** The two tones paint two different, opaque colours, and every nested frame paints the other one than its surface. */
function assertAlternates(list: Surface[], where: string) {
  const plain = new Set(list.filter((item) => item.tone === "plain").map((item) => item.background));
  const tint = new Set(list.filter((item) => item.tone === "tint").map((item) => item.background));
  assert.equal(plain.size, 1, `${where}: un solo blanco ${[...plain]}`);
  assert.equal(tint.size, 1, `${where}: un solo azul ${[...tint]}`);
  assert.notEqual([...plain][0], [...tint][0], `${where}: blanco y azul se distinguen`);
  for (const color of [...plain, ...tint]) assert.doesNotMatch(color, /transparent|rgba\(.*, 0(\.\d+)?\)$/, `${where}: ${color} es opaco`);
  for (const frame of list.filter((item) => item.kind === "frame" && item.parentTone)) {
    assert.notEqual(frame.background, frame.parentBackground, `${where}: un marco dentro de una superficie toma el otro tono`);
  }
}

test("bloques, subbloques y marcos alternan blanco y azul en Datos y en Costos", { skip: SKIP, timeout: 400_000 }, async () => {
  const id = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });

  // Datos: white block, its subbloques blue, white, blue; the second block blue, its subbloque white.
  await page.getByRole("tab", { name: /DATOS/ }).first().click({ timeout: 180_000 });
  await page.locator('[data-apartado-surface="e2e-colindancias"]').waitFor({ timeout: 120_000 });
  const tone = (selector: string) => page.locator(selector).first().getAttribute("data-surface-tone");
  assert.equal(await tone('[data-surface-tone]:has([data-apartado-surface="e2e-infra"])'), "plain");
  assert.deepEqual(
    await Promise.all(["e2e-infra", "e2e-servicios", "e2e-otros"].map((key) => tone(`[data-apartado-surface="${key}"]`))),
    ["tint", "plain", "tint"],
  );
  assert.equal(await tone('[data-surface-tone]:has([data-apartado-surface="e2e-colindancias"])'), "tint");
  assert.equal(await tone('[data-apartado-surface="e2e-colindancias"]'), "plain");
  const datos = await surfaces(page);
  assertAlternates(datos, "Datos");
  // The page is the cool paper again, not the blue of 7 Dec 2026.
  const paper = await page.evaluate(() => {
    const probe = document.createElement("div");
    document.body.append(probe);
    // Painted on a canvas, so a computed «lab(…)» and an «oklch(…)» compare as the same pixel.
    const context = document.createElement("canvas").getContext("2d")!;
    const painted = (value: string) => {
      probe.style.backgroundColor = value;
      context.fillStyle = getComputedStyle(probe).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].join(",");
    };
    const colors = { page: painted("var(--background)"), paper: painted("oklch(0.984 0.006 255)"), card: painted("var(--card)"), white: painted("oklch(0.998 0.002 255)") };
    probe.remove();
    return colors;
  });
  assert.equal(paper.page, paper.paper);
  assert.equal(paper.card, paper.white);
  if (SHOTS) {
    await page.locator('[data-apartado-surface="e2e-infra"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/e2e-datos-alternados.png` });
  }

  // Costos: the calculation's subbloques and the frames inside them (tables, value boxes) alternate too.
  await page.getByRole("tab", { name: /COSTOS/ }).first().click();
  const frame = page.locator('[data-apartado-surface] [data-conclusion-boxes][data-surface-tone]').first();
  await frame.waitFor({ timeout: 120_000 });
  const costos = await surfaces(page);
  assert.ok(costos.some((item) => item.kind === "apartado"), "los subbloques del cálculo");
  assert.ok(costos.filter((item) => item.kind === "frame").length >= 2, "las tablas y los recuadros del cálculo");
  assertAlternates(costos, "Costos");
  if (SHOTS) {
    await frame.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/e2e-costos-alternados.png` });
  }
  await context.close();
});
