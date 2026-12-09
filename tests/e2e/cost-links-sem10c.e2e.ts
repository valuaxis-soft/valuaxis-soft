/**
 * The cost approach and the tables it is linked with (video 10.5), in a
 * browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): a table
 * of construction types of the appraiser's own (a «Tabla configurable» under
 * «TIPOS DE CONSTRUCCIONES…» in INF. CONSTRUCCIÓN) is taken by B) on its own;
 * B) and C) offer «Vincular con la tabla…» to pick one of any section, show
 * the same link the table shows and unlink with «Deshacer»; installations
 * added from the cost approach and from the table reach the other side.
 * E2E_SHOTS: a folder for the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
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

const shoot = async (target: Page | Locator, name: string) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await target.screenshot({ path: join(SHOTS, `${name}.png`) });
};

const asUser = (actor: Actor) => ({ id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" }) as never;

async function open(actor: Actor, id: string): Promise<Page> {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByRole("tab", { name: /ENF\. COSTOS/ }).or(page.getByRole("button", { name: "Continuar aquí" })).first().waitFor({ timeout: 180_000 });
  const here = page.getByRole("button", { name: "Continuar aquí" });
  if (await here.isVisible().catch(() => false)) await here.click();
  return page;
}

const goTo = async (page: Page, tab: RegExp) => {
  await page.getByRole("tab", { name: tab }).first().click({ timeout: 120_000 });
  await page.waitForTimeout(2_500);
};

/** What the cost approach holds, as its API gives it. */
const savedCosts = (page: Page, id: string) => page.evaluate(async (valuation) => {
  const response = await fetch(`/api/avaluos/${valuation}/costos`);
  const body = await response.json() as { data?: Record<string, unknown> } & Record<string, unknown>;
  const data = (body.data ?? body) as { types?: Array<{ ref: string; description: string }>; constructions?: Array<{ ref: string }>; installations?: Array<{ ref: string; description: string }> };
  return {
    types: (data.types ?? []).map((type) => `${type.ref} ${type.description}`),
    constructions: (data.constructions ?? []).map((row) => row.ref),
    installations: (data.installations ?? []).map((row) => row.description),
  };
}, id);

/** Waits until what the cost approach holds passes `check`. */
async function waitForCosts(page: Page, id: string, check: (costs: Awaited<ReturnType<typeof savedCosts>>) => boolean, timeout = 60_000) {
  const until = Date.now() + timeout;
  let last: Awaited<ReturnType<typeof savedCosts>> | null = null;
  while (Date.now() < until) {
    last = await savedCosts(page, id);
    if (check(last)) return last;
    await page.waitForTimeout(1_000);
  }
  throw new Error(`El enfoque de costos no llegó a lo esperado: ${JSON.stringify(last)}`);
}

const typesHeaders = ["Ref.", "Tipo", "Descripción", "Clasificación", "Calidad", "Conservación", "Edad", "VUT", "VUR", "Sup (m²)"];
const typesTable = (id: string, title: string): TableContent => ({
  version: 2,
  id,
  title,
  enabled: true,
  columns: typesHeaders.map((name, index) => ({ id: `c${index}`, name })),
  rows: [["T-1", "Casa habitación", "Casa Habitación", "Moderno", "Medio", "Regular", "7", "70", "63", "236"]]
    .map((values, row) => ({ id: `r${row}`, cells: Object.fromEntries(values.map((value, index) => [`c${index}`, { kind: "value", value }])) })),
}) as unknown as TableContent;

/**
 * A valuation as Álvaro's base one (video 10.5): INF. CONSTRUCCIÓN without the
 * template's table of types, and his own «Tabla configurable» in its place.
 */
async function baseValuation(actor: Actor, where: "construction" | "land"): Promise<string> {
  const id = await createValuation(actor, `Costos vinculados E2E ${where}`);
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const own = typesTable(`tbl-tipos-${where}-e2e`, "Tabla configurable");
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    const key = getCanonicalSectionKey(section.id);
    if (key === "CONSTRUCCION") {
      return {
        ...section,
        blocks: section.blocks.map((block) => ({
          ...block,
          apartados: block.apartados.map((apartado) => ({
            ...apartado,
            ...(apartado.tables.some((table) => table.id.endsWith("construccion_tipos"))
              ? { title: "IV.2 TIPOS DE CONSTRUCCIONES, CALIDADES Y CLASIFICACIONES", tables: where === "construction" ? [own] : [] }
              : {}),
          })),
        })),
      };
    }
    if (key === "TERRENO" && where === "land") {
      return {
        ...section,
        blocks: [...section.blocks, {
          id: "terreno-tabla-e2e", title: "IV. DATOS", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [own], images: [], apartados: [],
        }],
      };
    }
    return section;
  });
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: asUser(actor), sections: buildSectionsPayload(sections) as never });
  return id;
}

const COST_TYPES = '[data-table-editor$="construcciones-tipos"]';
const COST_INSTALLATIONS = '[data-table-editor$="instalaciones-partidas"]';

test("10.5: la tabla de tipos propia en INF. CONSTRUCCIÓN entra sola a B) Construcciones", { skip: SKIP, timeout: 500_000 }, async () => {
  const actor = world.a.valuador;
  const id = await baseValuation(actor, "construction");
  const page = await open(actor, id);
  await goTo(page, /ENF\. COSTOS/);
  const types = page.locator(COST_TYPES).first();
  await types.waitFor({ timeout: 90_000 });
  await waitForCosts(page, id, (costs) => costs.types.includes("T-1 Casa habitación")).catch(async (error) => {
    await types.scrollIntoViewIfNeeded();
    await shoot(page, "costos-b-sin-detectar");
    throw error;
  });
  await page.locator('[data-cost-cell="constructions.0.ref"], [data-cost-cell^="constructions.0."]').first().waitFor({ timeout: 60_000 });
  await types.scrollIntoViewIfNeeded();
  await shoot(page, "costos-b-detectada");
  assert.deepEqual((await savedCosts(page, id)).types, ["T-1 Casa habitación"]);
  await page.context().close();
});

test("10.5: B) ofrece «Vincular con la tabla de construcciones» con una tabla de cualquier sección, la muestra vinculada y se desvincula con «Deshacer»", { skip: SKIP, timeout: 500_000 }, async () => {
  const actor = world.a.valuador;
  const id = await baseValuation(actor, "land");
  const page = await open(actor, id);
  await goTo(page, /ENF\. COSTOS/);
  const types = page.locator(COST_TYPES).first();
  await types.waitFor({ timeout: 90_000 });
  const link = page.getByRole("button", { name: "Vincular con la tabla de construcciones" });
  await link.waitFor({ timeout: 60_000 }).catch(async (error) => {
    await types.scrollIntoViewIfNeeded();
    await shoot(page, "costos-b-sin-boton-vincular");
    throw error;
  });
  await link.scrollIntoViewIfNeeded();
  await link.click();
  const choice = page.locator("[data-capture-link-choice]").filter({ hasText: "Tabla configurable" }).first();
  await choice.waitFor({ timeout: 15_000 });
  await shoot(page, "costos-b-elegir-tabla");
  await choice.click();
  await waitForCosts(page, id, (costs) => costs.types.includes("T-1 Casa habitación"));
  await page.locator('[data-cost-link="types"] [data-calculation-link="linked"]').first().waitFor({ timeout: 60_000 });
  await types.scrollIntoViewIfNeeded();
  await shoot(page, "costos-b-vinculada");

  // The same link on the table's side.
  await goTo(page, /INFO TERRENO|INFO\. TERRENO/);
  await page.locator('[data-capture-table="types"] [data-calculation-link="linked"]').first().waitFor({ timeout: 60_000 });
  await page.locator('[data-capture-table="types"]').first().scrollIntoViewIfNeeded();
  await shoot(page, "terreno-tabla-vinculada");

  // Unlinked from B), and back with «Deshacer».
  await goTo(page, /ENF\. COSTOS/);
  const badge = page.locator('[data-cost-link="types"] [data-calculation-link="linked"]').first();
  await badge.waitFor({ timeout: 60_000 });
  await badge.click();
  await page.getByRole("dialog").getByRole("button", { name: "Desvincular" }).click();
  await page.locator('[data-cost-link="types"] [data-calculation-link="unlinked"]').first().waitFor({ timeout: 30_000 });
  const notice = page.locator("[data-sonner-toast]").filter({ hasText: "desvinculad" }).first();
  await notice.waitFor({ timeout: 15_000 });
  await shoot(page, "costos-b-desvinculada-deshacer");
  await notice.getByRole("button", { name: "Deshacer" }).click();
  await page.locator('[data-cost-link="types"] [data-calculation-link="linked"]').first().waitFor({ timeout: 30_000 });
  await page.context().close();
});

test("10.5: instalaciones agregadas desde costos y desde la tabla llegan al otro lado, y «Deshacer» las quita de los dos", { skip: SKIP, timeout: 600_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Instalaciones de ida y vuelta E2E");
  const page = await open(actor, id);
  await goTo(page, /ENF\. COSTOS/);
  const installations = page.locator(COST_INSTALLATIONS).first();
  await installations.waitFor({ timeout: 90_000 });
  const add = page.getByRole("button", { name: "Agregar apartado de instalaciones especiales, elementos accesorios y obras complementarias" }).first();
  await add.scrollIntoViewIfNeeded();
  await add.click();
  const description = page.locator('[data-cost-cell="installations.0.description"]');
  await description.waitFor({ timeout: 30_000 });
  await description.click();
  await description.fill("Cisterna de concreto");
  await page.locator('[data-cost-cell="installations.0.quantity"]').click();
  await waitForCosts(page, id, (costs) => costs.installations.includes("Cisterna de concreto"));
  await installations.scrollIntoViewIfNeeded();
  await shoot(page, "costos-c-agregada-desde-costos");

  await goTo(page, /CONSTRUCCI/);
  const capture = page.locator('[data-capture-table="installations"]').first();
  await capture.waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-capture-table="installations"] input, [data-capture-table="installations"] textarea')]
    .some((input) => (input as HTMLInputElement).value.includes("Cisterna de concreto")), null, { timeout: 60_000 }).catch(async (error) => {
    await capture.scrollIntoViewIfNeeded();
    await shoot(page, "construccion-sin-la-de-costos");
    throw error;
  });
  await capture.scrollIntoViewIfNeeded();
  await capture.locator('[data-capture-add="installations"]').click();
  await page.waitForTimeout(400);
  await page.keyboard.type("Barda de block");
  await page.keyboard.press("Tab");
  await waitForCosts(page, id, (costs) => costs.installations[1] === "Barda de block").catch(async (error) => {
    await shoot(page, "construccion-agregada-no-llega");
    throw error;
  });
  await shoot(page, "construccion-agregada-desde-la-tabla");

  await goTo(page, /ENF\. COSTOS/);
  await page.waitForFunction(() => (document.querySelector('[data-cost-cell="installations.1.description"]') as HTMLInputElement | null)?.value === "Barda de block", null, { timeout: 60_000 });
  // A second one from the cost approach, then «Deshacer» of the calculation.
  await add.scrollIntoViewIfNeeded();
  await add.click();
  const third = page.locator('[data-cost-cell="installations.2.description"]');
  await third.click();
  await third.fill("Portón eléctrico");
  await page.locator('[data-cost-cell="installations.2.quantity"]').click();
  await waitForCosts(page, id, (costs) => costs.installations.length === 3);
  await installations.scrollIntoViewIfNeeded();
  await shoot(page, "costos-c-tres");
  await page.getByRole("button", { name: /Deshacer en este cálculo/ }).click();
  await page.getByRole("button", { name: /Deshacer en este cálculo/ }).click();
  await waitForCosts(page, id, (costs) => costs.installations.length === 2);
  await goTo(page, /CONSTRUCCI/);
  await page.waitForTimeout(3_000);
  const values = await page.locator('[data-capture-table="installations"] input').evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value).filter(Boolean));
  assert.ok(!values.some((value) => value.includes("Portón eléctrico")), `la tabla aún tiene la instalación deshecha: ${values.join(" | ")}`);
  assert.deepEqual((await savedCosts(page, id)).installations, ["Cisterna de concreto", "Barda de block"]);
  await page.context().close();
});

test("10.5: con C) eliminado del dictamen, «Agregar apartado de instalaciones…» lo regresa con el renglón nuevo", { skip: SKIP, timeout: 500_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "C eliminado E2E");
  const page = await open(actor, id);
  await goTo(page, /ENF\. COSTOS/);
  const installations = page.locator(COST_INSTALLATIONS).first();
  await installations.waitFor({ timeout: 90_000 });
  // C) deleted from the dictamen, as in the video.
  const subbloque = page.locator("[data-generated-apartado]").filter({ has: page.locator(COST_INSTALLATIONS) }).first();
  await subbloque.scrollIntoViewIfNeeded();
  await subbloque.getByRole("button", { name: /^Eliminar/ }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar subbloque" }).click();
  await page.locator('[data-restore-removed="subbloque"]').first().waitFor({ timeout: 30_000 });
  await page.locator(COST_INSTALLATIONS).waitFor({ state: "detached", timeout: 30_000 });
  const add = page.getByRole("button", { name: "Agregar apartado de instalaciones especiales, elementos accesorios y obras complementarias" }).first();
  await add.scrollIntoViewIfNeeded();
  await shoot(page, "costos-c-eliminado-boton");
  await add.click();
  // C) comes back with the new row, where it is seen.
  await page.locator(COST_INSTALLATIONS).first().waitFor({ timeout: 30_000 });
  const description = page.locator('[data-cost-cell="installations.0.description"]');
  await description.waitFor({ timeout: 30_000 });
  assert.equal(await description.isVisible(), true);
  await page.locator("[data-sonner-toast]").filter({ hasText: "vuelve al dictamen" }).first().waitFor({ timeout: 15_000 });
  await page.locator(COST_INSTALLATIONS).first().scrollIntoViewIfNeeded();
  await shoot(page, "costos-c-regresa-con-renglon");
  await page.context().close();
});

test("10.5: C) se vincula desde costos con una tabla propia; agregar desde costos y desde la tabla llega al otro lado", { skip: SKIP, timeout: 600_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Instalaciones vinculadas desde costos E2E");
  const detail = await getValuationByPublicId(id, actor.organizationId);
  const headers = ["#", "Descripción", "Unidad", "Cant.", "Edad", "VUT"];
  const own = {
    version: 2,
    id: "tbl-ie-propia-e2e",
    title: "Obras del terreno",
    enabled: true,
    columns: headers.map((name, index) => ({ id: `c${index}`, name })),
    rows: [["1", "Barda perimetral de block", "ml", "40", "8", "40"]]
      .map((values, row) => ({ id: `r${row}`, cells: Object.fromEntries(values.map((value, index) => [`c${index}`, { kind: "value", value }])) })),
  } as unknown as TableContent;
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    const key = getCanonicalSectionKey(section.id);
    // INF. CONSTRUCCIÓN without its table of installations; his own in INFO TERRENO, under a title that does not say it.
    if (key === "CONSTRUCCION") {
      return { ...section, blocks: section.blocks.map((block) => ({ ...block, apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.filter((table) => !table.id.endsWith("instalaciones_especiales")) })) })) };
    }
    if (key === "TERRENO") {
      return { ...section, blocks: [...section.blocks, { id: "terreno-obras-e2e", title: "IV. OTROS DATOS", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [own], images: [], apartados: [] }] };
    }
    return section;
  });
  await saveValuationSections({ publicId: id, organizationId: actor.organizationId, user: asUser(actor), sections: buildSectionsPayload(sections) as never });

  const page = await open(actor, id);
  await goTo(page, /ENF\. COSTOS/);
  await page.locator(COST_INSTALLATIONS).first().waitFor({ timeout: 90_000 });
  const pickButton = page.getByRole("button", { name: "Vincular con la tabla de instalaciones especiales, elementos accesorios y obras complementarias" });
  await pickButton.waitFor({ timeout: 60_000 });
  await pickButton.scrollIntoViewIfNeeded();
  await pickButton.click();
  await page.locator('[data-capture-link-choice="tbl-ie-propia-e2e"]').click();
  await waitForCosts(page, id, (costs) => costs.installations.includes("Barda perimetral de block"));
  await page.locator('[data-cost-link="installations"] [data-calculation-link="linked"]').first().waitFor({ timeout: 60_000 });
  await page.locator(COST_INSTALLATIONS).first().scrollIntoViewIfNeeded();
  await shoot(page, "costos-c-vinculada-desde-costos");

  // From the cost approach: a second one, with its description.
  const add = page.getByRole("button", { name: "Agregar apartado de instalaciones especiales, elementos accesorios y obras complementarias" }).first();
  await add.click();
  const second = page.locator('[data-cost-cell="installations.1.description"]');
  await second.click();
  await second.fill("Cisterna de concreto");
  await page.locator('[data-cost-cell="installations.1.quantity"]').click();
  await waitForCosts(page, id, (costs) => costs.installations.includes("Cisterna de concreto"));

  // In his table, and one more from it.
  await goTo(page, /INFO TERRENO|INFO\. TERRENO/);
  const capture = page.locator('[data-capture-table="installations"]').first();
  await capture.waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-capture-table="installations"] input, [data-capture-table="installations"] textarea, [data-capture-table="installations"] td')]
    .some((cell) => (((cell as HTMLInputElement).value ?? cell.textContent) || "").includes("Cisterna de concreto")), null, { timeout: 60_000 });
  await capture.scrollIntoViewIfNeeded();
  await capture.locator('[data-capture-add="installations"]').click();
  await page.waitForTimeout(400);
  await page.keyboard.type("Portón de herrería");
  await page.keyboard.press("Tab");
  await waitForCosts(page, id, (costs) => costs.installations.includes("Portón de herrería"));
  await shoot(page, "terreno-tabla-tres-instalaciones");
  assert.deepEqual((await savedCosts(page, id)).installations, ["Barda perimetral de block", "Cisterna de concreto", "Portón de herrería"]);

  // Back in the cost approach the three are there; unlinked from it with «Deshacer».
  await goTo(page, /ENF\. COSTOS/);
  await page.waitForFunction(() => (document.querySelector('[data-cost-cell="installations.2.description"]') as HTMLInputElement | null)?.value === "Portón de herrería", null, { timeout: 60_000 });
  const badge = page.locator('[data-cost-link="installations"] [data-calculation-link="linked"]').first();
  await badge.click();
  await page.getByRole("dialog").getByRole("button", { name: "Desvincular" }).click();
  await page.getByRole("button", { name: "Vincular con la tabla de instalaciones especiales, elementos accesorios y obras complementarias" }).waitFor({ timeout: 30_000 });
  const notice = page.locator("[data-sonner-toast]").filter({ hasText: "desvinculada" }).first();
  await notice.waitFor({ timeout: 15_000 });
  await shoot(page, "costos-c-desvinculada-deshacer");
  await notice.getByRole("button", { name: "Deshacer" }).click();
  await page.locator('[data-cost-link="installations"] [data-calculation-link="linked"]').first().waitFor({ timeout: 30_000 });
  assert.deepEqual((await savedCosts(page, id)).installations, ["Barda perimetral de block", "Cisterna de concreto", "Portón de herrería"]);
  await page.context().close();
});
