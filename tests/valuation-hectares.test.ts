/**
 * Hectares as a real unit (video 10.3, 8 Dec 2026): a rural land valued in
 * hectares, 1 ha = 10,000 m². The figures are those of the firm's Excel
 * «FORMATO AVALUO PT-TR TERR RURAL OFICIAL», sheet VI. ENF. MERCADO: four
 * comparables of 4,780 / 4,700 / 3,200 / 2,800 m², a subject of 3,857.50 m²
 * («00-38-57.50 ha»), $7,000,000/ha adopted → $700/m² → subtotal
 * $2,700,250.00 (with $6,900,000/ha: $690/m², $2,661,675.00).
 */
import assert from "node:assert/strict";
import test from "node:test";

import { applyConceptFormulaEverywhere } from "../src/features/valuations/concept-links";
import { hydrateConceptMetadata, conceptMetadataFromContent } from "../src/features/valuations/metadata";
import type { AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import {
  conceptEditText,
  conceptValueFromInput,
  editsInShownUnit,
  formatAgrarianHectares,
  formatConceptValueForDocument,
  formatNumericValue,
  normalizeNumericConceptInput,
  parseAgrarianHectares,
  sourceUnitOnFormatChange,
} from "../src/features/valuations/services/concept-value-format";
import { buildFormulaIndex, columnLetter, compileFormula } from "../src/features/valuations/services/formula-references";
import { ensureTableV2, numericCellProblem, setCellFormula, tableValueFormat, tableValueUnit, type TableCellFormat, type TableV2 } from "../src/features/valuations/services/table";
import { evaluateTableFormulas, formatFormulaNumber, getCellDisplayValue } from "../src/features/valuations/services/table-formula-engine";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";

/* ------------------------------------------------------------------ */
/*  Builders                                                           */
/* ------------------------------------------------------------------ */

const concept = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, ...extra });

const MONEY: TableCellFormat = { type: "currency", precision: 2 };
const M2: TableCellFormat = { type: "measurement", unit: "m2", precision: 2 };
const HA_A_CA: TableCellFormat = { type: "measurement", unit: "ha-a-ca" };
const PER_HA: TableCellFormat = { type: "currency", unit: "mxn-ha", precision: 2 };

/** A table of values, ids c1, c2… and r1, r2…, each column with its format. */
function tableOf(id: string, title: string, columns: Array<[string, TableCellFormat | undefined]>, rows: string[][]): TableV2 {
  return {
    id,
    title,
    version: 2,
    columns: columns.map(([name, format], index) => ({ id: `c${index + 1}`, name, ...(format ? { format } : {}) })),
    rows: rows.map((row, rowIndex) => ({
      id: `r${rowIndex + 1}`,
      cells: Object.fromEntries(row.map((value, columnIndex) => [`c${columnIndex + 1}`, { kind: "value" as const, value }])),
    })),
  };
}

function sectionsOf(concepts: Concept[], tables: TableV2[] = []): AppSection[] {
  const block: Block = {
    id: "bloque-1",
    title: "Enfoque de mercado",
    sectionLabel: "",
    enabled: true,
    required: false,
    concepts,
    apartados: [],
    tables: tables as unknown as TableContent[],
    images: [],
  };
  return [{ id: "mercado", label: "MERCADO", title: "MERCADO", sourceFile: "", enabled: true, required: false, blocks: [block] }];
}

/** Writes a formula in a concept or a cell, as the editor does. */
function write(sections: AppSection[], target: { concept: string } | { table: string; address: string }, text: string): AppSection[] {
  const index = buildFormulaIndex(sections);
  return sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => {
      if ("concept" in target) {
        const compiled = compileFormula(text, { index });
        assert.ok(compiled.ok, `${text}${compiled.ok ? "" : `: ${compiled.message}`}`);
        return { ...block, concepts: applyConceptFormulaEverywhere(block.concepts, target.concept, compiled.formula) };
      }
      return {
        ...block,
        tables: block.tables.map((table) => {
          const v2 = ensureTableV2(table);
          if (v2.id !== target.table) return table;
          const compiled = compileFormula(text, { index, table: v2 });
          assert.ok(compiled.ok, `${text}${compiled.ok ? "" : `: ${compiled.message}`}`);
          const [, letters, number] = /^([A-Z]+)(\d+)$/.exec(target.address)!;
          const column = v2.columns.find((_, columnIndex) => columnLetter(columnIndex) === letters)!;
          return setCellFormula(v2, v2.rows[Number(number) - 1].id, column.id, compiled.formula) as unknown as TableContent;
        }),
      };
    }),
  }));
}

const conceptOf = (sections: AppSection[], id: string) => sections[0].blocks[0].concepts.find((item) => item.id === id)!;
const printed = (sections: AppSection[], id: string) => formatConceptValueForDocument(conceptOf(sections, id));

function cellOf(sections: AppSection[], tableId: string, address: string) {
  const table = ensureTableV2(sections[0].blocks[0].tables.find((item) => ensureTableV2(item).id === tableId)!);
  const [, letters, number] = /^([A-Z]+)(\d+)$/.exec(address)!;
  const column = table.columns.find((_, columnIndex) => columnLetter(columnIndex) === letters)!;
  return getCellDisplayValue(table, table.rows[Number(number) - 1].id, column.id, evaluateTableFormulas(table));
}

/* ------------------------------------------------------------------ */
/*  The agrarian notation                                              */
/* ------------------------------------------------------------------ */

test("hectares as the agrarian surveys write them, as the firm's Excel shows them", () => {
  assert.equal(formatAgrarianHectares(0.38575), "00-38-57.50");
  assert.equal(formatAgrarianHectares(0.478), "00-47-80.00");
  assert.equal(formatAgrarianHectares(0.47), "00-47-00.00");
  assert.equal(formatAgrarianHectares(0.32), "00-32-00.00");
  assert.equal(formatAgrarianHectares(0.28), "00-28-00.00");
  assert.equal(formatAgrarianHectares(125.000312), "125-00-03.12");

  assert.equal(parseAgrarianHectares("00-38-57.50"), 0.38575);
  assert.equal(parseAgrarianHectares("00-47-80.00 ha"), 0.478);
  assert.equal(parseAgrarianHectares("12-50-00 has"), 12.5);
  assert.equal(parseAgrarianHectares("00-120-00"), null, "áreas go up to 99");
  assert.equal(parseAgrarianHectares("2026-12-08"), null, "a date is not a surface");
  assert.equal(parseAgrarianHectares("3,857.50"), null);
});

/* ------------------------------------------------------------------ */
/*  Concepts                                                           */
/* ------------------------------------------------------------------ */

test("a surface kept in m² prints in hectares, decimal or agrarian; a unit value per m² or per hectare", () => {
  assert.equal(formatNumericValue("3857.5", { valueFormat: "ha", sourceUnit: "m2" }), "0.38575 ha");
  assert.equal(formatNumericValue("3857.5", { valueFormat: "ha-a-ca", sourceUnit: "m2" }), "00-38-57.50 ha");
  assert.equal(formatNumericValue("0.38575", { valueFormat: "m2", sourceUnit: "ha" }), "3,857.5 m²");
  assert.equal(formatNumericValue("7000000", { valueFormat: "mxn-ha" }), "$7,000,000.00/ha");
  assert.equal(formatNumericValue("7000000", { valueFormat: "mxn-m2", sourceUnit: "mxn-ha" }), "$700.00/m²");
  assert.equal(formatNumericValue("690", { valueFormat: "mxn-ha", sourceUnit: "mxn-m2" }), "$6,900,000.00/ha");
  // A text written as the surveys do in a concept that shows them so reads the same.
  assert.equal(formatNumericValue("00-38-57.50", { valueFormat: "ha-a-ca" }), "00-38-57.50 ha");
  // In any other format such a text prints as written, as it always did.
  assert.equal(formatNumericValue("00-38-57.50 ha", { valueFormat: "ha" }), "00-38-57.50 ha");
});

test("a concept kept in m² and shown in hectares is written in hectares and stores m²", () => {
  const surface = concept("s", "Superficie total de terreno", "3857.5", { type: "number", valueFormat: "ha", sourceUnit: "m2" });
  const normalize = (text: string) => normalizeNumericConceptInput(text, surface);
  assert.equal(editsInShownUnit(surface), true);
  assert.equal(conceptEditText(surface), "0.38575");
  assert.equal(conceptValueFromInput(surface, "0.5", normalize), "5000");
  assert.equal(conceptValueFromInput(surface, "00-38-57.50", normalize), "3857.5", "the agrarian notation is read where hectares are shown");
  assert.equal(conceptValueFromInput(surface, "", normalize), "");

  const agrarian = concept("a", "Superficie", "3857.5", { type: "number", valueFormat: "ha-a-ca", sourceUnit: "m2" });
  assert.equal(conceptEditText(agrarian), "00-38-57.50");
  assert.equal(conceptValueFromInput(agrarian, "00-47-80", (text) => normalizeNumericConceptInput(text, agrarian)), "4780");

  // Captured in hectares from the start: stored as typed, in hectares.
  const hectares = concept("h", "Superficie", "", { type: "number", valueFormat: "ha-a-ca", sourceUnit: "plain" });
  assert.equal(conceptValueFromInput(hectares, "00-38-57.50", (text) => normalizeNumericConceptInput(text, hectares)), "0.38575");

  // Without a conversion a concept behaves as it always did.
  const meters = concept("m", "Superficie", "3857.5", { type: "number", valueFormat: "m2", sourceUnit: "m2" });
  assert.equal(editsInShownUnit(meters), false);
  assert.equal(conceptEditText(meters), "3857.5");
  assert.equal(conceptValueFromInput(meters, "1,234.5", (text) => normalizeNumericConceptInput(text, meters)), "1234.5");
});

test("changing the format keeps the figure shown in the unit it was shown in", () => {
  // Typed with no unit, then given m²: the value is in m², so hectares convert it.
  assert.equal(sourceUnitOnFormatChange(concept("a", "S", "3857.5", { type: "number", valueFormat: "m2", sourceUnit: "plain" })), "m2");
  // Never given a source: the first format it had.
  assert.equal(sourceUnitOnFormatChange(concept("b", "S", "3857.5", { type: "number", valueFormat: "m2" })), "m2");
  // Already a conversion (kept in m², shown in ha): it keeps m².
  assert.equal(sourceUnitOnFormatChange(concept("c", "S", "3857.5", { type: "number", valueFormat: "ha", sourceUnit: "m2" })), undefined);
  // A figure with no unit stays as it was.
  assert.equal(sourceUnitOnFormatChange(concept("d", "S", "12", { type: "number", sourceUnit: "plain" })), undefined);
});

test("the new formats are kept when the valuation is saved and read again", () => {
  for (const format of ["ha-a-ca", "mxn-m2", "mxn-ha"] as const) {
    const payload = conceptMetadataFromContent({ ...concept("x", "X", "1", { type: "number", valueFormat: format, sourceUnit: format }), enabled: true });
    const read = hydrateConceptMetadata({ kind: "concept", payload });
    assert.equal(read.valueFormat, format);
    assert.equal(read.sourceUnit, format);
  }
});

/* ------------------------------------------------------------------ */
/*  Formulas of concepts                                               */
/* ------------------------------------------------------------------ */

function subject() {
  return sectionsOf([
    concept("c-sup", "Superficie de sujeto", "3857.5", { type: "number", valueFormat: "m2", sourceUnit: "m2" }),
    concept("c-sup-ha", "Superficie de sujeto (ha)", "", { type: "number", valueFormat: "ha-a-ca", sourceUnit: "m" }),
    concept("c-sup-dec", "Superficie en hectáreas", "", { type: "number", valueFormat: "ha", sourceUnit: "ha" }),
    concept("c-vu-ha", "Valor homologado a utilizar ($/ha)", "7000000", { type: "number", valueFormat: "mxn-ha" }),
    concept("c-vu-m2", "Valor homologado a utilizar ($/m²)", "", { type: "number", valueFormat: "mxn-m2" }),
    concept("c-subtotal", "Subtotal", "", { type: "currency", valueFormat: "mxn" }),
    concept("c-subtotal-ha", "Subtotal en hectáreas", "", { type: "currency", valueFormat: "mxn" }),
  ]);
}

test("«=» a surface in m² chosen in hectares gives the hectares (video 10.3, 01:20: it printed 3,857.5 ha)", () => {
  let sections = subject();
  sections = write(sections, { concept: "c-sup-ha" }, "=[Superficie de sujeto]");
  sections = write(sections, { concept: "c-sup-dec" }, "=[Superficie de sujeto]");
  const computed = applyValuationFormulas(sections);
  assert.equal(printed(computed, "c-sup-ha"), "00-38-57.50 ha");
  assert.equal(printed(computed, "c-sup-dec"), "0.38575 ha");
  assert.equal(applyValuationFormulas(computed), computed, "applying again changes nothing");

  // A dictamen concluded before print rule 7 computes bare numbers, as it was printed.
  const issued = applyValuationFormulas(sections, { units: false });
  assert.equal(printed(issued, "c-sup-dec"), "3,857.5 ha");
});

test("$/ha to $/m² and the land's value, as the firm's Excel computes it", () => {
  let sections = subject();
  sections = write(sections, { concept: "c-vu-m2" }, "=[Valor homologado a utilizar ($/ha)]");
  // m² times $/ha: computed in hectares, as «=(T48/10000)*T45».
  sections = write(sections, { concept: "c-subtotal" }, "=[Superficie de sujeto]*[Valor homologado a utilizar ($/ha)]");
  // The same with the surface in hectares and the value per m².
  sections = write(sections, { concept: "c-sup-dec" }, "=[Superficie de sujeto]");
  sections = write(sections, { concept: "c-subtotal-ha" }, "=[Superficie en hectáreas]*[Valor homologado a utilizar ($/m²)]");
  const computed = applyValuationFormulas(sections);
  assert.equal(printed(computed, "c-vu-m2"), "$700.00/m²");
  assert.equal(conceptOf(computed, "c-subtotal").value, "2700250.00");
  assert.equal(conceptOf(computed, "c-subtotal-ha").value, "2700250.00");

  // $6,900,000/ha: $690/m² and $2,661,675.00.
  const lower = applyValuationFormulas(computed.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => ({ ...block, concepts: block.concepts.map((item) => (item.id === "c-vu-ha" ? { ...item, value: "6900000" } : item)) })),
  })));
  assert.equal(printed(lower, "c-vu-m2"), "$690.00/m²");
  assert.equal(conceptOf(lower, "c-subtotal").value, "2661675.00");
});

/* ------------------------------------------------------------------ */
/*  Tables                                                             */
/* ------------------------------------------------------------------ */

function comparables() {
  return tableOf("t-comp", "Homologación", [["Oferta $", MONEY], ["Sup. terreno (m²)", M2], ["Sup. terreno (ha)", HA_A_CA], ["Valor unitario $/ha", PER_HA]], [
    ["3120000", "4780", "", ""],
    ["2900000", "4700", "", ""],
    ["2500000", "3200", "", ""],
    ["2100000", "2800", "", ""],
  ]);
}

test("the comparables' table: the surface in hectares and the unit value per hectare (sheet VI. ENF. MERCADO)", () => {
  let sections = sectionsOf([], [comparables()]);
  for (const row of [1, 2, 3, 4]) {
    sections = write(sections, { table: "t-comp", address: `C${row}` }, `=B${row}`);
    // An amount over a surface in m²: shown per hectare.
    sections = write(sections, { table: "t-comp", address: `D${row}` }, `=A${row}/B${row}`);
  }
  const computed = applyValuationFormulas(sections);
  assert.deepEqual([1, 2, 3, 4].map((row) => cellOf(computed, "t-comp", `C${row}`)), ["00-47-80.00 ha", "00-47-00.00 ha", "00-32-00.00 ha", "00-28-00.00 ha"]);
  assert.deepEqual([1, 2, 3, 4].map((row) => cellOf(computed, "t-comp", `D${row}`)), ["$6,527,196.65/ha", "$6,170,212.77/ha", "$7,812,500.00/ha", "$7,500,000.00/ha"]);

  // The same over the surface in hectares gives the same unit value.
  const overHectares = applyValuationFormulas(write(computed, { table: "t-comp", address: "D1" }, "=A1/C1"));
  assert.equal(cellOf(overHectares, "t-comp", "D1"), "$6,527,196.65/ha");

  // Before print rule 7 the cells computed bare numbers, without the unit of their column, as they printed.
  const issued = applyValuationFormulas(sections, { units: false });
  assert.equal(cellOf(issued, "t-comp", "C1"), "4,780");
  assert.equal(cellOf(issued, "t-comp", "D1"), "652.7197");
});

test("hectares typed as the surveys write them in a cell are a figure for the formulas", () => {
  const table = tableOf("t-sup", "Superficies", [["Sup. (ha)", HA_A_CA], ["Sup. (m²)", M2]], [["00-38-57.50", ""]]);
  assert.equal(numericCellProblem(table, "c1", table.rows[0].cells.c1), null);
  const computed = applyValuationFormulas(write(sectionsOf([], [table]), { table: "t-sup", address: "B1" }, "=A1"));
  assert.equal(cellOf(computed, "t-sup", "B1"), "3,857.50 m²");
});

test("«Unidades de valor» of a cell offers $/m², $/ha and the agrarian hectares", () => {
  for (const unit of ["mxn-m2", "mxn-ha", "ha-a-ca"] as const) {
    const format = tableValueFormat({ kind: "unit", unit }, undefined);
    assert.deepEqual(tableValueUnit(format ?? undefined), { kind: "unit", unit });
  }
  assert.equal(formatFormulaNumber(700, { type: "currency", unit: "mxn-m2", precision: 2 }), "$700.00/m²");
  assert.equal(formatFormulaNumber(0.38575, HA_A_CA), "00-38-57.50 ha");
});
