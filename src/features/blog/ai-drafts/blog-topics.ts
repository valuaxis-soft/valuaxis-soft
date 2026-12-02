/**
 * The topics of a batch of drafts and the numbered material of each one:
 * the weekly monitor of the official series, and each recent publication
 * found. Pure: the service and the tests share it.
 */
import { formatIndicator, periodLabel } from "../indicators/indicator-series";
import type { IndicatorSnapshot } from "../indicators/indicators.service";
import type { BlogAiSeries } from "./blog-ai-meta";
import { addressKey, type DraftSource, type DraftTopic } from "./blog-draft-rules";
import type { Finding } from "./blog-findings";

/** ISO week of a date: «2026-W49». One monitor of the indicators a week. */
export function isoWeek(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((day.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** The lines the model reads of one series: its last value, the change computed here and its recent values. */
function seriesText(snapshot: IndicatorSnapshot) {
  const { series, last, change } = snapshot;
  const value = (amount: number) => formatIndicator(amount, series.decimals);
  return [
    `Serie: ${series.label} (clave ${series.sourceKey}), en ${series.unit}.`,
    `Último dato: ${value(last.value)} ${series.unit}, de ${periodLabel(series, last.date)}.`,
    ...(change ? [`Variación calculada por Valuaxis Soft con los datos de la fuente: ${change.text} frente a ${change.against}.`] : []),
    `Valores recientes: ${snapshot.history.slice(-7).map((point) => `${periodLabel(series, point.date)}: ${value(point.value)}`).join("; ")}.`,
  ].join("\n");
}

/** The series a post can chart: those with enough history. */
export const chartSeries = (snapshots: readonly IndicatorSnapshot[], keys?: readonly string[]): BlogAiSeries[] =>
  snapshots
    .filter((snapshot) => snapshot.history.length >= 3 && (!keys || keys.includes(snapshot.series.key)))
    .slice(0, 3)
    .map((snapshot) => ({
      key: snapshot.series.key,
      label: snapshot.series.label,
      unit: snapshot.series.unit,
      source: snapshot.source.name,
      decimals: snapshot.series.decimals,
      points: snapshot.history.slice(-24).map((point) => ({ date: point.date, period: periodLabel(snapshot.series, point.date), value: point.value })),
    }));

/** One source per series, numbered from `first`. */
export function indicatorSources(snapshots: readonly IndicatorSnapshot[], first = 1): DraftSource[] {
  return snapshots.map((snapshot, index) => ({
    n: first + index,
    kind: "indicador",
    title: snapshot.series.label,
    publisher: snapshot.source.name,
    url: snapshot.source.url,
    publishedOn: null,
    period: periodLabel(snapshot.series, snapshot.last.date),
    consultedOn: snapshot.consultedAt.slice(0, 10),
    text: seriesText(snapshot),
  }));
}

/** The monitor of the week: every series with data. */
export function indicatorsTopic(snapshots: readonly IndicatorSnapshot[], now: Date): DraftTopic | null {
  if (!snapshots.length) return null;
  return {
    key: `indicadores:${isoWeek(now)}`,
    label: "Monitor semanal de indicadores para valuadores: tipo de cambio, tasas, UDI, inflación y actividad económica con sus datos más recientes",
    kind: "indicadores",
    category: "ECONOMIA",
    sources: indicatorSources(snapshots),
    series: chartSeries(snapshots, ["BANXICO_FIX", "INEGI_INPC", "BANXICO_TIIE28"]),
  };
}

/** A recent publication, with what explains it and the official series as context. */
export function findingTopic(finding: Finding, snapshots: readonly IndicatorSnapshot[], now: Date): DraftTopic {
  const figures = finding.figures.map((figure) => `- ${figure.label}: ${figure.value} (${figure.period})`);
  const main: DraftSource = {
    n: 1,
    kind: finding.kind,
    title: finding.title,
    publisher: finding.kind === "dof" ? "Diario Oficial de la Federación" : finding.publisher,
    url: finding.url,
    publishedOn: finding.publishedOn,
    period: finding.period.trim() || null,
    consultedOn: now.toISOString().slice(0, 10),
    verified: finding.kind === "dof" ? undefined : finding.verified,
    text: [`Resumen de la publicación: ${finding.summary}`, ...(figures.length ? ["Cifras publicadas:", ...figures] : [])].join("\n"),
  };
  const related: DraftSource[] = finding.related.map((item, index) => ({
    n: 2 + index,
    kind: "web",
    title: item.title,
    publisher: item.publisher,
    url: item.url,
    publishedOn: null,
    period: null,
    consultedOn: main.consultedOn,
    text: [`Publicación relacionada: ${item.title}.`, item.summary.trim() ? `Resumen de la publicación: ${item.summary.trim()}` : ""].filter(Boolean).join("\n"),
  }));
  return {
    key: finding.kind === "dof" && finding.dofCode ? `dof:${finding.dofCode}` : `web:${addressKey(finding.url)}`,
    label: finding.title,
    kind: finding.kind === "dof" ? "dof" : "web",
    category: finding.kind === "dof" ? "DOF" : finding.category,
    sources: [main, ...related, ...indicatorSources(snapshots, 2 + related.length)],
    series: [],
  };
}
