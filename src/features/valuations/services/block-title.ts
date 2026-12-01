/**
 * Whether the title of a block or a subbloque is printed (video 7.1, 0:29 and
 * 1:28): the appraiser can leave it empty, or keep it in the editor and
 * choose «Imprimir título: no». Either way the dictamen prints no heading for
 * it: no «NO SE PROPORCIONÓ», no bar or frame with nothing inside, and the
 * block takes no number.
 *
 * Pure TypeScript — no React, no side effects.
 */
import { stripLeadingRomanNumeral } from "../components/datos-generales-display";

/**
 * How the title of a block prints, when the appraiser chose («Estilo del
 * título», video 9.1): as a subbloque's (letters with their rule), in a bar
 * of the strong colour, or its letters on white inside a frame. A block that
 * chose none prints as «Títulos de las secciones» says, and «CONCLUSIÓN» of
 * the carátula as its Excel does.
 */
export const BLOCK_TITLE_STYLES = ["subblock", "filled", "outline"] as const;

export type BlockTitleStyle = (typeof BLOCK_TITLE_STYLES)[number];

export const isBlockTitleStyle = (value: unknown): value is BlockTitleStyle => BLOCK_TITLE_STYLES.some((style) => style === value);

export const BLOCK_TITLE_STYLE_LABELS: Record<BlockTitleStyle | "auto", string> = {
  auto: "Automático",
  subblock: "Subbloque (letras con regla)",
  filled: "Barra de color",
  outline: "Fondo blanco con marco",
};

/** What the title of a block or a subbloque needs to say whether it prints. */
export type TitledContainer = { title: string; titleHidden?: boolean };

/**
 * What the database keeps for an empty title, as its column takes none: read
 * back, it is an empty title, not a title the appraiser wrote.
 */
export const EMPTY_TITLE_FILLER = "Campo sin título";

/** The title as the appraiser wrote it, without the roman numeral the dictamen adds. */
export function blockTitleText(title: string) {
  return stripLeadingRomanNumeral(title ?? "").trim();
}

/** Whether the dictamen prints the title: written, and not turned off with «Imprimir título». */
export function titlePrints(container: TitledContainer) {
  return container.titleHidden !== true && blockTitleText(container.title) !== "";
}

/** A title read from the database: the filler an empty title was saved with reads as empty again. */
export function savedTitle(title: string) {
  return title.trim().toLowerCase() === EMPTY_TITLE_FILLER.toLowerCase() ? "" : title;
}
