"use client";

import { ClipboardPaste, ImageIcon, Info, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { AI_RESULT_REVIEW_NOTICE, IMAGE_RIGHTS_NOTICE, PASTE_LISTING_NOTICE, THIRD_PARTY_DATA_NOTICE } from "@/features/valuations/legal-notices";

/**
 * One quiet line of the lawyer's notices (legal-notices.ts), beside what it
 * speaks of: it informs and never blocks, asks or hides anything.
 */
function NoticeLine({ icon, kind, children, className, id }: { icon: ReactNode; kind: string; children: ReactNode; className?: string; id?: string }) {
  return (
    <p id={id} className={cn("flex items-start gap-1.5 text-xs leading-snug text-muted-foreground", className)} data-legal-notice={kind}>
      <span className="mt-0.5 shrink-0 [&>svg]:size-3.5" aria-hidden>{icon}</span>
      <span>{children}</span>
    </p>
  );
}

/** Matrix 1.4: once where the appraiser captures third parties' data (carátula, Datos, comparables). */
export function ThirdPartyDataNotice({ className }: { className?: string }) {
  return <NoticeLine icon={<ShieldCheck />} kind="third-party-data" className={className}>{THIRD_PARTY_DATA_NOTICE}</NoticeLine>;
}

/** Matrix 1.5: next to every result an AI function proposes («Pegar anuncio», «Buscar con IA»). */
export function AiResultReviewNotice({ className }: { className?: string }) {
  return (
    <NoticeLine icon={<Info />} kind="ai-review" className={cn("font-medium text-foreground", className)}>
      {AI_RESULT_REVIEW_NOTICE}
    </NoticeLine>
  );
}

/** Matrix 1.5: fixed, beside the box of «Pegar anuncio»; no dialog asks to confirm it. */
export function PasteListingNotice({ className, id }: { className?: string; id?: string }) {
  return <NoticeLine id={id} icon={<ClipboardPaste />} kind="paste-listing" className={className}>{PASTE_LISTING_NOTICE}</NoticeLine>;
}

/** Fixed, beside every button that uploads images (Terms 7.1: every image the user uploads); no dialog per image, never printed. */
export function ImageRightsNotice({ className }: { className?: string }) {
  return <NoticeLine icon={<ImageIcon />} kind="image-rights" className={cn("print:hidden", className)}>{IMAGE_RIGHTS_NOTICE}</NoticeLine>;
}
