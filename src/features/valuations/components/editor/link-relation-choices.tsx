"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Copy, FilePlus2, Link, Link2, Unlink, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Concept } from "@/features/valuations/model";
import { RELATION_LABELS, RELATION_MODES, conceptLinkKind, relationApplies, type RelationMode } from "@/features/valuations/services/link-relations";

/** What changes the links of the section's concepts: one or many at once. Null in a read-only valuation. */
type LinkRelations = {
  /** Whether the calculation (or the carátula's signatures) writes this concept. */
  isCalculated: (concept: Concept) => boolean;
  /** Every concept of the document, read when asked: links reach across sections. */
  documentConcepts: () => Concept[];
  apply: (conceptIds: string[], mode: RelationMode) => void;
};

const LinkRelationsContext = createContext<LinkRelations | null>(null);

export function LinkRelationsProvider({ value, children }: { value: LinkRelations | null; children?: ReactNode }) {
  return <LinkRelationsContext.Provider value={value}>{children}</LinkRelationsContext.Provider>;
}

export const useLinkRelations = () => useContext(LinkRelationsContext);

export const RELATION_ICONS: Record<RelationMode, LucideIcon> = {
  full: Link2,
  value: Link,
  copyConcept: Copy,
  copyValue: FilePlus2,
  unlink: Unlink,
};

/**
 * «Relación»: the same five choices in the popover of every link (to a
 * concept, a signer, the calculation or the header's date; video 9.7,
 * 10:28) and in «Seleccionar conceptos». One that does not apply stays,
 * disabled, with why on hover.
 */
export function LinkRelationChoices({ current, unavailable = {}, readOnly = false, onChoose }: {
  current: RelationMode | null;
  /** Why a choice does not apply here. */
  unavailable?: Partial<Record<RelationMode, string>>;
  readOnly?: boolean;
  /** Absent: every choice disabled (a list that cannot change links). */
  onChoose?: (mode: RelationMode) => void;
}) {
  return (
    <div className="grid gap-1" data-link-relation="">
      <p className="text-xs font-medium text-muted-foreground">Relación</p>
      <div className="flex items-center gap-1">
        {RELATION_MODES.map((mode) => {
          const Icon = RELATION_ICONS[mode];
          const reason = unavailable[mode];
          const label = RELATION_LABELS[mode];
          return (
            // A disabled button shows no title: the span around it does.
            <span key={mode} title={reason ? `${label}: ${reason}` : label}>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={label}
                aria-pressed={current === mode}
                className={cn(current === mode && "bg-muted", current === mode && (mode === "full" ? "text-blue-600" : "text-green-600"))}
                disabled={readOnly || !onChoose || Boolean(reason)}
                data-relation-mode={mode}
                onClick={() => onChoose?.(mode)}
              >
                <Icon />
              </Button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * «Vínculo» of «Seleccionar conceptos» (video 9.7, 09:21: «aquí lo voy a
 * hacer uno por uno»): the choices of «Relación» for every chosen concept
 * that is linked, in one step. A choice that applies to none of them is
 * disabled, saying why.
 */
export function SelectionLinkRelation({ chosenIds }: { chosenIds: string[] }) {
  const relations = useLinkRelations();
  const [open, setOpen] = useState(false);
  const concepts = open && relations ? relations.documentConcepts() : [];
  const unavailable = Object.fromEntries(RELATION_MODES.flatMap((mode) => (
    relationApplies(concepts, chosenIds, mode, relations?.isCalculated) ? [] : [[mode, "No aplica a ningún concepto seleccionado: no tienen un vínculo que cambie así."]]
  ))) as Partial<Record<RelationMode, string>>;
  const linked = concepts.length ? chosenIds.filter((id) => {
    const concept = concepts.find((item) => item.id === id);
    return concept && conceptLinkKind(concept, concepts, relations?.isCalculated) !== "none";
  }).length : 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={!relations || !chosenIds.length}
            title={relations ? "Cambiar el tipo de vínculo de los seleccionados, o desvincularlos, todos a la vez" : "Los vínculos no se pueden cambiar aquí"}
            data-selection-link-relation=""
          >
            <Link2 data-icon="inline-start" />
            Vínculo
          </Button>
        }
      />
      <PopoverContent align="start" className="grid w-72 gap-2 p-3 text-xs">
        <p className="font-medium">Vínculo de los seleccionados</p>
        <p className="text-muted-foreground" data-selection-linked-count="">
          {linked === 1 ? "1 seleccionado está vinculado." : `${linked} seleccionados están vinculados.`} Los que no lo están no cambian.
        </p>
        <LinkRelationChoices
          current={null}
          unavailable={unavailable}
          onChoose={(mode) => {
            relations?.apply(chosenIds, mode);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
