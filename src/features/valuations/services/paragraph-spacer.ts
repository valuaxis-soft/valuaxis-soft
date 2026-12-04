/**
 * A dot written only to keep the spaces after it (video 9.12, 06:38): a
 * text whose leading spaces would be lost starts with «.» and the spaces that
 * push it to the middle («.          MOTOR Y SISTEMA DE ENFRIAMIENTO»). The
 * dictamen printed the dot, alone at the left of each shaded label.
 *
 * Printed, that dot is a zero-width space (U+200B): the spaces after it stay
 * (a leading blank would be trimmed with them), so the text keeps its place
 * and the dot does not show. A dot that is followed by a word, or by fewer
 * than two spaces, is the appraiser's text.
 *
 * Pure.
 */
const SPACER = /^[.,](?= {2,}\S)/;

const ZERO_WIDTH_SPACE = "\u200B";

/** The text as the dictamen prints it: a leading spacer dot is blank. */
export function withoutSpacerMark(value: string): string {
  return SPACER.test(value) ? `${ZERO_WIDTH_SPACE}${value.slice(1)}` : value;
}
