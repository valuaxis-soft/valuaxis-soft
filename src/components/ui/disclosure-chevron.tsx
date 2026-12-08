import { ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The arrow of everything that folds (docs/DISENO.md, video 10.1: «que esté
 * la flechita»): first in the header, at the left of its title, pointing
 * right while folded and down while open. Inside a `<summary>` it follows its
 * `<details>` by CSS; on a button, `open` says (the button carries
 * `aria-expanded`). The turn is CSS only and stays still with reduced motion.
 */
export function DisclosureChevron({ open, className }: { open?: boolean; className?: string }) {
  return (
    <ChevronRight
      aria-hidden="true"
      data-disclosure-chevron=""
      data-open={open === undefined ? undefined : String(open)}
      className={cn("size-4 shrink-0 text-brand", className)}
    />
  );
}
