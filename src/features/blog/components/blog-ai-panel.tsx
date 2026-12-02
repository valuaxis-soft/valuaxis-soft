import { CircleAlert, CircleCheck, ExternalLink } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { BLOG_AI_NOTICE, type BlogAiMeta } from "../ai-drafts/blog-ai-meta";
import { longDate } from "../ai-drafts/blog-draft-rules";
import { formatBlogDateTime } from "../blog-rules";
import { formatIndicator } from "../indicators/indicator-series";
import { AiDraftBadge } from "./blog-ai-drafts-button";

/**
 * What the publisher needs to review an AI draft: when and with what it was
 * written, each source with its link and dates (and whether its figures were
 * seen on its page), the series it used, and the reader's notice.
 */
export function BlogAiPanel({ ai, notice, onNoticeChange }: { ai: BlogAiMeta; notice: boolean; onNoticeChange: (value: boolean) => void }) {
  return (
    <section aria-label="Redactado con IA" data-blog-ai-panel="" className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border border-brand/30 bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-primary">Redactado con IA</h2>
        <AiDraftBadge />
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">El {formatBlogDateTime(ai.generatedAt)}, con {ai.model || "el modelo de redacción"}. Léelo completo y revisa cada cifra contra su fuente antes de publicarlo: el sistema comprobó que cada cifra esté en el material consultado, no que la fuente diga lo mismo hoy.</p>
      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Fuentes ({ai.sources.length})</h3>
        <ol className="grid gap-2 text-sm">
          {ai.sources.map((source) => (
            <li key={source.n} className="grid gap-0.5 rounded-lg bg-muted/60 px-3 py-2">
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 font-medium break-words text-brand underline-offset-2 hover:underline">
                [{source.n}] {source.title}
                <ExternalLink className="mt-1 size-3 shrink-0" aria-hidden="true" />
                <span className="sr-only">(se abre en otra pestaña)</span>
              </a>
              <span className="text-xs text-muted-foreground">{source.publisher}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {source.publishedOn ? `Publicado el ${longDate(source.publishedOn)} · ` : ""}
                {source.period ? `Datos de ${source.period} · ` : ""}
                Consultado el {longDate(source.consultedOn)}
              </span>
              {source.kind === "web" && source.verified !== undefined ? (
                source.verified ? (
                  <span className="flex items-center gap-1 text-xs text-success-strong"><CircleCheck className="size-3.5" aria-hidden="true" />Sus cifras se vieron en la página.</span>
                ) : (
                  <span className="flex items-center gap-1 text-xs text-highlight-strong"><CircleAlert className="size-3.5" aria-hidden="true" />Nadie abrió su página: confirma sus cifras.</span>
                )
              ) : null}
            </li>
          ))}
        </ol>
      </div>
      {ai.series.length ? (
        <div className="grid gap-1 text-sm">
          <h3 className="font-medium">Series de la gráfica</h3>
          <ul className="grid gap-0.5 text-muted-foreground tabular-nums">
            {ai.series.map((series) => {
              const last = series.points.at(-1);
              return <li key={series.key}>{series.label}: {last ? `${formatIndicator(last.value, series.decimals)} (${last.period})` : "sin datos"}</li>;
            })}
          </ul>
        </div>
      ) : null}
      <label className="flex items-start gap-2 text-sm">
        <Checkbox checked={notice} onCheckedChange={(checked) => onNoticeChange(checked === true)} className="mt-0.5" />
        <span>
          Mostrar al lector la leyenda de IA
          <span className="mt-1 block text-xs text-muted-foreground">«{BLOG_AI_NOTICE}»</span>
        </span>
      </label>
    </section>
  );
}
