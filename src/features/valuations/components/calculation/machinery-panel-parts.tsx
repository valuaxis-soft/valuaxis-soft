"use client";

import { Calculator, Loader2 } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";

import type { MachinerySubjectLife } from "@/features/valuations/calculation/machinery-subject-life";
import { api } from "@/lib/api-client";
import {
  type MachineryCalculationDto,
} from "@/features/valuations/calculation/machinery-types";
import { CaptureSlot, SECTION_CONFIG_SLOT } from "../editor/capture-host";
import { MACHINERY_CONSERVATION } from "@/features/valuations/engine/machinery";
import { CALC_SECTION_HEADING } from "./calculation-table-style";
import { useSerializedSave } from "./use-serialized-save";
import { SaveRefusedNotice, saveRefusedMessage } from "./save-refused";

export const money = (value: number) => value.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
export const factor = (value: number | undefined) => (value === undefined ? "—" : value.toFixed(4));
export const amount = (value: number | undefined) => (value === undefined ? "—" : money(value));
export const cell = "h-7 min-w-0 px-1.5 text-xs";
export const heading = CALC_SECTION_HEADING;

/** Loads the machinery calculation and reports what the server holds, so the dictamen follows it. */
export function useMachineryCalculation(valuationId: string, readOnly: boolean, onCalculation: (calculation: MachineryCalculationDto) => void) {
  const [calculation, setCalculation] = useState<MachineryCalculationDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const report = useEffectEvent((next: MachineryCalculationDto) => {
    if (!readOnly) onCalculation(next);
  });

  useEffect(() => {
    let active = true;
    api.machinery.get(valuationId, "panel")
      .then((next) => { if (active) setCalculation(next); })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "No se pudo cargar el cálculo de maquinaria y equipo."); });
    return () => { active = false; };
  }, [valuationId]);

  useEffect(() => {
    if (calculation) report(calculation);
  }, [calculation]);

  return { calculation, setCalculation, loadError };
}

/** Saves one capture (costs or market) one request at a time, skipping what the server already holds. */
export function useMachinerySave<K extends "cost" | "market">(
  part: K,
  valuationId: string,
  initial: MachineryCalculationDto[K],
  onSaved: (calculation: MachineryCalculationDto) => void,
) {
  const [saving, setSaving] = useState(false);
  // What the server refused last: while it stands, nothing typed after it is being saved.
  const [saveError, setSaveError] = useState<string | null>(null);
  const lastSaved = useRef(JSON.stringify(initial));
  const enqueueSave = useSerializedSave(async (payload: MachineryCalculationDto[K]) => {
    const sent = JSON.stringify(payload);
    if (sent === lastSaved.current) return;
    setSaving(true);
    try {
      const next = await api.machinery.save(valuationId, { [part]: payload });
      lastSaved.current = sent;
      setSaveError(null);
      // The draft stays as typed; only the saved state moves.
      onSaved(next);
    } catch (error) {
      const message = saveRefusedMessage(error, "No se pudo guardar el cálculo de maquinaria y equipo.");
      setSaveError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  });
  return { saving, saveError, enqueueSave };
}

export function PanelFrame(props: {
  titleId: string;
  title: string;
  saving: boolean;
  saveError?: string | null;
  locked: boolean;
  onBlur: () => void;
  /** Ctrl+Z and Ctrl+Y of the panel's own undo, also in its fields placed in the tables of the dictamen. */
  onKeyDown?: (event: KeyboardEvent) => void;
  /** Buttons at the end of the header (the panel's undo and redo). */
  actions?: ReactNode;
  /** Its tables are captured in the block: the panel is only its actions, on «Configuración de la sección». */
  inBlock?: boolean;
  children: ReactNode;
}) {
  const busy = props.saving ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Guardando" /> : null;
  return (
    <section
      className={props.inBlock ? "grid gap-3 empty:hidden" : "grid gap-4 rounded-lg border bg-muted/20 p-3 sm:p-4"}
      aria-labelledby={props.inBlock ? undefined : props.titleId}
      aria-label={props.inBlock ? props.title : undefined}
      onBlur={props.onBlur}
      onKeyDown={props.onKeyDown}
    >
      {props.inBlock ? (
        <CaptureSlot at={{ table: SECTION_CONFIG_SLOT, part: "after" }} fallback>
          <span className="inline-flex flex-wrap items-center gap-1">{busy}{props.actions}</span>
        </CaptureSlot>
      ) : (
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={props.titleId} className="flex items-center gap-2 text-sm font-semibold">
          <Calculator className="size-4" /> {props.title}
          {busy}
        </h3>
        {props.actions}
      </header>
      )}
      {props.locked ? <p className="text-sm text-muted-foreground">El avalúo está concluido: el cálculo es de solo lectura.</p> : null}
      <SaveRefusedNotice message={props.saveError ?? null} />
      {props.children}
    </section>
  );
}

export function PanelStatus(props: { loadError: string | null }) {
  if (props.loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{props.loadError}</p>;
  return (
    <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" /> Cargando el cálculo de maquinaria y equipo…
    </div>
  );
}

/** Conservation rating of the book's table, 1 to 10. */
export function RatingSelect(props: { id?: string; label: string; value: string; compact?: boolean; onChange: (value: string) => void }) {
  return (
    <select
      id={props.id}
      aria-label={props.label}
      className={props.compact ? "h-7 w-full rounded-md border border-input bg-background px-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" : "h-8 w-full rounded-md border bg-transparent px-2 text-sm"}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
    >
      <option value="">—</option>
      {MACHINERY_CONSERVATION.map((row) => <option key={row.rating} value={String(row.rating)}>{row.rating} · {row.label} ({row.factor})</option>)}
    </select>
  );
}

/** Indices of the rows with a reference: the ones saved. */
export const withRef = (rows: { ref: string }[]) => rows.flatMap((row, index) => (row.ref.trim() ? [index] : []));

export type PanelProps = {
  valuationId: string;
  readOnly: boolean;
  onCalculation: (calculation: MachineryCalculationDto) => void;
  /** What is valued is a vehicle: its use is captured in km, as the automobile book (machinery-document.ts). */
  vehicle?: boolean;
  /** The age and useful life «I–III. DATOS» already has (video 9.11): the cost starts from them, the market's subject shows them. */
  subjectLife?: MachinerySubjectLife | null;
};

export type FormProps = { valuationId: string; readOnly: boolean; calculation: MachineryCalculationDto; onSaved: (calculation: MachineryCalculationDto) => void; vehicle?: boolean; subjectLife?: MachinerySubjectLife | null };
