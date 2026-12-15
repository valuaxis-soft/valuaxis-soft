import { Info } from "lucide-react";

import { RETENTION_MAX_MONTHS } from "@/features/account/standing/account-standing-rules";
import { cn } from "@/lib/utils";

/**
 * What the list of valuations always says about their retention, in the
 * client's own words (audio of 15 Dec 2026; the operator chose them over a
 * wording closer to the Terms). The Terms (14.5) keep a valuation during its
 * validity, at most twelve months from its conclusion: one with a shorter
 * validity is suppressed sooner than this line says. The months are the ones
 * the retention itself uses.
 */
export const RETENTION_NOTICE = `Los avalúos se suprimirán después de ${RETENTION_MAX_MONTHS} meses a partir de su fecha de conclusión, por lo que es importante que siempre mantengas el resguardo de tu información: tu PDF y tu memoria de cálculo.`;

/** One quiet line above the list: it informs, with no button, and it is not closed. */
export function RetentionNotice({ className }: { className?: string }) {
  return (
    <p role="note" data-retention-notice="" className={cn("flex items-start gap-2 text-sm leading-snug text-pretty text-muted-foreground", className)}>
      <Info className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
      <span>{RETENTION_NOTICE}</span>
    </p>
  );
}
