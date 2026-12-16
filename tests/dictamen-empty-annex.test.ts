/**
 * Production test of 16 Dec 2026: a valuation made with the base template
 * «Terreno urbano con construcción» printed «ANEXO 2. MAPA COMPARABLES» as a
 * page with its title alone (no map generated yet), and the machinery one an
 * «Anexo fotográfico» without photos. Print rule 14: an annex with nothing in
 * it but titles has no page and takes no number; a dictamen concluded before
 * prints it as it did. A chapter's empty block still prints as a heading.
 * Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";

import type { AppSection, Block, ImageContent } from "../src/features/valuations/model";
import { formatDocumentBlockTitle } from "../src/features/valuations/components/document-block-title-bar";
import { initialSectionsFromDocument } from "../src/features/valuations/components/workspace/model/initial-hydration";
import { resequenceSections } from "../src/features/valuations/components/workspace/model/section-numbering";
import { baseTemplateSections } from "../src/features/valuations/services/base-template-document";
import { annexPrintsNothing } from "../src/features/valuations/services/hidden-content";
import { printableSectionGroups } from "../src/features/valuations/services/printable-sections";

const block = (id: string, extra: Partial<Block> = {}): Block =>
  ({ id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [], ...extra });
const section = (id: string, blocks: Block[], extra: Partial<AppSection> = {}): AppSection =>
  ({ id, label: "", title: id.toUpperCase(), sourceFile: "", enabled: true, required: false, blocks, ...extra });
const image = (id: string, src: string): ImageContent => ({ id, title: "Croquis de comparables", src, enabled: true });
const written = { id: "c", label: "Dato", value: "1", enabled: true };

/** The title each printed section prints on its first block, as the dictamen does. */
function printed(sections: AppSection[], printVersion?: number) {
  return printableSectionGroups(sections, { printVersion }).flat().map((item) => {
    const first = item.blocks.find((entry) => entry.enabled && entry.sectionLabel) ?? item.blocks[0];
    return first ? formatDocumentBlockTitle(first.sectionLabel, first.title) : item.id;
  });
}

const document = (photos: Block, map: Block): AppSection[] => [
  section("caratula", [block("portada", { concepts: [written] })]),
  section("datos", [block("datos-1", { concepts: [written] })]),
  section("conclusiones", [block("conclusion", { concepts: [written] })]),
  section("fotosSujeto", [photos]),
  section("mapaComparables", [map]),
];

test("an annex with nothing but its title printed a page with the title alone (the bug, rule 13 and before)", () => {
  const sections = resequenceSections(document(block("fotos"), block("mapa")), { emptyAnnexesOut: false });
  assert.deepEqual(printed(sections, 13), ["PORTADA", "I. DATOS-1", "II. CONCLUSION", "ANEXO 1. FOTOS", "ANEXO 2. MAPA"]);
});

test("rule 14: an annex with nothing to print has no page and takes no number; the next one is ANEXO 1", () => {
  const empty = resequenceSections(document(block("fotos"), block("mapa")));
  assert.deepEqual(printed(empty), ["PORTADA", "I. DATOS-1", "II. CONCLUSION"]);

  // The map generated: the map annex prints, as ANEXO 1 while the photos annex is still empty.
  const withMap = resequenceSections(document(block("fotos"), block("mapa", { images: [image("croquis-1", "/api/archivos/inventado/croquis.png")] })));
  assert.deepEqual(printed(withMap), ["PORTADA", "I. DATOS-1", "II. CONCLUSION", "ANEXO 1. MAPA"]);
  assert.deepEqual(withMap.map((item) => item.label), ["", "I", "II", "", "ANEXO 1"]);

  // Both with something: both print, numbered in order.
  const both = resequenceSections(document(block("fotos", { images: [image("foto-1", "https://cdn.example.test/foto.jpg")] }), block("mapa", { concepts: [written] })));
  assert.deepEqual(printed(both), ["PORTADA", "I. DATOS-1", "II. CONCLUSION", "ANEXO 1. FOTOS", "ANEXO 2. MAPA"]);
});

test("what counts as nothing: a photo slot without its file, concepts not written, a hidden photo; a generated block prints by its own rules", () => {
  assert.equal(annexPrintsNothing(section("a", [block("slot", { images: [image("slot", "")], concepts: [{ ...written, value: "  " }] })])), true);
  assert.equal(annexPrintsNothing(section("a", [block("oculta", { images: [{ ...image("f", "/foto.jpg"), enabled: false }] })])), true);
  assert.equal(annexPrintsNothing(section("a", [block("sub", { apartados: [{ id: "ap", title: "SUB", enabled: true, concepts: [], images: [image("f", "")], tables: [] }] })])), true);
  assert.equal(annexPrintsNothing(section("a", [block("sub", { apartados: [{ id: "ap", title: "SUB", enabled: true, concepts: [written], images: [], tables: [] }] })])), false);
  assert.equal(annexPrintsNothing(section("a", [block("motor-mercado-terreno_venta-fotos")])), false);
});

test("the sections of photographs and maps are annexes wherever they are: the machinery «Anexo fotográfico» before the conclusion", () => {
  const sections = (photos: Block) => resequenceSections([
    section("caratula", [block("portada", { concepts: [written] })]),
    section("datosGenerales", [block("datos-1", { concepts: [written] })]),
    section("fotosSujeto", [photos]),
    section("homologacion", [block("factores", { concepts: [written] })]),
    section("conclusiones", [block("conclusion", { concepts: [written] })]),
  ]);
  assert.deepEqual(printed(sections(block("anexo fotográfico"))), ["PORTADA", "I. DATOS-1", "II. FACTORES", "III. CONCLUSION"]);
  assert.deepEqual(printed(sections(block("anexo fotográfico", { images: [image("foto", "/api/archivos/inventado/foto.jpg")] }))),
    ["PORTADA", "I. DATOS-1", "II. ANEXO FOTOGRÁFICO", "III. FACTORES", "IV. CONCLUSION"]);
  // Concluded with rule 13: as it printed.
  assert.deepEqual(printed(resequenceSections(sections(block("anexo fotográfico")), { emptyAnnexesOut: false }), 13), ["PORTADA", "I. DATOS-1", "II. ANEXO FOTOGRÁFICO", "III. FACTORES", "IV. CONCLUSION"]);
});

test("a chapter keeps its empty block as a heading: only annexes change", () => {
  const sections = resequenceSections([
    section("caratula", [block("portada", { concepts: [written] })]),
    section("datos", [block("encabezado"), block("datos-1", { concepts: [written] })]),
    section("conclusiones", [block("conclusion", { concepts: [written] })]),
  ]);
  assert.deepEqual(printed(sections), ["PORTADA", "I. ENCABEZADO", "III. CONCLUSION"]);
});

test("a valuation made with each base template prints no annex that is only a title", () => {
  for (const key of ["TERRENO_URBANO_CONSTRUCCION", "EQUIPO_MAQUINARIA"] as const) {
    const sections = initialSectionsFromDocument(baseTemplateSections(key));
    const titles = printed(sections);
    assert.equal(titles.some((title) => /ANEXO|MAPA COMPARABLES/.test(title)), false, `${key}: ${titles.join(" | ")}`);
    const ids = printableSectionGroups(sections).flat().map((item) => item.id);
    assert.equal(ids.includes("fotosSujeto") || ids.includes("mapaComparables"), false, `${key}: ${ids.join(", ")}`);
    // Concluded with rule 13, the same document printed its empty annexes.
    const before = initialSectionsFromDocument(baseTemplateSections(key), { emptyAnnexesOut: false });
    assert.deepEqual(printed(before, 13).filter((title) => /ANEXO/.test(title)),
      key === "TERRENO_URBANO_CONSTRUCCION" ? ["ANEXO 1. FOTOGRAFÍAS DE SUJETO", "ANEXO 2. MAPA COMPARABLES"] : ["V. ANEXO FOTOGRÁFICO DEL SUJETO"]);
  }
});
