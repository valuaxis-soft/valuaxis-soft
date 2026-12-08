/**
 * Things side by side (videos 10.2 and 10.3, 8 Dec 2026): a box of values
 * joins a line keeping its side, passes whole to another table's boxes or
 * beside its table; a subbloque goes beside one of another Block of its
 * section, with a table that is filled in the section too. Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { withBoxTransferred, withBoxesBesideTable } from "../src/features/valuations/calculation/box-transfer";
import { arrangeBoxes, boxLayoutOf, withBoxMoved, withOwnTableBoxes } from "../src/features/valuations/calculation/conclusion-boxes";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { createConclusionBoxes } from "../src/features/valuations/components/workspace/model/content-factories";
import type { Apartado, AppSection, Block, BlockFlowV2, TableContent } from "../src/features/valuations/model";
import { ensureTerrenoSection, terrenoSection } from "../src/features/valuations/sections/terreno";
import { resolveBlockFlowV2 } from "../src/features/valuations/services/block-flow";
import { planApartadoSideSlots, planIncomingApartadoSideSlots } from "../src/features/valuations/services/content-drop";
import { resolveContentLayout } from "../src/features/valuations/services/content-layout";
import { apartadoCrossBlockReason, moveApartadoTo } from "../src/features/valuations/services/structure-transfer";
import { ensureTableV2, type TableSummaryBox, type TableV2 } from "../src/features/valuations/services/table";

const box = (id: string, align: TableSummaryBox["align"], label: string, value: string): TableSummaryBox => ({ id, align, position: "bottom", rows: [{ label, value }] });

/** The homologation's boxes: short, so two fit on a line. */
const calculated = () => ensureTableV2(generatedTable("motor-x-tabla", "Homologación", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"]], {
  summaryBoxes: [box("minimo", "start", "Mínimo:", "$ 100.00"), box("maximo", "end", "Máximo:", "$ 180.00"), box("valor", "end", "Valor:", "$ 150.00")],
}) as TableContent);

/** A table of boxes of the appraiser's own, with its rows. */
const ownBoxes = (id: string, rows: Array<{ label: string; value: string }>) => withOwnTableBoxes(ensureTableV2({ ...createConclusionBoxes(), id }), (layout) => ({
  ...layout,
  boxRows: { "recuadro-1": { extra: rows.map((row, index) => ({ id: `propio-${index + 1}`, ...row })) } },
}));

/** «Al lado de la tabla» creates a table of boxes with none yet. */
const emptyBoxes = (id: string): TableContent => {
  const table = { ...createConclusionBoxes(), id };
  const { ownBoxes: _boxes, ...schema } = (table as unknown as { schema: Record<string, unknown> }).schema;
  return { ...table, schema } as unknown as TableContent;
};

const apartado = (id: string, tables: TableContent[] = [], extra: Partial<Apartado> = {}): Apartado => ({ id, title: id.toUpperCase(), enabled: true, concepts: [], tables, images: [], ...extra });
const block = (id: string, apartados: Apartado[], extra: Partial<Block> = {}): Block => ({ id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [], apartados, ...extra });
const section = (id: string, blocks: Block[]): AppSection => ({ id, label: "", title: id.toUpperCase(), sourceFile: "", enabled: true, required: false, blocks });

const tablesOf = (sections: AppSection[]) => sections.flatMap((item) => item.blocks.flatMap((entry) => [...entry.tables, ...entry.apartados.flatMap((sub) => sub.tables)]));
const v2 = (sections: AppSection[], id: string) => ensureTableV2(tablesOf(sections).find((table) => table.id === id)!);
const shownLines = (table: TableV2) => arrangeBoxes(table).lines.map((line) => line.boxes.filter((item) => !item.hidden)).filter((boxes) => boxes.length).map((boxes) => boxes.map((item) => item.id).join("+"));

/* ── A box on the same line, on its side ───────────────────────────── */

test("video 10.2, 03:40: a box that joins a line keeps the line on its side", () => {
  const table = calculated();
  const arranged = arrangeBoxes(table);
  // The values go together, on the right, where the appraiser had them.
  const alone = withBoxMoved({}, arranged, "valor", { kind: "new", position: "bottom", before: null, align: "end" });
  const laid = { ...table, schema: { ...table.schema!, generated: { ...table.schema!.generated!, layout: alone } } } as TableV2;
  const withAlone = arrangeBoxes(laid);
  const right = withAlone.lines.find((line) => line.boxes.some((item) => item.id === "valor"))!;
  assert.equal(right.align, "end");
  const joined = withBoxMoved(alone, withAlone, "minimo", { kind: "line", line: right.id, index: 0 });
  const after = arrangeBoxes({ ...laid, schema: { ...laid.schema!, generated: { ...laid.schema!.generated!, layout: joined } } } as TableV2);
  const line = after.lines.find((item) => item.boxes.some((entry) => entry.id === "valor"))!;
  assert.deepEqual(line.boxes.map((item) => item.id), ["minimo", "valor"]);
  assert.equal(line.align, "end", "the line stays on the right; before, it went back to the left");
});

/* ── A whole box to another table ──────────────────────────────────── */

test("video 10.3, 04:20: a box of his own passes whole to the boxes of another table, title and rows; it is gone where it was", () => {
  const first = withOwnTableBoxes(ownBoxes("t1", [{ label: "Valor físico", value: "$ 1,000.00" }, { label: "Valor de mercado", value: "$ 1,200.00" }]), (layout) => ({ ...layout, boxLabels: { "recuadro-1.titulo": "RESUMEN" } }));
  const second = ownBoxes("t2", [{ label: "Valor concluido", value: "$ 1,100.00" }]);
  const sections = [section("custom-x", [block("b1", [apartado("a1", [first as unknown as TableContent])]), block("b2", [apartado("a2", [second as unknown as TableContent])])])];
  const next = withBoxTransferred(sections, { fromTable: "t1", boxId: "recuadro-1", toTable: "t2" });
  assert.ok(next);
  const target = arrangeBoxes(v2(next, "t2")).lines.flatMap((line) => line.boxes);
  assert.equal(target.length, 2);
  assert.deepEqual(target[1].rows.map((row) => row.label), ["Valor físico", "Valor de mercado"]);
  assert.deepEqual(arrangeBoxes(v2(next, "t1")).lines.flatMap((line) => line.boxes), [], "his own box is gone from where it was");
  // Not to its own table.
  assert.equal(withBoxTransferred(sections, { fromTable: "t1", boxId: "recuadro-1", toTable: "t1" }), null);
});

test("a box of the calculation passes as rows that read it, and stays hidden where it was: «Mostrar» brings it back", () => {
  const own = ownBoxes("t2", [{ label: "Nota", value: "1" }]);
  const sections = [section("mercado", [block("b1", [apartado("a1", [calculated() as unknown as TableContent, own as unknown as TableContent])])])];
  const next = withBoxTransferred(sections, { fromTable: "motor-x-tabla", boxId: "valor", toTable: "t2" });
  assert.ok(next);
  const arrived = arrangeBoxes(v2(next, "t2")).lines.flatMap((line) => line.boxes).at(-1)!;
  assert.equal(arrived.rows[0].label, "Valor:");
  assert.ok(boxLayoutOf(v2(next, "motor-x-tabla")).boxes?.hidden?.includes("valor"), "hidden, not deleted: the calculation still writes it");
});

test("video 10.2, 13:21: «Al lado de la tabla» puts its boxes in a table of boxes beside it, in its row, on the side chosen", () => {
  const holder = apartado("a1", [calculated() as unknown as TableContent]);
  const sections = [section("mercado", [block("b1", [holder])])];
  const right = withBoxesBesideTable(sections, { sectionId: "mercado", blockId: "b1", apartadoId: "a1" }, "motor-x-tabla", ["minimo", "maximo"], emptyBoxes("cajas"), "right");
  assert.ok(right);
  const container = right[0].blocks[0].apartados[0];
  assert.deepEqual(resolveContentLayout(container).rows.map((row) => row.columns.map((column) => column.items.map((item) => item.id).join())), [["motor-x-tabla", "cajas"]]);
  assert.equal(arrangeBoxes(v2(right, "cajas")).lines.flatMap((line) => line.boxes).length, 2);
  assert.deepEqual(shownLines(v2(right, "motor-x-tabla")), ["valor"], "what went beside is no longer printed under the table");
  const left = withBoxesBesideTable(sections, { sectionId: "mercado", blockId: "b1", apartadoId: "a1" }, "motor-x-tabla", ["valor"], emptyBoxes("cajas"), "left")!;
  assert.deepEqual(resolveContentLayout(left[0].blocks[0].apartados[0]).rows[0].columns.map((column) => column.items[0].id), ["cajas", "motor-x-tabla"]);
});

/* ── A subbloque beside one of another Block ───────────────────────── */

test("video 10.3, 03:55: a subbloque offers the places beside those of another Block it is dragged to", () => {
  const flow: BlockFlowV2 = { version: 2, rows: [{ id: "r1", items: [{ type: "apartado", apartadoId: "uno" }] }, { id: "r2", items: [{ type: "apartado", apartadoId: "dos" }, { type: "apartado", apartadoId: "tres" }] }] };
  const plan = planIncomingApartadoSideSlots(flow, "visita");
  assert.deepEqual(plan.get("uno"), ["left", "right"]);
  assert.ok(plan.get("dos")?.length, "beside a row of two it goes over or under one of them");
  assert.equal(planApartadoSideSlots(flow, "visita").size, 0, "in its own Block only, there was nothing to offer");
});

test("the Medidas y colindancias subbloque goes beside one of another Block of Info terreno, not to another section", () => {
  const terreno = ensureTerrenoSection({ ...structuredClone(terrenoSection), label: "III" });
  const main = terreno.blocks[0];
  const medidas = main.apartados[0];
  const other = block("otro", [apartado("acceso")]);
  const sections = [{ ...terreno, blocks: [main, other] }, section("custom-x", [block("z", [apartado("q")])])];
  assert.equal(apartadoCrossBlockReason(sections[0], medidas), null);
  const moved = moveApartadoTo(sections, { sectionId: terreno.id, blockId: main.id, apartadoId: medidas.id }, { sectionId: terreno.id, blockId: "otro" }, { placement: "end" }, { apartadoId: "acceso", placement: "right" });
  assert.equal(moved.changed, true);
  const destination = moved.sections[0].blocks.find((item) => item.id === "otro")!;
  assert.deepEqual(resolveBlockFlowV2(destination)!.rows.map((row) => row.items.map((item) => (item.type === "apartado" ? item.apartadoId : item.type))), [["acceso", medidas.id]]);
  // The table that is filled in Info terreno does not leave its section.
  const away = moveApartadoTo(sections, { sectionId: terreno.id, blockId: main.id, apartadoId: medidas.id }, { sectionId: "custom-x", blockId: "z" });
  assert.equal(away.changed, false);
  assert.match(away.reason ?? "", /no a otra/);
});
