/**
 * Videos 9.7 and 9.8: a concept's «Formato de celda», its width and its
 * «Alineación», and the «Quitar huecos por columna» of its container, are
 * saved with the valuation and reopen as they were. A table moved to
 * another section and one duplicated keep their content. Every datum is invented.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import { createTable } from "../../src/features/valuations/components/workspace/model/content-factories";
import type { AppSection, Block, Concept, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { duplicateContentItem, moveContentItemTo } from "../../src/features/valuations/services/structure-transfer";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

const concept = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, enabled: true, ...extra });
const block = (id: string, extra: Partial<Block>): Block =>
  ({ id, title: "DATOS DEL BIEN", sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [], ...extra } as Block);
const section = (id: string, blocks: Block[]): AppSection =>
  ({ id, label: "", title: id.toUpperCase(), sourceFile: "", enabled: true, required: false, blocks } as AppSection);

const save = (fixture: Fixture, sections: AppSection[]) =>
  saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: buildSectionsPayload(sections) as never });

async function reload(fixture: Fixture, sectionId: string) {
  const detail = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  const found = initialSectionsFor(detail).find((item) => getCanonicalSectionKey(item.id) === getCanonicalSectionKey(sectionId));
  assert.ok(found, `${sectionId} reloads`);
  return found;
}

test("a concept's cell format, width and alignment and its block's «Quitar huecos» reopen as saved", async () => {
  const fixture = await createValuationFixture();
  const target = block("bloque-vehiculo", {
    concepts: [
      concept("c-marca", "Marca", "Suzuki", { cellStyle: "shaded-boxed", cellFit: "content", align: "center" }),
      concept("c-color", "Color", "Gris oxford", { cellStyle: "color" }),
      concept("c-modelo", "Modelo", "Jimny"),
    ],
    contentLayout: { version: 2, rows: [
      { id: "r1", columns: [{ id: "a1", items: [{ type: "concept", id: "c-marca" }] }, { id: "b1", items: [{ type: "concept", id: "c-color" }] }] },
      { id: "r2", columns: [{ id: "a2", items: [{ type: "concept", id: "c-modelo" }] }] },
    ] },
    conceptPresentation: { mode: "custom", labelGuideOffsetPx: 140, columnGaps: "left" },
  });
  await save(fixture, [section("terreno", [target])]);
  const reloaded = (await reload(fixture, "terreno")).blocks.find((item) => item.id === "bloque-vehiculo");
  assert.ok(reloaded);
  const byId = new Map(reloaded.concepts.map((item) => [item.id, item]));
  const marca = byId.get("c-marca")!;
  assert.deepEqual([marca.cellStyle, marca.cellFit, marca.align], ["shaded-boxed", "content", "center"]);
  assert.equal(byId.get("c-color")?.cellStyle, "color");
  assert.deepEqual([byId.get("c-modelo")?.cellStyle, byId.get("c-modelo")?.align], [undefined, undefined]);
  assert.equal(reloaded.conceptPresentation?.columnGaps, "left");
  assert.equal(reloaded.conceptPresentation?.labelGuideOffsetPx, 140);
});

test("a table duplicated and one moved to another section are saved with their content", async () => {
  const fixture = await createValuationFixture();
  const table = { ...createTable(), title: "VIDA ÚTIL DEL BIEN" } as TableContent;
  const sections = [
    section("terreno", [block("bloque-a", { concepts: [concept("c-uno", "Uso", "Particular")], tables: [table] })]),
    section("consideraciones", [block("bloque-b", { title: "OTRA SECCIÓN" })]),
  ];
  const duplicated = duplicateContentItem(sections, { sectionId: "terreno", blockId: "bloque-a" }, { type: "table", id: table.id });
  assert.ok(duplicated.changed);
  const moved = moveContentItemTo(duplicated.sections, { sectionId: "terreno", blockId: "bloque-a" }, { type: "table", id: table.id }, { sectionId: "consideraciones", blockId: "bloque-b" });
  assert.ok(moved.changed);
  await save(fixture, moved.sections);

  const terreno = (await reload(fixture, "terreno")).blocks.find((item) => item.id === "bloque-a");
  const otra = (await reload(fixture, "consideraciones")).blocks.find((item) => item.id === "bloque-b");
  assert.deepEqual(terreno?.tables.map((item) => item.title), ["VIDA ÚTIL DEL BIEN"]);
  assert.notEqual(terreno?.tables[0].id, table.id, "the copy stays");
  assert.deepEqual(otra?.tables.map((item) => item.title), ["VIDA ÚTIL DEL BIEN"]);
});
