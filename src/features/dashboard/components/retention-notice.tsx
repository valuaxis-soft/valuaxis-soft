import { Info } from "lucide-react";

import { RETENTION_MAX_MONTHS } from "@/features/account/standing/account-standing-rules";
import { cn } from "@/lib/utils";

/**
 * What the list of valuations always says about their retention (asked by the
 * client on 15 Dec 2026). It says what the Terms say (14.5: a valuation is
 * kept during its validity, at most twelve months from its conclusion, and
 * then suppressed) and nothing more; the months are the ones the retention
 * itself uses.
 */
export const RETENTION_NOTICE = `Los avalúos concluidos se conservan durante su vigencia, máximo ${RETENTION_MAX_MONTHS} meses desde su fecha de conclusión; después se suprimen. Descarga y resguarda siempre tu PDF y tu memoria de cálculo.`;

/** One quiet line above the list: it informs, with no button, and it is not closed. */
export function RetentionNotice({ className }: { className?: string }) {
  return (
    <p role="note" data-retention-notice="" className={cn("flex items-start gap-2 text-sm leading-snug text-pretty text-muted-foreground", className)}>
      <Info className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
      <span>{RETENTION_NOTICE}</span>
    </p>
  );
}
