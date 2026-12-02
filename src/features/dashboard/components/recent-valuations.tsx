import Link from "next/link";
import { ArrowRight, Clock, FileText, Lock } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { timeAgo } from "@/features/dashboard/attention";
import { EmptyState } from "@/features/dashboard/components/empty-state";
import { ValuationStatusBadge } from "@/features/dashboard/components/valuation-status-badge";
import { NEW_VALUATION_HREF } from "@/features/dashboard/navigation";
import type { StatusView } from "@/features/firm/valuation-statuses";
import { cn } from "@/lib/utils";

type ValuationItem = {
  id: string;
  folio: string;
  name: string;
  detail: string;
  propertyKindName: string;
  status: StatusView;
  inside: string | null;
  updatedAt: Date;
};

/** Who is inside it now: only one person edits it at a time (features/edit-lock). */
export function InsideNote({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1 text-xs font-medium text-highlight-strong", className)} title={`${name} está dentro de este avalúo`} data-valuation-inside="">
      <Lock className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{name} está dentro</span>
    </span>
  );
}

/**
 * "Continúa donde te quedaste": the open valuations moved most recently, the
 * last one on top. Each goes by the name the firm chose, the rest under it.
 */
export function RecentValuations({
  valuations,
  now = new Date(0),
  canCreate = false,
}: {
  valuations: ValuationItem[];
  /** The moment the dates are worded against ("hace 2 días"). */
  now?: Date;
  canCreate?: boolean;
}) {
  const [last, ...rest] = valuations;
  return (
    <section aria-labelledby="recientes-title" className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <div className="flex items-center justify-between gap-4 px-5 pt-5 sm:px-6">
        <div>
          <h2 id="recientes-title" className="text-lg font-semibold">
            Continúa donde te quedaste
          </h2>
          <p className="text-sm text-muted-foreground">Los avalúos que estás trabajando, del más reciente al más antiguo.</p>
        </div>
        <Link href="/avaluos" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-11 shrink-0 gap-1.5 px-3 sm:h-8")}>
          Ver todos
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      {!last ? (
        <div className="p-2 sm:p-3">
          <EmptyState
            compact
            illustration="valuations"
            title="Aún no hay avalúos en curso"
            description={canCreate ? "Crea uno y aquí lo tendrás a la mano para seguirle." : "Cuando tu despacho cree avalúos, aquí verás los más recientes."}
            action={
              canCreate ? (
                <Link href={NEW_VALUATION_HREF} className={cn(buttonVariants(), "h-11 px-4 sm:h-9")}>
                  Crear un avalúo
                </Link>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="p-2 sm:p-3">
          <Link
            href={`/workspace?id=${last.id}`}
            className="group grid gap-4 rounded-xl border border-brand/25 bg-brand/5 p-4 transition-colors duration-150 outline-none hover:border-brand/50 hover:bg-brand/10 focus-visible:ring-3 focus-visible:ring-ring/50 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5"
            data-last-valuation={last.folio}
          >
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <ValuationStatusBadge view={last.status} />
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" aria-hidden="true" />
                  <time dateTime={last.updatedAt.toISOString()}>{timeAgo(last.updatedAt, now)}</time>
                </span>
                {last.inside ? <InsideNote name={last.inside} /> : null}
              </span>
              <span className="mt-2 block text-xl leading-snug font-semibold text-balance text-foreground [overflow-wrap:anywhere]" data-valuation-name="">{last.name}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{[last.detail, last.propertyKindName].filter(Boolean).join(" · ")}</span>
            </span>
            <span aria-hidden="true" className={cn(buttonVariants(), "pointer-events-none h-11 gap-2 px-5 max-sm:w-full sm:h-10")}>
              Continuar
              <ArrowRight className="size-4 transition-transform duration-150 motion-safe:group-hover:translate-x-0.5" />
            </span>
          </Link>
          {rest.length ? (
            <ul className="mt-2 grid grid-cols-[minmax(0,1fr)]">
              {rest.map((valuation) => (
                <li key={valuation.id}>
                  <Link
                    href={`/workspace?id=${valuation.id}`}
                    className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors duration-150 outline-none hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/50 sm:gap-4"
                  >
                    <span className="hidden size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:flex">
                      <FileText className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold" title={valuation.name} data-valuation-name="">{valuation.name}</span>
                      <span className="block truncate text-xs text-muted-foreground" title={valuation.detail}>{valuation.detail || valuation.folio}</span>
                      {valuation.inside ? <InsideNote name={valuation.inside} /> : null}
                      <span className="mt-1 flex items-center gap-2 sm:hidden"><ValuationStatusBadge view={valuation.status} /></span>
                    </span>
                    <ValuationStatusBadge view={valuation.status} className="hidden max-w-40 sm:inline-flex" />
                    <time dateTime={valuation.updatedAt.toISOString()} className="hidden w-24 shrink-0 text-right text-xs text-muted-foreground sm:block">
                      {timeAgo(valuation.updatedAt, now)}
                    </time>
                    <ArrowRight
                      className="size-4 shrink-0 text-muted-foreground/60 transition-[transform,color] duration-150 group-hover:text-foreground motion-safe:group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </section>
  );
}
