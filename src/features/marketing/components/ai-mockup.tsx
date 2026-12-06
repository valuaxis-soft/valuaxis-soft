import type { CSSProperties } from "react";
import { Photo } from "@/components/brand/photo";
import { cn } from "@/lib/utils";
import { ArrowRight, Check, ClipboardPaste } from "lucide-react";
import { exampleProposal, listingSegments } from "../ai-example";

const STEP_MS = 420;

/** Delay variables for one fragment (or field) read in position `read`. */
const reading = (read: number, offset = 0): CSSProperties =>
  ({ ["--vx-base" as string]: `${400 + offset}ms`, ["--vx-i" as string]: read, ["--vx-stagger" as string]: `${STEP_MS}ms` }) as CSSProperties;

const markClass = "vx-seq-mark rounded bg-highlight/25 px-0.5 text-foreground";

/**
 * "Pegar anuncio": an invented listing and every datum the AI reading takes
 * from it (`ai-example.ts`), each with its literal source. On entry each
 * fragment is highlighted in reading order and its field fills in; the field
 * gets its check with its last fragment.
 */
export function AiMockup() {
  const { fields } = exampleProposal();
  const segments = listingSegments(fields.flatMap((field) => field.fragments));
  /** Reading place of each fragment. */
  const order = new Map(segments.flatMap((segment) => (segment.read === null ? [] : [[segment.text, segment.read] as const])));
  const reads = (fragments: string[]) => fragments.map((fragment) => order.get(fragment) ?? 0);

  return (
    <div
      role="img"
      aria-label={`Maqueta de la extracción con IA: un anuncio pegado y los ${fields.length} datos que la IA propone de él, cada uno con el fragmento del anuncio de donde se leyó.`}
      className="grid gap-4 md:grid-cols-[1fr_auto_1.25fr] md:items-center"
    >
      <div className="overflow-hidden rounded-2xl bg-card text-card-foreground shadow-soft ring-1 ring-border">
        <Photo
          src="/marketing/anuncio-casas.webp"
          width={880}
          height={495}
          sizes="(min-width: 1152px) 460px, (min-width: 768px) 42vw, 100vw"
          className="aspect-[16/9] w-full object-cover"
        />
        <div className="p-5">
          <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <ClipboardPaste className="size-4" aria-hidden="true" />
            Anuncio pegado
          </p>
          <p className="mt-3 text-sm leading-relaxed">
            {segments.map((segment, index) =>
              segment.read === null ? (
                segment.text
              ) : (
                <mark key={index} className={markClass} style={reading(segment.read)}>
                  {segment.text}
                </mark>
              ),
            )}
          </p>
        </div>
      </div>

      <ArrowRight className="vx-seq-pop mx-auto size-6 rotate-90 text-brand md:rotate-0" aria-hidden="true" style={reading(0, -250)} />

      <div className="rounded-2xl bg-card p-5 text-card-foreground shadow-lift ring-1 ring-border">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs font-semibold text-muted-foreground">
          <span>Datos propuestos · revisa antes de usar</span>
          <span className="font-normal tabular-nums">{fields.length} datos leídos</span>
        </p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {fields.map((field) => {
            const read = reads(field.fragments);
            return (
              <li
                key={field.label}
                className={cn("grid grid-cols-[1fr_auto] items-center gap-x-3 rounded-lg bg-muted/70 px-3 py-2", field.wide && "sm:col-span-2")}
              >
                <span className="text-xs text-muted-foreground">{field.label}</span>
                <span
                  className="vx-seq-pop row-span-3 flex size-5 items-center justify-center rounded-full bg-success text-success-foreground"
                  style={reading(Math.max(...read), 420)}
                >
                  <Check className="size-3" aria-hidden="true" />
                </span>
                <span className="vx-seq-fade text-sm font-semibold tabular-nums" style={reading(Math.min(...read), 220)}>
                  {field.value}
                </span>
                <span className="vx-seq-fade text-[11px] text-muted-foreground" style={reading(Math.min(...read), 220)}>
                  {field.fragments.map((fragment) => `«${fragment}»`).join(" · ")}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
