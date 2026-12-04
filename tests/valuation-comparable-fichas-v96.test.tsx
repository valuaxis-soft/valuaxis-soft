/**
 * Videos 9.5 and 9.6 (3 Dec 2026), the annex «Croquis y fotografías de
 * comparables» and what the dictamen must not print:
 *  - 9.5, 03:44: «Encontrado en Comparables del despacho (avalúo …)» is a
 *    reference of the search, never printed in any approach.
 *  - 9.6, 15:58: each ficha prints all its data under its photo, in a frame
 *    of its own; a changed price or observation rewrites it.
 *  - 9.6, 17:06 and 19:01: «Completa» fills the cell; one a row and the
 *    whole photo can be chosen.
 *  - 9.6, 16:43: a croquis or image goes to another block or subbloque.
 *  - 9.6, 19:45: fichas whose market is out of the dictamen say so.
 *  - 9.6, 18:10: a lone image that does not load keeps a frame.
 * Every datum is invented.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { characteristicsLine, fichaLines, marketPhotoBlocks, withGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { linkableCardFields } from "../src/features/valuations/calculation/market-table-columns";
import { MACHINERY_OFFER_FIELDS } from "../src/features/valuations/calculation/machinery-market-columns";
import { defaultMarketSettings, type ComparableDto, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import { printedNotes, withProvenance } from "../src/features/valuations/comparable-search/normalize";
import { DocumentImage } from "../src/features/valuations/components/document-image";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { ComparableFichas } from "../src/features/valuations/components/workspace/comparable-fichas-panel";
import type { AppSection, Block } from "../src/features/valuations/model";
import { photoGridBlock } from "../src/features/valuations/services/photo-layout";
import { imageDestinations, moveImageTo } from "../src/features/valuations/services/structure-transfer";
import "./support/ssr-portal-shim";

const PROVENANCE = "Encontrado en Comparables del despacho (avalúo XYZ-0001).";

function comparable(reference: number, overrides: Partial<ComparableDto> = {}): ComparableDto {
  return {
    id: `c-${reference}`, reference, location: `Calle Inventada ${reference}, Villa Ejemplo`, area: 200, price: 2_000_000,
    landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null,
    notes: `Predio plano.\n${PROVENANCE}`, sourceName: "Portal de prueba", contactName: null, contactPhone: null, url: null, offerDate: "2026-10-08",
    photos: [{ id: `f${reference}`, title: `f${reference}`, url: `/api/archivos/imagen?key=f${reference}` }],
    factors: [],
    ...overrides,
  };
}
const market = (comparables: ComparableDto[]): MarketCalculationDto => ({ settings: defaultMarketSettings("TERRENO_VENTA"), comparables, locked: false });
const annex = (blocks: Block[]): AppSection => ({ id: "croquisComparables", label: "", title: "CROQUIS", sourceFile: "", enabled: true, required: false, blocks });

test("9.5: the note of where a comparable was found is kept in its notes and never printed", () => {
  const found = withProvenance({ notes: "Predio plano." } as never, "Comparables del despacho", "avalúo XYZ-0001");
  assert.match(found.notes ?? "", /Encontrado en/, "the ficha keeps it as a reference");
  assert.equal(printedNotes(found.notes), "Predio plano.");
  assert.equal(printedNotes(PROVENANCE), null, "nothing else: nothing printed");
  assert.equal(printedNotes(null), null);
  const item = comparable(1);
  const notesField = linkableCardFields(defaultMarketSettings("TERRENO_VENTA")).find((field) => field.key === "notes")!;
  assert.equal(characteristicsLine(item, [{ key: "notes", label: "OBSERVACIONES" } as never]), "OBSERVACIONES: Predio plano.");
  assert.equal(notesField.text(item), "Predio plano.", "the linked column «Observaciones»");
  const machineryNotes = MACHINERY_OFFER_FIELDS.find((column) => column.key === "notes")!;
  assert.equal(machineryNotes.text({ notes: `Unidad revisada.\n${PROVENANCE}` } as never), "Unidad revisada.");
  assert.ok(fichaLines(item).every((line) => !line.includes("Encontrado en")));
});

test("9.6: a ficha prints its number and location, price, surface, unit value, source, date and observations, all under its photo", () => {
  assert.deepEqual(fichaLines(comparable(3)), [
    "C-3 · Calle Inventada 3, Villa Ejemplo",
    "Precio: $ 2,000,000.00 · Superficie: 200.00 m² · Valor unitario: $ 10,000.00/m²",
    "Fuente: Portal de prueba · Fecha de la oferta: 08/10/2026",
    "Observaciones: Predio plano.",
  ]);
  assert.deepEqual(fichaLines(comparable(4, { price: null, area: null, sourceName: null, offerDate: null, notes: null })), ["C-4 · Calle Inventada 4, Villa Ejemplo"], "only what was captured");
  const [block] = marketPhotoBlocks(market([comparable(1), comparable(2)]));
  assert.ok(block.images.every((image) => image.captions?.every((caption) => caption.position === "bottom" && caption.align === "left")));
});

test("9.6: a price or an observation changed rewrites the data of the ficha already in the annex", () => {
  const placed = annex(marketPhotoBlocks(market([comparable(1)])));
  const changed = market([comparable(1, { price: 2_500_000, notes: "Con barda." })]);
  const rewritten = withGeneratedBlocks(placed, "TERRENO_VENTA", marketPhotoBlocks(changed), { kind: "fotos", position: "end" });
  const lines = rewritten.blocks[0].images[0].captions?.map((caption) => caption.text);
  assert.ok(lines?.some((line) => line.startsWith("Precio: $ 2,500,000.00")), lines?.join(" | "));
  assert.ok(lines?.includes("Observaciones: Con barda."));
});

test("9.6: with print rule 5 «Completa» fills the cell, one a row is offered and the whole photo too; before it, as it printed", () => {
  const [block] = marketPhotoBlocks(market([1, 2, 3].map((n) => comparable(n))));
  assert.ok(photoGridBlock(block, 5).images.every((image) => image.layoutWidthPercent === 100), "an image without a size printed at 70 %");
  assert.ok(photoGridBlock(block, 4).images.every((image) => image.layoutWidthPercent === undefined), "a concluded dictamen prints as before");
  const one = photoGridBlock({ ...block, photoGrid: { perRow: 1, size: 100 } }, 5);
  assert.deepEqual(one.contentLayout?.rows.map((row) => row.columns.length), [1, 1, 1]);
  const whole = photoGridBlock({ ...block, photoGrid: { perRow: 2, size: 85, fit: "contain" } }, 5);
  assert.ok(whole.images.every((image) => image.framing?.size.fit === "contain" && image.layoutWidthPercent === 85));
});

test("9.6: with print rule 5 a ficha prints in a frame of its own with its data, the labels in bold; before it, loose captions", () => {
  const [image] = marketPhotoBlocks(market([comparable(1)]))[0].images;
  const html = (version: number) => renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentImage, { image, sideBySide: true })));
  const now = html(5);
  assert.match(now, /data-ficha=""/);
  assert.match(now, /data-ficha-data=""/);
  assert.match(now, /<span class="font-semibold">Precio:<\/span>/);
  assert.doesNotMatch(html(4), /data-ficha/);
});

test("9.6: the block of fichas shows each ficha with its data, the choices of any image and why it does not print", () => {
  const [block] = marketPhotoBlocks(market([comparable(1), comparable(2)]));
  const html = renderToStaticMarkup(createElement(ComparableFichas, { block, readOnly: false, onUpdateBlock: () => undefined, unprinted: "Estas fichas no se imprimen: su mercado no está en el dictamen." }));
  assert.match(html, /Calle Inventada 2/);
  assert.match(html, /data-ficha-line="">Precio: \$ 2,000,000\.00/);
  assert.match(html, /1 ficha \(a todo lo ancho\)/);
  assert.match(html, /Mínima \(50 %\)/);
  assert.match(html, /Imagen completa/);
  assert.match(html, /data-fichas-unprinted="">Estas fichas no se imprimen/);
});

test("9.6: a croquis goes to another block or subbloque, keeping its id; the fichas, the carátula and the calculation's blocks refuse", () => {
  const croquis = { id: "croquis-macro-2", title: "Croquis de macrolocalización", src: "/uploads/macro.png", croquis: { kind: "macro" } } as Block["images"][number];
  const own = (id: string, images: Block["images"] = [], apartados: Block["apartados"] = []): Block => ({ id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images, apartados });
  const sub = { id: "sub-1", title: "Micro", concepts: [], tables: [], images: [] } as unknown as Block["apartados"][number];
  const [fichas] = marketPhotoBlocks(market([comparable(1)]));
  const sections: AppSection[] = [
    { id: "caratula", label: "", title: "CARÁTULA", sourceFile: "", enabled: true, required: true, blocks: [own("portada")] },
    annex([own("croquis-a", [croquis]), own("croquis-b", [], [sub]), fichas]),
  ];
  const source = { sectionId: "croquisComparables", blockId: "croquis-a" };
  const moved = moveImageTo(sections, source, croquis.id, { sectionId: "croquisComparables", blockId: "croquis-b", apartadoId: "sub-1" });
  assert.ok(moved.changed, moved.reason);
  const after = moved.sections[1].blocks;
  assert.equal(after[0].images.length, 0);
  assert.ok(!JSON.stringify(after[0].contentLayout ?? {}).includes(croquis.id), "its row leaves the block");
  assert.equal(after[1].apartados[0].images[0].id, croquis.id);
  assert.ok(JSON.stringify(after[1].apartados[0].contentLayout).includes(croquis.id), "it takes a row of its own");
  const places = imageDestinations(sections, source, croquis.id).map((destination) => destination.address.blockId);
  assert.ok(places.includes("croquis-b"));
  assert.ok(!places.includes("portada"), "the carátula takes no images");
  assert.ok(!places.includes(fichas.id), "a block the calculation writes would not keep it");
  assert.equal(moveImageTo(sections, source, croquis.id, { sectionId: "caratula", blockId: "portada" }).changed, false);
  const ficha = moveImageTo(sections, { sectionId: "croquisComparables", blockId: fichas.id }, fichas.images[0].id, { sectionId: "croquisComparables", blockId: "croquis-b" });
  assert.equal(ficha.changed, false);
  assert.match(ficha.reason ?? "", /fichas de comparables/);
});

test("9.6: a lone image keeps the room of a photo while it loads instead of a bare line (print rule 5)", () => {
  const image = { id: "croquis-macro", title: "Croquis", src: "/uploads/no-existe.png" } as Block["images"][number];
  const now = renderToStaticMarkup(createElement(PrintVersionProvider, { version: 5 }, createElement(DocumentImage, { image })));
  assert.match(now, /min-height:96px/);
  const before = renderToStaticMarkup(createElement(PrintVersionProvider, { version: 4 }, createElement(DocumentImage, { image })));
  assert.doesNotMatch(before, /min-height/);
});

test("QA week 9: an image of the template with no file prints nothing, not «No se proporcionó» (print rule 5)", () => {
  const image = { id: "croquis-comparable-01", title: "CROQUIS O FOTOGRAFÍA DE COMPARABLE", src: "" } as Block["images"][number];
  const html = (version: number) => renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentImage, { image })));
  assert.equal(html(5), "");
  assert.match(html(4), /No se proporcionó/, "a dictamen concluded before prints as it did");
});

test("QA of 9.6.17: «Mover a…» of a photo of Datos offers the other blocks, as the selection does; nothing moves into Datos", () => {
  const photo = { id: "datos-foto-1", title: "Fachada", src: "https://bucket.example/datos/fachada.jpg?X-Amz-Signature=x" } as Block["images"][number];
  const own = (id: string, images: Block["images"] = []): Block => ({ id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images, apartados: [] });
  const sections: AppSection[] = [
    { id: "datosGenerales", label: "I", title: "DATOS", sourceFile: "", enabled: true, required: true, blocks: [own("datos-a", [photo])] },
    { id: "fotografias", label: "VII", title: "FOTOGRAFÍAS", sourceFile: "", enabled: true, required: false, blocks: [own("fotos-a")] },
  ];
  const source = { sectionId: "datosGenerales", blockId: "datos-a" };
  const places = imageDestinations(sections, source, photo.id).map((destination) => `${destination.address.sectionId}/${destination.address.blockId}`);
  assert.deepEqual(places, ["datosGenerales/datos-a", "fotografias/fotos-a"]);
  const moved = moveImageTo(sections, source, photo.id, { sectionId: "fotografias", blockId: "fotos-a" });
  assert.ok(moved.changed, moved.reason);
  assert.equal(moved.sections[1].blocks[0].images[0].src, photo.src, "with its file");
  const back = moveImageTo(moved.sections, { sectionId: "fotografias", blockId: "fotos-a" }, photo.id, source);
  assert.equal(back.changed, false);
  assert.match(back.reason ?? "", /Datos generales se suben en esa sección/);
});
