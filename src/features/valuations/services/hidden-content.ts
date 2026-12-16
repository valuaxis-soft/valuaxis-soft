import { TABLE_ROWS_BOX, arrangeBoxes, boxLayoutOf, printedBoxLines, printsOnlyBoxes, usesArrangement } from "../calculation/conclusion-boxes";
import { GENERATED_ID_PREFIX } from "../calculation/generated-block-layout";
import type { Apartado, AppSection, Block, Concept, TableContent } from "../model";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { titlePrints } from "./block-title";
import { sectionDocumentRole } from "./document-structure";
import { ensureTableV2, type TableV2 } from "./table";

type Entry = { enabled?: boolean };

const allHidden = (entries: Entry[]) => entries.length > 0 && entries.every((entry) => entry.enabled === false);

/** Everything the apartado holds is hidden: it prints nothing, not even its title. An empty one still prints its title. */
export function apartadoContentHidden(apartado: Pick<Apartado, "concepts" | "images" | "tables">): boolean {
  return allHidden([...apartado.concepts, ...apartado.images, ...apartado.tables]);
}

/**
 * Everything the block holds is hidden (its concepts, tables and images, and
 * every apartado, hidden itself or with all its content hidden): it prints
 * nothing, not even its title, and takes no number. A block with no content
 * at all still prints its title, as a heading.
 */
export function blockContentHidden(block: Pick<Block, "concepts" | "images" | "tables" | "apartados">): boolean {
  const direct = [...block.concepts, ...block.images, ...block.tables];
  if (direct.length + block.apartados.length === 0) return false;
  return direct.every((entry) => entry.enabled === false)
    && block.apartados.every((apartado) => apartado.enabled === false || apartadoContentHidden(apartado));
}

/* ------------------------------------------------------------------ */
/*  What the dictamen prints (audit of 23 Nov 2026, FAL-17/18/31)      */
/* ------------------------------------------------------------------ */

/**
 * A concept prints when it is shown and has something written: an empty
 * concept printed «Nuevo concepto:» and «—» (some forty in one section). A
 * formula written only for its «Leyenda» prints the legend (video 9.16, 07:41).
 */
export function conceptPrints(concept: Pick<Concept, "enabled" | "value"> & Partial<Pick<Concept, "formulaDisplay">>): boolean {
  if (concept.enabled === false) return false;
  return String(concept.value ?? "").trim() !== "" || Boolean(concept.formulaDisplay?.legend?.trim());
}

const canonical = new WeakMap<object, TableV2>();
const tableOf = (table: TableContent): TableV2 => {
  let v2 = canonical.get(table);
  if (!v2) {
    v2 = ensureTableV2(table);
    canonical.set(table, v2);
  }
  return v2;
};

const arrangedBoxesPrint = (table: TableV2) => {
  const arranged = arrangeBoxes(table);
  return printedBoxLines(arranged, "top").length + printedBoxLines(arranged, "bottom").length > 0;
};

/**
 * A table prints when it is shown and has something to say: a table of the
 * calculation, one with boxes or notes, or one with a cell written. The
 * INDIRECTOS template printed its headers over an empty row.
 */
export function tablePrints(table: TableContent): boolean {
  if (table.enabled === false) return false;
  const v2 = tableOf(table);
  // Its boxes are all it prints («Recuadro de valores», the closing tables of the income approach): with every one hidden, nothing.
  if (printsOnlyBoxes(v2) && (v2.schema?.boxesOnly || usesArrangement(boxLayoutOf(v2)) || boxLayoutOf(v2).boxRows?.[TABLE_ROWS_BOX])) {
    return Boolean(v2.schema?.notes?.length) || arrangedBoxesPrint(v2);
  }
  if (v2.schema?.ownBoxes && arrangedBoxesPrint(v2)) return true;
  if (v2.schema?.generated || v2.schema?.summaryBoxes?.length || v2.schema?.notes?.length) return true;
  return v2.rows.some((row) => Object.values(row.cells).some((cell) => cell && (cell.kind === "formula" || String(cell.value ?? "").trim() !== "")));
}

const shown = (entry: Entry) => entry.enabled !== false;

/**
 * What an apartado holds prints nothing: everything hidden, or only tables
 * with nothing written. One with no content at all still prints its title.
 * A concept still to be written keeps its apartado (and its title): the
 * concept alone is left out (`conceptPrints`).
 */
export function apartadoPrintsNothing(apartado: Pick<Apartado, "concepts" | "images" | "tables">): boolean {
  const count = apartado.concepts.length + apartado.images.length + apartado.tables.length;
  return count > 0 && !apartado.concepts.some(shown) && !apartado.images.some(shown) && !apartado.tables.some(tablePrints);
}

/**
 * What a block holds prints nothing, hidden or only empty tables (the
 * INDIRECTOS template, FAL-17): it prints no title and takes no number
 * (section-numbering.ts), so the editor's numerals are the dictamen's (FAL-18).
 * A block with no content at all still prints its title. A block of the
 * calculation waiting for its first result prints nothing either, though the
 * appraiser already arranged or added to it (model.ts, `awaitingCalculation`).
 */
export function blockPrintsNothing(block: Pick<Block, "concepts" | "images" | "tables" | "apartados"> & Partial<Pick<Block, "awaitingCalculation">>): boolean {
  if (block.awaitingCalculation) return true;
  if (block.concepts.length + block.images.length + block.tables.length + block.apartados.length === 0) return false;
  return !block.concepts.some(shown) && !block.images.some(shown) && !block.tables.some(tablePrints)
    && block.apartados.every((apartado) => apartado.enabled === false || apartadoPrintsNothing(apartado));
}

/** What a block or apartado holds prints nothing but titles: no concept written, no image with its file, no table that prints. */
const holdsNothingPrinted = (container: Pick<Apartado, "concepts" | "images" | "tables">) =>
  !container.concepts.some(conceptPrints)
  && !container.images.some((image) => shown(image) && String(image.src ?? "").trim() !== "")
  && !container.tables.some(tablePrints);

/**
 * The subject's photographs and the map of comparables: annexes whatever their
 * place (the machinery template has its «Anexo fotográfico» before the
 * conclusion). «Croquis y fotografías de comparables» is not one of them: as
 * a chapter, the first comparable's ficha must not renumber the chapters after
 * it (video 8.14).
 */
const ANNEX_SECTION_KEYS: ReadonlySet<string> = new Set(["FOTOS_SUJETO", "MAPA_COMPARABLES"]);

/**
 * What an annex holds prints nothing but titles (print rule 14; 16 Dec 2026:
 * «ANEXO 2. MAPA COMPARABLES» printed its title alone on a page, no map
 * generated yet, and the machinery «Anexo fotográfico» without photos). In a
 * chapter a block with no content prints its title as a heading; an annex is
 * only what it holds, so with no map, photo, concept or table written it has
 * no page and takes no number (section-numbering.ts). The blocks the
 * calculation writes (`motor-…`, the comparables' fichas) print by their own
 * rules.
 */
export function annexPrintsNothing(section: Pick<AppSection, "blocks">): boolean {
  return section.blocks.every((block) => block.enabled === false || blockPrintsNothing(block)
    || (!block.id.startsWith(GENERATED_ID_PREFIX) && holdsNothingPrinted(block)
      && block.apartados.every((apartado) => apartado.enabled === false || holdsNothingPrinted(apartado))));
}

/** An annex (by its role, or a section of photographs or maps wherever it is) with nothing to print: no page, no number (print rule 14). */
export function isEmptyAnnex<S extends Pick<AppSection, "id" | "blocks" | "documentRole">>(section: S, sections: readonly S[]): boolean {
  const annex = sectionDocumentRole(section, sections) === "annex" || ANNEX_SECTION_KEYS.has(getCanonicalSectionKey(section.id) ?? "");
  return annex && annexPrintsNothing(section);
}

/**
 * A section whose every block is hidden, or prints nothing (the empty
 * INDIRECTOS template): it has no page, and what comes after it continues the
 * section before it (QA of 30 Nov 2026: «Continuar donde terminó» stopped at
 * it). The carátula always has its page, and the conclusion its value.
 */
export function sectionPrintsNothing(section: Pick<AppSection, "id" | "blocks">): boolean {
  if (section.id === "caratula" || getCanonicalSectionKey(section.id) === "CONCLUSIONES") return false;
  return section.blocks.every((block) => block.enabled === false || blockPrintsNothing(block)
    // Nothing in it at all: its title, when it prints, is a heading.
    || (block.concepts.length + block.images.length + block.tables.length + block.apartados.length === 0 && !titlePrints(block)));
}
