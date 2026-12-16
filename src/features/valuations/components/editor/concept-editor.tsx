"use client";

//Sección de Importaciones
import { conceptLinkIndicator, isFullLinkedSourceOwned, resolveEffectiveConcept, type ConceptLinkIndicator, type ExistingConceptRelationMode } from "@/features/valuations/concept-links";
import {
  groupConceptsIntoRows,
  moveConceptIntoRows,
  type ConceptDropPosition,
} from "@/features/valuations/services/concept-layout";
import { createContext, useContext, useEffect, useRef, useState, type ClipboardEvent, type ComponentProps, type FocusEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { closestCenter, DndContext, DragOverlay, useDraggable, useDroppable } from "@dnd-kit/core";
import { editorCanScroll } from "./editor-dnd-autoscroll";
import { CalculationLinkBadge } from "../calculation/calculation-link-badge";
import { CONCLUSION_KEYS, conceptCalculationKey, conclusionExpectedOf, conclusionSourceOf, readsInWords, type ConclusionConceptValue } from "@/features/valuations/calculation/conclusion-document";
import { expectedText, sameAsExpected } from "@/features/valuations/services/conclusion-mismatches";
import { CLEAN_TEXT_HINT, CLEAN_TEXT_LABEL, NOTHING_TO_CLEAN_HINT, cleanText, hasTextToClean, takesTextCleanup } from "@/features/valuations/services/text-cleanup";
import { followedSignerLabel, isSignatureConcept } from "@/features/valuations/services/document-signers";
import { SignatureConceptField, useDocumentSigners } from "./document-signers-context";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { AlignHorizontalDistributeCenter,
         ArrowUpDown, 
         Calendar,
         CalendarDays,
         Check,
         ChevronDown,
         ChevronUp, 
         CopyPlus,
         Eraser,
         EllipsisVertical, Eye, EyeOff,
         FolderInput, FunctionSquare, Hash, Link, Link2, ListPlus, 
         LockKeyhole, Minus, Plus, Trash2, TriangleAlert, Unlink } from "lucide-react";
import { Input } from "@/components/ui/input";
import { normalizeConceptTitle } from "@/features/valuations/services/concept-title";
import {
  conceptEditText,
  conceptValueFormatLabel,
  conceptValueFromInput,
  editsInShownUnit,
  formatNumericConceptValue,
  isNumericConcept,
  supportsValueFormat,
  numericConceptInput,
  resolveConceptValueFormat,
  sourceUnitOnFormatChange,
} from "@/features/valuations/services/concept-value-format";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type {
  Concept,
  ConceptDateFormat,
  ConceptValueFormat,
  ConceptType,
} from "@/features/valuations/model";
import type { ConceptPresentation } from "@/features/valuations/services/concept-presentation";
import { IndentOffsetControl } from "./indent-offset-control";

import {
  formatMexicanPhone,
} from "@/features/valuations/services/caratula-validation";

import {
  UNTITLED_CARATULA_CONCEPT,
} from "@/features/valuations/services/caratula-blocks";

import { ValuationDateField } from "../editor/valuation-date-field";
import { HeaderDateLinkIcon, HeaderDateNotice, useHeaderDates } from "./header-date-notice";
import { LinkRelationChoices, useLinkRelations } from "./link-relation-choices";
import { unavailableRelations } from "@/features/valuations/services/link-relations";
import { conceptDatePatch } from "@/features/valuations/services/header-dates";
import { TextMarksField, type MarkedTextField } from "./text-marks-toolbar";
import { stripTextMarks } from "@/features/valuations/services/text-marks";
import { ConceptSelectionCheckbox } from "./concept-selection";
import { compileFormula, conceptReferenceText, formulaToText, isFormulaText, referencedConceptOnly, unreadFormulaReason } from "@/features/valuations/services/formula-references";
import { conceptTakesFormula } from "@/features/valuations/services/valuation-formulas";
import { useFormulaEditing, useFormulaField, useFormulaReferenceTarget } from "./formula-editing";
import { useNumberPresentation } from "../number-presentation-context";
import type { NumberPresentation } from "@/features/valuations/services/number-presentation";
import { useCustomUnits } from "./custom-units-context";
import { MAX_CUSTOM_UNIT_LENGTH, findCustomUnit, normalizeCustomUnit } from "@/features/firm/custom-units";
import { useDeleteConcepts } from "./delete-confirm";
import { InsertTableBelowMenuItem, MoveConceptMenuItem } from "./structure-transfer-actions";
import type { ContainerAddress } from "@/features/valuations/services/structure-transfer";
import { FormulaConceptField } from "./formula-concept-field";
import { CONCEPT_CREATION_OPTIONS, FORMULA_KIND_LABEL, conceptDataTypePatch, conceptDataTypeValue, conceptTitlePlaceholder } from "@/features/valuations/services/concept-types";

import { ValueFormatSelect, firmUnitOptionValue } from "./value-format-select";
import { useRefusedDraft } from "./refused-draft";
import { conclusiveLabelRefusal } from "@/features/valuations/services/intangible-labels";

import { Textarea } from "@/components/ui/textarea";
import { pastedHtmlHasRows, pastedRows } from "@/features/valuations/services/concept-paste";
import { ConceptContextMenu } from "./concept-context-menu";
import { SPACING_UNIT_HINT } from "@/features/valuations/services/concept-context-menu";
import { LinkConceptDialog, useLinkSuggestion } from "./concept-link-actions";
import { useStructureTransfer } from "../workspace/structure-transfer-context";
import { linkedPlaces } from "@/features/valuations/services/concept-link-suggestions";
import { openValuationPlace } from "../calculation/calculation-precision-control";
import { applyTextMark } from "@/features/valuations/services/text-marks";

import {
  isLongTerrenoConcept,
} from "@/features/valuations/sections/terreno";


/*Sección de Funciones */
function formatCaratulaConceptValue(concept: Concept, presentation: NumberPresentation) {
  const type = concept.type ?? "text";
  if (type === "phone") return formatMexicanPhone(concept.value);
  if (isNumericConcept(concept)) return formatNumericConceptValue(concept, presentation);
  return concept.value;
}
function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function normalizeCaratulaConceptValue(type: ConceptType, value: string, concept?: Pick<Concept, "type" | "valueFormat">) {
  if (type === "phone") return digitsOnly(value);
  // A figure with a unit, also a text concept given one: stored as in any other block (numericConceptInput).
  if (type === "number" || type === "currency" || type === "measurement" || (concept && isNumericConcept(concept))) return numericConceptInput(concept ?? { type }, value);
  return value;
}

function isSingleLineConceptType(type: ConceptType | undefined) {
  return type !== "longText" && type !== "paragraph";
}

/** Bold, italic and underline apply to plain texts and paragraphs, never to dates, numbers or units. */
function takesTextMarks(concept: Pick<Concept, "type" | "valueFormat" | "formulaDisplay">) {
  if (concept.formulaDisplay) return false;
  const type = concept.type ?? "text";
  return (type === "text" || type === "longText" || type === "paragraph") && !isNumericConcept(concept);
}

/** A value that takes no marks, written as it is typed. */
function unmarkedField(value: string): MarkedTextField {
  return { text: value, valueOf: (text) => text };
}

function canNormalizeConceptLineBreaks(concept: Pick<Concept, "type" | "value" | "formulaDisplay">) {
  if (concept.formulaDisplay) return false;
  const type = concept.type ?? "text";
  // The paragraphs too (video 8.16, 13:05): they lost it when they became a type of their own.
  return (type === "text" || type === "longText" || type === "paragraph") && /[\r\n]/.test(concept.value);
}

function normalizeConceptLineBreaks(value: string) {
  return value.replace(/(?:\r\n|\r|\n)+/g, " ").replace(/[ \t]{2,}/g, " ");
}

function caratulaInputType(type: ConceptType) {
  if (type === "phone") return "tel";
  if (type === "list") return "text";
  if (type === "email") return "email";
  if (type === "url") return "url";
  if (type === "number") return "text";
  if (type === "currency" || type === "measurement") return "text";
  return type;
}

/**
 * Sections without the layout controls (Ingresos, Conclusión…) still offer
 * "Formato del valor" on every concept when this says so (2 Nov 2026).
 */
const ConceptValueFormatEverywhereContext = createContext(false);

/** A concept's title in the editor: bold and a shade softer than its value, as it prints (video 6.1). */
// The concept's name sits on a sand fill so it reads apart from its value at a glance.
const CONCEPT_TITLE_CLASS = "bg-muted/60 font-semibold text-foreground/85 dark:bg-muted/40";

export function ConceptValueFormatEverywhere({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  return <ConceptValueFormatEverywhereContext.Provider value={enabled}>{children}</ConceptValueFormatEverywhereContext.Provider>;
}

type ConceptCalculationLink = {
  /** Whether the calculation writes this concept of the section (linked or not). */
  isCalculated: (concept: Concept) => boolean;
  onSetLinked: (conceptId: string, linked: boolean) => void;
};

const ConceptCalculationLinkContext = createContext<ConceptCalculationLink | null>(null);

/** What each concept the conclusion fills is linked to, in words (`conclusionSourceLabels`); empty until the conclusion is read. */
const ConclusionSourcesContext = createContext<Record<string, string>>({});

/** What the calculation gives each concept the conclusion fills now, to say it where one was unlinked. */
const ConclusionExpectedContext = createContext<Record<string, ConclusionConceptValue>>({});
const NOTHING_EXPECTED: Record<string, ConclusionConceptValue> = {};

export function ConclusionSourcesScope({ children, value, expected = NOTHING_EXPECTED }: { children: ReactNode; value: Record<string, string>; expected?: Record<string, ConclusionConceptValue> }) {
  return (
    <ConclusionSourcesContext.Provider value={value}>
      <ConclusionExpectedContext.Provider value={expected}>{children}</ConclusionExpectedContext.Provider>
    </ConclusionSourcesContext.Provider>
  );
}

/** The concepts of a section the calculation fills (the conclusion's) offer "Desvincular" as Costos does. */
export function ConceptCalculationLinkScope({ children, value }: { children: ReactNode; value: ConceptCalculationLink | null }) {
  return <ConceptCalculationLinkContext.Provider value={value}>{children}</ConceptCalculationLinkContext.Provider>;
}

/** "Desvincular" of a concept the calculation writes, asking first: the badge's and the ⋮ and right-click menus'. */
function unlinkFromCalculation(link: ConceptCalculationLink, conceptId: string) {
  if (!window.confirm("¿Desvincular este dato del cálculo? Conservará el valor que tiene y el cálculo dejará de cambiarlo hasta que lo vuelvas a vincular.")) return;
  link.onSetLinked(conceptId, false);
}

/**
 * What a concept the calculation writes is linked to: the icon of any linked
 * concept, with its source on hover and click (video 8.16, 11:00–12:18). The
 * label «Vinculado con: …» under the value is gone; an unlinked one says so
 * under its value (`UnlinkedFromCalculationNotice`).
 */
function ConceptCalculationLinkIcon({ concept, readOnly }: { concept: Concept; readOnly: boolean }) {
  const link = useContext(ConceptCalculationLinkContext);
  const sources = useContext(ConclusionSourcesContext);
  const signers = useDocumentSigners();
  const transfer = useStructureTransfer();
  const relations = useLinkRelations();
  if (!link?.isCalculated(concept) || concept.calculationUnlinked) return null;
  const signer = followedSignerLabel(concept, signers.signatures);
  // Which value it is linked to (video 8.14, 49:02: «está vinculado… pero no sé a cuál»).
  const source = signer ?? conclusionSourceOf(concept, sources);
  const labels = source
    ? { ...CONCLUSION_LINK_LABELS, linked: `Vinculado con: ${source}`, title: { ...CONCLUSION_LINK_LABELS.title, linked: signer ? `Vinculado con ${source}` : `Vinculado con ${source}, en la conclusión` } }
    : CONCLUSION_LINK_LABELS;
  const places = concept.valueKey && transfer ? linkedPlaces(transfer.latestSections(), concept.id) : [];
  return (
    <CalculationLinkBadge
      compact
      linked
      labels={labels}
      description={signer
        ? "Toma el dato de «Firmas», en la carátula, y lo sigue cuando cambia. Si lo escribes a mano, se desvincula solo."
        : "El cálculo escribe este dato y lo actualiza cada vez que cambia la conclusión. Si lo escribes a mano, se desvincula solo."}
      readOnly={readOnly}
      onUnlink={() => unlinkFromCalculation(link, concept.id)}
      onRelink={() => link.onSetLinked(concept.id, true)}
      relation={relations ? (
        <LinkRelationChoices
          current="value"
          unavailable={unavailableRelations("calculation")}
          onChoose={(mode) => (mode === "unlink" ? unlinkFromCalculation(link, concept.id) : relations.apply([concept.id], mode))}
        />
      ) : undefined}
      places={places.map((place) => ({
        label: normalizeConceptTitle(place.concept.label) || "Sin título",
        detail: `${place.location} · comparte ${place.shares}`,
        onOpen: () => openValuationPlace({ sectionId: place.sectionId, selector: `[data-concept-id="${window.CSS.escape(place.concept.id)}"]` }),
      }))}
    />
  );
}

/**
 * Under the value of a concept unlinked from the calculation (video 8.16,
 * 09:00: the dictamen printed an amount the calculation no longer gave, and
 * nothing said it): what the calculation gives now and «Volver a vincular»,
 * in one click. It warns, it never changes what the valuer wrote.
 */
function UnlinkedFromCalculationNotice({ concept, readOnly }: { concept: Concept; readOnly: boolean }) {
  const link = useContext(ConceptCalculationLinkContext);
  const expectedValues = useContext(ConclusionExpectedContext);
  if (!link?.isCalculated(concept) || !concept.calculationUnlinked) return null;
  const expected = conclusionExpectedOf(concept, expectedValues);
  const differs = expected !== null && !sameAsExpected(concept, expected);
  return (
    <div
      role={differs ? "status" : undefined}
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-2 py-1 text-xs",
        differs ? "border border-highlight bg-highlight/15 font-medium text-highlight-strong" : "text-muted-foreground",
      )}
      data-calculation-link="unlinked"
      data-calculation-mismatch={differs ? "" : undefined}
    >
      {differs ? <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" /> : <Unlink className="size-3.5 shrink-0" aria-hidden="true" />}
      <span className="min-w-0">
        Desvinculado del cálculo
        {expected === null ? "." : differs ? <>: el cálculo da <span className="tabular-nums">{expectedText(expected).replace(/\.$/, "")}</span>.</> : ", con el mismo dato."}
      </span>
      {readOnly ? null : (
        <Button type="button" size="xs" variant="outline" className="shrink-0" onClick={() => link.onSetLinked(concept.id, true)}>
          <Link data-icon="inline-start" />
          Volver a vincular
        </Button>
      )}
    </div>
  );
}

const CONCLUSION_LINK_LABELS = {
  linked: "Vinculado con el cálculo",
  unlinked: "Desvinculado del cálculo",
  title: { linked: "Vinculado con el cálculo de la conclusión", unlinked: "Desvinculado del cálculo de la conclusión" },
  relink: "Volver a vincular",
};

export function ConceptEditorList({
  concepts,
  enableLayoutControls = false,
  layout = "default",
  onMove,
  onReorder,
  onRemove,
  onUpdate,
  onUpdateEverywhere,
  onChangeRelation,
  onUnlink,
  readOnly,
  requireTitle = false,
  showTerrenoLengthHint = false,
  allConcepts = concepts,
}: {
  concepts: Concept[];
  enableLayoutControls?: boolean;
  layout?: "default" | "caratulaGrid";
  onMove?: (conceptId: string, direction: -1 | 1) => void;
  onReorder?: (concepts: Concept[]) => void;
  onRemove: (conceptId: string) => void;
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  onUpdateEverywhere?: (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => void;
  onChangeRelation?: (conceptId: string, mode: ExistingConceptRelationMode, sourceConceptId?: string) => void;
  onUnlink?: (conceptId: string) => void;
  readOnly: boolean;
  requireTitle?: boolean;
  showTerrenoLengthHint?: boolean;
  allConcepts?: Concept[];
}) {
  const rows = groupConceptsIntoRows(concepts);
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeConcept = concepts.find((concept) => concept.id === activeId);
  const content = (
    <FieldGroup className={cn(enableLayoutControls && "grid grid-cols-1 gap-3")}>
        {rows.map((row, rowIndex) => (
          <ConceptRowDropZones
            isDragging={Boolean(activeId)}
            key={row.map((concept) => concept.id).join("-")}
            rowIndex={rowIndex}
          >
            <div
              className="grid min-w-0 w-full max-w-full grid-cols-1 gap-3 md:grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))]"
            >
            {row.map((concept) => (
              <ConceptDropZones isDragging={Boolean(activeId)} key={concept.id} conceptId={concept.id}>
                <ConceptEditorRow
                  concept={concept}
                  concepts={concepts}
                  dragEnabled={Boolean(onReorder)}
                  enableLayoutControls={enableLayoutControls}
                  layout={layout}
                  onMove={onMove}
                  onRemove={onRemove}
                  onUpdate={onUpdate}
                  onUpdateEverywhere={onUpdateEverywhere}
                  onChangeRelation={onChangeRelation}
                  onUnlink={onUnlink}
                  readOnly={readOnly}
                  requireTitle={requireTitle}
                  showTerrenoLengthHint={showTerrenoLengthHint}
                  allConcepts={allConcepts}
                />
              </ConceptDropZones>
            ))}
            </div>
          </ConceptRowDropZones>
        ))}
      </FieldGroup>
  );

  return (
    <DndContext
      id={`concepts-${concepts[0]?.id ?? "empty"}`}
      collisionDetection={closestCenter}
      autoScroll={{ canScroll: editorCanScroll }}
      onDragCancel={() => setActiveId(null)}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragEnd={({ active, over }) => {
        if (!onReorder || !over) {
          setActiveId(null);
          return;
        }
        const overId = String(over.id);
        const rowZoneMatch = /^concept-row:(\d+):(before|after)$/.exec(overId);
        const conceptZoneMatch = /^concept:(.+):(left|right)$/.exec(overId);
        const targetConceptId = conceptZoneMatch?.[1];
        const targetRowIndex = rowZoneMatch
          ? Number(rowZoneMatch[1])
          : rows.findIndex((row) => row.some((concept) => concept.id === (targetConceptId ?? overId)));
        if (targetRowIndex < 0 || targetRowIndex >= rows.length) {
          setActiveId(null);
          return;
        }
        const position = (rowZoneMatch?.[2] as ConceptDropPosition | undefined)
          ?? (conceptZoneMatch?.[2] as ConceptDropPosition | undefined)
          ?? "inside";
        const targetRow = rows[targetRowIndex];
        const targetRowId = targetRow[0]?.rowId ?? (position === "left" || position === "right" || position === "inside" ? crypto.randomUUID() : undefined);
        onReorder(moveConceptIntoRows(concepts, {
          activeId: String(active.id),
          newRowId: position === "before" || position === "after" ? crypto.randomUUID() : undefined,
          overId: targetConceptId,
          position,
          targetRowId,
          targetRowIndex,
        }));
        setActiveId(null);
      }}
    >
      {content}
      <DragOverlay dropAnimation={null}>
        {activeConcept ? <ConceptDragOverlay concept={activeConcept} /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function ConceptRowDropZones({ children, isDragging, rowIndex }: { children: ReactNode; isDragging: boolean; rowIndex: number }) {
  // Destructured so the compiler does not treat the droppable objects as refs.
  const { isOver: isOverBefore, setNodeRef: setBeforeNodeRef } = useDroppable({ id: `concept-row:${rowIndex}:before` });
  const { isOver: isOverAfter, setNodeRef: setAfterNodeRef } = useDroppable({ id: `concept-row:${rowIndex}:after` });
  const zoneClassName = (isOver: boolean) => cn(
    "min-h-1 rounded-sm",
    isDragging && isOver && "min-h-12 border border-dashed border-primary bg-primary/10",
  );

  return (
    <>
      <div className={zoneClassName(isOverBefore)} ref={setBeforeNodeRef} />
      <div className="min-w-0">
        {children}
      </div>
      <div className={zoneClassName(isOverAfter)} ref={setAfterNodeRef} />
    </>
  );
}

function ConceptDropZones({ children, conceptId, isDragging }: { children: ReactNode; conceptId: string; isDragging: boolean }) {
  // Destructured so the compiler does not treat the droppable objects as refs.
  const { isOver: isOverLeft, setNodeRef: setLeftNodeRef } = useDroppable({ id: `concept:${conceptId}:left` });
  const { isOver: isOverRight, setNodeRef: setRightNodeRef } = useDroppable({ id: `concept:${conceptId}:right` });
  const zoneClassName = (isOver: boolean, side: "left" | "right") => cn(
    "pointer-events-none absolute inset-y-0 z-10 w-1/4 rounded-sm",
    side === "left" ? "left-0" : "right-0",
    isDragging && "pointer-events-auto",
    isDragging && isOver && "border border-dashed border-primary bg-primary/10",
  );

  return (
    <div className="relative min-w-0 w-full max-w-full">
      <div className={zoneClassName(isOverLeft, "left")} ref={setLeftNodeRef} />
      <div className={zoneClassName(isOverRight, "right")} ref={setRightNodeRef} />
      {children}
    </div>
  );
}

function ConceptDragOverlay({ concept }: { concept: Concept }) {
  return (
    <div className="grid min-w-40 max-w-sm grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 rounded-md border border-primary/40 bg-background/95 p-2 text-sm shadow-lg">
      <span className="truncate font-medium">{concept.label || "Concepto"}</span>
      <span className="truncate text-muted-foreground">{stripTextMarks(concept.value) || "Sin dato"}</span>
    </div>
  );
}

/** Why a choice of «Relación» is off where the list cannot change links. */
const NO_RELATION_HERE = "No se puede cambiar aquí.";

function ConceptLinkStatus({
  conceptId,
  state,
  onChangeRelation,
  onUnlink,
}: {
  conceptId: string;
  state: ConceptLinkIndicator;
  onChangeRelation?: (mode: ExistingConceptRelationMode) => void;
  onUnlink?: () => void;
}) {
  const transfer = useStructureTransfer();
  const [open, setOpen] = useState(false);
  if (state === "none") return null;
  // Where else the datum is, read when the popover opens (video 8.5, 13:20).
  const places = open && transfer ? linkedPlaces(transfer.latestSections(), conceptId) : [];

  const isFull = state === "full";
  const title = isFull
    ? "Vínculo completo: título y dato se actualizan en todos lados."
    : "Vínculo parcial: solo el campo vinculado se actualiza en todos lados.";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            title={title}
            aria-label={title}
            className={cn(isFull ? "text-blue-600 dark:text-blue-400" : "text-green-600 dark:text-green-400")}
          >
            {isFull ? <Link2 /> : <Link />}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-80 p-2">
        <div className="space-y-2">
          <div className="grid gap-1" data-linked-places="">
            <p className="text-xs font-medium text-muted-foreground">Este dato también está en</p>
            {places.length ? places.map((place) => (
              <button
                key={place.concept.id}
                type="button"
                className="grid gap-0.5 rounded-md border bg-card px-2 py-1.5 text-left text-xs hover:bg-muted"
                data-linked-place={place.concept.id}
                onClick={() => {
                  setOpen(false);
                  openValuationPlace({ sectionId: place.sectionId, selector: `[data-concept-id="${window.CSS.escape(place.concept.id)}"]` });
                }}
              >
                <span className="font-medium">{normalizeConceptTitle(place.concept.label) || "Sin título"}</span>
                <span className="text-muted-foreground">{place.location} · comparte {place.shares}</span>
              </button>
            )) : <p className="text-xs text-muted-foreground">No se encontró otro concepto con este dato.</p>}
            <p className="text-[11px] text-muted-foreground">Al cambiarlo aquí o allá, cambia en todos estos lugares. «Desvincular» lo separa.</p>
          </div>
          <LinkRelationChoices
            current={isFull ? "full" : "value"}
            onChoose={(mode) => (mode === "unlink" ? onUnlink?.() : onChangeRelation?.(mode))}
            unavailable={{
              ...(onChangeRelation ? {} : { full: NO_RELATION_HERE, value: NO_RELATION_HERE, copyConcept: NO_RELATION_HERE, copyValue: NO_RELATION_HERE }),
              ...(onUnlink ? {} : { unlink: NO_RELATION_HERE }),
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** The room before or after the concept in the document, in points (15 are a line), one row of the ⋮ menu each. */
function ConceptSpacingInline({
  concept,
  field,
  onUpdate,
  readOnly,
}: {
  concept: Concept;
  field: "spacingBefore" | "spacingAfter";
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  readOnly: boolean;
}) {
  const spacing = concept[field] ?? 0;
  const label = field === "spacingBefore" ? "Espacio antes" : "Espacio después";
  const updateSpacing = (value: number) => {
    if (!Number.isFinite(value)) return;
    onUpdate(concept.id, { [field]: Math.max(0, value) });
  };

  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1 text-sm" data-concept-spacing={field}>
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={`Disminuir ${label.toLowerCase()}`}
          disabled={readOnly || spacing <= 0}
          onClick={() => updateSpacing(spacing - 1)}
        >
          <Minus className="size-3" />
        </Button>
        <span className="min-w-[2.5rem] text-center text-xs tabular-nums" title={SPACING_UNIT_HINT}>{spacing} pt</span>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={`Aumentar ${label.toLowerCase()}`}
          disabled={readOnly}
          onClick={() => updateSpacing(spacing + 1)}
        >
          <Plus className="size-3" />
        </Button>
      </span>
    </div>
  );
}

/** The value with its format at its end, when it has one to choose: a click on the format opens "Formato del valor". */
function withValueFormatChip(field: ReactNode, chip: ReactNode) {
  return chip ? <div className="relative min-w-0" data-concept-value-with-format="">{field}{chip}</div> : field;
}

function ConceptValueFormatControl({
  concept,
  onUpdate,
  readOnly,
  trigger = "menu",
}: {
  concept: Concept;
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  readOnly: boolean;
  /** "menu": a row of the ⋮ menu; "value": the format shown inside the value, a click on it opens the choice. */
  trigger?: "menu" | "value";
}) {
  const valueFormat = resolveConceptValueFormat(concept);
  const customUnit = concept.customUnit ?? "";
  const { units: firmUnits, add: addFirmUnit } = useCustomUnits();
  // A unit the firm already keeps is chosen in the list by its own name; any other custom unit is "Otra unidad".
  const knownUnit = valueFormat === "custom" ? findCustomUnit(firmUnits, customUnit) : undefined;
  const selected = knownUnit ? firmUnitOptionValue(knownUnit) : valueFormat;
  const typedUnit = normalizeCustomUnit(customUnit);
  const canConfirm = valueFormat === "custom" && typedUnit.length > 0 && !knownUnit;

  const choose = (nextFormat: ConceptValueFormat, nextCustomUnit?: string) => {
    const patch: Partial<Concept> = {
      valueFormat: nextFormat,
      customUnit: nextFormat === "custom" ? nextCustomUnit ?? customUnit : undefined,
    };
    // The value stays the figure shown, in the unit it was shown in (sourceUnitOnFormatChange).
    const sourceUnit = sourceUnitOnFormatChange(concept);
    if (sourceUnit !== undefined) patch.sourceUnit = sourceUnit;
    onUpdate(concept.id, patch);
  };

  return (
    <Popover>
      <PopoverTrigger
        render={trigger === "value" ? (
          // The format the value prints with, at the end of the value: a click on it opens the choice (UNI-04). Without room it leaves the value whole: the choice is in the ⋮ menu.
          <Button
            type="button"
            size="xs"
            variant="secondary"
            className="absolute top-1/2 right-1.5 h-7 max-w-24 -translate-y-1/2 truncate px-2 tabular-nums @max-[17rem]:hidden"
            aria-label={`Formato del valor: ${conceptValueFormatLabel(concept)}`}
            disabled={readOnly}
            title="Formato del valor: clic para cambiarlo"
            data-concept-value-format-chip=""
          >
            {/* A number with no unit says what the button is for. */}
            {valueFormat === "plain" ? "Formato" : conceptValueFormatLabel(concept)}
          </Button>
        ) : (
          // The whole row opens it, not only the # icon.
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="w-full justify-between"
            aria-label="Formato del valor"
            disabled={readOnly}
            title={`Formato del valor: ${conceptValueFormatLabel(concept)}`}
            data-concept-value-format
          >
            <span className="flex items-center gap-2"><Hash data-icon="inline-start" />Formato del valor</span>
            <span className="text-xs text-muted-foreground">{conceptValueFormatLabel(concept)}</span>
          </Button>
        )}
      />
      <PopoverContent align="end" className="w-56 p-3">
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted-foreground">Formato del valor</p>
          <ValueFormatSelect selected={selected} readOnly={readOnly} onChoose={choose} />
          {valueFormat === "custom" ? (
            <Field className="gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground">Unidad</FieldLabel>
              <div className="flex items-center gap-1">
                <Input autoComplete="off"
                  className="h-8"
                  disabled={readOnly}
                  maxLength={MAX_CUSTOM_UNIT_LENGTH}
                  placeholder="ft, piezas, unidades"
                  value={customUnit}
                  onChange={(event) => onUpdate(concept.id, { customUnit: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && canConfirm) {
                      event.preventDefault();
                      void addFirmUnit(typedUnit).then((kept) => kept && onUpdate(concept.id, { customUnit: kept }));
                    }
                  }}
                />
                {/* Confirming keeps the unit for the firm: the list offers it from then on. */}
                <Button
                  type="button"
                  size="icon-sm"
                  variant={canConfirm ? "default" : "ghost"}
                  aria-label="Confirmar unidad"
                  title={knownUnit ? "Unidad guardada en el despacho" : "Guardar la unidad para volver a usarla"}
                  disabled={readOnly || !canConfirm}
                  onClick={() => void addFirmUnit(typedUnit).then((kept) => kept && onUpdate(concept.id, { customUnit: kept }))}
                >
                  <Check />
                </Button>
              </div>
              <FieldDescription className="text-[11px]">
                {knownUnit ? "Guardada en el despacho." : "Escribe la unidad y confírmala para que aparezca en la lista."}
              </FieldDescription>
            </Field>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const DATE_FORMAT_OPTIONS: Array<{ value: ConceptDateFormat; label: string; icon: typeof Calendar; tooltip: string }> = [
  { value: "short", label: "Corta", icon: Calendar, tooltip: "Fecha corta: 12/02/2024" },
  { value: "long", label: "Larga", icon: CalendarDays, tooltip: "Fecha larga: 12 de febrero de 2024" },
];

function ConceptDateFormatControl({
  concept,
  onUpdate,
  readOnly,
}: {
  concept: Concept;
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  readOnly: boolean;
}) {
  const currentFormat = concept.dateFormat ?? "normal";

  return (
    <div className="flex items-center gap-0.5">
      {DATE_FORMAT_OPTIONS.map((option) => {
        const Icon = option.icon;
        const isActive = currentFormat === option.value ||
          (option.value === "long" && currentFormat === "normal");
        return (
          <Button
            key={option.value}
            type="button"
            size="icon-sm"
            variant={isActive ? "default" : "ghost"}
            className="h-7 w-7"
            disabled={readOnly}
            title={option.tooltip}
            onClick={() => onUpdate(concept.id, { dateFormat: option.value })}
          >
            <Icon className="h-3.5 w-3.5" />
          </Button>
        );
      })}
    </div>
  );
}

function ConceptCellAlignmentControl({
  columnId,
  currentPresentation,
  disabled,
  onChange,
}: {
  columnId: string;
  currentPresentation?: ConceptPresentation;
  disabled: boolean;
  onChange: (columnId: string, presentation: ConceptPresentation | undefined) => void;
}) {
  const isCustom = currentPresentation?.mode === "custom";
  const currentOffset = currentPresentation?.labelGuideOffsetPx ?? 0;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="justify-start"
            aria-label="Sangría en documento"
            disabled={disabled}
            title="Sangría en documento"
          >
            <AlignHorizontalDistributeCenter data-icon="inline-start" />
            Sangría en documento
          </Button>
        }
      />
      <PopoverContent align="end" className="w-64 p-3">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Sangría en documento</p>
          <Button
            type="button"
            size="sm"
            variant={isCustom ? "outline" : "default"}
            className="w-full justify-start text-xs"
            disabled={disabled}
            onClick={() => onChange(columnId, undefined)}
          >
            Predeterminada
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isCustom ? "default" : "outline"}
            className="w-full justify-start text-xs"
            disabled={disabled}
            onClick={() => onChange(columnId, { mode: "custom", labelGuideOffsetPx: 0 })}
          >
            Personalizada
          </Button>
          {isCustom && (
            <IndentOffsetControl
              value={currentOffset}
              disabled={disabled}
              onChange={(offset) => onChange(columnId, { mode: "custom", labelGuideOffsetPx: offset })}
            />
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** One option per line, without blank lines or the spaces around each. */
const listOptionsFromText = (text: string) => text.split(/\r?\n/).map((option) => option.trim()).filter(Boolean);

/** The options of a "list" concept, one per line. */
function ConceptListOptionsEditor({
  concept,
  onUpdate,
  readOnly,
}: {
  concept: Concept;
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  readOnly: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // The same text, for when the menu goes away without the field's blur.
  const draftRef = useRef<string | null>(null);
  const text = draft ?? (concept.options ?? []).join("\n");
  const commit = () => {
    if (draft === null) return;
    draftRef.current = null;
    onUpdate(concept.id, { options: listOptionsFromText(draft) });
    setDraft(null);
  };
  // Esc or a click outside closes the menu and takes the field away with no blur, and what was typed was lost
  // (QA of 16 Dec 2026). It is kept, as with Tab: every other control of the menu applies at once too.
  const updateRef = useRef(onUpdate);
  useEffect(() => {
    updateRef.current = onUpdate;
  });
  useEffect(() => () => {
    if (draftRef.current === null) return;
    updateRef.current(concept.id, { options: listOptionsFromText(draftRef.current) });
    draftRef.current = null;
  }, [concept.id]);
  return (
    <Field className="gap-1 px-2 py-1">
      <FieldLabel className="text-xs text-muted-foreground">Opciones de la lista</FieldLabel>
      <Textarea autoComplete="off"
        aria-label="Opciones de la lista"
        className="min-h-20 text-sm"
        disabled={readOnly}
        placeholder={"Una opción por renglón\nBueno\nRegular\nMalo"}
        value={text}
        onChange={(event) => {
          draftRef.current = event.target.value;
          setDraft(event.target.value);
        }}
        onBlur={commit}
      />
      <FieldDescription className="text-[11px]">Una opción por renglón. El dato se elige entre ellas.</FieldDescription>
    </Field>
  );
}

/**
 * The ⋮ menu of a concept, the same in every section: Espacio antes y
 * después, Formato del valor, Sangría, Duplicar, Mover a…, Eliminar (asking
 * first), with the controls of its type (date format, list options) and the
 * data type to change it.
 */
export function ConceptOptionsMenu({
  concept,
  concepts,
  columnId,
  currentPresentation,
  enableSpacingControl,
  enableValueFormatControl,
  moveSource,
  onColumnPresentationChange,
  onDuplicate,
  onMove,
  onRemove,
  onUpdate,
  readOnly,
  valueFormatReadOnly = false,
  lockedReason,
  linked = false,
  onLinkTo,
  onUnlink,
  onWriteValue,
  signature = false,
}: {
  concept: Concept;
  concepts: Concept[];
  /** A signature: its type and its text are not the valuer's to change here. */
  signature?: boolean;
  columnId?: string;
  currentPresentation?: ConceptPresentation;
  enableSpacingControl: boolean;
  enableValueFormatControl: boolean;
  enableWidthControl: boolean;
  moveSource?: ContainerAddress;
  onColumnPresentationChange?: (columnId: string, presentation: ConceptPresentation | undefined) => void;
  onDuplicate?: (conceptId: string) => void;
  onMove?: (conceptId: string, direction: -1 | 1) => void;
  onRemove: (conceptId: string) => void;
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  readOnly: boolean;
  valueFormatReadOnly?: boolean;
  /**
   * Why everything but the spacing is disabled (a concept the calculation
   * writes): the menu keeps its controls, disabled, with the reason.
   */
  lockedReason?: string;
  /** The concept shares its title or datum with another one. */
  linked?: boolean;
  /** «Vincular con…»: the concept takes the datum of `sourceId` and stays linked to it. */
  onLinkTo?: (sourceId: string) => void;
  onUnlink?: () => void;
  /** Writes the value as typing it does, through its links; absent, with `onUpdate`. */
  onWriteValue?: (value: string) => void;
}) {
  const writeValue = onWriteValue ?? ((value: string) => onUpdate(concept.id, { value }));
  const locked = readOnly || Boolean(lockedReason);
  const [linking, setLinking] = useState(false);
  const showLineBreakAction = canNormalizeConceptLineBreaks(concept);
  const deleteConcepts = useDeleteConcepts();
  const conceptName = normalizeConceptTitle(concept.label);

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Opciones del concepto"
            title="Opciones del concepto"
            data-concept-options
          >
            <EllipsisVertical />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-64 p-2">
        <div className="flex flex-col gap-1">
          {enableSpacingControl ? (
            <>
              <ConceptSpacingInline concept={concept} field="spacingBefore" readOnly={readOnly} onUpdate={onUpdate} />
              <ConceptSpacingInline concept={concept} field="spacingAfter" readOnly={readOnly} onUpdate={onUpdate} />
            </>
          ) : null}
          {enableValueFormatControl ? (
            <ConceptValueFormatControl concept={concept} readOnly={locked || valueFormatReadOnly} onUpdate={onUpdate} />
          ) : null}
          {/* Every type changes to any other, the paragraph too. */}
          {signature ? null : <div className="flex items-center justify-between gap-2 px-2 py-1 text-sm" title={lockedReason}>
              <span>Tipo de dato</span>
              <NativeSelect
                aria-label="Tipo de dato"
                className="w-32"
                size="sm"
                disabled={locked}
                value={conceptDataTypeValue(concept)}
                onChange={(event) => onUpdate(concept.id, conceptDataTypePatch(concept, event.target.value))}
              >
                {CONCEPT_CREATION_OPTIONS.map((option) => (
                  <NativeSelectOption key={option.kind} value={option.kind}>{option.label}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>}
          {concept.type === "list" ? (
            <ConceptListOptionsEditor concept={concept} readOnly={locked} onUpdate={onUpdate} />
          ) : null}
          {concept.type === "date" ? (
            <div className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm">
              <span>Formato Fecha</span>
              <ConceptDateFormatControl concept={concept} readOnly={locked} onUpdate={onUpdate} />
            </div>
          ) : null}
          {onMove ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="justify-start"
                aria-label={`Subir ${concept.label}`}
                disabled={readOnly || concepts[0]?.id === concept.id}
                onClick={() => onMove(concept.id, -1)}
              >
                <ChevronUp data-icon="inline-start" />
                Subir concepto
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="justify-start"
                aria-label={`Bajar ${concept.label}`}
                disabled={readOnly || concepts.at(-1)?.id === concept.id}
                onClick={() => onMove(concept.id, 1)}
              >
                <ChevronDown data-icon="inline-start" />
                Bajar concepto
              </Button>
            </>
          ) : null}
          {showLineBreakAction ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="justify-start"
              aria-label="Unir líneas"
              disabled={locked}
              title={lockedReason ?? "Reemplazar saltos de línea por espacios"}
              onClick={() => writeValue(normalizeConceptLineBreaks(concept.value))}
            >
              <ListPlus data-icon="inline-start" />
              Unir líneas
            </Button>
          ) : null}
          {takesTextCleanup(concept) && !lockedReason && !signature ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-auto justify-start whitespace-normal py-1.5 text-left"
              disabled={locked || !hasTextToClean(concept)}
              title={hasTextToClean(concept) ? CLEAN_TEXT_HINT : NOTHING_TO_CLEAN_HINT}
              onClick={() => writeValue(cleanText(concept.value))}
            >
              <Eraser data-icon="inline-start" />
              {CLEAN_TEXT_LABEL}
            </Button>
          ) : null}
          {columnId && onColumnPresentationChange ? (
            <ConceptCellAlignmentControl
              columnId={columnId}
              currentPresentation={currentPresentation}
              disabled={readOnly}
              onChange={onColumnPresentationChange}
            />
          ) : null}
          {onDuplicate ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="justify-start"
              aria-label="Duplicar concepto"
              disabled={locked}
              title={lockedReason ?? "Una copia del concepto, a continuación"}
              onClick={() => onDuplicate(concept.id)}
            >
              <CopyPlus data-icon="inline-start" />
              Duplicar
            </Button>
          ) : null}
          {moveSource ? <MoveConceptMenuItem source={moveSource} conceptId={concept.id} disabled={readOnly} /> : null}
          {moveSource && moveSource.sectionId !== "caratula" ? <InsertTableBelowMenuItem source={moveSource} conceptId={concept.id} disabled={readOnly} /> : null}
          {/* The same «Vincular con…» and «Desvincular» as the right-click menu. */}
          {onLinkTo || lockedReason || (linked && onUnlink) ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="justify-start"
                disabled={locked || !onLinkTo}
                title={lockedReason ?? "Tomar el dato de otro concepto del avalúo y quedar vinculado"}
                onClick={() => setLinking(true)}
              >
                <Link data-icon="inline-start" />
                Vincular con…
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="justify-start"
                disabled={locked || !linked || !onUnlink}
                title={lockedReason ?? (linked ? "Dejar de compartir el dato; conserva el que tiene ahora" : "No está vinculado con otro concepto.")}
                onClick={onUnlink}
              >
                <Unlink data-icon="inline-start" />
                Desvincular
              </Button>
            </>
          ) : null}
          {!moveSource && lockedReason ? (
            <Button type="button" size="sm" variant="ghost" className="justify-start" aria-label="Mover concepto a otro bloque" disabled title={lockedReason}>
              <FolderInput data-icon="inline-start" />
              Mover a…
            </Button>
          ) : null}
          {lockedReason ? null : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="justify-start"
              disabled={readOnly}
              title={concept.enabled === false ? "Vuelve a imprimirse en el dictamen" : "Se queda aquí y no sale en el dictamen"}
              data-concept-visibility={concept.id}
              onClick={() => onUpdate(concept.id, { enabled: concept.enabled === false })}
            >
              {concept.enabled === false ? <Eye data-icon="inline-start" /> : <EyeOff data-icon="inline-start" />}
              {concept.enabled === false ? "Mostrar en el dictamen" : "Ocultar en el dictamen"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="justify-start text-destructive hover:text-destructive"
            aria-label="Eliminar concepto"
            disabled={locked}
            title={lockedReason ?? "Eliminar concepto"}
            // One concept goes at once; "Deshacer" brings it back.
            onClick={() => deleteConcepts({ count: 1, name: conceptName, onDelete: () => onRemove(concept.id) })}
          >
            <Trash2 data-icon="inline-start" />
            Eliminar concepto
          </Button>
        </div>
      </PopoverContent>
      {onLinkTo ? <LinkConceptDialog conceptId={concept.id} open={linking} onOpenChange={setLinking} onLink={onLinkTo} /> : null}
    </Popover>
  );
}

/**
 * The value of a concept: what is typed, or a formula when what is typed
 * starts with "=" (=[Superficie total]*[Valor unitario]). A computed concept
 * shows its result, and its formula again when the field is entered.
 */
function ConceptValueInput({
  concept,
  value,
  normalize,
  onValueChange,
  onFormulaChange,
  className,
  ...inputProps
}: {
  concept: Concept;
  /** What the field shows when no formula is being written. */
  value: string;
  /** How a typed value is stored. */
  normalize: (text: string) => string;
  onValueChange: (text: string) => void;
  /** Sets the formula, or removes it leaving `value` as the concept's value. */
  onFormulaChange: (formula: Concept["formula"], value?: string) => void;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onKeyDown" | "ref">) {
  const { index, keepsEditing } = useFormulaEditing();
  const takesFormula = conceptTakesFormula(concept);
  const formulaText = concept.formula && takesFormula ? `=${formulaToText(concept.formula, { index })}` : null;
  // What was typed as a formula and could not be read as one stays as written, to be corrected.
  const unreadFormula = formulaText === null && takesFormula && isFormulaText(concept.value);
  const unreadReason = unreadFormula ? unreadFormulaReason(concept.value, { index }) : null;
  const { inputRef, draftText, writingFormula, change, onFocus, onBlur, onKeyDown, onMouseDown } = useFormulaField({
    fieldKey: `concept:${concept.id}`,
    // A concept's value is a text field: a click leaves the caret where it is, so Backspace erases one
    // character (video 10.4, 00:25: with «3,857.50 m2» selected by the click, it erased the whole value).
    selectOnClick: false,
    storedFormulaText: () => formulaText ?? (unreadFormula ? concept.value : null),
    onCommit: (text) => {
      if (!isFormulaText(text)) {
        onFormulaChange(undefined, normalize(text));
        return;
      }
      const compiled = compileFormula(text, { index });
      if (compiled.ok) {
        onFormulaChange(compiled.formula);
        return;
      }
      toast.error("La fórmula no se aplicó", { description: compiled.message, duration: 12_000 });
      onFormulaChange(undefined, text);
    },
  });
  const failed = unreadFormula || (formulaText !== null && concept.value.startsWith("#"));
  // Left for «Buscar valor» or the formula bar, the formula is still being written here: the field stays (an
  // amount in words swapped it for its words and the formula was lost with it). Its own blur waits for the end.
  const pendingBlur = useRef<FocusEvent<HTMLInputElement> | null>(null);
  const ownBlur = inputProps.onBlur;
  useEffect(() => {
    const event = pendingBlur.current;
    if (!event || draftText !== null || document.activeElement === inputRef.current) return;
    pendingBlur.current = null;
    ownBlur?.(event);
  }, [draftText, inputRef, ownBlur]);

  return (
    <div className="relative min-w-0">
      <Input autoComplete="off"
        {...inputProps}
        ref={inputRef}
        className={cn(
          className,
          (formulaText !== null || writingFormula) && "pr-7 font-mono text-blue-600 dark:text-blue-400",
          writingFormula && "ring-2 ring-blue-500",
          failed && draftText === null && "text-destructive dark:text-red-400",
        )}
        title={unreadReason ? `Esta fórmula no se pudo leer: ${unreadReason} En el dictamen se imprime «—».` : formulaText ?? undefined}
        value={draftText ?? value}
        onChange={(event) => {
          if (takesFormula && change(event.target.value)) return;
          onValueChange(event.target.value);
        }}
        onFocus={(event) => {
          pendingBlur.current = null;
          if (takesFormula) onFocus();
          inputProps.onFocus?.(event);
        }}
        onBlur={(event) => {
          const stillWriting = draftText !== null && keepsEditing();
          onBlur();
          if (stillWriting) pendingBlur.current = event;
          else inputProps.onBlur?.(event);
        }}
        onKeyDown={onKeyDown}
        onMouseDown={onMouseDown}
      />
      {formulaText !== null ? (
        <FunctionSquare aria-label="Valor calculado con una fórmula" className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-blue-500" />
      ) : null}
      {unreadReason && draftText === null ? (
        <p className="pt-0.5 text-xs text-destructive dark:text-red-400" data-unread-formula="">{unreadReason}</p>
      ) : null}
    </div>
  );
}

/**
 * A value read in words, «(OCHO MILLONES QUINIENTOS MIL PESOS 00/100 M.N.)»:
 * the whole text, wrapped on the lines it takes, never cut to the field's
 * width (QA of video 8.14, 49:13: the field showed «(CU…»). One line of
 * text: Enter leaves the field. Without `onChange` it only shows (an amount
 * in words, typed as its figure on focus).
 */
function WordsValueField({ value, readOnly, onChange, onFocus, className }: { value: string; readOnly: boolean; onChange?: (text: string) => void; onFocus?: () => void; className?: string }) {
  return (
    <Textarea
      autoComplete="off"
      className={cn("min-h-10 min-w-0 resize-none py-2 leading-snug", className)}
      data-value-in-words=""
      disabled={readOnly}
      placeholder="Dato"
      readOnly={!onChange}
      rows={1}
      value={value}
      onChange={(event) => onChange?.(event.target.value.replace(/\s*\n\s*/g, " "))}
      onFocus={onFocus}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/** The value of a "list" concept: one of its options, or none. A value not in the list is kept and shown. */
function ConceptListValueSelect({
  concept,
  onChange,
  readOnly,
}: {
  concept: Concept;
  onChange: (value: string) => void;
  readOnly: boolean;
}) {
  const options = concept.options ?? [];
  const stray = concept.value && !options.includes(concept.value) ? concept.value : null;
  return (
    <NativeSelect
      aria-label="Dato"
      className="h-10 min-w-0 w-full"
      disabled={readOnly}
      value={concept.value}
      onChange={(event) => onChange(event.target.value)}
    >
      <NativeSelectOption value="">{options.length ? "Elige una opción" : "Escribe las opciones en el menú ⋮"}</NativeSelectOption>
      {stray ? <NativeSelectOption value={stray}>{stray}</NativeSelectOption> : null}
      {options.map((option) => (
        <NativeSelectOption key={option} value={option}>{option}</NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/**
 * The row of a concept by the room it has (video 8.16, 12:21: the names of
 * the resumen were cut and their values hidden): handle, name, value and
 * actions on one line; without room, the value goes under its name. A value
 * of the conclusion needs more: its name and its figure read whole.
 */
const CONCEPT_ROW = {
  row: "grid-cols-[auto_minmax(0,1fr)_auto] @sm:grid-cols-[auto_minmax(0,min(220px,40cqw))_minmax(0,1fr)_auto]",
  title: "col-start-2 row-start-1 min-w-0",
  value: "col-span-2 col-start-2 row-start-2 grid min-w-0 @sm:col-span-1 @sm:col-start-3 @sm:row-start-1",
  paragraph: "col-start-2 row-start-1 grid min-w-0 @sm:col-span-2",
  actions: "col-start-3 row-start-1 flex shrink-0 items-center justify-end gap-1 @sm:col-start-4",
  notice: "col-span-2 col-start-2 min-w-0 @sm:col-start-3",
};
/** Which part of the concluded value's box a concept is: its amount or its amount in words; null for any other. */
function concludedValuePart(concept: Pick<Concept, "label" | "calculationKey">): "value" | "words" | null {
  const key = conceptCalculationKey(concept);
  return key === CONCLUSION_KEYS.value ? "value" : key === CONCLUSION_KEYS.words ? "words" : null;
}

const CALCULATED_ROW = {
  row: "grid-cols-[auto_minmax(0,1fr)_auto] @xl:grid-cols-[auto_minmax(0,min(270px,45cqw))_minmax(0,1fr)_auto]",
  title: "col-start-2 row-start-1 min-w-0",
  value: "col-span-2 col-start-2 row-start-2 grid min-w-0 @xl:col-span-1 @xl:col-start-3 @xl:row-start-1",
  paragraph: "col-start-2 row-start-1 grid min-w-0 @xl:col-span-2",
  actions: "col-start-3 row-start-1 flex shrink-0 items-center justify-end gap-1 @xl:col-start-4",
  notice: "col-span-2 col-start-2 min-w-0 @xl:col-start-3",
};

export function ConceptEditorRow({
  concept,
  concepts,
  columnId,
  currentPresentation,
  dragEnabled,
  enableLayoutControls,
  layout,
  moveSource,
  onDuplicate,
  onPasteRows,
  onMove,
  onRemove,
  onUpdate,
  onUpdateEverywhere,
  onChangeRelation,
  onUnlink,
  onColumnPresentationChange,
  readOnly,
  requireTitle,
  showTerrenoLengthHint,
  allConcepts,
}: {
  concept: Concept;
  concepts: Concept[];
  columnId?: string;
  currentPresentation?: ConceptPresentation;
  dragEnabled: boolean;
  enableLayoutControls: boolean;
  layout: "default" | "caratulaGrid";
  moveSource?: ContainerAddress;
  onDuplicate?: (conceptId: string) => void;
  onPasteRows?: (conceptId: string, field: "label" | "value", rows: string[][]) => void;
  onMove?: (conceptId: string, direction: -1 | 1) => void;
  onRemove: (conceptId: string) => void;
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  onUpdateEverywhere?: (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => void;
  onChangeRelation?: (conceptId: string, mode: ExistingConceptRelationMode, sourceConceptId?: string) => void;
  onUnlink?: (conceptId: string) => void;
  onColumnPresentationChange?: (columnId: string, presentation: ConceptPresentation | undefined) => void;
  readOnly: boolean;
  requireTitle: boolean;
  showTerrenoLengthHint: boolean;
  allConcepts: Concept[];
}) {
  const effectiveConcept = resolveEffectiveConcept(concept, allConcepts);
  const valueFormatEverywhere = useContext(ConceptValueFormatEverywhereContext);
  const cleanConceptLabel = normalizeConceptTitle(effectiveConcept.label);
  // A concept just added has an empty title and shows what it is, gray (conceptTitlePlaceholder): only one emptied by hand is missing it.
  const [titleTouched, setTitleTouched] = useState(false);
  const titleMissing = requireTitle && titleTouched && !cleanConceptLabel.trim();
  const titlePlaceholder = conceptTitlePlaceholder(effectiveConcept);
  const [isValueFocused, setIsValueFocused] = useState(false);
  // What is typed stays as typed while it is written, and the concept stores what it reads in it: a figure
  // written in the unit the concept shows while it keeps another (video 10.3: m² shown in ha) is stored
  // converted; «3,857.50 m2» is 3857.50, and erasing its «2» erases only the «2» (video 10.4, 00:25).
  // Changed from elsewhere (undo, a link), the field shows the concept's value again.
  const [typedValue, setTypedValue] = useState<{ text: string; stored: string } | null>(null);
  const focusedValue = typedValue && typedValue.stored === effectiveConcept.value ? typedValue.text : conceptEditText(effectiveConcept);
  const storedFromInput = (text: string, normalize: (text: string) => string) => {
    const stored = editsInShownUnit(effectiveConcept) ? conceptValueFromInput(effectiveConcept, text, normalize) : normalize(text);
    setTypedValue({ text, stored });
    return stored;
  };
  const leaveValue = () => {
    setIsValueFocused(false);
    setTypedValue(null);
  };
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const conceptType = effectiveConcept.type ?? "text";
  const usesSingleLineEditor = isSingleLineConceptType(conceptType);
  const formatIsSourceOwned = isFullLinkedSourceOwned(concept, allConcepts);
  const { index: formulaIndex } = useFormulaEditing();
  const headerDates = useHeaderDates();
  const presentation = useNumberPresentation();
  // While a formula is being written elsewhere, a click on the concept writes its reference there.
  const reference = useFormulaReferenceTarget(`concept:${concept.id}`, () => conceptReferenceText(formulaIndex, concept.id));
  const referenceTarget = reference.active && conceptTakesFormula(effectiveConcept);
  const referenceClassName = referenceTarget ? "cursor-cell rounded-md hover:ring-2 hover:ring-blue-300 [&_input]:cursor-cell" : undefined;
  const onReferenceMouseDown = referenceTarget ? reference.onMouseDownCapture : undefined;
  const setFormula = (formula: Concept["formula"], value?: string) => {
    onUpdate(concept.id, { formula, ...(value === undefined ? {} : { value }) });
    // A formula that only brings a value of another concept: linking it is offered, never imposed.
    const source = referencedConceptOnly(formula);
    if (!source || source === concept.id || !onChangeRelation || readOnly) return;
    toast("¿Vincular el dato?", {
      description: "La fórmula solo trae el valor de otro concepto. Al vincularlo, los dos muestran siempre el mismo dato y aparece el ícono de vinculado.",
      duration: 15_000,
      closeButton: true,
      action: { label: "Vincular dato", onClick: () => onChangeRelation(concept.id, "value", source) },
    });
  };
  // «Vincular con…» and «Desvincular», in the ⋮ and the right-click menus; the notice «Este dato ya existe…» when a field is left.
  const linkState = conceptLinkIndicator(concept, allConcepts);
  const linkTo = onChangeRelation && !readOnly ? (sourceId: string) => onChangeRelation(concept.id, "value", sourceId) : undefined;
  // A concept the conclusion writes is linked to the calculation: «Desvincular» of its menus unlinks it from it
  // (FAL-16: it said «Vinculado con el cálculo» and the menu's «Desvincular» was disabled).
  const calculationLink = useContext(ConceptCalculationLinkContext);
  const calculated = Boolean(calculationLink?.isCalculated(concept));
  const calculationLinked = calculated && !concept.calculationUnlinked;
  const grid = calculated ? CALCULATED_ROW : CONCEPT_ROW;
  // Unlinked, its notice goes on a line of its own under the value, never in the row: it took the value's width.
  const unlinkedNotice = calculated && concept.calculationUnlinked ? (
    <div className={grid.notice} data-calculation-link-row="">
      <UnlinkedFromCalculationNotice concept={effectiveConcept} readOnly={readOnly} />
    </div>
  ) : null;
  const cleanTextButton = (write: (value: string) => void) => (readOnly || !hasTextToClean(effectiveConcept) ? null : (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      className="text-highlight-strong"
      aria-label={CLEAN_TEXT_LABEL}
      title={`${CLEAN_TEXT_LABEL}. ${CLEAN_TEXT_HINT}`}
      data-clean-text=""
      // The field keeps the focus and its undo: the text is cleaned where it is.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => write(cleanText(effectiveConcept.value))}
    >
      <Eraser />
    </Button>
  ));
  // A value in words wraps on as many lines as it takes; an amount in words shows its figure while it is typed.
  const inWords = readsInWords(effectiveConcept);
  const wordsShown = inWords && !(isNumericConcept(effectiveConcept) && isValueFocused);
  const wordsFocused = inWords && isValueFocused;
  const unlink = readOnly ? undefined
    : linkState === "none" && calculationLinked && calculationLink ? () => unlinkFromCalculation(calculationLink, concept.id)
      : onUnlink ? () => onUnlink(concept.id) : undefined;
  const menuLinked = linkState !== "none" || calculationLinked;
  // The name of a concluded value never speaks of intangibles (24 Nov 2026): refused as it is typed.
  const title = useRefusedDraft(calculated ? conclusiveLabelRefusal : null);
  const suggestLinkAfter = useLinkSuggestion(concept.id, linkTo);
  const onFieldBlur = (event: FocusEvent<HTMLDivElement>) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    suggestLinkAfter(field.hasAttribute("data-concept-title") ? "title" : "value");
  };
  // Several lines pasted from Excel fill this concept and the ones under it (video 9.8, 08:24): any lines in a
  // title, a table of rows in a value (a value of several lines pasted from elsewhere stays one value).
  const pasteRows = onPasteRows && !readOnly ? (event: ClipboardEvent<HTMLDivElement>) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const isTitle = field.hasAttribute("data-concept-title");
    const rows = pastedRows(event.clipboardData.getData("text/plain"));
    if (!rows || (!isTitle && !pastedHtmlHasRows(event.clipboardData.getData("text/html")))) return;
    event.preventDefault();
    onPasteRows(concept.id, isTitle ? "label" : "value", rows);
  } : undefined;
  // The right-click menu of the row: what its ⋮ menu and "Seleccionar conceptos" do, in every section.
  const withContextMenu = (content: ReactNode, options: { showValueFormat: boolean; writeValue: (value: string) => void; order: boolean }) => {
    // Hidden, it stays here, dimmed and said so, and the dictamen leaves it out (video 9.16, 10:50).
    const hidden = concept.enabled === false;
    const row = (
      <div
        className={cn("@container w-full min-w-0", hidden && "opacity-55")}
        onPasteCapture={pasteRows}
        data-concept-hidden={hidden ? "" : undefined}
        title={hidden ? "Oculto: no sale en el dictamen. Clic derecho › «Mostrar en el dictamen» para volver a imprimirlo." : undefined}
      >
        {content}
      </div>
    );
    return readOnly ? row : (
      <ConceptContextMenu
        concept={effectiveConcept}
        name={cleanConceptLabel}
        target={{
          generated: false,
          readOnly,
          takesTextMarks: takesTextMarks(effectiveConcept),
          hasValue: Boolean(effectiveConcept.value.trim()),
          valueFormat: options.showValueFormat ? (formatIsSourceOwned ? "source-owned" : "enabled") : "unsupported",
          date: conceptType === "date",
          hasLineBreaks: canNormalizeConceptLineBreaks(effectiveConcept),
          textCleanup: takesTextCleanup(effectiveConcept) ? (hasTextToClean(effectiveConcept) ? "enabled" : "clean") : "unsupported",
          order: options.order && onMove
            ? { canMoveUp: concepts[0]?.id !== concept.id, canMoveDown: concepts.at(-1)?.id !== concept.id }
            : undefined,
          canDuplicate: Boolean(onDuplicate),
          linked: linkState !== "none",
          calculationLinked,
          canDelete: true,
          hidden: concept.enabled === false,
        }}
        onPatch={(patch) => onUpdate(concept.id, patch)}
        onTextMark={(mark) => options.writeValue(applyTextMark(effectiveConcept.value, mark).value)}
        onJoinLines={() => options.writeValue(normalizeConceptLineBreaks(effectiveConcept.value))}
        onCleanText={() => options.writeValue(cleanText(effectiveConcept.value))}
        onMove={onMove ? (direction) => onMove(concept.id, direction) : undefined}
        onDuplicate={onDuplicate ? () => onDuplicate(concept.id) : undefined}
        moveSource={moveSource}
        onLinkTo={linkTo}
        onUnlink={unlink}
        onRemove={() => onRemove(concept.id)}
      >
        {row}
      </ConceptContextMenu>
    );
  };

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: concept.id,
    disabled: readOnly || !dragEnabled,
  });

  // A signature is chosen, not written: who signs, with the format it prints.
  if (isSignatureConcept(concept)) {
    return withContextMenu(
      <div className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2" data-concept-id={concept.id} data-signature-concept="" ref={setNodeRef} style={{ opacity: isDragging ? 0.35 : undefined }}>
        <div className="flex items-start">
          <ConceptSelectionCheckbox conceptId={concept.id} label={cleanConceptLabel} />
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Mover concepto" className={cn(!dragEnabled && "hidden")} disabled={readOnly || !dragEnabled} title="Mover concepto" {...attributes} {...listeners}>
            <ArrowUpDown />
          </Button>
        </div>
        <SignatureConceptField concept={concept} readOnly={readOnly} onChange={(patch) => onUpdate(concept.id, patch)} />
        <div className="flex shrink-0 items-center justify-end gap-1">
          <ConceptCalculationLinkIcon concept={concept} readOnly />
          <ConceptOptionsMenu
            concept={concept}
            concepts={concepts}
            enableSpacingControl={enableLayoutControls}
            enableValueFormatControl={false}
            enableWidthControl={false}
            signature
            moveSource={moveSource}
            readOnly={readOnly}
            onDuplicate={onDuplicate}
            onRemove={onRemove}
            onUpdate={onUpdate}
          />
        </div>
      </div>,
      { showValueFormat: false, writeValue: () => undefined, order: false },
    );
  }

  // A formula shown is written in its own window, with buttons and a live view.
  if (effectiveConcept.formulaDisplay) {
    const write = (patch: Partial<Concept>) => {
      const { value, ...rest } = patch;
      if (value !== undefined && linkState !== "none" && onUpdateEverywhere) {
        onUpdateEverywhere(concept.id, { value });
        onUpdate(concept.id, rest);
      } else onUpdate(concept.id, patch);
    };
    return withContextMenu(
      <div className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2" data-concept-id={concept.id} data-formula-concept="" ref={setNodeRef} style={{ opacity: isDragging ? 0.35 : undefined }}>
        <div className="flex items-start">
          <ConceptSelectionCheckbox conceptId={concept.id} label={FORMULA_KIND_LABEL} />
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Mover concepto" className={cn(!dragEnabled && "hidden")} disabled={readOnly || !dragEnabled} title="Mover concepto" {...attributes} {...listeners}>
            <ArrowUpDown />
          </Button>
        </div>
        <FormulaConceptField concept={effectiveConcept} readOnly={readOnly} onChange={write} />
        <div className="flex shrink-0 items-center justify-end gap-1">
          <ConceptOptionsMenu
            concept={effectiveConcept}
            concepts={concepts}
            enableSpacingControl={enableLayoutControls}
            enableValueFormatControl={false}
            enableWidthControl={false}
            signature
            moveSource={moveSource}
            readOnly={readOnly}
            onDuplicate={onDuplicate}
            onRemove={onRemove}
            onUpdate={onUpdate}
          />
        </div>
      </div>,
      { showValueFormat: false, writeValue: () => undefined, order: false },
    );
  }

  if (layout === "caratulaGrid") {
    const showValueFormatControl = (enableLayoutControls || valueFormatEverywhere) && supportsValueFormat(effectiveConcept);
    const formatChip = showValueFormatControl && isNumericConcept(effectiveConcept) ? (
      <ConceptValueFormatControl concept={effectiveConcept} readOnly={readOnly || formatIsSourceOwned} onUpdate={onUpdate} trigger="value" />
    ) : null;
    const handleLinkedAwareUpdate = (patch: Partial<Pick<Concept, "label" | "value">>) => {
      if (linkState !== "none" && onUpdateEverywhere) {
        onUpdateEverywhere(concept.id, patch);
        return;
      }
      onUpdate(concept.id, patch);
    };
    // The format buttons under a text the marks apply to, writing through the links of the concept.
    const withLinkedTextMarks = (field: (marked: MarkedTextField) => ReactNode) =>
      takesTextMarks(effectiveConcept) ? (
        <TextMarksField value={effectiveConcept.value} disabled={readOnly} onChange={(value) => handleLinkedAwareUpdate({ value })}>
          {field}
        </TextMarksField>
      ) : field(unmarkedField(effectiveConcept.value));
    const handleTitleBlur = () => {
      setIsTitleFocused(false);
      if (title.leave()) return;
      if (titleMissing) {
        handleLinkedAwareUpdate({ label: UNTITLED_CARATULA_CONCEPT });
        return;
      }
      if (cleanConceptLabel !== concept.label) handleLinkedAwareUpdate({ label: cleanConceptLabel });
    };
    // The concluded value and its words print as one framed box: the editor frames them alike, so nobody takes them
    // for loose concepts and deletes them (video 9.17, 16:57: «yo literal pensé que estos eran conceptos»).
    const concludedPart = calculated ? concludedValuePart(concept) : null;
    return withContextMenu(
      <div
        className={cn(
          "grid w-full min-w-0 items-start gap-2 overflow-hidden",
          grid.row,
          referenceClassName,
          concludedPart && "border-x-2 border-primary bg-primary/5 px-2 py-1.5",
          concludedPart === "value" && "rounded-t-md border-t-2",
          concludedPart === "words" && "rounded-b-md border-b-2",
        )}
        data-concept-id={concept.id}
        data-concluded-value-frame={concludedPart ?? undefined}
        data-concept-name={conceptReferenceText(formulaIndex, concept.id) ?? undefined}
        ref={setNodeRef}
        style={{ opacity: isDragging ? 0.35 : undefined }}
        onMouseDownCapture={onReferenceMouseDown}
        onBlur={onFieldBlur}
      >
        {concludedPart === "value" ? (
          <p className="col-span-full text-xs font-semibold text-primary" data-concluded-value-caption="">
            Recuadro del valor concluido: así se imprime, enmarcado, con su cifra en letra. Lo escribe la conclusión; si se borra, «Restaurar el recuadro» en la Conclusión de valor lo devuelve.
          </p>
        ) : null}
        <div className="flex items-start">
          <ConceptSelectionCheckbox conceptId={concept.id} label={cleanConceptLabel} />
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Mover concepto"
            className={cn(!dragEnabled && "hidden")}
            disabled={readOnly || !dragEnabled}
            title="Mover concepto"
            {...attributes}
            {...listeners}
          >
            <ArrowUpDown />
          </Button>
        </div>
        {conceptType === "paragraph" ? null : (
        <Field className={grid.title} data-invalid={titleMissing}>
          {calculated ? (
            // The name of a value of the conclusion reads whole, on the lines it takes (video 8.16, 12:21).
            <Textarea autoComplete="off"
              aria-invalid={titleMissing || Boolean(title.reason)}
              className={cn("min-h-10 min-w-0 resize-none py-2 leading-snug", CONCEPT_TITLE_CLASS)}
              data-concept-title
              disabled={readOnly}
              placeholder={titlePlaceholder}
              rows={1}
              value={title.draft ?? (isTitleFocused ? concept.label : cleanConceptLabel)}
              onBlur={handleTitleBlur}
              onChange={(event) => { setTitleTouched(true); title.change(event.target.value.replace(/\s*\n\s*/g, " "), (label) => handleLinkedAwareUpdate({ label })); }}
              onFocus={() => setIsTitleFocused(true)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                event.currentTarget.blur();
              }}
            />
          ) : (
          <Input autoComplete="off"
            aria-invalid={titleMissing || Boolean(title.reason)}
            className={cn("h-10 min-w-0", CONCEPT_TITLE_CLASS)}
            data-concept-title
            disabled={readOnly}
            placeholder={titlePlaceholder}
            value={title.draft ?? (isTitleFocused ? concept.label : cleanConceptLabel)}
            onBlur={handleTitleBlur}
            onChange={(event) => { setTitleTouched(true); title.change(event.target.value, (label) => handleLinkedAwareUpdate({ label })); }}
            onFocus={() => setIsTitleFocused(true)}
          />
          )}
          {titleMissing ? <FieldError>Escribe un título para este campo.</FieldError> : null}
          {title.reason ? <FieldError data-label-refused>{title.reason}</FieldError> : null}
        </Field>
        )}
        <div className={conceptType === "paragraph" ? grid.paragraph : grid.value}>
        {conceptType === "list" ? (
          <ConceptListValueSelect concept={effectiveConcept} readOnly={readOnly} onChange={(value) => handleLinkedAwareUpdate({ value })} />
        ) : conceptType === "date" ? (
          <div className="grid min-w-0 gap-1">
            <ValuationDateField
              allowClear
              className="h-10 min-w-0"
              display={concept.dateFormat ?? "normal"}
              readOnly={readOnly}
              value={effectiveConcept.value}
              onChange={(value) => handleLinkedAwareUpdate(conceptDatePatch(concept, value, headerDates))}
            />
            <HeaderDateNotice concept={{ ...effectiveConcept, headerDate: concept.headerDate }} readOnly={readOnly} onPatch={handleLinkedAwareUpdate} />
          </div>
        ) : conceptType === "paragraph" ? (
          <TextMarksField value={effectiveConcept.value} disabled={readOnly} onChange={(value) => handleLinkedAwareUpdate({ value })}>
            {(marked) => (
              <Textarea autoComplete="off" aria-label="Párrafo" className="min-w-0" disabled={readOnly} placeholder="Texto del párrafo" value={marked.text} onChange={(event) => handleLinkedAwareUpdate({ value: marked.valueOf(event.target.value) })} />
            )}
          </TextMarksField>
        ) : conceptType === "longText" ? (
          <div className="grid min-w-0 gap-1">
            <TextMarksField value={effectiveConcept.value} disabled={readOnly} onChange={(value) => handleLinkedAwareUpdate({ value })}>
              {(marked) => (
                <Textarea autoComplete="off"
                  className="min-w-0"
                  disabled={readOnly}
                  placeholder="Dato"
                  value={marked.text}
                  onChange={(event) => handleLinkedAwareUpdate({ value: marked.valueOf(event.target.value) })}
                />
              )}
            </TextMarksField>
          </div>
        ) : wordsShown ? (
          withLinkedTextMarks((marked) => withValueFormatChip(
            <WordsValueField
              className={formatChip ? "pr-28 @max-[17rem]:pr-2" : undefined}
              readOnly={readOnly}
              value={isNumericConcept(effectiveConcept) ? formatCaratulaConceptValue(effectiveConcept, presentation) : marked.text}
              onFocus={isNumericConcept(effectiveConcept) ? () => setIsValueFocused(true) : undefined}
              onChange={isNumericConcept(effectiveConcept) ? undefined : (text) => handleLinkedAwareUpdate({ value: marked.valueOf(text) })}
            />,
            formatChip,
          ))
        ) : (
          withLinkedTextMarks((marked) => withValueFormatChip(
            <ConceptValueInput
              autoFocus={wordsFocused}
              concept={effectiveConcept}
              className={cn("h-10 min-w-0", formatChip && "pr-28 @max-[17rem]:pr-2")}
              disabled={readOnly}
              inputMode={isNumericConcept(effectiveConcept) ? "decimal" : conceptType === "phone" ? "numeric" : undefined}
              placeholder="Dato"
              type={caratulaInputType(conceptType)}
              value={isNumericConcept(effectiveConcept) && isValueFocused
                ? focusedValue
                : takesTextMarks(effectiveConcept) ? marked.text : formatCaratulaConceptValue(effectiveConcept, presentation)}
              normalize={(text) => marked.valueOf(storedFromInput(text, (typed) => normalizeCaratulaConceptValue(conceptType, typed, effectiveConcept)))}
              onBlur={leaveValue}
              onValueChange={(text) => handleLinkedAwareUpdate({ value: marked.valueOf(storedFromInput(text, (typed) => normalizeCaratulaConceptValue(conceptType, typed, effectiveConcept))) })}
              onFormulaChange={setFormula}
              onFocus={() => setIsValueFocused(true)}
            />,
            formatChip,
          ))
        )}
        </div>
        <div className={grid.actions}>
          {cleanTextButton((value) => handleLinkedAwareUpdate({ value }))}
          <HeaderDateLinkIcon concept={{ id: concept.id, type: effectiveConcept.type, headerDate: concept.headerDate }} readOnly={readOnly} onPatch={handleLinkedAwareUpdate} />
          {calculationLinked ? <ConceptCalculationLinkIcon concept={effectiveConcept} readOnly={readOnly} /> : (
          <ConceptLinkStatus
            conceptId={concept.id}
            state={linkState}
            onChangeRelation={onChangeRelation ? (mode) => onChangeRelation(concept.id, mode) : undefined}
            onUnlink={onUnlink ? () => onUnlink(concept.id) : undefined}
          />
          )}
          <ConceptOptionsMenu
            concept={effectiveConcept}
            concepts={concepts}
            columnId={columnId}
            currentPresentation={currentPresentation}
            enableSpacingControl={enableLayoutControls}
            enableValueFormatControl={showValueFormatControl}
            enableWidthControl={enableLayoutControls}
            moveSource={moveSource}
            readOnly={readOnly}
            valueFormatReadOnly={formatIsSourceOwned}
            linked={menuLinked}
            onLinkTo={linkTo}
            onUnlink={unlink}
            onDuplicate={onDuplicate}
            onRemove={onRemove}
            onUpdate={onUpdate}
            onColumnPresentationChange={onColumnPresentationChange}
            onWriteValue={(value) => handleLinkedAwareUpdate({ value })}
          />
        </div>
        {unlinkedNotice}
      </div>,
      { showValueFormat: showValueFormatControl, writeValue: (value) => handleLinkedAwareUpdate({ value }), order: false },
    );
  }

  const showValueFormatControl = (enableLayoutControls || valueFormatEverywhere) && supportsValueFormat(effectiveConcept);
  const withFormatChip = (field: ReactNode) => withValueFormatChip(field, showValueFormatControl && isNumericConcept(effectiveConcept) ? (
    <ConceptValueFormatControl concept={effectiveConcept} readOnly={readOnly || formatIsSourceOwned} onUpdate={onUpdate} trigger="value" />
  ) : null);
  // A paragraph is one text with no title, from edge to edge of the row.
  const paragraphField = conceptType === "paragraph" ? (
    <TextMarksField className="col-span-2" value={effectiveConcept.value} disabled={readOnly} onChange={(value) => onUpdate(concept.id, { value })}>
      {(marked) => (
        <Textarea autoComplete="off" aria-label="Párrafo" className="min-w-0" disabled={readOnly} placeholder="Texto del párrafo" value={marked.text} onChange={(event) => onUpdate(concept.id, { value: marked.valueOf(event.target.value) })} />
      )}
    </TextMarksField>
  ) : null;
  // The format buttons under a text the marks apply to; other values print as they are.
  const withTextMarks = (field: (marked: MarkedTextField) => ReactNode) =>
    takesTextMarks(effectiveConcept) ? (
      <TextMarksField value={effectiveConcept.value} disabled={readOnly} onChange={(value) => onUpdate(concept.id, { value })}>
        {field}
      </TextMarksField>
    ) : field(unmarkedField(effectiveConcept.value));

  return withContextMenu(
    <div
      className={cn(
        "grid w-full min-w-0 gap-2 overflow-hidden",
        showTerrenoLengthHint && !usesSingleLineEditor
          ? "md:grid-cols-[auto_1fr_auto]"
          : "grid-cols-[auto_minmax(0,220px)_minmax(0,1fr)_auto] items-start",
        referenceClassName,
      )}
      data-concept-id={concept.id}
      data-concept-name={conceptReferenceText(formulaIndex, concept.id) ?? undefined}
      data-concept-paragraph={conceptType === "paragraph" ? "" : undefined}
      ref={setNodeRef}
      style={{ opacity: isDragging ? 0.35 : undefined }}
      onMouseDownCapture={onReferenceMouseDown}
      onBlur={onFieldBlur}
    >
      <div className="flex items-start">
        <ConceptSelectionCheckbox conceptId={concept.id} label={cleanConceptLabel} />
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="Mover concepto"
          className={cn(!dragEnabled && "hidden")}
          disabled={readOnly || !dragEnabled}
          title="Mover concepto"
          {...attributes}
          {...listeners}
        >
          <ArrowUpDown />
        </Button>
      </div>
      {paragraphField ? paragraphField : showTerrenoLengthHint && !usesSingleLineEditor ? (
        <div className="min-w-0 space-y-1">
          <Field data-invalid={titleMissing}>
            <Input autoComplete="off"
              aria-invalid={titleMissing || Boolean(title.reason)}
              className={cn("w-full", CONCEPT_TITLE_CLASS)}
              data-concept-title
              disabled={readOnly}
              placeholder={titlePlaceholder}
              value={title.draft ?? (isTitleFocused ? concept.label : cleanConceptLabel)}
              onBlur={() => {
                setIsTitleFocused(false);
                if (title.leave()) return;
                if (titleMissing) {
                  onUpdate(concept.id, { label: UNTITLED_CARATULA_CONCEPT });
                  return;
                }
                if (cleanConceptLabel !== concept.label) onUpdate(concept.id, { label: cleanConceptLabel });
              }}
              onChange={(event) => { setTitleTouched(true); title.change(event.target.value, (label) => onUpdate(concept.id, { label })); }}
              onFocus={() => setIsTitleFocused(true)}
            />
            {titleMissing ? <FieldError>Escribe un título para este campo.</FieldError> : null}
            {title.reason ? <FieldError data-label-refused>{title.reason}</FieldError> : null}
          </Field>
          {withTextMarks((marked) => (
            <Textarea autoComplete="off" className="w-full" disabled={readOnly} value={marked.text} onChange={(event) => onUpdate(concept.id, { value: marked.valueOf(event.target.value) })} />
          ))}
        </div>
      ) : (
        <>
          <Field className="min-w-0" data-invalid={titleMissing}>
            <Input autoComplete="off"
              aria-invalid={titleMissing || Boolean(title.reason)}
              className={cn("h-10 min-w-0", CONCEPT_TITLE_CLASS)}
              data-concept-title
              disabled={readOnly}
              placeholder={titlePlaceholder}
              value={title.draft ?? (isTitleFocused ? concept.label : cleanConceptLabel)}
              onBlur={() => {
                setIsTitleFocused(false);
                if (title.leave()) return;
                if (titleMissing) {
                  onUpdate(concept.id, { label: UNTITLED_CARATULA_CONCEPT });
                  return;
                }
                if (cleanConceptLabel !== concept.label) onUpdate(concept.id, { label: cleanConceptLabel });
              }}
              onChange={(event) => { setTitleTouched(true); title.change(event.target.value, (label) => onUpdate(concept.id, { label })); }}
              onFocus={() => setIsTitleFocused(true)}
            />
            {titleMissing ? <FieldError>Escribe un título para este campo.</FieldError> : null}
            {title.reason ? <FieldError data-label-refused>{title.reason}</FieldError> : null}
          </Field>
          {conceptType === "list" ? (
            <ConceptListValueSelect concept={effectiveConcept} readOnly={readOnly} onChange={(value) => onUpdate(concept.id, { value })} />
          ) : conceptType === "date" ? (
            <div className="grid min-w-0 gap-1">
              <ValuationDateField
                allowClear
                className="h-10 min-w-0"
                display={concept.dateFormat ?? "normal"}
                readOnly={readOnly}
                value={effectiveConcept.value}
                onChange={(value) => onUpdate(concept.id, conceptDatePatch(concept, value, headerDates))}
              />
              <HeaderDateNotice concept={{ ...effectiveConcept, headerDate: concept.headerDate }} readOnly={readOnly} onPatch={(patch) => onUpdate(concept.id, patch)} />
            </div>
          ) : wordsShown && isNumericConcept(effectiveConcept) ? withFormatChip(
            <WordsValueField className={showValueFormatControl ? "pr-28" : undefined} readOnly={readOnly} value={formatNumericConceptValue(effectiveConcept, presentation)} onFocus={() => setIsValueFocused(true)} />,
          ) : isNumericConcept(effectiveConcept) ? withFormatChip(
            <ConceptValueInput
              autoFocus={wordsFocused}
              concept={effectiveConcept}
              className={cn("h-10 min-w-0", showValueFormatControl && "pr-28")}
              disabled={readOnly}
              inputMode="decimal"
              value={isValueFocused ? focusedValue : formatNumericConceptValue(effectiveConcept, presentation)}
              normalize={(text) => storedFromInput(text, (typed) => numericConceptInput(effectiveConcept, typed))}
              onBlur={leaveValue}
              onValueChange={(text) => onUpdate(concept.id, { value: storedFromInput(text, (typed) => numericConceptInput(effectiveConcept, typed)) })}
              onFormulaChange={setFormula}
              onFocus={() => setIsValueFocused(true)}
            />,
          ) : usesSingleLineEditor && wordsShown ? (
            withTextMarks((marked) => (
              <WordsValueField readOnly={readOnly} value={marked.text} onChange={(text) => onUpdate(concept.id, { value: marked.valueOf(text) })} />
            ))
          ) : usesSingleLineEditor ? (
            withTextMarks((marked) => (
              <ConceptValueInput
                concept={effectiveConcept}
                className="h-10 min-w-0"
                disabled={readOnly}
                inputMode={conceptType === "phone" ? "numeric" : undefined}
                type={caratulaInputType(conceptType)}
                value={takesTextMarks(effectiveConcept) ? marked.text : formatCaratulaConceptValue(effectiveConcept, presentation)}
                normalize={(text) => marked.valueOf(normalizeCaratulaConceptValue(conceptType, text, effectiveConcept))}
                onValueChange={(text) => onUpdate(concept.id, { value: marked.valueOf(normalizeCaratulaConceptValue(conceptType, text, effectiveConcept)) })}
                onFormulaChange={setFormula}
              />
            ))
          ) : (
            <div className="grid min-w-0 gap-1">
              {withTextMarks((marked) => (
                <Textarea autoComplete="off" disabled={readOnly} value={marked.text} onChange={(event) => onUpdate(concept.id, { value: marked.valueOf(event.target.value) })} />
              ))}
                </div>
          )}
        </>
      )}
      <div className="flex shrink-0 items-start justify-end gap-1">
        {cleanTextButton((value) => onUpdate(concept.id, { value }))}
        <HeaderDateLinkIcon concept={{ id: concept.id, type: effectiveConcept.type, headerDate: concept.headerDate }} readOnly={readOnly} onPatch={(patch) => onUpdate(concept.id, patch)} />
        <ConceptCalculationLinkIcon concept={effectiveConcept} readOnly={readOnly} />
        <ConceptOptionsMenu
          concept={effectiveConcept}
          concepts={concepts}
          columnId={columnId}
          currentPresentation={currentPresentation}
          enableSpacingControl={enableLayoutControls}
          enableValueFormatControl={showValueFormatControl}
          enableWidthControl={enableLayoutControls || showTerrenoLengthHint}
          moveSource={moveSource}
          readOnly={readOnly}
          valueFormatReadOnly={formatIsSourceOwned}
          linked={menuLinked}
          onLinkTo={linkTo}
          onUnlink={unlink}
          onDuplicate={onDuplicate}
          onMove={onMove}
          onRemove={onRemove}
          onUpdate={onUpdate}
          onColumnPresentationChange={onColumnPresentationChange}
        />
      </div>
      {unlinkedNotice}
      {showTerrenoLengthHint && isLongTerrenoConcept(concept) ? (
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground/70 md:col-span-2 md:col-start-2">
          <LockKeyhole className="size-3" />
          Texto largo: ocupará el ancho completo en el reporte.
        </p>
      ) : null}
    </div>,
    { showValueFormat: showValueFormatControl, writeValue: (value) => onUpdate(concept.id, { value }), order: true },
  );
}

export function LongTextConceptEditor({
  concepts,
  label,
  onRemove,
  onUpdate,
  readOnly,
}: {
  concepts: Concept[];
  label?: string;
  /** Deletes the text; the caller asks first. */
  onRemove?: (concept: Concept) => void;
  onUpdate: (conceptId: string, patch: Partial<Concept>) => void;
  readOnly: boolean;
}) {
  return (
    <div className="space-y-3">
      {concepts.map((concept) => (
        <Field key={concept.id}>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel>{label ?? concept.label}</FieldLabel>
            <span className="flex items-center gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={CLEAN_TEXT_LABEL}
              title={hasTextToClean(concept) ? `${CLEAN_TEXT_LABEL}. ${CLEAN_TEXT_HINT}` : NOTHING_TO_CLEAN_HINT}
              disabled={readOnly || !hasTextToClean(concept)}
              data-clean-text=""
              onClick={() => onUpdate(concept.id, { value: cleanText(concept.value), type: concept.type })}
            >
              <Eraser />
            </Button>
            {onRemove ? (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Eliminar ${label ?? concept.label}`}
                title="Eliminar este texto"
                disabled={readOnly}
                onClick={() => onRemove(concept)}
              >
                <Trash2 />
              </Button>
            ) : null}
            </span>
          </div>
          <Textarea autoComplete="off"
            className="min-h-36"
            disabled={readOnly}
            value={concept.value}
            onChange={(event) => onUpdate(concept.id, { value: event.target.value })}
          />
        </Field>
      ))}
    </div>
  );
}