/**
 * «Quitar espacios y renglones de más» (video 8.16, 13:05, 30 Nov 2026): a
 * text pasted from Excel or a PDF comes with double spaces, blank lines and
 * spaces after its last letter. The words, their order and their bold,
 * italic and underline stay; a line break between two lines stays too
 * («Unir líneas» joins those).
 */
import type { Concept } from "../model";
import { isNumericConcept } from "./concept-value-format";

export const CLEAN_TEXT_LABEL = "Quitar espacios y renglones de más";
export const CLEAN_TEXT_HINT = "Deja un solo espacio entre palabras y quita los renglones vacíos y los espacios después de la última letra. Se puede deshacer.";
export const NOTHING_TO_CLEAN_HINT = "El texto no tiene espacios ni renglones de más.";

/** Any run of marks (`<b>`, `</i>`…): transparent, the space around it is the text's. */
const TAGS = "(?:<\\/?[biu]>)*";

export function cleanText(value: string): string {
  let text = value.replace(/\r\n?/g, "\n").replace(/[^\S\n]/g, " ");
  for (;;) {
    const next = text
      // One space between words, one line break between lines, whatever marks sit between them.
      .replace(new RegExp(`( )(${TAGS}) +`, "g"), "$1$2")
      .replace(new RegExp(` +(${TAGS})\\n`, "g"), "$1\n")
      .replace(new RegExp(`\\n(${TAGS})[ \\n]+`, "g"), "\n$1")
      // Nothing before the first letter nor after the last one.
      .replace(new RegExp(`^(${TAGS})[ \\n]+`), "$1")
      .replace(new RegExp(`[ \\n]+(${TAGS})$`), "$1");
    if (next === text) return text;
    text = next;
  }
}

/** Whether the concept holds a text the cleanup applies to: never a figure, a date, a phone or a formula. */
export function takesTextCleanup(concept: Pick<Concept, "type" | "valueFormat" | "formula" | "formulaDisplay">): boolean {
  if (concept.formulaDisplay) return false;
  const type = concept.type ?? "text";
  return (type === "text" || type === "longText" || type === "paragraph") && !isNumericConcept(concept) && !concept.formula;
}

/** Whether cleaning the concept's text changes it. */
export function hasTextToClean(concept: Pick<Concept, "type" | "valueFormat" | "formula" | "formulaDisplay" | "value">): boolean {
  return takesTextCleanup(concept) && cleanText(concept.value) !== concept.value;
}
