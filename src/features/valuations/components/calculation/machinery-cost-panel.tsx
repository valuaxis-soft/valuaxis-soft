"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  EMPTY_MACHINERY_ITEM,
  MACHINERY_EXPENSES,
  MACHINERY_FACTORS,
  QUOTATION_KINDS,
  conservationFollowsRating,
  conservationFromRating,
  emptyAttachment,
  toMachineryCostEngineInput,
  type MachineryAttachmentDto,
  type MachineryCostDto,
  type MachineryItemDto,
} from "@/features/valuations/calculation/machinery-types";
import {
  machineryUseLabels,
} from "@/features/valuations/calculation/machinery-document";
import type { RoundingDigits } from "@/features/valuations/engine/config";
import { parseDecimal } from "@/features/valuations/calculation/free-formula";
import { collectFormulas, renumberFormulas, withFormulaTexts } from "@/features/valuations/calculation/captured-formulas";
import { effectiveUsefulLife } from "@/features/valuations/engine/factors";
import { computeMachineryCost } from "@/features/valuations/engine/machinery";
import { RoundingSelect } from "./calculation-controls";
import { calcPart } from "./calculation-table-style";
import { numbersOf, textsOf, type Texts } from "./draft-texts";
import { ComputedFigure } from "./computed-figure";
import { FormulaInput } from "./formula-input";
import { money, factor, amount, cell, heading, useMachineryCalculation, useMachinerySave, PanelFrame, PanelStatus, RatingSelect, withRef, type PanelProps, type FormProps } from "./machinery-panel-parts";

function TextField(props: { id: string; label: string; value: string; numeric?: boolean; placeholder?: string; className?: string; onChange: (value: string) => void }) {
  const Control = props.numeric ? FormulaInput : Input;
  return (
    <Field className={props.className}>
      <FieldLabel htmlFor={props.id} className="text-xs">{props.label}</FieldLabel>
      <Control
        id={props.id}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </Field>
  );
}

function Computed(props: { label: string; value: string; strong?: boolean; formula?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{props.label}</dt>
      <dd className={props.strong ? "text-base font-semibold tabular-nums" : "tabular-nums"}>
        {/* Entered, its formula is read in the bar (video 9.3: «FEd… ¿y la fórmula?»). */}
        {props.formula ? <ComputedFigure formula={props.formula} label={props.label} note={COST_FORMULA_NOTE}>{props.value}</ComputedFigure> : props.value}
      </dd>
    </div>
  );
}

const COST_FORMULA_NOTE = "La calcula el sistema con los datos del bien y sus factores.";
/** FEd as the book works it out, with the life of age + 1 once the age reaches the useful life. */
const AGE_FACTOR_FORMULA = "= (1 − (Edad / Vida útil total)^1.4) × Factor de la calificación de conservación";


type Column<Row> = {
  key: keyof Row & string;
  label: string;
  /** Free text; the rest are numbers, which accept formulas. */
  text?: boolean;
  /** Shown, not edited: the reference in the tables that repeat it. */
  fixed?: boolean;
  options?: readonly string[];
  rating?: boolean;
  placeholder?: string;
  className?: string;
};

/** A cell of a capture table: a number (which takes a formula) or a free text. */
function CaptureInput({ numeric, ...props }: ComponentProps<typeof Input> & { numeric: boolean; value: string }) {
  return numeric ? <FormulaInput {...props} /> : <Input {...props} />;
}

/** A table of captured rows with the figures the engine computes for each one at the end. */
function CaptureTable<Row extends Record<string, string>>(props: {
  caption: string;
  minWidth: string;
  columns: Column<Row>[];
  rows: Row[];
  computed?: { label: string; value: (row: Row) => string; formula?: string }[];
  readOnly: boolean;
  onChange: (index: number, key: keyof Row & string, value: string) => void;
  onRemove?: (index: number) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-md border bg-background">
      <table className="w-full text-xs" style={{ minWidth: props.minWidth }} aria-label={props.caption}>
        <thead className="bg-muted/60 text-muted-foreground">
          <tr>
            {props.columns.map((column) => <th key={column.key} className="px-1.5 py-1 text-left font-medium">{column.label}</th>)}
            {props.computed?.map((column) => <th key={column.label} className="px-1.5 py-1 text-right font-medium">{column.label}</th>)}
            {props.onRemove ? <th><span className="sr-only">Acciones</span></th> : null}
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row, index) => (
            <tr key={index} className="border-t">
              {props.columns.map((column) => (
                <td key={column.key} className={`p-1 ${column.className ?? ""}`}>
                  {column.fixed ? <span className="px-1.5 font-medium">{row[column.key]}</span> : column.rating ? (
                    <RatingSelect compact label={column.label} value={row[column.key]} onChange={(value) => props.onChange(index, column.key, value)} />
                  ) : column.options ? (
                    <select
                      aria-label={column.label}
                      className="h-7 w-full rounded-md border border-input bg-background px-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                      value={row[column.key]}
                      onChange={(event) => props.onChange(index, column.key, event.target.value)}
                    >
                      <option value="">—</option>
                      {column.options.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  ) : (
                    <CaptureInput
                      numeric={!column.text}
                      aria-label={column.label}
                      className={cell}
                      value={row[column.key]}
                      placeholder={column.placeholder}
                      onChange={(event) => props.onChange(index, column.key, event.target.value)}
                    />
                  )}
                </td>
              ))}
              {props.computed?.map((column) => (
                <td key={column.label} className="px-1.5 text-right whitespace-nowrap tabular-nums">
                  {column.formula ? <ComputedFigure formula={column.formula} label={column.label} note={COST_FORMULA_NOTE}>{column.value(row)}</ComputedFigure> : column.value(row)}
                </td>
              ))}
              {props.onRemove ? (
                <td className="p-1">
                  {!props.readOnly ? <Button type="button" size="icon-sm" variant="ghost" aria-label={`Quitar ${row.ref ?? ""}`} onClick={() => props.onRemove?.(index)}><Trash2 /></Button> : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const IDENTIFICATION: { key: keyof MachineryItemDto & string; label: string; wide?: boolean }[] = [
  { key: "name", label: "Nombre del bien", wide: true },
  { key: "brand", label: "Marca" },
  { key: "model", label: "Modelo" },
  { key: "year", label: "Año" },
  { key: "serial", label: "No. de serie" },
  { key: "engineNumber", label: "No. de motor" },
  { key: "plate", label: "No. de matrícula" },
  { key: "hours", label: "Horas" },
  { key: "physicalState", label: "Estado físico" },
  { key: "other", label: "Otro" },
  { key: "deficiencies", label: "Deficiencias", wide: true },
  { key: "attachmentsNote", label: "Piezas especiales / aditamentos", wide: true },
  { key: "notes", label: "Notas", wide: true },
];

const DEPRECIATION_COLUMNS = MACHINERY_FACTORS.map((item) => ({ key: item.key, label: item.short, className: "w-16" }));

const ATTACHMENT_COLUMNS: Column<Texts<MachineryAttachmentDto>>[] = [
  { key: "ref", label: "Ref.", text: true, className: "w-12" },
  { key: "description", label: "Aditamento", text: true, className: "min-w-40" },
  { key: "brand", label: "Marca", text: true, className: "w-24" },
  { key: "supplier", label: "Proveedor", text: true, className: "w-24" },
  { key: "source", label: "Fuente", text: true, className: "w-28" },
  { key: "quotationKind", label: "Cotización", options: QUOTATION_KINDS, className: "w-28" },
  { key: "quotedPrice", label: "Cotización MXN", className: "w-24" },
  { key: "fees", label: "F.E.E.S.", className: "w-14" },
  { key: "engineering", label: "G. ing.", className: "w-14" },
  { key: "installation", label: "G. instal.", className: "w-14" },
  { key: "age", label: "Edad", className: "w-12" },
  { key: "usefulLife", label: "VUT", className: "w-12" },
  ...DEPRECIATION_COLUMNS,
];

type CostDraft = { item: Texts<MachineryItemDto>; attachments: Texts<MachineryAttachmentDto>[]; rounding: RoundingDigits };

/** The draft of what the server holds; a field typed as a formula reads back as typed. */
const costDraftOf = (cost: MachineryCostDto): CostDraft =>
  withFormulaTexts({ item: textsOf(cost.item), attachments: cost.attachments.map(textsOf), rounding: cost.rounding }, cost.formulas);
function costOf(draft: CostDraft, conservationTwice: boolean): MachineryCostDto {
  const cost = {
    item: numbersOf(draft.item, EMPTY_MACHINERY_ITEM),
    attachments: draft.attachments.map((row, index) => numbersOf(row, emptyAttachment(index))),
    rounding: draft.rounding,
    conservationTwice,
  };
  return { ...cost, formulas: collectFormulas(draft, cost) };
}
/** What can be saved: rows still being written (no reference) wait in the draft, and their formulas with them. */
const costPayloadOf = (cost: MachineryCostDto): MachineryCostDto => {
  const kept = withRef(cost.attachments);
  return { ...cost, attachments: kept.map((index) => cost.attachments[index]), formulas: renumberFormulas(cost.formulas ?? {}, "attachments", kept) };
};

/**
 * Cost approach of a machinery valuation, as the book's sheet: the item, its
 * quotation, the expenses that install it, its depreciation, and its
 * attachments. Saves when a field loses focus.
 */
export function MachineryCostPanel(props: PanelProps) {
  const { calculation, setCalculation, loadError } = useMachineryCalculation(props.valuationId, props.readOnly, props.onCalculation);
  if (!calculation) return <PanelStatus loadError={loadError} />;
  return <CostForm valuationId={props.valuationId} readOnly={props.readOnly || calculation.locked} calculation={calculation} onSaved={setCalculation} vehicle={props.vehicle} />;
}

function CostForm({ valuationId, readOnly, calculation, onSaved, vehicle = false }: FormProps) {
  const useLabel = machineryUseLabels({ vehicle }).cost;
  const { conservationTwice } = calculation.cost;
  const [draft, setDraft] = useState(() => costDraftOf(calculation.cost));
  const { saving, saveError, enqueueSave } = useMachinerySave("cost", valuationId, costPayloadOf(costOf(costDraftOf(calculation.cost), conservationTwice)), onSaved);

  const cost = costOf(draft, conservationTwice);
  const input = toMachineryCostEngineInput(cost);
  const result = input.ok ? computeMachineryCost(input.input) : null;
  const computed = new Map(result?.attachments.map((row) => [row.ref, row]) ?? []);

  const save = (next = cost) => {
    if (!readOnly) void enqueueSave(costPayloadOf(next));
  };
  // A select has no blur to wait for: it saves as soon as it changes.
  const change = (next: CostDraft) => {
    setDraft(next);
    save(costOf(next, conservationTwice));
  };
  const setItem = (key: keyof MachineryItemDto) => (value: string) => setDraft((current) => ({ ...current, item: { ...current.item, [key]: value } }));
  const itemField = (key: keyof MachineryItemDto & string, label: string, options: { numeric?: boolean; className?: string; placeholder?: string } = {}) => (
    <TextField key={key} id={`machinery-${key}`} label={label} value={draft.item[key]} onChange={setItem(key)} {...options} />
  );
  /**
   * The rating fills the item's FCo with the table's factor (question 3,
   * 9 Oct 2026) unless the appraiser typed a different one, which stays.
   */
  const setRating = (rating: string) => {
    const typed = parseDecimal(draft.item.conservation);
    const fromRating = conservationFromRating(parseDecimal(rating));
    const keepsTable = draft.item.conservation.trim() === "" || conservationFollowsRating(typed, parseDecimal(draft.item.rating));
    const conservation = keepsTable && fromRating !== null ? String(fromRating) : draft.item.conservation;
    change({ ...draft, item: { ...draft.item, rating, conservation } });
  };
  const setAttachment = (index: number, key: string, value: string) => {
    const next = { ...draft, attachments: draft.attachments.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)) };
    // The kind of quotation is a select.
    if (key === "quotationKind") change(next);
    else setDraft(next);
  };

  const age = cost.item.age;
  const usefulLife = cost.item.usefulLife;
  const extendedLife = age !== null && usefulLife !== null && usefulLife > 0 && effectiveUsefulLife(age, usefulLife, true) !== usefulLife;

  return (
    <PanelFrame titleId="machinery-cost-title" title="Cálculo del enfoque de costos de maquinaria y equipo" saving={saving} saveError={saveError} locked={calculation.locked} onBlur={() => save()}>
      <fieldset disabled={readOnly} className="grid gap-4">
        <div className={calcPart(0)}>
          <h4 className={heading}>Identificación del bien</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            {IDENTIFICATION.map((field) => itemField(field.key, field.key === "hours" ? useLabel : field.label, { className: field.wide ? "sm:col-span-3" : undefined }))}
          </div>
        </div>

        <div className={calcPart(1)}>
          <h4 className={heading}>V.R.N. unitario del bien</h4>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field>
              <FieldLabel htmlFor="machinery-quotationKind" className="text-xs">Cotización</FieldLabel>
              <NativeSelect
                id="machinery-quotationKind"
                className="w-full"
                value={draft.item.quotationKind}
                onChange={(event) => change({ ...draft, item: { ...draft.item, quotationKind: event.target.value } })}
              >
                <NativeSelectOption value="">—</NativeSelectOption>
                {QUOTATION_KINDS.map((kind) => <NativeSelectOption key={kind} value={kind}>{kind}</NativeSelectOption>)}
              </NativeSelect>
            </Field>
            {itemField("supplier", "Proveedor")}
            {itemField("contact", "Teléfono / correo")}
            {itemField("originCountry", "País de origen")}
            {itemField("quotationDate", "Fecha de actualización")}
            {itemField("quotedPrice", "Costo en moneda de origen", { numeric: true })}
            {itemField("exchangeRate", "Tipo de cambio (pesos)", { numeric: true })}
            {itemField("otherFactor", "Otro (factor)", { numeric: true })}
          </div>
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <Computed label="Valor de cotización en MXN" value={amount(result?.item.quotedMxn)} />
            <Computed label="V.R.N. unitario" value={amount(result?.item.newReplacementValue)} />
          </dl>
        </div>

        <div className={calcPart(2)}>
          <h4 className={heading}>V.R.N. instalado del bien</h4>
          <p className="text-xs text-muted-foreground">Gastos como fracción de la cotización (0.02 = 2 %).</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            {MACHINERY_EXPENSES.map((expense) => itemField(expense.key, expense.label, { numeric: true }))}
          </div>
          {itemField("expensesNotes", "Notas de los gastos")}
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <Computed label="Suma de gastos" value={result ? `${(result.item.expensesRate * 100).toFixed(2)} %` : "—"} />
            <Computed label="V.R.N. instalado" value={amount(result?.item.installedValue)} />
          </dl>
        </div>

        <div className={calcPart(3)}>
          <h4 className={heading}>V.N.R. unitario instalado del bien</h4>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {itemField("maintenanceKind", "Tipo de mantenimiento")}
            {itemField("age", "Edad (años)", { numeric: true })}
            {itemField("usefulLife", "Vida útil total (años)", { numeric: true })}
            <Field>
              <FieldLabel htmlFor="machinery-rating" className="text-xs">Calificación de conservación</FieldLabel>
              <RatingSelect
                id="machinery-rating"
                label="Calificación de conservación"
                value={draft.item.rating}
                onChange={setRating}
              />
            </Field>
            {MACHINERY_FACTORS.filter((item) => conservationTwice || item.key !== "conservation")
              .map((item) => itemField(item.key, item.label, { numeric: true }))}
          </div>
          {conservationTwice && conservationFollowsRating(cost.item.conservation, cost.item.rating) ? (
            <p className="text-xs text-muted-foreground">FCo de la calificación {cost.item.rating}; puedes cambiarlo.</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {conservationTwice
              ? "La calificación de conservación entra en el factor de edad (FEd) y el FCo capturado multiplica además el factor resultante (FRe)."
              : "La calificación de conservación entra en el factor de edad (FEd); el factor resultante (FRe) no lleva otro factor de conservación."}
            {extendedLife ? ` La edad alcanza la vida útil: se calcula con una vida útil de ${(age ?? 0) + 1} años (edad + 1).` : ""}
          </p>
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <Computed label="Factor de edad FEd" value={factor(result?.item.ageFactor)} formula={AGE_FACTOR_FORMULA} />
            <Computed label="Factor resultante FRe" value={factor(result?.item.resultantFactor)} formula={conservationTwice ? "= FEd × FCo × FMt × FOt × FOe" : "= FEd × FMt × FOt × FOe"} />
            <Computed label="V.N.R. del bien" value={amount(result?.item.value)} formula="= V.R.N. instalado × FRe" />
          </dl>
        </div>

        <div className={calcPart(4)}>
          <h4 className={heading}>V.N.R. de piezas especiales / aditamentos</h4>
          <CaptureTable
            caption="Piezas especiales y aditamentos"
            minWidth="1500px"
            columns={ATTACHMENT_COLUMNS}
            rows={draft.attachments}
            readOnly={readOnly}
            onChange={setAttachment}
            onRemove={(index) => change({ ...draft, attachments: draft.attachments.filter((_, rowIndex) => rowIndex !== index) })}
            computed={[
              { label: "V.R.N. instalado", value: (row) => amount(computed.get(row.ref)?.installedValue), formula: "= Cotización MXN × (1 + F.E.E.S. + G. ing. + G. instal.)" },
              { label: "FEd", value: (row) => factor(computed.get(row.ref)?.ageFactor), formula: "= (VUT − Edad) / VUT; con la edad en la vida útil, VUT = edad + 1" },
              { label: "FRe", value: (row) => factor(computed.get(row.ref)?.resultantFactor), formula: "= FEd × FCo × FMt × FOt × FOe" },
              { label: "V.N.R.", value: (row) => amount(computed.get(row.ref)?.value), formula: "= V.R.N. instalado × FRe" },
            ]}
          />
          {!readOnly ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-fit"
              onClick={() => setDraft((current) => ({ ...current, attachments: [...current.attachments, textsOf(emptyAttachment(current.attachments.length))] }))}
            >
              <Plus data-icon="inline-start" /> Aditamento
            </Button>
          ) : null}
        </div>

        <Field className="sm:max-w-xs">
          <FieldLabel htmlFor="machinery-cost-rounding" className="text-xs">Redondeo del valor físico</FieldLabel>
          <RoundingSelect id="machinery-cost-rounding" label="Redondeo del valor físico" value={draft.rounding} onChange={(rounding) => change({ ...draft, rounding })} />
        </Field>
      </fieldset>

      {result ? (
        <dl className="grid gap-x-4 gap-y-1 rounded-md border bg-background p-3 text-sm sm:grid-cols-3">
          <Computed label="V.N.R. del bien" value={money(result.item.value)} />
          <Computed label="Aditamentos" value={money(result.attachmentsTotal)} />
          <Computed label="Valor físico del bien" value={money(result.physicalValue)} strong />
        </dl>
      ) : !input.ok ? <p className="text-sm text-muted-foreground">{input.reason}</p> : null}
    </PanelFrame>
  );
}
