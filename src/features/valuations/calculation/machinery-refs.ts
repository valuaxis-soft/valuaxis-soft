/**
 * The references (REF.) of the machinery offers and attachments. The
 * calculation's trace keys are built from them («meh.mercado.C1.vnr»), so
 * they take no spaces nor dots, up to 20 characters, and do not repeat in
 * their table. The schema refuses any other; the cells check them before
 * sending, so the capture is never held by a reference the save refuses
 * («C1 #723»: HTTP 400 and «Este cálculo no se está guardando», QA of
 * 16 Dec 2026). Pure.
 */

export const MACHINERY_REF_MAX = 20;
export const MACHINERY_REF_PATTERN = /^[^.\s]+$/;
export const MACHINERY_REF_FORMAT_MESSAGE = "Las referencias no llevan espacios ni puntos.";

/**
 * Why `ref` cannot be the reference of a row, said to the appraiser, or null
 * when it can. Empty is accepted: a row without one waits in the capture.
 * `others`: the references of the other rows of its table.
 */
export function machineryRefProblem(ref: string, others: readonly string[]): string | null {
  const value = ref.trim();
  if (!value) return null;
  if (!MACHINERY_REF_PATTERN.test(value)) {
    return `La referencia «${value}» no se guardó: no lleva espacios ni puntos. Escríbela, por ejemplo, como ${value.replace(/[\s.]+/g, "-")}.`;
  }
  if (value.length > MACHINERY_REF_MAX) return `La referencia «${value}» no se guardó: lleva hasta ${MACHINERY_REF_MAX} caracteres.`;
  if (others.some((other) => other.trim().toLowerCase() === value.toLowerCase())) {
    return `La referencia «${value}» no se guardó: ya la tiene otro renglón de la tabla.`;
  }
  return null;
}
