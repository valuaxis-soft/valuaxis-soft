/**
 * Video 9.12 (04:37–06:10), «III.4 Reporte fotográfico del bien» of a
 * machinery valuation: photos moved to another section kept coming back in
 * III.4 of the dictamen, and the four left there showed as broken images in
 * the editor and «No se proporcionó» in the preview. A Datos image keeps its
 * storage source when saved, one placed in another section is not added back
 * where it was uploaded, and a file another image still shows is not deleted.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { mergeDatosImages } from "../src/features/valuations/components/workspace/model/initial-hydration";
import { storedImagesToDelete } from "../src/features/valuations/components/workspace/model/section-content";
import { buildSectionsPayload } from "../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Block, ImageContent } from "../src/features/valuations/model";
import { imageSourceForSave } from "../src/features/valuations/services/image-source";

const url = (key: string) => `/api/archivos/imagen?key=${encodeURIComponent(key)}`;
const image = (id: string, src: string): ImageContent => ({ id, title: `${id}.jpg`, src, enabled: true });
const block = (id: string, images: ImageContent[] = []): Block => ({
  id, title: id, sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images,
});
const section = (id: string, blocks: Block[]): AppSection => ({ id, label: "", title: id, blocks } as AppSection);
const stored = (id: string, key: string, blockId: string) =>
  ({ id, filename: `${id}.jpg`, mimeType: "image/jpeg", size: 1, url: url(key), blockId, subBlockId: null });

test("a Datos image is saved with its storage source; one without a source keeps its id", () => {
  assert.equal(imageSourceForSave("datos", image("foto-1", url("uploads/2026-12/a.jpg"))), url("uploads/2026-12/a.jpg"));
  assert.equal(imageSourceForSave("datos", image("foto-1", "uploads/2026-12/a.jpg")), "uploads/2026-12/a.jpg");
  assert.equal(imageSourceForSave("datos", image("foto-1", "")), "foto-1");
  // A subbloque duplicated in III.4 gives its photos new ids: the copy is saved with the file it shows, not an id no file has.
  const sections = [section("datos", [block("iii4", [image("copia-7", url("uploads/2026-12/a.jpg"))])])];
  const payload = buildSectionsPayload(sections);
  assert.match(JSON.stringify(payload), /uploads%2F2026-12%2Fa\.jpg|uploads\/2026-12\/a\.jpg/);
  assert.doesNotMatch(JSON.stringify(payload), /"src":"copia-7"/);
});

test("a Datos photo moved to the photo annex is not added back to the block it was uploaded to", () => {
  const sections = [
    section("datos", [block("iii4", [image("frontal", "frontal")])]),
    section("fotografias", [block("anexo", [image("trasera", url("uploads/t.jpg"))])]),
  ];
  const merged = mergeDatosImages(sections, [stored("frontal", "uploads/f.jpg", "iii4"), stored("trasera", "uploads/t.jpg", "iii4"), stored("nueva", "uploads/n.jpg", "iii4")]);
  assert.deepEqual(merged[0].blocks[0].images.map((entry) => [entry.id, entry.src]), [
    ["frontal", url("uploads/f.jpg")],
    // Uploaded and not saved yet: it still shows where it was uploaded.
    ["nueva", url("uploads/n.jpg")],
  ]);
  assert.deepEqual(merged[1].blocks[0].images.map((entry) => entry.id), ["trasera"], "the annex keeps it, once");
});

test("a Datos photo taken out is deleted from the server unless it is in another section or a copy shows its file", () => {
  const saved = [
    section("datos", [block("iii4", [image("copia", url("uploads/a.jpg"))])]),
    section("fotografias", [block("anexo", [image("movida", url("uploads/m.jpg"))])]),
  ];
  const pending = { headerImage: false, datosImageIds: ["original", "movida", "borrada"], datosImageKeys: { original: "uploads/a.jpg", borrada: "uploads/b.jpg" } };
  assert.deepEqual(storedImagesToDelete(saved, pending).datosImageIds, ["borrada"]);
});
