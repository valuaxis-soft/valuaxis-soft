/**
 * The letters of a formula as Word and Excel hand them over (14 Dec 2026: the
 * headers «(𝜏)» and «𝜑(𝜇,𝜏)» of a table printed as boxes in the PDF). An
 * equation of Word is not written with τ (U+03C4) but with the «Mathematical
 * Alphanumeric Symbols» (U+1D400–1D7FF: 𝜏 is U+1D70F), which few fonts have;
 * a text in the Symbol font comes as private-use characters (U+F020–F0FF)
 * that no other font can draw.
 *
 * What is typed or pasted in the editor is folded to the plain letter, which
 * every font of the document has and reads the same on any machine. Only
 * those two ranges are touched: a whole NFKC would turn «m²» into «m2» and
 * «™» into «TM». A document already saved is not rewritten: it prints those
 * letters with a font of its own (src/app/document-fonts.ts).
 *
 * Pure: no React.
 */

/** The Greek letters of the Symbol font, by the Latin letter that holds each one (Adobe's Symbol encoding). */
const SYMBOL_UPPER = "ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ";
const SYMBOL_LOWER = "αβχδεφγηιϕκλμνοπθρστυϖωξψζ";

/** The signs of the Symbol font an appraiser writes in a formula, by their place in it. The rest of the font (brackets in pieces, card suits) stays as it came. */
const SYMBOL_SIGNS: Record<number, string> = {
  0x2d: "−", 0xa3: "≤", 0xa5: "∞", 0xb0: "°", 0xb1: "±", 0xb3: "≥", 0xb4: "×", 0xb5: "∝", 0xb6: "∂", 0xb7: "•", 0xb8: "÷",
  0xb9: "≠", 0xba: "≡", 0xbb: "≈", 0xd5: "∏", 0xd6: "√", 0xd7: "⋅", 0xe5: "∑", 0xf2: "∫",
};

const FOLDED = /[\u{1D400}-\u{1D7FF}-]/gu;

function folded(char: string): string {
  const code = char.codePointAt(0) ?? 0;
  // A math letter or digit is its plain one in another dress: its own compatibility form, never the whole text's.
  if (code >= 0x1d400) return char.normalize("NFKC");
  const place = code - 0xf000;
  if (place >= 0x41 && place <= 0x5a) return SYMBOL_UPPER[place - 0x41];
  if (place >= 0x61 && place <= 0x7a) return SYMBOL_LOWER[place - 0x61];
  return SYMBOL_SIGNS[place] ?? char;
}

/** The text with its math letters and its letters of the Symbol font as plain ones; any other character as it came. */
export function foldPastedSymbols(text: string): string {
  return text.replace(FOLDED, folded);
}

/**
 * What a text field holds once its symbols are folded, with the caret after
 * the same letter (a math letter takes two places of the text, its plain one
 * takes one). Null when the field has nothing to fold.
 */
export function foldedField(value: string, caret: number | null): { value: string; caret: number | null } | null {
  const next = foldPastedSymbols(value);
  if (next === value) return null;
  return { value: next, caret: caret === null ? null : foldPastedSymbols(value.slice(0, caret)).length };
}
