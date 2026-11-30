/** B8 (QA, 30 Nov 2026): before concluding, the images that cannot be loaded are listed by section; a warning, never a block. */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { missingImagesOf } from "../src/features/valuations/components/dictamen/missing-images-choice";
import { UnavailableImagesNotice } from "../src/features/valuations/components/workspace/valuation-lifecycle-dialogs";
import { createInitialSections } from "../src/features/valuations/sections";
import { documentImageRefs, unavailableImages } from "../src/features/valuations/services/document-images";
import { asksWithoutImages } from "../src/features/valuations/services/pdf-response";
import type { AppSection } from "../src/features/valuations/model";

const image = (title: string, src: string, enabled = true) => ({ id: title, title, src, enabled });

function sectionsWithImages(): AppSection[] {
  const sections = createInitialSections();
  const target = sections.find((section) => section.id === "datos") ?? sections[1];
  return sections.map((section) => (section === target
    ? { ...section, enabled: true, blocks: section.blocks.map((block, index) => (index ? block : {
      ...block, enabled: true, images: [image("Fachada", "/fachada.png"), image("Oculta", "/oculta.png", false), image("Sin archivo", "")],
    })) }
    : section));
}

test("every image the dictamen prints is checked: the cover, the header and the ones shown in the sections", async () => {
  const refs = documentImageRefs(sectionsWithImages(), {
    cover: { id: "c", filename: "c.png", url: null } as never, header: { title: "Logotipo", src: "/logo.png" },
  });
  const names = refs.map((ref) => ref.name);
  assert.deepEqual(names.slice(0, 2), ["Imagen principal", "Logotipo"]);
  assert.ok(names.includes("Fachada"));
  assert.ok(!names.includes("Oculta") && !names.includes("Sin archivo"), "what does not print as an image is not checked");

  const missing = await unavailableImages(refs, async (src) => src !== "/fachada.png");
  assert.deepEqual(missing.map((item) => item.name), ["Imagen principal", "Fachada"], "the cover has no address any more");
  assert.deepEqual(await unavailableImages(refs.slice(1), async () => true), []);
});

test("the dialog lists them by section and says it does not block", () => {
  const notice = (images: Parameters<typeof UnavailableImagesNotice>[0]["images"]) => renderToStaticMarkup(createElement(UnavailableImagesNotice, { images }));
  assert.match(notice(null), /Revisando/);
  assert.equal(notice([]), "");
  const html = notice([{ name: "Fachada", section: "FOTOGRAFÍAS" }, { name: "Patio", section: "FOTOGRAFÍAS" }, { name: "Logotipo", section: "Encabezado" }]);
  assert.match(html, /3 imágenes del dictamen no se pudieron cargar.*Puedes concluir de todos modos/);
  assert.match(html, /FOTOGRAFÍAS: <\/strong>Fachada, Patio/);
  assert.match(html, /Encabezado: <\/strong>Logotipo/);
});

test("only the answer about images that are gone asks for the choice, and only his choice leaves them out", async () => {
  const images = [{ name: "Fachada", section: "" }];
  assert.deepEqual(missingImagesOf(409, { code: "IMAGES_MISSING", images }), images);
  assert.equal(missingImagesOf(503, { code: "IMAGES_MISSING", images }), null);
  assert.equal(missingImagesOf(409, { error: "x" }), null);
  const asks = (body?: string) => asksWithoutImages(new Request("http://localhost/", { method: "POST", body }));
  assert.equal(await asks(), false);
  assert.equal(await asks("no json"), false);
  assert.equal(await asks(JSON.stringify({ sinImagenes: "si" })), false);
  assert.equal(await asks(JSON.stringify({ sinImagenes: true })), true);
});
