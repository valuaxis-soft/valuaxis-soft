/**
 * The value of each method of «Métodos alternativos», for the resumen de
 * valores (video 9.17, 12:50: «en métodos alternativos cada bloque es un
 * método. Si ellos agregan otro bloque, sería otro método»). The appraiser
 * builds the methods with his own tables, boxes and concepts, so the value
 * is read where the dictamen prints it: the first figure of the last value
 * box of the block (Helio de Caires' «VALOR DEL EQUIPO A VALOR ACTUAL»), or,
 * in a block without boxes, its last amount in pesos (the template's
 * «Valor …» concept). An amount in words is never a value.
 *
 * The blocks the calculation writes there (regression, goal programming) are
 * not among them: the resumen lists their values by name.
 *
 * Pure: reads the document with its formulas already computed
 * (`applyValuationFormulas`), as the editor holds it.
 */
import type { AppSection, Block, Concept } from "../model";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { boxRowText } from "../services/box-row-text";
import { canonicalTable } from "../services/formula-references";
import { readSourceNumber } from "../services/table-formula-engine";
import { arrangeBoxes } from "./conclusion-boxes";
import { isGeneratedBlock } from "./market-document";
import type { AlternativeMethodValue } from "./conclusion-types";

const numberOf = (text: string): number | null => {
  const read = readSourceNumber(text.replace(/\s*M\.\s*N\.\s*$/i, ""));
  return read.kind === "number" ? read.value : null;
};

/** The first figure of each box of the block's tables that has one, in the order they print. */
function boxFigures(block: Block): number[] {
  const tables = [...block.tables, ...block.apartados.filter((apartado) => apartado.enabled !== false).flatMap((apartado) => apartado.tables)];
  return tables.filter((table) => table.enabled !== false).flatMap((table) => {
    const canonical = canonicalTable(table);
    const results = new Map(Object.entries(canonical.formulaResults ?? {}));
    return arrangeBoxes(canonical).lines.flatMap((line) => line.boxes).flatMap((box) => {
      if (box.hidden) return [];
      for (const row of box.rows) {
        if (row.hidden || row.valueFormat?.words) continue;
        const value = numberOf(boxRowText(canonical, row, results));
        if (value !== null) return [value];
      }
      return [];
    });
  });
}

const isAmount = (concept: Concept) => concept.enabled !== false && concept.valueFormat !== "words" && (concept.type === "currency" || /^\s*\$/.test(concept.value));

/** The last amount of the block's own concepts. */
function conceptFigure(block: Block): number | null {
  const concepts = [...block.concepts, ...block.apartados.filter((apartado) => apartado.enabled !== false).flatMap((apartado) => apartado.concepts)];
  for (const concept of [...concepts].reverse()) {
    if (!isAmount(concept)) continue;
    const value = numberOf(concept.value);
    if (value !== null) return value;
  }
  return null;
}

/** Every block of the «Métodos alternativos» sections that print, with its value; null when it has none yet. */
export function alternativeMethodValues(sections: readonly AppSection[]): AlternativeMethodValue[] {
  return sections
    .filter((section) => section.enabled !== false && getCanonicalSectionKey(section.id) === "METODOS_ALTERNATIVOS")
    // The blocks the calculation writes (regression, goal programming) are values of their own in the resumen.
    .flatMap((section) => section.blocks.filter((block) => block.enabled !== false && !isGeneratedBlock(block)))
    .map((block) => {
      const boxes = boxFigures(block);
      return { id: block.id, label: block.title.trim() || "Método alternativo", value: boxes.length ? boxes[boxes.length - 1] : conceptFigure(block) };
    });
}

/** Whether two readings of the methods are the same, to save only what changed. */
export function sameMethodValues(a: readonly AlternativeMethodValue[] | undefined, b: readonly AlternativeMethodValue[] | undefined): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return left.length === right.length && left.every((method, index) => (
    method.id === right[index].id && method.label === right[index].label && (method.value === null ? right[index].value === null : right[index].value !== null && Math.abs(method.value - (right[index].value as number)) < 0.005)
  ));
}
