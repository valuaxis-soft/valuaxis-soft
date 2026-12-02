import { ArrowDownRight, ArrowRight, ArrowUpRight, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBlogDate } from "../blog-rules";
import { formatIndicator, periodLabel } from "../indicators/indicator-series";
import type { IndicatorSnapshot } from "../indicators/indicators.service";

/**
 * «Monitor económico»: the latest value of each official series, with the
 * period it refers to, its change, its source and when it was read. The
 * change is computed in code (indicatorChange), never by the model. Nothing
 * here recommends anything: it shows the data and where it comes from.
 */
export function EconomicMonitor({ snapshots, className }: { snapshots: readonly IndicatorSnapshot[]; className?: string }) {
  if (!snapshots.length) return null;
  const consulted = snapshots.reduce((latest, snapshot) => (snapshot.consultedAt > latest ? snapshot.consultedAt : latest), snapshots[0].consultedAt);
  const sources = [...new Map(snapshots.map((snapshot) => [snapshot.source.url, snapshot.source])).values()];
  return (
    <section aria-labelledby="monitor-economico" data-economic-monitor="" className={cn("grid gap-4 rounded-2xl bg-ink p-5 text-ink-foreground sm:p-6", className)}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="grid gap-1">
          <p className="text-xs font-semibold tracking-[0.14em] text-brand-sky uppercase">Datos oficiales</p>
          <h2 id="monitor-economico" className="font-display text-2xl font-semibold">Monitor económico</h2>
        </div>
        <p className="text-sm text-ink-foreground/75 tabular-nums">Consultado el {formatBlogDate(consulted)}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {snapshots.map(({ series, last, change }) => {
          const Arrow = !change || change.value === 0 ? ArrowRight : change.value > 0 ? ArrowUpRight : ArrowDownRight;
          return (
            <li key={series.key} className="grid content-start gap-1 rounded-xl bg-ink-foreground/[0.06] p-4 ring-1 ring-ink-foreground/10">
              <p className="text-sm text-ink-foreground/80">{series.shortLabel}</p>
              <p className="font-display text-2xl leading-tight font-semibold tabular-nums">{formatIndicator(last.value, series.decimals)}</p>
              <p className="text-xs text-ink-foreground/70">{series.unit} · {periodLabel(series, last.date)}</p>
              {change ? (
                <p className="flex items-center gap-1 text-xs text-ink-foreground/85 tabular-nums">
                  <Arrow className="size-3.5 shrink-0" aria-hidden="true" />
                  {change.text} <span className="text-ink-foreground/65">vs. {change.against}</span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-foreground/70">
        <span>Fuentes:</span>
        {sources.map((source) => (
          <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-6 items-center gap-1 underline underline-offset-2 hover:text-ink-foreground">
            {source.name}
            <ExternalLink className="size-3" aria-hidden="true" />
            <span className="sr-only">(se abre en otra pestaña)</span>
          </a>
        ))}
        <span>Las variaciones las calcula Valuaxis Soft con los datos de cada fuente.</span>
      </p>
    </section>
  );
}
