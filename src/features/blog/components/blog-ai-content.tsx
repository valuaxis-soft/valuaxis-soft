import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { BLOG_AI_NOTICE, type BlogAiMeta, type BlogAiSeries } from "../ai-drafts/blog-ai-meta";
import { FIGURES_HEADING, RELEVANCE_HEADING, SOURCES_HEADING } from "../ai-drafts/blog-draft-rules";
import { formatIndicator } from "../indicators/indicator-series";
import { parseBlogMarkdown, type BlogBlock, type BlogInline } from "../blog-markdown";
import { Block, Inline } from "./blog-content";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

const textOf = (parts: readonly BlogInline[]): string => parts.map((part) => (part.type === "text" ? part.text : textOf(part.children))).join("").trim();

type Section = { heading: BlogInline[] | null; blocks: BlogBlock[] };

/** The blocks grouped under their «##» heading. */
function sectionsOf(source: string): Section[] {
  const sections: Section[] = [{ heading: null, blocks: [] }];
  for (const block of parseBlogMarkdown(source)) {
    if (block.type === "heading" && block.level === 2) sections.push({ heading: block.children, blocks: [] });
    else sections.at(-1)!.blocks.push(block);
  }
  return sections.filter((section) => section.heading || section.blocks.length);
}

function Heading({ parts, id }: { parts: readonly BlogInline[]; id?: string }) {
  return <h2 id={id} className="mt-4 font-display text-2xl font-semibold tracking-tight text-balance text-primary sm:text-[1.75rem]"><Inline parts={parts} /></h2>;
}

/** «Principales cifras»: each row of its table as a card; what is not a table stays as written. */
function FigureCards({ blocks }: { blocks: readonly BlogBlock[] }) {
  return blocks.map((block, index) => {
    if (block.type !== "table") return <Block key={index} block={block} />;
    return (
      <ul key={index} className="grid gap-3 sm:grid-cols-2" data-blog-figures="">
        {block.rows.map((row, rowIndex) => (
          <li key={rowIndex} className="grid content-start gap-1 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-border">
            <p className="text-sm font-medium text-muted-foreground"><Inline parts={row[0] ?? []} /></p>
            <p className="font-display text-2xl leading-tight font-semibold text-primary tabular-nums"><Inline parts={row[1] ?? []} /></p>
            {block.head.slice(2).map((_, offset) => (row[offset + 2]?.length ? (
              <p key={offset} className="text-xs text-muted-foreground tabular-nums">
                <span className="sr-only">{textOf(block.head[offset + 2])}: </span>
                <Inline parts={row[offset + 2]} />
              </p>
            ) : null))}
          </li>
        ))}
      </ul>
    );
  });
}

/**
 * The history of a series as a line, drawn here without any library: one
 * series, one axis, its first and last values written and every point with
 * its own tooltip. The table under it says the same for whoever does not see it.
 */
export function SeriesChart({ series, className }: { series: BlogAiSeries; className?: string }) {
  const points = series.points;
  if (points.length < 2) return null;
  const width = 640;
  const height = 200;
  const pad = { top: 16, right: 16, bottom: 28, left: 16 };
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) || 1;
  const x = (index: number) => pad.left + (index / (points.length - 1)) * (width - pad.left - pad.right);
  const y = (value: number) => pad.top + (1 - (value - min) / span) * (height - pad.top - pad.bottom);
  const line = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ");
  const value = (amount: number) => formatIndicator(amount, series.decimals);
  const first = points[0];
  const last = points.at(-1)!;
  return (
    <figure className={cn("grid gap-3 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-border sm:p-5", className)} data-blog-chart="">
      <figcaption className="grid gap-0.5">
        <span className="font-semibold text-primary">{series.label}</span>
        <span className="text-sm text-muted-foreground tabular-nums">De {first.period} a {last.period}, en {series.unit}. Fuente: {series.source}.</span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full overflow-visible text-brand" role="img" aria-label={`${series.label}: de ${value(first.value)} en ${first.period} a ${value(last.value)} en ${last.period}.`}>
        <line x1={pad.left} x2={width - pad.right} y1={height - pad.bottom} y2={height - pad.bottom} className="stroke-border" strokeWidth="1" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((point, index) => (
          <g key={point.date}>
            {/* A target wider than the mark, with the value of its point. */}
            <circle cx={x(index)} cy={y(point.value)} r="10" fill="transparent"><title>{`${point.period}: ${value(point.value)}`}</title></circle>
            {index === points.length - 1 ? <circle cx={x(index)} cy={y(point.value)} r="4" fill="currentColor" className="stroke-card" strokeWidth="2" /> : null}
          </g>
        ))}
        <text x={pad.left} y={height - 8} className="fill-muted-foreground text-[11px] tabular-nums">{first.period}</text>
        <text x={width - pad.right} y={height - 8} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">{last.period}</text>
        <text x={x(points.length - 1) - 8} y={Math.max(12, y(last.value) - 10)} textAnchor="end" className="fill-foreground text-[13px] font-semibold tabular-nums">{value(last.value)}</text>
      </svg>
      <details className="text-sm">
        <summary className="inline-flex min-h-9 cursor-pointer items-center text-brand"><DisclosureChevron className="mr-1.5" />Ver los datos</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead><tr><th scope="col" className="py-1 font-medium">Periodo</th><th scope="col" className="py-1 text-right font-medium">Valor</th></tr></thead>
          <tbody>{points.map((point) => <tr key={point.date} className="border-t"><td className="py-1">{point.period}</td><td className="py-1 text-right">{value(point.value)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

/**
 * The text of a post drafted with AI, in its fixed format: the figures as
 * cards, the chart of its series, «Relevancia para la valuación» in a box and
 * the sources numbered. A post written by hand is drawn by BlogContent, as always.
 */
export function BlogAiContent({ source, ai }: { source: string; ai: BlogAiMeta }) {
  const sections = sectionsOf(source);
  return (
    <div data-blog-content="" className="grid grid-cols-[minmax(0,1fr)] gap-5 text-[1.0625rem] leading-[1.7] text-pretty">
      {sections.map((section, index) => {
        const title = section.heading ? textOf(section.heading) : "";
        if (title === FIGURES_HEADING) {
          return (
            <section key={index} aria-labelledby="principales-cifras" className="grid gap-4">
              <Heading parts={section.heading!} id="principales-cifras" />
              <FigureCards blocks={section.blocks} />
              {ai.series.slice(0, 2).map((series) => <SeriesChart key={series.key} series={series} />)}
            </section>
          );
        }
        if (title === RELEVANCE_HEADING) {
          return (
            <section key={index} aria-labelledby="relevancia" data-blog-relevance="" className="grid gap-3 rounded-2xl border-l-4 border-brand bg-accent/60 p-5 sm:p-6">
              <h2 id="relevancia" className="font-display text-xl font-semibold text-primary sm:text-2xl"><Inline parts={section.heading!} /></h2>
              {section.blocks.map((block, blockIndex) => <Block key={blockIndex} block={block} />)}
            </section>
          );
        }
        if (title === SOURCES_HEADING) {
          return (
            <section key={index} aria-labelledby="fuentes" data-blog-sources="" className="grid gap-3 rounded-2xl bg-muted/70 p-5 text-sm leading-relaxed">
              <h2 id="fuentes" className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">{title}</h2>
              {section.blocks.map((block, blockIndex) => <Block key={blockIndex} block={block} />)}
            </section>
          );
        }
        return (
          <section key={index} className="grid grid-cols-[minmax(0,1fr)] gap-5">
            {section.heading ? <Heading parts={section.heading} /> : null}
            {section.blocks.map((block, blockIndex) => <Block key={blockIndex} block={block} />)}
          </section>
        );
      })}
      {ai.notice ? (
        <p data-blog-ai-notice="" className="flex gap-2 rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          {BLOG_AI_NOTICE}
        </p>
      ) : null}
    </div>
  );
}
