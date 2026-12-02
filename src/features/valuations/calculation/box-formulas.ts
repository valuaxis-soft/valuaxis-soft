/**
 * The formula of each figure the cost and market calculations write in their
 * conclusion boxes (V.F.R., V.N.R., V.R.N., the land's value, the market's
 * value, the subtotal, the mean, the dispersion…), in the appraiser's words
 * and with the numbers it takes, as the income approach's figures tell
 * theirs: entered, the figure reads it in the formula bar (video 9.3, 25:08:
 * «que me diga cómo lo calculó»). Only what is said: nothing here changes a
 * calculation or what prints.
 *
 * `rowKey` is the row's `summaryRowKey` ("<box>.<row>"). Pure TypeScript.
 */
import { RATE_TABLE_RATES, rateTableBreakdown } from "../engine/income";
import { ROUNDING_OPTIONS } from "../engine/config";
import type { Trace } from "../engine/trace";
import { money } from "./generated-content";
import { COST_PHYSICAL_VALUE_BOX } from "./cost-document";
import type { MarketStatistic } from "./market-types";

/** A step of the calculation with its number, "$ 1,250.00"; nothing while it is not there. */
const amountOf = (trace: Trace | null, key: string) => {
  const found = trace?.find(key)?.value;
  return typeof found === "number" ? money(found) : null;
};
const inputOf = (trace: Trace | null, key: string, name: string) => {
  const found = trace?.find(key)?.inputs[name];
  return typeof found === "number" ? found : null;
};
/** «, redondeado a miles» when the step was rounded, as the rounding menu names it. */
const roundedNote = (trace: Trace | null, key: string) => {
  const digits = trace?.find(key)?.rounding;
  if (typeof digits !== "number") return "";
  const label = ROUNDING_OPTIONS.find((option) => option.digits === digits)?.label;
  return `, redondeado ${label ? label.toLowerCase() : `a ${digits} decimales`}`;
};

/** The tables of the cost approach whose boxes say their formulas. */
export type CostBoxTable = "land" | "constructions" | "installations" | "indirects";

/** The parts of the physical value, by the row's id in its box. */
const PHYSICAL_PARTS: Record<string, { text: string; key: string }> = {
  A: { text: "A) Valor del Terreno: Valor Parcial de la tabla Terreno (Superficie × Valor Unitario Neto)", key: "costos.terreno.valor" },
  B: { text: "B) Valor de las Construcciones: Σ Valor Parcial VNR de las construcciones", key: "costos.construcciones.valor" },
  C: { text: "C) Valor de Instalaciones Especiales: Σ Valor Parcial VNR de las instalaciones", key: "costos.instalaciones.valor" },
  D: { text: "D) Costos Indirectos: Σ importes de los indirectos (porcentaje × base)", key: "costos.indirectos.valor" },
};

/** The formula of a figure of the boxes of a table of the cost approach; null for a row that is not the calculation's. */
export function costBoxFormula(table: CostBoxTable, rowKey: string, trace: Trace | null): string | null {
  const [box, row = "0"] = rowKey.split(".");
  // The physical value closes the last table of the page, whichever it is.
  if (box === COST_PHYSICAL_VALUE_BOX) {
    if (row === "total") {
      const physical = trace?.find("costos.valorFisico");
      const parts = physical ? Object.entries(physical.inputs).filter(([, value]) => typeof value === "number" && value !== 0) : [];
      const sum = parts.length ? ` = ${parts.map(([, value]) => money(value as number)).join(" + ")}` : "";
      return `= VALOR FÍSICO DE REPOSICIÓN (V.F.R.) = Σ de los renglones de arriba (A + B + C + D y los valores que agregas)${sum}${roundedNote(trace, "costos.valorFisico")}`;
    }
    if (row.startsWith("extra-")) return "= El importe que escribes de este valor agregado (en el renglón de la tabla); entra a la suma del valor físico";
    const part = PHYSICAL_PARTS[row];
    if (!part) return null;
    const amount = amountOf(trace, part.key);
    return `= ${part.text}${amount ? ` = ${amount}` : ""}`;
  }
  if (table === "land") {
    switch (box) {
      case "lote-tipo": return "= A) Lote Tipo (m²) de la configuración de la sección; sin él, la superficie del sujeto";
      case "valor-mercado": return `= Valor Unitario ($/m²) de la tabla Terreno: el valor unitario adoptado en el mercado de terrenos, o el que escribes${amountOf(trace, "costos.terreno.valorUnitario") ? ` = ${amountOf(trace, "costos.terreno.valorUnitario")}` : ""}`;
      case "superficie": return "= Superficie de Sujeto (m²) de la tabla Terreno";
      case "medio": {
        const resultant = inputOf(trace, "costos.terreno.valorUnitarioNeto", "factorResultante");
        const unit = inputOf(trace, "costos.terreno.valorUnitarioNeto", "valorUnitario");
        return `= Valor Unitario Neto ($/m²) = FRe × Valor Unitario${resultant !== null && unit !== null ? ` = ${resultant.toLocaleString("es-MX", { maximumFractionDigits: 4 })} × ${money(unit)}` : ""}`;
      }
      case "valor": return `= A) Valor del Terreno = Valor Parcial = Superficie de Sujeto × Valor Unitario Neto${amountOf(trace, "costos.terreno.valor") ? ` = ${amountOf(trace, "costos.terreno.valor")}` : ""}${roundedNote(trace, "costos.terreno.valor")}`;
      default: return null;
    }
  }
  if (table === "constructions") {
    const subtotal = inputOf(trace, "costos.construcciones.valor", "subtotal");
    switch (box) {
      case "subtotal": return `= Subtotal = Σ Valor Parcial VNR de las construcciones${subtotal === null ? "" : ` = ${money(subtotal)}`}`;
      case "superficie": return "= Superficie valuada = Σ superficie de las construcciones";
      case "medio": {
        const value = amountOf(trace, "costos.construcciones.valor");
        const area = inputOf(trace, "costos.construcciones.valorUnitarioMedio", "superficie");
        return `= Valor Unitario Medio ($/m²) = B) Valor de las Construcciones / Superficie valuada${value && area !== null ? ` = ${value} / ${area.toLocaleString("es-MX", { maximumFractionDigits: 2 })} m²` : ""}`;
      }
      case "valor": return `= B) Valor de las Construcciones = Subtotal${subtotal === null ? "" : ` = ${money(subtotal)}`}${roundedNote(trace, "costos.construcciones.valor")}`;
      default: return null;
    }
  }
  if (table === "installations") {
    if (box === "vrn") return "= Valor de Reposición Nuevo (V.R.N.) = Σ Valor Parcial VRN de las instalaciones (Cant. × Valor Unit.)";
    if (box === "sumas") {
      if (row === "0") return `= Suma Privativa (P) = Σ Valor Parcial VNR de las partidas P${amountOf(trace, "costos.instalaciones.privativas") ? ` = ${amountOf(trace, "costos.instalaciones.privativas")}` : ""}`;
      if (row === "1") return `= Suma Común (C) = Σ Valor Parcial VNR de las partidas C${amountOf(trace, "costos.instalaciones.comunes") ? ` = ${amountOf(trace, "costos.instalaciones.comunes")}` : ""}`;
      if (row === "2") {
        const subtotal = inputOf(trace, "costos.instalaciones.valor", "subtotal");
        return `= Valor Neto de Reposición (V.N.R.) = Suma Privativa (P) + Suma Común (C)${subtotal === null ? "" : ` = ${money(subtotal)}`}`;
      }
      return null;
    }
    if (box === "valor") return `= C) Valor de Instalaciones Especiales = V.N.R.${amountOf(trace, "costos.instalaciones.valor") ? ` = ${amountOf(trace, "costos.instalaciones.valor")}` : ""}${roundedNote(trace, "costos.instalaciones.valor")}`;
    return null;
  }
  if (box === "valor") return `= D) Costos Indirectos = Σ importes de los indirectos (porcentaje × base; sin base, construcciones + instalaciones)${amountOf(trace, "costos.indirectos.valor") ? ` = ${amountOf(trace, "costos.indirectos.valor")}` : ""}${roundedNote(trace, "costos.indirectos.valor")}`;
  return null;
}

/** What each statistic of a market's boxes is, over the homologated unit values or the offers'. */
const STATISTIC_FORMULAS: Record<MarketStatistic, string> = {
  offerMin: "= MIN de los valores unitarios de las ofertas (precio / superficie)",
  offerMax: "= MAX de los valores unitarios de las ofertas (precio / superficie)",
  initialDispersion: "= Máximo de oferta / Mínimo de oferta",
  min: "= MIN de los valores unitarios homologados (V.U. Homologado)",
  max: "= MAX de los valores unitarios homologados (V.U. Homologado)",
  dispersion: "= Máximo homologado / Mínimo homologado",
  mean: "= PROMEDIO de los valores unitarios homologados (V.U. Homologado)",
  median: "= MEDIANA de los valores unitarios homologados (V.U. Homologado)",
};

/** The numbers a statistic is calculated with, by its key. */
const STATISTIC_NUMBERS: Partial<Record<MarketStatistic, (inputs: Record<string, unknown>) => string | null>> = {
  dispersion: (inputs) => (typeof inputs.maximo === "number" && typeof inputs.minimo === "number" ? ` = ${money(inputs.maximo)} / ${money(inputs.minimo)}` : null),
  initialDispersion: (inputs) => (typeof inputs.maximo === "number" && typeof inputs.minimo === "number" ? ` = ${money(inputs.maximo)} / ${money(inputs.minimo)}` : null),
};

/**
 * The formula of a figure of the boxes of a market's homologation (Mercado
 * de venta, Rentas); null for a row that is not the calculation's. `extra`
 * names the statistics the appraiser added (moda, desviación, una fórmula…).
 */
export function marketBoxFormula(rowKey: string, trace: Trace | null, labels: { adopted: string; value: string; extra?: (key: string) => string | null }): string | null {
  const [box, row = "0"] = rowKey.split(".");
  const step = trace?.find("mercado.valor");
  switch (box) {
    case "base": return row === "0" ? "= Lote tipo de la zona, de las especificaciones del mercado" : "= Superficie del sujeto, de las especificaciones del mercado";
    case "zona": return row === "fondo" ? "= Fondo de las especificaciones del mercado" : "= Frente de las especificaciones del mercado";
    case "sujeto": return "= Superficie del sujeto (m²), de las especificaciones del mercado";
    case "dispersion":
    case "valores": {
      if (row === "adoptado") {
        const adopted = trace?.find("mercado.valorAdoptado");
        const typed = adopted?.formula === "captura del perito";
        return `= ${labels.adopted}: ${typed ? "el valor que escribes" : "PROMEDIO de los valores unitarios homologados (sugerido), mientras no escribas otro"}${typeof adopted?.value === "number" ? ` = ${money(adopted.value)}` : ""}`;
      }
      const known = STATISTIC_FORMULAS[row as MarketStatistic];
      if (!known) {
        const extra = labels.extra?.(row);
        return extra ? `= ${extra}, de los valores unitarios homologados` : null;
      }
      const key = row === "dispersion" ? "mercado.dispersion" : row === "initialDispersion" ? "mercado.dispersionInicial" : null;
      const inputs = key ? trace?.find(key)?.inputs : undefined;
      return `${known}${(inputs && STATISTIC_NUMBERS[row as MarketStatistic]?.(inputs)) ?? ""}`;
    }
    case "valor": {
      if (row === "superficie") return "= Superficie del sujeto, de las especificaciones del mercado";
      if (row === "subtotal") {
        const subtotal = trace?.find("mercado.subtotal");
        const area = subtotal?.inputs.superficieSujeto;
        const adopted = subtotal?.inputs.valorAdoptado;
        return `= Subtotal = Superficie del sujeto × ${labels.adopted}${typeof area === "number" && typeof adopted === "number" ? ` = ${area.toLocaleString("es-MX", { maximumFractionDigits: 2 })} m² × ${money(adopted)}` : ""}`;
      }
      if (row === "adicional") return "= El monto adicional que escribes; entra al valor";
      if (row === "valor") {
        const subtotal = step?.inputs.subtotal;
        const additional = step?.inputs.montoAdicional;
        const numbers = typeof subtotal === "number" ? ` = ${money(subtotal)}${typeof additional === "number" && additional ? ` + ${money(additional)}` : ""}` : "";
        return `= ${labels.value} = Subtotal + Monto adicional${numbers}${roundedNote(trace, "mercado.valor")}`;
      }
      return null;
    }
    default: return null;
  }
}

/** A rate as the table of Bravo Armejo heads its columns: «8 %». */
const ratePercent = (rate: number) => `${(rate * 100).toLocaleString("es-MX", { maximumFractionDigits: 2 })} %`;
const fourDecimals = (value: number) => value.toLocaleString("es-MX", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

/**
 * The formula of a cell of «Resultado del cálculo de tasa» (income, by the
 * table of Bravo Armejo), by its row («suma», «capitalizacion», «parciales»,
 * «resultante») and its column (1 to 6, the rates; 0 is the concept).
 */
export function rateResultFormula(row: string, column: number, ratingColumns: ReadonlyArray<number | null>): string | null {
  if (column < 1 || column > RATE_TABLE_RATES.length) return null;
  const breakdown = rateTableBreakdown(ratingColumns);
  const at = column - 1;
  const rate = ratePercent(RATE_TABLE_RATES[at]);
  const criteria = ratingColumns.length;
  switch (row) {
    case "suma": return `= Criterios calificados con 1 en la columna de ${rate} (renglones «calificación» de la tabla) = ${breakdown.sums[at]}`;
    case "capitalizacion": return `= Tasa de la columna / número de criterios × 100 = ${rate} / ${criteria} × 100 = ${fourDecimals(breakdown.capitalization[at])}`;
    case "parciales": return `= SUMA CALIFICACIONES × CAPITALIZACIÓN = ${breakdown.sums[at]} × ${fourDecimals(breakdown.capitalization[at])} = ${fourDecimals(breakdown.partials[at])}`;
    case "resultante": return breakdown.resultant === null
      ? "= Σ TASAS PARCIALES / 100: falta calificar algún criterio"
      : `= Σ TASAS PARCIALES / 100 = (${breakdown.partials.map(fourDecimals).join(" + ")}) / 100 = ${fourDecimals(breakdown.resultant * 100)} %`;
    default: return null;
  }
}
