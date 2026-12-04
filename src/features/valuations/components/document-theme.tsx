/**
 * Canonical document presentation theme for the appraisal report Preview.
 *
 * Two variants control ONLY visual presentation:
 *   - "caratula"  → compact, restrained blue hierarchy, thin rules
 *   - "standard"  → formal report: dark blue bars, dense typography
 *
 * The variant MUST NOT control element order, ownership, row creation,
 * columns, DnD, persistence, numbering data, or visibility logic.
 */

import { createContext, useContext, type ReactNode } from "react";

import type { BlockTitleStyle } from "../services/block-title";
import { usePagePresentation } from "./page-presentation-context";
import { usePrintVersion } from "./print-version-context";
import { printsWith } from "../services/print-version";

/* ── Variant type ──────────────────────────────────────────────── */
export type DocumentThemeVariant = "caratula" | "standard";

/* ── Token shape ───────────────────────────────────────────────── */
export interface DocumentThemeTokens {
  /** Block / Sección title */
  sectionTitle: string;
  /**
   * Apartado / Sub-section title with its rule beneath, edge to edge. Every
   * apartado prints it, whatever it holds (concepts, a table, images, a
   * paragraph or a format of its own), flush with the block's title bar.
   */
  apartadoTitle: string;
  /** Concept label text */
  conceptLabel: string;
  /** Concept value text */
  conceptValue: string;
  /** Grid for label + value row */
  conceptRowGrid: string;
  /** Breathing room above and below each concept */
  conceptRow: string;
  /** Hairline that sets one line of concepts apart from the next */
  conceptRule: string;
  /** Wrapper for a ContentLayoutV2 row */
  contentRow: string;
  /** Gap between blocks in a page */
  sectionGap: string;
  /** Page content padding */
  pagePadding: string;
}

/**
 * One title for every apartado: the thicker rule (2px) the appraiser chose,
 * right under the text and as long as half the page (observations of 27 Oct
 * 2026: it ran edge to edge), so no title has its line shorter, thinner or
 * further down than another. The rule is a border, which prints even without
 * background graphics. Side by side, an apartado's column is half the page
 * already and its rule fills it (`PAIRED_APARTADOS_CLASS_NAME`).
 */
const APARTADO_TITLE =
  "relative mb-1 pb-0.5 text-[11px] font-bold uppercase leading-tight text-[color:var(--doc-apartado,#2F5495)] after:absolute after:bottom-0 after:left-0 after:w-1/2 after:border-b-2 after:border-[var(--doc-apartado,#2F5495)] after:content-['']";

/** Two apartados side by side: each column is half the page, so their title rules fill it. */
export const PAIRED_APARTADOS_CLASS_NAME = "[&_h3]:after:w-full";

/* ── Carátula variant ──────────────────────────────────────────── */
const CARATULA_THEME: DocumentThemeTokens = {
  sectionTitle:
    "mb-1 border-b border-[color-mix(in_oklab,var(--caratula-dark-blue,#00285A)_30%,transparent)] pb-0.5 text-[11px] font-bold uppercase tracking-wide text-[color:var(--caratula-dark-blue,#00285A)]",
  apartadoTitle: APARTADO_TITLE,
  conceptLabel:
    "min-w-0 text-[10px] font-medium text-[#1a1a1a] leading-snug",
  conceptValue:
    "min-w-0 text-[10px] text-[#333333] whitespace-pre-wrap break-words leading-snug",
  conceptRowGrid:
    "grid min-w-0 w-full max-w-full grid-cols-[minmax(130px,0.9fr)_minmax(0,1.1fr)] gap-x-3 gap-y-0 items-start",
  conceptRow: "",
  conceptRule: "",
  // Tight rows: the cover carries its data, the value and the signatures on one page.
  contentRow: "mt-0.5 grid gap-0.5",
  sectionGap: "space-y-1",
  pagePadding: "px-5 pb-7 pt-3 sm:px-8",
};

/** A fine bar, thinner than the document's title band in the header. */
const STANDARD_SECTION_TITLE =
  "mb-1 bg-[var(--caratula-dark-blue,#00285A)] px-3 py-0.5 text-center text-[11px] font-bold uppercase leading-tight text-[color:var(--doc-on-strong,#fff)]";

/* ── Standard variant ──────────────────────────────────────────── */
const STANDARD_THEME: DocumentThemeTokens = {
  sectionTitle: STANDARD_SECTION_TITLE,
  apartadoTitle: APARTADO_TITLE,
  conceptLabel:
    "min-w-0 text-[11px] font-semibold text-[#1a1a1a] leading-snug",
  conceptValue:
    "min-w-0 text-[11px] text-[#333333] whitespace-pre-wrap break-words leading-snug text-justify",
  conceptRowGrid:
    "grid min-w-0 w-full max-w-full grid-cols-[minmax(160px,0.9fr)_minmax(0,1.1fr)] gap-x-4 gap-y-0 items-start",
  // Tight rows with nothing under them: the appraiser asked for the hairlines to go.
  conceptRow: "py-px",
  conceptRule: "",
  contentRow: "mt-1 grid gap-1",
  sectionGap: "space-y-4",
  pagePadding: "px-5 pb-10 pt-3 sm:px-8",
};

/**
 * Block title bars without the blue fill, for the documents that ask for it:
 * blue text on white inside a thin blue frame, like the folio box of the
 * header (video 5.1). The filled bar has no frame: just the blue band.
 */
const OUTLINE_SECTION_TITLE =
  "mb-1 border border-[var(--caratula-dark-blue,#00285A)] bg-white px-3 py-0.5 text-center text-[11px] font-bold uppercase leading-tight text-[color:var(--caratula-dark-blue,#00285A)]";

/**
 * The title of a block in the style the appraiser chose for it («Estilo del
 * título»), whatever the document's own.
 */
export const STYLED_SECTION_TITLE: Record<BlockTitleStyle, string> = {
  subblock: APARTADO_TITLE,
  filled: STANDARD_SECTION_TITLE,
  outline: OUTLINE_SECTION_TITLE,
};

/** The room between the pieces of a section since print rule 5: half of «space-y-4». */
const TIGHT_SECTION_GAP = "space-y-2";

/* ── Theme map ─────────────────────────────────────────────────── */
const THEMES: Record<DocumentThemeVariant, DocumentThemeTokens> = {
  caratula: CARATULA_THEME,
  standard: STANDARD_THEME,
};

const OUTLINE_STANDARD_THEME: DocumentThemeTokens = { ...STANDARD_THEME, sectionTitle: OUTLINE_SECTION_TITLE };

/**
 * Header band of the tables of the report: light blue with navy bold text, as
 * in the appraiser's own format. It prints with its background.
 */
export const TABLE_HEADER_BAND =
  "bg-[var(--doc-pastel,#BDD7EE)] text-[color:var(--doc-on-pastel,var(--caratula-dark-blue))] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]";

/**
 * The rules between the headers of a table: white and as thick as the rule
 * under the apartado titles (2px), so they read on the blue band (video 5.4).
 * A group title adds its rule underneath (`border-b-2`).
 */
export const TABLE_HEADER_RULE = "border-white border-r-2";

/**
 * One size of letter for every table of the document, the same as the
 * concepts around them (11px): before it went from 8.5 to 11px with the kind
 * of table and its number of columns (video 5.4).
 */
export const TABLE_TEXT_SIZE = "text-[11px]";

/* ── React context ─────────────────────────────────────────────── */
const DocumentThemeContext = createContext<DocumentThemeTokens>(STANDARD_THEME);

export function DocumentThemeProvider({
  variant,
  children,
}: {
  variant: DocumentThemeVariant;
  children: ReactNode;
}) {
  const { titleBars } = usePagePresentation();
  const printVersion = usePrintVersion();
  const base = variant === "standard" && titleBars === "outline" ? OUTLINE_STANDARD_THEME : THEMES[variant];
  // Half the room between the pieces of a section (video 9.6, 26:26: «lo pueden reducir… por mitad»).
  const tokens = variant === "standard" && printsWith(printVersion, 5) ? { ...base, sectionGap: TIGHT_SECTION_GAP } : base;
  return (
    <DocumentThemeContext.Provider value={tokens}>
      {children}
    </DocumentThemeContext.Provider>
  );
}

/**
 * Hook to consume the current document theme tokens.
 * Must be used inside a <DocumentThemeProvider>.
 */
export function useDocumentTheme(): DocumentThemeTokens {
  return useContext(DocumentThemeContext);
}
