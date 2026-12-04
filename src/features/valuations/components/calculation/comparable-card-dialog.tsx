"use client";

import { ExternalLink, IdCard, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ComparableCardDto } from "@/features/valuations/calculation/comparable-card.service";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { ComparableLocationMap } from "@/features/valuations/comparable-base/components/comparable-location-map";
import { ComparableCardView } from "./comparable-card-view";
import { useExpandableDialog } from "./expandable-dialog";

/** Where the card's map puts the comparable: what the server found (its pin, its number's or its approximate one), else its own coordinates. */
export const cardLocationOf = ({ comparable, location }: ComparableCardDto) => location ?? (
  comparable.latitude !== null && comparable.latitude !== undefined && comparable.longitude !== null && comparable.longitude !== undefined
    ? { latitude: comparable.latitude, longitude: comparable.longitude, approximate: false, address: null } : null);

/** The card of a comparable of the firm's base, read when it opens. */
function ComparableCardDialog({ comparableId, onClose }: { comparableId: string; onClose: () => void }) {
  const [state, setState] = useState<{ card: ComparableCardDto } | { error: string } | null>(null);

  useEffect(() => {
    let active = true;
    api.market.card(comparableId)
      .then((card) => { if (active) setState({ card }); })
      .catch((error: unknown) => { if (active) setState({ error: error instanceof Error ? error.message : "No se pudo cargar la ficha." }); });
    return () => { active = false; };
  }, [comparableId]);

  const expandable = useExpandableDialog();

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      {/* Opened over the search, it covers it: its own button enlarges it, not the one behind (video 9.4, 10:28). */}
      <DialogContent coverParent className={expandable.className("max-h-[90vh] overflow-y-auto sm:max-w-5xl")} data-comparable-card-dialog="">
        {expandable.button}
        <DialogHeader>
          <DialogTitle>Ficha del comparable</DialogTitle>
          <DialogDescription>Revisa que la foto, el precio, las superficies, el contacto y la dirección coincidan con el anuncio.</DialogDescription>
        </DialogHeader>
        {state === null ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Cargando la ficha…</p>
        ) : "error" in state ? (
          <p className="text-sm text-destructive" role="alert">{state.error}</p>
        ) : (
          <ComparableCardView
            card={state.card}
            // V8.2: the card shows where it is, with its pin.
            map={<div className="border-t p-1.5"><ComparableLocationMap comparableId={comparableId} location={cardLocationOf(state.card)} canEdit={false} /></div>}
          />
        )}
        <DialogFooter>
          <a className={cn(buttonVariants({ variant: "outline" }))} href={`/comparables/${comparableId}`} target="_blank" rel="noopener noreferrer">
            <ExternalLink data-icon="inline-start" /> Abrir en otra pestaña
          </a>
          <Button type="button" onClick={onClose}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Ver ficha": opens the card of a comparable. */
export function ComparableCardButton({ comparableId, label, compact }: { comparableId: string; label?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size={compact ? "icon-sm" : "sm"}
        variant={compact ? "ghost" : "outline"}
        aria-label={label ?? "Ver ficha"}
        title={label ?? "Ver ficha"}
        onClick={() => setOpen(true)}
      >
        <IdCard data-icon={compact ? undefined : "inline-start"} />
        {compact ? null : "Ver ficha"}
      </Button>
      {open ? <ComparableCardDialog comparableId={comparableId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
