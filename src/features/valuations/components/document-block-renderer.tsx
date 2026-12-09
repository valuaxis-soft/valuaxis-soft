"use client";

import { createContext, Fragment, useContext } from "react";

import { VALUE_CHART_WIDTH, type Block, type Concept, type ImageContent, type Apartado, type TableContent, type ContentLayoutItemRef, type ContentLayoutRowV2 } from "@/features/valuations/model";
import { apartadoSides, resolveBlockFlowV2 } from "@/features/valuations/services/block-flow";
import { resolveContentLayout, rowPrintsAsTags } from "@/features/valuations/services/content-layout";
import { apartadoDisplayLabel, getBlockFlowApartadoOrder } from "@/features/valuations/services/visible-numbering";
import { resolvePageBreak, resolvePageOrientation } from "@/features/valuations/services/document-structure";
import { printedImageCaptions } from "@/features/valuations/services/image-captions";
import { PAIRED_APARTADOS_CLASS_NAME, useDocumentTheme } from "@/features/valuations/components/document-theme";
import { formatConceptTitleWithColon } from "@/features/valuations/services/concept-title";
import { DEFAULT_GUIDE_PX, labelGuideColumns, resolveCellConceptGuide } from "@/features/valuations/services/concept-presentation";
import { mergeFlowingRows, type FlowingRow } from "@/features/valuations/services/column-flow";
import { rowTagCellStyle } from "@/features/valuations/services/concept-cell-format";
import type { ConceptAlign, ConceptCellStyle } from "@/features/valuations/model";
import { apartadoPrintsNothing, blockPrintsNothing, conceptPrints, tablePrints } from "@/features/valuations/services/hidden-content";
import { MIN_ROWS_BEFORE_BREAK, MIN_ROWS_WITH_TAIL, type DocumentTableFragment } from "@/features/valuations/services/table-pagination";
import { ensureTableV2, printsTightRows, tablePrintLayout, tableStartsOnNewPage } from "@/features/valuations/services/table";
import { cn } from "@/lib/utils";
import { DocumentConceptValue } from "./document-concept-value";
import { DocumentParagraph, conceptSpacingStyle } from "./document-paragraph";
import { DocumentImage } from "./document-image";
import { DocumentTable, TableHalvesContext } from "./document-table";
import { DocumentBlockTitleBar } from "./document-block-title-bar";
import { blockTitleText, titlePrints } from "@/features/valuations/services/block-title";
import { DocumentTechnicalList } from "./document-technical-list";
import type { DocumentFlowItem } from "./document-preview-page";
import { SignatureLines } from "./caratula-preview-modules";
import { useDocumentSignatures } from "./document-signatures-context";
import { usePrintVersion } from "./print-version-context";
import { CURRENT_PRINT_VERSION, printsWith } from "@/features/valuations/services/print-version";
import { isSignatureConcept, isJointSignature, printedSignatures } from "@/features/valuations/services/document-signers";

/**
 * FAL-11: the rows printed inside it are of a block of photographs, with
 * this many photos a row (0: not a block of photographs). The last row,
 * shorter than the others (a photo alone, or two of three), keeps the
 * width and the frame of the full rows instead of growing to a page of its
 * own. Video 8.14: 2 or 3 a row, as the appraiser chooses for the fichas.
 */
const PhotoGridContext = createContext(0);

/** Wraps the flow items of a block of photographs (photo-layout.ts), `perRow` a row. */
export function inPhotoGrid(items: DocumentFlowItem[], perRow = 2): DocumentFlowItem[] {
  return items.map((item) => ({
    ...item,
    node: <PhotoGridContext.Provider value={perRow}>{item.node}</PhotoGridContext.Provider>,
    ...(item.renderTableFragment
      ? { renderTableFragment: (fragment: DocumentTableFragment) => <PhotoGridContext.Provider value={perRow}>{item.renderTableFragment!(fragment)}</PhotoGridContext.Provider> }
      : {}),
  }));
}

/** Wraps the flow items whose long, narrow tables print in two halves side by side (table-halves.ts). */
export function inTableHalves(items: DocumentFlowItem[]): DocumentFlowItem[] {
  return items.map((item) => ({
    ...item,
    node: <TableHalvesContext.Provider value>{item.node}</TableHalvesContext.Provider>,
    ...(item.renderTableFragment
      ? { renderTableFragment: (fragment: DocumentTableFragment) => <TableHalvesContext.Provider value>{item.renderTableFragment!(fragment)}</TableHalvesContext.Provider> }
      : {}),
  }));
}

/* ------------------------------------------------------------------ */
/*  documentBlockFlowItems — pagination-friendly flow items from       */
/*  BlockFlowV2 structural rows                                       */
/* ------------------------------------------------------------------ */

/**
 * Produce one DocumentFlowItem per BlockFlowV2 structural row.
 *
 * This allows AutoPaginatedDocumentFlow to split large blocks across
 * pages without clipping Apartados.
 *
 * The title bar is emitted as the first item (if applicable).
 * Each content row and apartado row becomes its own flow item.
 * Paired Apartados remain a single flow item (they must stay side-by-side).
 */
export function documentBlockFlowItems(
  block: Block,
  options?: {
    applyConceptLayout?: boolean;
    renderTitleBar?: boolean;
    renderBlockTitle?: (block: Block) => React.ReactNode;
    renderContentRow?: (props: {
      layoutRow: ContentLayoutRowV2;
      conceptsById: Map<string, Concept>;
      imagesById: Map<string, ImageContent>;
      tablesById: Map<string, TableContent>;
      applyConceptLayout: boolean;
      /** The rows to print of the row's table, when it breaks across pages. */
      tableFragment?: DocumentTableFragment;
    }) => React.ReactNode;
  renderApartadoTitle?: (block: Block, subBlock: Apartado, displayLabel: string) => React.ReactNode;
    /**
     * Prints an apartado in a format of its own: `node` stands for its title
     * and whatever it prints itself, and `rows` are the content rows left,
     * printed after it like those of any apartado. Null prints it as usual.
     */
    renderApartadoHead?: (subBlock: Apartado, displayLabel: string) => ApartadoHead | null;
    pairedApartadosClassName?: string;
    /** The print rules of the document (print-version.ts); the current ones when omitted. */
    printVersion?: number;
  },
): DocumentFlowItem[] {
  // A block whose content is all hidden or empty prints nothing: not its title either, nor the room
  // between its bands. A block with no content at all still prints its title, as a heading.
  if (blockPrintsNothing(block)) return [];
  const applyConceptLayout = options?.applyConceptLayout ?? false;
  // Print rule 5: a column with «Espacio antes/después» flows by itself (column-flow.ts).
  const spacedFlow = printsWith(options?.printVersion ?? CURRENT_PRINT_VERSION, 5);
  const renderTitleBar = options?.renderTitleBar ?? true;
  const renderBlockTitle = options?.renderBlockTitle;
  const renderContentRow = options?.renderContentRow;
  const renderApartadoTitle = options?.renderApartadoTitle;
  const pairedApartadosClassName = options?.pairedApartadosClassName;
  const renderApartadoHead = options?.renderApartadoHead;
  const flowV2 = resolveBlockFlowV2(block);
  const structuralRows = flowV2?.rows ?? [];

  // Build lookups
  const conceptsById = new Map(block.concepts.map((c) => [c.id, c]));
  const imagesById = new Map(block.images.map((i) => [i.id, i]));
  const tablesById = new Map(block.tables.map((t) => [t.id, t]));
  const subBlocksById = new Map(block.apartados.map((sb) => [sb.id, sb]));
  const resolvedLayout = resolveContentLayout(block);
  const layoutRowsById = new Map(resolvedLayout.rows.map((r) => [r.id, r]));
  const orderedApartados = getBlockFlowApartadoOrder(block);
  const apartadoHead = (subBlock: Apartado) =>
    renderApartadoHead?.(subBlock, apartadoDisplayLabel(block, orderedApartados, subBlock.id)) ?? null;
  const renderPairedApartado = (subBlock: Apartado) => {
    const head = apartadoHead(subBlock);
    if (head) {
      return (
        <section>
          {head.node}
          <ApartadoContentRows subBlock={subBlock} rows={head.rows} firstRowIndex={1} applyConceptLayout={applyConceptLayout} tableNodes={head.tableNodes} />
        </section>
      );
    }
    return (
      <DocumentApartado
        block={block}
        subBlock={subBlock}
        orderedApartados={orderedApartados}
        applyConceptLayout={applyConceptLayout}
        renderTitle={renderApartadoTitle}
      />
    );
  };

  // A block printed tight (the income approach) keeps its subbloques close, so it fills its page.
  const compact = isCompactBlock(block);
  const items: DocumentFlowItem[] = [];
  // What the item before is: the rows right under the title, or one after
  // another, sit as close as the rows of an apartado do.
  let previous: "title" | "content" | "apartado" | null = null;
  let directRowIndex = 0;
  // The row before is a table with "Espacio después": that room is the whole gap, the next row adds none.
  let previousTableRoom = false;

  // Title bar as first item — carries the block's page-break flag and never
  // stays alone at the foot of a page. A block whose title does not print
  // (empty, or «Imprimir título» off) has no title item: its first item
  // takes the page break instead (withBlockPageBreak, below).
  const printsTitle = renderTitleBar && titlePrints(block);
  if (printsTitle) {
    const titleId = `${block.id}:title`;
    previous = "title";
    // "Continue": the block starts right where the one before ended, its title
    // close under it and not carried to the next page with its first content.
    const pageBreak = resolvePageBreak(block);
    items.push({
      id: titleId,
      startOnNewPage: pageBreak === "new-page",
      keepWithNext: pageBreak !== "continue",
      ...(pageBreak === "continue" ? { continuesPrevious: true } : {}),
      node: renderBlockTitle
        ? <>{renderBlockTitle(block)}</>
        : <DocumentBlockTitleBar label={block.sectionLabel} title={block.title} titleStyle={block.titleStyle} />,
    });

  }

  // What a table of the block's own rows is under, for where it goes on to another page.
  const blockContinuation = tableContinuations(printsTitle ? blockTitleText(block.title) : "", block);

  // «Quitar huecos por columna»: runs of the block's own rows of concepts print as groups.
  const mergedBlockRows = mergeBlockContentRows(structuralRows, layoutRowsById, block, spacedFlow);

  // Each structural row as its own flow item
  for (const structuralRow of structuralRows) {
    const firstItem = structuralRow.items[0];
    if (!firstItem) continue;

    // CONTENT ROW
    if (firstItem.type === "content-row" && structuralRow.items.length === 1) {
      const merged = mergedBlockRows.get(structuralRow.id);
      // A row printed inside the group of the rows before it.
      if (merged === null) continue;
      const layoutRow = merged ?? layoutRowsById.get(firstItem.rowId);
      // A row whose every item is hidden prints nothing, not even its room.
      if (!layoutRow || !hasVisibleItems(layoutRow, block)) continue;
      const rowIndex = previous === "content" ? directRowIndex + 1 : 0;
      const continuesPrevious = previous === "title" || previous === "content" ? true : undefined;
      const afterTableRoom = previous === "content" && previousTableRoom;
      directRowIndex = rowIndex;
      previous = "content";
      previousTableRoom = tableRoom(layoutRow, block, "after");
      const crId = `cr-${block.id}-${structuralRow.id}`;
      const splits = holdsOnlyATable(layoutRow, block);
      const renderRow = renderContentRow
        ? (tableFragment?: DocumentTableFragment) => (
          <div>
            {renderContentRow({
              layoutRow,
              conceptsById,
              imagesById,
              tablesById,
              applyConceptLayout,
              tableFragment,
            })}
          </div>
        )
        : (tableFragment?: DocumentTableFragment) => (
          <DocumentContentRow
            layoutRow={layoutRow}
            rowIndex={rowIndex}
            conceptsById={conceptsById}
            imagesById={imagesById}
            tablesById={tablesById}
            applyConceptLayout={applyConceptLayout}
            containerPresentation={block.conceptPresentation}
            tableFragment={tableFragment}
            afterTableRoom={afterTableRoom}
          />
        );
      items.push(startingPageWith(items, startsPage(layoutRow, block), { id: crId, continuesPrevious, node: renderRow(), renderTableFragment: splits ? renderRow : undefined, continuation: blockContinuation(layoutRow) }));

      continue;
    }

    // SINGLE APARTADO — its title travels with its first row; every further
    // row is its own item, so a long apartado continues on the next page
    // instead of being cut at the end of this one.
    if (firstItem.type === "apartado" && structuralRow.items.length === 1) {
      const subBlock = subBlocksById.get(firstItem.apartadoId);
      if (!subBlock || subBlock.enabled === false) continue;
      // An apartado in a format of its own prints what it makes (the conclusion's chart has no concept of its own).
      const head = apartadoHead(subBlock);
      if (!head && apartadoPrintsNothing(subBlock)) continue;
      const apId = `ap-${block.id}-${structuralRow.id}`;
      // The first apartado sits right under the block's title bar.
      const underTitle = previous === "title" ? true : undefined;
      const tight = compact && previous === "apartado";
      previous = "apartado";
      previousTableRoom = false;
      // The title its tables are under: its own, or the block's when it prints none.
      const continuation = tableContinuations(
        titlePrints(subBlock) ? subBlock.title.trim() : printsTitle ? blockTitleText(block.title) : "",
        subBlock,
      );
      // Whether the row before this one of the apartado is a table with "Espacio después".
      const afterRoomOf = (rows: ContentLayoutRowV2[], index: number) => index > 0 && tableRoom(rows[index - 1], subBlock, "after");
      if (head) {
        const renderHeadRow = (layoutRow: ContentLayoutRowV2, rowIndex: number, tableFragment?: DocumentTableFragment) => (
          <ApartadoContentRows
            subBlock={subBlock}
            rows={[layoutRow]}
            firstRowIndex={rowIndex}
            applyConceptLayout={applyConceptLayout}
            tableFragment={tableFragment}
            afterTableRoom={afterRoomOf(head.rows, rowIndex - 1)}
            tableNodes={head.tableNodes}
          />
        );
        // A table the head prints in a format of its own prints whole.
        const ownFormat = (layoutRow: ContentLayoutRowV2) => layoutRow.columns.some((column) => column.items.some((item) => item.type === "table" && head.tableNodes?.has(item.id)));
        const headBreak = resolvePageBreak(subBlock);
        items.push({
          id: apId,
          startOnNewPage: headBreak === "new-page",
          continuesPrevious: underTitle ?? (headBreak === "continue" ? true : undefined),
          keepWithNext: (head.rows.length > 0 || Boolean(head.keepWithNext)) && headBreak !== "continue",
          node: head.node,
        });
        head.rows.forEach((layoutRow, index) => {
          items.push(startingPageWith(items, startsPage(layoutRow, subBlock), {
            id: `${apId}:${layoutRow.id}`,
            continuesPrevious: true,
            node: renderHeadRow(layoutRow, index + 1),
            renderTableFragment: holdsOnlyATable(layoutRow, subBlock) && !ownFormat(layoutRow)
              ? (tableFragment) => renderHeadRow(layoutRow, index + 1, tableFragment)
              : undefined,
            continuation: continuation(layoutRow),
          }));
        });
        continue;
      }
      const apartadoRows = subBlock.presentationMode === "technical-list"
        ? []
        : flowingRowsOf(resolveContentLayout(subBlock).rows.filter((layoutRow) => hasVisibleItems(layoutRow, subBlock)), subBlock, spacedFlow);
      const renderFurtherRow = (layoutRow: ContentLayoutRowV2, rowIndex: number, tableFragment?: DocumentTableFragment) => (
        <DocumentApartadoRows
          subBlock={subBlock}
          rows={[layoutRow]}
          firstRowIndex={rowIndex}
          applyConceptLayout={applyConceptLayout}
          tableFragment={tableFragment}
          afterTableRoom={afterRoomOf(apartadoRows, rowIndex)}
        />
      );
      // The title stays with the first rows of a table that breaks; its continuations print without it.
      const renderTitledRow = (tableFragment?: DocumentTableFragment) => tableFragment?.continuation
        ? renderFurtherRow(apartadoRows[0], 0, tableFragment)
        : (
          <DocumentApartado
            block={block}
            subBlock={subBlock}
            orderedApartados={orderedApartados}
            applyConceptLayout={applyConceptLayout}
            renderTitle={renderApartadoTitle}
            rows={apartadoRows.length ? apartadoRows.slice(0, 1) : undefined}
            tableFragment={tableFragment}
            className={tight ? COMPACT_GAP : "mt-1"}
          />
        );
      const apartadoBreak = resolvePageBreak(subBlock);
      // A table of its first row that starts a page takes the subbloque's title with it.
      items.push(startingPageWith(items, apartadoRows.length > 0 && startsPage(apartadoRows[0], subBlock), {
        id: apId,
        startOnNewPage: apartadoBreak === "new-page",
        continuesPrevious: underTitle ?? (apartadoBreak === "continue" || (tight && apartadoBreak !== "new-page") ? true : undefined),
        ...(compact ? { usesPageFoot: true } : {}),
        node: renderTitledRow(),
        renderTableFragment: apartadoRows.length && holdsOnlyATable(apartadoRows[0], subBlock) ? renderTitledRow : undefined,
        continuation: apartadoRows.length ? continuation(apartadoRows[0]) : undefined,
      }));
      apartadoRows.slice(1).forEach((layoutRow, index) => {
        items.push(startingPageWith(items, startsPage(layoutRow, subBlock), {
          id: `${apId}:${layoutRow.id}`,
          continuesPrevious: true,
          ...(compact ? { usesPageFoot: true } : {}),
          node: renderFurtherRow(layoutRow, index + 1),
          renderTableFragment: holdsOnlyATable(layoutRow, subBlock)
            ? (tableFragment) => renderFurtherRow(layoutRow, index + 1, tableFragment)
            : undefined,
          continuation: continuation(layoutRow),
        }));
      });
      continue;
    }

    // PAIRED APARTADOS — keep as one item (must stay side-by-side); each
    // side a stack of one to three, one under the other (video 9.7, 16:53).
    if (firstItem.type === "apartado") {
      const shown = (subBlock: Apartado | undefined) =>
        subBlock && subBlock.enabled !== false && !apartadoPrintsNothing(subBlock) ? subBlock : undefined;
      // What prints of each side; a side with nothing to print leaves the page to the other.
      const sides = apartadoSides(structuralRow)
        .map((side) => side.flatMap((item) => shown(subBlocksById.get(item.apartadoId)) ?? []))
        .filter((side) => side.length > 0);
      if (!sides.length) continue;
      const shownSubBlocks = sides.flat();
      const sb1 = sides[0].length === 1 ? sides[0][0] : undefined;
      const sb2 = sides[1]?.length === 1 ? sides[1][0] : undefined;
      const underTitle = previous === "title" ? true : undefined;
      const tight = compact && previous === "apartado";
      previous = "apartado";
      previousTableRoom = false;
      // For paired apartados, if EITHER requests a page break, the pair starts on a new page
      const pairedStartOnNewPage = shownSubBlocks.some((subBlock) => resolvePageBreak(subBlock) === "new-page");
      const pairId = `pair-${block.id}-${structuralRow.id}`;
      // Printed as one, the pair starts a page when a table of either side asks to.
      const pairedTableBreak = shownSubBlocks.some((subBlock) => subBlock.tables.some((table) => tablePrints(table) && tableStartsOnNewPage(ensureTableV2(table))));
      items.push(startingPageWith(items, pairedTableBreak, {
        id: pairId,
        startOnNewPage: pairedStartOnNewPage,
        continuesPrevious: underTitle ?? (tight && !pairedStartOnNewPage ? true : undefined),
        ...(compact ? { usesPageFoot: true } : {}),
        node: (
          <PairedApartados columns={sides.length < 2 ? ONE_LEFT : sb1 && sb2 ? pairedChartColumns(sb1, sb2) : null} className={cn(pairedApartadosClassName, tight && COMPACT_GAP)}>
            {sides.map((side) => (side.length === 1 ? (
              <Fragment key={side[0].id}>{renderPairedApartado(side[0])}</Fragment>
            ) : (
              <div className="space-y-2" data-apartado-stack={side.length} key={side[0].id}>
                {side.map((subBlock) => <Fragment key={subBlock.id}>{renderPairedApartado(subBlock)}</Fragment>)}
              </div>
            )))}
          </PairedApartados>
        ),
      }));
    }
  }

  const placed = renderTitleBar && !printsTitle ? withBlockPageBreak(block, items) : items;
  // A landscape block: every item of it goes to pages lying on their side.
  return resolvePageOrientation(block) === "landscape" ? placed.map((item) => ({ ...item, landscape: true })) : placed;
}

/**
 * The columns of two subbloques side by side when one is the chart of the
 * values (video 8.16, 12:51): the chart takes its size and the values the
 * rest, so each reads on one line; with the other hidden, the one left takes
 * the page. Null for any other pair: half the page each.
 */
export function pairedChartColumns(left: Apartado | undefined, right: Apartado | undefined): string | null {
  const chart = left?.valueChart ? left : right?.valueChart ? right : undefined;
  if (!chart) return null;
  if (!left || !right || left.enabled === false || right.enabled === false) return "minmax(0, 1fr)";
  const width = Math.min(VALUE_CHART_WIDTH.besideMax, chart.valueChartWidth ?? VALUE_CHART_WIDTH.beside);
  return chart === left ? `${width}% minmax(0, 1fr)` : `minmax(0, 1fr) ${width}%`;
}

/** The room over a subbloque of a block printed tight, instead of the one between the parts of a section. */
const COMPACT_GAP = "mt-2";

/** The calculation prints its tables tight (`TableSchema.compact`), so its subbloques go close too. */
const isCompactBlock = (block: Block) => block.apartados.some((apartado) => apartado.tables.some((table) => ensureTableV2(table).schema?.compact === true));

/** The other one deleted, hidden or with nothing to print: the one left takes the page. */
const ONE_LEFT = "minmax(0, 1fr)";

function PairedApartados({ columns, className, children }: { columns: string | null; className?: string; children: React.ReactNode }) {
  const current = printsWith(usePrintVersion(), 2);
  const gridTemplateColumns = current && columns !== null ? columns : undefined;
  return (
    <div
      // Their titles at the same height, whatever the height of each.
      className={cn("mt-1 grid items-start gap-4", gridTemplateColumns ? "[&>section>section]:pt-0" : "grid-cols-2", PAIRED_APARTADOS_CLASS_NAME, className)}
      style={gridTemplateColumns ? { gridTemplateColumns } : undefined}
    >
      {children}
    </div>
  );
}

/** A signature concept as the carátula prints it: the line, the name, the cédula, the specialty and the role. */
function DocumentSignature({ concept }: { concept: Concept }) {
  const signatures = printedSignatures(concept, useDocumentSignatures());
  const all = isJointSignature(concept);
  if (!signatures.length && !all) return null;
  return (
    <div className="break-inside-avoid" style={conceptSpacingStyle(concept)} data-document-signature={concept.calculationKey}>
      <SignatureLines signatures={signatures} trailingRoom={false} own={!all} />
    </div>
  );
}

/**
 * What the rows of tables of a block or a subbloque, asked in order, print
 * where they go on to another page (video 8.17, 00:56: «¿y qué es esto?»):
 * the title they are under. Only tables: concepts and images print as always.
 */
function tableContinuations(title: string, container: ContentContainer): (layoutRow: ContentLayoutRowV2) => DocumentFlowItem["continuation"] {
  let tablesBefore = false;
  return (layoutRow) => {
    const visible = visibleRowItems(layoutRow, container);
    if (!title || !visible.length || visible.some((itemRef) => itemRef.type !== "table")) return undefined;
    const followsTable = tablesBefore;
    tablesBefore = true;
    return { title, followsTable };
  };
}

/**
 * «Iniciar en nueva página» of a table (video 10.6, 00:17): the item of its
 * row starts a page, and the titles kept with it (keep-with-next, as the
 * block's title right above) go with it rather than stay alone at the foot
 * of the page before. Without the choice, the item as it was.
 */
function startingPageWith(items: DocumentFlowItem[], starts: boolean, item: DocumentFlowItem): DocumentFlowItem {
  if (!starts) return item;
  let at = items.length;
  while (at > 0 && items[at - 1].keepWithNext) at -= 1;
  if (at === items.length) return { ...item, startOnNewPage: true };
  items[at] = { ...items[at], startOnNewPage: true };
  return item;
}

/** A table of the row that prints asked to start on a new page. */
function startsPage(layoutRow: ContentLayoutRowV2, container: ContentContainer): boolean {
  return visibleRowItems(layoutRow, container).some((itemRef) => {
    const table = itemRef.type === "table" ? container.tables.find((entry) => entry.id === itemRef.id) : undefined;
    return table !== undefined && tableStartsOnNewPage(ensureTableV2(table));
  });
}

/** The page break of a block without a printed title, on its first item: where the title would have carried it. */
function withBlockPageBreak(block: Block, items: DocumentFlowItem[]): DocumentFlowItem[] {
  const [first, ...rest] = items;
  if (!first) return items;
  const pageBreak = resolvePageBreak(block);
  if (pageBreak === "new-page") return [{ ...first, startOnNewPage: true }, ...rest];
  if (pageBreak === "continue") return [{ ...first, continuesPrevious: true }, ...rest];
  return items;
}

/** An apartado printed in a format of its own; see `renderApartadoHead`. */
export type ApartadoHead = {
  node: React.ReactNode;
  rows: ContentLayoutRowV2[];
  /** It goes to the next page with what follows it rather than leave that alone at the top of the next one. */
  keepWithNext?: boolean;
  /** Tables of its rows printed in a format of their own, in their place of the row (by table id). */
  tableNodes?: ReadonlyMap<string, React.ReactNode>;
};

/**
 * The row is one table and nothing else, long enough to break across pages:
 * its item may be split by rows. Tables side by side, or sharing a row with
 * concepts or images, stay whole.
 */
type ContentContainer = Pick<Block, "concepts" | "images" | "tables">;

/** The items of the row that print: the ones that exist, are not hidden and have something written (FAL-31). */
function visibleRowItems(layoutRow: ContentLayoutRowV2, container: ContentContainer, columns = layoutRow.columns) {
  return columns.flatMap((column) => column.items).filter((itemRef) => {
    if (itemRef.type === "concept") return container.concepts.some((entry) => entry.id === itemRef.id && conceptPrints(entry));
    if (itemRef.type === "image") return container.images.some((entry) => entry.id === itemRef.id && entry.enabled !== false);
    return container.tables.some((entry) => entry.id === itemRef.id && tablePrints(entry));
  });
}

function hasVisibleItems(layoutRow: ContentLayoutRowV2, container: ContentContainer): boolean {
  return visibleRowItems(layoutRow, container).length > 0;
}

/** The rows of a block or subbloque, the ones that flow by column merged into groups (column-flow.ts). */
function flowingRowsOf(rows: ContentLayoutRowV2[], container: ContentContainer & Pick<Block, "conceptPresentation">, spacedFlow: boolean): FlowingRow[] {
  const concepts = new Map(container.concepts.map((concept) => [concept.id, concept]));
  const spaced = (itemRef: ContentLayoutItemRef) => {
    const concept = itemRef.type === "concept" ? concepts.get(itemRef.id) : undefined;
    return Boolean(concept && conceptPrints(concept) && ((concept.spacingBefore ?? 0) > 0 || (concept.spacingAfter ?? 0) > 0));
  };
  return mergeFlowingRows(rows, container.conceptPresentation?.columnGaps, (row) => visibleRowItems(row, container).every((itemRef) => itemRef.type === "concept"), spacedFlow ? spaced : undefined);
}

/**
 * The block's own rows of concepts that flow by column: the first structural
 * row of each group gives the group, the others of it are null (printed in
 * it). Rows not in a group are not in the map.
 */
function mergeBlockContentRows(
  structuralRows: Array<{ id: string; items: Array<{ type: string; rowId?: string }> }>,
  layoutRowsById: Map<string, ContentLayoutRowV2>,
  block: Block,
  spacedFlow: boolean,
): Map<string, FlowingRow | null> {
  const result = new Map<string, FlowingRow | null>();
  if (!block.conceptPresentation?.columnGaps && !spacedFlow) return result;
  let run: Array<{ structuralId: string; row: ContentLayoutRowV2 }> = [];
  const close = () => {
    const merged = flowingRowsOf(run.map((entry) => entry.row), block, spacedFlow);
    let index = 0;
    for (const row of merged) {
      const rows = row.flowRows ?? [row];
      if (row.flowRows) {
        result.set(run[index].structuralId, row);
        for (let other = 1; other < rows.length; other += 1) result.set(run[index + other].structuralId, null);
      }
      index += rows.length;
    }
    run = [];
  };
  for (const structuralRow of structuralRows) {
    const first = structuralRow.items[0];
    const layoutRow = first?.type === "content-row" && structuralRow.items.length === 1 && first.rowId ? layoutRowsById.get(first.rowId) : undefined;
    if (!layoutRow) {
      close();
      continue;
    }
    // A row that prints nothing is skipped, as the loop skips it.
    if (hasVisibleItems(layoutRow, block)) run.push({ structuralId: structuralRow.id, row: layoutRow });
  }
  close();
  return result;
}

/**
 * The row holds a table with "Espacio antes" (or "después") of "Formato de la
 * tabla": that room is the whole gap on that side, not added to the row's own.
 */
function tableRoom(layoutRow: ContentLayoutRowV2, container: ContentContainer, side: "before" | "after"): boolean {
  return visibleRowItems(layoutRow, container).some((itemRef) => {
    const table = itemRef.type === "table" ? container.tables.find((entry) => entry.id === itemRef.id) : undefined;
    if (!table) return false;
    const print = tablePrintLayout(ensureTableV2(table));
    return (side === "before" ? print.spacingBefore : print.spacingAfter) !== undefined;
  });
}

/**
 * An apartado that holds tables and nothing else, every one of them hidden:
 * its title belongs to the tables, so it does not print either.
 */
function holdsOnlyATable(layoutRow: ContentLayoutRowV2, container: ContentContainer): boolean {
  if (layoutRow.columns.length !== 1) return false;
  const visible = visibleRowItems(layoutRow, container);
  if (visible.length !== 1 || visible[0].type !== "table") return false;
  const table = container.tables.find((entry) => entry.id === visible[0].id);
  return (table?.rows.length ?? 0) >= MIN_ROWS_BEFORE_BREAK + MIN_ROWS_WITH_TAIL;
}

/* ------------------------------------------------------------------ */
/*  DocumentContentRow — renders one ContentLayoutV2 row               */
/* ------------------------------------------------------------------ */

function DocumentContentRow({
  layoutRow,
  rowIndex,
  conceptsById,
  imagesById,
  tablesById,
  applyConceptLayout,
  containerPresentation,
  tableFragment,
  afterTableRoom = false,
  tableNodes,
}: {
  layoutRow: FlowingRow;
  rowIndex: number;
  conceptsById: Map<string, Concept>;
  imagesById: Map<string, ImageContent>;
  tablesById: Map<string, TableContent>;
  applyConceptLayout: boolean;
  containerPresentation?: import("@/features/valuations/services/concept-presentation").ConceptPresentation;
  /** The rows to print of the row's table, when it breaks across pages. */
  tableFragment?: DocumentTableFragment;
  /** The row before is a table with "Espacio después": that room is the whole gap. */
  afterTableRoom?: boolean;
  /** Tables printed in a format of their own, in their place (ApartadoHead). */
  tableNodes?: ReadonlyMap<string, React.ReactNode>;
}) {
  const theme = useDocumentTheme();
  const photoGrid = useContext(PhotoGridContext);
  const current = printsWith(usePrintVersion(), 5);
  const columnCount = layoutRow.columns.length;
  const shortPhotoRow = photoGrid > 0 && columnCount < photoGrid && layoutRow.columns.every((column) =>
    column.items.length === 1 && column.items[0].type === "image" && !imagesById.get(column.items[0].id)?.croquis);
  // The last, shorter row of a block of photographs prints with the columns of the full ones.
  const shownColumns = shortPhotoRow ? photoGrid : columnCount;
  const gridClass = shownColumns === 1
    ? "grid-cols-1"
    : shownColumns === 2
      ? "grid-cols-2"
      : "grid-cols-3";

  // Concepts side by side share one rule under the whole row, so it stays
  // level whatever the height of each; a concept alone in its row carries its own.
  const visibleItems = layoutRow.columns.flatMap((column) => column.items).filter((itemRef) =>
    itemRef.type === "concept"
      ? conceptsById.get(itemRef.id)?.enabled !== false && conceptsById.has(itemRef.id)
      : itemRef.type === "image"
        ? imagesById.get(itemRef.id)?.enabled !== false && imagesById.has(itemRef.id)
        : tablesById.get(itemRef.id)?.enabled !== false && tablesById.has(itemRef.id),
  );
  const sharedRule = columnCount > 1 && visibleItems.length > 0 && visibleItems.every((itemRef) => itemRef.type === "concept");

  // First row: current spacing; subsequent rows: tighter 1px margin, or room
  // above a table so it does not touch the table or the concepts before it.
  const holdsTable = visibleItems.some((itemRef) => itemRef.type === "table");
  // A table with "Espacio antes" takes exactly that room above it, instead of the row's own (video 5.7: 20 px printed 30).
  const tableSetsRoom = visibleItems.some((itemRef) => {
    const table = itemRef.type === "table" ? tablesById.get(itemRef.id) : undefined;
    return table !== undefined && tablePrintLayout(ensureTableV2(table)).spacingBefore !== undefined;
  });
  const compactTables = holdsTable && visibleItems.every((itemRef) => {
    const table = itemRef.type === "table" ? tablesById.get(itemRef.id) : undefined;
    return table !== undefined && printsTightRows(ensureTableV2(table));
  });
  const rowSpacing = tableFragment?.continuation || tableSetsRoom || afterTableRoom
    ? "grid"
    : rowIndex === 0 ? theme.contentRow : compactTables ? "mt-1.5 grid" : holdsTable ? "mt-2.5 grid" : "mt-[1px] grid";
  const rowClassName = cn(
    // The continuation of a table opens its page: no room above it.
    rowSpacing,
    gridClass,
    shownColumns > 1 && "gap-x-4",
    sharedRule && theme.conceptRule,
  );

  // Images side by side keep their frames level: one without a caption keeps the room of its neighbour's.
  const captionSlots = columnCount > 1 ? imageCaptionSlots(visibleItems, imagesById) : undefined;

  // Data labels of a row («Renglón» of before), one concept alone or several side by side (rowPrintsAsTags).
  const rowTags = (row: ContentLayoutRowV2) => {
    const items = row.columns.flatMap((column) => column.items).filter((itemRef) => visibleItems.some((visible) => visible.id === itemRef.id && visible.type === itemRef.type));
    return rowPrintsAsTags(row.tagStyle, items) ? row.tagStyle : undefined;
  };

  const renderItem = (itemRef: ContentLayoutItemRef, column: ContentLayoutRowV2["columns"][number], row: ContentLayoutRowV2) => {
    if (itemRef.type === "concept") {
      const concept = conceptsById.get(itemRef.id);
      // An empty concept prints nothing: no «Nuevo concepto:» and «—» (FAL-31).
      if (!concept || !conceptPrints(concept)) return null;
      if (isSignatureConcept(concept)) return <DocumentSignature key={itemRef.id} concept={concept} />;
      const tagStyle = rowTags(row);
      // Its own «Formato de celda», or its row's: never its neighbour's (video 9.7, 06:20).
      const cellStyle = concept.cellStyle ?? rowTagCellStyle(tagStyle);
      if (concept.type === "paragraph") {
        // A paragraph has no title: its text alone goes in the label; its cell's «Sangría» indents it (video 9.9, 02:49).
        const indent = current && column.conceptPresentation?.mode === "custom" ? Math.max(0, resolveCellConceptGuide(column.conceptPresentation, undefined) - DEFAULT_GUIDE_PX) : 0;
        return (
          <ConceptCellBox key={itemRef.id} concept={concept} cellStyle={cellStyle} padded={current}>
            {(className, style) => (
              <DocumentParagraph
                concept={concept}
                className={className}
                tagStyle={tagStyle}
                style={{ ...style, ...(indent ? { paddingLeft: indent } : {}), ...(concept.align ? { textAlign: concept.align } : {}) }}
              />
            )}
          </ConceptCellBox>
        );
      }
      return (
        <DocumentConceptCell
          key={itemRef.id}
          concept={concept}
          applyConceptLayout={applyConceptLayout}
          labelGuidePx={resolveCellConceptGuide(column.conceptPresentation, containerPresentation)}
          ruled={!sharedRule}
          tagStyle={tagStyle}
          cellStyle={cellStyle}
          padded={current}
        />
      );
    }
    if (itemRef.type === "image") {
      const image = imagesById.get(itemRef.id);
      if (!image || image.enabled === false) return null;
      // Images sharing a row (location sketches) print as a compact framed pair.
      return (
        <div className={shownColumns > 1 ? "my-1" : current ? "my-2" : "my-4"} key={itemRef.id}>
          <DocumentImage image={image} sideBySide={shownColumns > 1} captionSlots={captionSlots} />
        </div>
      );
    }
    if (itemRef.type === "table") {
      const table = tablesById.get(itemRef.id);
      const own = tableNodes?.get(itemRef.id);
      if (own !== undefined) return table?.enabled === false ? null : <Fragment key={itemRef.id}>{own}</Fragment>;
      // A table with only its headers prints nothing (FAL-17).
      if (!table || !tablePrints(table)) return null;
      return <DocumentTable key={itemRef.id} table={table} variant="report" fragment={tableFragment} />;
    }
    return null;
  };

  // «Quitar huecos por columna»: the columns that flow stack their concepts; the others keep them row by row.
  if (layoutRow.flowRows && layoutRow.flowing) {
    const rows = layoutRow.flowRows;
    return (
      <div
        className={cn(rowSpacing, "gap-x-4 gap-y-px")}
        // The rows take what their concepts need; what a flowing column holds beyond them goes to the last row
        // (a flexible track), not spread over every row, so the columns that keep their rows do not move (QA 4 dic 2026).
        style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows.length - 1}, auto) 1fr` }}
        data-column-flow=""
      >
        {layoutRow.columns.map((_, columnIndex) => layoutRow.flowing![columnIndex] ? (
          <div key={columnIndex} className="flex min-w-0 flex-col gap-y-px" style={{ gridColumn: columnIndex + 1, gridRow: `1 / span ${rows.length}` }} data-flowing-column={columnIndex}>
            {rows.flatMap((row) => {
              const column = row.columns[columnIndex];
              return column ? column.items.map((itemRef) => renderItem(itemRef, column, row)) : [];
            })}
          </div>
        ) : rows.map((row, rowPosition) => {
          const column = row.columns[columnIndex];
          return (
            <div key={`${columnIndex}-${row.id}`} className="min-w-0" style={{ gridColumn: columnIndex + 1, gridRow: rowPosition + 1 }}>
              {column ? column.items.map((itemRef) => renderItem(itemRef, column, row)) : null}
            </div>
          );
        }))}
      </div>
    );
  }

  const tagStyle = rowTags(layoutRow);
  return (
    <div className={rowClassName} data-row-tags={tagStyle}>
      {layoutRow.columns.map((column) => (
        <div key={column.id} className="min-w-0">
          {column.items.map((itemRef) => renderItem(itemRef, column, layoutRow))}
        </div>
      ))}
    </div>
  );
}

/** The most caption lines above and below any image of the row. */
function imageCaptionSlots(items: Array<{ type: string; id: string }>, imagesById: Map<string, ImageContent>) {
  const images = items.flatMap((itemRef) => (itemRef.type === "image" ? [imagesById.get(itemRef.id)] : [])).filter((image): image is ImageContent => Boolean(image));
  if (images.length < 2) return undefined;
  return {
    top: Math.max(...images.map((image) => printedImageCaptions(image, "top").length)),
    bottom: Math.max(...images.map((image) => printedImageCaptions(image, "bottom").length)),
  };
}

/**
 * «Formato de celda» of a concept: a frame (an inset line, so it adds no
 * room and nothing moves), a soft background, both, or the document's color.
 * `padded`: the text keeps off the frame (video 9.7, 05:23: «se encima la
 * letra con el borde»).
 */
function conceptCellClassName(cellStyle: ConceptCellStyle | undefined, padded: boolean) {
  if (!cellStyle) return undefined;
  const framed = cellStyle === "boxed" || cellStyle === "shaded-boxed";
  return cn(
    framed && "shadow-[inset_0_0_0_1px_var(--doc-rule,#A9BCD6)]",
    cellStyle === "boxed" && "bg-white",
    (cellStyle === "shaded" || cellStyle === "shaded-boxed") && "bg-[var(--doc-pastel-soft,#E7EEF7)]",
    cellStyle === "color" && "bg-[var(--doc-pastel,#BDD7EE)] text-[color:var(--doc-on-pastel,var(--caratula-dark-blue,#00285A))] [&_*]:[color:inherit]",
    cellStyle !== "boxed" && "[-webkit-print-color-adjust:exact] [print-color-adjust:exact]",
    padded && "px-1.5",
  );
}

const JUSTIFY_BOX: Record<ConceptAlign, string> = { left: "justify-start", center: "justify-center", right: "justify-end", justify: "justify-start" };

/**
 * The box of a concept with a «Formato de celda»: as wide as its column, or
 * as its text («Ajustado al texto»), placed by its alignment inside its own
 * space. `children` draws the concept with the class and style it is given.
 */
function ConceptCellBox({ concept, cellStyle, padded, children }: {
  concept: Concept;
  cellStyle: ConceptCellStyle | undefined;
  padded: boolean;
  children: (className: string | undefined, style: React.CSSProperties) => React.ReactNode;
}) {
  const spacing = conceptSpacingStyle(concept);
  const className = conceptCellClassName(cellStyle, padded);
  if (!cellStyle || concept.cellFit !== "content") return <>{children(className, spacing)}</>;
  return (
    <div className={cn("flex min-w-0", JUSTIFY_BOX[concept.align ?? "left"])} style={spacing} data-cell-fit="content">
      {children(cn(className, "w-fit max-w-full"), {})}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  DocumentConceptCell — single concept in document layout            */
/* ------------------------------------------------------------------ */

function DocumentConceptCell({
  concept,
  applyConceptLayout,
  labelGuidePx,
  ruled,
  tagStyle,
  cellStyle,
  padded,
}: {
  concept: Concept;
  applyConceptLayout: boolean;
  labelGuidePx?: number;
  /** Printed as a data label of its row («Renglón» of before): marks it. */
  tagStyle?: ContentLayoutRowV2["tagStyle"];
  /** Its «Formato de celda», its own or its row's. */
  cellStyle?: ConceptCellStyle;
  /** The text keeps off the frame (print rule 5). */
  padded: boolean;
  /** Carries its own hairline; false when the row draws one for all its concepts. */
  ruled: boolean;
}) {
  const theme = useDocumentTheme();
  const roomForValue = printsWith(usePrintVersion(), 6);
  const layoutClass = applyConceptLayout && concept.layoutSpan === "full" ? "col-span-2" : "";
  const label = formatConceptTitleWithColon(concept.label);

  return (
    <ConceptCellBox concept={concept} cellStyle={cellStyle} padded={padded}>
      {(className, style) => concept.align ? (
        // Aligned, the title and the value read as one line inside the concept's own space (video 9.8, 05:40).
        <div
          // The value's size and leading on the line itself: inherited, the page's 16 px printed the value bigger (QA 4 dic 2026).
          className={cn(theme.conceptValue, theme.conceptRow, ruled && !cellStyle && theme.conceptRule, className, layoutClass)}
          data-concept-tag={tagStyle}
          data-cell-style={cellStyle}
          data-concept-align={concept.align}
          style={{ ...style, textAlign: concept.align }}
        >
          {label ? <><strong className={theme.conceptLabel}>{label}</strong>{" "}</> : null}
          <span className={cn(theme.conceptValue, "[text-align:inherit]")}>
            <DocumentConceptValue concept={concept} fallback="—" />
          </span>
        </div>
      ) : (
        <div
          className={cn(
            theme.conceptRowGrid,
            theme.conceptRow,
            ruled && !cellStyle && theme.conceptRule,
            className,
            layoutClass,
          )}
          data-concept-tag={tagStyle}
          data-cell-style={cellStyle}
          // When a guide px is provided, override the theme grid with a fixed-pixel template.
          style={labelGuidePx != null ? { ...style, gridTemplateColumns: labelGuideColumns(labelGuidePx, { roomForValue }) } : style}
        >
          <strong className={cn(theme.conceptLabel, "text-right")}>
            {label}
          </strong>
          <span className={theme.conceptValue}>
            <DocumentConceptValue concept={concept} fallback="—" />
          </span>
        </div>
      )}
    </ConceptCellBox>
  );
}

/* ------------------------------------------------------------------ */
/*  DocumentApartadoRows — content rows of one apartado                */
/* ------------------------------------------------------------------ */

function ApartadoContentRows({
  subBlock,
  rows,
  firstRowIndex,
  applyConceptLayout,
  tableFragment,
  afterTableRoom = false,
  tableNodes,
}: {
  subBlock: Apartado;
  rows: ContentLayoutRowV2[];
  firstRowIndex: number;
  applyConceptLayout: boolean;
  tableFragment?: DocumentTableFragment;
  /** The row before the first one is a table with "Espacio después". */
  afterTableRoom?: boolean;
  tableNodes?: ReadonlyMap<string, React.ReactNode>;
}) {
  const conceptsById = new Map(subBlock.concepts.map((c) => [c.id, c]));
  const imagesById = new Map(subBlock.images.map((i) => [i.id, i]));
  const tablesById = new Map(subBlock.tables.map((t) => [t.id, t]));

  return (
    <>
      {rows.map((layoutRow, index) => (
        <DocumentContentRow
          key={layoutRow.id}
          layoutRow={layoutRow}
          rowIndex={firstRowIndex + index}
          conceptsById={conceptsById}
          imagesById={imagesById}
          tablesById={tablesById}
          applyConceptLayout={applyConceptLayout}
          containerPresentation={subBlock.conceptPresentation}
          tableFragment={tableFragment}
          afterTableRoom={index === 0 ? afterTableRoom : tableRoom(rows[index - 1], subBlock, "after")}
          tableNodes={tableNodes}
        />
      ))}
    </>
  );
}

/** Rows of an apartado that follow the item carrying its title, flush with it. */
function DocumentApartadoRows(props: {
  subBlock: Apartado;
  rows: ContentLayoutRowV2[];
  firstRowIndex: number;
  applyConceptLayout: boolean;
  tableFragment?: DocumentTableFragment;
  afterTableRoom?: boolean;
}) {
  return (
    <div>
      <ApartadoContentRows {...props} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  DocumentApartado — single apartado in document layout              */
/* ------------------------------------------------------------------ */

function DocumentApartado({
  block,
  subBlock,
  orderedApartados,
  applyConceptLayout,
  renderTitle,
  rows,
  tableFragment,
  className,
}: {
  block: Block;
  subBlock: Apartado;
  orderedApartados: Apartado[];
  applyConceptLayout: boolean;
  renderTitle?: (block: Block, subBlock: Apartado, displayLabel: string) => React.ReactNode;
  /** The rows printed under the title; every row of the apartado when omitted. */
  rows?: ContentLayoutRowV2[];
  /** The rows to print of the table of its only row, when it breaks across pages. */
  tableFragment?: DocumentTableFragment;
  className?: string;
}) {
  // A title that carries its own letter ("A) TERRENO EN ESTUDIO") is not numbered again.
  const displayLabel = /^[A-Z]\)\s/.test(subBlock.title.trim())
    ? ""
    : apartadoDisplayLabel(block, orderedApartados, subBlock.id);
  const isTechnicalList = subBlock.presentationMode === "technical-list";
  const spacedFlow = printsWith(usePrintVersion(), 5);

  return (
    // No indent: every apartado title starts at the left edge of the block's
    // title bar, like those of a format of their own (medidas y colindancias).
    <section className={className}>
      {/* An empty title, or «Imprimir título» off, prints no heading (video 7.1). */}
      {!titlePrints(subBlock)
        ? null
        : renderTitle
        ? <>{renderTitle(block, subBlock, displayLabel)}</>
        : <DocumentApartadoTitle>{[displayLabel, subBlock.title].filter(Boolean).join(" ")}</DocumentApartadoTitle>
      }
      {isTechnicalList ? (
        <DocumentTechnicalList
          container={subBlock}
          containerPresentation={subBlock.conceptPresentation}
        />
      ) : (
        <ApartadoContentRows
          subBlock={subBlock}
          rows={rows ?? flowingRowsOf(resolveContentLayout(subBlock).rows, subBlock, spacedFlow)}
          firstRowIndex={0}
          applyConceptLayout={applyConceptLayout}
          tableFragment={tableFragment}
        />
      )}
    </section>
  );
}

/** The title of an apartado, with its rule: the same in every section and for every kind of content. */
export function DocumentApartadoTitle({ children }: { children: React.ReactNode }) {
  const theme = useDocumentTheme();
  return <h3 className={theme.apartadoTitle}>{children}</h3>;
}
