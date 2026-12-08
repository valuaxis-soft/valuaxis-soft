/**
 * Video 10.2 of Álvaro (dic 2026).
 * 00:40–01:32 «Proponer macro y micro»: opened from the macro croquis, only
 * its frame was proposed and there was nowhere to choose the micro. The
 * generator shows both proposals, the appraiser marks which «Generar» makes,
 * and each one is stored as its own image.
 * 14:12–14:47: «Croquis de localización» could not be added in DATOS; it goes
 * in any section but the carátula, like any image.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { AppSection } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import { normalizeEditorSections } from "../src/features/valuations/components/workspace/model/section-numbering";
import { buildSectionsPayload } from "../src/features/valuations/components/workspace/model/save-payload";
import { mergeDatosImages } from "../src/features/valuations/components/workspace/model/initial-hydration";
import {
  croquisInsertLock,
  findCroquisById,
  placeGeneratedCroquis,
  withChosenCroquis,
  withInsertedCroquis,
  type GeneratedCroquis,
} from "../src/features/maps/croquis-document";
import { proposedFrames } from "../src/features/maps/croquis";
import { CroquisFramesSection } from "../src/features/maps/components/croquis-generator-parts";
import { generateCroquisLabel } from "../src/features/maps/components/location-panel";

const sections = (): AppSection[] => normalizeEditorSections(createInitialSections());
const generated = (...kinds: GeneratedCroquis["kind"][]): GeneratedCroquis[] =>
  kinds.map((kind) => ({ kind, id: `nuevo-${kind}`, src: `/api/archivos/imagen?key=${encodeURIComponent(`uploads/2026-12/${kind}.png`)}`, marker: { kind, frame: { offset: [0, 0], zoom: kind === "macro" ? 13.25 : 15 } } }));
const datosOf = (all: readonly AppSection[]) => all.find((section) => section.id === "datos")!;

/** A valuation with the macro croquis already in Terreno, as in the video. */
function withMacro() {
  const start = sections();
  const block = start.find((section) => section.id === "terreno")!.blocks[0];
  const first = withInsertedCroquis(start, { sectionId: "terreno", blockId: block.id }, generated("macro"));
  return { all: first.sections, macroId: first.imageIds[0], blockId: block.id };
}

test("video 10.2, 00:40: opened from the macro croquis, marking the micro too generates both, the macro in its place and the micro as a new image beside it", () => {
  const { all, macroId, blockId } = withMacro();
  const target = withChosenCroquis(all, { mode: "image", imageId: macroId }, ["micro", "macro"]);
  assert.deepEqual(target, { mode: "inserted", at: { sectionId: "terreno", blockId }, captures: ["macro", "micro"], imageIds: { macro: macroId } });

  const placed = placeGeneratedCroquis(all, target, generated("macro", "micro"));
  assert.ok(placed.sections);
  const block = placed.sections.find((section) => section.id === "terreno")!.blocks[0];
  const croquis = block.images.filter((image) => image.croquis);
  assert.deepEqual(croquis.map((image) => [image.id, image.croquis?.kind]), [[macroId, "macro"], ["nuevo-micro", "micro"]], "each one its own image; the macro keeps its id");
  assert.match(croquis[0].src, /macro\.png/);
  assert.match(croquis[1].src, /micro\.png/);
  // Side by side, as macro and micro inserted together.
  const row = block.contentLayout!.rows.find((item) => item.columns.some((column) => column.items.some((ref) => ref.id === macroId)))!;
  assert.deepEqual(row.columns.map((column) => column.items.map((ref) => ref.id)), [[macroId], ["nuevo-micro"]]);
});

test("video 10.2, 01:20: only the micro marked leaves the macro as it was and adds the micro", () => {
  const { all, macroId } = withMacro();
  const before = findCroquisById(all, macroId)!.image;
  const target = withChosenCroquis(all, { mode: "image", imageId: macroId }, ["micro"]);
  assert.equal(target.mode, "inserted");
  const placed = placeGeneratedCroquis(all, target, generated("micro"));
  assert.deepEqual(findCroquisById(placed.sections!, macroId)!.image, before);
  assert.equal(findCroquisById(placed.sections!, "nuevo-micro")!.image.croquis.kind, "micro");
  // None marked is not a choice: the opening stays as it was.
  assert.equal(withChosenCroquis(all, target, []), target);
  // From «Agregar» or the section's access the choice is the captures, macro before micro.
  const insert = { mode: "insert" as const, at: { sectionId: "terreno", blockId: "x" }, captures: ["macro", "micro"] as const };
  assert.deepEqual(withChosenCroquis(all, insert, ["micro"]), { ...insert, captures: ["micro"] });
  assert.deepEqual(withChosenCroquis(all, { mode: "section", captures: ["micro"] }, ["micro", "macro"]), { mode: "section", captures: ["macro", "micro"] });
});

test("video 10.2: «Proponer macro y micro» proposes both frames and «Generar» says which croquis it makes", () => {
  assert.deepEqual(Object.keys(proposedFrames(["macro", "micro"])), ["macro", "micro"]);
  assert.equal(generateCroquisLabel(["macro"]), "Generar croquis de macrolocalización");
  assert.equal(generateCroquisLabel(["micro"]), "Generar croquis de microlocalización");
  assert.equal(generateCroquisLabel(["macro", "micro"]), "Generar croquis de localización");
  assert.equal(generateCroquisLabel(["comparables"]), "Generar mapa de comparables");

  const rows = [
    { kind: "macro" as const, zoom: 13.25, outside: [], included: 0 },
    { kind: "micro" as const, zoom: 15, outside: [], included: 0 },
  ];
  const noop = () => {};
  const html = renderToStaticMarkup(
    <CroquisFramesSection rows={rows} active="macro" placed mapReady canEdit alikeZoom={null} onFrameOnMap={noop} onFitComparables={noop} onPropose={noop} chosen={["macro"]} onChoose={noop} />,
  );
  assert.match(html, /Proponer macro y micro/);
  assert.match(html, /Marca el croquis que quieres generar, macro, micro o los dos: cada uno se guarda como su propia imagen/);
  assert.match(html, /data-croquis-choose="macro"[\s\S]*Macrolocalización[\s\S]*data-croquis-choose="micro"[\s\S]*Microlocalización/);
  assert.match(html, /aria-label="Generar macrolocalización"[^>]*aria-checked="true"|aria-checked="true"[^>]*aria-label="Generar macrolocalización"/);
  assert.match(html, /aria-label="Generar microlocalización"[^>]*aria-checked="false"|aria-checked="false"[^>]*aria-label="Generar microlocalización"/);
  // One croquis only (the map of comparables): no choice to make.
  assert.doesNotMatch(renderToStaticMarkup(<CroquisFramesSection rows={rows.slice(0, 1)} active="macro" placed mapReady canEdit alikeZoom={null} onFrameOnMap={noop} onFitComparables={noop} />), /data-croquis-choose/);
});

test("video 10.2, 14:12: a croquis goes in Datos generales like in any section, and is saved and reloaded with its file and its marker", () => {
  assert.equal(croquisInsertLock("datos"), null);
  assert.equal(croquisInsertLock("datosGenerales"), null);
  assert.match(croquisInsertLock("caratula")!, /carátula/);
  const start = sections();
  const datos = datosOf(start);
  const inserted = withInsertedCroquis(start, { sectionId: "datos", blockId: datos.blocks[0].id }, generated("macro", "micro"));
  assert.equal(inserted.imageIds.length, 2);
  const images = datosOf(inserted.sections).blocks[0].images.filter((image) => image.croquis);
  assert.deepEqual(images.map((image) => image.croquis?.kind), ["macro", "micro"]);

  // Saved with its storage source (not an id the Datos file service does not know) and its marker.
  const payload = buildSectionsPayload(inserted.sections) as unknown as Array<{ id: string; blocks: Array<{ images: Array<{ id: string; src: string; croquis?: unknown }> }> }>;
  const saved = payload.find((section) => section.id === "datos")!.blocks[0].images.filter((image) => inserted.imageIds.includes(image.id));
  assert.equal(saved.length, 2);
  for (const image of saved) assert.match(image.src, /uploads%2F2026-12%2F(macro|micro)\.png/);
  // The Datos file service does not list it: the editor keeps it where it is, with its file.
  const merged = mergeDatosImages(inserted.sections, []);
  assert.deepEqual(datosOf(merged).blocks[0].images.filter((image) => image.croquis).map((image) => image.src), images.map((image) => image.src));
});
