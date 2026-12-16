/**
 * Video of 15 Dec 2026 («las quise acomodar una debajo de la otra y no se
 * acomodaron»), in a browser (E2E_BROWSER or CHROMIUM_PATH; without one it
 * is skipped): four photographs of the subject saved each on its row open
 * two a row in the editor, as they print; one is dragged under the first,
 * and the dictamen prints the rows of the editor: two photos one under the
 * other and two side by side. Saved and opened again, they stay; photos
 * uploaded together come two a row. `E2E_SHOTS=<carpeta>` keeps the
 * screenshots. Invented images.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import sharp from "sharp";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, ImageContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { isPhotoSection } from "../../src/features/valuations/services/photo-layout";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { BASE_URL, call, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const COLORS = ["#7a8f5a", "#5b7083", "#a5764a", "#8a5a7a", "#4a8a86", "#86864a"];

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

/** An invented photo: a colour with its number. */
async function picture(number: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="${COLORS[(number - 1) % COLORS.length]}"/><text x="600" y="470" font-size="240" text-anchor="middle" fill="white" font-family="Arial">${number}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}
const name = (number: number) => `inventada-${number}.jpg`;

/** A valuation whose section of the subject's photographs holds four photos, each on its row, as uploaded before. */
async function valuation(): Promise<{ id: string; title: string }> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Fotos del sujeto E2E");
  const images: ImageContent[] = [];
  for (const number of [1, 2, 3, 4]) {
    const form = new FormData();
    form.set("file", new File([new Uint8Array(await picture(number))], name(number), { type: "image/jpeg" }));
    const uploaded = await call(actor, "POST", "/api/uploads", { form });
    assert.ok(uploaded.data?.url, `upload → ${uploaded.status}`);
    images.push({ id: `foto-${number}`, title: name(number), src: String(uploaded.data.url), enabled: true, layoutWidth: "full" });
  }
  const detail = await getValuationByPublicId(id, actor.organizationId);
  assert.ok(detail);
  let title = "";
  const sections = initialSectionsFor(detail).map((section): AppSection => {
    if (!isPhotoSection(section.id)) return section;
    title = section.title;
    return {
      ...section,
      enabled: true,
      blocks: [{
        id: "e2e-fotos", title: "FOTOGRAFÍAS DE SUJETO", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], apartados: [], images,
        contentLayout: { version: 2, rows: images.map((image) => ({ id: `r-${image.id}`, columns: [{ id: `c-${image.id}`, items: [{ type: "image", id: image.id }] }] })) },
      }],
    };
  });
  await saveValuationSections({
    publicId: id,
    organizationId: actor.organizationId,
    user: { id: actor.userId, organizationId: actor.organizationId, email: actor.email, name: "E2E" } as never,
    sections: buildSectionsPayload(sections) as never,
  });
  return { id, title };
}

const card = (page: Page, number: number) => page.locator(`input[aria-label="Descripción de la imagen"][value="${name(number)}"]`).first();
const printed = (page: Page, number: number) => page.locator(`figure[data-image-frame] img[alt="${name(number)}"]`).locator("visible=true").first();
const shoot = async (page: Page, file: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${file}.png` });
};
const box = async (target: ReturnType<typeof card>) => (await target.boundingBox())!;
const sameRow = (a: { y: number }, b: { y: number }) => Math.abs(a.y - b.y) < 6;

async function openPhotos(page: Page, origin: string, id: string, title: string) {
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.getByText(new RegExp(title.slice(0, 12))).first().click({ timeout: 180_000 });
  await card(page, 1).waitFor({ timeout: 120_000 });
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 60_000 });
  await page.waitForTimeout(1_500);
}

test("the subject's photographs print the rows of the editor: one under the other, or side by side", { skip: SKIP, timeout: 600_000 }, async () => {
  const { id, title } = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 1500 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await openPhotos(page, origin, id, title);

  // 1. Never laid out: the editor shows them two a row, as they print.
  let [one, two, three, four] = await Promise.all([1, 2, 3, 4].map((number) => box(card(page, number))));
  assert.ok(sameRow(one, two) && two.x > one.x && sameRow(three, four) && three.y > one.y, "the editor opens with two rows of two");
  await shoot(page, "01-editor-dos-por-renglon");

  // 2. The second photo dragged under the first, by hand.
  const handle = card(page, 2).locator('xpath=ancestor::*[.//button[@aria-label="Reordenar elemento"]][1]').getByRole("button", { name: "Reordenar elemento" }).first();
  const start = (await handle.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 12, start.y + start.height / 2 + 12, { steps: 4 });
  const slot = page.locator("[data-bf-row-after]").first();
  await slot.waitFor({ state: "attached", timeout: 10_000 });
  for (let turn = 0; turn < 6; turn += 1) {
    const place = (await slot.boundingBox())!;
    await page.mouse.move(place.x + place.width / 2, place.y + place.height / 2, { steps: 6 });
    await page.waitForTimeout(150);
  }
  assert.equal(await slot.getAttribute("data-slot-state"), "target", "under the first row is a place");
  await shoot(page, "02-editor-arrastrando");
  await page.mouse.up();
  await page.waitForTimeout(1_000);
  [one, two, three, four] = await Promise.all([1, 2, 3, 4].map((number) => box(card(page, number))));
  assert.ok(two.y > one.y + 20 && Math.abs(two.x - one.x) < 6, "the second photo sits under the first");
  assert.ok(sameRow(three, four) && three.y > two.y, "the other two stay side by side");
  await shoot(page, "03-editor-una-debajo-de-otra");

  // 3. The dictamen prints those rows.
  const assertPrinted = async () => {
    await printed(page, 1).waitFor({ timeout: 90_000 });
    await page.waitForTimeout(2_500);
    const [first, second, third, fourth] = await Promise.all([1, 2, 3, 4].map((number) => box(printed(page, number))));
    assert.ok(second.y >= first.y + first.height - 2 && Math.abs(second.x - first.x) < 6, "the second photo prints under the first");
    assert.ok(first.width > third.width * 1.5, "a photo alone in its row is not a cell of a grid");
    assert.ok(sameRow(third, fourth) && fourth.x > third.x && third.y > second.y, "the other two print side by side, after them");
  };
  await page.locator("button[data-save-state]:visible").first().click();
  await page.waitForFunction(() => [...document.querySelectorAll("button[data-save-state]")].some((element) => element.getAttribute("data-save-state") === "saved"), null, { timeout: 30_000 });
  await page.getByRole("button", { name: "Vista previa" }).click();
  await assertPrinted();
  await printed(page, 1).scrollIntoViewIfNeeded();
  await shoot(page, "04-dictamen-una-debajo-de-otra");

  // 4. Saved: the block keeps its rows and the mark, and opens the same.
  const saved = (await getValuationByPublicId(id, world.a.valuador.organizationId))!;
  const block = initialSectionsFor(saved).find((section) => isPhotoSection(section.id))!.blocks[0];
  assert.equal(block.photosArranged, true);
  assert.deepEqual(block.contentLayout?.rows.map((row) => row.columns.map((column) => column.items[0].id)), [["foto-1"], ["foto-2"], ["foto-3", "foto-4"]]);
  await openPhotos(page, origin, id, title);
  [one, two, three, four] = await Promise.all([1, 2, 3, 4].map((number) => box(card(page, number))));
  assert.ok(two.y > one.y + 20 && sameRow(three, four), "opened again, the rows are the ones he left");

  // 5. Two photos uploaded together come side by side, after what the block holds.
  await page.getByRole("button", { name: "Agregar", exact: true }).first().click();
  await page.locator('[data-content-creation] input[type="file"]').first().setInputFiles([
    { name: name(5), mimeType: "image/jpeg", buffer: await picture(5) },
    { name: name(6), mimeType: "image/jpeg", buffer: await picture(6) },
  ]);
  await card(page, 6).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_000);
  const [five, six] = await Promise.all([5, 6].map((number) => box(card(page, number))));
  [one, two, three] = await Promise.all([1, 2, 3].map((number) => box(card(page, number))));
  assert.ok(sameRow(five, six) && six.x > five.x && five.y > three.y, "the new photos share a row");
  assert.ok(two.y > one.y + 20, "and his rows did not move");
  await page.keyboard.press("Escape");
  await card(page, 5).scrollIntoViewIfNeeded();
  await shoot(page, "05-editor-fotos-nuevas-de-dos-en-dos");
  await context.close();
});
