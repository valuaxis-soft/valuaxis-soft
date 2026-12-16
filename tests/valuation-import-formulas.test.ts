/**
 * Production test of 16 Dec 2026: «Importar» a block from a template brought
 * a table reading «#REF!». Without «Incluir datos» the copy of a table kept
 * its formula rows and dropped the rows those formulas read (a «Total» over
 * the rows above it), so every such formula read a row that was gone. The
 * rows a kept formula reads now come too, blank. A formula that reads
 * something outside its block never read «#REF!»: it comes as its figure
 * (with the data) or blank, and the notice of the import now says how many.
 * Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";

import type { Apartado, AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import { blockWithoutData } from "../src/features/valuations/services/structure-transfer";
import { importFormulasNotice, importStructure, importTree, planImport, sectionLeaves } from "../src/features/valuations/services/structure-import";
import type { FormulaExpression, TableV2 } from "../src/features/valuations/services/table";
import { formulaErrorLabel } from "../src/features/valuations/services/table-formula-engine";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";

const cell = (tableId: string | undefined, rowId: string, columnId = "b"): FormulaExpression => ({ type: "operand", operand: { type: "cell", ...(tableId ? { tableId } : {}), rowId, columnId } });
const conceptRef = (conceptId: string): FormulaExpression => ({ type: "operand", operand: { type: "concept", conceptId } });
const add = (left: FormulaExpression, right: FormulaExpression): FormulaExpression => ({ type: "binary", operator: "ADD", left, right });
const sum = (tableId: string | undefined, from: string, to: string): FormulaExpression => ({
  type: "function", name: "SUM", args: [{ type: "operand", operand: { type: "span", ...(tableId ? { tableId } : {}), from: { rowId: from, columnId: "b" }, to: { rowId: to, columnId: "b" } } }],
});
const formula = (expression: FormulaExpression) => ({ kind: "formula" as const, formula: { expression } });
const value = (text: string) => ({ kind: "value" as const, value: text });
type Row = TableV2["rows"][number];
const table = (id: string, rows: Row[]): TableContent =>
  ({ id, title: id, version: 2, columns: [{ id: "a", name: "Concepto" }, { id: "b", name: "Importe" }], rows }) as unknown as TableContent;
const concept = (id: string, label: string, text: string): Concept => ({ id, label, value: text, enabled: true, type: "number" } as Concept);
const apartado = (id: string, tables: TableContent[]): Apartado => ({ id, title: id.toUpperCase(), enabled: true, concepts: [], images: [], tables });
const block = (id: string, extra: Partial<Block>): Block => ({ id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [], ...extra });
const section = (id: string, blocks: Block[]): AppSection => ({ id, label: "", title: id.toUpperCase(), sourceFile: "", enabled: true, required: false, blocks });

/** A template's section: a block with a table of totals that reads its own rows, a concept and another table of the block, and a concept and a table of another block. */
function source(): AppSection[] {
  const costs = table("tbl-costos", [
    { id: "r1", cells: { a: value("Obra negra"), b: value("100") } },
    { id: "r2", cells: { a: value("Acabados"), b: value("50") } },
    { id: "r3", cells: { a: value("Instalaciones"), b: value("25") } },
    { id: "nota", cells: { a: value("Renglón que nadie lee"), b: value("1") } },
    { id: "total", cells: { a: value("Total"), b: formula(add(cell("tbl-costos", "r1"), cell(undefined, "r2"))) } },
    { id: "suma", cells: { a: value("Suma"), b: formula(sum(undefined, "r1", "r3")) } },
    { id: "indiviso", cells: { a: value("Más indiviso"), b: formula(add(cell(undefined, "r1"), conceptRef("c-indiviso"))) } },
    { id: "otra", cells: { a: value("De la otra tabla"), b: formula(cell("tbl-datos", "d2")) } },
    { id: "fuera-concepto", cells: { a: value("Con un concepto de otro bloque"), b: formula(add(cell(undefined, "r1"), conceptRef("c-fuera"))) } },
    { id: "fuera-tabla", cells: { a: value("Con una tabla de otro bloque"), b: formula(cell("tbl-fuera", "f1")) } },
  ]);
  const data = table("tbl-datos", [{ id: "d1", cells: { a: value("Uno"), b: value("3") } }, { id: "d2", cells: { a: value("Dos"), b: value("7") } }]);
  const outside = table("tbl-fuera", [{ id: "f1", cells: { a: value("Dato"), b: value("9") } }]);
  return applyValuationFormulas([section("costos-propios", [
    block("b-costos", { concepts: [concept("c-indiviso", "Indiviso", "5"), { ...concept("c-total", "Total del bloque", ""), formula: { expression: cell("tbl-costos", "r3") } }], tables: [costs], apartados: [apartado("ap-datos", [data])] }),
    block("b-fuera", { concepts: [concept("c-fuera", "Dato de fuera", "3")], tables: [outside] }),
  ])]);
}

const destination = (): AppSection[] => [section("costos-propios", [block("mio", { concepts: [concept("mio-c", "Propio", "1")] })])];

function importBlocks(ids: string[], options: { includeData: boolean }) {
  const tree = importTree(source());
  const leaves = new Set(tree.flatMap((item) => sectionLeaves({ ...item, blocks: item.blocks.filter((entry) => ids.includes(entry.block.id)) })));
  const target = destination();
  const result = importStructure(target, "costos-propios", planImport(tree, { leaves, wholeSections: new Set() }, target), { ...options, includeImages: false, withoutPersonalData: true });
  assert.equal(result.changed, true);
  return { result, sections: applyValuationFormulas(result.sections) };
}

/** What each cell of the «Importe» column of the imported tables shows, by the row's id: its text, or the formula's figure or error. */
function shown(sections: AppSection[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of sections[0].blocks.filter((entry) => entry.id !== "mio")) {
    for (const container of [item, ...item.apartados]) {
      for (const content of container.tables as unknown as TableV2[]) {
        for (const row of content.rows) {
          const b = row.cells.b;
          if (!b) continue;
          if (b.kind === "value") out[row.id] = b.value;
          else {
            const result = content.formulaResults?.[`${row.id}:b`];
            out[row.id] = !result ? "?" : result.ok ? `=${result.value}` : formulaErrorLabel(result.error);
          }
        }
      }
    }
  }
  return out;
}

test("imported without data, a table's formulas read the rows that came with them, never #REF!", () => {
  const { sections, result } = importBlocks(["b-costos"], { includeData: false });
  const cells = shown(sections);
  assert.equal(Object.values(cells).includes("#REF!"), false, `a formula of the import reads #REF!: ${JSON.stringify(cells)}`);
  // The rows the formulas read come blank, with the formulas over them; a row nobody reads stays behind, as before.
  assert.deepEqual(cells, { r1: "", r2: "", r3: "", total: "=0", suma: "=0", indiviso: "=0", otra: "=0", d2: "" });
  // The appraiser writes the figures and the formulas give theirs: they read the copy's rows.
  const [, imported] = sections[0].blocks;
  const written = applyValuationFormulas([{ ...sections[0], blocks: [sections[0].blocks[0], {
    ...imported,
    tables: (imported.tables as unknown as TableV2[]).map((content) => ({ ...content, formulaResults: undefined, rows: content.rows.map((row) => (row.id === "r1" || row.id === "r2" ? { ...row, cells: { ...row.cells, b: value(row.id === "r1" ? "200" : "30") } } : row)) })) as unknown as TableContent[],
  }] }]);
  const after = shown(written);
  assert.deepEqual([after.total, after.suma], ["=230", "=230"]);
  // The concept that reads a cell of the table reads the copy's too.
  const total = written[0].blocks[1].concepts.find((item) => item.label === "Total del bloque")!;
  assert.ok(total.formula, "the concept kept its formula");
  assert.notEqual(total.value, "#REF!");
  // The two formulas that read the other block did not come; the notice says so.
  assert.equal(result.summary?.detachedFormulas, 2);
  assert.equal(importFormulasNotice(result.summary!, false), "2 fórmulas leen datos que no se importaron con su bloque: llegaron en blanco.");
});

test("imported with data, the formulas inside the block stay formulas and the ones reading outside bring their figure", () => {
  const { sections, result } = importBlocks(["b-costos"], { includeData: true });
  assert.deepEqual(shown(sections), {
    r1: "100", r2: "50", r3: "25", nota: "1", total: "=150", suma: "=175", indiviso: "=105", otra: "=7",
    "fuera-concepto": "103", "fuera-tabla": "9", d1: "3", d2: "7",
  });
  assert.equal(importFormulasNotice(result.summary!, true), "2 fórmulas leen datos que no se importaron con su bloque: llegaron con su cifra, sin la fórmula.");
});

test("a block whose formulas all read inside it says nothing", () => {
  const { result } = importBlocks(["b-fuera"], { includeData: false });
  assert.equal(result.summary?.detachedFormulas, undefined);
  assert.equal(importFormulasNotice(result.summary!, false), null);
});

test("a template saved without data keeps the rows its formulas read, so a valuation made with it reads no #REF!", () => {
  // A template keeps every id and every block, so the formulas that read another block stay too.
  const kept = source()[0].blocks.map((item) => blockWithoutData(item, { includeData: false, includeImages: false, withoutPersonalData: true }));
  const rows = (kept[0].tables[0] as unknown as TableV2).rows.map((row) => row.id);
  assert.deepEqual(rows, ["r1", "r2", "r3", "total", "suma", "indiviso", "otra", "fuera-concepto", "fuera-tabla"]);
  const cells = shown(applyValuationFormulas([section("costos-propios", [block("mio", {}), ...kept])]));
  assert.equal(Object.values(cells).includes("#REF!"), false, JSON.stringify(cells));
});

test("every block of the base templates imported without data reads no #REF! (the machinery «VIDA ÚTIL DEL BIEN» did)", async () => {
  const { baseTemplateSections } = await import("../src/features/valuations/services/base-template-document");
  const refs = (sections: AppSection[], blockIds: Set<string>) => sections.flatMap((item) => item.blocks.filter((entry) => blockIds.has(entry.id)).flatMap((entry) =>
    [entry, ...entry.apartados].flatMap((container) => [
      ...container.concepts.filter((concept) => concept.formula && /#REF!/.test(concept.value)).map((concept) => `${entry.title}: ${concept.label}`),
      ...(container.tables as unknown as TableV2[]).flatMap((content) => Object.entries(content.formulaResults ?? {})
        .filter(([, result]) => !result.ok && formulaErrorLabel(result.error) === "#REF!").map(([cellKey]) => `${entry.title}: ${content.title} ${cellKey}`)),
    ])));
  for (const [key, other] of [["EQUIPO_MAQUINARIA", "TERRENO_URBANO_CONSTRUCCION"], ["TERRENO_URBANO_CONSTRUCCION", "EQUIPO_MAQUINARIA"]] as const) {
    const tree = importTree(applyValuationFormulas(baseTemplateSections(key)));
    const found: string[] = [];
    let imported = 0;
    for (const item of tree) {
      for (const entry of item.blocks) {
        const target = applyValuationFormulas(baseTemplateSections(other));
        const into = (target.find((candidate) => candidate.id === item.section.id && candidate.id !== "caratula") ?? target.find((candidate) => candidate.id !== "caratula"))!;
        const before = new Set(target.flatMap((candidate) => candidate.blocks.map((block) => block.id)));
        const leaves = new Set(sectionLeaves({ ...item, blocks: [entry] }));
        const result = importStructure(target, into.id, planImport(tree, { leaves, wholeSections: new Set() }, target), { includeData: false, includeImages: false, withoutPersonalData: true });
        if (!result.changed) continue;
        imported += 1;
        const after = applyValuationFormulas(result.sections);
        found.push(...refs(after, new Set(after.flatMap((candidate) => candidate.blocks.map((block) => block.id)).filter((id) => !before.has(id)))));
      }
    }
    assert.ok(imported > 10, `${key}: ${imported} blocks imported`);
    assert.deepEqual(found, [], key);
  }
});
