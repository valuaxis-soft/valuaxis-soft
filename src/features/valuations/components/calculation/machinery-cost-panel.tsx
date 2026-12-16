"use client";

import { PenLine, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { Fragment, useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  EMPTY_MACHINERY_INDEXATION,
  EMPTY_MACHINERY_ITEM,
  MACHINERY_EXPENSES,
  NOT_APPLICABLE_TEXT,
  QUOTATION_KINDS,
  conservationFollowsRating,
  conservationFromRating,
  emptyAttachment,
  toMachineryCostEngineInput,
  type MachineryAttachmentDto,
  type MachineryAttachmentFigure,
  type MachineryCostDto,
  type MachineryCostFigure,
  type MachineryTotalFigure,
  type MachineryIndexationDto,
  type MachineryItemDto,
} from "@/features/valuations/calculation/machinery-types";
import { machineryRefProblem } from "@/features/valuations/calculation/machinery-refs";
import {
  machineryCostBlocks,
  machineryCostTableId,
  machineryItemFactors,
} from "@/features/valuations/calculation/machinery-document";
import type { MachinerySubjectLife } from "@/features/valuations/calculation/machinery-subject-life";
import { COST_TEMPLATE_BLOCK_IDS } from "@/features/valuations/calculation/cost-document";
import type { CapturePages } from "@/features/valuations/calculation/capture-display";
import { generatedColumnId, generatedRowIds } from "@/features/valuations/calculation/generated-content";
import { parseDecimal } from "@/features/valuations/calculation/free-formula";
import { collectFormulas, renumberFormulas, withFormulaTexts } from "@/features/valuations/calculation/captured-formulas";
import type { RoundingDigits } from "@/features/valuations/engine/config";
import { ageFormulaUsesRating, computeMachineryCost, type MachineryAgeFormula } from "@/features/valuations/engine/machinery";
import { CaptureSlot, SECTION_CONFIG_SLOT, usePublishCapturePages } from "../editor/capture-host";
import { useConfirmDelete } from "../editor/delete-confirm";
import { ConfigHint } from "../editor/editor-config-panel";
import { CommitCell } from "./commit-cell";
import { MachineryAgeFormulaConfig } from "./machinery-age-formula";
import { RoundingMenu } from "./rounding-menu";
import { numbersOf, textsOf, type Texts } from "./draft-texts";
import { CALCULATION_REDO_LABEL, CALCULATION_UNDO_LABEL, useDraftHistory } from "./use-draft-history";
import { PanelFrame, PanelStatus, RatingSelect, money, useMachineryCalculation, useMachinerySave, withRef, type FormProps, type PanelProps } from "./machinery-panel-parts";

/** Figures of the calculation typed over, as typed (a number or a formula); a missing one is the calculation's. */
type FigureTexts = Record<string, string>;
type ItemTexts = Omit<Texts<MachineryItemDto>, "figures"> & { figures: FigureTexts };
type AttachmentTexts = Omit<Texts<MachineryAttachmentDto>, "figures"> & { figures: FigureTexts };
type IndexationTexts = Texts<MachineryIndexationDto>;
type CostDraft = {
  item: ItemTexts;
  attachments: AttachmentTexts[];
  rounding: RoundingDigits;
  indexation: IndexationTexts | null;
  ageFormula: MachineryAgeFormula | null;
  /** The attachments' total and the physical value typed over. */
  figures: FigureTexts;
};

const figureTexts = (figures: Partial<Record<string, number>> | undefined): FigureTexts =>
  Object.fromEntries(Object.entries(figures ?? {}).flatMap(([name, value]) => (typeof value === "number" ? [[name, String(value)]] : [])));
/** The typed figures that are numbers; none, nothing (a capture saved before keeps its shape). */
/** A figure of the calculation typed over, or emptied to give it back to its formula. */
function withFigure(figures: FigureTexts, name: string, typed: string): FigureTexts {
  const { [name]: _before, ...others } = figures;
  return typed.trim() ? { ...others, [name]: typed.trim() } : others;
}

const withItemFigure = (name: MachineryCostFigure, typed: string) => (current: CostDraft): CostDraft =>
  ({ ...current, item: { ...current.item, figures: withFigure(current.item.figures, name, typed) } });
const withAttachmentFigure = (index: number, name: MachineryAttachmentFigure, typed: string) => (current: CostDraft): CostDraft =>
  ({ ...current, attachments: current.attachments.map((row, at) => (at === index ? { ...row, figures: withFigure(row.figures, name, typed) } : row)) });
const withTotalFigure = (name: MachineryTotalFigure, typed: string) => (current: CostDraft): CostDraft => ({ ...current, figures: withFigure(current.figures, name, typed) });

function figureNumbers<K extends string>(texts: FigureTexts): { figures?: Partial<Record<K, number>> } {
  const numbers = Object.entries(texts).flatMap(([name, text]) => {
    const value = parseDecimal(text);
    return value === null ? [] : [[name, value] as const];
  });
  return numbers.length ? { figures: Object.fromEntries(numbers) as Partial<Record<K, number>> } : {};
}

/** The draft of what the server holds; a field typed as a formula reads back as typed. */
const costDraftOf = (cost: MachineryCostDto): CostDraft => withFormulaTexts({
  item: { ...textsOf(cost.item), figures: figureTexts(cost.item.figures) },
  attachments: cost.attachments.map((row) => ({ ...textsOf(row), figures: figureTexts(row.figures) })),
  rounding: cost.rounding,
  indexation: cost.indexation ? textsOf(cost.indexation) : null,
  ageFormula: cost.ageFormula ?? null,
  figures: figureTexts(cost.figures),
}, cost.formulas);

function costOf(draft: CostDraft, conservationTwice: boolean): MachineryCostDto {
  const cost: MachineryCostDto = {
    item: {
      ...numbersOf(draft.item as unknown as Texts<MachineryItemDto>, EMPTY_MACHINERY_ITEM),
      ...(draft.item.exchangeRateApplies === false ? { exchangeRateApplies: false } : {}),
      ...figureNumbers<MachineryCostFigure>(draft.item.figures),
    },
    attachments: draft.attachments.map((row, index) => ({
      ...numbersOf(row as unknown as Texts<MachineryAttachmentDto>, emptyAttachment(index)),
      ...figureNumbers<MachineryAttachmentFigure>(row.figures),
    })),
    rounding: draft.rounding,
    conservationTwice,
    indexation: draft.indexation ? { ...numbersOf(draft.indexation, EMPTY_MACHINERY_INDEXATION), enabled: true } : null,
    ageFormula: draft.ageFormula,
    ...figureNumbers<MachineryTotalFigure>(draft.figures),
  };
  return { ...cost, formulas: collectFormulas({ item: draft.item, attachments: draft.attachments, figures: draft.figures }, cost) };
}

/** What can be saved: attachments still being written (no reference) wait in the draft, and their formulas with them. */
const costPayloadOf = (cost: MachineryCostDto): MachineryCostDto => {
  const kept = withRef(cost.attachments);
  return { ...cost, attachments: kept.map((index) => cost.attachments[index]), formulas: renumberFormulas(cost.formulas ?? {}, "attachments", kept) };
};

/** A datum in its cell of the table of the dictamen: framed as a field, the appraiser's among the gray figures. */
const CAPTURE_CELL = "border-input bg-background text-xs";
const shownRate = (value: number) => `${(value * 100).toLocaleString("es-MX", { maximumFractionDigits: 2 })}%`;
const shownNumber = (text: string, format: (value: number) => string) => {
  const value = parseDecimal(text);
  return value === null ? undefined : format(value);
};
const row0 = (table: Parameters<typeof machineryCostTableId>[0]) => generatedRowIds(machineryCostTableId(table), 1)[0];
const column = generatedColumnId;
const shownFactor = (value: number) => value.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const shownYears = (value: number) => value.toLocaleString("es-MX", { maximumFractionDigits: 2 });
/** What a figure of the system says in its tooltip: typed over or the calculation's (the calculation warns, it never blocks). */
const FIGURE_TYPED_HINT = "Escrita por ti sobre la fórmula del sistema: el cálculo sigue con ella. Vacíala, o «Fórmula del sistema» en la barra, para volver a la del sistema.";
const FIGURE_SYSTEM_HINT = "La calcula el sistema: escribe un valor o una fórmula para sustituirla; vacíala para volver a la del sistema.";

/** The mark of a figure typed over the system's, in sight over any shade (the boxes' figures take their row's letter). */
function TypedMark({ typed }: { typed: string | undefined }) {
  if (!typed?.trim()) return null;
  return <PenLine className="pointer-events-none absolute top-0.5 left-0.5 size-2.5 text-blue-600" aria-label="Cifra escrita sobre la fórmula del sistema" data-figure-typed="" />;
}

/**
 * A figure the cost calculation gives, open to be written over as in Excel
 * (video 9.17, 00:00–02:25: «debería estar editable, por si alguien quiere
 * reescribir la fórmula… no dejárselos bloqueados en nada de los cálculos»):
 * it shows the calculation's figure; what is typed (a number or a formula)
 * takes its place, in blue, and the rest is calculated with it; emptied, the
 * system's formula is back.
 */
function FigureCell<F extends string>(props: {
  at: { table: string; row: string; column: string } | { table: string; box: string };
  label: string;
  readOnly: boolean;
  typed: string | undefined;
  given: string;
  formulaKey: string;
  /** The figure written over, given back with what was typed. */
  figure: F;
  /** Where the figure comes from, when it is not what its column says. */
  hint?: string;
  onCommit: (figure: F, text: string) => void;
}) {
  const typed = props.typed ?? "";
  const commit = (text: string) => props.onCommit(props.figure, text);
  return (
    <CaptureSlot at={props.at}>
      <span className="relative block w-full">
        <CommitCell
          ariaLabel={props.label}
          className={cn(CAPTURE_CELL, "text-right", typed.trim() && "text-blue-700")}
          numeric
          computed={!typed.trim()}
          noFill="computed"
          formulaKey={props.formulaKey}
          disabled={props.readOnly}
          value={typed}
          display={props.given}
          title={[props.hint, typed.trim() ? FIGURE_TYPED_HINT : FIGURE_SYSTEM_HINT].filter(Boolean).join(" ")}
          onCommit={commit}
        />
        <TypedMark typed={typed} />
      </span>
    </CaptureSlot>
  );
}

type CostTableName = Parameters<typeof machineryCostTableId>[0];

/** «V.R.N. unitario» with the indexation on: it is not the quotation in pesos of its row. */
const INDEXED_UNIT_HINT = "Viene de la indexación: V.R.N. ajustado en pesos por «Otro».";

/** The figures of an attachment the calculation gives, in their columns of «V.N.R. de piezas especiales y aditamentos». */
const ATTACHMENT_FIGURES: Array<{ name: MachineryAttachmentFigure; place: number; label: string; shown: (value: number) => string }> = [
  { name: "expensesRate", place: 4, label: "Σ Gastos", shown: shownRate },
  { name: "installedValue", place: 5, label: "V.R.N. instalado", shown: money },
  { name: "remainingLife", place: 8, label: "VUR", shown: shownYears },
  { name: "ageFactor", place: 9, label: "FEd", shown: shownFactor },
  { name: "resultantFactor", place: 14, label: "FRe", shown: shownFactor },
  { name: "value", place: 15, label: "V.N.R. unitario instalado", shown: money },
];

/** A datum of the cost in its cell of the table of the dictamen. */
function CostCell(props: {
  table: CostTableName;
  rowId: string;
  columnId: string;
  readOnly: boolean;
  label: string;
  value: string;
  numeric?: boolean;
  display?: string;
  placeholder?: string;
  title?: string;
  formulaKey?: string;
  onCommit: (text: string) => void;
}) {
  return (
    <CaptureSlot at={{ table: machineryCostTableId(props.table), row: props.rowId, column: props.columnId }}>
      <CommitCell
        ariaLabel={props.label}
        className={cn(CAPTURE_CELL, props.numeric && "text-right")}
        disabled={props.readOnly}
        numeric={props.numeric}
        value={props.value}
        display={props.display}
        placeholder={props.placeholder}
        title={props.title}
        formulaKey={props.formulaKey}
        onCommit={props.onCommit}
      />
    </CaptureSlot>
  );
}

/**
 * The cost approach of a machinery valuation, captured in the tables of its
 * block as the market is (video 9.9: «yo espero encontrar algo así: que todo
 * es editable, son tablas, son subbloques»), in the order of the book's sheet
 * «V. ENF. FÍSICO O DE COSTOS»: identification, quotation, the optional V.R.N.
 * by indexation, expenses, depreciation and attachments. The panel keeps its
 * state, saving and undo; what it configures (the indexation, the FEd
 * formula) sits in «Configuración de la sección».
 */
export function MachineryCostPanel(props: PanelProps & { subjectLife?: MachinerySubjectLife | null }) {
  const { calculation, setCalculation, loadError } = useMachineryCalculation(props.valuationId, props.readOnly, props.onCalculation);
  if (!calculation) return <PanelStatus loadError={loadError} />;
  return (
    <CostForm
      valuationId={props.valuationId}
      readOnly={props.readOnly || calculation.locked}
      calculation={calculation}
      onSaved={setCalculation}
      vehicle={props.vehicle}
      subjectLife={props.subjectLife ?? null}
    />
  );
}

/** The draft to start from: the age and useful life «Datos» already has fill the item's while it has none (video 9.11). */
function initialDraft(cost: MachineryCostDto, life: MachinerySubjectLife | null): CostDraft {
  const draft = costDraftOf(cost);
  if (!life) return draft;
  return {
    ...draft,
    item: {
      ...draft.item,
      age: draft.item.age.trim() || life.age === null ? draft.item.age : String(life.age),
      usefulLife: draft.item.usefulLife.trim() || life.usefulLife === null ? draft.item.usefulLife : String(life.usefulLife),
    },
  };
}

function CostForm({ valuationId, readOnly, calculation, onSaved, vehicle = false, subjectLife }: FormProps & { subjectLife: MachinerySubjectLife | null }) {
  const { conservationTwice } = calculation.cost;
  const [draft, setDraft] = useState(() => initialDraft(calculation.cost, subjectLife));
  const { saving, saveError, enqueueSave } = useMachinerySave("cost", valuationId, costPayloadOf(costOf(costDraftOf(calculation.cost), conservationTwice)), onSaved);
  const confirmDelete = useConfirmDelete();

  const cost = costOf(draft, conservationTwice);
  const input = toMachineryCostEngineInput(cost);
  const result = input.ok ? computeMachineryCost(input.input) : null;

  const save = (next: MachineryCostDto) => {
    if (!readOnly) void enqueueSave(costPayloadOf(next));
  };
  const history = useDraftHistory<CostDraft>({
    apply: (target) => {
      setDraft(target);
      save(costOf(target, conservationTwice));
    },
    cellElement: () => null,
  });
  // The draft the latest render read: the callbacks of the cells run after it.
  const latest = useRef(draft);
  useLayoutEffect(() => {
    latest.current = draft;
  });
  /** One change of the capture: shown, saved and a step of the panel's «Deshacer». */
  const change = (update: (current: CostDraft) => CostDraft) => {
    const before = latest.current;
    const next = update(before);
    if (JSON.stringify(next) === JSON.stringify(before)) return;
    history.record(before, null);
    latest.current = next;
    setDraft(next);
    save(costOf(next, conservationTwice));
  };
  const setItem = (patch: Partial<ItemTexts>) => change((current) => ({ ...current, item: { ...current.item, ...patch } }));
  const setAttachment = (index: number, patch: Partial<AttachmentTexts>) =>
    change((current) => ({ ...current, attachments: current.attachments.map((row, at) => (at === index ? { ...row, ...patch } : row)) }));
  // A reference the save would refuse is not sent: the capture goes on saving and the cell keeps the one it had (QA, 16 Dec 2026).
  const setAttachmentRef = (index: number, typed: string) => {
    const problem = machineryRefProblem(typed, latest.current.attachments.flatMap((row, at) => (at === index ? [] : [row.ref])));
    if (problem) {
      toast.error(problem, { id: "machinery-ref", duration: 12_000 });
      return;
    }
    setAttachment(index, { ref: typed.trim() });
  };
  const setItemFigure = (name: MachineryCostFigure, typed: string) => change(withItemFigure(name, typed));
  const setAttachmentFigure = (index: number, name: MachineryAttachmentFigure, typed: string) => change(withAttachmentFigure(index, name, typed));
  const setTotalFigure = (name: MachineryTotalFigure, typed: string) => change(withTotalFigure(name, typed));
  const setIndexation = (patch: Partial<IndexationTexts>) =>
    change((current) => ({ ...current, indexation: { ...(current.indexation ?? textsOf(EMPTY_MACHINERY_INDEXATION)), ...patch } }));
  /** The rating fills the item's FCo with the table's factor (question 3, 9 Oct 2026) unless the appraiser typed a different one, which stays. */
  const setRating = (rating: string) => change((current) => {
    const typed = parseDecimal(current.item.conservation);
    const fromRating = conservationFromRating(parseDecimal(rating));
    const keepsTable = current.item.conservation.trim() === "" || conservationFollowsRating(typed, parseDecimal(current.item.rating));
    const conservation = keepsTable && fromRating !== null ? String(fromRating) : current.item.conservation;
    return { ...current, item: { ...current.item, rating, conservation } };
  });

  // The pages of the cost approach as the capture holds them now: their tables are where it is captured.
  const pagesDraft = useDeferredValue(draft);
  const capturePages = useMemo((): CapturePages => {
    const live = costOf(pagesDraft, conservationTwice);
    const liveInput = toMachineryCostEngineInput(live);
    return {
      blocks: machineryCostBlocks(live, liveInput.ok ? computeMachineryCost(liveInput.input) : null, { vehicle, capture: true }),
      placeholderIds: COST_TEMPLATE_BLOCK_IDS,
      unprintedReason: liveInput.ok ? null : `${liveInput.reason} Mientras tanto el dictamen imprime la estructura con «—».`,
    };
  }, [pagesDraft, conservationTwice, vehicle]);
  usePublishCapturePages(capturePages);

  const itemText = (table: CostTableName, place: number, key: keyof MachineryItemDto & string, label: string) =>
    <CostCell key={`${table}:${row0(table)}:${column(place)}`} table={table} rowId={row0(table)} columnId={column(place)} readOnly={readOnly} label={label} value={String(draft.item[key] ?? "")} onCommit={(text) => setItem({ [key]: text.trim() } as Partial<ItemTexts>)} />;
  const itemNumber = (table: CostTableName, place: number, key: keyof MachineryItemDto & string, label: string, options: { display?: (value: number) => string; placeholder?: string; title?: string } = {}) => {
    const text = String(draft.item[key] ?? "");
    return <CostCell key={`${table}:${row0(table)}:${column(place)}`} table={table} rowId={row0(table)} columnId={column(place)} readOnly={readOnly} label={label} value={text} numeric formulaKey={`maquinaria-costos:${key}`} display={options.display ? shownNumber(text, options.display) : undefined} placeholder={options.placeholder} title={options.title} onCommit={(typed) => setItem({ [key]: typed } as Partial<ItemTexts>)} />;
  };

  const useLabel = vehicle ? "Kilometraje" : "Horas";
  const itemFactors = machineryItemFactors({ conservationTwice });
  const usesRating = ageFormulaUsesRating(draft.ageFormula);
  const attachmentRows = generatedRowIds(machineryCostTableId("aditamentos"), draft.attachments.length);
  const attachmentValueRows = generatedRowIds(machineryCostTableId("aditamentos-vnr"), draft.attachments.length);
  const exchangeText = draft.item.exchangeRateApplies === false ? "No aplica" : draft.item.exchangeRate;
  const lastTable = machineryCostTableId("aditamentos-vnr");
  const computedAttachments = new Map(result?.attachments.map((row) => [row.ref, row]) ?? []);

  const addAttachment = () => change((current) => ({ ...current, attachments: [...current.attachments, { ...textsOf(emptyAttachment(current.attachments.length)), figures: {} }] }));
  /** A figure of the item the calculation gives, in its cell, open to be written over. */
  const itemFigure = (table: CostTableName, place: number, name: MachineryCostFigure, label: string, given: string, hint?: string) => (
    <FigureCell
      key={`${table}:${row0(table)}:${column(place)}`}
      at={{ table: machineryCostTableId(table), row: row0(table), column: column(place) }}
      label={label}
      readOnly={readOnly}
      typed={draft.item.figures[name]}
      given={given}
      formulaKey={`maquinaria-costos:${table}:figures.${name}`}
      onCommit={setItemFigure}
      figure={name}
      hint={hint}
    />
  );
  const removeAttachment = (index: number) => {
    const before = latest.current;
    change((current) => ({ ...current, attachments: current.attachments.filter((_, at) => at !== index) }));
    toast.success(`Aditamento ${before.attachments[index]?.ref || index + 1} eliminado.`, {
      description: "Deshacer (o Ctrl+Z en el cálculo) lo regresa.",
      duration: 15000,
      action: { label: "Deshacer", onClick: () => change(() => before) },
    });
  };

  return (
    <PanelFrame
      titleId="machinery-cost-title"
      inBlock
      title="Cálculo del enfoque de costos de maquinaria y equipo"
      saving={saving}
      saveError={saveError}
      locked={calculation.locked}
      onBlur={() => save(costOf(latest.current, conservationTwice))}
      onKeyDown={(event) => history.onKeyDown(event, latest.current)}
      actions={!readOnly ? (
        <span className="ml-auto inline-flex flex-wrap items-center gap-1" role="group" aria-label="Deshacer y rehacer del cálculo">
          <ConfigHint label="Cómo se captura este enfoque">
            <span data-machinery-cost-note="">
              Todo se captura abajo, en las tablas del enfoque de costos y en el orden de tu formato: identificación del bien, cotización (clic en la opción para marcarla),
              V.R.N. unitario, V.R.N. por indexación si lo activas aquí, gastos, V.N.R. con sus factores y aditamentos. Las celdas en blanco son tuyas y las grises las
              calcula el sistema. En «Tipo de cambio» escribe «No aplica» si la cotización es nacional.
            </span>
          </ConfigHint>
          <Button type="button" size="sm" variant="ghost" disabled={!history.canUndo} title="Deshacer el último cambio del cálculo (Ctrl+Z)" onClick={() => history.undo(latest.current)}>
            <Undo2 data-icon="inline-start" /> {CALCULATION_UNDO_LABEL}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={!history.canRedo} title="Rehacer (Ctrl+Y)" onClick={() => history.redo(latest.current)}>
            <Redo2 data-icon="inline-start" /> {CALCULATION_REDO_LABEL}
          </Button>
        </span>
      ) : null}
    >
      {/* «Configuración de la sección»: what does not print here, the indexation and the FEd formula. */}
      <CaptureSlot at={{ table: SECTION_CONFIG_SLOT, part: "before" }} fallback>
        <div className="grid gap-2 text-xs" data-machinery-cost-config="">
          <label className="inline-flex w-fit items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              disabled={readOnly}
              checked={draft.indexation !== null}
              onChange={(event) => change((current) => ({ ...current, indexation: event.target.checked ? textsOf(EMPTY_MACHINERY_INDEXATION) : null }))}
              data-machinery-indexation-toggle=""
            />
            Calcular el V.R.N. por indexación (bienes antiguos)
            <ConfigHint label="V.R.N. por indexación">
              Agrega el subbloque «Valor de reposición nuevo por indexación»: el precio sugerido por el fabricante por el índice de costo actual entre el del año de origen, por el tipo de cambio.
              Ese V.R.N. ajustado sustituye al de la cotización y la depreciación sigue de él. Apágalo para volver a la cotización; lo capturado se pierde, «Deshacer» lo regresa.
            </ConfigHint>
          </label>
          <MachineryAgeFormulaConfig
            id="machinery-cost-age-formula"
            value={draft.ageFormula}
            readOnly={readOnly}
            onChange={(ageFormula) => change((current) => ({ ...current, ageFormula: ageFormula.method === "rossHeidecke" ? null : ageFormula }))}
          />
        </div>
      </CaptureSlot>

      {/* V.1 Identificación del bien. */}
      {itemText("identificacion", 0, "name", "Nombre del bien")}
      {itemText("identificacion", 1, "brand", "Marca")}
      {itemText("identificacion", 2, "model", "Modelo")}
      {itemText("identificacion", 3, "serial", "No. de serie")}
      {itemText("identificacion", 4, "engineNumber", "No. de motor")}
      {itemText("identificacion", 5, "plate", "No. de matrícula")}
      {itemText("estado", 0, "other", "Otro")}
      {itemText("estado", 1, "hours", useLabel)}
      {itemText("estado", 2, "physicalState", "Estado físico")}
      {itemText("estado", 3, "deficiencies", "Deficiencias")}
      {itemText("estado", 4, "attachmentsNote", "Piezas especiales / aditamentos")}
      {itemText("estado", 5, "notes", "Notas")}

      {/* V.2 Cotización: the four options of the book; a click marks one (video 9.9, 05:46: «que se marque el que se seleccione»). */}
      {QUOTATION_KINDS.map((kind, place) => {
        const marked = draft.item.quotationKind === kind;
        return (
          <CaptureSlot key={kind} at={{ table: machineryCostTableId("cotizacion"), row: row0("cotizacion"), column: column(place) }}>
            <button
              type="button"
              disabled={readOnly}
              aria-pressed={marked}
              aria-label={`Cotización: ${kind}`}
              data-quotation-kind={kind}
              className={cn("h-7 w-full rounded-sm border text-xs tabular-nums transition-colors motion-reduce:transition-none", marked ? "border-primary bg-primary/10 font-semibold" : "border-dashed border-input bg-background text-muted-foreground hover:bg-muted")}
              onClick={() => setItem({ quotationKind: marked ? "" : kind })}
            >
              {marked ? "( X )" : "(   )"}
            </button>
          </CaptureSlot>
        );
      })}
      {itemText("vrn-unitario", 0, "supplier", "Proveedor")}
      {itemText("vrn-unitario", 1, "contact", "Teléfono / email")}
      {itemText("vrn-unitario", 2, "originCountry", "País de origen")}
      {itemNumber("vrn-unitario", 3, "quotedPrice", "Costo en moneda de origen", { display: money })}
      <CostCell key={`vrn-unitario:${row0("vrn-unitario")}:${column(4)}`} table="vrn-unitario" rowId={row0("vrn-unitario")} columnId={column(4)} readOnly={readOnly} label="Tipo de cambio" value={exchangeText} placeholder="1 o «No aplica»" title="Pesos por unidad de la moneda de la cotización. Escribe «No aplica» si la cotización es nacional: se imprime así y la cotización se toma en pesos." onCommit={(typed) => {
          if (NOT_APPLICABLE_TEXT.test(typed)) {
            setItem({ exchangeRateApplies: false, exchangeRate: "1" });
            return;
          }
          const value = parseDecimal(typed);
          if (value === null && typed.trim()) {
            toast.warning("El tipo de cambio es un número, o «No aplica» si la cotización es nacional.");
            return;
          }
          setItem({ exchangeRateApplies: undefined, exchangeRate: typed.trim() || "1" });
        }}
      />
      {itemText("vrn-unitario", 5, "quotationDate", "Fecha de actualización")}
      {itemNumber("vrn-unitario", 7, "otherFactor", "Otro (factor)")}
      {/* What the calculation gives in its tables is written over in its own cell (video 9.17, 00:00). */}
      {result ? (
        <Fragment key="cifras-vrn">
          {/* With the indexation on, the quotation in pesos is D×E, the table's (QA of 6 Dec 2026), and the V.R.N. the indexation's. */}
          {result.item.indexation
            ? itemFigure("vrn-unitario", 8, "newReplacementValue", "V.R.N. unitario (de la indexación)", money(result.item.newReplacementValue), INDEXED_UNIT_HINT)
            : null}
          {([
            ...(result.item.indexation ? [] : [
              ["vrn-unitario", 6, "quotedMxn", "Valor de cotización en MXN", money(result.item.quotedMxn)],
              ["vrn-unitario", 8, "newReplacementValue", "V.R.N. unitario", money(result.item.newReplacementValue)],
            ] as const),
            ["vrn-instalado", 6, "expensesRate", "Suma de gastos", shownRate(result.item.expensesRate)],
            ["vrn-instalado", 7, "installedValue", "V.R.N. instalado", money(result.item.installedValue)],
            ["vnr", 4 + itemFactors.length, "resultantFactor", "FRe del bien", shownFactor(result.item.resultantFactor)],
            ["vnr", 5 + itemFactors.length, "value", "V.N.R. unitario instalado", money(result.item.value)],
          ] as const).map(([table, place, name, label, given]) => itemFigure(table, place, name, label, given))}
          <FigureCell
            at={{ table: machineryCostTableId("vnr"), box: "vnr.0" }}
            label="Valor neto de reposición del bien (V.N.R.)"
            readOnly={readOnly}
            typed={draft.item.figures.value}
            given={money(result.item.value)}
            formulaKey="maquinaria-costos:recuadro:figures.value"
            figure="value"
            onCommit={setItemFigure}
          />
        </Fragment>
      ) : null}

      {/* V.R.N. por indexación, when it is on. */}
      {draft.indexation ? (
        <Fragment key="indexacion">
          <CostCell key={`indexacion:${row0("indexacion")}:${column(0)}`} table="indexacion" rowId={row0("indexacion")} columnId={column(0)} readOnly={readOnly} label="Precio de venta sugerido por fabricante" value={draft.indexation.price} numeric display={shownNumber(draft.indexation.price, money)} placeholder={draft.item.quotedPrice ? `${money(parseDecimal(draft.item.quotedPrice) ?? 0)} (cotización)` : undefined} title="En la moneda de la cotización; vacío, el costo en moneda de origen" onCommit={(price) => setIndexation({ price })} />
          <CostCell key={`indexacion:${row0("indexacion")}:${column(1)}`} table="indexacion" rowId={row0("indexacion")} columnId={column(1)} readOnly={readOnly} label="Año de origen" value={draft.indexation.originYear} placeholder="1966" onCommit={(originYear) => setIndexation({ originYear: originYear.trim() })} />
          <CostCell key={`indexacion:${row0("indexacion")}:${column(2)}`} table="indexacion" rowId={row0("indexacion")} columnId={column(2)} readOnly={readOnly} label="Índice de costo del año de origen" value={draft.indexation.originIndex} numeric onCommit={(originIndex) => setIndexation({ originIndex })} />
          <CostCell key={`indexacion:${row0("indexacion")}:${column(3)}`} table="indexacion" rowId={row0("indexacion")} columnId={column(3)} readOnly={readOnly} label="Año actual" value={draft.indexation.currentYear} placeholder="2026" onCommit={(currentYear) => setIndexation({ currentYear: currentYear.trim() })} />
          <CostCell key={`indexacion:${row0("indexacion")}:${column(4)}`} table="indexacion" rowId={row0("indexacion")} columnId={column(4)} readOnly={readOnly} label="Índice de costo actual" value={draft.indexation.currentIndex} numeric onCommit={(currentIndex) => setIndexation({ currentIndex })} />
          {result?.item.indexation ? itemFigure("indexacion", 5, "indexFactor", "Factor de indexación", shownFactor(result.item.indexation.factor)) : null}
          {result?.item.indexation ? itemFigure("indexacion", 6, "indexPrice", "Precio ajustado a la fecha", money(result.item.indexation.adjustedPrice)) : null}
          {result?.item.indexation ? itemFigure("indexacion", 8, "quotedMxn", "V.R.N. ajustado en pesos", money(result.item.quotedMxn)) : null}
        </Fragment>
      ) : null}

      {/* V.R.N. instalado: the expenses as fractions of the quotation. */}
      {MACHINERY_EXPENSES.map((expense, place) => itemNumber("vrn-instalado", place, expense.key, expense.label, { display: shownRate, title: "Fracción de la cotización: 0.02 o 2 %" }))}
      <CaptureSlot at={{ table: machineryCostTableId("vrn-instalado"), part: "notes" }}>
        <CommitCell
          ariaLabel="Notas de los gastos"
          className={CAPTURE_CELL}
          disabled={readOnly}
          value={draft.item.expensesNotes}
          placeholder="Notas de los gastos (se imprimen bajo la tabla)"
          onCommit={(expensesNotes) => setItem({ expensesNotes: expensesNotes.trim() })}
        />
      </CaptureSlot>

      {/* V.N.R.: maintenance, age, useful life, the rating under FEd and the factors. */}
      {itemText("vnr", 0, "maintenanceKind", "Tipo de mantenimiento")}
      {itemNumber("vnr", 1, "age", "Edad (años)", { title: subjectLife?.age !== null && subjectLife ? `En I–III. Datos: ${subjectLife.age}` : undefined })}
      {itemNumber("vnr", 2, "usefulLife", "Vida útil total (años)", { title: subjectLife?.usefulLife !== null && subjectLife ? `En I–III. Datos: ${subjectLife.usefulLife}` : undefined })}
      <CaptureSlot at={{ table: machineryCostTableId("vnr"), row: row0("vnr"), column: column(3) }}>
        <span className="relative grid w-full gap-0.5">
          <TypedMark typed={draft.item.figures.ageFactor} />
          {result ? (
            <CommitCell
              ariaLabel="Factor de edad FEd del bien"
              className={cn(CAPTURE_CELL, "text-right", draft.item.figures.ageFactor?.trim() && "text-blue-700")}
              numeric
              computed={!draft.item.figures.ageFactor?.trim()}
              noFill="computed"
              formulaKey="maquinaria-costos:vnr:figures.ageFactor"
              disabled={readOnly}
              value={draft.item.figures.ageFactor ?? ""}
              display={result.item.ageFactor.toFixed(4)}
              title={draft.item.figures.ageFactor?.trim() ? FIGURE_TYPED_HINT : FIGURE_SYSTEM_HINT}
              onCommit={(typed) => setItemFigure("ageFactor", typed)}
            />
          ) : <span className="px-1 text-right text-xs tabular-nums text-muted-foreground italic">—</span>}
          {usesRating ? <RatingSelect compact label="Calificación de conservación del bien" value={draft.item.rating} onChange={setRating} /> : null}
        </span>
      </CaptureSlot>
      {itemFactors.map((factor, index) => itemNumber("vnr", 4 + index, factor.key, factor.label))}

      {/* Piezas especiales / aditamentos: one row of each table per attachment. */}
      {draft.attachments.map((row, index) => {
        const rowId = attachmentRows[index];
        const valueRowId = attachmentValueRows[index];
        const name = row.ref || String(index + 1);
        const text = (place: number, key: keyof MachineryAttachmentDto & string, label: string) =>
          <CostCell key={`aditamentos:${rowId}:${column(place)}`} table="aditamentos" rowId={rowId} columnId={column(place)} readOnly={readOnly} label={`${label}, aditamento ${name}`} value={String(row[key] ?? "")} onCommit={(typed) => (key === "ref" ? setAttachmentRef(index, typed) : setAttachment(index, { [key]: typed.trim() }))} />;
        const number = (table: "aditamentos" | "aditamentos-vnr", place: number, key: keyof MachineryAttachmentDto & string, label: string, display?: (value: number) => string) => {
          const value = String(row[key] ?? "");
          return <CostCell key={`${table}:${table === "aditamentos" ? rowId : valueRowId}:${column(place)}`} table={table} rowId={table === "aditamentos" ? rowId : valueRowId} columnId={column(place)} readOnly={readOnly} label={`${label}, aditamento ${name}`} value={value} numeric display={display ? shownNumber(value, display) : undefined} formulaKey={`maquinaria-costos:aditamento:${index}:${key}`} onCommit={(typed) => setAttachment(index, { [key]: typed })} />;
        };
        return (
          <Fragment key={index}>
            {text(0, "ref", "Referencia")}
            {text(1, "description", "Aditamento")}
            {text(2, "brand", "Marca")}
            {text(3, "supplier", "Proveedor")}
            {text(4, "source", "Fuente")}
            {number("aditamentos", 5, "quotedPrice", "Cotización en MXN", money)}
            <CaptureSlot at={{ table: machineryCostTableId("aditamentos"), row: rowId, column: column(6) }}>
              <select
                aria-label={`Cotización, aditamento ${name}`}
                disabled={readOnly}
                className="h-7 w-full rounded-md border border-input bg-background px-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                value={row.quotationKind}
                onChange={(event) => setAttachment(index, { quotationKind: event.target.value })}
              >
                <option value="">—</option>
                {QUOTATION_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
              </select>
            </CaptureSlot>
            {!readOnly ? (
              <CaptureSlot at={{ table: machineryCostTableId("aditamentos"), row: rowId }}>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="text-destructive"
                  aria-label={`Eliminar el aditamento ${name}`}
                  onClick={() => confirmDelete({
                    title: `¿Eliminar el aditamento ${name}?`,
                    description: "Se quita con su depreciación. Puedes regresarlo con «Deshacer» en el aviso o con Ctrl+Z en el cálculo.",
                    confirmLabel: "Eliminar aditamento",
                    onConfirm: () => removeAttachment(index),
                  })}
                >
                  <Trash2 />
                </Button>
              </CaptureSlot>
            ) : null}
            {number("aditamentos-vnr", 1, "fees", "F.E.E.S.", shownRate)}
            {number("aditamentos-vnr", 2, "engineering", "Gastos de ingeniería", shownRate)}
            {number("aditamentos-vnr", 3, "installation", "Gastos de instalación", shownRate)}
            {number("aditamentos-vnr", 6, "age", "Edad")}
            {number("aditamentos-vnr", 7, "usefulLife", "VUT")}
            {number("aditamentos-vnr", 10, "conservation", "FCo")}
            {number("aditamentos-vnr", 11, "maintenance", "FMt")}
            {number("aditamentos-vnr", 12, "technological", "Obs. Tecno")}
            {number("aditamentos-vnr", 13, "economic", "Obs. Eco")}
            {computedAttachments.get(row.ref) ? ATTACHMENT_FIGURES.map((item) => {
              const given = computedAttachments.get(row.ref)![item.name];
              return (
                <FigureCell
                  key={`aditamentos-vnr:${valueRowId}:${column(item.place)}`}
                  at={{ table: machineryCostTableId("aditamentos-vnr"), row: valueRowId, column: column(item.place) }}
                  label={`${item.label}, aditamento ${name}`}
                  readOnly={readOnly}
                  typed={row.figures[item.name]}
                  given={item.shown(given)}
                  formulaKey={`maquinaria-costos:aditamento:${index}:figures.${item.name}`}
                  figure={item.name}
                  onCommit={(name, typed) => setAttachmentFigure(index, name, typed)}
                />
              );
            }) : null}
          </Fragment>
        );
      })}
      {!readOnly ? (
        <CaptureSlot at={{ table: machineryCostTableId("aditamentos"), part: "footer" }}>
          <Button type="button" size="sm" variant="outline" className="w-fit" onClick={addAttachment} data-machinery-add-attachment="">
            <Plus data-icon="inline-start" /> Agregar aditamento
          </Button>
        </CaptureSlot>
      ) : null}

      {result && result.attachments.length ? (
        <FigureCell
          at={{ table: lastTable, box: "aditamentos.0" }}
          label="Total V.N.R. de piezas especiales / aditamentos"
          readOnly={readOnly}
          typed={draft.figures.attachmentsTotal}
          given={money(result.attachmentsTotal)}
          formulaKey="maquinaria-costos:recuadro:figures.attachmentsTotal"
          figure="attachmentsTotal"
          onCommit={setTotalFigure}
        />
      ) : null}
      {/* The physical value with its rounding, in the box that closes the page: written over too (video 9.17, 01:20). */}
      <CaptureSlot at={{ table: lastTable, box: "valor.valor" }}>
        {result ? (
          <RoundingMenu label="valor físico" value={draft.rounding} readOnly={readOnly} onChange={(rounding) => change((current) => ({ ...current, rounding }))}>
            <span className="relative min-w-28 font-semibold" data-physical-value="">
              <CommitCell
                ariaLabel="Valor físico del bien V.N.R."
                className={cn(CAPTURE_CELL, "text-right font-semibold text-foreground", draft.figures.physicalValue?.trim() && "text-blue-700")}
                numeric
                computed={!draft.figures.physicalValue?.trim()}
                noFill="computed"
                formulaKey="maquinaria-costos:recuadro:figures.physicalValue"
                disabled={readOnly}
                value={draft.figures.physicalValue ?? ""}
                display={money(result.physicalValue)}
                title={draft.figures.physicalValue?.trim() ? FIGURE_TYPED_HINT : FIGURE_SYSTEM_HINT}
                onCommit={(typed) => setTotalFigure("physicalValue", typed)}
              />
              <TypedMark typed={draft.figures.physicalValue} />
            </span>
          </RoundingMenu>
        ) : null}
      </CaptureSlot>
      {!input.ok ? (
        <CaptureSlot at={{ table: lastTable, part: "after" }} fallback>
          <p className="text-sm text-muted-foreground" data-machinery-cost-reason="">{input.reason}</p>
        </CaptureSlot>
      ) : null}
    </PanelFrame>
  );
}
