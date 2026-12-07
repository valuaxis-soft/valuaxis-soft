/**
 * One table for each table of the dictamen (20 nov 2026, Álvaro: «hay dos…
 * ¿por qué ahí es editable y no desde arriba?»). A calculation section used
 * to show its capture tables in a panel and, under it, the pages the
 * calculation writes, with the same figures locked. Now the tables of those
 * pages are the capture: the panel hands the editor the pages as its capture
 * holds them right now (`CapturePages`), with every row it captures, also the
 * ones the dictamen does not print yet, and the editor shows each table once,
 * in its block, with the layout the appraiser gave it in the dictamen.
 *
 * Nothing here is saved: the document keeps what the calculation wrote the
 * last time it was saved, and the preview and the dictamen print that.
 *
 * Pure: no React, no side effects.
 */
import type { Apartado, AppSection, Block, TableContent } from "../model";
import type { TableCellV2, TableV2 } from "../services/table";
import { applyValuationFormulas } from "../services/valuation-formulas";
import { withKeptApartados } from "./generated-block-layout";
import { isGeneratedOut, pendingBlock, withGeneratedVisibility, withoutPending, type PendingBlocks } from "./generated-visibility";
import { applyTableLayout, carriedLayout, expressionOnColumns, layoutOf, sourceOf } from "./generated-table-layout";

/** The pages of a calculation as its capture holds them, for the editor. */
export type CapturePages = {
  /** The blocks the calculation writes, with every row captured. */
  blocks: Block[];
  /** Blocks of the template the calculation's pages stand in for. */
  placeholderIds: string[];
  /** Why the dictamen does not print the calculation yet, as its panel says it; null or absent once it has a result. */
  unprintedReason?: string | null;
  /** Subbloques captured here that do not print as they are (the offer level without a mark), by id: why. */
  unprinted?: Record<string, string>;
  /**
   * The rows the pages hold (the offers, in their order). When it changes the
   * editor draws the pages at once instead of when it has time: a deleted
   * offer does not stay on screen a moment longer (video 9.17, 04:11).
   */
  rowsKey?: string;
};

/**
 * The pages the editor draws: the deferred ones while typing, the live ones
 * as soon as a row was added, removed or moved. Pure.
 */
export function urgentCapturePages(live: CapturePages | null, deferred: CapturePages | null): CapturePages | null {
  return (live?.rowsKey ?? null) !== (deferred?.rowsKey ?? null) ? live : deferred;
}

/** A block of the section as the editor shows it. */
export type CaptureDisplayBlock = {
  block: Block;
  /** The calculation has not written it in the dictamen yet: it is captured here and prints once it has a result. */
  pending: boolean;
  /** Its tables are the capture of the calculation. */
  capture: boolean;
  /** A block of the template the calculation's pages will replace: it still prints, and is shown apart, folded. */
  placeholder?: boolean;
};

// Saved ids come back in lower case.
const key = (id: string) => id.toLowerCase();

/** The table of the capture with the layout the appraiser gave the one in the dictamen. */
function captureTable(live: TableContent, saved: TableContent | undefined): TableContent {
  if (!saved) return live;
  const source = withColumnIdsOf(sourceOf(live), sourceOf(saved));
  // A factor added or taken out since it was saved moves the calculation's columns: the layout follows them.
  const shown = applyTableLayout(source, carriedLayout(layoutOf(saved), sourceOf(saved), source));
  // The formulas of the rows of its boxes read the whole valuation: their results are the document's.
  const { boxResults } = saved as unknown as TableV2;
  return boxResults ? { ...shown, boxResults } as unknown as TableContent : shown;
}

/**
 * The table of the capture with the column ids the dictamen's has. The
 * tables of the income approach were saved with ids of their own, not the
 * calculation's: the columns are the same ones, in the same order, so they
 * take the saved ids and the appraiser's layout keeps finding them.
 */
function withColumnIdsOf(live: TableV2, saved: TableV2): TableV2 {
  if (live.columns.length !== saved.columns.length || live.columns.every((column, index) => column.id === saved.columns[index].id)) return live;
  const ids = new Map(live.columns.map((column, index) => [column.id, saved.columns[index].id]));
  const renamed = (id: string) => ids.get(id) ?? id;
  // The formula of a figure reads its own table's columns by their ids too.
  const onColumns = (cell: TableCellV2): TableCellV2 => (cell.kind === "value" && cell.calc?.formula
    ? { ...cell, calc: { ...cell.calc, formula: { ...cell.calc.formula, expression: expressionOnColumns(cell.calc.formula.expression, renamed) } } }
    : cell);
  const schema = live.schema;
  return {
    ...live,
    columns: live.columns.map((column) => ({ ...column, id: renamed(column.id) })),
    rows: live.rows.map((row) => ({ ...row, cells: Object.fromEntries(Object.entries(row.cells).map(([id, cell]) => [renamed(id), onColumns(cell)])) })),
    ...(schema ? {
      schema: {
        ...schema,
        zones: schema.zones.map((zone) => ({ ...zone, columnIds: zone.columnIds.map(renamed) })),
        ...(schema.columnPresentation
          ? { columnPresentation: Object.fromEntries(Object.entries(schema.columnPresentation).map(([id, value]) => [renamed(id), value])) }
          : {}),
      },
    } : {}),
  };
}

/** The place of a column among the ones the calculation wrote, as a capture names it when the table's ids are not the calculation's. */
export const captureColumnPlace = (index: number) => `#${index}`;

function captureTables(live: TableContent[], saved: TableContent[]): TableContent[] {
  const savedById = new Map(saved.map((table) => [key(table.id), table]));
  const liveIds = new Set(live.map((table) => key(table.id)));
  return [
    ...live.map((table) => captureTable(table, savedById.get(key(table.id)))),
    // A table only the dictamen has (the calculation no longer writes it) stays until the next save takes it out.
    ...saved.filter((table) => !liveIds.has(key(table.id))),
  ];
}

function captureApartados(live: Apartado[], saved: Apartado[]): Apartado[] {
  const savedById = new Map(saved.map((apartado) => [key(apartado.id), apartado]));
  const captured = live.map((apartado) => {
    const stored = savedById.get(key(apartado.id));
    return stored ? { ...stored, tables: captureTables(apartado.tables, stored.tables) } : apartado;
  });
  // One only the dictamen has (a subbloque of the appraiser's own, or one the calculation no longer writes) stays where it was.
  return withKeptApartados(captured, saved, () => true);
}

/** The block of the dictamen with the tables of the capture: what the appraiser set on the block and its concepts stays. */
function captureBlock(live: Block, saved: Block): Block {
  // A subbloque the appraiser deleted is not captured in either.
  const removed = new Set((saved.removedApartados ?? []).map(key));
  // One the dictamen does not have yet shows the name the appraiser gave it.
  const apartados = live.apartados.filter((apartado) => !removed.has(key(apartado.id))).map((apartado) => {
    const own = saved.ownTitles?.[key(apartado.id)];
    return own ? { ...apartado, title: own.title } : apartado;
  });
  const block = { ...saved, tables: captureTables(live.tables, saved.tables), apartados: captureApartados(apartados, saved.apartados.filter((apartado) => !removed.has(key(apartado.id)))) };
  // Hidden or deleted, also where the dictamen does not have it yet.
  return withGeneratedVisibility(block, saved);
}

/** The pending block with what the appraiser set on it, without the subbloques he deleted. */
function capturePendingBlock(live: Block, pending: PendingBlocks | undefined): Block {
  const block = pendingBlock(live, pending);
  return { ...block, apartados: block.apartados.filter((apartado) => !isGeneratedOut(block, "apartado", "removed", apartado.id)) };
}

/**
 * The section whose strip of template blocks left a gap to keep. The strip
 * sits under the capture and goes away with the calculation's first result:
 * without its room the page gets shorter and, scrolled to its end, the table
 * being typed in moves down under the mouse (the next click lands on a header).
 */
export function templateStripSpaceSection(remembered: string | null, sectionId: string, hasPlaceholders: boolean): string | null {
  if (hasPlaceholders) return sectionId;
  return remembered === sectionId ? sectionId : null;
}

/**
 * The blocks of a section as the editor shows them while its calculation
 * captures in its tables: each block the calculation writes once, with the
 * tables of the capture, in the place the dictamen has it; the ones the
 * dictamen does not have yet go where the template's blocks they stand in
 * for are (those are marked `placeholder`: the editor shows them apart), or first.
 */
export function captureDisplayBlocks(blocks: Block[], capture: CapturePages | null, pending?: PendingBlocks): CaptureDisplayBlock[] {
  if (!capture) return blocks.map((block) => ({ block, pending: false, capture: false }));
  const liveById = new Map(capture.blocks.map((block) => [key(block.id), block]));
  const savedIds = new Set(blocks.map((block) => key(block.id)));
  const missing = capture.blocks.filter((block) => !savedIds.has(key(block.id)));
  // The template's blocks are never where the calculation is captured: with nothing captured yet, its panel says where to start.
  const placeholders = new Set(capture.placeholderIds.map(key));
  const shown: CaptureDisplayBlock[] = [];
  let placed = missing.length === 0;
  const placeMissing = () => {
    if (placed) return;
    placed = true;
    shown.push(...missing.map((block) => ({ block: capturePendingBlock(block, pending), pending: true, capture: true })));
  };
  for (const block of blocks) {
    const live = liveById.get(key(block.id));
    if (live) {
      // The pages keep the calculation's order: what is missing goes before the first one the dictamen has after it.
      if (!placed && capture.blocks.findIndex((item) => key(item.id) === key(block.id)) > capture.blocks.indexOf(missing[0])) placeMissing();
      shown.push({ block: captureBlock(live, block), pending: false, capture: true });
    } else if (placeholders.has(key(block.id))) {
      placeMissing();
      shown.push({ block, pending: false, capture: false, placeholder: true });
    } else {
      shown.push({ block, pending: false, capture: false });
    }
  }
  if (!placed) shown.unshift(...missing.map((block) => ({ block: capturePendingBlock(block, pending), pending: true, capture: true })));
  return shown;
}


/**
 * The blocks shown with the results of the formulas of the capture's tables,
 * read across the whole valuation as it is on screen: a row of the
 * appraiser's in «V.R.N. instalado del bien» that reads «[V.R.N. unitario del
 * bien]!D1» gets its figure, not #REF! (video 9.16, 18:00). A table alone
 * only knows itself; the capture's tables are not the document's, so the
 * results the document computes do not reach them. Pure.
 */
export function withCaptureFormulaResults(display: CaptureDisplayBlock[], sectionId: string, sections: AppSection[]): CaptureDisplayBlock[] {
  if (!display.some((item) => item.capture)) return display;
  const own = sections.find((section) => section.id === sectionId);
  if (!own) return display;
  const shown = display.map((item) => item.block);
  // The blocks not shown (another market's) are read as the document has them.
  const shownIds = new Set(shown.map((block) => key(block.id)));
  const blocks = [...shown, ...own.blocks.filter((block) => !shownIds.has(key(block.id)))];
  const computed = applyValuationFormulas(sections.map((section) => (section === own ? { ...section, blocks } : section)))
    .find((section) => section.id === sectionId)?.blocks;
  if (!computed) return display;
  return display.map((item, index) => (item.capture && computed[index] !== item.block ? { ...item, block: computed[index] } : item));
}

/**
 * The section with a block the dictamen does not have yet taken into the
 * document, where the editor shows it: the appraiser moved it or added
 * something of his to it (QA of videos 9.2 and 9.3: «no se puede mover ni
 * agregarle cosas»). It is kept as he leaves it and prints nothing
 * (`awaitingCalculation`) until its calculation writes it, which keeps what he
 * set; its settings of before are in it already. Null when it is in the
 * document or is not one of the pending ones.
 */
export function withTakenBlock(
  section: Pick<AppSection, "blocks" | "pendingBlocks">,
  display: readonly CaptureDisplayBlock[],
  blockId: string,
): Pick<AppSection, "blocks" | "pendingBlocks"> | null {
  if (section.blocks.some((block) => key(block.id) === key(blockId))) return null;
  const at = display.findIndex((item) => item.pending && key(item.block.id) === key(blockId));
  if (at === -1) return null;
  const saved = new Set(section.blocks.map((block) => key(block.id)));
  // After the block of the document it follows on screen; with none before it, before the first one after it.
  const before = display.slice(0, at).reverse().find((item) => !item.placeholder && saved.has(key(item.block.id)));
  const after = display.slice(at + 1).find((item) => !item.placeholder && saved.has(key(item.block.id)));
  const index = before
    ? section.blocks.findIndex((block) => key(block.id) === key(before.block.id)) + 1
    : after ? section.blocks.findIndex((block) => key(block.id) === key(after.block.id)) : section.blocks.length;
  const taken: Block = { ...display[at].block, awaitingCalculation: true };
  return {
    blocks: [...section.blocks.slice(0, index), taken, ...section.blocks.slice(index)],
    pendingBlocks: withoutPending(section.pendingBlocks, [taken]),
  };
}
