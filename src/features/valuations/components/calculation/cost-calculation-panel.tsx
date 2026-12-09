"use client";

import { Link2, Link2Off, Loader2, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { Fragment, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import {
  CONSERVATION_CRITERIA,
  CONSERVATION_CRITERION_LABELS,
  CONSERVATION_RATINGS,
  DEFAULT_COST_ROUNDING,
  DEFAULT_EXTRA_VALUE_LABEL,
  MAX_COST_EXTRA_VALUES,
  LAND_FACTORS,
  MAX_CONSERVATION_OPTIONS,
  MAX_EXTRA_DEMERIT_FACTORS,
  constructionCostOf,
  conservationCriterionOf,
  conservationCriterionOfColumns,
  followConservationCriterion,
  conservationText,
  readConservationText,
  readInstallationShare,
  costColumnsOf,
  costEngineConfig,
  emptyConstructionCost,
  exhaustedLifeNote,
  emptyInstallation,
  findConstructionType,
  installationHasData,
  missingCostFields,
  landReferenceArea,
  landReferencePlaceholder,
  landUnitValue,
  toCostEngineInput,
  typesToAdd,
  withConstructionType,
  COST_BOX_AMOUNTS,
  type ConservationCriterion,
  type ConservationCriterionDto,
  type ConstructionCostDto,
  type CostBoxAmount,
  type CostCalculationDto,
  type CostColumnsDto,
  type CostLandDto,
  type CostRoundingDto,
  type ConstructionTypeDto,
  type DemeritColumnsDto,
  type IndirectDto,
  type InstallationDto,
  type LandFactorKey,
  type LandFigure,
  type RowFigure,
  ROW_FIGURES,
} from "@/features/valuations/calculation/cost-types";
import { computeCostApproach, demeritPreview, type CostApproachResult } from "@/features/valuations/engine/costs";
import { money } from "@/features/valuations/calculation/generated-content";
import { nextCaptureRef } from "@/features/valuations/calculation/construction-capture";
import { Trace } from "@/features/valuations/engine/trace";
import { parseDecimal } from "@/features/valuations/calculation/free-formula";
import { isFormulaText } from "@/features/valuations/services/formula-references";
import { collectFormulas, withFormulaTexts, type CapturedFormulas } from "@/features/valuations/calculation/captured-formulas";
import type { CapturePages } from "@/features/valuations/calculation/capture-display";
import {
  COST_BOX_PLACES,
  COST_PHYSICAL_VALUE_BOX,
  costBoxText,
  costPartRowId,
  COST_TEMPLATE_BLOCK_IDS,
  costCaptureColumns,
  costExtraValueRowId,
  costDocumentBlocks,
  costIndirectOrder,
  costPhysicalValueTable,
} from "@/features/valuations/calculation/cost-document";
import { SurfacePowerSelect } from "./calculation-controls";
import { LIVE_TEXT_DELAY } from "./commit-cell";
import { ConservationRatingSelect } from "./conservation-rating-select";
import type { RoundingDigits } from "@/features/valuations/engine/config";
import { RoundingMenu } from "./rounding-menu";
import { CALC_RESULT } from "./calculation-table-style";
import { ApproachLeftOutNotice, ApproachRemoval, type ApproachInReport } from "./approach-removal";
import { CaptureRowActions, CaptureSlot, SECTION_CONFIG_SLOT, captureSlotKey, useCaptureColumns, usePublishCapturePages, type BoxRowOption, type CaptureAddress, type CaptureHeaderRename, type CaptureInsertedRow } from "../editor/capture-host";
import { cn } from "@/lib/utils";
import { numbersOf, textsOf, withUnfinishedFormulaUndone, type Texts } from "./draft-texts";
import { withReferencesMoved, type FormulaCellPlace } from "@/features/valuations/services/live-formulas";
import { FormulaInput } from "./formula-input";
import { FormulaFigure } from "./formula-figure";
import { costBoxFormula, type CostBoxTable } from "@/features/valuations/calculation/box-formulas";
import { CostCaptureLink } from "../editor/construction-capture-table";
import { ConfigHint } from "../editor/editor-config-panel";
import { CalculationPrecisionSummary } from "./calculation-precision-control";
import { useSerializedSave } from "./use-serialized-save";
import { CALCULATION_REDO_LABEL, CALCULATION_UNDO_LABEL, useDraftHistory } from "./use-draft-history";
import { factorDecimals } from "@/features/valuations/calculation/calculation-precision";
import { SaveRefusedNotice, saveRefusedMessage } from "./save-refused";
import { SortableRows, useSortableRow } from "./sortable-rows";
import type { CriterionScope, SavedConservationCriterion } from "@/features/firm/conservation-criteria";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

/** Completion and undivided share are fractions (1 = 100 %) edited as percentages; the added factors are texts too. */
type PercentRow<T> = Omit<Texts<T>, "completion" | "undivided" | "extraFactors" | "figures"> & { completion: string; undivided: string; extraFactors: string[]; figures: FigureTexts };

/** The figures of the calculation typed over, as they are written; one left empty is the calculation's. */
type FigureTexts = Record<string, string>;
const figureTextsOf = (figures: Record<string, number | undefined> | undefined): FigureTexts =>
  Object.fromEntries(Object.entries(figures ?? {}).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]])));
function figuresOf(texts: FigureTexts): Record<string, number> | undefined {
  const found = Object.entries(texts).flatMap(([key, text]) => {
    const value = parseDecimal(text);
    return value === null ? [] : [[key, value] as const];
  });
  return found.length ? Object.fromEntries(found) : undefined;
}
const withFigureText = (figures: FigureTexts, name: string, text: string): FigureTexts => {
  const { [name]: _before, ...rest } = figures;
  return text.trim() ? { ...rest, [name]: text } : rest;
};
const ROW_FIGURE_LABELS: Record<RowFigure, string> = { vrn: "Valor parcial VRN", netUnit: "Valor unitario VNR", vnr: "Valor parcial VNR" };
const withFigures = (texts: FigureTexts) => {
  const figures = figuresOf(texts);
  return figures ? { figures } : {};
};

/**
 * The data of a construction's type written in the cost approach's own table
 * (video 8.14, 42:59: B is captured where it prints): present only once
 * written there, or for a construction added here that has no type yet.
 */
type TypeTexts = Partial<Record<(typeof TYPE_FIELDS)[number], string>>;
const TYPE_FIELDS = ["description", "area", "age", "usefulLife"] as const;
type TypeData = Partial<Pick<ConstructionTypeDto, (typeof TYPE_FIELDS)[number]>>;

type Draft = {
  land: Omit<Texts<CostLandDto>, "factors" | "figures"> & { factors: Record<LandFactorKey, string>; figures: FigureTexts };
  constructions: Array<PercentRow<ConstructionCostDto> & TypeTexts>;
  installations: PercentRow<InstallationDto>[];
  indirects: IndirectTexts[];
  rounding: CostRoundingDto;
  columns: CostColumnsDto;
};
type IndirectTexts = Omit<Texts<IndirectDto>, "figures"> & { figures: FigureTexts };

/**
 * What was typed in a row added with the table's own «+ fila», read by the
 * place of the table's columns (`costCaptureColumns`), written in the last
 * row of its list: the row is the calculation's, with its Cons. list and its
 * factors, as one added with the panel's button (video 10.3, 11:20). An empty
 * cell leaves what the row had.
 */
export function withTypedRow<T extends Pick<Draft, "constructions" | "installations" | "indirects">>(draft: T, list: "constructions" | "installations" | "indirects", cells: string[]): T {
  const typed = (fields: Record<number, string>) =>
    Object.fromEntries(Object.entries(fields).flatMap(([place, key]) => ((cells[Number(place)] ?? "").trim() ? [[key, cells[Number(place)].trim()]] : [])));
  const patchLast = <R,>(rows: R[], patch: Record<string, string>): R[] => (rows.length ? [...rows.slice(0, -1), { ...rows[rows.length - 1], ...patch }] : rows);
  if (list === "constructions") return { ...draft, constructions: patchLast(draft.constructions, typed({ 1: "description", 2: "area", 3: "age", 4: "usefulLife" })) };
  if (list === "indirects") return { ...draft, indirects: patchLast(draft.indirects, typed({ 0: "concept", 1: "percentage", 2: "base" })) };
  const patch = typed({ 2: "description", 3: "unit", 4: "quantity", 5: "age", 6: "usefulLife" });
  const share = (cells[0] ?? "").trim().toUpperCase();
  return { ...draft, installations: patchLast(draft.installations, share === "P" || share === "C" ? { ...patch, share } : patch) };
}

/** D) out of the calculation: its rows are kept as written, to be brought back. */
export function withoutIndirects<T extends Pick<Draft, "indirects" | "columns">>(draft: T): T {
  const removedIndirects = draft.indirects
    .filter((row) => row.concept.trim() || row.percentage.trim() || row.base.trim())
    .map(({ concept, percentage, base }) => ({ concept, percentage, base }));
  const { removedIndirects: _before, ...columns } = draft.columns;
  return { ...draft, indirects: [], columns: removedIndirects.length ? { ...columns, removedIndirects } : columns };
}

/** D) back in the calculation with the rows it was taken out with. */
export function withIndirectsBack<T extends Pick<Draft, "indirects" | "columns">>(draft: T): T {
  const { removedIndirects, ...columns } = draft.columns;
  return { ...draft, indirects: [...draft.indirects, ...(removedIndirects ?? []).map((row) => ({ ...row, figures: {} }))], columns };
}

/** What the panel edits: every column of the capture, factors with a formula empty (null) when they take it. */
type PanelInput = {
  land: CostLandDto;
  constructions: Array<ConstructionCostDto & TypeData>;
  installations: InstallationDto[];
  indirects: IndirectDto[];
  rounding: CostRoundingDto;
  columns: CostColumnsDto;
  /** The formulas typed in its numeric fields, by path; see captured-formulas.ts. */
  formulas?: CapturedFormulas;
};

/** The concluded values of the approach, each with one rounding wherever it shows. */
type ConcludedKey = "land" | "constructions" | "installations" | "indirects" | "physicalValue";
const ROUNDING_FIELDS: { key: ConcludedKey; label: string }[] = [
  { key: "land", label: "valor del terreno" },
  { key: "constructions", label: "valor de las construcciones" },
  { key: "installations", label: "valor de las instalaciones" },
  { key: "indirects", label: "valor de los indirectos" },
  { key: "physicalValue", label: "valor físico" },
];

const PART_LETTERS = { land: "A", constructions: "B", installations: "C", indirects: "D" } as const;

/** Each value as its box prints it, already rounded as chosen. */
const roundedAmount = (result: CostApproachResult, key: ConcludedKey) => ({
  land: result.land, constructions: result.constructions, installations: result.specialInstallations, indirects: result.indirects, physicalValue: result.physicalValue,
})[key];

/** The other amounts of the boxes: the rounding of each one is its own. */
const BOX_AMOUNT_LABELS: Record<CostBoxAmount, string> = {
  landMarket: "valor comparativo de mercado",
  landMean: "valor unitario medio del terreno",
  constructionsSubtotal: "subtotal de construcciones",
  constructionsMean: "valor unitario medio de construcción",
  newValue: "valor de reposición nuevo (V.R.N.)",
  privateSum: "de la suma privativa",
  commonSum: "de la suma común",
  netValue: "valor neto de reposición (V.N.R.)",
};

const toText = (value: number | null) => (value === null ? "" : String(value));
const percentText = (fraction: number) => String(Number((fraction * 100).toFixed(6)));
/** An empty percentage is 100 %, as the books start them. */
const fractionOf = (text: string) => {
  const percent = parseDecimal(text);
  return percent === null ? 1 : Number((percent / 100).toFixed(10));
};

type CostRow = { completion: number; undivided: number; extraFactors?: number[]; figures?: Record<string, number | undefined> };

function percentRow<T extends CostRow>(row: T): PercentRow<T> {
  // Cons. reads «Nuevo = 0.98» when a state was picked: the word and its factor in one cell (video 8.12, 29:30).
  const { conservationState: _state, ...texts } = textsOf(row) as Texts<T> & { conservationState?: unknown };
  const conservation = (row as unknown as { conservation?: number | null }).conservation;
  return {
    ...texts,
    ...(conservation === undefined ? {} : { conservation: conservationText(row as unknown as { conservation: number | null; conservationState?: string | null }) }),
    completion: percentText(row.completion),
    undivided: percentText(row.undivided),
    extraFactors: (row.extraFactors ?? []).map(String),
    figures: figureTextsOf(row.figures),
  } as PercentRow<T>;
}

/**
 * An added factor left empty is 1, as "Otro". Cons. is read from its cell
 * («Nuevo = 0.98», «0.98» or «Nuevo»): the number enters the calculation and
 * the word is kept as its state.
 */
function fractionRow<T extends CostRow>(row: PercentRow<T>, template: T, criterion: ConservationCriterionDto): T {
  // An installation's own name in the cost approach; empty, it is linked to its description again.
  const costName = (row as unknown as { costName?: unknown }).costName;
  const typedConservation = (row as unknown as { conservation?: unknown }).conservation;
  const read = typeof typedConservation === "string" ? readConservationText(typedConservation, criterion) : null;
  // P/C written as a letter or a word; anything else counts as P and is marked in its cell.
  const share = (row as unknown as { share?: unknown }).share;
  return {
    ...numbersOf(row as unknown as Texts<T>, template),
    ...withFigures(row.figures),
    completion: fractionOf(row.completion),
    undivided: fractionOf(row.undivided),
    extraFactors: row.extraFactors.map((text) => parseDecimal(text) ?? 1),
    ...(read ? { conservation: read.conservation, ...(read.state ? { conservationState: read.state } : {}) } : {}),
    ...(typeof share === "string" ? { share: readInstallationShare(share) ?? "P" } : {}),
    ...(typeof costName === "string" && costName.trim() ? { costName: costName.trim() } : {}),
  };
}

/** The draft of what the server holds; a field typed as a formula reads back as typed. */
function draftOf(input: CostCalculationDto): Draft {
  return withFormulaTexts(plainDraftOf(input), input.formulas);
}

function plainDraftOf(input: CostCalculationDto): Draft {
  return {
    land: {
      subjectArea: toText(input.land.subjectArea),
      referenceArea: toText(input.land.referenceArea),
      unitValue: toText(input.land.unitValue),
      surfacePower: String(input.land.surfacePower),
      factors: Object.fromEntries(Object.entries(input.land.factors).map(([key, value]) => [key, String(value)])) as Record<LandFactorKey, string>,
      surfaceFactor: toText(input.land.surfaceFactor),
      resultantFactor: toText(input.land.resultantFactor),
      figures: figureTextsOf(input.land.figures),
    },
    // Every type of the construction section enters with its data; the appraiser only captures its cost columns.
    constructions: [
      ...input.constructions.map((row) => percentRow(constructionCostOf(row))),
      ...typesToAdd(input.types, input.constructions, costColumnsOf(input.columns).excludedTypes).map((type) => percentRow(emptyConstructionCost(type.ref))),
    ],
    installations: input.installations.map(percentRow),
    // The percentage of an indirect is typed as such (10 = 10 %) and kept as its fraction (video 8.14, 45:09).
    indirects: input.indirects.map(({ figures, ...row }) => ({ ...textsOf(row), percentage: row.percentage === null ? "" : percentText(row.percentage), figures: figureTextsOf(figures) })),
    rounding: input.rounding ?? DEFAULT_COST_ROUNDING,
    columns: costColumnsOf(input.columns),
  };
}

function inputOf(draft: Draft): PanelInput {
  return {
    land: {
      subjectArea: parseDecimal(draft.land.subjectArea),
      referenceArea: parseDecimal(draft.land.referenceArea),
      unitValue: parseDecimal(draft.land.unitValue),
      surfacePower: parseDecimal(draft.land.surfacePower) ?? 3,
      factors: Object.fromEntries(Object.entries(draft.land.factors).map(([key, value]) => [key, parseDecimal(value) ?? 1])) as Record<LandFactorKey, number>,
      surfaceFactor: parseDecimal(draft.land.surfaceFactor),
      resultantFactor: parseDecimal(draft.land.resultantFactor),
      ...withFigures(draft.land.figures),
    },
    constructions: draft.constructions.map((row) => ({ ...fractionRow(row, emptyConstructionCost(), conservationCriterionOfColumns(draft.columns.constructions)), ...typeDataOf(row) })),
    installations: draft.installations.map((row, index) => fractionRow(row, emptyInstallation(index), conservationCriterionOfColumns(draft.columns.installations))),
    indirects: draft.indirects.map((row) => {
      const numbers = numbersOf(row, { concept: "", percentage: null, base: null });
      const percent = parseDecimal(row.percentage);
      return { ...numbers, percentage: percent === null ? null : Number((percent / 100).toFixed(10)), ...withFigures(row.figures) };
    }),
    rounding: draft.rounding,
    columns: draft.columns,
  };
}

const keptRows = <T,>(rows: T[], keep: (row: T) => boolean) => rows.flatMap((row, index) => (keep(row) ? [index] : []));

const INDIRECT_COLUMNS = costCaptureColumns({ constructions: { other: "", extra: [] }, installations: { other: "", extra: [] } }).indirects;
const INDIRECTS_TABLE = INDIRECT_COLUMNS.table;
const COST_TABLES = (() => {
  const at = costCaptureColumns({ constructions: { other: "", extra: [] }, installations: { other: "", extra: [] } });
  return {
    land: at.land.table, constructions: at.constructions.table, constructionValues: at.constructionValues.table,
    installations: at.installations.table, installationValues: at.installationValues.table,
  };
})();
/** Base and Importe of the indirects: the appraiser may take them out of the table; Concepto and Porcentaje are the capture. */
const REMOVABLE_INDIRECT_COLUMNS = new Set([INDIRECT_COLUMNS.base, INDIRECT_COLUMNS.amount]);

/** The rows of the tables of the approach, as the panel takes them out. */
type CostTableRows = {
  /** The demerit columns of a table: which one a column is, and what is done with it. */
  demeritAt: (list: DemeritList, columnId: string) => DemeritColumn | null;
  renameDemerit: (list: DemeritList, column: DemeritColumn, name: string) => void;
  insertDemerit: (list: DemeritList, after: DemeritColumn, name: string, columnId: string) => void;
  removeDemerit: (list: DemeritList, position: number) => void;
  rowsOf: (list: RowList, values: boolean) => string[];
  /** Rows taken out at once, by their places in the list. */
  remove: (list: RowList, indexes: number[]) => void;
  /** Rows added with the table's own «+ fila»: rows of the calculation, as «+ Instalación» adds them (video 10.3, 11:20). */
  insert: (list: RowList, rows: CaptureInsertedRow[]) => void;
  clearIndirects: () => void;
  /** Rows of the box of the physical value: the values it adds, and D) when the approach has none yet. */
  boxOptions: () => BoxRowOption[];
  renameValue: (id: string, label: string) => void;
  removeValue: (id: string) => { message: string; undo: () => void } | null;
};
type DemeritList = "constructions" | "installations";
/** Cons. and Edad, «Otro», one of the factors added (by its place) or the FRe. */
type DemeritColumn = "conservation" | "age" | "other" | "resultant" | number;
type RowList = "constructions" | "installations" | "indirects";

/** The value the appraiser added that a row of the box of the physical value prints; null for the others. */
function addedValueOf(rowKey: string): string | null {
  const prefix = `${COST_PHYSICAL_VALUE_BOX}.${costExtraValueRowId("")}`;
  return rowKey.startsWith(prefix) ? rowKey.slice(prefix.length) : null;
}

/**
 * What the cost approach says of its tables: their rows are taken out of the
 * calculation («Eliminar fila», as their trash does), the indirects' Base and
 * Importe may be taken out (they stay out) and the whole table of the
 * indirects too, and the values added to the physical value are rows of its
 * box: their name and their amount are the calculation's, and the sum adds them.
 */
function costTableManagers(current: () => CostTableRows | null) {
  const base: CaptureHeaderRename = {
    handles: () => false,
    rename: () => undefined,
    boxRowOptions: () => current()?.boxOptions() ?? [],
    boxRowRename: (rowKey, label) => {
      const id = addedValueOf(rowKey);
      const rows = current();
      if (!id || !rows) return false;
      // The letter and the colon are the row's, not the name's: «E) Mejoras:» is «Mejoras».
      rows.renameValue(id, label.replace(/^\s*[A-Z]\)\s*/, "").replace(/\s*:\s*$/, "").trim());
      return true;
    },
    boxRowRemove: (rowKey) => {
      const id = addedValueOf(rowKey);
      return id ? current()?.removeValue(id) ?? null : null;
    },
  };
  // React may run the edit of the table twice; its rows are added once.
  let lastInserted = "";
  const rowsOf = (list: RowList, values = false): CaptureHeaderRename => ({
    ...base,
    rowRemovable: (rowId) => current()?.rowsOf(list, values).includes(rowId) ?? false,
    takesRowRemoval: () => true,
    // Several rows selected go at once (video 10.2, 01:35); before, only the first of them left the calculation.
    removeRows: (rowIds) => {
      const rows = current();
      const ids = rows?.rowsOf(list, values) ?? [];
      const indexes = rowIds.map((rowId) => ids.indexOf(rowId)).filter((index) => index !== -1);
      if (indexes.length) rows?.remove(list, indexes);
    },
    ...(values ? {} : {
      takesRowInsert: () => Boolean(current()),
      insertRows: (inserted: CaptureInsertedRow[]) => {
        const key = JSON.stringify([list, inserted.map(({ after, cells }) => [after, cells])]);
        if (!inserted.length || key === lastInserted) return;
        lastInserted = key;
        window.setTimeout(() => { lastInserted = ""; }, 0);
        current()?.insert(list, inserted);
      },
    }),
  });
  /**
   * The factors of demerit are columns of the table (video 9.3, 04:25 and
   * 24:50: «no lo veo necesario», the panel that named them): «Otro» and the
   * added ones are renamed in their header, one inserted among them multiplies
   * the FRe and one taken out leaves it, as in the homologation.
   */
  const demerit = (list: DemeritList): Partial<CaptureHeaderRename> => {
    const at = (columnId: string | null) => (columnId === null ? null : current()?.demeritAt(list, columnId) ?? null);
    const added = (columnId: string) => typeof at(columnId) === "number";
    return {
      handles: (columnId) => at(columnId) === "other" || added(columnId),
      rename: (columnId, name) => {
        const column = at(columnId);
        if (column !== null) current()?.renameDemerit(list, column, name);
      },
      removable: added,
      takesRemoval: added,
      remove: (columnId) => {
        const column = at(columnId);
        if (typeof column === "number") current()?.removeDemerit(list, column);
      },
      takesInsert: (after) => {
        const column = at(after);
        return column !== null && column !== "resultant";
      },
      insert: (after, name, columnId) => {
        const column = at(after);
        if (column !== null) current()?.insertDemerit(list, column, name, columnId);
      },
    };
  };
  return {
    land: base,
    constructions: { ...rowsOf("constructions"), ...demerit("constructions") },
    constructionValues: rowsOf("constructions", true),
    installations: { ...rowsOf("installations"), ...demerit("installations") },
    installationValues: rowsOf("installations", true),
    indirects: {
      ...rowsOf("indirects"),
      removable: (columnId: string) => REMOVABLE_INDIRECT_COLUMNS.has(columnId),
      tableRemoval: () => {
        const rows = current();
        return rows ? {
          title: "¿Quitar los costos indirectos?",
          description: "D) Costos indirectos sale del enfoque y el valor físico deja de sumarlo. Sus renglones se guardan: vuelven con «+ Costos indirectos (D)» al final del enfoque, aunque guardes y cierres.",
          confirmLabel: "Quitar indirectos",
          run: rows.clearIndirects,
        } : null;
      },
    } satisfies CaptureHeaderRename,
  };
}

/** The type's data written in the row, as numbers; nothing for what was not written here. */
function typeDataOf(row: TypeTexts): TypeData {
  const data: TypeData = {};
  if (row.description !== undefined) data.description = row.description;
  for (const key of ["area", "age", "usefulLife"] as const) {
    if (row[key] !== undefined) data[key] = parseDecimal(row[key] ?? "");
  }
  return data;
}

/**
 * The type's data a row sends: all of it for a construction whose type does
 * not exist yet (the server creates it), and for one that exists only what
 * differs from it (the server writes it in the type), so a save that changes
 * nothing sends nothing.
 */
function typeDataToSend(row: ConstructionCostDto & TypeData, types: ConstructionTypeDto[]): TypeData {
  const type = findConstructionType(types, row.ref);
  const data: TypeData = {};
  for (const key of TYPE_FIELDS) {
    const value = row[key];
    if (value === undefined) continue;
    if (!type || type[key] !== value) Object.assign(data, { [key]: value });
  }
  if (!type) return { description: "", area: null, age: null, usefulLife: null, ...data };
  return data;
}

/** Every formula of the draft with the cells it reads where they are now. */
function withDraftReferences(draft: Draft, to: (cell: FormulaCellPlace) => FormulaCellPlace): Draft {
  const visit = (value: unknown): unknown => {
    if (typeof value === "string") return value.includes("{") ? withReferencesMoved(value, to) : value;
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, visit(child)]));
    return value;
  };
  return {
    ...draft,
    land: visit(draft.land) as Draft["land"],
    constructions: visit(draft.constructions) as Draft["constructions"],
    installations: visit(draft.installations) as Draft["installations"],
    indirects: visit(draft.indirects) as Draft["indirects"],
  };
}

/**
 * A factor of demerit added (`by` 1) or taken out (-1) at `position` moves
 * the columns after it one place: the formulas follow them. One that reads
 * the factor taken out reads something that is gone.
 */
function withDemeritColumnsMoved(draft: Draft, list: DemeritList, position: number, by: 1 | -1): Draft {
  const at = costCaptureColumns({ constructions: { other: "", extra: [] }, installations: { other: "", extra: [] } })[list];
  const first = Number(at.otherFactor.slice("col-".length)) + 1 + position;
  return withDraftReferences(draft, (cell) => {
    const match = cell.tableId === at.table ? /^col-(\d+)$/.exec(cell.columnId) : null;
    if (!match || Number(match[1]) < first) return cell;
    if (by === -1 && Number(match[1]) === first) return { ...cell, columnId: "col-quitada" };
    return { ...cell, columnId: `col-${Number(match[1]) + by}` };
  });
}

/** Rows of a list with other references (numbered again, or renamed): the formulas that read them follow them. */
export function withRowsRenamed<T>(draft: T, list: DemeritList, before: string[], after: string[]): T {
  const columns = costCaptureColumns({ constructions: { other: "", extra: [] }, installations: { other: "", extra: [] } });
  const tables = list === "constructions" ? [columns.constructions, columns.constructionValues] : [columns.installations, columns.installationValues];
  const moved = new Map<string, string>();
  for (const table of tables) {
    const from = table.rows(before);
    const to = table.rows(after);
    from.forEach((id, index) => { if (to[index] && to[index] !== id) moved.set(`${table.table}|${id}`, to[index]); });
  }
  if (!moved.size) return draft;
  return withDraftReferences(draft as unknown as Draft, (cell) => {
    const rowId = moved.get(`${cell.tableId}|${cell.rowId}`);
    return rowId ? { ...cell, rowId } : cell;
  }) as unknown as T;
}

/**
 * The installations after one is taken out: numbered 1, 2, 3… as they were,
 * they are numbered again in order (video 7.4, 20:30), as the editor's
 * tables do; references of the appraiser's own (IE-1, A…) stay as written.
 */
export function withoutInstallation<T extends { ref: string }>(rows: T[], index: number): T[] {
  const consecutive = rows.every((row, position) => row.ref.trim() === String(position + 1));
  const kept = rows.filter((_, position) => position !== index);
  return consecutive ? kept.map((row, position) => ({ ...row, ref: String(position + 1) })) : kept;
}

/**
 * The draft with a row taken out put back in its place, when something was
 * changed after it went: a construction enters the calculation again, and
 * installations numbered 1, 2, 3… are numbered again.
 */
/**
 * The draft without the rows at `indexes` of a list, taken out at once
 * («Eliminar filas» on several rows of the table, video 10.2, 01:35): a
 * construction type taken out stays out, and the installations after one
 * taken out are numbered again, the formulas that read them following them.
 */
export function withoutCostRows(draft: Draft, list: RowList, indexes: number[]): Draft {
  const gone = [...new Set(indexes)].filter((index) => index >= 0 && index < draft[list].length).sort((a, b) => b - a);
  return gone.reduce<Draft>((current, index) => {
    // A type taken out stays out: the others of the construction section keep entering on their own.
    const removedRef = list === "constructions" ? current.constructions[index]?.ref.trim() : "";
    const columns = removedRef
      ? { ...current.columns, excludedTypes: [...new Set([...(current.columns.excludedTypes ?? []), removedRef])] }
      : current.columns;
    const rows = list === "installations" ? withoutInstallation(current.installations, index) : current[list].filter((_, rowIndex) => rowIndex !== index);
    const moved: Draft = { ...current, columns, [list]: rows };
    // Numbered again, the formulas that read the rows after it follow them.
    return list === "installations"
      ? withRowsRenamed(moved, "installations", current.installations.filter((_, position) => position !== index).map((row) => row.ref), moved.installations.map((row) => row.ref))
      : moved;
  }, draft);
}

/** The rows taken out at `indexes` back in their places, over what there is now. */
export function withCostRowsBack(current: Draft, list: RowList, indexes: number[], before: Draft): Draft {
  return [...new Set(indexes)].sort((a, b) => a - b).reduce((draft, index) => withRowBack(draft, list, index, before), current);
}

function withRowBack(current: Draft, list: "constructions" | "installations" | "indirects", index: number, before: Draft): Draft {
  const row = before[list][index];
  if (!row) return current;
  const rows = [...current[list].slice(0, index), row, ...current[list].slice(index)];
  if (list === "constructions") {
    const ref = (row as Draft["constructions"][number]).ref.trim().toLowerCase();
    const excludedTypes = (current.columns.excludedTypes ?? []).filter((item) => item.trim().toLowerCase() !== ref);
    return { ...current, columns: { ...current.columns, excludedTypes }, constructions: rows as Draft["constructions"] };
  }
  if (list === "installations") {
    const installations = rows as Draft["installations"];
    const consecutive = current.installations.every((item, position) => item.ref.trim() === String(position + 1));
    const taken = new Set(current.installations.map((item) => item.ref.trim().toLowerCase()));
    return {
      ...current,
      installations: consecutive
        ? installations.map((item, position) => ({ ...item, ref: String(position + 1) }))
        : installations.map((item, position) => (position === index && taken.has(item.ref.trim().toLowerCase()) ? { ...item, ref: `${item.ref}-b` } : item)),
    };
  }
  return { ...current, indirects: rows as Draft["indirects"] };
}

/**
 * What can be saved: rows still being written (no reference or description)
 * wait in the draft. The formulas typed in the rows saved go with them.
 */
function payloadOf(draft: Draft, types: ConstructionTypeDto[]): PanelInput {
  const input = inputOf(draft);
  const constructions = keptRows(input.constructions, (row) => Boolean(row.ref.trim()));
  const installations = keptRows(input.installations, (row) => Boolean(row.ref.trim()) && installationHasData(row));
  const indirects = keptRows(input.indirects, (row) => Boolean(row.concept.trim()));
  const payload = {
    land: input.land,
    constructions: constructions.map((index) => {
      const row = input.constructions[index];
      const cost = Object.fromEntries(Object.entries(row).filter(([key]) => !(TYPE_FIELDS as readonly string[]).includes(key))) as ConstructionCostDto;
      return { ...cost, ...typeDataToSend(row, types) };
    }),
    installations: installations.map((index) => input.installations[index]),
    indirects: indirects.map((index) => input.indirects[index]),
    rounding: input.rounding,
    columns: input.columns,
  };
  const typed = {
    land: draft.land,
    constructions: constructions.map((index) => draft.constructions[index]),
    installations: installations.map((index) => draft.installations[index]),
    indirects: indirects.map((index) => draft.indirects[index]),
  };
  return { ...payload, formulas: collectFormulas(typed, payload) };
}

const savedInputOf = (calculation: CostCalculationDto): PanelInput => ({
  land: calculation.land,
  constructions: calculation.constructions.map(constructionCostOf),
  installations: calculation.installations,
  indirects: calculation.indirects,
  rounding: calculation.rounding ?? DEFAULT_COST_ROUNDING,
  columns: costColumnsOf(calculation.columns),
  formulas: calculation.formulas ?? {},
});

/** The table of the cost approach a box sits under, for the formulas of its figures. */
function costBoxTableOf(tableId: string): CostBoxTable {
  if (tableId === COST_TABLES.land) return "land";
  if (tableId === COST_TABLES.constructions || tableId === COST_TABLES.constructionValues) return "constructions";
  if (tableId === INDIRECTS_TABLE) return "indirects";
  return "installations";
}

/** The live result of what is typed: each construction row takes the data of the type it picked. */
function compute(calculation: CostCalculationDto, input: PanelInput) {
  const constructions = input.constructions.map((row) => withConstructionType(row, calculation.types));
  return computeCalculation({ ...calculation, ...input, constructions });
}

function computeCalculation(calculation: CostCalculationDto) {
  const input = toCostEngineInput(calculation);
  if (!input.ok) return { result: null, trace: null, reason: input.reason };
  const trace = new Trace();
  return { result: computeCostApproach(input.input, costEngineConfig(calculation), trace), trace, reason: null };
}

/** A cell of the capture as a cell of any table: no box around it until it is pointed at or typed in (video 8.12, 28:30). */
const cell = "h-7 min-w-0 rounded-sm border-transparent px-1.5 text-xs shadow-none hover:border-input focus-visible:border-ring";
/** A datum the row still needs to enter the calculation: marked from the start, in every row (video 8.7, 5:39). */
const MISSING_CELL = "border-destructive/70 ring-1 ring-destructive/30";
const MISSING_HINT = "Falta este dato: sin él el renglón no entra al cálculo.";
const resultCell = cn(cell, CALC_RESULT);
const figure = (value: number | null | undefined, digits = 2) =>
  (value === null || value === undefined ? "—" : value.toLocaleString("es-MX", { maximumFractionDigits: digits }));
const FORMULA_HINT = "Vacío: se calcula con la fórmula del Excel. Escribe un valor para sustituirla; bórralo para volver a la fórmula.";
/** Why a factor with a formula shows a dash: what it still needs. */
/** Under a table of costs: the rows with VUR 0 and the useful life their age factor takes (FAL-50). It does not print. */
function ExhaustedLifeNote({ rows }: { rows: Parameters<typeof exhaustedLifeNote>[0] }) {
  const note = exhaustedLifeNote(rows);
  return note ? <p className="basis-full pt-1 text-xs text-muted-foreground" role="note" data-exhausted-life="">{note}</p> : null;
}

const PENDING_FORMULA_HINT = "Se calcula en cuanto el renglón tiene edad, vida útil y Cons. (o su estado de conservación).";

const LAND_REFERENCE_SOURCE = {
  captured: "Lote tipo capturado aquí; bórralo para tomar el del enfoque de mercado.",
  market: "Lote tipo del enfoque de mercado de terrenos (homologación indirecta): el sujeto se homologa contra él con la tabla de factores. Puedes escribir otro.",
  subject: "Sin lote tipo: homologación directa, el factor de superficie vale 1. Escribe un lote tipo para homologar el sujeto contra él.",
} as const;

/** The demerit columns of a table: Cons., Edad, "Otro" as named, the factors added and FRe. */
const demeritLabels = (factors: DemeritColumnsDto) => [
  "Cons.", "Edad", factors.other.trim() || "Otro", ...factors.extra.map((name, index) => name.trim() || `Factor ${index + 1}`), "FRe",
];

/**
 * The criterion a table rates its conservation by, chosen before the value:
 * Ross-Heidecke (estado and calificación), the table of states of
 * conservation (suggested factors, to adjust) or the appraiser's own (name,
 * states and factors). The state picked writes its factor in Cons.
 */
function ConservationCriterionEditor(props: {
  id: string;
  /** Which table it rates, in the costs' configuration. */
  title: string;
  criterion: ConservationCriterionDto;
  readOnly: boolean;
  onChange: (next: ConservationCriterionDto, commit: boolean) => void;
  /** The criteria kept by the firm and by the user, offered in the list (video 8.7, 1:40). */
  saved: SavedConservationCriterion[];
  onSave: (criterion: SavedConservationCriterion) => void;
}) {
  const { criterion } = props;
  const [scope, setScope] = useState<CriterionScope>("despacho");
  const [arrangement, setArrangement] = useState(0);
  // Open once it is chosen here, to fill it; folded when it was already chosen.
  const [picked, setPicked] = useState(false);
  const pickKind = (value: string) => {
    setPicked(true);
    const saved = value.startsWith("guardado:") ? props.saved[Number(value.slice("guardado:".length))] : null;
    if (saved) {
      setArrangement((current) => current + 1);
      props.onChange({ kind: "PROPIO", name: saved.name, options: saved.options.map((option) => ({ ...option })) }, true);
      return;
    }
    setArrangement((current) => current + 1);
    props.onChange(conservationCriterionOf(value as ConservationCriterion, criterion), true);
  };
  // Dragged to another order (video 8.7, 3:55): the list beside Cons. offers them in it.
  const optionIds = criterion.options.map((_, index) => `opcion-${index}`);
  const moveOptions = (ids: string[]) => {
    setArrangement((current) => current + 1);
    moveOptionsTo(ids);
  };
  const moveOptionsTo = (ids: string[]) => props.onChange({
    ...criterion,
    options: ids.map((id) => criterion.options[Number(id.slice("opcion-".length))]),
  }, true);
  const savable = criterion.kind === "PROPIO" && criterion.name.trim() !== "" && criterion.options.some((option) => option.label.trim());
  const setOption = (index: number, patch: Partial<{ label: string; factor: string }>) => props.onChange({
    ...criterion,
    options: criterion.options.map((option, position) => (position === index ? {
      label: patch.label ?? option.label,
      factor: patch.factor === undefined ? option.factor : parseDecimal(patch.factor) ?? option.factor,
    } : option)),
  }, false);
  return (
    <div className="grid gap-1 text-xs" data-testid={`${props.id}-conservation-criterion`}>
      <span className="flex h-5 items-center gap-1">
        <label htmlFor={`${props.id}-criterion`} className="font-medium">{props.title}</label>
        <ConfigHint label={`Cómo se usa el criterio: ${props.title}`}>
          {criterion.kind === "ROSS_HEIDECKE"
            ? "Elige el estado y la calificación de la hoja Ross-Heidecke en cada renglón."
            : "Elige el estado en cada renglón: su factor llena Cons., que puedes cambiar a mano."}
        </ConfigHint>
      </span>
        <select
          id={`${props.id}-criterion`}
          aria-label={props.title}
          className="h-7 w-fit rounded-md border border-input bg-background px-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          value={criterion.kind}
          disabled={props.readOnly}
          onChange={(event) => pickKind(event.target.value)}
        >
          {CONSERVATION_CRITERIA.map((kind) => <option key={kind} value={kind}>{CONSERVATION_CRITERION_LABELS[kind]}</option>)}
          {props.saved.length ? (
            <optgroup label="Guardados">
              {props.saved.map((saved, index) => (
                <option key={`${saved.scope}:${saved.name}`} value={`guardado:${index}`}>
                  {saved.name} ({saved.scope === "personal" ? "míos" : "del despacho"})
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      {criterion.kind === "TABLA_ESTADO" ? (
        <p className="rounded-sm border border-highlight/50 bg-highlight/10 px-2 py-1 text-foreground" data-suggested-values>
          Valores sugeridos, ajústalos: la tabla aún debe confirmarse con el despacho.
        </p>
      ) : null}
      {criterion.kind === "PROPIO" ? (
        <label className="grid max-w-xs gap-0.5">
          <span className="text-muted-foreground">Nombre del criterio</span>
          <Input
            aria-label="Nombre del criterio propio"
            className="h-7 text-xs"
            value={criterion.name}
            maxLength={60}
            placeholder="Criterio del despacho"
            onChange={(event) => props.onChange({ ...criterion, name: event.target.value }, false)}
          />
        </label>
      ) : null}
      {criterion.kind !== "ROSS_HEIDECKE" ? (
        // Its list folds: only its name takes room once it is as the appraiser wants it.
        <details className="grid gap-1" open={picked} data-criterion-options="">
          <summary className="cursor-pointer font-medium"><DisclosureChevron className="mr-1.5 inline-block align-[-3px]" />Calificaciones ({criterion.options.length})</summary>
        <div className="mt-1 grid gap-1">
          <div className="grid max-w-md grid-cols-[auto_minmax(0,1fr)_6rem_auto] gap-1 font-medium text-muted-foreground">
            <span className="w-7" /><span>Calificación</span><span>Factor</span><span className="sr-only">Acciones</span>
          </div>
          <SortableRows ids={optionIds} onMove={moveOptions}>
          {criterion.options.map((option, index) => (
            <CriterionOptionRow key={optionIds[index]} id={optionIds[index]} disabled={props.readOnly} label={option.label}>
              <Input
                aria-label={`Calificación ${index + 1}`}
                className="h-7 text-xs"
                value={option.label}
                maxLength={60}
                onChange={(event) => setOption(index, { label: event.target.value })}
              />
              <Input
                // Typed freely ("0."), it is read again after a reorder or a saved criterion picked.
                key={`${arrangement}-${index}`}
                aria-label={`Factor de ${option.label || `la calificación ${index + 1}`}`}
                className="h-7 text-xs"
                inputMode="decimal"
                defaultValue={String(option.factor)}
                onChange={(event) => setOption(index, { factor: event.target.value })}
              />
              {!props.readOnly ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Quitar ${option.label || `la calificación ${index + 1}`}`}
                  onClick={() => props.onChange({ ...criterion, options: criterion.options.filter((_, position) => position !== index) }, true)}
                >
                  <Trash2 />
                </Button>
              ) : <span />}
            </CriterionOptionRow>
          ))}
          </SortableRows>
          {!props.readOnly ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-fit"
              disabled={criterion.options.length >= MAX_CONSERVATION_OPTIONS}
              onClick={() => props.onChange({ ...criterion, options: [...criterion.options, { label: "", factor: 1 }] }, true)}
            >
              <Plus data-icon="inline-start" /> Calificación
            </Button>
          ) : null}
          {criterion.kind === "PROPIO" && !props.readOnly ? (
            <div className="flex flex-wrap items-center gap-2 border-t pt-2" data-criterion-save="">
              <span className="text-muted-foreground">Guardar este criterio para usarlo en otros avalúos:</span>
              <select
                aria-label="Para quién se guarda el criterio"
                className="h-7 rounded-md border border-input bg-background px-1 text-xs"
                value={scope}
                onChange={(event) => setScope(event.target.value as CriterionScope)}
              >
                <option value="despacho">Para el despacho (todo el equipo)</option>
                <option value="personal">Solo para mí</option>
              </select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!savable}
                title={savable ? undefined : "Escribe el nombre del criterio y al menos un estado."}
                onClick={() => props.onSave({
                  name: criterion.name,
                  scope,
                  options: criterion.options.filter((option) => option.label.trim()).map((option) => ({ label: option.label.trim(), factor: option.factor })),
                })}
              >
                Guardar criterio
              </Button>
            </div>
          ) : null}
        </div>
        </details>
      ) : null}
    </div>
  );
}

/** A state of the criterion, dragged by its handle to another place. */
function CriterionOptionRow(props: { id: string; disabled: boolean; label: string; children: ReactNode }) {
  const sortable = useSortableRow(props.id, { disabled: props.disabled, label: `Mover «${props.label || "estado"}»` });
  return (
    <div {...sortable.row} className={cn("grid max-w-md grid-cols-[auto_minmax(0,1fr)_6rem_auto] items-center gap-1", sortable.className)} data-criterion-option="">
      {sortable.handle ?? <span className="w-7" />}
      {props.children}
    </div>
  );
}

/** Why a reference typed for the installation at `index` cannot be kept: another installation already has it (case and spaces aside). */
export function installationRefProblem(refs: string[], index: number, ref: string): string | null {
  const key = ref.trim().toLowerCase();
  const taken = refs.some((other, position) => position !== index && other.trim().toLowerCase() === key);
  return taken ? `Ya hay una instalación con la referencia «${ref.trim()}». Escribe otra: las referencias no se repiten.` : null;
}

/**
 * The reference of an installation, in its cell: sent when the cell is left
 * (the row of the table is known by it, so it cannot change at every key).
 * Linked with the table of INF. CONSTRUCCIÓN it is written there too; with
 * that table unlinked, this is where it is changed.
 */
/** The cells of Costos that hold a text, not a figure: a name, a unit, a concept. */
const TEXT_COST_CELLS = new Set(["description", "costName", "unit", "concept"]);

/**
 * Whether what is typed in a cell of Costos is saved after a short pause,
 * while still in it, so the preview window follows the text without Tab
 * (QA of video 9.11): a text that is not a formula; figures wait for the
 * cell to be left, as in a spreadsheet.
 */
export function savesTypedText(cell: string | undefined, text: string): boolean {
  const key = cell?.split(".").at(-1);
  return Boolean(key && TEXT_COST_CELLS.has(key)) && !isFormulaText(text);
}

/**
 * The name or the amount of a value added to the physical value: written
 * freely and saved when left. The panel's own save on leaving a field is
 * stopped, as it would send what it held before this change.
 */
function ExtraValueField(props: { label: string; value: string; placeholder: string; className: string; disabled: boolean; onCommit: (text: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const shared = {
    "aria-label": props.label,
    className: cn(cell, "border-input", props.className),
    autoComplete: "off",
    disabled: props.disabled,
    placeholder: props.placeholder,
    value: typed ?? props.value,
    onChange: (event: { target: { value: string } }) => setTyped(event.target.value),
    onBlur: (event: { stopPropagation: () => void }) => {
      const text = typed;
      setTyped(null);
      if (text === null || text.trim() === props.value.trim()) return;
      event.stopPropagation();
      props.onCommit(text);
    },
  };
  return <FormulaInput {...shared} grouping />;
}

function InstallationRefInput(props: { value: string; disabled: boolean; onCommit: (ref: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Input
      aria-label="Referencia"
      className={cell}
      autoComplete="off"
      disabled={props.disabled}
      data-no-fill=""
      value={typed ?? props.value}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={(event) => {
        const ref = typed?.trim();
        setTyped(null);
        if (!ref || ref === props.value) return;
        // The panel saves on every blur with what it held before this one: only the save of the new reference must go,
        // or the old one was saved after it and came back on reloading.
        event.stopPropagation();
        props.onCommit(ref);
      }}
    />
  );
}

/**
 * Cost approach: land (valued with the unit value adopted in the land market
 * and homologated against its lote tipo), the construction types picked from
 * the construction section with their cost columns, special installations
 * captured once for the dictamen, and indirects. Saves when a field loses focus.
 */
export function CostCalculationPanel(props: {
  valuationId: string;
  readOnly: boolean;
  onCalculation: (calculation: CostCalculationDto) => void;
  /** «Quitar este enfoque»: the section's «Agregar al informe valuatorio». */
  approach?: ApproachInReport;
  /** A table of the approach deleted from the dictamen (or its subbloque) put back, to add a row where it is seen. */
  onShowTable?: (place: { blockId: string; apartadoId: string | null; tableId: string; title: string }) => void;
}) {
  const { valuationId } = props;
  const [calculation, setCalculation] = useState<CostCalculationDto | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const readOnly = props.readOnly || Boolean(calculation?.locked);

  // What the server holds, to skip saves that would not change anything.
  const lastSaved = useRef<string | null>(null);
  const enqueueSave = useSerializedSave(async (payload: PanelInput) => {
    if (JSON.stringify(payload) === lastSaved.current) {
      // Back to what the server holds: nothing is left unsaved.
      setSaveError(null);
      return;
    }
    setSaving(true);
    try {
      const next = await api.costs.save(valuationId, payload);
      lastSaved.current = JSON.stringify(savedInputOf(next));
      setSaveError(null);
      // The draft stays as typed; only the saved state moves.
      setCalculation(next);
    } catch (error) {
      const message = saveRefusedMessage(error, "No se pudo guardar el enfoque de costos.");
      setSaveError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  });
  // Undo and redo of the panel (Ctrl+Z, Ctrl+Y), as in the market panel: taking out a row comes back too (video 7.4, 20:27).
  const typesRef = useRef<ConstructionTypeDto[]>([]);
  const saveDraft = (next: Draft) => {
    if (!readOnly) void enqueueSave(payloadOf(next, typesRef.current));
  };
  const history = useDraftHistory<Draft>({
    apply: (next) => {
      setDraft(next);
      saveDraft(next);
    },
    cellElement: (cell) => document.querySelector<HTMLElement>(`[data-cost-cell="${window.CSS.escape(cell)}"]`),
  });
  const applyServerState = (next: CostCalculationDto) => {
    lastSaved.current = JSON.stringify(savedInputOf(next));
    setCalculation(next);
    setDraft(draftOf(next));
    history.reset();
  };
  const loaded = useEffectEvent((next: CostCalculationDto) => applyServerState(next));
  const report = useEffectEvent((next: CostCalculationDto) => {
    if (!props.readOnly) props.onCalculation(next);
  });

  useEffect(() => {
    let active = true;
    api.costs.get(valuationId, "panel")
      .then((next) => { if (active) loaded(next); })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "No se pudo cargar el enfoque de costos."); });
    return () => { active = false; };
  }, [valuationId]);

  useEffect(() => {
    if (calculation) report(calculation);
  }, [calculation]);

  // The criteria kept by the firm and by the user; without them, the list offers the three of always.
  const [savedCriteria, setSavedCriteria] = useState<SavedConservationCriterion[]>([]);
  useEffect(() => {
    let active = true;
    api.firm.conservationCriteria()
      .then((data) => { if (active) setSavedCriteria(data.criteria); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  const saveCriterion = (criterion: SavedConservationCriterion) => {
    api.firm.saveConservationCriterion(criterion)
      .then((data) => {
        setSavedCriteria(data.criteria);
        toast.success(`«${criterion.name}» quedó guardado ${criterion.scope === "personal" ? "para ti" : "para el despacho"}.`, {
          description: "Ya aparece en la lista de criterios de cualquier avalúo.",
        });
      })
      .catch(() => toast.error("No se pudo guardar el criterio. Intenta de nuevo."));
  };

  const draftRef = useRef<Draft | null>(null);
  // The cell entered and what it held then: a lone «=» left in it gives that back.
  const entered = useRef<{ cell: string; text: string } | null>(null);
  useEffect(() => {
    draftRef.current = draft;
    typesRef.current = calculation?.types ?? [];
  });

  // The page of the approach as the capture holds it right now: its tables are where it is captured (one table, 20 nov 2026).
  // A text typed in a cell is saved after a pause, while still in it, so the preview and its window follow (QA of video 9.11).
  const typedTextTimer = useRef<number | null>(null);
  const saveTypedText = useRef(() => {});
  useEffect(() => {
    saveTypedText.current = () => {
      typedTextTimer.current = null;
      if (draftRef.current) saveDraft(draftRef.current);
    };
  });
  useEffect(() => () => {
    if (typedTextTimer.current !== null) window.clearTimeout(typedTextTimer.current);
  }, []);
  const derived = useMemo(() => {
    if (!calculation || !draft) return null;
    const input = inputOf(draft);
    const live = compute(calculation, input);
    return { input, live };
  }, [calculation, draft]);
  // Built a moment after each key, not within it: typing stays as quick as before.
  const pagesDraft = useDeferredValue(draft);
  const capturePages = useMemo<CapturePages | null>(() => {
    if (!calculation || !pagesDraft) return null;
    const input = inputOf(pagesDraft);
    const live = compute(calculation, input);
    const captured = {
      ...calculation, ...input, formulas: collectFormulas(pagesDraft, input),
      constructions: input.constructions.map((row) => withConstructionType(row, calculation.types)),
    };
    return { blocks: costDocumentBlocks(captured, live.result, live.trace, { capture: true }), placeholderIds: COST_TEMPLATE_BLOCK_IDS };
  }, [calculation, pagesDraft]);
  usePublishCapturePages(capturePages);
  /** Where a table of the approach is written (its block and subbloque), to put it back in the dictamen if it was deleted. */
  const showTable = (tableId: string) => {
    const same = (table: { id: string }) => table.id.toLowerCase() === tableId.toLowerCase();
    for (const block of capturePages?.blocks ?? []) {
      const apartado = block.apartados.find((item) => item.tables.some(same));
      const table = apartado?.tables.find(same) ?? block.tables.find(same);
      if (table) props.onShowTable?.({ blockId: block.id, apartadoId: apartado?.id ?? null, tableId: table.id, title: apartado?.title || table.title });
    }
  };
  // The rows of its tables are taken out with the menus of any table, and the indirects with the trash of their table
  // and of their subbloque (video 8.16, 22:15): what the panel does with them, as it renders now.
  const [tableRows] = useState(() => new CaptureRowActions<CostTableRows>());
  const managers = useMemo(() => costTableManagers(tableRows.get), [tableRows]);
  // The figures of their boxes say their formula when entered, as Ingresos' do (video 9.3, 25:08): asked on entering, with the capture as it is then.
  const boxFormulaOf = (table: CostBoxTable) => (rowKey: string) =>
    costBoxFormula(table, rowKey, calculation && draft ? compute(calculation, inputOf(draft)).trace : null);
  useCaptureColumns(COST_TABLES.constructions, { ...managers.constructions, boxFormula: boxFormulaOf("constructions") });
  useCaptureColumns(COST_TABLES.constructionValues, { ...managers.constructionValues, boxFormula: boxFormulaOf("constructions") });
  useCaptureColumns(COST_TABLES.installations, { ...managers.installations, boxFormula: boxFormulaOf("installations") });
  useCaptureColumns(COST_TABLES.installationValues, { ...managers.installationValues, boxFormula: boxFormulaOf("installations") });
  useCaptureColumns(INDIRECTS_TABLE, { ...managers.indirects, boxFormula: boxFormulaOf("indirects") });
  // The land closes the page while it is alone on it: its box lists the values added to the physical value too.
  useCaptureColumns(COST_TABLES.land, { ...managers.land, boxFormula: boxFormulaOf("land") });

  /** D) taken out whole: its trash, or its subbloque's. «Deshacer» brings every row back. */
  function clearIndirects() {
    if (!draft) return;
    const before = draft;
    const next = withoutIndirects(draft);
    history.record(draft, null);
    setDraft(next);
    saveDraft(next);
    toast.success("Se quitaron los costos indirectos", {
      description: "Ctrl+Z también lo deshace.",
      action: {
        label: "Deshacer",
        onClick: () => {
          const current = draftRef.current;
          if (!current) return;
          const restored = { ...withIndirectsBack({ ...current, columns: { ...current.columns, removedIndirects: undefined } }), indirects: [...before.indirects, ...current.indirects] };
          history.record(current, null);
          setDraft(restored);
          saveDraft(restored);
        },
      },
    });
  }
  /**
   * A removal has no blur to wait for: it saves at once, and «Deshacer» (or
   * Ctrl+Z) brings the row back (video 7.4, 20:27). A construction removed
   * here stays described in its section; the installations numbered 1, 2,
   * 3… are numbered again, here and in the table of the construction section.
   */
  /** Rows typed in the table with its own «+ fila»: each one is a row of the calculation, with what was typed in its cells. */
  function insertTableRows(list: RowList, inserted: CaptureInsertedRow[]) {
    const before = draftRef.current;
    if (!before || readOnly) return;
    const next = inserted.reduce((current, row) => withTypedRow(rowAdded(current, list), list, row.cells), before);
    history.record(before, null);
    setDraft(next);
    saveDraft(next);
  }
  /** Rows of a list taken out of the calculation, one or several at once (video 10.2, 01:35); one step of the panel's undo. */
  function removeRows(list: RowList, indexes: number[]) {
    if (!draft) return;
    const before = draft;
    const gone = [...new Set(indexes)].filter((index) => index >= 0 && index < draft[list].length);
    if (!gone.length) return;
    const next = withoutCostRows(draft, list, gone);
    history.record(draft, null);
    setDraft(next);
    saveDraft(next);
    const removed = before[list][gone[0]];
    const removedRef = list === "constructions" ? (removed as Draft["constructions"][number] | undefined)?.ref.trim() ?? "" : "";
    const name = gone.length > 1
      ? `Se quitaron ${gone.length} ${list === "constructions" ? "construcciones" : list === "installations" ? "instalaciones" : "indirectos"} del cálculo`
      : list === "constructions"
        ? `Se quitó ${removedRef || "la construcción"} del cálculo`
        : list === "installations" ? `Se quitó la instalación ${(removed as Draft["installations"][number] | undefined)?.ref ?? ""}`.trim() : "Se quitó el indirecto";
    toast.success(name, {
      description: "Ctrl+Z también lo deshace.",
      action: {
        label: "Deshacer",
        onClick: () => {
          const current = draftRef.current;
          if (!current) return;
          // Nothing changed since: the step back. Otherwise the rows go back to their places in what there is now.
          if (current === next) {
            history.undo(current);
            return;
          }
          const restored = withCostRowsBack(current, list, gone, before);
          history.record(current, null);
          setDraft(restored);
          saveDraft(restored);
        },
      },
    });
  }
  /** The columns of a table changed from the table itself: a step of the panel's undo, saved at once. */
  function applyColumns(list: DemeritList, factors: DemeritColumnsDto, change: (current: Draft) => Draft = (current) => current) {
    if (!draft) return;
    history.record(draft, null);
    const next = change({ ...draft, columns: { ...draft.columns, [list]: factors } });
    setDraft(next);
    saveDraft(next);
  }
  const insertedFactors = useRef(new Set<string>());
  function insertDemerit(list: DemeritList, after: DemeritColumn, name: string, columnId: string) {
    if (!draft || insertedFactors.current.has(columnId)) return;
    insertedFactors.current.add(columnId);
    const factors = draft.columns[list];
    if (factors.extra.length >= MAX_EXTRA_DEMERIT_FACTORS) {
      toast.warning(`Los factores de demérito llevan hasta ${MAX_EXTRA_DEMERIT_FACTORS} factores agregados.`, { description: "La columna no se agregó. Una columna fuera de «Factores de Demérito» también se puede usar en la fórmula del FRe." });
      return;
    }
    const position = typeof after === "number" ? after + 1 : 0;
    const typed = /^(nueva )?columna( \d+)?$/i.test(name.trim()) ? "" : name.trim();
    const extra = [...factors.extra.slice(0, position), typed || `Factor ${factors.extra.length + 1}`, ...factors.extra.slice(position)];
    const before = draft;
    applyColumns(list, { ...factors, extra }, (current) => withDemeritColumnsMoved({
      ...current,
      [list]: current[list].map((row) => ({ ...row, extraFactors: [...row.extraFactors.slice(0, position), ...(position > row.extraFactors.length ? [] : [""]), ...row.extraFactors.slice(position)] })),
    } as Draft, list, position, 1));
    toast.success(`«${extra[position]}» quedó como factor de demérito y multiplica el FRe.`, {
      description: "Vacío vale 1. Cambia su nombre en el encabezado; su fórmula está en la celda del FRe.",
      duration: 10_000,
      action: { label: "Deshacer", onClick: () => undoTo(before) },
    });
  }
  function removeDemerit(list: DemeritList, position: number) {
    if (!draft) return;
    const factors = draft.columns[list];
    const before = draft;
    applyColumns(list, { ...factors, extra: factors.extra.filter((_, index) => index !== position) }, (current) => withDemeritColumnsMoved({
      ...current,
      [list]: current[list].map((row) => ({ ...row, extraFactors: row.extraFactors.filter((_, index) => index !== position) })),
    } as Draft, list, position, -1));
    toast.success(`«${factors.extra[position]?.trim() || `Factor ${position + 1}`}» salió de los factores de demérito y del FRe.`, {
      description: "Ctrl+Z también lo deshace.",
      duration: 10_000,
      action: { label: "Deshacer", onClick: () => undoTo(before) },
    });
  }
  /** The state before a change of the columns, when nothing else changed since; a step back otherwise. */
  function undoTo(before: Draft) {
    const current = draftRef.current;
    if (!current) return;
    history.record(current, null);
    setDraft(before);
    saveDraft(before);
  }
  useEffect(() => {
    if (!draft || readOnly) {
      tableRows.set(null);
      return;
    }
    const at = costCaptureColumns(draft.columns);
    const constructions = draft.constructions.map((row) => row.ref);
    const installations = draft.installations.map((row) => row.ref);
    tableRows.set({
      demeritAt: (list, columnId) => {
        const id = columnId.toLowerCase();
        const places = at[list];
        const extra = places.extraFactors.indexOf(id);
        if (extra !== -1) return extra;
        const known: Array<[string, DemeritColumn]> = [
          [places.conservation, "conservation"], [places.ageFactor, "age"], [places.otherFactor, "other"], [places.resultantFactor, "resultant"],
        ];
        return known.find(([place]) => place === id)?.[1] ?? null;
      },
      renameDemerit: (list, column, name) => {
        const factors = draft.columns[list];
        applyColumns(list, column === "other" ? { ...factors, other: name } : { ...factors, extra: factors.extra.map((item, index) => (index === column ? name : item)) });
      },
      insertDemerit,
      removeDemerit,
      rowsOf: (list, values) => {
        if (list === "constructions") return (values ? at.constructionValues : at.constructions).rows(constructions);
        if (list === "installations") return (values ? at.installationValues : at.installations).rows(installations);
        const ids = at.indirects.rows(draft.indirects.length);
        const places = costIndirectOrder(inputOf(draft).indirects);
        return draft.indirects.map((_, index) => ids[places.indexOf(index)] ?? "");
      },
      remove: removeRows,
      insert: insertTableRows,
      clearIndirects,
      boxOptions: () => [
        {
          key: "valor",
          label: "Valor que suma al valor físico",
          group: "Del cálculo",
          beside: `${COST_PHYSICAL_VALUE_BOX}.total`,
          run: () => {
            addExtraValue();
            return null;
          },
        },
        ...(draft.indirects.length ? [] : [{
          key: "indirectos",
          label: "Costos indirectos (D)",
          group: "Del cálculo",
          beside: `${COST_PHYSICAL_VALUE_BOX}.total`,
          run: () => {
            addIndirects();
            return null;
          },
        }]),
      ],
      renameValue: (id, label) => setExtraValue(id, { label }),
      removeValue: (id) => {
        const items = draft.columns.extraValues ?? [];
        const index = items.findIndex((item) => item.id === id);
        if (index === -1) return null;
        changeExtraValues((current) => current.filter((item) => item.id !== id));
        return {
          message: `«${items[index].label || DEFAULT_EXTRA_VALUE_LABEL}» ya no suma al valor físico.`,
          undo: () => {
            const current = draftRef.current;
            if (!current || (current.columns.extraValues ?? []).some((item) => item.id === id)) return;
            const back = [...(current.columns.extraValues ?? [])];
            back.splice(index, 0, items[index]);
            history.record(current, null);
            const next = { ...current, columns: { ...current.columns, extraValues: back } };
            setDraft(next);
            saveDraft(next);
          },
        };
      },
    });
  });
  // The values the appraiser adds to the physical value (video 8.14, 43:50): saved at once, as a row taken out.
  function changeExtraValues(change: (items: NonNullable<CostColumnsDto["extraValues"]>) => NonNullable<CostColumnsDto["extraValues"]>) {
    if (!draft) return;
    history.record(draft, null);
    const items = change(draft.columns.extraValues ?? []);
    const { extraValues: _before, ...rest } = draft.columns;
    const next = { ...draft, columns: items.length ? { ...rest, extraValues: items } : rest };
    setDraft(next);
    saveDraft(next);
  }
  function addExtraValue() {
    const items = draft?.columns.extraValues ?? [];
    if (items.length >= MAX_COST_EXTRA_VALUES) {
      toast.info(`El valor físico lleva hasta ${MAX_COST_EXTRA_VALUES} valores agregados.`);
      return;
    }
    const taken = new Set(items.map((item) => item.id));
    let number = items.length + 1;
    while (taken.has(`v${number}`)) number += 1;
    changeExtraValues((current) => [...current, { id: `v${number}`, label: DEFAULT_EXTRA_VALUE_LABEL, amount: null }]);
  }
  function setExtraValue(id: string, patch: Partial<{ label: string; amount: number | null }>) {
    changeExtraValues((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }
  function addIndirects() {
    if (!draft) return;
    if (!draft.columns.removedIndirects?.length) {
      history.record(draft, null);
      setDraft({ ...draft, indirects: [...draft.indirects, { concept: "", percentage: "", base: "", figures: {} }] });
      return;
    }
    // Taken out before with rows: they come back as they were, counting again.
    history.record(draft, null);
    const next = withIndirectsBack(draft);
    setDraft(next);
    saveDraft(next);
    toast.success("Los costos indirectos volvieron con sus renglones.");
  }

  if (loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  if (!calculation || !draft || !derived) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Cargando el enfoque de costos…
      </div>
    );
  }

  const { input, live } = derived;
  const installationKey = (ref: string) => `costos.instalaciones.${ref}`;
  const step = (key: string) => live.trace?.find(key);
  /** What the formula gives, for the placeholder of a factor the appraiser may type over. */
  const formulaValue = (key: string) => {
    const found = step(key);
    if (!found) return undefined;
    return typeof found.inputs.formula === "number" ? found.inputs.formula : found.value;
  };
  const config = costEngineConfig({ ...input, precision: calculation.precision });
  const marketValue = calculation.market.adoptedUnitValue;
  const reference = landReferenceArea({ land: input.land, market: calculation.market });
  const pickedRefs = new Set(draft.constructions.map((row) => row.ref.trim().toLowerCase()));
  const unpickedTypes = calculation.types.filter((type) => !pickedRefs.has(type.ref.trim().toLowerCase()));

  const save = (next = draft) => saveDraft(next);
  // Each change is one step of «Deshacer»; typing in one field is one step, as in the document.
  const record = (cell: string | null) => history.record(draft, cell);
  // A select has no blur to wait for: it saves as soon as it changes.
  const change = (patch: Partial<Pick<Draft, "rounding">> & { surfacePower?: number }) => {
    const land = patch.surfacePower === undefined ? draft.land : { ...draft.land, surfacePower: String(patch.surfacePower) };
    const next = { ...draft, land, rounding: patch.rounding ?? draft.rounding };
    record(null);
    setDraft(next);
    save(next);
  };

  const setLand = (key: keyof Omit<Draft["land"], "factors">) => (event: { target: { value: string } }) => {
    record(`land.${key}`);
    setDraft((current) => current && { ...current, land: { ...current.land, [key]: event.target.value } });
  };
  const setFactor = (key: LandFactorKey) => (event: { target: { value: string } }) => {
    record(`land.factors.${key}`);
    setDraft((current) => current && { ...current, land: { ...current.land, factors: { ...current.land.factors, [key]: event.target.value } } });
  };
  function setRow<K extends "constructions" | "installations" | "indirects">(list: K, index: number, key: string, next: string) {
    record(`${list}.${index}.${key}`);
    setDraft((current) => current && {
      ...current,
      [list]: current[list].map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: next } : row)),
    });
  }
  // The list beside Cons. is a select too: it saves at once. The state picked is written in the cell with its factor,
  // «Nuevo = 0.98», replacing what was typed (video 8.12, 29:30); the calculation takes the number. «Sin calificar» empties it.
  const pickRating = (list: "constructions" | "installations", index: number, rating: string) => {
    const criterion = conservationCriterionOfColumns(draft.columns[list]);
    const ross = criterion.kind === "ROSS_HEIDECKE";
    const picked = ross
      ? CONSERVATION_RATINGS.find((item) => String(item.rating) === rating)
      : criterion.options.find((option) => option.label === rating);
    const text = !picked ? "" : "rating" in picked ? `${picked.state} = ${picked.factor}` : `${picked.label} = ${picked.factor}`;
    record(null);
    const next = {
      ...draft,
      [list]: draft[list].map((row, rowIndex) => (rowIndex !== index ? row : { ...row, conservationRating: ross ? rating : "", conservation: text })),
    };
    setDraft(next);
    save(next);
  };
  // The criterion of a table: typed changes wait for the field to be left; picking a criterion or adding a state saves at once.
  const changeCriterion = (list: "constructions" | "installations", criterion: ConservationCriterionDto, commit: boolean) => {
    record(commit ? null : `criterio.${list}`);
    // The rows that took a state's factor from the table follow it when it changes (video 9.6, 07:21).
    const before = conservationCriterionOfColumns(draft.columns[list]);
    const next = {
      ...draft,
      columns: { ...draft.columns, [list]: { ...draft.columns[list], conservation: criterion } },
      [list]: draft[list].map((row) => {
        const conservation = followConservationCriterion(row.conservation, before, criterion);
        return conservation === row.conservation ? row : { ...row, conservation };
      }),
    };
    setDraft(next);
    if (commit) save(next);
  };
  const setExtraFactor = (list: "constructions" | "installations", index: number, position: number, text: string) => {
    record(`${list}.${index}.extraFactors.${position}`);
    setDraft((current) => current && {
      ...current,
      [list]: current[list].map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        const extraFactors = Array.from({ length: Math.max(row.extraFactors.length, position + 1) }, (_, item) => row.extraFactors[item] ?? "");
        extraFactors[position] = text;
        return { ...row, extraFactors };
      }),
    });
  };
  /**
   * The name of an installation in the cost approach (video 7.4, 28:00):
   * linked, its description in the construction section; unlinked, a name
   * of its own (a short one for the cost tables) that is not written there.
   */
  const toggleNameLink = (index: number) => {
    const row = draft.installations[index];
    if (!row) return;
    const linked = typeof row.costName !== "string";
    const next = {
      ...draft,
      installations: draft.installations.map((item, position) => {
        if (position !== index) return item;
        if (linked) return { ...item, costName: item.description };
        const { costName: _own, ...rest } = item;
        return rest;
      }),
    };
    record(null);
    setDraft(next);
    save(next);
  };
  // The type is a select: picking one saves at once.
  const pickConstruction = (index: number, ref: string) => {
    record(null);
    const next = { ...draft, constructions: draft.constructions.map((row, rowIndex) => (rowIndex === index ? { ...row, ref } : row)) };
    setDraft(next);
    save(next);
  };
  const addRow = (list: "constructions" | "installations" | "indirects") => {
    record(null);
    // With B) or C) deleted from the dictamen the row was added where nobody saw it (video 10.5, 01:40): they come back with it.
    if (list !== "indirects") showTable(costCaptureColumns(draft.columns)[list].table);
    insertRow(list);
  };
  const insertRow = (list: "constructions" | "installations" | "indirects") => setDraft((current) => (current ? rowAdded(current, list) : current));
  const rowAdded = (current: Draft, list: "constructions" | "installations" | "indirects"): Draft => {
    // A new construction row picks the first type not valued yet, and takes it back into the cost approach.
    // With every type valued (or none at all), it is a new type, T-1, T-2…: its data is written in this same
    // table and the type is created with it, in INF. CONSTRUCCIÓN too (video 8.14, 43:20: B could not be captured).
    if (list === "constructions") {
      const picked = unpickedTypes[0]?.ref;
      if (!picked) {
        const ref = nextCaptureRef("types", [...calculation.types.map((type) => type.ref), ...current.constructions.map((row) => row.ref)]);
        const fresh = { ...percentRow(emptyConstructionCost(ref)), description: "", area: "", age: "", usefulLife: "" };
        return { ...current, constructions: [...current.constructions, fresh] };
      }
      const excludedTypes = (current.columns.excludedTypes ?? []).filter((item) => item.trim().toLowerCase() !== picked.trim().toLowerCase());
      return {
        ...current,
        columns: { ...current.columns, excludedTypes },
        constructions: [...current.constructions, percentRow(emptyConstructionCost(picked))],
      };
    }
    // The next free number: with 1 and 3 left, a new one is 4, not a second 3 the save refuses (and the row was lost on reloading).
    if (list === "installations") {
      const ref = nextCaptureRef("installations", current.installations.map((row) => row.ref));
      return { ...current, installations: [...current.installations, { ...percentRow(emptyInstallation(current.installations.length)), ref }] };
    }
    return { ...current, indirects: [...current.indirects, { concept: "", percentage: "", base: "", figures: {} }] };
  };

  /** `grouping`: amounts and areas show their thousands separator; factors, ages and percentages do not. */
  const textInput = (
    list: "constructions" | "installations" | "indirects", index: number, key: string, current: string, label: string, numeric = true, placeholder?: string, grouping = false, title?: string,
    missing = false,
  ) => {
    const Control = numeric ? FormulaInput : Input;
    return (
      <Control
        {...(numeric && grouping ? { grouping: true } : {})}
        // A factor's formula shows its result with the factors' decimals, as the system's figure beside it.
        {...(numeric && (key === "ageFactor" || key === "otherFactor") ? { decimals } : {})}
        aria-label={label}
        className={cn(cell, missing && MISSING_CELL)}
        disabled={readOnly}
        value={current}
        placeholder={placeholder}
        // The browser's own suggestions (1.1, 100…) covered the cells (video 7.4, 26:45).
        autoComplete="off"
        data-cost-cell={`${list}.${index}.${key}`}
        data-missing-data={missing ? "" : undefined}
        title={missing ? `${label}. ${MISSING_HINT}` : title ?? (placeholder === undefined ? undefined : `${label}. ${FORMULA_HINT}`)}
        // The age factor, the base of an indirect and a conservation from its rating are calculated while empty.
        data-no-fill={key === "ageFactor" || key === "base" || (key === "conservation" && placeholder !== undefined) ? "computed" : undefined}
        onChange={(event) => setRow(list, index, key, event.target.value)}
      />
    );
  };
  // A percentage from 0 to 100, stored as a fraction; the % sign sits next to it.
  const percentInput = (
    list: "constructions" | "installations" | "indirects", index: number, key: "completion" | "undivided" | "percentage", current: string, label: string, placeholder = "100",
  ) => (
    <div className="flex items-center gap-0.5">
      <FormulaInput
        aria-label={`${label} (%)`}
        className={cell}
        disabled={readOnly}
        value={current}
        placeholder={placeholder}
        autoComplete="off"
        data-cost-cell={`${list}.${index}.${key}`}
        onChange={(event) => setRow(list, index, key, event.target.value)}
      />
      <span className="text-muted-foreground">%</span>
    </div>
  );
  // Placeholder of a factor with a formula: the formula's result with the valuation's decimals, shown while the field is empty;
  // a dash while the row lacks what the formula needs (it used to say «Fórmula», video 7.4, 24:10).
  const decimals = factorDecimals(calculation.precision);
  const hint = (formula: number | null | undefined) => (formula === undefined || formula === null
    ? "—"
    : formula.toLocaleString("es-MX", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  const hintTitle = (label: string, formula: number | null | undefined) =>
    `${label}. ${formula === undefined || formula === null ? PENDING_FORMULA_HINT : FORMULA_HINT}`;
  /**
   * The demerit factors of a row: Cons. typed or, empty, the one of the
   * calificación; Edad and FRe by formula unless typed; Otro typed (1 when empty).
   */
  const demeritCells = (
    list: "constructions" | "installations",
    index: number,
    row: { conservation: string; conservationRating: string; ageFactor: string; otherFactor: string; extraFactors: string[]; resultantFactor: string; completion: string; undivided: string },
    key: string,
    age: number | null,
    usefulLife: number | null,
    cellAt: (column: string) => CaptureAddress,
    columns: { conservation: string; ageFactor: string; otherFactor: string; extraFactors: string[]; resultantFactor: string; completion: string; undivided: string },
    missing: string[],
  ) => {
    const criterion = conservationCriterionOfColumns(draft.columns[list]);
    const ross = criterion.kind === "ROSS_HEIDECKE";
    const rated = ross ? CONSERVATION_RATINGS.find((item) => String(item.rating) === row.conservationRating) ?? null : null;
    const fromRating = rated?.factor ?? null;
    const read = readConservationText(row.conservation, criterion);
    const consProblem = row.conservation.trim() !== "" && read.conservation === null;
    const consMissing = missing.includes("conservation") && !consProblem;
    // Edad and FRe as the calculation gives them; a row without its value (or not complete) gets them too.
    const extras = draft.columns[list].extra.map((_, position) => parseDecimal(row.extraFactors[position] ?? "") ?? 1);
    const base = {
      ref: key, age, usefulLife, conservation: read.conservation ?? fromRating,
      otherFactor: parseDecimal(row.otherFactor) ?? 1, ...(extras.length ? { extraFactors: extras } : {}),
    };
    const typedAge = parseDecimal(row.ageFactor);
    const ageFormula = formulaValue(`${key}.factorEdad`) ?? demeritPreview(base, config).ageFactor;
    const resultantFormula = formulaValue(`${key}.factorResultante`)
      ?? demeritPreview({ ...base, ...(typedAge === null ? {} : { ageFactor: typedAge }) }, config).resultantFactor;
    const ageLabel = "Factor de edad = 1 − (edad / vida útil)^1.4";
    return (
      <>
        {/* Cons.: a free cell («0.98», «Nuevo = 0.98») and, beside it, the list of the criterion's states: one row, as any cell (video 8.12, 29:30). */}
        <CaptureSlot at={cellAt(columns.conservation)}>
          <span className="flex w-full min-w-0 items-center gap-0.5">
            <Input
              aria-label="Factor de conservación (Cons.)"
              className={cn(cell, "flex-1", (consProblem || consMissing) && MISSING_CELL)}
              disabled={readOnly}
              value={row.conservation}
              placeholder={rated ? `${rated.state} = ${rated.factor}` : undefined}
              autoComplete="off"
              data-cost-cell={`${list}.${index}.conservation`}
              data-no-fill={rated ? "computed" : undefined}
              data-missing-data={consMissing ? "" : undefined}
              aria-invalid={consProblem || undefined}
              title={consProblem
                ? "No se lee un factor: escribe un número (0.98), un estado de la lista o «Estado = factor»."
                : consMissing ? `Factor de conservación (Cons.). ${MISSING_HINT}` : "Escribe el factor (0.98) o elige el estado en la flecha: se escribe «Nuevo = 0.98» y el cálculo toma el número."}
              onChange={(event) => setRow(list, index, "conservation", event.target.value)}
            />
            <ConservationRatingSelect
              value={ross ? row.conservationRating : read.state ?? ""}
              criterion={criterion}
              disabled={readOnly}
              label={ross ? "Estado de conservación y calificación (Ross-Heidecke)" : `Estado de conservación (${criterion.name.trim() || CONSERVATION_CRITERION_LABELS[criterion.kind]})`}
              onChange={(rating) => pickRating(list, index, rating)}
            />
          </span>
        </CaptureSlot>
        <CaptureSlot at={cellAt(columns.ageFactor)}>{textInput(list, index, "ageFactor", row.ageFactor, ageLabel, true, hint(ageFormula), false, hintTitle(ageLabel, ageFormula))}</CaptureSlot>
        <CaptureSlot at={cellAt(columns.otherFactor)}>{textInput(list, index, "otherFactor", row.otherFactor, draft.columns[list].other, true, "1")}</CaptureSlot>
        {draft.columns[list].extra.map((name, position) => (columns.extraFactors[position] ? (
          <CaptureSlot key={position} at={cellAt(columns.extraFactors[position])}>
            <FormulaInput
              aria-label={name.trim() || `Factor ${position + 1}`}
              decimals={decimals}
              className={cell}
              disabled={readOnly}
              value={row.extraFactors[position] ?? ""}
              placeholder="1"
              autoComplete="off"
              data-cost-cell={`${list}.${index}.extraFactors.${position}`}
              onChange={(event) => setExtraFactor(list, index, position, event.target.value)}
            />
          </CaptureSlot>
        ) : null))}
        <CaptureSlot at={cellAt(columns.resultantFactor)}>
          <FormulaInput
            aria-label="Factor resultante FRe = Cons. × Edad × Otro"
            decimals={decimals}
            data-no-fill="computed"
            className={resultCell}
            disabled={readOnly}
            value={row.resultantFactor}
            placeholder={hint(resultantFormula)}
            autoComplete="off"
            data-cost-cell={`${list}.${index}.resultantFactor`}
            title={hintTitle(`Factor resultante FRe = ${demeritLabels(draft.columns[list]).slice(0, -1).join(" × ")}`, resultantFormula)}
            onChange={(event) => setRow(list, index, "resultantFactor", event.target.value)}
          />
        </CaptureSlot>
        <CaptureSlot at={cellAt(columns.completion)}>{percentInput(list, index, "completion", row.completion, "Grado de terminación")}</CaptureSlot>
        <CaptureSlot at={cellAt(columns.undivided)}>{percentInput(list, index, "undivided", row.undivided, "Indiviso")}</CaptureSlot>
      </>
    );
  };
  /**
   * A figure the calculation gives, open to be written over (video 9.3,
   * 25:08): while it is empty it shows the calculation's, with its formula on
   * entering it; what is written enters what comes after it. A row that does
   * not enter the calculation yet has none.
   */
  const figureCell = (path: string, text: string, address: CaptureAddress, key: string, label: string, onText: (text: string) => void) => {
    const given = step(key);
    if (!given) return null;
    return (
      <CaptureSlot at={address}>
        <FormulaInput
          grouping
          aria-label={label}
          data-no-fill="computed"
          data-cost-cell={path}
          className={cn(cell, "text-right", !text && "text-foreground placeholder:text-foreground")}
          disabled={readOnly}
          value={text}
          placeholder={money(given.value)}
          title={FORMULA_HINT}
          onChange={(event) => onText(event.target.value)}
        />
      </CaptureSlot>
    );
  };
  const setRowFigure = (list: "constructions" | "installations" | "indirects", index: number, name: string) => (text: string) => {
    record(`${list}.${index}.figures.${name}`);
    setDraft((current) => current && {
      ...current,
      [list]: current[list].map((row, rowIndex) => (rowIndex === index ? { ...row, figures: withFigureText(row.figures, name, text) } : row)),
    });
  };
  const setLandFigure = (name: LandFigure) => (text: string) => {
    record(`land.figures.${name}`);
    setDraft((current) => current && { ...current, land: { ...current.land, figures: withFigureText(current.land.figures, name, text) } });
  };
  /** The three figures of a row of values: VRN parcial, VNR unitario and VNR parcial. */
  const rowFigures = (list: "constructions" | "installations", index: number, figures: FigureTexts, key: string, values: typeof at.constructionValues, rowId: string) => (
    <>
      {(Object.keys(ROW_FIGURES) as RowFigure[]).map((name) => (
        <Fragment key={name}>
          {figureCell(`${list}.${index}.figures.${name}`, figures[name] ?? "", { table: values.table, row: rowId, column: values.figures[name] }, `${key}.${ROW_FIGURES[name]}`, ROW_FIGURE_LABELS[name], setRowFigure(list, index, name))}
        </Fragment>
      ))}
    </>
  );
  // Where each datum sits in the tables of the page (cost-document.ts): it is typed there, not in a table of the panel.
  const at = costCaptureColumns(draft.columns);
  const constructionKeys = draft.constructions.map((row) => row.ref);
  const installationKeys = draft.installations.map((row) => row.ref);
  const constructionRowIds = at.constructions.rows(constructionKeys);
  const constructionValueRowIds = at.constructionValues.rows(constructionKeys);
  const installationRowIds = at.installations.rows(installationKeys);
  const installationValueRowIds = at.installationValues.rows(installationKeys);
  const indirectRowIds = at.indirects.rows(draft.indirects.length);
  const indirectPlaces = costIndirectOrder(input.indirects);
  const landCell = (column: string) => ({ table: at.land.table, row: at.land.row, column });
  // The table the physical value closes, where the values added to it are captured.
  const physicalTable = capturePages ? costPhysicalValueTable(capturePages.blocks) : null;
  const surfaceFormula = step("costos.terreno.factorSuperficie")?.formula;
  // Where each value's figure sits: the box closing its table; the physical value closes the last table of the page.
  const partTable = (key: Exclude<ConcludedKey, "physicalValue">) => ({
    land: at.land.table, constructions: at.constructionValues.table, installations: at.installationValues.table, indirects: at.indirects.table,
  })[key];
  const result = live.result;
  // A part shows in its own box and in the closing one: the rounding is one, changed from either (video 8.16, 08:24).
  // The part whose own box is folded into the closing one (it closes the same table) has it there.
  const roundingSlots = result && physicalTable ? ROUNDING_FIELDS.flatMap((field) => {
    const amountShown = roundedAmount(result, field.key);
    const key = field.key;
    const boxes: CaptureAddress[] = key === "physicalValue"
      ? [{ table: physicalTable, box: `${COST_PHYSICAL_VALUE_BOX}.total` }]
      : [
          ...(partTable(key) === physicalTable ? [] : [{ table: partTable(key), box: "valor.0" }]),
          { table: physicalTable, box: `${COST_PHYSICAL_VALUE_BOX}.${costPartRowId(PART_LETTERS[key])}` },
        ];
    return boxes.map((address) => ({ field, address, amount: amountShown }));
  }) : [];
  // What a figure of the boxes is calculated with, read in the bar when it is entered (video 9.3, 25:08).
  const addressFormula = (address: CaptureAddress) => ("box" in address && address.box ? costBoxFormula(costBoxTableOf(address.table), address.box, live.trace) : null);
  const setRounding = (key: ConcludedKey, digits: RoundingDigits) => change({ rounding: { ...draft.rounding, [key]: digits } });
  const setBoxRounding = (key: CostBoxAmount, digits: RoundingDigits) => change({
    rounding: { ...draft.rounding, boxes: { ...draft.rounding.boxes, [key]: digits } },
  });
  const addRowButton = (list: "constructions" | "installations" | "indirects", label: string, reason: string | null = null) => (
    <span title={reason ?? undefined} className="inline-flex items-center gap-2">
      <Button type="button" size="sm" variant="outline" className="w-fit" disabled={readOnly || reason !== null} onClick={() => (list === "indirects" && !draft.indirects.length ? addIndirects() : addRow(list))}>
        <Plus data-icon="inline-start" /> {label}
      </Button>
    </span>
  );

  return (
    <section
      className="grid gap-2 empty:hidden"
      aria-label="Cálculo del enfoque de costos"
      onInput={(event) => {
        const field = event.target;
        if (!(field instanceof HTMLInputElement) || !savesTypedText(field.dataset.costCell, field.value)) return;
        if (typedTextTimer.current !== null) window.clearTimeout(typedTextTimer.current);
        typedTextTimer.current = window.setTimeout(() => saveTypedText.current(), LIVE_TEXT_DELAY);
      }}
      onFocus={(event) => {
        const field = event.target;
        if (field instanceof HTMLInputElement && field.dataset.costCell) entered.current = { cell: field.dataset.costCell, text: field.value };
      }}
      onBlur={(event) => {
        // A text cell left with only the «=» of a formula begun keeps what it had (video 9.6, 05:27).
        const field = event.target;
        const at = entered.current;
        if (field instanceof HTMLInputElement && at && field.dataset.costCell === at.cell) {
          const next = withUnfinishedFormulaUndone(draft, at.cell, field.value, at.text);
          if (next !== draft) {
            setDraft(next);
            save(next);
            return;
          }
        }
        save();
      }}
      onKeyDown={(event) => history.onKeyDown(event, draft)}
      data-calculation-strip="costos"
    >
      {/* On «Configuración de la sección»: what is done with the calculation and what it configures that is not a table of the dictamen
          (videos 7.4, 18:49, and 9.3, 10:53), in few lines; everything else is captured in the tables of its block. */}
      <CaptureSlot at={{ table: SECTION_CONFIG_SLOT, part: "after" }} fallback>
        <span className="inline-flex flex-wrap items-center gap-1">
          {saving ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Guardando" /> : null}
          <ConfigHint label="Cómo se llenan las tablas">
            <span className="grid max-h-80 gap-1.5 overflow-y-auto">
              <span>Los datos del enfoque se capturan abajo, en las tablas de su bloque: las celdas en blanco son tuyas y las grises las calcula el sistema.</span>
              <span>
                Los factores con fórmula en el Excel (Sup. y FRe del terreno; Edad y FRe de construcciones e instalaciones) se calculan solos mientras su celda está vacía; el número gris es el resultado de la fórmula. Escribe un valor para sustituirla y bórralo para volver a la fórmula. El factor de conservación (Cons.) sale del estado de conservación y su calificación mientras no escribas otro.
              </span>
              <span>
                B) Cada tipo escrito en la tabla de tipos de construcción de la sección INF. CONSTRUCCIÓN entra solo, con su referencia, descripción, superficie, edad y vida útil: aquí capturas sus columnas de costo. Quitar un renglón lo saca del cálculo y del enfoque impreso; el tipo sigue en esa tabla y vuelve con «+ Construcción». Si B) no toma tu tabla de tipos (de cualquier sección), elígela con «Vincular con la tabla de construcciones», bajo la tabla.
              </span>
              <span data-testid="cost-installations-legend">
                C) P/C: P = Privativa, C = Común. Las sumas privativa y común son informativas; el subtotal incluye las dos. Las instalaciones están vinculadas con la tabla de instalaciones especiales, elementos accesorios y obras complementarias, en la sección donde esté (INF. CONSTRUCCIÓN, INFO TERRENO u otra): lo que agregues o cambies allá (descripción, unidad, cantidad, edad, vida útil) llega aquí, y lo de aquí se escribe allá. Un renglón agregado con «+ fila» de esta tabla cuenta en el cálculo igual que uno de «Agregar apartado…». Con la cadena de cada renglón desvinculas solo el nombre, para escribir aquí uno más breve. Si C) no toma tu tabla, elígela con «Vincular con la tabla de instalaciones especiales…», bajo la tabla.
              </span>
              <span>D) Costos indirectos, solo si el avalúo los lleva: concepto, porcentaje (10 = 10 %) y base. Con la base vacía se calculan sobre el valor de construcciones e instalaciones. Las columnas Base e Importe se pueden eliminar de la tabla.</span>
              <span>Valor físico: suma A, B y C (y D, si hay indirectos). Con «+ Renglón» de su recuadro agregas otro valor con su importe, y el valor físico lo suma; ahí mismo se agregan los costos indirectos (D).</span>
            </span>
          </ConfigHint>
          {!readOnly ? (
            <span className="inline-flex flex-wrap items-center gap-1" role="group" aria-label="Deshacer y rehacer del cálculo">
              <Button type="button" size="xs" variant="ghost" disabled={!history.canUndo} title="Deshacer el último cambio del cálculo (Ctrl+Z)" onClick={() => history.undo(draft)}>
                <Undo2 data-icon="inline-start" /> {CALCULATION_UNDO_LABEL}
              </Button>
              <Button type="button" size="xs" variant="ghost" disabled={!history.canRedo} title="Rehacer (Ctrl+Y)" onClick={() => history.redo(draft)}>
                <Redo2 data-icon="inline-start" /> {CALCULATION_REDO_LABEL}
              </Button>
            </span>
          ) : null}
          {props.approach ? <ApproachRemoval name="costos" approach={props.approach} readOnly={readOnly} /> : null}
        </span>
      </CaptureSlot>
      <SaveRefusedNotice message={saveError} />
      {props.approach && !props.approach.included ? <ApproachLeftOutNotice name="costos" /> : null}
      {calculation.locked ? <p className="text-sm text-muted-foreground">El avalúo está concluido: el cálculo es de solo lectura.</p> : null}
      <CaptureSlot at={{ table: SECTION_CONFIG_SLOT, part: "before" }} fallback>
        <fieldset disabled={readOnly} className="flex flex-wrap items-start gap-x-4 gap-y-2 text-xs" data-cost-config="">
          <Field className="w-40 gap-1">
            {/* Without a lote tipo the homologation is against the subject, and the field says so with its measure. */}
            <span className="flex h-5 items-center gap-1">
              <FieldLabel htmlFor="cost-land-reference" className="text-xs">A) {reference.source === "subject" ? "Lote Sujeto (m²)" : "Lote Tipo (m²)"}</FieldLabel>
              <ConfigHint label="De dónde sale el lote tipo">
                <span data-testid="cost-land-reference-source">
                  {reference.source === "subject" ? LAND_REFERENCE_SOURCE.subject : `${LAND_REFERENCE_SOURCE[reference.source]} Lote tipo: ${figure(reference.area)} m².`}
                  {" "}Sup. = {surfaceFormula && surfaceFormula !== "capturado por el valuador" ? surfaceFormula : "(lote tipo / superficie del sujeto)^(1/n)"}; FRe = Neg. × Ubic. × Sup. × Serv. × Clas. × Top.
                </span>
              </ConfigHint>
            </span>
            <FormulaInput
              id="cost-land-reference" autoComplete="off"
              className="h-7 text-xs"
              grouping
              value={draft.land.referenceArea}
              placeholder={landReferencePlaceholder({ land: input.land, market: calculation.market })}
              onChange={setLand("referenceArea")}
            />
          </Field>
          <Field className="w-24 gap-1">
            <FieldLabel htmlFor="cost-land-power" className="h-5 text-xs">A) Potencia n</FieldLabel>
            <SurfacePowerSelect id="cost-land-power" size="sm" value={input.land.surfacePower} onChange={(surfacePower) => change({ surfacePower })} />
          </Field>
          {([
            ["constructions", "cost-constructions", "B) Construcciones: criterio de conservación"],
            ["installations", "cost-installations", "C) Instalaciones: criterio de conservación"],
          ] as const).map(([list, id, title]) => (
            <div key={list} className="grid min-w-56 flex-1 content-start gap-2">
              <ConservationCriterionEditor
                id={id}
                title={title}
                criterion={conservationCriterionOfColumns(draft.columns[list])}
                readOnly={readOnly}
                saved={savedCriteria}
                onSave={saveCriterion}
                onChange={(criterion, commit) => changeCriterion(list, criterion, commit)}
              />
            </div>
          ))}
          <div className="flex h-12 items-end pb-1"><CalculationPrecisionSummary precision={calculation.precision} /></div>
        </fieldset>
      </CaptureSlot>
        {unpickedTypes.length ? (
          <p className="text-xs text-muted-foreground" data-testid="cost-unpicked-types">
            Fuera del cálculo (solo descritos en la sección de construcciones): {unpickedTypes.map((type) => type.ref).join(", ")}.
          </p>
        ) : null}
        {!draft.constructions.length ? (
          <p className="rounded-md border border-[color:var(--warning,var(--border))] bg-muted/40 px-2 py-1.5 text-xs" data-testid="cost-no-constructions">
            B) Sin construcciones: el valor físico no incluye el valor de las construcciones. Agrégalas con «+ Construcción» en la tabla B) (se escriben también en INF. CONSTRUCCIÓN) o en la tabla de tipos de esa sección.
          </p>
        ) : null}
        {/* Adding a row goes under its table; while the page has no such table yet, here. */}
        <div className="flex flex-wrap items-center gap-2 empty:hidden" data-testid="cost-add-rows">
          <CaptureSlot at={{ table: at.constructions.table, part: "footer" }} fallback>
            {addRowButton("constructions", "Construcción")}
            <CostCaptureLink kind="types" readOnly={readOnly} />
            <ExhaustedLifeNote rows={input.constructions.map((row) => {
              const type = calculation.constructions.find((item) => item.ref === row.ref);
              return { ref: row.ref, age: type?.age ?? null, usefulLife: type?.usefulLife ?? null, ageFactor: row.ageFactor };
            })} />
          </CaptureSlot>
          <CaptureSlot at={{ table: at.installations.table, part: "footer" }} fallback>
            {addRowButton("installations", "Agregar apartado de instalaciones especiales, elementos accesorios y obras complementarias")}
            <CostCaptureLink kind="installations" readOnly={readOnly} />
            <ExhaustedLifeNote rows={input.installations} />
          </CaptureSlot>
          {/* Without indirects, they are added at the end of the approach, where D) goes; here only while there is no such place. */}
          {draft.indirects.length || !physicalTable ? (
            <CaptureSlot at={{ table: at.indirects.table, part: "footer" }} fallback>
              {addRowButton("indirects", draft.indirects.length ? "Indirecto" : "Costos indirectos (D)")}
            </CaptureSlot>
          ) : null}
        </div>
        {!draft.land.unitValue && !marketValue && !live.result ? <p className="text-xs text-muted-foreground">El valor unitario del terreno sale del enfoque de mercado de terrenos; captúralo ahí o escríbelo en su celda.</p> : null}
        {!live.result && live.reason ? <p className="text-sm text-muted-foreground">{live.reason}</p> : null}
        {live.result && landUnitValue({ land: input.land, market: calculation.market }) === null ? (
          <p className="text-xs text-muted-foreground">Sin valor unitario del terreno: el valor físico no incluye el terreno.</p>
        ) : null}

      {/* Each value's rounding, as an option of its figure in its box under the table (video 8.14, 05:20): «⋯» or right click. */}
      {roundingSlots.map(({ field, address, amount }) => (
        <CaptureSlot key={`${field.key}:${captureSlotKey(address)}`} at={address}>
          <RoundingMenu
            label={field.label}
            value={draft.rounding[field.key] ?? null}
            readOnly={readOnly}
            onChange={(digits) => setRounding(field.key, digits)}
          >
            <FormulaFigure formula={addressFormula(address)} label={field.label} className="rounded-sm bg-muted/70 px-1.5 py-1 text-right font-semibold tabular-nums" data-cost-rounding={field.key}>{money(amount)}</FormulaFigure>
          </RoundingMenu>
        </CaptureSlot>
      ))}
      {/* The subtotals, sums and unit values of the boxes have theirs too (video 8.16, 08:10). */}
      {capturePages ? COST_BOX_AMOUNTS.map((key) => {
        const address = COST_BOX_PLACES[key];
        const amount = costBoxText(capturePages.blocks, address);
        return amount === null ? null : (
          <CaptureSlot key={key} at={address}>
            <RoundingMenu label={BOX_AMOUNT_LABELS[key]} value={draft.rounding.boxes?.[key] ?? null} readOnly={readOnly} onChange={(digits) => setBoxRounding(key, digits)}>
              <FormulaFigure formula={addressFormula(address)} label={BOX_AMOUNT_LABELS[key]} className="rounded-sm bg-muted/70 px-1.5 py-1 text-right tabular-nums" data-cost-rounding={key}>{amount}</FormulaFigure>
            </RoundingMenu>
          </CaptureSlot>
        );
      }) : null}
      {/* A) Terreno: its row of the table of the page. */}
      <CaptureSlot at={landCell(at.land.subjectArea)}>
        <FormulaInput
          id="cost-land-area" autoComplete="off"
          grouping
          aria-label="Superficie de Sujeto (m²)"
          data-no-fill={calculation.market.subjectArea ? "computed" : undefined}
          data-cost-cell="land.subjectArea"
          className={cell}
          disabled={readOnly}
          value={draft.land.subjectArea}
          placeholder={calculation.market.subjectArea ? `De mercado: ${calculation.market.subjectArea}` : undefined}
          onChange={setLand("subjectArea")}
        />
      </CaptureSlot>
      <CaptureSlot at={landCell(at.land.unitValue)}>
        <FormulaInput
          id="cost-land-value" autoComplete="off"
          grouping
          aria-label="Valor comparativo de Mercado ($/m²)"
          data-no-fill={marketValue ? "computed" : undefined}
          data-cost-cell="land.unitValue"
          className={cell}
          disabled={readOnly}
          value={draft.land.unitValue}
          placeholder={marketValue ? `De mercado: ${marketValue}` : "Del mercado de terrenos"}
          title="Vacío: el valor unitario adoptado en el enfoque de mercado de terrenos. Escribe otro para sustituirlo."
          onChange={setLand("unitValue")}
        />
      </CaptureSlot>
      {LAND_FACTORS.map((factor) => (
        <CaptureSlot key={factor.key} at={landCell(at.land.factors[factor.key])}>
          {factor.key === "surface" ? (
            <FormulaInput
              id="cost-factor-surface" autoComplete="off"
              aria-label="Factor de superficie (Sup.)"
              decimals={decimals}
              data-no-fill="computed"
              data-cost-cell="land.surfaceFactor"
              className={cell}
              disabled={readOnly}
              value={draft.land.surfaceFactor}
              placeholder={hint(formulaValue("costos.terreno.factorSuperficie"))}
              title={`Sup. = ${surfaceFormula ?? "(lote tipo / superficie del sujeto)^(1/n)"}. ${FORMULA_HINT}`}
              onChange={setLand("surfaceFactor")}
            />
          ) : (
            <FormulaInput
              id={`cost-factor-${factor.key}`} autoComplete="off" aria-label={factor.label} decimals={decimals} className={cell} disabled={readOnly}
              data-cost-cell={`land.factors.${factor.key}`}
              value={draft.land.factors[factor.key]} onChange={setFactor(factor.key)}
            />
          )}
        </CaptureSlot>
      ))}
      <CaptureSlot at={landCell(at.land.resultantFactor)}>
        <FormulaInput
          id="cost-factor-resultant" autoComplete="off"
          aria-label="Factor resultante del terreno (FRe)"
          decimals={decimals}
          data-no-fill="computed"
          data-cost-cell="land.resultantFactor"
          className={resultCell}
          disabled={readOnly}
          value={draft.land.resultantFactor}
          placeholder={hint(formulaValue("costos.terreno.factorResultante"))}
          title={`FRe = Neg. × Ubic. × Sup. × Serv. × Clas. × Top. ${FORMULA_HINT}`}
          onChange={setLand("resultantFactor")}
        />
      </CaptureSlot>

      {figureCell("land.figures.netUnit", draft.land.figures.netUnit ?? "", landCell(at.land.figures.netUnit), "costos.terreno.valorUnitarioNeto", "Valor unitario neto del terreno", setLandFigure("netUnit"))}
      {figureCell("land.figures.value", draft.land.figures.value ?? "", landCell(at.land.figures.value), "costos.terreno.valorParcial", "Valor parcial del terreno", setLandFigure("value"))}

      {/* B) Construcciones: the cost columns of each type, in its rows of the two tables. */}
      {draft.constructions.map((row, index) => {
        const type = findConstructionType(calculation.types, row.ref);
        const rowId = constructionRowIds[index];
        const typed = withConstructionType(input.constructions[index], calculation.types);
        const missing = missingCostFields(typed, "constructions");
        const cellAt = (column: string) => ({ table: at.constructions.table, row: rowId, column });
        // The type's data, written here as in INF. CONSTRUCCIÓN: what the row has written, else the type's.
        const typeText = (key: (typeof TYPE_FIELDS)[number]) => row[key] ?? (key === "description" ? type?.description ?? "" : toText(type?.[key] ?? null));
        const setTypeField = (key: (typeof TYPE_FIELDS)[number], text: string) => {
          record(`constructions.${index}.${key}`);
          setDraft((current) => current && {
            ...current,
            constructions: current.constructions.map((item, position) => (position !== index ? item : {
              ...Object.fromEntries(TYPE_FIELDS.map((field) => [field, item[field] ?? (field === "description" ? type?.description ?? "" : toText(type?.[field] ?? null))])),
              ...item,
              [key]: text,
            })),
          });
        };
        const typeInput = (key: (typeof TYPE_FIELDS)[number], label: string, missingField = false) => (key === "description" ? (
          <Input
            aria-label={label} autoComplete="off" className={cell} disabled={readOnly} value={typeText(key)}
            data-cost-cell={`constructions.${index}.${key}`}
            title={`${label}: se escribe también en la tabla de tipos de INF. CONSTRUCCIÓN.`}
            onChange={(event) => setTypeField(key, event.target.value)}
          />
        ) : (
          <FormulaInput
            aria-label={label} autoComplete="off" className={cn(cell, missingField && MISSING_CELL)} disabled={readOnly} value={typeText(key)}
            {...(key === "area" ? { grouping: true } : {})}
            data-cost-cell={`constructions.${index}.${key}`}
            data-missing-data={missingField ? "" : undefined}
            title={missingField ? `${label}. ${MISSING_HINT}` : `${label}: se escribe también en la tabla de tipos de INF. CONSTRUCCIÓN.`}
            onChange={(event) => setTypeField(key, event.target.value)}
          />
        ));
        return (
          <Fragment key={index}>
            <CaptureSlot at={cellAt(at.constructions.ref)}>
              <select
                aria-label="Tipo de construcción"
                className="h-7 w-full min-w-16 rounded-md border border-input bg-background px-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                value={type ? type.ref : row.ref}
                disabled={readOnly}
                data-no-fill=""
                onChange={(event) => pickConstruction(index, event.target.value)}
              >
                {type ? null : <option value={row.ref}>{row.ref || "—"}</option>}
                {calculation.types.map((option) => <option key={option.ref} value={option.ref}>{option.ref}</option>)}
              </select>
            </CaptureSlot>
            <CaptureSlot at={cellAt(at.constructions.description)}>{typeInput("description", "Tipo de construcción (descripción)")}</CaptureSlot>
            <CaptureSlot at={cellAt(at.constructions.area)}>{typeInput("area", "Superficie construida (m²)", missing.includes("area"))}</CaptureSlot>
            <CaptureSlot at={cellAt(at.constructions.age)}>{typeInput("age", "Edad", missing.includes("age"))}</CaptureSlot>
            <CaptureSlot at={cellAt(at.constructions.usefulLife)}>{typeInput("usefulLife", "Vida útil", missing.includes("usefulLife"))}</CaptureSlot>
            {demeritCells("constructions", index, row, `costos.construcciones.${row.ref}`, typed.age, typed.usefulLife, cellAt, at.constructions, missing)}
            <CaptureSlot at={{ table: at.constructionValues.table, row: constructionValueRowIds[index], column: at.constructionValues.unitReplacementCost }}>
              {textInput("constructions", index, "unitReplacementCost", row.unitReplacementCost, "VRN unitario ($/m²)", true, undefined, true, undefined, missing.includes("unitReplacementCost"))}
            </CaptureSlot>
            {rowFigures("constructions", index, row.figures, `costos.construcciones.${row.ref}`, at.constructionValues, constructionValueRowIds[index])}
            {!readOnly ? (
              <CaptureSlot at={{ table: at.constructions.table, row: rowId }}>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Quitar ${row.ref} del cálculo`} title={`Quitar ${row.ref} del cálculo (el tipo sigue en INF. CONSTRUCCIÓN)`} onClick={() => removeRows("constructions", [index])}><Trash2 /></Button>
              </CaptureSlot>
            ) : null}
          </Fragment>
        );
      })}

      {/* C) Instalaciones especiales: each one in its rows of the two tables. */}
      {draft.installations.map((row, index) => {
        const numbers = input.installations[index];
        const rowId = installationRowIds[index];
        const missing = missingCostFields(numbers, "installations");
        const shareProblem = readInstallationShare(row.share) === null;
        const cellAt = (column: string) => ({ table: at.installations.table, row: rowId, column });
        const ownName = typeof row.costName === "string";
        return (
          <Fragment key={index}>
            {/* P/C is written, as any cell (video 8.12, 31:10): P or C, or the word; anything else is marked. */}
            <CaptureSlot at={cellAt(at.installations.share)}>
              <Input
                aria-label="P/C (P = Privativa, C = Común)"
                title={shareProblem ? "Escribe P (privativa) o C (común): mientras tanto cuenta como privativa." : "P = Privativa, C = Común"}
                className={cn(cell, "min-w-10 text-center uppercase", shareProblem && MISSING_CELL)}
                aria-invalid={shareProblem || undefined}
                autoComplete="off"
                maxLength={10}
                value={row.share}
                disabled={readOnly}
                data-cost-cell={`installations.${index}.share`}
                onChange={(event) => setRow("installations", index, "share", event.target.value)}
              />
            </CaptureSlot>
            <CaptureSlot at={cellAt(at.installations.ref)}>
              <InstallationRefInput
                value={row.ref}
                disabled={readOnly}
                onCommit={(ref) => {
                  // A repeated reference makes the server refuse the whole capture: said here, and the cell keeps the one it had.
                  const problem = installationRefProblem(draft.installations.map((item) => item.ref), index, ref);
                  if (problem) {
                    toast.error(problem);
                    return;
                  }
                  record(null);
                  const renamed = draft.installations.map((item, position) => (position === index ? { ...item, ref } : item));
                  const next = withRowsRenamed({ ...draft, installations: renamed }, "installations", draft.installations.map((item) => item.ref), renamed.map((item) => item.ref));
                  setDraft(next);
                  save(next);
                }}
              />
            </CaptureSlot>
            <CaptureSlot at={cellAt(at.installations.description)}>
              {ownName
                ? textInput("installations", index, "costName", row.costName ?? "", "Nombre en Costos (desvinculado de la descripción de INF. CONSTRUCCIÓN)", false, row.description, false, `Nombre propio de Costos. La descripción de INF. CONSTRUCCIÓN sigue siendo «${row.description}».`)
                : textInput("installations", index, "description", row.description, "Descripción", false)}
            </CaptureSlot>
            <CaptureSlot at={cellAt(at.installations.unit)}>{textInput("installations", index, "unit", row.unit, "Unidad", false)}</CaptureSlot>
            <CaptureSlot at={cellAt(at.installations.quantity)}>{textInput("installations", index, "quantity", row.quantity, "Cantidad", true, undefined, true, undefined, missing.includes("quantity"))}</CaptureSlot>
            <CaptureSlot at={cellAt(at.installations.age)}>{textInput("installations", index, "age", row.age, "Edad", true, undefined, false, undefined, missing.includes("age"))}</CaptureSlot>
            <CaptureSlot at={cellAt(at.installations.usefulLife)}>{textInput("installations", index, "usefulLife", row.usefulLife, "Vida útil", true, undefined, false, undefined, missing.includes("usefulLife"))}</CaptureSlot>
            {demeritCells("installations", index, row, installationKey(row.ref), numbers.age, numbers.usefulLife, cellAt, at.installations, missing)}
            <CaptureSlot at={{ table: at.installationValues.table, row: installationValueRowIds[index], column: at.installationValues.unitReplacementCost }}>
              {textInput("installations", index, "unitReplacementCost", row.unitReplacementCost, "VRN unitario", true, undefined, true, undefined, missing.includes("unitReplacementCost"))}
            </CaptureSlot>
            {rowFigures("installations", index, row.figures, installationKey(row.ref), at.installationValues, installationValueRowIds[index])}
            {!readOnly ? (
              <CaptureSlot at={{ table: at.installations.table, row: rowId }}>
                <span className="flex items-center">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-pressed={ownName}
                    aria-label={ownName ? `Vincular el nombre de la instalación ${row.ref}` : `Desvincular el nombre de la instalación ${row.ref}`}
                    title={ownName
                      ? "Nombre propio de Costos. Vincúlalo para volver a la descripción de INF. CONSTRUCCIÓN."
                      : "Nombre vinculado con la descripción de la tabla de instalaciones especiales, elementos accesorios y obras complementarias, en la sección donde esté. Desvincúlalo para escribir aquí uno más breve; edad, vida útil y cantidad siguen vinculadas."}
                    onClick={() => toggleNameLink(index)}
                  >
                    {ownName ? <Link2Off /> : <Link2 />}
                  </Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Quitar la instalación ${row.ref}`} onClick={() => removeRows("installations", [index])}><Trash2 /></Button>
                </span>
              </CaptureSlot>
            ) : null}
          </Fragment>
        );
      })}

      {/* The values added to the physical value: the amount of each one is written in its row of the box, which the sum adds. */}
      {physicalTable ? (draft.columns.extraValues ?? []).map((item) => (
        <CaptureSlot key={item.id} at={{ table: physicalTable, box: `${COST_PHYSICAL_VALUE_BOX}.${costExtraValueRowId(item.id)}` }}>
          <ExtraValueField
            label={`Importe de ${item.label || DEFAULT_EXTRA_VALUE_LABEL}`}
            className="w-32 text-right"
            disabled={readOnly}
            value={item.amount === null ? "" : String(item.amount)}
            placeholder="$ 0.00"
            onCommit={(text) => setExtraValue(item.id, { amount: parseDecimal(text) })}
          />
        </CaptureSlot>
      )) : null}

      {/* D) Costos indirectos: each one in its row of the table. */}
      {draft.indirects.map((row, index) => {
        const rowId = indirectRowIds[indirectPlaces.indexOf(index)];
        if (!rowId) return null;
        const cellAt = (column: string) => ({ table: at.indirects.table, row: rowId, column });
        return (
          <Fragment key={index}>
            <CaptureSlot at={cellAt(at.indirects.concept)}>{textInput("indirects", index, "concept", row.concept, "Concepto", false)}</CaptureSlot>
            <CaptureSlot at={cellAt(at.indirects.percentage)}>{percentInput("indirects", index, "percentage", row.percentage, "Porcentaje", "")}</CaptureSlot>
            <CaptureSlot at={cellAt(at.indirects.base)}>{textInput("indirects", index, "base", row.base, "Base ($); vacía: construcciones e instalaciones", true, "Construcciones e instalaciones", true)}</CaptureSlot>
            {figureCell(`indirects.${index}.figures.amount`, row.figures.amount ?? "", cellAt(at.indirects.amount), `costos.indirectos.${indirectPlaces.indexOf(index) + 1}`, "Importe del indirecto", setRowFigure("indirects", index, "amount"))}
            {!readOnly ? (
              <CaptureSlot at={{ table: at.indirects.table, row: rowId }}>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Quitar el indirecto" onClick={() => removeRows("indirects", [index])}><Trash2 /></Button>
              </CaptureSlot>
            ) : null}
          </Fragment>
        );
      })}
    </section>
  );
}
