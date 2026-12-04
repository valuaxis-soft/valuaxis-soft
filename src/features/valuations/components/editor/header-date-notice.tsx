"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Link, Link2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Concept } from "@/features/valuations/model";
import { formatDateValue } from "@/features/valuations/services/concept-value-format";
import { HEADER_DATE_LABELS, headerDateMismatch, type HeaderDates } from "@/features/valuations/services/header-dates";
import { unavailableRelations } from "@/features/valuations/services/link-relations";
import { LinkRelationChoices, useLinkRelations } from "./link-relation-choices";

/** The dates of the page header, for the dates of the body to compare with; null where there is no header (a template). */
const HeaderDatesContext = createContext<HeaderDates | null>(null);

export function HeaderDatesProvider({ dates, children }: { dates: HeaderDates | null; children?: ReactNode }) {
  return <HeaderDatesContext value={dates}>{children}</HeaderDatesContext>;
}

export const useHeaderDates = () => useContext(HeaderDatesContext);

/**
 * Under a date of the body named like a date of the header («Fecha del
 * avalúo», «Fecha», «Vigencia»): a notice when it says another day, with
 * «Vincular» to take the header's and follow it. Once linked it says
 * nothing here: the icon by the value does. It never refuses the date typed.
 */
export function HeaderDateNotice({ concept, readOnly, onPatch }: {
  concept: Pick<Concept, "label" | "value" | "type" | "headerDate">;
  readOnly: boolean;
  onPatch: (patch: Partial<Concept>) => void;
}) {
  const dates = useHeaderDates();
  if (!dates || concept.type !== "date") return null;
  // Linked, it shows the chain icon every linked concept shows (HeaderDateLinkIcon), never a line of text (video 9.7, 10:15).
  if (concept.headerDate) return null;
  const mismatch = headerDateMismatch(concept, dates);
  if (!mismatch) return null;
  return (
    <p role="status" className="flex flex-wrap items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] leading-snug text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" data-header-date-mismatch={mismatch.kind}>
      Es distinta de {HEADER_DATE_LABELS[mismatch.kind]} del encabezado ({formatDateValue(mismatch.header, "short")}).
      {!readOnly ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="h-5 px-1.5 text-[11px]"
          title="Toma la fecha del encabezado y la sigue cuando cambie."
          onClick={() => onPatch({ value: mismatch.header, headerDate: mismatch.kind })}
        >
          <Link2 data-icon="inline-start" /> Vincular
        </Button>
      ) : null}
    </p>
  );
}

/**
 * A date of the body linked to the header's (video 9.7, 10:15: «que
 * aparezcan siempre el mismo ícono»): the chain of every linked concept,
 * green as the data that follow another place, and on click what it
 * follows with the same «Relación» choices.
 */
export function HeaderDateLinkIcon({ concept, readOnly, onPatch }: {
  concept: Pick<Concept, "id" | "type" | "headerDate">;
  readOnly: boolean;
  onPatch: (patch: Partial<Concept>) => void;
}) {
  const relations = useLinkRelations();
  if (concept.type !== "date" || !concept.headerDate) return null;
  const label = `Vinculada con ${HEADER_DATE_LABELS[concept.headerDate]} del encabezado`;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button type="button" size="icon-sm" variant="ghost" className="text-green-600 dark:text-green-400" title={label} aria-label={label} data-header-date-linked={concept.headerDate}>
            <Link />
          </Button>
        }
      />
      <PopoverContent align="end" className="grid w-80 gap-2 p-3 text-xs">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-muted-foreground">Cambia cuando cambia la del encabezado. Si escribes otra fecha a mano, se desvincula sola.</p>
        <LinkRelationChoices
          current="value"
          readOnly={readOnly}
          unavailable={unavailableRelations("headerDate")}
          onChoose={(mode) => {
            if (relations) relations.apply([concept.id], mode);
            else if (mode !== "value") onPatch({ headerDate: undefined });
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
