/**
 * The formulas of a whole valuation: cells that read other tables and
 * concepts, and concepts computed from other concepts and cells.
 *
 * `applyValuationFormulas` computes all of them in dependency order and
 * writes the results where the document reads them: the value of each
 * computed concept, and `formulaResults` on each table. The editor applies it
 * to every change of the document, and the dictamen when it loads, so the
 * preview, the printed dictamen and the PDF show what the editor shows.
 *
 * Pure TypeScript — no React, no side effects.
 */
import type { Apartado, AppSection, Block, Concept, ConceptValueFormat, TableContent } from "../model";
import {
  convertUnitValue,
  isAreaUnit,
  isNumericConcept,
  isUnitPriceUnit,
  parseAgrarianHectares,
  quantityUnit,
  resolveConceptValueFormat,
  resolveEffectiveSourceUnit,
  sameUnitFamily,
} from "./concept-value-format";
import { roundDecimal, parseDecimal } from "../calculation/free-formula";
import { boxFormulaRows, boxRowReferenceId, namedBoxRows } from "../calculation/conclusion-boxes";
import { roundIfSet } from "../engine/rounding";
import { canonicalTable } from "./formula-references";
import type { FormulaResult, TableFormula, TableV2 } from "./table";
import {
  FORMULA_RESULT_MAX_DECIMALS,
  evaluateFormulaWorld,
  formatFormulaNumber,
  formulaErrorLabel,
  readSourceNumber,
  referenceKey,
  type FormulaConceptSource,
  type SourceValue,
} from "./table-formula-engine";

/** Concept types whose value is a text or a number, and so can be computed or read by a formula. */
export function conceptTakesFormula(concept: Pick<Concept, "type">) {
  return concept.type === undefined || concept.type === "text" || concept.type === "number" || concept.type === "currency" || concept.type === "measurement";
}

/**
 * Whether a concept holds a number a formula could use: a formula of its own
 * or a value that reads as one, as the formula reads it. A surface written
 * «250.00 m²» in a concept of type Texto is 250 (video 10.4, 02:45: «no viene
 * el valor de superficie de construcción»). `withUnit: false` counts only a
 * bare figure («250», «$ 9,000.00», «5 %»).
 */
export function conceptHasNumericValue(concept: Pick<Concept, "type" | "value" | "formula">, { withUnit = true }: { withUnit?: boolean } = {}) {
  if (!conceptTakesFormula(concept)) return false;
  if (concept.formula?.expression) return true;
  const value = concept.value.trim();
  if (!value) return false;
  return parseDecimal(value) !== null || (withUnit && readSourceNumber(value).kind === "number");
}

const hasFormula = (concept: Concept): concept is Concept & { formula: TableFormula } =>
  Boolean(concept.formula?.expression) && conceptTakesFormula(concept);

/** Units a number is converted between when the concept shows a unit other than the one it was captured in. */
function displayedIn(value: number, from: ConceptValueFormat, to: ConceptValueFormat) {
  return from === to ? value : convertUnitValue(value, from, to) ?? value;
}

/**
 * The number a concept contributes to a formula: the one it shows. "169.78 m²"
 * is 169.78, "$ 9,000.00" is 9000, and a concept shown as a percentage is its
 * fraction (5 % is 0.05).
 */
export function conceptSourceValue(concept: Concept, value = concept.value, options: { units?: boolean } = {}): SourceValue {
  if (!conceptTakesFormula(concept)) return value.trim() ? { kind: "text" } : { kind: "blank" };
  const format = resolveConceptValueFormat(concept);
  // With units (print rule 7), a surface shown as the agrarian surveys write it («00-38-57.50 ha») is its hectares.
  const read = options.units ? readConceptFigure(concept, value) : readSourceNumber(value);
  if (read.kind !== "number" || !isNumericConcept(concept)) return read;
  const shown = displayedIn(read.value, resolveEffectiveSourceUnit(concept), format);
  const unit = options.units ? quantityUnit(format) : undefined;
  return {
    kind: "number",
    value: format === "percent" && !value.includes("%") ? shown / 100 : shown,
    money: read.money || format === "mxn" || isUnitPriceUnit(unit),
    ...(unit ? { unit } : {}),
  };
}

function readConceptFigure(concept: Concept, value: string): SourceValue {
  const read = readSourceNumber(value);
  if (read.kind !== "text" || !isNumericConcept(concept)) return read;
  const hectares = parseAgrarianHectares(value);
  if (hectares === null) return read;
  // In the unit the value is kept in, or, kept with none, in the one it shows.
  const source = resolveEffectiveSourceUnit(concept);
  const kept = isAreaUnit(source) ? source : resolveConceptValueFormat(concept);
  return { kind: "number", value: isAreaUnit(kept) ? convertUnitValue(hectares, "ha", kept) ?? hectares : hectares, money: false };
}

function plainNumber(value: number, decimals: number) {
  const fixed = roundDecimal(value, decimals).toFixed(decimals);
  const trimmed = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return trimmed === "-0" ? "0" : trimmed;
}

/**
 * The value a computed concept stores for a result, so that the concept's
 * format prints it: the bare number for a concept with a unit (two decimals
 * for money), and the number as read for a concept without one. An error is
 * stored as the spreadsheet mark it shows (#REF!, #DIV/0!…).
 */
export function conceptFormulaValue(concept: Concept, result: FormulaResult, blankAsEmpty = false): string {
  if (!result.ok) return formulaErrorLabel(result.error);
  // Nothing captured yet: no figure and no words («CERO PESOS» of a method not filled in, video 9.2).
  if (blankAsEmpty && result.blank) return "";
  if (!isNumericConcept(concept)) return formatFormulaNumber(result.value, undefined, result.money === true);
  const format = resolveConceptValueFormat(concept);
  if (format === "mxn") return roundDecimal(result.value, 2).toFixed(2);
  // A surface or a unit value in the unit the concept shows (print rule 7): «=Superficie» of 3,857.50 m² in hectares is 0.38575.
  const inShown = result.unit && quantityUnit(format) && sameUnitFamily(result.unit, format) ? convertUnitValue(result.value, result.unit, format) ?? result.value : result.value;
  const shown = format === "percent" ? inShown * 100 : inShown;
  const source = resolveEffectiveSourceUnit(concept);
  const stored = displayedIn(shown, format, source);
  return plainNumber(stored, FORMULA_RESULT_MAX_DECIMALS + extraDecimals(result.unit, stored === shown ? format : source));
}

/** The decimals a figure needs past the usual four when it goes to a larger unit: m² to hectares, four more. */
function extraDecimals(from: ConceptValueFormat | undefined, to: ConceptValueFormat) {
  if (!from || from === to) return 0;
  const ratio = convertUnitValue(1, to, from);
  return ratio && ratio > 1 ? Math.round(Math.log10(ratio)) : 0;
}

/* ================================================================== */
/*  WHOLE-VALUATION EVALUATION                                         */
/* ================================================================== */

type Content = Pick<Block | Apartado, "concepts" | "tables">;

function eachContent(sections: AppSection[], visit: (content: Content) => void) {
  for (const section of sections) {
    for (const block of section.blocks) {
      visit(block);
      for (const apartado of block.apartados) visit(apartado);
    }
  }
}

const formulaTables = new WeakMap<TableV2, boolean>();

function tableHasFormulas(table: TableV2) {
  let has = formulaTables.get(table);
  if (has === undefined) {
    has = table.rows.some((row) => Object.values(row.cells).some((cell) => cell?.kind === "formula")) || boxFormulaRows(table).length > 0;
    formulaTables.set(table, has);
  }
  return has;
}

function sameResult(left: FormulaResult | undefined, right: FormulaResult) {
  if (!left || left.ok !== right.ok) return false;
  if (left.ok && right.ok) return Object.is(left.value, right.value) && Boolean(left.money) === Boolean(right.money) && Boolean(left.blank) === Boolean(right.blank) && left.unit === right.unit;
  return !left.ok && !right.ok && left.error === right.error;
}

function sameResults(current: Record<string, FormulaResult> | undefined, next: Map<string, FormulaResult>) {
  if (!current || Object.keys(current).length !== next.size) return false;
  for (const [key, result] of next) {
    if (!sameResult(current[key], result)) return false;
  }
  return true;
}

/**
 * The results as a dictamen concluded before print rule 3 reads them: a
 * formula of empty cells is the zero it was then, not blank (getCellDisplayValue).
 */
function withoutBlankMarks(results: ReturnType<typeof evaluateFormulaWorld>, blankAsEmpty: boolean): ReturnType<typeof evaluateFormulaWorld> {
  if (blankAsEmpty) return results;
  const plain = (result: FormulaResult): FormulaResult => {
    if (!result.blank) return result;
    const { blank: _blank, ...rest } = result;
    return rest as FormulaResult;
  };
  const plainMap = <K,>(map: Map<K, FormulaResult>) => new Map([...map].map(([key, result]) => [key, plain(result)] as const));
  return { cells: new Map([...results.cells].map(([table, cells]) => [table, plainMap(cells)] as const)), concepts: plainMap(results.concepts) };
}

/** Concepts that share a value are one value: the key of the group a concept belongs to. */
const valueGroupKey = (concept: Concept) => (concept.valueKey ? `value:${concept.valueKey}` : `id:${referenceKey(concept.id)}`);

/**
 * The sections with every formula computed.
 *
 * Returns the same objects for whatever did not change, and the same array
 * when nothing did, so it can run on every edit. Applying it twice changes
 * nothing.
 */
export function applyValuationFormulas(sections: AppSection[], options: { blankAsEmpty?: boolean; units?: boolean } = {}): AppSection[] {
  const blankAsEmpty = options.blankAsEmpty ?? true;
  // Surfaces and unit values carry their unit through the formulas (print rule 7); a dictamen concluded before computes bare numbers.
  const units = options.units ?? true;
  const tables = new Map<string, TableV2>();
  const groups = new Map<string, Concept[]>();
  let anyFormula = false;
  let anyResults = false;

  eachContent(sections, (content) => {
    for (const concept of content.concepts) {
      const key = valueGroupKey(concept);
      const group = groups.get(key);
      if (group) group.push(concept);
      else groups.set(key, [concept]);
      if (hasFormula(concept)) anyFormula = true;
    }
    for (const table of content.tables) {
      const canonical = canonicalTable(table);
      if (!tables.has(canonical.id)) tables.set(canonical.id, canonical);
      if (tableHasFormulas(canonical)) anyFormula = true;
      if (canonical.formulaResults || canonical.boxResults) anyResults = true;
    }
  });
  if (!anyFormula && !anyResults) return sections;

  // Concepts that share a value share its formula; without one they read the value of the first of them.
  const concepts = new Map<string, FormulaConceptSource>();
  const formulaKeyOf = new Map<Concept, string>();
  for (const [key, group] of groups) {
    const owner = group.find(hasFormula);
    for (const concept of group) {
      const id = referenceKey(concept.id);
      if (concepts.has(id)) continue;
      if (owner) {
        concepts.set(id, { kind: "formula", key, formula: owner.formula });
        formulaKeyOf.set(concept, key);
      } else {
        concepts.set(id, { kind: "value", value: conceptSourceValue(concept, group[0].value, { units }) });
      }
    }
  }

  // The figures of the boxes are named as the concepts are; the formulas of their own rows read their table.
  for (const table of tables.values()) {
    for (const row of namedBoxRows(table)) {
      if (row.formula) continue;
      const source = readSourceNumber(row.value);
      // A «Redondeo» chosen on the row: what reads it reads it rounded (video 9.15, 04:26).
      const value = source.kind === "number" && row.rounding !== undefined ? { ...source, value: roundIfSet(source.value, row.rounding) } : source;
      concepts.set(referenceKey(row.id), { kind: "value", value });
    }
    for (const { key, cell } of boxFormulaRows(table)) {
      const id = boxRowReferenceId(table.id, key);
      concepts.set(referenceKey(id), { kind: "formula", key: id, formula: cell.formula, homeTableId: table.id });
    }
  }

  const results = withoutBlankMarks(evaluateFormulaWorld({ tables, concepts, units }), blankAsEmpty);
  const boxResultsOf = (table: TableV2) => new Map(boxFormulaRows(table).flatMap(({ key }) => {
    const result = results.concepts.get(boxRowReferenceId(table.id, key));
    return result ? [[key, result] as [string, FormulaResult]] : [];
  }));

  const computedConcept = (concept: Concept): Concept => {
    const key = formulaKeyOf.get(concept);
    const result = key === undefined ? undefined : results.concepts.get(key);
    if (!result) return concept;
    const value = conceptFormulaValue(concept, result, blankAsEmpty);
    return value === concept.value ? concept : { ...concept, value };
  };
  const computedTable = (table: TableContent): TableContent => {
    const canonical = canonicalTable(table);
    const known = tables.get(canonical.id) === canonical;
    const next = known ? results.cells.get(canonical.id) : undefined;
    const boxes = known ? boxResultsOf(canonical) : undefined;
    const same = next?.size ? sameResults(canonical.formulaResults, next) : !canonical.formulaResults;
    const sameBoxes = boxes?.size ? sameResults(canonical.boxResults, boxes) : !canonical.boxResults;
    if (same && sameBoxes) return table;
    const { formulaResults: _stale, boxResults: _staleBoxes, ...rest } = canonical;
    return {
      ...rest,
      ...(next?.size ? { formulaResults: same ? canonical.formulaResults : Object.fromEntries(next) } : {}),
      ...(boxes?.size ? { boxResults: sameBoxes ? canonical.boxResults : Object.fromEntries(boxes) } : {}),
    } as unknown as TableContent;
  };
  const mapped = <T,>(items: T[], map: (item: T) => T): T[] => {
    let changed = false;
    const next = items.map((item) => {
      const result = map(item);
      if (result !== item) changed = true;
      return result;
    });
    return changed ? next : items;
  };
  const computedContent = <T extends Content>(content: T): T => {
    const nextConcepts = mapped(content.concepts, computedConcept);
    const nextTables = mapped(content.tables, computedTable);
    return nextConcepts === content.concepts && nextTables === content.tables ? content : { ...content, concepts: nextConcepts, tables: nextTables };
  };

  return mapped(sections, (section) => {
    const blocks = mapped(section.blocks, (block) => {
      const withContent = computedContent(block);
      const apartados = mapped(block.apartados, computedContent);
      return apartados === block.apartados ? withContent : { ...withContent, apartados };
    });
    return blocks === section.blocks ? section : { ...section, blocks };
  });
}
