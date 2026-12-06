"use client";

import { Fragment, useRef, useState, type MouseEvent, type ReactNode } from "react";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import type { Concept, ConceptDateFormat, ConceptValueFormat } from "@/features/valuations/model";
import {
  conceptContextMenu,
  spacingChoices,
  spacingLabel,
  type ConceptMenuAction,
  type ConceptMenuItem,
  type ConceptMenuTarget,
} from "@/features/valuations/services/concept-context-menu";
import { CONCEPT_CREATION_OPTIONS, conceptDataTypePatch, conceptDataTypeValue } from "@/features/valuations/services/concept-types";
import {
  conceptValueFormatOptions,
  resolveConceptValueFormat,
  resolveEffectiveSourceUnit,
} from "@/features/valuations/services/concept-value-format";
import type { ContainerAddress } from "@/features/valuations/services/structure-transfer";
import { TEXT_MARK_EVENT, type TextMark, type TextMarkEventDetail } from "@/features/valuations/services/text-marks";
import { findCustomUnit } from "@/features/firm/custom-units";
import { useConceptContainerActions } from "./concept-selection";
import { ALIGN_CHOICES, CELL_FIT_CHOICES, CELL_STYLE_CHOICES } from "@/features/valuations/services/concept-cell-format";
import { useCustomUnits } from "./custom-units-context";
import { useDeleteConcepts } from "./delete-confirm";
import { LinkConceptDialog } from "./concept-link-actions";
import { MoveConceptPicker } from "./structure-transfer-actions";
import { firmUnitOptionValue } from "./value-format-select";

const MARKS: Partial<Record<ConceptMenuAction, TextMark>> = { bold: "bold", italic: "italic", underline: "underline" };

const DATE_FORMATS: Array<{ value: ConceptDateFormat; label: string }> = [
  { value: "short", label: "Corta (12/02/2024)" },
  { value: "long", label: "Larga (12 de febrero de 2024)" },
];

/** The patch "Formato del valor" writes, as the ⋮ menu writes it. */
function valueFormatPatch(concept: Concept, format: ConceptValueFormat, customUnit?: string): Partial<Concept> {
  const patch: Partial<Concept> = { valueFormat: format, customUnit: format === "custom" ? customUnit ?? concept.customUnit : undefined };
  const current = resolveConceptValueFormat(concept);
  if (concept.sourceUnit === undefined && resolveEffectiveSourceUnit(concept) === current) patch.sourceUnit = current;
  return patch;
}

/** Text selected in a field when its menu opens: where it is, to mark it from the menu. */
type SelectedText = { field: HTMLElement; start: number; end: number };

/** The text selected in the field right-clicked, when there is some. */
function selectedTextOf(event: MouseEvent<HTMLDivElement>): (SelectedText & { marks: boolean }) | null {
  const field = (event.target as HTMLElement).closest?.("input, textarea");
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return null;
  try {
    if (document.activeElement !== field || field.selectionStart === null || field.selectionEnd === null || field.selectionStart === field.selectionEnd) return null;
    const marksField = field.closest<HTMLElement>("[data-text-marks-field]");
    return { field: marksField ?? field, start: field.selectionStart, end: field.selectionEnd, marks: Boolean(marksField) };
  } catch {
    return null;
  }
}

/**
 * The text selected in a field keeps the browser's menu (copy, paste,
 * spelling), as in a spreadsheet's formula bar; in a text that takes bold,
 * italic and underline, the concept's menu opens, and its N/K/S mark the
 * selected words (video 7.3: the buttons under the field are gone).
 */
function keepsBrowserMenu(event: MouseEvent<HTMLDivElement>) {
  const target = event.target as Node;
  // A popover or dialog opened from the row (its ⋮, a draft) bubbles through React to here: it keeps its own menu.
  if (!event.currentTarget.contains(target)) return true;
  const selected = selectedTextOf(event);
  return selected !== null && !selected.marks;
}

/**
 * The right-click menu of a concept, around its row: the actions of its ⋮
 * menu and of "Seleccionar conceptos" (N/K/S, formato del valor, tipo de
 * dato, renglón, espacios, duplicar, mover, vincular con…, desvincular,
 * eliminar), with what
 * cannot apply disabled and explained, the same in every section and in the
 * blocks the calculation writes.
 */
export function ConceptContextMenu({
  children,
  concept,
  name,
  target,
  onPatch,
  onTextMark,
  onJoinLines,
  onCleanText,
  onMove,
  onDuplicate,
  moveSource,
  onLinkTo,
  onUnlink,
  onRemove,
}: {
  children: ReactNode;
  /** The concept as it shows (a linked one, as its source). */
  concept: Concept;
  /** Its name in the delete dialog. */
  name: string;
  target: Omit<ConceptMenuTarget, "canRowStyle" | "canSelect" | "canMoveTo" | "canLink">;
  /** Format, type, date format and spacing of the concept. */
  onPatch: (patch: Partial<Concept>) => void;
  onTextMark?: (mark: TextMark) => void;
  onJoinLines?: () => void;
  /** «Quitar espacios y renglones de más». */
  onCleanText?: () => void;
  onMove?: (direction: -1 | 1) => void;
  onDuplicate?: () => void;
  moveSource?: ContainerAddress;
  /** «Vincular con…»: the concept takes the datum of `sourceId` and stays linked to it. */
  onLinkTo?: (sourceId: string) => void;
  onUnlink?: () => void;
  onRemove?: () => void;
}) {
  const container = useConceptContainerActions();
  const deleteConcepts = useDeleteConcepts();
  const { units: firmUnits } = useCustomUnits();
  const [moving, setMoving] = useState(false);
  const [linking, setLinking] = useState(false);
  /** The words selected in the field when the menu opened: N/K/S mark them, not the whole value. */
  const selectedText = useRef<SelectedText | null>(null);
  const groups = conceptContextMenu({
    ...target,
    canRowStyle: Boolean(container?.applyCellFormat),
    canSelect: Boolean(container),
    canMoveTo: Boolean(moveSource),
    canLink: Boolean(onLinkTo),
  });

  const run = (action: ConceptMenuAction) => {
    const mark = MARKS[action];
    if (mark) {
      const selected = selectedText.current;
      if (selected) {
        selected.field.dispatchEvent(new CustomEvent<TextMarkEventDetail>(TEXT_MARK_EVENT, { detail: { mark, start: selected.start, end: selected.end } }));
        return;
      }
      onTextMark?.(mark);
      return;
    }
    switch (action) {
      case "join-lines": onJoinLines?.(); return;
      case "clean-text": onCleanText?.(); return;
      case "move-up": onMove?.(-1); return;
      case "move-down": onMove?.(1); return;
      case "duplicate": onDuplicate?.(); return;
      case "move-to": setMoving(true); return;
      case "select": container?.startSelection(concept.id); return;
      case "link-to": setLinking(true); return;
      case "unlink": onUnlink?.(); return;
      case "toggle-hidden": onPatch({ enabled: concept.enabled === false }); return;
      case "delete":
        // As the trash can of the ⋮ menu: one concept goes at once and comes back with "Deshacer".
        if (onRemove) deleteConcepts({ count: 1, name, onDelete: onRemove });
        return;
      default:
        return;
    }
  };

  const valueFormat = resolveConceptValueFormat(concept);
  const knownUnit = valueFormat === "custom" ? findCustomUnit(firmUnits, concept.customUnit ?? "") : undefined;
  const selectedFormat = knownUnit ? firmUnitOptionValue(knownUnit) : valueFormat;

  const submenu = (item: ConceptMenuItem): ReactNode => {
    switch (item.action) {
      case "value-format":
        return (
          <ContextMenuRadioGroup value={selectedFormat}>
            {conceptValueFormatOptions(selectedFormat).map((option) => (
              <ContextMenuRadioItem key={option.value} value={option.value} onClick={() => onPatch(valueFormatPatch(concept, option.value))}>
                {option.label}
              </ContextMenuRadioItem>
            ))}
            {firmUnits.map((unit) => (
              <ContextMenuRadioItem key={unit} value={firmUnitOptionValue(unit)} onClick={() => onPatch(valueFormatPatch(concept, "custom", unit))}>
                {unit} · del despacho
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        );
      case "data-type":
        return (
          <ContextMenuRadioGroup value={conceptDataTypeValue(concept)}>
            {CONCEPT_CREATION_OPTIONS.map((option) => (
              <ContextMenuRadioItem key={option.kind} value={option.kind} onClick={() => onPatch(conceptDataTypePatch(concept, option.kind))}>
                {option.label}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        );
      case "date-format":
        return (
          <ContextMenuRadioGroup value={concept.dateFormat === "short" ? "short" : "long"}>
            {DATE_FORMATS.map((option) => (
              <ContextMenuRadioItem key={option.value} value={option.value} onClick={() => onPatch({ dateFormat: option.value })}>
                {option.label}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        );
      case "row-style":
        // «Formato de celda», as Excel's (video 9.7, 08:51), and how wide its background goes (05:45).
        return (
          <>
            <ContextMenuRadioGroup value={concept.cellStyle ?? ""}>
              {CELL_STYLE_CHOICES.map((option) => (
                <ContextMenuRadioItem key={option.label} value={option.value ?? ""} onClick={() => container?.applyCellFormat?.([concept.id], { cellStyle: option.value })}>
                  {option.label}
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
            <ContextMenuSeparator />
            <ContextMenuRadioGroup value={concept.cellFit ?? ""}>
              {CELL_FIT_CHOICES.map((option) => (
                <ContextMenuRadioItem key={option.label} value={option.value ?? ""} disabled={!concept.cellStyle} onClick={() => container?.applyCellFormat?.([concept.id], { cellFit: option.value })}>
                  {option.label}
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
          </>
        );
      case "align":
        return (
          <ContextMenuRadioGroup value={concept.align ?? ""}>
            {ALIGN_CHOICES.map((option) => (
              <ContextMenuRadioItem key={option.label} value={option.value ?? ""} onClick={() => container?.applyCellFormat?.([concept.id], { align: option.value })}>
                {option.label}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        );
      case "spacing-before":
      case "spacing-after": {
        const field = item.action === "spacing-before" ? "spacingBefore" : "spacingAfter";
        return (
          <ContextMenuRadioGroup value={String(concept[field] ?? 0)}>
            {spacingChoices(concept[field]).map((points) => (
              <ContextMenuRadioItem key={points} value={String(points)} onClick={() => onPatch({ [field]: points })}>
                {spacingLabel(points)}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        );
      }
      default:
        return null;
    }
  };

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger
          className="block w-full min-w-0 select-auto"
          onContextMenuCapture={(event) => {
            if (keepsBrowserMenu(event)) {
              event.stopPropagation();
              return;
            }
            const selected = selectedTextOf(event);
            selectedText.current = selected?.marks ? selected : null;
          }}
        >
          {children}
        </ContextMenuTrigger>
        <ContextMenuContent className="w-60" data-concept-menu={concept.id}>
          {groups.map((group, index) => (
            <Fragment key={index}>
              {index > 0 ? <ContextMenuSeparator /> : null}
              {group.map((item) => {
                if (item.submenu && !item.disabled) {
                  return (
                    <ContextMenuSub key={item.action}>
                      <ContextMenuSubTrigger>{item.label}</ContextMenuSubTrigger>
                      <ContextMenuSubContent className="w-56">{submenu(item)}</ContextMenuSubContent>
                    </ContextMenuSub>
                  );
                }
                const node = (
                  <ContextMenuItem key={item.action} variant={item.destructive ? "destructive" : undefined} disabled={item.disabled} onClick={() => run(item.action)}>
                    {item.label}
                  </ContextMenuItem>
                );
                return item.disabled && item.hint ? <div key={item.action} title={item.hint}>{node}</div> : node;
              })}
            </Fragment>
          ))}
        </ContextMenuContent>
      </ContextMenu>
      {moveSource ? <MoveConceptPicker source={moveSource} conceptId={concept.id} open={moving} onOpenChange={setMoving} /> : null}
      {onLinkTo ? <LinkConceptDialog conceptId={concept.id} open={linking} onOpenChange={setLinking} onLink={onLinkTo} /> : null}
    </>
  );
}
