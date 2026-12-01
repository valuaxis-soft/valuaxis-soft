import { STATUS_COLOR_CLASSES } from "@/features/dashboard/valuation-status";
import type { StatusView } from "@/features/firm/valuation-statuses";
import { cn } from "@/lib/utils";

/** The status of a valuation as the firm shows it: a colored dot plus its name, on a tint of the same color. */
export function ValuationStatusBadge({ view, className }: { view: StatusView; className?: string }) {
  const color = STATUS_COLOR_CLASSES[view.color];
  return (
    <span
      data-slot="badge"
      data-status={view.key}
      className={cn(
        "inline-flex h-6 w-fit max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        color.soft,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", color.dot)} />
      <span className="truncate">{view.label}</span>
    </span>
  );
}
