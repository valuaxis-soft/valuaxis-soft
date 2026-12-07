/**
 * The numbers on the foot of the dictamen's pages (video 9.6, 25:34: «la
 * carátula no lleva página, ni los anexos, generalmente… izquierda o
 * derecha, o los anexos con números romanos»). One choice for the whole
 * document, kept on its carátula section with the rest of its format.
 *
 * Pure TypeScript — no React, no side effects.
 */
import { printsWith } from "./print-version";

/** Where the number goes on the foot of the page. */
export type PageNumberPosition = "left" | "center" | "right";
/** «Página 3 de 12», «Página 3» or «3». */
export type PageNumberFormat = "page-of" | "page" | "number";
/** The annexes go on with the count, print no number, or take their own count in roman numerals. */
export type AnnexPageNumbers = "continue" | "none" | "roman";

export type PageNumbering = {
  position: PageNumberPosition;
  format: PageNumberFormat;
  /** The carátula prints its number. */
  cover: boolean;
  annexes: AnnexPageNumbers;
  /**
   * Not stored, set by the print rules: the annexes without a number still
   * count in the total («Página 1 de 13», video 9.16, 10:02: «no se le pone
   * página, pero sí se toma en cuenta en el total»), from print rule 6.
   */
  annexesInTotal?: boolean;
};

/** What a page is, for its number: the carátula, the body of the dictamen or an annex. */
export type PageNumberKind = "cover" | "body" | "annex";

/** As the pages always printed: «Página n de m» on the right of every page, the carátula and the annexes counted. */
export const LEGACY_PAGE_NUMBERING: PageNumbering = { position: "right", format: "page-of", cover: true, annexes: "continue" };

/** What a document prints until the appraiser chooses, from print rule 5: as he says it goes, the carátula and the annexes without a number. */
export const DEFAULT_PAGE_NUMBERING: PageNumbering = { position: "right", format: "page-of", cover: false, annexes: "none" };

export const PAGE_NUMBER_POSITION_LABELS: Record<PageNumberPosition, string> = { left: "Izquierda", center: "Centro", right: "Derecha" };
export const PAGE_NUMBER_FORMAT_LABELS: Record<PageNumberFormat, string> = { "page-of": "Página 3 de 12", page: "Página 3", number: "3" };
export const ANNEX_PAGE_NUMBER_LABELS: Record<AnnexPageNumbers, string> = {
  none: "Sin número (cuentan en el total)",
  roman: "Números romanos (i, ii, iii…)",
  continue: "Siguen la numeración del dictamen",
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
export const isPageNumberPosition = (value: unknown): value is PageNumberPosition => value === "left" || value === "center" || value === "right";
export const isPageNumberFormat = (value: unknown): value is PageNumberFormat => value === "page-of" || value === "page" || value === "number";
export const isAnnexPageNumbers = (value: unknown): value is AnnexPageNumbers => value === "continue" || value === "none" || value === "roman";

/** The choice as stored, each part checked; undefined when nothing valid was stored. */
export function readPageNumbering(value: unknown): PageNumbering | undefined {
  if (!isRecord(value)) return undefined;
  const { position, format, cover, annexes } = value;
  if (!isPageNumberPosition(position) || !isPageNumberFormat(format) || typeof cover !== "boolean" || !isAnnexPageNumbers(annexes)) return undefined;
  return { position, format, cover, annexes };
}

/** The numbering a document prints with: its own choice, or the default of its print rules. */
export function resolvePageNumbering(stored: PageNumbering | undefined, printVersion: number): PageNumbering {
  const chosen = stored ? storedPageNumbering(stored) : printsWith(printVersion, 5) ? DEFAULT_PAGE_NUMBERING : LEGACY_PAGE_NUMBERING;
  return printsWith(printVersion, 6) ? { ...chosen, annexesInTotal: true } : chosen;
}

/** What is stored of a numbering: the appraiser's four choices, not what the print rules add. */
export function storedPageNumbering({ position, format, cover, annexes }: PageNumbering): PageNumbering {
  return { position, format, cover, annexes };
}

/** What a section's pages are: the carátula, an annex (its blocks carry the annex mark once numbered), or the body. */
export function pageNumberKind(section: { id: string; documentRole?: string; blocks?: ReadonlyArray<{ annex?: boolean }> }): PageNumberKind {
  if (section.id === "caratula") return "cover";
  if (section.documentRole === "annex" || section.blocks?.some((block) => block.annex)) return "annex";
  return "body";
}

const ROMAN: Array<[number, string]> = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];

/** 4 → "iv". */
export function lowerRoman(value: number) {
  let rest = Math.max(0, Math.floor(value));
  let text = "";
  for (const [amount, letters] of ROMAN) {
    while (rest >= amount) {
      text += letters;
      rest -= amount;
    }
  }
  return text;
}

const written = (format: PageNumberFormat, number: string, total: string) =>
  format === "page-of" ? `Página ${number} de ${total}` : format === "page" ? `Página ${number}` : number;

/**
 * The pages of the rest of the document around the part shown, for the
 * preview of a section to number its pages as the dictamen prints them (QA of
 * video 9.6: its foot said «Página 1 de 2» for pages 5 and 6): those of the
 * main count and of the annexes' roman count, before it and in all.
 */
export type PageNumberOffset = { mainBefore: number; mainOthers: number; romanBefore: number; romanOthers: number };

const countsInMain = (kind: PageNumberKind, numbering: PageNumbering) =>
  kind === "cover" ? numbering.cover : kind === "body" || numbering.annexes === "continue";
/** In the total of the main count: what it numbers, and the annexes without a number once they count (`annexesInTotal`). */
const countsInTotal = (kind: PageNumberKind, numbering: PageNumbering) =>
  countsInMain(kind, numbering) || (kind === "annex" && numbering.annexes === "none" && numbering.annexesInTotal === true);
const countsInRoman = (kind: PageNumberKind, numbering: PageNumbering) => kind === "annex" && numbering.annexes === "roman";

/**
 * The offset of the part shown (`shown`, the ids of its sections) from the
 * pages of every printed part of the document, in order; null while a part
 * before it or after it has not been laid out yet.
 */
export function pageNumberOffsetOf(
  parts: ReadonlyArray<{ ids: readonly string[]; kind: PageNumberKind; pages: number | null }>,
  shown: readonly string[],
  numbering: PageNumbering,
): PageNumberOffset | null {
  const at = parts.findIndex((part) => part.ids.some((id) => shown.includes(id)));
  if (at === -1) return null;
  const offset: PageNumberOffset = { mainBefore: 0, mainOthers: 0, romanBefore: 0, romanOthers: 0 };
  for (const [index, part] of parts.entries()) {
    if (index === at) continue;
    if (part.pages === null) return null;
    const before = index < at;
    if (countsInTotal(part.kind, numbering)) {
      offset.mainOthers += part.pages;
      if (before && countsInMain(part.kind, numbering)) offset.mainBefore += part.pages;
    } else if (countsInRoman(part.kind, numbering)) {
      offset.romanOthers += part.pages;
      if (before) offset.romanBefore += part.pages;
    }
  }
  return offset;
}

/**
 * The number each page prints, in order, or null where it prints none. The
 * count runs over the pages that print a number of the main count: the
 * carátula counts only when it prints its own, and the annexes only when they
 * go on with it, or in the total only, without a number, from print rule 6;
 * annexes in roman numerals take a count of their own. With an
 * `offset`, the pages are a part of the document and count after the ones
 * before it, out of all.
 */
export function pageNumberLabels(kinds: readonly PageNumberKind[], numbering: PageNumbering, offset?: PageNumberOffset | null): Array<string | null> {
  const main = (kind: PageNumberKind) => countsInMain(kind, numbering);
  const mainTotal = kinds.filter((kind) => countsInTotal(kind, numbering)).length + (offset?.mainOthers ?? 0);
  const romanTotal = numbering.annexes === "roman" ? kinds.filter((kind) => kind === "annex").length + (offset?.romanOthers ?? 0) : 0;
  let mainIndex = offset?.mainBefore ?? 0;
  let romanIndex = offset?.romanBefore ?? 0;
  return kinds.map((kind) => {
    if (main(kind)) {
      mainIndex += 1;
      return written(numbering.format, String(mainIndex), String(mainTotal));
    }
    if (kind === "annex" && numbering.annexes === "roman") {
      romanIndex += 1;
      return written(numbering.format, lowerRoman(romanIndex), lowerRoman(romanTotal));
    }
    return null;
  });
}
