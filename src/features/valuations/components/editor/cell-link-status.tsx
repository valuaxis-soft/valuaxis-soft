"use client";

import { useState } from "react";
import { Link, Unlink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { linkedConcept } from "@/features/valuations/services/cell-links";
import { normalizeConceptTitle } from "@/features/valuations/services/concept-title";
import { followedSignerLabel } from "@/features/valuations/services/document-signers";
import { useStructureTransfer } from "../workspace/structure-transfer-context";
import { useDocumentSigners } from "./document-signers-context";

/** What a cell follows, in words: «Solicitante · CARÁTULA». */
function useLinkSource(link: string, open: boolean): string {
  const transfer = useStructureTransfer();
  const { signatures } = useDocumentSigners();
  if (!open) return "";
  const signer = followedSignerLabel({ calculationKey: link }, signatures);
  if (signer) return signer;
  const found = transfer ? linkedConcept(transfer.latestSections(), link) : null;
  if (!found) return "un dato que ya no está en el avalúo (la celda conserva el último texto)";
  return `«${normalizeConceptTitle(found.concept.label) || "Concepto sin título"}» · ${found.sectionTitle}`;
}

/**
 * The link of a cell that follows a datum of the valuation (video 9.12,
 * 08:27): the same green chain as a concept linked by its value, with where
 * the datum is and «Desvincular», which leaves the text as it is.
 */
export function CellLinkStatus({ link, readOnly, onUnlink }: { link: string; readOnly: boolean; onUnlink: () => void }) {
  const [open, setOpen] = useState(false);
  const source = useLinkSource(link, open);
  const title = "Vínculo parcial: la celda muestra el dato vinculado y cambia cuando cambia el original.";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button type="button" size="icon-xs" variant="ghost" title={title} aria-label={title} className="mr-0.5 shrink-0 text-green-600" data-cell-link={link}>
            <Link />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 space-y-2 p-2 text-xs">
        <p className="font-medium">Celda vinculada con</p>
        <p className="text-muted-foreground" data-cell-link-source="">{source}</p>
        <p className="text-[11px] text-muted-foreground">Si escribes en la celda, deja de estar vinculada.</p>
        {readOnly ? null : (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => {
              setOpen(false);
              onUnlink();
            }}
          >
            <Unlink data-icon="inline-start" /> Desvincular
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
