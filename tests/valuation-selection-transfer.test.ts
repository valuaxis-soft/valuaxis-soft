/**
 * Concepts, images and tables chosen together in a block and moved, copied,
 * duplicated or deleted in one step (video 9.9, 01:31: «poder seleccionar
 * varias imágenes… y llevarlos a otro lado, moverlas en conjunto»).
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { AppSection, Block, ContentLayout, ImageContent, TableContent } from "../src/features/valuations/model";
import { resolveContentLayout } from "../src/features/valuations/services/content-layout";
import {
  contentDestinations,
  copyContentTo,
  duplicateContent,
  moveContentTo,
  removeContent,
  type ContentRef,
} from "../src/features/valuations/services/structure-transfer";

const image = (id: string): ImageContent => ({ id, title: `Foto ${id}`, src: `/uploads/${id}.jpg` });
const table = (id: string): TableContent => ({ id, title: `Tabla ${id}`, columns: ["A"], rows: [["1"]] });

/** Rows of refs: [["c:a", "i:f1"]] is one row with a concept and an image side by side. */
function layout(rows: string[][]): ContentLayout {
  const typeOf = { c: "concept", i: "image", t: "table" } as const;
  return {
    version: 2,
    rows: rows.map((refs, rowIndex) => ({
      id: `r-${rowIndex}`,
      columns: refs.map((ref, columnIndex) => {
        const [kind, id] = ref.split(":") as ["c" | "i" | "t", string];
        return { id: `c-${rowIndex}-${columnIndex}`, items: [{ type: typeOf[kind], id }] };
      }),
    })),
  };
}

function block(id: string, rows: string[][]): Block {
  const refs = rows.flat();
  const ids = (kind: string) => refs.filter((ref) => ref.startsWith(`${kind}:`)).map((ref) => ref.slice(2));
  return {
    id,
    title: id.toUpperCase(),
    sectionLabel: "",
    enabled: true,
    required: false,
    concepts: ids("c").map((conceptId) => ({ id: conceptId, label: conceptId, value: `valor ${conceptId}`, enabled: true })),
    images: ids("i").map(image),
    tables: ids("t").map(table),
    apartados: [],
    contentLayout: layout(rows),
  };
}

const section = (id: string, blocks: Block[]): AppSection => ({ id, label: "", title: id.toUpperCase(), sourceFile: "", enabled: true, required: false, blocks });

const findBlock = (sections: AppSection[], sectionId: string, blockId: string) =>
  sections.find((item) => item.id === sectionId)!.blocks.find((item) => item.id === blockId)!;
const rowsOf = (container: Block) => resolveContentLayout(container).rows.map((row) => row.columns.map((column) => `${column.items[0].type[0]}:${column.items[0].id}`));

const document = () => [
  section("caratula", [block("portada", [["c:titulo"]])]),
  section("terreno", [block("fotos", [["c:nota"], ["i:f1", "i:f2"], ["t:t1"], ["i:f3"]])]),
  section("anexos", [block("reporte", [["c:intro"]])]),
];

const chosen: ContentRef[] = [{ type: "image", id: "f1" }, { type: "image", id: "f2" }, { type: "table", id: "t1" }, { type: "concept", id: "nota" }];

test("images, a table and a concept chosen together go to another section in one step, in their rows and order", () => {
  const result = moveContentTo(document(), { sectionId: "terreno", blockId: "fotos" }, chosen, { sectionId: "anexos", blockId: "reporte" });
  assert.equal(result.changed, true);
  const source = findBlock(result.sections, "terreno", "fotos");
  assert.deepEqual(rowsOf(source), [["i:f3"]]);
  assert.deepEqual(source.images.map((item) => item.id), ["f3"]);
  assert.deepEqual(source.tables, []);
  const destination = findBlock(result.sections, "anexos", "reporte");
  // The two photos that shared a row still share it; the same ids, so nothing pointing at them breaks.
  assert.deepEqual(rowsOf(destination), [["c:intro"], ["c:nota"], ["i:f1", "i:f2"], ["t:t1"]]);
  assert.deepEqual(destination.images.map((item) => item.id), ["f1", "f2"]);
  assert.deepEqual(destination.tables.map((item) => item.id), ["t1"]);
});

test("a copy goes under new ids and keeps the source as it was", () => {
  const sections = document();
  const result = copyContentTo(sections, { sectionId: "terreno", blockId: "fotos" }, chosen, { sectionId: "anexos", blockId: "reporte" });
  assert.equal(result.changed, true);
  assert.deepEqual(rowsOf(findBlock(result.sections, "terreno", "fotos")), rowsOf(findBlock(sections, "terreno", "fotos")));
  const destination = findBlock(result.sections, "anexos", "reporte");
  const rows = rowsOf(destination);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[2].map((ref) => ref[0]), ["i", "i"], "the photos side by side, as they were");
  const ids = [...destination.images.map((item) => item.id), ...destination.tables.map((item) => item.id), ...destination.concepts.map((item) => item.id)];
  for (const old of ["f1", "f2", "t1", "nota"]) assert.equal(ids.includes(old), false, `${old} is a new id`);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(destination.images.map((item) => item.src), ["/uploads/f1.jpg", "/uploads/f2.jpg"]);
  assert.equal(destination.concepts.find((item) => item.label === "nota")?.value, "valor nota");
});

test("«Duplicar» puts the copies right after the last chosen row", () => {
  const result = duplicateContent(document(), { sectionId: "terreno", blockId: "fotos" }, [{ type: "image", id: "f1" }, { type: "image", id: "f2" }]);
  const rows = rowsOf(findBlock(result.sections, "terreno", "fotos"));
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.slice(0, 2), [["c:nota"], ["i:f1", "i:f2"]]);
  assert.equal(rows[2].length, 2);
  assert.ok(rows[2].every((ref) => ref.startsWith("i:") && !["i:f1", "i:f2"].includes(ref)));
  assert.deepEqual(rows.slice(3), [["t:t1"], ["i:f3"]]);
});

test("«Eliminar» takes the chosen items out in one step", () => {
  const result = removeContent(document(), { sectionId: "terreno", blockId: "fotos" }, [{ type: "image", id: "f2" }, { type: "table", id: "t1" }]);
  const source = findBlock(result.sections, "terreno", "fotos");
  assert.deepEqual(rowsOf(source), [["c:nota"], ["i:f1"], ["i:f3"]]);
  assert.deepEqual(source.tables, []);
});

test("the carátula takes the concepts but not images nor tables, and is not offered for them", () => {
  const sections = document();
  const refused = moveContentTo(sections, { sectionId: "terreno", blockId: "fotos" }, chosen, { sectionId: "caratula", blockId: "portada" });
  assert.equal(refused.changed, false);
  assert.match(refused.reason ?? "", /carátula/);
  assert.equal(contentDestinations(sections, { sectionId: "terreno", blockId: "fotos" }, chosen).some((item) => item.address.sectionId === "caratula"), false);
  assert.equal(contentDestinations(sections, { sectionId: "terreno", blockId: "fotos" }, [{ type: "concept", id: "nota" }]).some((item) => item.address.sectionId === "caratula"), true);
});

test("the photos of Datos generales are not taken there from another section", () => {
  const sections = [...document(), section("datos", [block("fotos-datos", [["c:x"]])])];
  const refused = moveContentTo(sections, { sectionId: "terreno", blockId: "fotos" }, [{ type: "image", id: "f1" }], { sectionId: "datos", blockId: "fotos-datos" });
  assert.equal(refused.changed, false);
  // Out of it, they go.
  const out = moveContentTo(
    [section("datos", [block("fotos-datos", [["i:d1"]])]), section("anexos", [block("reporte", [["c:intro"]])])],
    { sectionId: "datos", blockId: "fotos-datos" }, [{ type: "image", id: "d1" }], { sectionId: "anexos", blockId: "reporte" },
  );
  assert.equal(out.changed, true);
});
