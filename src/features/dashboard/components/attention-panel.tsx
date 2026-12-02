import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, ChevronDown, CircleCheckBig, Hourglass, MapPinOff } from "lucide-react";
import { ATTENTION_LABEL, STALE_DRAFT_DAYS, type AttentionItem, type AttentionReason } from "@/features/dashboard/attention";
import { EmptyState } from "@/features/dashboard/components/empty-state";
import { cn } from "@/lib/utils";

const REASON_STYLE: Record<AttentionReason, { icon: LucideIcon; className: string }> = {
  "to-conclude": { icon: CircleCheckBig, className: "bg-primary/10 text-foreground ring-primary/30 [&_svg]:text-primary" },
  "no-comparables": { icon: MapPinOff, className: "bg-highlight/15 text-foreground ring-highlight/45 [&_svg]:text-highlight-strong" },
  "stale-draft": { icon: Hourglass, className: "bg-muted text-foreground ring-border [&_svg]:text-muted-foreground" },
};

function reasonDetail(item: AttentionItem) {
  if (item.reasons.includes("to-conclude")) return "Está en revisión: cuando lo apruebes, concluye para entregarlo.";
  if (item.reasons.includes("stale-draft")) return `Sin cambios desde hace ${item.idleDays} días.`;
  return "Todavía no tiene comparables capturados.";
}

/** "Requiere tu atención": open valuations waiting for something, folded under what is being worked on. It only points them out. */
export function AttentionPanel({ items }: { items: AttentionItem[] }) {
  const summary = (Object.keys(ATTENTION_LABEL) as AttentionReason[])
    .map((reason) => ({ reason, count: items.filter((item) => item.reasons.includes(reason)).length }))
    .filter((entry) => entry.count > 0);
  return (
    <details className="group/attention rounded-2xl border border-border bg-card [&_summary::-webkit-details-marker]:hidden" data-attention="">
      <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-5 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-6">
        <h2 className="text-base font-semibold">Requiere tu atención</h2>
        <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {summary.length ? summary.map(({ reason, count }) => <ReasonChip key={reason} reason={reason} count={count} />) : <span className="text-sm text-muted-foreground">Todo en orden</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open/attention:rotate-180" aria-hidden="true" />
      </summary>
      <div className="border-t border-border p-2 sm:p-3">
        {items.length === 0 ? (
          <EmptyState compact illustration="all-clear" title="Todo en orden" description="Ningún avalúo abierto está esperando algo de ti." />
        ) : (
          <>
            <p className="px-3 pt-1 pb-2 text-xs text-muted-foreground">En revisión por concluir, sin comparables o sin movimiento en {STALE_DRAFT_DAYS} días. Es solo un aviso.</p>
            <ul className="grid grid-cols-[minmax(0,1fr)]">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/workspace?id=${item.id}`}
                    className="group flex items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-150 outline-none hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold" title={item.name}>{item.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[item.detail, reasonDetail(item)].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="hidden gap-1.5 sm:flex">{item.reasons.map((reason) => <ReasonChip key={reason} reason={reason} />)}</span>
                    <ArrowRight
                      className="size-4 shrink-0 text-muted-foreground/60 transition-[transform,color] duration-150 group-hover:text-foreground motion-safe:group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}

function ReasonChip({ reason, count }: { reason: AttentionReason; count?: number }) {
  const style = REASON_STYLE[reason];
  const Icon = style.icon;
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap ring-1 ring-inset [&_svg]:size-3.5", style.className)}>
      <Icon aria-hidden="true" />
      {count === undefined ? null : <span className="tabular-nums">{count}</span>}
      {ATTENTION_LABEL[reason]}
    </span>
  );
}
