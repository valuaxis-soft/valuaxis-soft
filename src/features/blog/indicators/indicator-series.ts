/**
 * The official series the blog reads by API (docs/BLOG.md, «Indicadores»):
 * what each one is, where it comes from, how it is written and what change is
 * worth telling. Pure: the monitor, the drafts and the tests share it.
 *
 * Banco de México SIE: keys checked on 2 Dec 2026 against its catalogue
 * (https://www.banxico.org.mx/SieAPIRest/service/v1/doc/catalogoSeries).
 * INEGI BIE-BISE: checked in production on 3 Dec 2026 with its token. The INPC
 * is 910392 (base 2nd fortnight of July 2018 = 100): the older key 628194 stopped
 * in July 2024 when the INEGI rearranged its bank.
 */

export type IndicatorSource = "BANXICO" | "INEGI";
export type IndicatorFrequency = "daily" | "weekly" | "monthly" | "quarterly";

export type IndicatorSeries = {
  /** Our key: the row of devpware_indicadores_economicos and the draft's data. */
  key: string;
  source: IndicatorSource;
  /** The key of the series in its source. */
  sourceKey: string;
  label: string;
  /** Short, for the monitor's cards. */
  shortLabel: string;
  unit: string;
  frequency: IndicatorFrequency;
  /** Decimals as the source publishes it: the figure is cited exactly so. */
  decimals: number;
  /** What change the monitor and the drafts tell: the yearly change of an index, or the change in points of a rate. */
  change: "annual_percent" | "points" | "percent" | "none";
};

export const INDICATOR_SERIES: readonly IndicatorSeries[] = [
  { key: "BANXICO_FIX", source: "BANXICO", sourceKey: "SF43718", label: "Tipo de cambio FIX (pesos por dólar)", shortLabel: "Tipo de cambio FIX", unit: "pesos por dólar", frequency: "daily", decimals: 4, change: "percent" },
  { key: "BANXICO_OBJETIVO", source: "BANXICO", sourceKey: "SF61745", label: "Tasa objetivo del Banco de México", shortLabel: "Tasa objetivo", unit: "% anual", frequency: "daily", decimals: 2, change: "points" },
  { key: "BANXICO_TIIE28", source: "BANXICO", sourceKey: "SF60648", label: "TIIE a 28 días", shortLabel: "TIIE 28 días", unit: "% anual", frequency: "daily", decimals: 4, change: "points" },
  { key: "BANXICO_CETES28", source: "BANXICO", sourceKey: "SF60633", label: "Cetes a 28 días (rendimiento)", shortLabel: "Cetes 28 días", unit: "% anual", frequency: "weekly", decimals: 2, change: "points" },
  { key: "BANXICO_UDI", source: "BANXICO", sourceKey: "SP68257", label: "Valor de la UDI", shortLabel: "UDI", unit: "pesos por UDI", frequency: "daily", decimals: 6, change: "percent" },
  { key: "INEGI_INPC", source: "INEGI", sourceKey: "910392", label: "Índice Nacional de Precios al Consumidor (INPC)", shortLabel: "INPC", unit: "índice, 2ª quincena de julio de 2018 = 100", frequency: "monthly", decimals: 3, change: "annual_percent" },
  { key: "INEGI_IGAE", source: "INEGI", sourceKey: "737121", label: "Indicador Global de la Actividad Económica (IGAE)", shortLabel: "IGAE", unit: "índice, 2018 = 100", frequency: "monthly", decimals: 1, change: "annual_percent" },
  { key: "INEGI_PIB", source: "INEGI", sourceKey: "735879", label: "Producto Interno Bruto trimestral, a precios de 2018", shortLabel: "PIB trimestral", unit: "millones de pesos de 2018", frequency: "quarterly", decimals: 0, change: "annual_percent" },
];

export const indicatorSeries = (key: string) => INDICATOR_SERIES.find((series) => series.key === key);

/** Days after its reference date a value is still the latest one the source should have: past them, the series stopped (a key the source rebased) and is left out. */
const STALE_AFTER_DAYS: Record<IndicatorFrequency, number> = { daily: 21, weekly: 35, monthly: 120, quarterly: 270 };

/** The last value is too old to be told as the current one (the INPC of key 628194 stopped in July 2024 when the INEGI rearranged its bank). */
export const isStaleIndicator = (series: Pick<IndicatorSeries, "frequency">, lastIsoDate: string, now: Date) =>
  now.getTime() - new Date(`${lastIsoDate}T00:00:00Z`).getTime() > STALE_AFTER_DAYS[series.frequency] * 86_400_000;

export const INDICATOR_SOURCES: Record<IndicatorSource, { name: string; url: string }> = {
  BANXICO: { name: "Banco de México, Sistema de Información Económica (SIE)", url: "https://www.banxico.org.mx/SieInternet/" },
  INEGI: { name: "INEGI, Banco de Indicadores", url: "https://www.inegi.org.mx/app/indicadores/" },
};

/** One value of a series, as it is stored. */
export type IndicatorPoint = { date: string; period: string; value: number };

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** The period in words: «1 de diciembre de 2026», «octubre de 2026», «tercer trimestre de 2026». */
export function periodLabel(series: Pick<IndicatorSeries, "frequency">, isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (series.frequency === "monthly") return `${MONTHS[month - 1]} de ${year}`;
  if (series.frequency === "quarterly") return `${["primer", "segundo", "tercer", "cuarto"][Math.floor((month - 1) / 3)]} trimestre de ${year}`;
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

/** A value as the source writes it, with its decimals: «18.2345», «1,234,567». */
export const formatIndicator = (value: number, decimals: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export type IndicatorChange = { value: number; text: string; against: string };

/**
 * The change the series tells, computed here and never by the model: an
 * index against the same period a year before, a rate in points against
 * about a month before, a price in percent against about a month before.
 */
export function indicatorChange(series: IndicatorSeries, points: readonly IndicatorPoint[]): IndicatorChange | null {
  if (series.change === "none" || points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted.at(-1)!;
  let base: IndicatorPoint | undefined;
  if (series.change === "annual_percent") {
    const target = `${Number(last.date.slice(0, 4)) - 1}${last.date.slice(4)}`;
    base = sorted.find((point) => point.date === target);
  } else {
    // About a month before: the last value on or before the same day of the previous month.
    const date = new Date(`${last.date}T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 1);
    const target = date.toISOString().slice(0, 10);
    base = sorted.filter((point) => point.date <= target).at(-1);
  }
  if (!base || base.value === 0) return null;
  const against = periodLabel(series, base.date);
  if (series.change === "points") {
    const value = Math.round((last.value - base.value) * 100) / 100;
    return { value, text: `${value > 0 ? "+" : ""}${value.toFixed(2)} puntos`, against };
  }
  const value = Math.round(((last.value / base.value) - 1) * 10_000) / 100;
  return { value, text: `${value > 0 ? "+" : ""}${value.toFixed(2)} %`, against };
}
