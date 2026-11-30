"use client";

import { ChevronDown } from "lucide-react";

import { CONSERVATION_RATINGS, type ConservationCriterionDto } from "@/features/valuations/calculation/cost-types";

/** The states of the sheet «ROSS HEIDECKE», each with its calificaciones, in the table's order. */
const CONSERVATION_STATES = [...new Set(CONSERVATION_RATINGS.map((row) => row.state))];

/**
 * The list beside the Cons. of a row (video 8.12, 29:30): only its arrow
 * shows in the cell, next to the free field. Picking a state writes «Nuevo =
 * 0.98» in the field (Ross-Heidecke: the estado, its calificación and its
 * factor); «Sin calificar» empties it. The factor can still be typed over.
 */
export function ConservationRatingSelect(props: { value: string; label: string; criterion: ConservationCriterionDto; disabled?: boolean; wordsOnly?: boolean; onChange: (value: string) => void }) {
  const ross = props.criterion.kind === "ROSS_HEIDECKE";
  const listed = ross || props.criterion.options.some((option) => option.label === props.value);
  return (
    <span className="relative flex h-7 w-5 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground" data-conservation-list="">
      <select
        aria-label={props.label}
        title={props.label}
        className="absolute inset-0 cursor-pointer appearance-none bg-transparent text-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&_option]:text-foreground [&_optgroup]:text-foreground"
        value={listed ? props.value : ""}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.target.value)}
      >
        <option value="">Sin calificar</option>
        {ross ? CONSERVATION_STATES.map((state) => (
          <optgroup key={state} label={state}>
            {CONSERVATION_RATINGS.filter((row) => row.state === state).map((row) => (
              <option key={row.rating} value={String(row.rating)}>{props.wordsOnly ? `${state} (${row.rating})` : `${state} ${row.rating} = ${row.factor.toFixed(3)}`}</option>
            ))}
          </optgroup>
        )) : props.criterion.options.filter((option) => option.label.trim()).map((option) => (
          <option key={option.label} value={option.label}>{props.wordsOnly ? option.label : `${option.label} = ${option.factor.toFixed(2)}`}</option>
        ))}
      </select>
      {/* Over the list (a capture table paints its lists white): only the arrow shows. */}
      <ChevronDown aria-hidden className="pointer-events-none relative z-10 size-3.5" />
    </span>
  );
}
