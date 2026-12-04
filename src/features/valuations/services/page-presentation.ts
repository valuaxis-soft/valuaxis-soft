/**
 * How the pages of a document are laid out: the left margin for binding, the
 * style of the title bars of its blocks and of the document's title band
 * ("DICTAMEN VALUATORIO") under the page header. One choice for the whole
 * document, kept on its carátula section like the thousands separator.
 *
 * Pure TypeScript — no React, no side effects.
 */
import type { AppSection } from "../model";
import { DEFAULT_DOCUMENT_PALETTE, readDocumentPalette, sameDocumentPalette, type DocumentPalette } from "./document-palette";
import { readDocumentTypography, type DocumentTypography } from "./document-typography";
import { DOCUMENT_SETTINGS_SECTION_ID } from "./number-presentation";
import { readPageNumbering, type PageNumbering } from "./page-numbering";

/** "normal" keeps the page as always; "wide" leaves 1.5 cm more on the left for binding. */
export type BindingMargin = "normal" | "wide";

/** "filled" prints the blue bars; "outline" dark text over a thin rule, without the fill. */
export type TitleBarStyle = "filled" | "outline";

/**
 * "filled" prints the band in dark blue with white letters; "outline" white
 * with blue letters and a blue line between the page header and the band, as
 * the appraiser's Excel (20 Oct 2026).
 */
export type TitleBandStyle = "filled" | "outline";

/**
 * The frame of the tables that leave theirs on «Automático» (videos 9.9,
 * 16:19: «volvamos a como estábamos con respecto al marco», and 9.10, 00:27:
 * «como configuración general, para todas las tablas»): none unless the
 * appraiser chooses one; a table may still choose its own.
 */
export type DocumentTableFrame = "none" | "thin" | "medium" | "thick";
export const isDocumentTableFrame = (value: unknown): value is DocumentTableFrame =>
  value === "none" || value === "thin" || value === "medium" || value === "thick";

export type PagePresentation = {
  bindingMargin: BindingMargin;
  titleBars: TitleBarStyle;
  titleBand: TitleBandStyle;
  /** The name the appraiser gave the document; absent, the one of the kind of property. */
  documentTitle?: string;
  /** The colours the document chose; absent while it prints with the ones it always had. */
  palette?: DocumentPalette;
  /** The letter the document chose and its size; absent while it prints with the format's. */
  typography?: DocumentTypography;
  /** «Marco de las tablas»; absent, none. */
  tableFrame?: DocumentTableFrame;
  /** The numbers on the foot of the pages the document chose; absent, the default of its print rules (page-numbering.ts). */
  pageNumbers?: PageNumbering;
};

/** What a document prints until the appraiser chooses: as documents always printed. */
export const DEFAULT_PAGE_PRESENTATION: PagePresentation = { bindingMargin: "normal", titleBars: "filled", titleBand: "filled" };

/** Room added to the left of every page, in document pixels (96 per inch): 1.5 cm for "wide". */
export const BINDING_MARGIN_EXTRA_PX: Record<BindingMargin, number> = { normal: 0, wide: 57 };

export const isBindingMargin = (value: unknown): value is BindingMargin => value === "normal" || value === "wide";
export const isTitleBarStyle = (value: unknown): value is TitleBarStyle => value === "filled" || value === "outline";
export const isTitleBandStyle = (value: unknown): value is TitleBandStyle => value === "filled" || value === "outline";

/** The longest name of a document: it goes in one band, on one or two lines. */
export const DOCUMENT_TITLE_MAX = 120;

/** The name of the document as stored and printed: one trimmed line; undefined when there is none. */
export function readDocumentTitle(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.replace(/\s+/g, " ").trim().slice(0, DOCUMENT_TITLE_MAX).trim() || undefined;
}

/** The page presentation a document chose, read from its carátula section; the default for what it did not choose. */
export function documentPagePresentation(sections: ReadonlyArray<Pick<AppSection, "id" | "bindingMargin" | "titleBars" | "titleBand" | "documentTitle" | "palette" | "typography" | "tableFrame" | "pageNumbers">>): PagePresentation {
  const cover = sections.find((section) => section.id === DOCUMENT_SETTINGS_SECTION_ID) ?? sections[0];
  const palette = readDocumentPalette(cover?.palette);
  const typography = readDocumentTypography(cover?.typography);
  const documentTitle = readDocumentTitle(cover?.documentTitle);
  const pageNumbers = readPageNumbering(cover?.pageNumbers);
  return {
    bindingMargin: isBindingMargin(cover?.bindingMargin) ? cover.bindingMargin : DEFAULT_PAGE_PRESENTATION.bindingMargin,
    titleBars: isTitleBarStyle(cover?.titleBars) ? cover.titleBars : DEFAULT_PAGE_PRESENTATION.titleBars,
    titleBand: isTitleBandStyle(cover?.titleBand) ? cover.titleBand : DEFAULT_PAGE_PRESENTATION.titleBand,
    ...(documentTitle ? { documentTitle } : {}),
    ...(palette && !sameDocumentPalette(palette, DEFAULT_DOCUMENT_PALETTE) ? { palette } : {}),
    ...(typography ? { typography } : {}),
    ...(isDocumentTableFrame(cover?.tableFrame) && cover.tableFrame !== "none" ? { tableFrame: cover.tableFrame } : {}),
    ...(pageNumbers ? { pageNumbers } : {}),
  };
}
