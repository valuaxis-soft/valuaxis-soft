"use client";

import { History } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DraftOffer } from "./model/local-draft";

const when = (at: number) => new Date(at).toLocaleString("es-MX", { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });

/** What was not saved before the page went away, offered: nothing is put back without asking (FAL-36). */
export function LocalDraftNotice({ offer, onDiscard, onRestore }: { offer: DraftOffer | null; onDiscard: () => void; onRestore: () => void }) {
  if (!offer) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-highlight bg-highlight/15 px-3 py-2 text-sm" role="status" data-local-draft="">
      <History className="size-4 shrink-0 text-highlight-strong" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-72">
        <strong>Hay cambios que no se alcanzaron a guardar</strong> ({when(offer.draft.at)}).{" "}
        {offer.savedAfter
          ? "Después se guardó otra vez el avalúo: si los restauras, el documento queda como estaba entonces."
          : "Puedes restaurarlos o descartarlos; mientras no elijas, el avalúo queda como se guardó."}
      </p>
      <span className="flex gap-2">
        <Button type="button" size="sm" onClick={onRestore}>Restaurar cambios</Button>
        <Button type="button" size="sm" variant="outline" onClick={onDiscard}>Descartar</Button>
      </span>
    </div>
  );
}
