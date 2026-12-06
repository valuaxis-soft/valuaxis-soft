"use client";

/**
 * A formula in the editor (video 9.2, 5:33): how it prints, and the window to
 * write it with buttons and a live view. It is shown, never calculated.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AlignCenter, AlignLeft, AlignRight, Pencil, Sigma } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { Concept } from "@/features/valuations/model";
import {
  DEFAULT_FORMULA_DISPLAY,
  FORMULA_LEGEND_MAX,
  FORMULA_MAX,
  FORMULA_SIZES,
  formulaNotices,
  type FormulaAlign,
  type FormulaDisplay,
  type FormulaSize,
} from "@/features/valuations/services/formula-notation";
import { FORMULA_SIGNS, FORMULA_STRUCTURES, FORMULA_TEMPLATES, insertFormulaPiece, nextFormulaPlace, type FormulaButton } from "@/features/valuations/services/formula-templates";
import { cn } from "@/lib/utils";
import { DocumentFormula, FormulaMath } from "../document-formula";

const ALIGNMENTS: ReadonlyArray<{ value: FormulaAlign; label: string; icon: typeof AlignLeft }> = [
  { value: "left", label: "A la izquierda", icon: AlignLeft },
  { value: "center", label: "Al centro", icon: AlignCenter },
  { value: "right", label: "A la derecha", icon: AlignRight },
];

/** «Fórmula» was just added: the window of the one that appears opens by itself. */
let openTheNextOne = false;
export function openNextFormula() {
  openTheNextOne = true;
}

type FormulaPatch = Pick<Concept, "value" | "formulaDisplay">;

/** The row of a formula: how it prints, and «Editar fórmula». A new one opens its window when it is added. */
export function FormulaConceptField({ concept, readOnly, onChange }: { concept: Concept; readOnly: boolean; onChange: (patch: FormulaPatch) => void }) {
  const display = concept.formulaDisplay ?? DEFAULT_FORMULA_DISPLAY;
  // A formula may be only its legend (video 9.16, 07:41).
  const written = concept.value.trim() !== "" || Boolean(display.legend?.trim());
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!openTheNextOne) return;
    // Once the menu that added it has closed and given back the focus.
    const timer = window.setTimeout(() => {
      openTheNextOne = false;
      setOpen(true);
    }, 60);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="grid min-w-0 gap-1 rounded-md border bg-background p-2" data-formula-field="">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="flex items-center gap-1.5 font-semibold"><Sigma className="size-3.5" aria-hidden="true" /> Fórmula</span>
        {/* Hidden with «Ocultar en el dictamen», it says so (QA of 6 dic 2026, N5: it still read «Se muestra en el dictamen»). */}
        <span className="text-xs text-muted-foreground" data-formula-hint="">
          {concept.enabled === false ? "Oculta: no sale en el dictamen; no calcula." : "Se muestra en el dictamen; no calcula."}
        </span>
        <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={readOnly} onClick={() => setOpen(true)} data-formula-edit="">
          <Pencil data-icon="inline-start" />
          {written ? "Editar fórmula" : "Escribir fórmula"}
        </Button>
      </div>
      {written ? (
        <button type="button" className="light min-w-0 cursor-pointer rounded bg-card px-2 py-1 disabled:cursor-default" disabled={readOnly} title={readOnly ? undefined : "Clic para editar la fórmula"} onClick={() => setOpen(true)}>
          <DocumentFormula source={concept.value} display={display} className="text-left text-foreground" />
        </button>
      ) : null}
      {open ? (
        <FormulaDialog
          value={concept.value}
          display={display}
          onClose={() => setOpen(false)}
          onSave={(patch) => {
            onChange(patch);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function FormulaDialog({ value, display, onClose, onSave }: { value: string; display: FormulaDisplay; onClose: () => void; onSave: (patch: FormulaPatch) => void }) {
  const fieldId = useId();
  const legendId = useId();
  const sizeId = useId();
  const [source, setSource] = useState(value);
  const [legend, setLegend] = useState(display.legend ?? "");
  const [size, setSize] = useState<FormulaSize>(display.size);
  const [align, setAlign] = useState<FormulaAlign>(display.align);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const draft: FormulaDisplay = { size, align, ...(legend.trim() ? { legend } : {}) };
  const notices = formulaNotices(source);
  const changed = source !== value || legend !== (display.legend ?? "") || size !== display.size || align !== display.align;

  const select = (start: number, end: number) => requestAnimationFrame(() => {
    fieldRef.current?.focus();
    fieldRef.current?.setSelectionRange(start, end);
  });
  const insert = (button: FormulaButton) => {
    const field = fieldRef.current;
    const next = insertFormulaPiece(source, field?.selectionStart ?? source.length, field?.selectionEnd ?? source.length, button);
    setSource(next.text.slice(0, FORMULA_MAX));
    select(next.start, next.end);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab") return;
    const field = event.currentTarget;
    const next = nextFormulaPlace(source, event.shiftKey ? field.selectionStart : field.selectionEnd, event.shiftKey);
    if (!next) return;
    event.preventDefault();
    field.setSelectionRange(next.start, next.end);
  };
  const startFrom = (key: string) => {
    const template = FORMULA_TEMPLATES.find((item) => item.key === key);
    if (!template) return;
    setSource(template.source);
    setLegend(template.legend ?? "");
    select(template.source.length, template.source.length);
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next && (!changed || window.confirm("¿Cerrar sin guardar la fórmula?"))) onClose(); }}>
      <DialogContent className="max-w-4xl sm:max-w-4xl" initialFocus={fieldRef} data-formula-dialog="">
        <DialogHeader>
          <DialogTitle>Fórmula</DialogTitle>
          <DialogDescription>Escríbela como se dice, o con los botones. Se imprime grande y bien acomodada; no calcula: los números se trabajan en una tabla.</DialogDescription>
        </DialogHeader>

        <div className="light grid min-h-24 min-w-0 content-center rounded-md border bg-card px-3 py-2" aria-live="polite" data-formula-preview="">
          {source.trim() || legend.trim() ? <DocumentFormula source={source} display={draft} className="text-foreground" /> : <p className="text-center text-sm text-muted-foreground">Aquí se ve la fórmula como se imprime.</p>}
        </div>
        {notices.length ? <ul className="grid gap-0.5 text-xs text-highlight-strong" data-formula-notices="">{notices.map((notice) => <li key={notice}>{notice}</li>)}</ul> : null}

        <div className="grid gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Partes de la fórmula">
            {FORMULA_STRUCTURES.map((button) => (
              <Button key={button.label} type="button" size="sm" variant="outline" className="h-auto min-h-9 flex-col gap-0 px-2 py-1" title={button.title} onMouseDown={(event) => event.preventDefault()} onClick={() => insert(button)}>
                <span className="text-sm leading-tight" aria-hidden="true"><FormulaMath source={button.preview ?? ""} /></span>
                <span className="text-[11px] leading-tight font-normal">{button.label}</span>
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Signos">
            {FORMULA_SIGNS.map((button) => (
              <Button key={button.label} type="button" size="icon-sm" variant="ghost" className="border text-base" aria-label={button.title} title={button.title} onMouseDown={(event) => event.preventDefault()} onClick={() => insert(button)}>
                {button.label}
              </Button>
            ))}
          </div>
        </div>

        <Field className="gap-1">
          <FieldLabel htmlFor={fieldId}>Fórmula</FieldLabel>
          <Textarea
            id={fieldId}
            ref={fieldRef}
            autoComplete="off"
            spellCheck={false}
            className="min-h-16 text-base"
            maxLength={FORMULA_MAX}
            placeholder="Costo A = (Capacidad A / Capacidad B)^n × (Costo B)"
            value={source}
            onChange={(event) => setSource(event.target.value)}
            onKeyDown={onKeyDown}
            data-formula-source=""
          />
          <FieldDescription>
            «/» hace una fracción, «^» una potencia y «_» un subíndice; «*» o « x » multiplican. Con paréntesis se agrupa lo que va junto: (a + b)/(c). Enter empieza otro renglón y Tab va al siguiente □.
          </FieldDescription>
        </Field>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <Field className="gap-1">
            <FieldLabel htmlFor={`${fieldId}-template`}>Fórmulas listas</FieldLabel>
            <NativeSelect id={`${fieldId}-template`} className="w-full" value="" onChange={(event) => startFrom(event.target.value)} data-formula-templates="">
              <NativeSelectOption value="">Elige una para empezar de ella…</NativeSelectOption>
              {[...new Set(FORMULA_TEMPLATES.map((template) => template.group))].map((group) => (
                <NativeSelectOptGroup key={group} label={group}>
                  {FORMULA_TEMPLATES.filter((template) => template.group === group).map((template) => <NativeSelectOption key={template.key} value={template.key}>{template.name}</NativeSelectOption>)}
                </NativeSelectOptGroup>
              ))}
            </NativeSelect>
          </Field>
          <Field className="gap-1">
            <FieldLabel htmlFor={sizeId}>Tamaño</FieldLabel>
            <NativeSelect id={sizeId} className="w-full" value={size} onChange={(event) => setSize(event.target.value as FormulaSize)}>
              {FORMULA_SIZES.map((option) => <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field className="gap-1">
            <FieldLabel>Alineación</FieldLabel>
            <div className="flex gap-1" role="group" aria-label="Alineación de la fórmula">
              {ALIGNMENTS.map(({ value: option, label, icon: Icon }) => (
                <Button key={option} type="button" size="icon-sm" variant="outline" className={cn("size-9", align === option && "border-primary bg-accent text-accent-foreground")} aria-label={label} title={label} aria-pressed={align === option} onClick={() => setAlign(option)}>
                  <Icon />
                </Button>
              ))}
            </div>
          </Field>
        </div>

        <Field className="gap-1">
          <FieldLabel htmlFor={legendId}>Leyenda (opcional)</FieldLabel>
          <Textarea id={legendId} autoComplete="off" className="min-h-20" maxLength={FORMULA_LEGEND_MAX} placeholder={"Donde:\nCr = Costo de Reposición Nuevo"} value={legend} onChange={(event) => setLegend(event.target.value)} data-formula-legend-field="" />
          <FieldDescription>Una línea por dato: lo que va antes del «=» se imprime en negrita. Con espacios al inicio, la línea lleva sangría. Si solo necesitas la leyenda, deja la fórmula vacía.</FieldDescription>
        </Field>

        {/* In view whatever the height of the window: saving never takes a scroll. */}
        <DialogFooter className="sticky -bottom-4 z-10 -mx-4 -mb-4 border-t bg-popover px-4 py-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="button" disabled={!source.trim() && !legend.trim()} onClick={() => onSave({ value: source.trim(), formulaDisplay: draft })} data-formula-save="">Guardar fórmula</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
