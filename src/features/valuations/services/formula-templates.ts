/**
 * What the editor of a formula offers: the signs, as buttons, and the
 * formulas of the valuation methods ready to insert, each with its «Donde:»
 * (the alternative methods of the appraiser's machinery workbook; the
 * formulas, in docs/fase0/metodologia/04-estructura-conclusion.md).
 *
 * Pure: no React, no side effects.
 */
import { FORMULA_PLACE } from "./formula-notation";

const P = FORMULA_PLACE;

/** A button: what it inserts; `wrap` takes what is selected in place of the first □. */
export type FormulaButton = { label: string; title: string; insert: string; wrap?: boolean; preview?: string };

export const FORMULA_STRUCTURES: readonly FormulaButton[] = [
  { label: "Fracción", title: "Fracción: una cosa sobre otra", insert: `(${P})/(${P})`, wrap: true, preview: "a/b" },
  { label: "Potencia", title: "Potencia o exponente", insert: `${P}^(${P})`, wrap: true, preview: "a^n" },
  { label: "Subíndice", title: "Subíndice", insert: `${P}_(${P})`, wrap: true, preview: "a_i" },
  { label: "Raíz", title: "Raíz cuadrada", insert: `√(${P})`, wrap: true, preview: "√a" },
  { label: "Raíz n", title: "Raíz de cualquier índice", insert: `√[${P}](${P})`, preview: "√[n]a" },
  { label: "Paréntesis", title: "Paréntesis que crecen con lo que llevan", insert: `(${P})`, wrap: true, preview: "(a)" },
  { label: "Corchetes", title: "Corchetes que crecen con lo que llevan", insert: `[${P}]`, wrap: true, preview: "[a]" },
  { label: "Llaves", title: "Llaves que crecen con lo que llevan", insert: `{${P}}`, wrap: true, preview: "{a}" },
  { label: "Suma", title: "Sumatoria con sus límites", insert: `∑_(${P})^(${P}) ${P}`, preview: "∑_i^n a" },
  { label: "Promedio", title: "Raya encima: un promedio", insert: `‾(${P})`, wrap: true, preview: "‾a" },
  { label: "Texto", title: "Un texto tal como se escribe (con / o ^ sin convertirlos)", insert: `"${P}"`, wrap: true, preview: "\"abc\"" },
];

export const FORMULA_SIGNS: readonly FormulaButton[] = [
  { label: "×", title: "Multiplicación", insert: " × " },
  { label: "÷", title: "División en el renglón", insert: " ÷ " },
  { label: "+", title: "Más", insert: " + " },
  { label: "−", title: "Menos", insert: " − " },
  { label: "±", title: "Más menos", insert: " ± " },
  { label: "=", title: "Igual", insert: " = " },
  { label: "≠", title: "Distinto", insert: " ≠ " },
  { label: "≈", title: "Aproximadamente", insert: " ≈ " },
  { label: "<", title: "Menor que", insert: " < " },
  { label: ">", title: "Mayor que", insert: " > " },
  { label: "≤", title: "Menor o igual", insert: " ≤ " },
  { label: "≥", title: "Mayor o igual", insert: " ≥ " },
  { label: "→", title: "Flecha: por lo tanto", insert: " → " },
  { label: "%", title: "Por ciento", insert: "%" },
  { label: "∑", title: "Sumatoria", insert: "∑" },
  { label: "∏", title: "Producto", insert: "∏" },
  { label: "π", title: "Pi", insert: "π" },
  { label: "α", title: "Alfa", insert: "α" },
  { label: "β", title: "Beta", insert: "β" },
  { label: "φ", title: "Fi", insert: "φ" },
  { label: "μ", title: "Mu", insert: "μ" },
  { label: "τ", title: "Tau", insert: "τ" },
  { label: "Δ", title: "Delta", insert: "Δ" },
  { label: "∞", title: "Infinito", insert: "∞" },
];

export type FormulaTemplate = { key: string; group: "Métodos alternativos" | "Enfoques"; name: string; source: string; legend?: string };

export const FORMULA_TEMPLATES: readonly FormulaTemplate[] = [
  {
    key: "costo-capacidad",
    group: "Métodos alternativos",
    name: "Costo-capacidad",
    source: "Costo A = (Capacidad A / Capacidad B)^n × (Costo B)",
    legend: "Donde:\nCosto A = Costo del bien que se valúa\nCosto B = Costo del bien comparable\nCapacidad A = Capacidad del bien que se valúa\nCapacidad B = Capacidad del bien comparable\nn = Exponente de costo-capacidad",
  },
  {
    key: "costo-capacidad-despeje",
    group: "Métodos alternativos",
    name: "Costo-capacidad (con su despeje)",
    source: "(Costo A / Costo B) = (Capacidad A / Capacidad B)^n → Costo A = (Capacidad A / Capacidad B)^n × (Costo B)",
  },
  {
    key: "regresion",
    group: "Métodos alternativos",
    name: "Regresión lineal múltiple",
    source: "Y = b_0 + b_1 X_1 + b_2 X_2 + b_3 X_3 + … + b_n X_n",
    legend: "Donde:\nY = Valor estimado\nb_0 = Constante\nb_1 … b_n = Coeficiente de cada variable\nX_1 … X_n = Variables del bien",
  },
  {
    key: "programacion-metas",
    group: "Métodos alternativos",
    name: "Programación por metas",
    source: "Y = b_1 X_1 + b_2 X_2 + b_3 X_3 + … + b_n X_n",
    legend: "Donde:\nY = Valor estimado del sujeto\nb_1 … b_n = Peso de cada criterio: el que hace mínima la suma de las desviaciones ∑ (p_i + n_i), con ∑ b_j X_ij + p_i − n_i = Y_i en cada comparable\nX_1 … X_n = Criterios del bien\np_i, n_i = Desviación de cada comparable por debajo y por encima de su precio",
  },
  {
    key: "mexicano",
    group: "Métodos alternativos",
    name: "Método mexicano de valoración de maquinaria",
    source: "VAN = Cr × [1 − (E/T × A + Fc × B + Fo × C)]",
    legend: "Donde:\nVAN = Valor Actual Neto\nCr = Costo de Reposición Nuevo\nE = Número de años de vida consumida (edad efectiva)\nT = Vida útil que tendrá el bien\nFc = Factor de Conservación\nFo = Factor de Obsolescencia\nA, B, C = Peso específico por cada factor, en forma decimal, de la siguiente manera:\n    A = Aporte por edad 40%\n    B = Aporte por conservación 40%\n    C = Aporte por obsolescencia 20%",
  },
  {
    key: "mexicano-despeje",
    group: "Métodos alternativos",
    name: "Método mexicano (con la depreciación)",
    source: "VAN = Cr × (1 − \"DEPRECIACIÓN\") → VAN = Cr × [1 − (E/T × A + Fc × B + Fo × C)]",
  },
  {
    key: "ross-modificado",
    group: "Métodos alternativos",
    name: "Ross modificado",
    source: "VAN = (Cr − D_n) × D_man × D_tec × D_merc",
    legend: "Donde:\nVAN = Valor actual neto\nCr = Costo de Reposición Nuevo\nDn = Depreciación acumulada para un instante n de tiempo\n    Dn = (Bd × n) / T\n    Bd = Base de depreciación, valor sujeto a variación (Cr − Vr)\n    Vr = Valor residual\n    T = Vida útil esperada, total del tiempo útil\n    n = Edad cronológica, medida en periodos de tiempo\nDman = Factor de Depreciación por Mantenimiento\nDtec = Factor de Depreciación por Tecnología\nDmerc = Factor de Depreciación por Mercado",
  },
  {
    key: "marston-agg",
    group: "Métodos alternativos",
    name: "Marston y Agg",
    source: "VA = VR × [(1 − V_r) × ((1 + i)^(V_u) − (1 + i)^e)/((1 + i)^(V_u) − 1) + V_r]",
    legend: "Donde:\nVA = Valor actual\nVR = Valor de reposición nuevo\nVr = Valor residual, en forma decimal\nVu = Vida útil\ni = Tasa de interés\ne = Edad efectiva",
  },
  {
    key: "helio-de-caires",
    group: "Métodos alternativos",
    name: "Helio de Caires",
    source: "VA = [(1 − r) × D_(μ,τ) + r] × Cr",
    legend: "Donde:\nVA = Valor actual\nr = Valor residual, en forma decimal\nD = Función de desgaste según el mantenimiento (μ) y el trabajo (τ)\nCr = Costo de Reposición Nuevo",
  },
  { key: "factor-resultante", group: "Enfoques", name: "Factor resultante de homologación", source: "F_re = F_1 × F_2 × F_3 × … × F_n" },
  { key: "promedio", group: "Enfoques", name: "Promedio", source: "‾(x) = (∑_(i=1)^n x_i)/(n)" },
  { key: "capitalizacion", group: "Enfoques", name: "Capitalización de rentas", source: "\"Valor de capitalización\" = (Renta neta anual)/(Tasa de capitalización)" },
  { key: "ross-heidecke", group: "Enfoques", name: "Factor de edad de Ross", source: "F_ed = 1 − [(E/VUT + (E/VUT)^2)/2]" },
];

/** What an insertion leaves: the text and what is selected in it (the first □ it brought, or after it). */
export function insertFormulaPiece(text: string, start: number, end: number, button: Pick<FormulaButton, "insert" | "wrap">): { text: string; start: number; end: number } {
  const chosen = text.slice(start, end);
  const piece = button.wrap && chosen && chosen !== P ? button.insert.replace(P, () => chosen) : button.insert;
  const next = text.slice(0, start) + piece + text.slice(end);
  const at = piece.indexOf(P);
  return at === -1 ? { text: next, start: start + piece.length, end: start + piece.length } : { text: next, start: start + at, end: start + at + P.length };
}

/** The next □ after a place of the text (or the one before it), to go to it with Tab; null when there is none. */
export function nextFormulaPlace(text: string, from: number, backwards = false): { start: number; end: number } | null {
  const at = backwards ? text.lastIndexOf(P, Math.max(0, from - 1)) : text.indexOf(P, from);
  return at === -1 || (backwards && from === 0) ? null : { start: at, end: at + P.length };
}
