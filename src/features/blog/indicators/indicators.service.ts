/**
 * The official series in our database (devpware_indicadores_economicos,
 * migration 071): refreshed by `pnpm blog:drafts` and by «Generar borradores»,
 * read by the monitor of /blog and by the drafts. Public data only.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/infrastructure/database/prisma-client";
import { readIndicatorSources, type SourcesRead } from "./indicator-clients";
import { INDICATOR_SERIES, indicatorChange, INDICATOR_SOURCES, isStaleIndicator, type IndicatorChange, type IndicatorPoint, type IndicatorSeries } from "./indicator-series";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

export type IndicatorRefresh = Pick<SourcesRead, "failed" | "skipped"> & { series: Array<{ key: string; points: number; last: string | null; title?: string }> };

/**
 * Reads every source that has its token and keeps what it answered; a value
 * the source revised is written again. The variables are read on each call
 * (validated in src/lib/env.ts), so a restart with a new token applies at once.
 */
export async function refreshIndicators(now = new Date()): Promise<IndicatorRefresh> {
  const result = await readIndicatorSources({
    banxicoToken: process.env.BANXICO_TOKEN,
    inegiToken: process.env.INEGI_TOKEN,
    banxicoUrl: process.env.BANXICO_API_BASE_URL,
    inegiUrl: process.env.INEGI_API_BASE_URL,
    now,
  });
  for (const { series, points } of result.read) {
    const rows = points.map((point) => Prisma.sql`(${series.key}, ${series.source}, ${series.sourceKey}, ${day(point.date)}::date, ${point.period}, ${new Prisma.Decimal(point.value)}, ${series.unit}, ${now})`);
    for (let start = 0; start < rows.length; start += 200) {
      await prisma.$executeRaw`
        INSERT INTO "devpware_indicadores_economicos" ("SSerie", "SFuente", "SClaveFuente", "DFechaReferencia", "SPeriodo", "NValor", "SUnidad", "DFechaConsulta")
        VALUES ${Prisma.join(rows.slice(start, start + 200))}
        ON CONFLICT ("SSerie", "DFechaReferencia") DO UPDATE
          SET "NValor" = EXCLUDED."NValor", "SPeriodo" = EXCLUDED."SPeriodo", "SUnidad" = EXCLUDED."SUnidad", "DFechaConsulta" = EXCLUDED."DFechaConsulta"`;
    }
  }
  return {
    failed: result.failed,
    skipped: result.skipped,
    series: result.read.map(({ series, points, title }) => ({ key: series.key, points: points.length, last: points.at(-1)?.period ?? null, title })),
  };
}

export type IndicatorSnapshot = {
  series: IndicatorSeries;
  source: { name: string; url: string };
  last: IndicatorPoint;
  consultedAt: string;
  change: IndicatorChange | null;
  /** The latest values, oldest first: up to 24 for the chart. */
  history: IndicatorPoint[];
};

/** The latest value of each series with data, its change and its recent history. */
export async function readIndicatorSnapshots(now = new Date()): Promise<IndicatorSnapshot[]> {
  const rows = await prisma.indicadorEconomico.findMany({
    where: { SSerie: { in: INDICATOR_SERIES.map((series) => series.key) }, DFechaReferencia: { gte: new Date(Date.now() - 800 * 86_400_000) } },
    orderBy: { DFechaReferencia: "asc" },
    select: { SSerie: true, DFechaReferencia: true, SPeriodo: true, NValor: true, DFechaConsulta: true },
  });
  return INDICATOR_SERIES.flatMap((series) => {
    const own = rows.filter((row) => row.SSerie === series.key);
    if (!own.length) return [];
    const points = own.map((row) => ({ date: row.DFechaReferencia.toISOString().slice(0, 10), period: row.SPeriodo, value: row.NValor.toNumber() }));
    if (isStaleIndicator(series, points.at(-1)!.date, now)) return [];
    const consulted = own.reduce((latest, row) => (row.DFechaConsulta > latest ? row.DFechaConsulta : latest), own[0].DFechaConsulta);
    return [{
      series,
      source: INDICATOR_SOURCES[series.source],
      last: points.at(-1)!,
      consultedAt: consulted.toISOString(),
      change: indicatorChange(series, points),
      history: monthlyHistory(series, points).slice(-24),
    }];
  });
}

/** A daily series shown as its last value of each month: a year reads at a glance. The last value is always there. */
function monthlyHistory(series: IndicatorSeries, points: IndicatorPoint[]) {
  if (series.frequency === "monthly" || series.frequency === "quarterly") return points;
  const byMonth = new Map<string, IndicatorPoint>();
  for (const point of points) byMonth.set(point.date.slice(0, 7), point);
  return [...byMonth.values()];
}

/** The monitor of /blog: never stops the page. */
export async function readIndicatorSnapshotsSafely(): Promise<IndicatorSnapshot[]> {
  try {
    return await readIndicatorSnapshots();
  } catch (error) {
    console.error("[BLOG_INDICATORS]", error);
    return [];
  }
}
