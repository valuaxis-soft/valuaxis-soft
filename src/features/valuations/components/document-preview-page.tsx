"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const subscribeNever = () => () => {};
/** False while rendering on the server and hydrating, true after: portals need document.body. */
const useIsClient = () => useSyncExternalStore(subscribeNever, () => true, () => false);
import type { AppSection } from "../model";
import { ensureTableV2 } from "../services/table";
import { splitTableRows, type DocumentTableFragment, type MeasuredTable } from "../services/table-pagination";
import { BINDING_MARGIN_EXTRA_PX } from "../services/page-presentation";
import { canMeasure, PAGINATION_STATE_ATTRIBUTE } from "../services/pagination-state";
import { usePagePresentation } from "./page-presentation-context";

export type DocumentFlowItem = {
  id: string;
  startOnNewPage?: boolean;
  /** Prints on pages lying on their side (a block with "Orientación de página: horizontal"). */
  landscape?: boolean;
  /**
   * Continues the item before it (a further row of the same apartado): when
   * both land on one page they sit together, without the gap between items.
   */
  continuesPrevious?: boolean;
  /**
   * A title: it goes to the next page with the item after it rather than
   * stay alone at the foot of this one.
   */
  keepWithNext?: boolean;
  node: ReactNode;
  /**
   * The item is one table that may break across pages by rows: renders the
   * rows of one page. The node marks the table with data-split-table and its
   * rows with data-split-table-row so they can be measured.
   */
  renderTableFragment?: (fragment: DocumentTableFragment) => ReactNode;
};

/** An item on its page: whole, or the rows of its table that the page prints. */
export type PlacedDocumentFlowItem = {
  id: string;
  item: DocumentFlowItem;
  fragment?: DocumentTableFragment;
};

type PlacedItemRef = Pick<PlacedDocumentFlowItem, "id" | "fragment">;

/**
 * Canonical layout-only frame for each DocumentFlowItem.
 *
 * Used IDENTICALLY in both measurement DOM and visible DOM to guarantee
 * the paginator measures the exact same box it displays.
 *
 * - flow-root creates a Block Formatting Context (BFC)
 * - No visual decoration, no semantic change
 * - data-document-flow-item-id enables ID-based measurement mapping
 */
function DocumentFlowItemFrame({
  itemId,
  joinsNext = false,
  fragment,
  children,
}: {
  itemId: string;
  /** The next item on the page continues this one: drop the gap the content gives its children. */
  joinsNext?: boolean;
  /** The rows of the item's table this page prints. */
  fragment?: DocumentTableFragment;
  children: ReactNode;
}) {
  return (
    <div
      className={joinsNext ? "flow-root mb-0!" : "flow-root"}
      data-document-flow-item-id={itemId}
      data-table-fragment={fragment ? `${fragment.from}-${fragment.to}` : undefined}
      data-table-fragment-clipped={fragment?.clipped ? "true" : undefined}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Layout invalidation context                                        */
/* ------------------------------------------------------------------ */

type LayoutInvalidationContextValue = {
  requestPagination: () => void;
};

const LayoutInvalidationContext = createContext<LayoutInvalidationContextValue | null>(null);

/**
 * Generic hook for children (e.g. DocumentImage) to request pagination
 * remeasurement after async geometry changes (image onLoad, etc.).
 */
export function useLayoutInvalidation() {
  return useContext(LayoutInvalidationContext);
}

/* ------------------------------------------------------------------ */
/*  Pagination reporter — page count flows UPWARD from flow to viewer   */
/* ------------------------------------------------------------------ */

type PaginationReporterContextValue = {
  reportPageCount: (count: number) => void;
};

const PaginationReporterContext = createContext<PaginationReporterContextValue>({
  reportPageCount: () => {},
});

/**
 * Provide a callback that AutoPaginatedDocumentFlow will call
 * whenever its visible page count changes.
 */
export function PaginationReporterProvider({
  onReportPageCount,
  children,
}: {
  onReportPageCount: (count: number) => void;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ reportPageCount: onReportPageCount }), [onReportPageCount]);
  return (
    <PaginationReporterContext.Provider value={value}>
      {children}
    </PaginationReporterContext.Provider>
  );
}

function useReportPageCount() {
  return useContext(PaginationReporterContext).reportPageCount;
}

/* ------------------------------------------------------------------ */
/*  Centralized document layout key computation                        */
/* ------------------------------------------------------------------ */

function hashStr(h: number, s: string): number {
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return h;
}

function hashNumber(h: number, n: number): number {
  return ((h << 5) - h + (n | 0)) | 0;
}

/**
 * Compute a stable layout invalidation key from canonical document data.
 *
 * Changes for ANY semantically relevant rendered content change:
 * - Concept label, value, type, format, layout width
 * - Image src, caption, width, layout metadata
 * - Table columns, cell contents, structure
 * - Block title, enabled, pageBreak
 * - Apartado title, enabled
 *
 * Same semantic input → same key.
 * Different relevant content → different key.
 */
export function computeDocumentLayoutKey(section: AppSection): string {
  let h = 0;
  for (const block of section.blocks) {
    h = hashStr(h, block.id);
    h = hashStr(h, block.title);
    h = hashNumber(h, block.enabled ? 1 : 0);
    h = hashNumber(h, block.startOnNewPage ? 1 : 0);
    h = hashNumber(h, block.concepts.length);
    for (const c of block.concepts) {
      h = hashStr(h, c.id);
      h = hashStr(h, c.label);
      h = hashStr(h, c.value);
      h = hashStr(h, c.type ?? "text");
      h = hashStr(h, c.valueFormat ?? "");
      h = hashStr(h, c.sourceUnit ?? "");
      h = hashStr(h, c.customUnit ?? "");
      h = hashStr(h, c.layoutSpan ?? "");
    }
    h = hashNumber(h, block.images.length);
    for (const img of block.images) {
      h = hashStr(h, img.id);
      h = hashStr(h, img.src ?? "");
      h = hashNumber(h, img.enabled ? 1 : 0);
      h = hashNumber(h, img.captionEnabled ? 1 : 0);
      h = hashStr(h, img.captionText ?? "");
      h = hashStr(h, img.captionPosition ?? "");
      h = hashStr(h, img.captionAlign ?? "");
      h = hashStr(h, img.layoutWidth ?? "");
      h = hashNumber(h, img.layoutWidthPercent ?? 0);
      h = hashStr(h, JSON.stringify(img.captions ?? null));
      h = hashNumber(h, img.rotation ?? 0);
      h = hashStr(h, JSON.stringify(img.framing ?? null));
    }
    h = hashNumber(h, block.tables.length);
    for (const t of block.tables) {
      const t2 = ensureTableV2(t);
      h = hashStr(h, t2.id);
      h = hashStr(h, t2.title);
      h = hashNumber(h, t2.enabled ? 1 : 0);
      h = hashNumber(h, t2.columns.length);
      for (const col of t2.columns) {
        h = hashStr(h, col.id);
        h = hashStr(h, col.name);
      }
      // Header groups and summary boxes change the height of the table too.
      h = hashStr(h, JSON.stringify(t2.schema ?? null));
      h = hashNumber(h, t2.rows.length);
      for (const row of t2.rows) {
        h = hashStr(h, row.id);
        for (const col of t2.columns) {
          const cell = row.cells[col.id];
          if (!cell) {
            h = hashStr(h, "");
          } else if (cell.kind === "value") {
            h = hashStr(h, "v");
            h = hashStr(h, cell.value);
          } else {
            h = hashStr(h, "f");
            h = hashStr(h, JSON.stringify(cell.formula.expression));
          }
        }
      }
    }
    h = hashNumber(h, block.apartados.length);
    for (const sb of block.apartados) {
      h = hashStr(h, sb.id);
      h = hashStr(h, sb.title);
      h = hashNumber(h, sb.enabled ? 1 : 0);
      h = hashNumber(h, sb.startOnNewPage ? 1 : 0);
      h = hashNumber(h, sb.concepts.length);
      for (const c of sb.concepts) {
        h = hashStr(h, c.id);
        h = hashStr(h, c.label);
        h = hashStr(h, c.value);
        h = hashStr(h, c.type ?? "text");
        h = hashStr(h, c.valueFormat ?? "");
        h = hashStr(h, c.sourceUnit ?? "");
        h = hashStr(h, c.customUnit ?? "");
        h = hashStr(h, c.layoutSpan ?? "");
      }
      h = hashNumber(h, sb.images.length);
      for (const img of sb.images) {
        h = hashStr(h, img.id);
        h = hashStr(h, img.src ?? "");
        h = hashNumber(h, img.enabled ? 1 : 0);
        h = hashNumber(h, img.captionEnabled ? 1 : 0);
        h = hashStr(h, img.captionText ?? "");
        h = hashStr(h, img.captionPosition ?? "");
        h = hashStr(h, img.captionAlign ?? "");
        h = hashStr(h, img.layoutWidth ?? "");
        h = hashNumber(h, img.layoutWidthPercent ?? 0);
        h = hashStr(h, JSON.stringify(img.captions ?? null));
        h = hashNumber(h, img.rotation ?? 0);
        h = hashStr(h, JSON.stringify(img.framing ?? null));
      }
      h = hashNumber(h, sb.tables.length);
      for (const t of sb.tables) {
        const t2 = ensureTableV2(t);
        h = hashStr(h, t2.id);
        h = hashStr(h, t2.title);
        h = hashNumber(h, t2.enabled ? 1 : 0);
        h = hashNumber(h, t2.columns.length);
        for (const col of t2.columns) {
          h = hashStr(h, col.id);
          h = hashStr(h, col.name);
        }
        h = hashStr(h, JSON.stringify(t2.schema ?? null));
        h = hashNumber(h, t2.rows.length);
        for (const row of t2.rows) {
          h = hashStr(h, row.id);
          for (const col of t2.columns) {
            const cell = row.cells[col.id];
            if (!cell) {
              h = hashStr(h, "");
            } else if (cell.kind === "value") {
              h = hashStr(h, "v");
              h = hashStr(h, cell.value);
            } else {
              h = hashStr(h, "f");
              h = hashStr(h, JSON.stringify(cell.formula.expression));
            }
          }
        }
      }
    }
  }
  return String(h);
}

type AutoPaginatedContentProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "children" | "className" | "style"
> &
  Partial<Record<`data-${string}`, string | number | boolean>>;

/** US Letter at 96 dpi: 816 × 1056 px upright, 1056 × 816 px on its side. */
const LETTER_PAGE_HEIGHT_PX = 1056;
const LETTER_PAGE_WIDTH_PX = 816;
const DEFAULT_CONTENT_HEIGHT_PX = 760;

const pageHeightPx = (landscape: boolean) => (landscape ? LETTER_PAGE_WIDTH_PX : LETTER_PAGE_HEIGHT_PX);

/**
 * Whether the pages print a footer with their number ("Página n de m"): the
 * whole dictamen does; the preview of one section in the editor does not,
 * as its numbers would not be the document's. The numbers themselves are
 * written by the document once every section is paginated
 * (`numberDocumentPages`), so one count runs across its sections.
 */
const DocumentPageFooterContext = createContext(false);

export function DocumentPageFooterProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  return <DocumentPageFooterContext.Provider value={enabled}>{children}</DocumentPageFooterContext.Provider>;
}

export const DOCUMENT_PAGE_FOOTER_SELECTOR = "[data-document-page-footer]";

/** Writes "Página n de m" on the footer of every page of the container, in order. The pages of the measurement copy are outside it. */
export function numberDocumentPages(container: ParentNode) {
  const footers = Array.from(container.querySelectorAll<HTMLElement>(`article[data-document-page] ${DOCUMENT_PAGE_FOOTER_SELECTOR}`));
  footers.forEach((footer, index) => {
    const text = `Página ${index + 1} de ${footers.length}`;
    if (footer.textContent !== text) footer.textContent = text;
  });
}

export function DocumentPreviewPage({
  children,
  className = "",
  header,
  landscape = false,
  pageNumber,
}: {
  children: ReactNode;
  className?: string;
  header: ReactNode;
  /** The page lies on its side (Letter landscape). */
  landscape?: boolean;
  pageNumber?: number;
}) {
  // The binding margin: every page, in the preview and the PDF, leaves it on its left.
  const bindingExtraPx = BINDING_MARGIN_EXTRA_PX[usePagePresentation().bindingMargin];
  const footer = useContext(DocumentPageFooterContext);
  const size = landscape ? "h-[816px] max-h-[816px] w-[1056px] max-w-[1056px]" : "h-[1056px] max-h-[1056px] w-[816px] max-w-[816px]";
  return (
    <article
      style={bindingExtraPx ? { paddingLeft: bindingExtraPx } : undefined}
      data-binding-margin={bindingExtraPx ? "wide" : undefined}
      data-page-orientation={landscape ? "landscape" : undefined}
      className={`light relative mx-auto break-inside-avoid print:break-before-page print:border-0 print:shadow-none ${size} overflow-hidden border border-slate-300 bg-white text-slate-900 shadow-xl shadow-slate-900/10 ${className}`}
      data-document-page={pageNumber}
      data-preview-page={pageNumber}
    >
      {header}
      {children}
      {footer ? (
        <footer
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 px-8 pb-3 text-right text-[8px] leading-none text-slate-500"
          data-document-page-footer=""
        >
          Página
        </footer>
      ) : null}
    </article>
  );
}

type AutoPaginatedDocumentFlowProps = {
  contentClassName: string;
  contentProps?: AutoPaginatedContentProps;
  contentStyle?: CSSProperties;
  contentLayoutKey?: string;
  header: ReactNode;
  items: DocumentFlowItem[];
  pageKeyPrefix: string;
  /** Extra className applied to each DocumentPreviewPage article (e.g. borderless for caratula). */
  pageClassName?: string;
  /**
   * The smallest scale the items may print at to stay on one page (the
   * carátula): when they overflow the page by less than that, they print
   * reduced on it instead of leaving their last item alone on a second one.
   */
  fitOnOnePage?: number;
};

/**
 * The scale that puts items of these measured heights on one page: 1 when
 * they fit, less (rounded down, never under `minScale`) when they overflow
 * it by little, null when not even `minScale` fits them.
 */
export function onePageScale(heights: readonly number[], availableHeight: number, minScale: number): number | null {
  const total = heights.reduce((sum, height) => sum + height, 0);
  if (total <= availableHeight) return 1;
  if (availableHeight <= 0) return null;
  const scale = Math.floor((availableHeight / total) * 1000) / 1000;
  return scale >= minScale ? scale : null;
}

/**
 * The items on their pages. A run of landscape items (a block printed on its
 * side) gets pages of its own between the upright ones: each run paginates
 * on pages of its size, and the page count reported upward is the sum.
 */
export function AutoPaginatedDocumentFlow(props: AutoPaginatedDocumentFlowProps) {
  const runs = useMemo(() => splitByOrientation(props.items), [props.items]);
  const reportPageCount = useReportPageCount();
  const countsRef = useRef<number[]>([]);
  const reportRun = useCallback((index: number, count: number) => {
    countsRef.current[index] = count;
    reportPageCount(countsRef.current.reduce((sum, value) => sum + (value ?? 0), 0));
  }, [reportPageCount]);
  if (runs.length === 1 && !runs[0].landscape) return <AutoPaginatedDocumentFlowRun {...props} />;
  return (
    <>
      {runs.map((run, index) => (
        <PaginationReporterProvider key={`${props.pageKeyPrefix}-run-${index}`} onReportPageCount={(count) => reportRun(index, count)}>
          <AutoPaginatedDocumentFlowRun {...props} items={run.items} landscape={run.landscape} pageKeyPrefix={`${props.pageKeyPrefix}-run-${index}`} />
        </PaginationReporterProvider>
      ))}
    </>
  );
}

function splitByOrientation(items: DocumentFlowItem[]): Array<{ landscape: boolean; items: DocumentFlowItem[] }> {
  const runs: Array<{ landscape: boolean; items: DocumentFlowItem[] }> = [];
  for (const item of items) {
    const landscape = item.landscape === true;
    const last = runs.at(-1);
    if (last && last.landscape === landscape) last.items.push(item);
    else runs.push({ landscape, items: [item] });
  }
  return runs.length ? runs : [{ landscape: false, items: [] }];
}

function AutoPaginatedDocumentFlowRun({
  contentClassName,
  contentProps,
  contentStyle,
  contentLayoutKey = "",
  header,
  items,
  landscape = false,
  pageKeyPrefix,
  pageClassName,
  fitOnOnePage,
}: AutoPaginatedDocumentFlowProps & { landscape?: boolean }) {
  const measurePageRef = useRef<HTMLDivElement | null>(null);
  const measureContentRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef(items);
  const itemLayoutSignature = items
    .map((item) => `${item.id}:${item.startOnNewPage ? "1" : "0"}`)
    .join("|");

  // Keep latest signature in a ref so measurement reads the CURRENT revision,
  // not a stale closure value from the first render.
  const itemLayoutSignatureRef = useRef(itemLayoutSignature);
  // The page size the run measures with; read through a ref so the measuring callbacks stay stable.
  const landscapeRef = useRef(landscape);
  // Refs are synced after commit (layout phase, before any scheduled rAF
  // measurement can run) instead of during render.
  const fitOnOnePageRef = useRef(fitOnOnePage);
  useLayoutEffect(() => {
    itemsRef.current = items;
    itemLayoutSignatureRef.current = itemLayoutSignature;
    landscapeRef.current = landscape;
    fitOnOnePageRef.current = fitOnOnePage;
  }, [items, itemLayoutSignature, landscape, fitOnOnePage]);

  const [availableHeight, setAvailableHeight] = useState(DEFAULT_CONTENT_HEIGHT_PX);
  // Pagination stores ONLY item IDs per page (and the rows of a split table),
  // not full DocumentFlowItem objects. This ensures content always renders
  // from the latest items, never stale ReactNodes.
  const [pagination, setPagination] = useState<{ itemLayoutSignature: string; pageItemIds: PlacedItemRef[][]; scale: number }>(() => ({
    itemLayoutSignature,
    pageItemIds: splitDocumentFlowItemIds(items),
    scale: 1,
  }));

  // Single-flight pagination scheduler — at most one measurement per animation frame
  const rafPendingRef = useRef(false);
  const pagesContainerRef = useRef<HTMLDivElement | null>(null);
  // Set on the DOM, not rendered: React leaves the attribute as marked.
  const markPagination = useCallback((state: "pending" | "ready") => {
    pagesContainerRef.current?.setAttribute(PAGINATION_STATE_ATTRIBUTE, state);
  }, []);
  // Stable callbacks (empty deps): they only read refs and call state setters.
  /** True when the pages now follow a measurement of the current content. */
  const measureAndPaginate = useCallback((): boolean => {
    const currentItems = itemsRef.current;
    const measurePage = measurePageRef.current;
    const measureContent = measureContentRef.current;
    if (!measurePage || !measureContent || !canMeasure(measurePage)) return false;

    const pageHeader = measurePage.querySelector<HTMLElement>("[data-document-preview-header]");
    const pageFooter = measurePage.querySelector<HTMLElement>(DOCUMENT_PAGE_FOOTER_SELECTOR);
    const computedContentStyle = window.getComputedStyle(measureContent);
    const contentVerticalPadding =
      Number.parseFloat(computedContentStyle.paddingTop || "0") +
      Number.parseFloat(computedContentStyle.paddingBottom || "0");
    const nextAvailableHeight = Math.max(
      0,
      pageHeightPx(landscapeRef.current) - (pageHeader?.offsetHeight ?? 0) - (pageFooter?.offsetHeight ?? 0) - contentVerticalPadding,
    );

    const elements = Array.from(
      measureContent.querySelectorAll<HTMLElement>("[data-document-flow-item-id]"),
    );

    // ID-based measurement: key by item identity, not DOM index
    const heightById = new Map<string, number>();
    const tableById = new Map<string, MeasuredTable>();
    const splittableIds = new Set(currentItems.filter((item) => item.renderTableFragment).map((item) => item.id));
    const prevBottomByIndex: number[] = [];
    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      const id = el.getAttribute("data-document-flow-item-id");
      if (!id) continue;
      const rect = el.getBoundingClientRect();
      const precedingGap =
        i > 0 ? Math.max(0, rect.top - prevBottomByIndex[i - 1]) : 0;
      heightById.set(id, rect.height + precedingGap);
      if (splittableIds.has(id)) {
        const table = measureSplittableTable(el, rect);
        if (table) tableById.set(id, table);
      }
      prevBottomByIndex[i] = rect.bottom;
    }

    // Measurement completeness: reject if any expected item is missing
    const expectedIds = currentItems.map((item) => item.id);
    const incomplete =
      expectedIds.length !== heightById.size ||
      expectedIds.some((id) => {
        const h = heightById.get(id);
        return h === undefined || !Number.isFinite(h) || h < 0;
      });
    if (incomplete) {
      return false;
    }

    // Reconstruct measuredItems in canonical item order (by ID, not DOM order)
    const measuredItems = currentItems.map((item) => ({
      item,
      height: heightById.get(item.id)!,
      table: tableById.get(item.id),
    }));

    // On one page, reduced if need be, when the run asks for it and has no page break of its own.
    const minScale = fitOnOnePageRef.current;
    const scale = minScale && !currentItems.some((item, index) => index > 0 && item.startOnNewPage)
      ? onePageScale(measuredItems.map((measured) => measured.height), nextAvailableHeight, minScale)
      : null;
    const nextPages = scale !== null
      ? [measuredItems.map(({ item }): PlacedDocumentFlowItem => ({ id: item.id, item }))]
      : splitMeasuredDocumentFlowItems(measuredItems, nextAvailableHeight);
    const nextScale = scale ?? 1;
    // Convert pages to ID-only arrays for comparison and storage
    const nextPageIds = nextPages.map((page) => page.map(({ id, fragment }): PlacedItemRef => ({ id, fragment })));

    // Conservation invariant: paginated IDs must exactly equal current item
    // IDs (a split table counts once, on the page where it starts)
    const flatPaginated = nextPageIds.flat().filter((ref) => !ref.fragment?.continuation).map((ref) => ref.id);
    const canonicalIds = currentItems.map((item) => item.id);
    const conservationOk =
      flatPaginated.length === canonicalIds.length &&
      flatPaginated.every((id, i) => id === canonicalIds[i]);
    if (!conservationOk) {
      return false;
    }

    setAvailableHeight((current) =>
      Math.abs(current - nextAvailableHeight) > 1 ? nextAvailableHeight : current,
    );
    setPagination((current) => {
      if (
        current.itemLayoutSignature === itemLayoutSignatureRef.current &&
        samePageIds(current.pageItemIds, nextPageIds) &&
        current.scale === nextScale
      ) {
        return current;
      }
      return { itemLayoutSignature: itemLayoutSignatureRef.current, pageItemIds: nextPageIds, scale: nextScale };
    });
    return true;
  }, []);

  const requestPagination = useCallback(() => {
    // While printing nothing can be measured: the pages measured on screen stand.
    if (measurePageRef.current && !canMeasure(measurePageRef.current)) return;
    markPagination("pending");
    if (rafPendingRef.current) {
      return;
    }
    rafPendingRef.current = true;
    requestAnimationFrame(() => {
      rafPendingRef.current = false;
      if (measureAndPaginate()) markPagination("ready");
    });
  }, [markPagination, measureAndPaginate]);

  // Content change: measure before the browser paints, so the provisional
  // split (every item on one page) never shows and the pages update in place
  // instead of flashing. Another measurement follows after paint, for what
  // was not laid out yet (fonts, images). The measuring copy mounts only
  // after hydration (isClient), and its mount is a change to measure too:
  // without it a hydrated page kept the provisional split.
  const { bindingMargin, titleBars } = usePagePresentation();
  const isClient = useIsClient();
  useLayoutEffect(() => {
    measureAndPaginate();
    requestPagination();
  }, [itemLayoutSignature, contentLayoutKey, bindingMargin, titleBars, isClient, measureAndPaginate, requestPagination]);

  // Window/container resize and web fonts that finish loading: schedule measurement
  useEffect(() => {
    const handleChange = () => requestPagination();
    window.addEventListener("resize", handleChange);
    document.fonts?.addEventListener("loadingdone", handleChange);
    return () => {
      window.removeEventListener("resize", handleChange);
      document.fonts?.removeEventListener("loadingdone", handleChange);
    };
  }, [requestPagination]);

  const contextValue = useMemo(() => ({ requestPagination }), [requestPagination]);

  // The available height is what is left for the items once the header and
  // the content's own padding are taken out, so it sizes the content box:
  // header + padding + items add up to the page and the last line of a full
  // page is not cut.
  const paginatedContentStyle = {
    ...contentStyle,
    "--document-content-height": `${availableHeight}px`,
    boxSizing: "content-box",
    height: "var(--document-content-height)",
    overflow: "hidden",
  } as CSSProperties;

  const sigMatch = pagination.itemLayoutSignature === itemLayoutSignature;
  // Reduced to stay on one page: drawn smaller and as much wider, so it still spans the page's width.
  const pageScale = sigMatch ? pagination.scale : 1;
  const scaledStyle: CSSProperties | undefined = pageScale < 1
    ? { transform: `scale(${pageScale})`, transformOrigin: "top left", width: `${100 / pageScale}%` }
    : undefined;

  const visiblePages = (() => {
    // Build item lookup Map for O(1) resolution (no silent .filter(Boolean))
    const itemById = new Map(items.map((item) => [item.id, item]));

    const resolvePageIds = (pageIds: PlacedItemRef[][]): PlacedDocumentFlowItem[][] =>
      pageIds.map((refs) =>
        refs.flatMap((ref) => {
          const item = itemById.get(ref.id);
          return item ? [{ ...ref, item }] : [];
        }),
      );

    const hasPages = pagination.pageItemIds.length > 0;
    if (sigMatch && hasPages) {
      const resolved = resolvePageIds(pagination.pageItemIds);
      return resolved;
    }
    // Stale signature: use height-unaware split as temporary layout.
    // Previous reconcileProvisionalPages used old page sizes which caused
    // overpacking when content changed. Simple split preserves all items
    // on minimal pages until measurement runs with correct heights.
    const provisional = splitDocumentFlowItemIds(items);
    const resolved = resolvePageIds(provisional);
    return resolved;
  })();

  const renderPageItems = (pageItems: PlacedDocumentFlowItem[]) => pageItems.map(({ item, fragment }, index) => (
    <DocumentFlowItemFrame fragment={fragment} itemId={item.id} joinsNext={pageItems[index + 1]?.item.continuesPrevious} key={item.id}>
      {fragment && item.renderTableFragment ? item.renderTableFragment(fragment) : item.node}
    </DocumentFlowItemFrame>
  ));

  // Report canonical page count upward to the viewer
  const reportPageCount = useReportPageCount();
  useEffect(() => {
    reportPageCount(visiblePages.length);
  }, [visiblePages.length, reportPageCount]);

  return (
    <LayoutInvalidationContext.Provider value={contextValue}>
      {isClient && createPortal(
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[-10000px] top-0 opacity-0 print:hidden"
          ref={measurePageRef}
        >
          <DocumentPreviewPage header={header} className="shadow-none" landscape={landscape} pageNumber={0}>
            <div {...contentProps} className={contentClassName} ref={measureContentRef} style={contentStyle} data-document-pagination-content="measurement">
              {items.map((item, index) => (
                <DocumentFlowItemFrame itemId={item.id} joinsNext={items[index + 1]?.continuesPrevious} key={item.id}>
                  {item.node}
                </DocumentFlowItemFrame>
              ))}
            </div>
          </DocumentPreviewPage>
        </div>,
        document.body,
      )}

      <div className="space-y-6 print:space-y-0" ref={pagesContainerRef} data-document-pagination="pending">
        {visiblePages.map((pageItems, pageIndex) => (
          <DocumentPreviewPage header={header} key={`${pageKeyPrefix}-page-${pageIndex + 1}`} landscape={landscape} pageNumber={pageIndex + 1} className={pageClassName}>
            <div {...contentProps} className={contentClassName} style={paginatedContentStyle} data-document-pagination-content="visible">
              {scaledStyle ? (
                // The gap between items comes from the content's class: the reduced box keeps it.
                <div className={itemGapClassName(contentClassName)} style={scaledStyle} data-document-page-scale={pageScale}>
                  {renderPageItems(pageItems)}
                </div>
              ) : renderPageItems(pageItems)}
            </div>
          </DocumentPreviewPage>
        ))}
      </div>
    </LayoutInvalidationContext.Provider>
  );
}

/** The classes of a content box that space its items («space-y-1»), for a box that holds them in its place. */
function itemGapClassName(className: string) {
  return className.split(/\s+/).filter((name) => /(^|:)space-y-/.test(name)).join(" ");
}

function splitDocumentFlowItemIds(items: DocumentFlowItem[]): PlacedItemRef[][] {
  const pages: PlacedItemRef[][] = [];
  let currentPage: PlacedItemRef[] = [];

  for (const item of items) {
    if (item.startOnNewPage && currentPage.length) {
      pages.push(currentPage);
      currentPage = [];
    }

    currentPage.push({ id: item.id });
  }

  if (currentPage.length) pages.push(currentPage);

  return pages;
}

function sameFragment(left?: DocumentTableFragment, right?: DocumentTableFragment): boolean {
  if (!left || !right) return left === right;
  return (
    left.from === right.from &&
    left.to === right.to &&
    left.last === right.last &&
    left.clipped === right.clipped &&
    left.halves === right.halves &&
    left.fitStep === right.fitStep &&
    left.columnWidths.length === right.columnWidths.length &&
    left.columnWidths.every((width, index) => width === right.columnWidths[index])
  );
}

function samePageIds(left: PlacedItemRef[][], right: PlacedItemRef[][]): boolean {
  if (left.length !== right.length) return false;
  return left.every((leftPage, pageIndex) => {
    const rightPage = right[pageIndex];
    if (!rightPage || leftPage.length !== rightPage.length) return false;
    return leftPage.every((ref, itemIndex) => ref.id === rightPage[itemIndex].id && sameFragment(ref.fragment, rightPage[itemIndex].fragment));
  });
}

/** Room a fragment keeps free for the rounding of its borders. */
const TABLE_FRAGMENT_SLACK_PX = 1;

/**
 * Heights of the table an item holds, read from the measurement DOM: what
 * precedes its first row, each row, and what follows the last one.
 */
function measureSplittableTable(itemElement: HTMLElement, itemRect: DOMRect): MeasuredTable | null {
  const grid = itemElement.querySelector<HTMLElement>("[data-split-table]");
  if (!grid) return null;
  const rows = Array.from(grid.querySelectorAll<HTMLTableRowElement>("[data-split-table-row]"));
  if (!rows.length) return null;

  const rects = rows.map((row) => row.getBoundingClientRect());
  const lastRect = rects[rects.length - 1];
  // A row runs to the top of the next one, so the heights add up to the body exactly.
  const ownHeights = rects.map((rect, index) => (rects[index + 1]?.top ?? rect.bottom) - rect.top);
  // Two halves: a page pairs other rows on its lines than the whole table does, so every line counts as the tallest.
  const halves = grid.hasAttribute("data-table-halves");
  const rowHeights = halves ? ownHeights.map(() => Math.max(...ownHeights)) : ownHeights;

  const keepWithNext = rows.map(() => false);
  rows.forEach((row, index) => {
    for (const cell of Array.from(row.cells)) {
      for (let offset = 0; offset < cell.rowSpan - 1 && index + offset < rows.length - 1; offset += 1) keepWithNext[index + offset] = true;
    }
  });

  // Widths of the columns as the whole table laid them out; none when its first row merges cells.
  const firstCells = Array.from(rows[0].cells);
  const columnWidths = firstCells.some((cell) => cell.colSpan > 1)
    ? []
    : firstCells.map((cell) => Math.round(cell.getBoundingClientRect().width * 100) / 100);
  // A table narrowed to fit the page (smaller letter) says how much, so its fragments print the same.
  const fitStep = Number.parseInt(grid.getAttribute("data-table-fit-step") ?? "", 10);

  return {
    leadHeight: rects[0].top - itemRect.top,
    headerHeight: rects[0].top - grid.getBoundingClientRect().top + TABLE_FRAGMENT_SLACK_PX,
    rowHeights,
    tailHeight: itemRect.bottom - lastRect.bottom,
    keepWithNext,
    columnWidths,
    ...(Number.isFinite(fitStep) ? { fitStep } : {}),
    ...(halves ? { halves: true } : {}),
    ...(grid.hasAttribute("data-keep-together") ? { keepTogether: true } : {}),
  };
}

const simpleSplit = (items: DocumentFlowItem[]) => splitDocumentFlowItemIds(items).map((page) => page.map((ref) => ref.id));

/**
 * Reconcile previous measured page assignment against current items.
 *
 * Used as provisional layout when pagination signature is stale
 * (items changed but measurement hasn't run yet). Preserves the
 * previous multi-page structure instead of collapsing to 1 height-unaware page.
 *
 * Rules:
 *  - Keep only IDs that still exist in current items
 *  - Remove empty pages
 *  - Append new (unseen) items to the final page in document order
 *  - Result contains each current item exactly once, in document order
 *
 * Falls back to simple split when no previous measured state exists.
 */
export function reconcileProvisionalPages(
  previousPageItemIds: string[][],
  currentItems: DocumentFlowItem[],
): string[][] {
  if (previousPageItemIds.length === 0) {
    return simpleSplit(currentItems);
  }

  const currentIds = new Set(currentItems.map((item) => item.id));

  // 1. Filter each previous page to only IDs that still exist, remove empty pages
  const filtered = previousPageItemIds
    .map((page) => page.filter((id) => currentIds.has(id)))
    .filter((page) => page.length > 0);

  if (filtered.length === 0) {
    // All previous items were removed — any remaining are new
    const newIds = currentItems.map((item) => item.id);
    return newIds.length > 0 ? [newIds] : [];
  }

  // 2. Collect all IDs present in filtered pages
  const seen = new Set<string>();
  for (const page of filtered) {
    for (const id of page) seen.add(id);
  }

  // 3. Find new items not in any previous page, in document order
  const newItems = currentItems.filter((item) => !seen.has(item.id));

  // 4. Build target page sizes: keep old sizes, append new items to final page
  const targetSizes = filtered.map((page) => page.length);
  if (newItems.length > 0) {
    targetSizes[targetSizes.length - 1] += newItems.length;
  }

  // 5. Distribute current items in document order using target page sizes
  const result: string[][] = [];
  let offset = 0;
  for (const size of targetSizes) {
    const page = currentItems.slice(offset, offset + size).map((item) => item.id);
    if (page.length > 0) result.push(page);
    offset += size;
  }

  // 6. Safety: if any current items weren't placed, append to final page
  if (offset < currentItems.length) {
    const remaining = currentItems.slice(offset).map((item) => item.id);
    if (result.length > 0) {
      result[result.length - 1] = [...result[result.length - 1], ...remaining];
    } else {
      result.push(remaining);
    }
  }

  // 7. Verify completeness — every current item must appear exactly once
  const resultIds = new Set(result.flat());
  if (resultIds.size !== currentItems.length) {
    return simpleSplit(currentItems);
  }

  return result;
}

export function splitMeasuredDocumentFlowItems(
  measuredItems: Array<{ item: DocumentFlowItem; height: number; table?: MeasuredTable }>,
  availableHeight: number,
) {
  const pages: PlacedDocumentFlowItem[][] = [];
  let currentPage: PlacedDocumentFlowItem[] = [];
  let currentHeight = 0;
  const heightOf = new Map(measuredItems.map((measured) => [measured.item.id, measured.height]));

  /**
   * Ends the current page. The titles at its foot (keep-with-next items)
   * open the next page instead, with what follows them, unless they are all
   * the page holds.
   */
  const breakPage = () => {
    let carried = currentPage.length;
    while (carried > 0 && currentPage[carried - 1].item.keepWithNext && !currentPage[carried - 1].fragment) carried -= 1;
    if (carried === 0) carried = currentPage.length;
    const moved = currentPage.slice(carried);
    pages.push(currentPage.slice(0, carried));
    currentPage = moved;
    currentHeight = moved.reduce((sum, placed) => sum + (heightOf.get(placed.id) ?? 0), 0);
  };

  for (const measuredItem of measuredItems) {
    const { item, itemHeight } = { item: measuredItem.item, itemHeight: measuredItem.height };
    const table = measuredItem.table;

    // Manual page break: always honor startOnNewPage
    if (item.startOnNewPage && currentPage.length) {
      pages.push(currentPage);
      currentPage = [];
      currentHeight = 0;
    }

    // A table that does not fit breaks by rows: as many as fit stay on this
    // page and the rest continue, with the header repeated, on the next ones.
    if (table && item.renderTableFragment && currentHeight + itemHeight > availableHeight) {
      // The measured height carries the gap to the item before, which a table opening a page does not have.
      const tableHeight = table.leadHeight + table.rowHeights.reduce((sum, height) => sum + height, 0) + table.tailHeight;
      const measuredGap = Math.max(0, itemHeight - tableHeight);
      const planSplit = () => {
        const gap = currentPage.length ? measuredGap : 0;
        return {
          gap,
          split: splitTableRows(table, {
            remainingHeight: availableHeight - currentHeight - gap,
            pageHeight: availableHeight,
            atPageTop: !currentPage.length,
          }),
        };
      };
      let { gap, split } = planSplit();
      if (split.startsOnNewPage && currentPage.length) {
        breakPage();
        // The titles carried over open the new page: the table starts under them.
        if (currentPage.length) {
          ({ gap, split } = planSplit());
          if (split.startsOnNewPage) split = { ...split, startsOnNewPage: false };
        }
      }
      const whole = split.fragments.length === 1;
      split.fragments.forEach((fragment, index) => {
        if (index > 0) {
          pages.push(currentPage);
          currentPage = [];
          currentHeight = 0;
        }
        currentPage.push({
          id: item.id,
          item,
          // A table that ends up whole on one page prints as it was measured.
          fragment: whole ? undefined : {
            from: fragment.from,
            to: fragment.to,
            continuation: index > 0,
            last: index === split.fragments.length - 1,
            columnWidths: table.columnWidths ?? [],
            ...(table.fitStep !== undefined ? { fitStep: table.fitStep } : {}),
            ...(table.halves ? { halves: true } : {}),
            ...(fragment.clipped ? { clipped: true } : {}),
          },
        });
        currentHeight += fragment.height + (index === 0 && !split.startsOnNewPage ? gap : 0);
      });
      continue;
    }

    // Auto overflow: move ENTIRE item to next page when it doesn't fit.
    // A normal atomic item that fits on a fresh page must NEVER be split
    // across two physical Letter pages.
    if (currentPage.length && currentHeight + itemHeight > availableHeight) breakPage();

    currentPage.push({ id: item.id, item });
    // Use raw measured height — no Math.min clamp.
    // An oversized item (itemHeight > availableHeight) occupies its own page
    // and its overflow is clipped by the physical Letter page boundary.
    // Only tables fragment (above); any other oversized item is cut.
    currentHeight += itemHeight;
  }

  if (currentPage.length) pages.push(currentPage);

  return pages;
}
