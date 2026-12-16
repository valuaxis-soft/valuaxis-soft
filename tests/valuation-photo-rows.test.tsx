/**
 * Video of 15 Dec 2026 («vine a esta sección de fotografías de sujeto y las
 * quise acomodar una debajo de la otra y no se acomodaron»): the subject's
 * photographs print the rows of the editor. The editor showed each photo on
 * a row of its own and the dictamen grouped every two into a row, whatever
 * the appraiser had done; now the editor shows them two a row from the
 * start, and the dictamen prints what it shows (print rule 13). A dictamen
 * concluded before prints as it did. Every image is invented.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { Fragment, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { sectionFlowItems } from "../src/features/valuations/components/report-preview";
import { settledSnapshot } from "../src/features/valuations/components/workspace/model/settled-snapshot";
import { buildSectionsPayload } from "../src/features/valuations/components/workspace/model/save-payload";
import { blockMetadataFromContent, hydrateBlockMetadata } from "../src/features/valuations/metadata";
import type { AppSection, Block, ContentLayoutRowV2, ImageContent } from "../src/features/valuations/model";
import { resolveContentLayout } from "../src/features/valuations/services/content-layout";
import { arrangedPhotoBlock, photoGridBlock, photoGridColumns, withArrangedPhotos, withNewPhotosPaired } from "../src/features/valuations/services/photo-layout";
import { CURRENT_PRINT_VERSION, printsWith } from "../src/features/valuations/services/print-version";
import "./support/ssr-portal-shim";

const photo = (id: string, extra: Partial<ImageContent> = {}): ImageContent => ({ id, title: `${id}.jpg`, src: `/api/archivos/imagen?key=${id}`, enabled: true, layoutWidth: "full", ...extra });
const alone = (id: string): ContentLayoutRowV2 => ({ id: `r-${id}`, columns: [{ id: `c-${id}`, items: [{ type: "image", id }] }] });
const beside = (...ids: string[]): ContentLayoutRowV2 => ({ id: `r-${ids[0]}`, columns: ids.map((id) => ({ id: `c-${id}`, items: [{ type: "image" as const, id }] })) });

function photoBlock(rows: ContentLayoutRowV2[], extra: Partial<Block> = {}): Block {
  const ids = rows.flatMap((row) => row.columns.flatMap((column) => column.items.map((item) => item.id)));
  return { id: "fotos", title: "FOTOGRAFÍAS DE SUJETO", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], apartados: [], images: ids.map((id) => photo(id)), contentLayout: { version: 2, rows }, ...extra };
}
const section = (blocks: Block[], id = "fotosSujeto"): AppSection => ({ id, label: "", title: "FOTOGRAFÍAS SUJETO", sourceFile: "", enabled: true, required: false, blocks });
const rowsOf = (block: Pick<Block, "contentLayout" | "concepts" | "images" | "tables">) => resolveContentLayout(block as Block).rows.map((row) => row.columns.map((column) => column.items[0].id));

/** The photos of each printed row, in order, and whether the row prints as a row of several. */
function printedRows(source: AppSection, printVersion = CURRENT_PRINT_VERSION) {
  const html = renderToStaticMarkup(createElement(Fragment, null, ...sectionFlowItems(source, false, undefined, printVersion).map((item, index) => createElement(Fragment, { key: index }, item.node))));
  return [...html.matchAll(/<div class="[^"]*\bgrid\b[^"]*\b(grid-cols-[123])\b[^"]*"[^>]*>([\s\S]*?)(?=<div class="[^"]*\bgrid\b[^"]*\bgrid-cols-[123]\b|$)/g)]
    .map(([, columns, inner]) => ({ columns, photos: [...inner.matchAll(/alt="([^"]+)\.jpg"/g)].map((match) => match[1]), frames: [...inner.matchAll(/data-image-frame="(pair|lone)"/g)].map((match) => match[1]) }))
    .filter((row) => row.photos.length);
}

test("the video: two photos each in its row and two side by side print as the editor has them, not as a grid of 2 × 2", () => {
  const video = section([photoBlock([alone("cc3"), alone("cc2"), beside("cc4", "cc")])]);
  assert.deepEqual(printedRows(video), [
    { columns: "grid-cols-1", photos: ["cc3"], frames: ["lone"] },
    { columns: "grid-cols-1", photos: ["cc2"], frames: ["lone"] },
    { columns: "grid-cols-2", photos: ["cc4", "cc"], frames: ["pair", "pair"] },
  ]);
  // A dictamen concluded before rule 13 keeps the grid it was issued with.
  assert.deepEqual(printedRows(video, 12).map((row) => row.photos), [["cc3", "cc2"], ["cc4", "cc"]]);
  assert.ok(printsWith(CURRENT_PRINT_VERSION, 13));
});

test("photos never laid out (each on its row, as uploaded) still print two a row, and the editor now shows them so", () => {
  for (const count of [1, 2, 3, 4, 5]) {
    const ids = Array.from({ length: count }, (_, index) => `f${index + 1}`);
    const saved = photoBlock(ids.map(alone));
    const pairs = ids.reduce<string[][]>((rows, id, index) => (index % 2 ? [...rows.slice(0, -1), [...rows.at(-1)!, id]] : [...rows, [id]]), []);
    const shown = arrangedPhotoBlock(saved);
    assert.deepEqual(rowsOf(shown), pairs, `${count} photos in the editor`);
    assert.equal(shown.photosArranged, true);
    // What the server prints of the saved block is what the editor shows of it.
    assert.deepEqual(printedRows(section([saved])).map((row) => row.photos), pairs, `${count} photos saved before`);
    assert.deepEqual(printedRows(section([shown])).map((row) => row.photos), pairs, `${count} photos from the editor`);
    assert.deepEqual(printedRows(section([saved]), 12).map((row) => row.photos), pairs, `${count} photos concluded before`);
    // The odd last photo keeps the width it printed with (a cell of two), centered; the paired ones keep theirs.
    const last = shown.images.at(-1)!;
    assert.equal(last.layoutWidthPercent, count % 2 ? 50 : undefined, `${count}: the last photo`);
    assert.ok(shown.images.slice(0, -1).every((image) => image.layoutWidthPercent === undefined));
  }
  // The rows joined to the one before are gone from the block's flow.
  const flowed = arrangedPhotoBlock({ ...photoBlock(["a", "b", "c"].map(alone)), blockFlow: { version: 2, rows: ["a", "b", "c"].map((id) => ({ id: `bf-${id}`, items: [{ type: "content-row" as const, rowId: `r-${id}` }] })) } });
  assert.deepEqual((flowed.blockFlow as { rows: Array<{ items: Array<{ rowId: string }> }> }).rows.map((row) => row.items[0].rowId), ["r-a", "r-c"]);
});

test("once the editor showed a block, its rows are only the appraiser's: nothing groups them again", () => {
  const opened = arrangedPhotoBlock(photoBlock(["a", "b", "c", "d"].map(alone)));
  assert.equal(arrangedPhotoBlock(opened), opened);
  // He drags «b» under «a»: four photos, the first two one under the other.
  const dragged: Block = { ...opened, contentLayout: { version: 2, rows: [alone("a"), alone("b"), beside("c", "d")] } };
  assert.deepEqual(rowsOf(arrangedPhotoBlock(dragged)), [["a"], ["b"], ["c", "d"]]);
  assert.deepEqual(printedRows(section([dragged])).map((row) => row.photos), [["a"], ["b"], ["c", "d"]]);
  // Every photo one under the other, three side by side, and a photo beside a text of his.
  const stacked: Block = { ...opened, contentLayout: { version: 2, rows: ["a", "b", "c", "d"].map(alone) } };
  assert.deepEqual(printedRows(section([stacked])), ["a", "b", "c", "d"].map((id) => ({ columns: "grid-cols-1", photos: [id], frames: ["lone"] })));
  const three: Block = { ...opened, contentLayout: { version: 2, rows: [beside("a", "b", "c"), alone("d")] } };
  assert.deepEqual(printedRows(section([three])).map((row) => [row.columns, ...row.photos]), [["grid-cols-3", "a", "b", "c"], ["grid-cols-1", "d"]]);
  assert.equal(photoGridColumns(opened), 0, "no row is widened to a grid");
  assert.equal(photoGridColumns(opened, 12), 2);
  // The mark is saved with the block and read back.
  assert.equal(blockMetadataFromContent(dragged).photosArranged, true);
  assert.equal(hydrateBlockMetadata(JSON.parse(JSON.stringify(blockMetadataFromContent(dragged)))).photosArranged, true);
  assert.equal(hydrateBlockMetadata({}).photosArranged, undefined);
  assert.equal((buildSectionsPayload([section([dragged])]) as unknown as Array<{ blocks: Array<{ photosArranged?: boolean }> }>)[0].blocks[0].photosArranged, true);
});

test("a subbloque's photos follow the same rule, a croquis keeps its row, and the captions of FAL-11 stay", () => {
  const apartado = { id: "ap", title: "INTERIORES", enabled: true, concepts: [], tables: [], images: ["x", "y", "z"].map((id) => photo(id)), contentLayout: { version: 2 as const, rows: ["x", "y", "z"].map(alone) } };
  const block = arrangedPhotoBlock({ ...photoBlock([alone("a"), alone("m"), alone("b"), alone("c")]), apartados: [apartado] });
  assert.deepEqual(rowsOf(block.apartados[0]), [["x", "y"], ["z"]]);
  const withCroquis = arrangedPhotoBlock({ ...photoBlock([alone("a"), alone("m"), alone("b"), alone("c")]), images: [photo("a"), photo("m", { croquis: { kind: "comparables" } as never }), photo("b"), photo("c")] });
  assert.deepEqual(rowsOf(withCroquis), [["a"], ["m"], ["b", "c"]]);
  const described = photoGridBlock({ ...photoBlock([alone("a")]), images: [photo("a", { title: "Fachada inventada" })] });
  assert.deepEqual(described.images[0].captions, [{ id: "photo-caption", text: "Fachada inventada", position: "bottom", align: "center" }]);
  // An empty frame of the template keeps no width: the photo uploaded into it takes the whole one.
  assert.equal(arrangedPhotoBlock({ ...photoBlock([alone("a")]), images: [photo("a", { src: "", layoutWidth: undefined })] }).images[0].layoutWidthPercent, undefined);
});

test("only the subject's photographs: the fichas of the comparables keep their grid and other sections are not touched", () => {
  const fichas = photoBlock(["a", "b", "c"].map(alone), { id: "motor-mercado-terreno_venta-fotos" });
  assert.equal(arrangedPhotoBlock(fichas), fichas);
  assert.equal(photoGridColumns(fichas), 2);
  assert.deepEqual(rowsOf(photoGridBlock(fichas)), [["a", "b"], ["c"]]);
  const other = [section([photoBlock(["a", "b"].map(alone))], "terreno")];
  assert.equal(withArrangedPhotos(other), other);
  const photos = [section([photoBlock(["a", "b"].map(alone))])];
  const shown = withArrangedPhotos(photos);
  assert.deepEqual(rowsOf(shown[0].blocks[0]), [["a", "b"]]);
  assert.equal(withArrangedPhotos(shown), shown, "the same document once shown");
});

test("every change of the editor leaves the blocks of the photographs marked, and photos uploaded together go two a row", () => {
  const before = { meta: {}, caratula: {}, sections: [section([arrangedPhotoBlock(photoBlock([alone("a")]))])] } as never as Parameters<typeof settledSnapshot>[0];
  // A block added to the section, and photos dragged to it later.
  const added = settledSnapshot(before, { ...before, sections: [section([...before.sections[0].blocks, { ...photoBlock([]), id: "nuevo" }])] });
  assert.equal(added.sections[0].blocks[1].photosArranged, true);
  // Three photos uploaded at once after one the appraiser left alone: his stays, the new ones pair among themselves.
  const uploaded = withNewPhotosPaired({ ...photoBlock(["a", "n1", "n2", "n3"].map(alone)), photosArranged: true }, ["n1", "n2", "n3"]);
  assert.deepEqual(rowsOf(uploaded), [["a"], ["n1", "n2"], ["n3"]]);
  const one = photoBlock(["a", "n1"].map(alone));
  assert.equal(withNewPhotosPaired(one, ["n1"]), one, "one photo comes on its row");
});
