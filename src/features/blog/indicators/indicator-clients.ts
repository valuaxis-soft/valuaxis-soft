/**
 * Reading the official series by API, only from the server, with each
 * source's token (BANXICO_TOKEN, INEGI_TOKEN). Without a token that source is
 * skipped; a failure of one series never stops the others. Tokens never reach
 * a log: a failure is logged by series and status only.
 *
 * Banco de México SIE REST API v1 (https://www.banxico.org.mx/SieAPIRest/service/v1/):
 *   GET /series/{ids, comma-separated}/datos/{yyyy-MM-dd}/{yyyy-MM-dd}, header Bmx-Token.
 *   Answer: { bmx: { series: [{ idSerie, titulo, datos: [{ fecha: "dd/mm/yyyy", dato: "18.2345" | "N/E" }] }] } }.
 *   Limits: 200 queries in 5 minutes, 10,000 a day.
 * INEGI Banco de Indicadores API 2.0 (https://www.inegi.org.mx/servicios/api-indicadores/):
 *   GET /INDICATOR/{id}/es/00/false/BIE-BISE/2.0/{token}?type=json
 *   Answer: { Series: [{ INDICADOR, FREQ, UNIT, LASTUPDATE, OBSERVATIONS: [{ TIME_PERIOD: "2026/10", OBS_VALUE: "141.2" }] }] }.
 */
import { z } from "zod";
import { INDICATOR_SERIES, type IndicatorPoint, type IndicatorSeries } from "./indicator-series";

const BANXICO_URL = "https://www.banxico.org.mx/SieAPIRest/service/v1";
const INEGI_URL = "https://www.inegi.org.mx/app/api/indicadores/desarrolladores/jsonxml";
const TIMEOUT_MS = 20_000;
/** What is kept of each series: a year and a bit of a daily one, two years of a monthly one. */
const HISTORY_DAYS = 400;
const HISTORY_POINTS = 30;

export type SeriesRead = { series: IndicatorSeries; points: IndicatorPoint[]; title?: string };
export type SourcesRead = { read: SeriesRead[]; failed: string[]; skipped: Array<"BANXICO" | "INEGI"> };

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** «02/12/2026» → 2026-12-02; anything else, null. */
export function banxicoDate(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const value = `${match[3]}-${match[2]}-${match[1]}`;
  return Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) ? null : value;
}

/** «18.2345», «1,234.50»; «N/E» (no data) and anything else, null. */
export function sourceNumber(text: unknown): number | null {
  if (typeof text !== "string" || !/^-?[\d,]*\.?\d+$/.test(text.trim())) return null;
  const value = Number(text.trim().replace(/,/g, ""));
  return Number.isFinite(value) ? value : null;
}

const banxicoAnswer = z.object({
  bmx: z.object({
    series: z.array(z.object({
      idSerie: z.string(),
      titulo: z.string().optional(),
      datos: z.array(z.object({ fecha: z.string(), dato: z.string() })).optional(),
    })),
  }),
});

export function parseBanxico(body: unknown, catalogue: readonly IndicatorSeries[]): SeriesRead[] {
  const parsed = banxicoAnswer.safeParse(body);
  if (!parsed.success) return [];
  return parsed.data.bmx.series.flatMap((item) => {
    const series = catalogue.find((candidate) => candidate.source === "BANXICO" && candidate.sourceKey === item.idSerie);
    if (!series) return [];
    const points = (item.datos ?? []).flatMap((datum) => {
      const date = banxicoDate(datum.fecha);
      const value = sourceNumber(datum.dato);
      return date && value !== null ? [{ date, period: datum.fecha, value }] : [];
    });
    return [{ series, points, title: item.titulo }];
  });
}

/** «2026/10» monthly is October; quarterly «2026/03» is the third quarter, from July. */
export function inegiDate(period: string, frequency: IndicatorSeries["frequency"]): string | null {
  const match = /^(\d{4})\/(\d{2})$/.exec(period.trim());
  if (!match) return null;
  const part = Number(match[2]);
  if (frequency === "quarterly") return part >= 1 && part <= 4 ? `${match[1]}-${String((part - 1) * 3 + 1).padStart(2, "0")}-01` : null;
  return part >= 1 && part <= 12 ? `${match[1]}-${match[2]}-01` : null;
}

const inegiAnswer = z.object({
  Series: z.array(z.object({
    INDICADOR: z.string().optional(),
    OBSERVATIONS: z.array(z.object({ TIME_PERIOD: z.string(), OBS_VALUE: z.string().nullable().optional() })).optional(),
  })).min(1),
});

export function parseInegi(body: unknown, series: IndicatorSeries): SeriesRead | null {
  const parsed = inegiAnswer.safeParse(body);
  if (!parsed.success) return null;
  const points = (parsed.data.Series[0].OBSERVATIONS ?? []).flatMap((observation) => {
    const date = inegiDate(observation.TIME_PERIOD, series.frequency);
    const value = sourceNumber(observation.OBS_VALUE);
    return date && value !== null ? [{ date, period: observation.TIME_PERIOD, value }] : [];
  });
  points.sort((a, b) => a.date.localeCompare(b.date));
  return { series, points: points.slice(-HISTORY_POINTS) };
}

async function getJson(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, { headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as unknown;
}

const baseUrl = (value: string | undefined, fallback: string) => (value?.trim() || fallback).replace(/\/+$/, "");

/** Every series of the catalogue whose source has its token. */
export async function readIndicatorSources(options: {
  banxicoToken?: string;
  inegiToken?: string;
  banxicoUrl?: string;
  inegiUrl?: string;
  now?: Date;
}): Promise<SourcesRead> {
  const now = options.now ?? new Date();
  const read: SeriesRead[] = [];
  const failed: string[] = [];
  const skipped: SourcesRead["skipped"] = [];

  const banxico = INDICATOR_SERIES.filter((series) => series.source === "BANXICO");
  if (!options.banxicoToken?.trim()) skipped.push("BANXICO");
  else {
    const start = iso(new Date(now.getTime() - HISTORY_DAYS * 86_400_000));
    const url = `${baseUrl(options.banxicoUrl, BANXICO_URL)}/series/${banxico.map((series) => series.sourceKey).join(",")}/datos/${start}/${iso(now)}`;
    try {
      const found = parseBanxico(await getJson(url, { "Bmx-Token": options.banxicoToken.trim() }), banxico);
      read.push(...found.filter((item) => item.points.length));
      failed.push(...banxico.filter((series) => !found.some((item) => item.series.key === series.key && item.points.length)).map((series) => series.key));
    } catch (error) {
      console.warn(`[BLOG_INDICATORS] Banxico: ${error instanceof Error ? error.message : "failure"}`);
      failed.push(...banxico.map((series) => series.key));
    }
  }

  const inegi = INDICATOR_SERIES.filter((series) => series.source === "INEGI");
  if (!options.inegiToken?.trim()) skipped.push("INEGI");
  else {
    const token = encodeURIComponent(options.inegiToken.trim());
    // One by one: the API takes one indicator per request.
    for (const series of inegi) {
      const url = `${baseUrl(options.inegiUrl, INEGI_URL)}/INDICATOR/${series.sourceKey}/es/00/false/BIE-BISE/2.0/${token}?type=json`;
      try {
        const found = parseInegi(await getJson(url), series);
        if (found?.points.length) read.push(found);
        else failed.push(series.key);
      } catch (error) {
        console.warn(`[BLOG_INDICATORS] INEGI ${series.key}: ${error instanceof Error ? error.message : "failure"}`);
        failed.push(series.key);
      }
    }
  }
  return { read, failed, skipped };
}
