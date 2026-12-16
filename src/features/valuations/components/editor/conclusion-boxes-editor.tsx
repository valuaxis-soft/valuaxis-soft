"use client";

import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { Check, Columns2, Eye, EyeOff, GripVertical, MoreHorizontal, PaintBucket, Info, Plus, Redo2, SquareCheckBig, Trash2, Undo2 } from "lucide-react";
import { Fragment, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  BOX_FRAME_PX,
  arrangeBoxes,
  boxHistoryAfterChange,
  boxLayoutOf,
  boxesPart,
  redoBoxes,
  undoBoxes,
  withBoxesPart,
  boxFrameOf,
  boxFrameFor,
  placeBoxes,
  withBoxLook,
  withBoxAligned,
  withBoxDropped,
  withBoxGroupLook,
  withBoxRowSplit,
  withBoxGroupHidden,
  type BoxPlace,
  boxStyleOf,
  boxRowReferenceId,
  summaryCaptionKey,
  withBoxValueFormat,
  printsOnlyBoxes,
  withBoxHidden,
  withBoxMoved,
  withBoxRemoved,
  withBoxRowHidden,
  withBoxRowMoved,
  withBoxRowPlaced,
  withBoxRowRemoved,
  withBoxRowStyle,
  withBoxRowTyped,
  withBoxTitle,
  withOwnBox,
  withOwnBoxRow,
  withOwnBoxRowChange,
  withoutOwnBoxRow,
  type ArrangedBoxes,
  type BoxLineView,
  renamedFrom,
  type BoxHistory,
  type BoxRowView,
  type BoxDrop,
  type BoxTarget,
  type BoxView,
  type ResolvedBoxStyle,
} from "@/features/valuations/calculation/conclusion-boxes";
import { ROUNDING_OPTIONS } from "@/features/valuations/engine/config";
import { systemCellOf, withBoxLabel } from "@/features/valuations/calculation/generated-table-layout";
import { titleRefusal } from "@/features/valuations/services/intangible-labels";
import { COMPUTED_FIGURE_TITLE } from "@/features/valuations/components/calculation/computed-figure";
import { boxRowBaseFormat, boxRowText } from "@/features/valuations/services/box-row-text";
import { BOX_RULE_COLOR, BOX_SHADOW_COLOR, BOX_TONE_COLOR } from "@/features/valuations/services/document-palette";
import { cellReferenceText, compileFormula, conceptReferenceText, formulaToText, isFormulaText, unreadFormulaReason } from "@/features/valuations/services/formula-references";
import {
  tableValueDecimals,
  tableValueFormat,
  tableValueUnit,
  type BoxAlign,
  type BoxRowStyle,
  type BoxShade,
  type BoxTextSize,
  type GeneratedTableLayout,
  type TableCellV2,
  type TableV2,
  type TableValueUnit,
} from "@/features/valuations/services/table";
import { evaluateTableFormulas } from "@/features/valuations/services/table-formula-engine";
import { cn } from "@/lib/utils";
import { useNumberPresentation } from "../number-presentation-context";
import { CALCULATED_CELL_HINT } from "./calculated-table-context";
import { useBoxTransfer } from "./box-transfer-context";
import { useConfirmDelete } from "./delete-confirm";
import { CaptureSlotTarget, useCaptureColumnsOf, useCaptureDeclared, type BoxRowOption, type CaptureAddress } from "./capture-host";
import { editorCanScroll } from "./editor-dnd-autoscroll";
import { useFormulaEditing, useFormulaField, useFormulaReferenceTarget } from "./formula-editing";
import { CONTEXT_PARTS, DROPDOWN_PARTS, ValueFormatItems, type MenuParts } from "./table-value-format-items";
import { SURFACE_TONE_CLASS, useNestedTone } from "./surface-tone";

/** Their name everywhere (video 10.2, 05:42: «nada más que digan recuadros de valores… esto no es una conclusión de valores»). */
export const CONCLUSION_BOXES_TITLE = "Recuadros de valores";
/** The button that adds one, under any table and in «+ Agregar». */
export const ADD_VALUE_BOX_LABEL = "Agregar recuadro de valores";

type Position = BoxLineView["position"];
type Align = BoxLineView["align"];

/** What the editor of the boxes of a table does, for its lines over the grid and under it. */
type BoxesEditing = {
  table: TableV2;
  arranged: ArrangedBoxes;
  readOnly: boolean;
  /** Its figures come from a calculation that captures here. */
  captured: boolean;
  change: (change: (layout: GeneratedTableLayout) => GeneratedTableLayout) => void;
  /** A cell of a closing table written; absent when the table has none. */
  writeCell?: (rowId: string, columnId: string, cell: TableCellV2) => void;
  removeTableRow?: (rowId: string) => void;
  /** The row just added: its first field takes the focus. */
  fresh: { key: string; formula: boolean } | null;
  setFresh: (row: { key: string; formula: boolean } | null) => void;
  dragging: "box" | "row" | null;
  over: { id: string; after: boolean } | null;
  /** The boxes' own «Deshacer» and «Rehacer»; null when there is nothing to undo or redo. */
  undo: (() => void) | null;
  redo: (() => void) | null;
};

const BoxesContext = createContext<BoxesEditing | null>(null);
const useBoxes = () => useContext(BoxesContext)!;

type DragData = { kind: "box"; box: string; label: string } | { kind: "row"; row: string; label: string; own: boolean };
/**
 * `line`: the room of a line itself, beside its boxes: the place is the side of the pointer (video 10.2, 02:23).
 * `beside`: a side of a box, where only a box goes; a row dragged to the other places leaves its box for one of its own.
 */
type DropData = { accepts: "box"; target: BoxDrop; line?: string; beside?: boolean } | { accepts: "row"; box: string; row: string | null };

/** A field being written keeps its own Ctrl/⌘+Z. */
const isTextField = (target: EventTarget) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);

/** After what was moved with the keyboard is drawn again, its handle takes the focus back. */
const focusAgain = (selector: string) => window.requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());

const without = (list: string[] | undefined, id: string) => (list ?? []).filter((item) => item !== id);

/** Where the pointer is while dragging: where it was pressed and what it moved since. */
function pointerOf(event: DragMoveEvent | DragEndEvent): { x: number; y: number } | null {
  const start = event.activatorEvent;
  if (!start || !("clientX" in start) || typeof start.clientX !== "number") return null;
  return { x: start.clientX + event.delta.x, y: (start as MouseEvent).clientY + event.delta.y };
}

/** The boxes of another table under the pointer, and the box: a row dragged there passes to them (video 9.15, 03:02). */
function otherBoxesAt(point: { x: number; y: number } | null, tableId: string): { table: string; box: string | null; element: HTMLElement } | null {
  if (!point || typeof document.elementsFromPoint !== "function") return null;
  for (const element of document.elementsFromPoint(point.x, point.y)) {
    const host = element.closest<HTMLElement>("[data-boxes-table]");
    if (!host) continue;
    if (host.dataset.boxesTable === tableId) return null;
    const box = element.closest<HTMLElement>("[data-box-editor]");
    return { table: host.dataset.boxesTable!, box: box?.dataset.boxEditor ?? null, element: box ?? host };
  }
  return null;
}

/**
 * The place in a line a box dropped on it takes: before the first of its
 * boxes whose middle is right of the pointer (video 10.2, 02:23: «yo lo
 * quiero al mismo nivel… pero me lo sube al renglón de arriba»).
 */
function placeInLine(tableId: string, lineId: string, x: number, without?: string): number {
  // A table has its boxes over it and under it, each with its own host: the line is in one of them.
  const line = document.querySelector(`[data-boxes-table="${window.CSS.escape(tableId)}"] [data-box-line-id="${window.CSS.escape(lineId)}"]`);
  const boxes = [...(line?.querySelectorAll<HTMLElement>(":scope > [data-box-editor]") ?? [])].filter((box) => box.dataset.boxEditor !== without);
  const after = boxes.findIndex((box) => {
    const rect = box.getBoundingClientRect();
    return x < rect.left + rect.width / 2;
  });
  return after === -1 ? boxes.length : after;
}

/** The place of another group a row would pass to, marked while it is dragged over it. */
const TRANSFER_MARK = "data-box-transfer-over";
const unmarkTransfer = () => document.querySelectorAll(`[${TRANSFER_MARK}]`).forEach((element) => element.removeAttribute(TRANSFER_MARK));

/** A row drops on the row under the pointer, over or under it; a box, on a place of the lines. */
const collisionDetection: CollisionDetection = (args) => {
  const kind = (args.active.data.current as DragData | undefined)?.kind;
  const dataOf = (id: UniqueIdentifier) => args.droppableContainers.find((container) => container.id === id)?.data.current as DropData | undefined;
  // A row goes to a row or a box, and also out of its box: to a line of its own or to the room of a line (video of 15 Dec 2026).
  const droppableContainers = args.droppableContainers.filter((container) => {
    const data = container.data.current as DropData | undefined;
    return data?.accepts === kind || (kind === "row" && data?.accepts === "box" && !data.beside);
  });
  const within = pointerWithin({ ...args, droppableContainers });
  // A side of a box or a line of its own wins over the room of the line around them.
  const isLineRoom = (id: UniqueIdentifier) => Boolean((dataOf(id) as { line?: string } | undefined)?.line);
  if (kind !== "row") return [...within].sort((a, b) => Number(isLineRoom(a.id)) - Number(isLineRoom(b.id)));
  // For a row: a row first, then the box under the pointer, then a line of its own, then the room of a line.
  const rank = (id: UniqueIdentifier) => {
    const data = dataOf(id);
    if (data?.accepts === "row") return data.row ? 0 : 1;
    return isLineRoom(id) ? 3 : 2;
  };
  const found = [...within].sort((a, b) => rank(a.id) - rank(b.id))[0];
  if (!found || !args.pointerCoordinates) return [];
  const rect = args.droppableRects.get(found.id);
  const after = rect ? args.pointerCoordinates.y > rect.top + rect.height / 2 : true;
  return [{ id: found.id, data: { ...found.data, after } }];
};

/**
 * The boxes of a table, around the table itself: wrap it, and put
 * `ConclusionBoxLines` over its grid and under it. Everything in them is done
 * as with the concepts: dragged by the handle to another place, with the
 * places it can go to marked (video 9.2, 14:00 and 35:44).
 */
export function ConclusionBoxesScope(props: {
  table: TableV2;
  readOnly: boolean;
  captured?: boolean;
  onLayout: (change: (layout: GeneratedTableLayout) => GeneratedTableLayout) => void;
  writeCell?: BoxesEditing["writeCell"];
  removeTableRow?: BoxesEditing["removeTableRow"];
  children: ReactNode;
}) {
  const { table } = props;
  const arranged = useMemo(() => arrangeBoxes(table), [table]);
  // The general «Deshacer» does not reach a calculation's boxes: they keep their own (video 9.12, 02:01).
  const [history, setHistory] = useState<BoxHistory>({ past: [], future: [] });
  const onLayout: BoxesEditing["change"] = (change) => {
    const current = boxLayoutOf(table) as GeneratedTableLayout;
    setHistory((now) => boxHistoryAfterChange(now, boxesPart(current), boxesPart(change(current))));
    props.onLayout(change);
  };
  const restore = (step: ReturnType<typeof undoBoxes>) => {
    if (!step) return;
    setHistory(step.history);
    props.onLayout((layout) => withBoxesPart(layout, step.part));
  };
  const present = () => boxesPart(boxLayoutOf(table));
  const [fresh, setFresh] = useState<BoxesEditing["fresh"]>(null);
  const [dragging, setDragging] = useState<DragData | null>(null);
  const [over, setOver] = useState<BoxesEditing["over"]>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const afterOf = (event: DragMoveEvent | DragEndEvent) => event.collisions?.[0]?.data?.after === true;
  const transfer = useBoxTransfer();
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null);
    setOver(null);
    unmarkTransfer();
    const active = event.active.data.current as DragData | undefined;
    const drop = event.over?.data.current as DropData | undefined;
    // Out of its boxes, over the boxes of another table: it passes to them.
    const elsewhere = active?.kind === "row" && transfer ? otherBoxesAt(pointerOf(event), table.id) : null;
    if (active?.kind === "row" && elsewhere && transfer) {
      // One the calculation writes goes too, reading it there (video 9.17, 06:32).
      const group = transfer.groups.find((item) => item.tableId === elsewhere.table);
      const toBox = elsewhere.box ?? group?.boxes[0]?.id;
      if (!toBox) return;
      const moved = transfer.move({ fromTable: table.id, rowKey: active.row, toTable: elsewhere.table, toBox, ...(active.own ? {} : { calculated: true }) });
      // One the calculation writes stays in its table, hidden from the dictamen as its eye hides it.
      if (moved && !active.own) onLayout((layout) => withBoxRowHidden(layout, active.row, true));
      return;
    }
    // A whole box over the boxes of another table: it passes to them, beside the box it is dropped on (video 10.3, 04:20).
    const boxElsewhere = active?.kind === "box" && transfer ? otherBoxesAt(pointerOf(event), table.id) : null;
    if (active?.kind === "box" && boxElsewhere && transfer) {
      const point = pointerOf(event);
      const lineId = boxElsewhere.element.closest<HTMLElement>("[data-box-line-id]")?.dataset.boxLineId
        ?? (boxElsewhere.box ? document.querySelector<HTMLElement>(`[data-boxes-table="${window.CSS.escape(boxElsewhere.table)}"] [data-box-editor="${window.CSS.escape(boxElsewhere.box)}"]`)?.closest<HTMLElement>("[data-box-line-id]")?.dataset.boxLineId : undefined);
      const target: BoxTarget | undefined = lineId && point ? { kind: "line", line: lineId, index: placeInLine(boxElsewhere.table, lineId, point.x) } : undefined;
      transfer.moveBox({ fromTable: table.id, boxId: active.box, toTable: boxElsewhere.table, ...(target ? { target } : {}) });
      return;
    }
    if (!active || !drop) return;
    if (drop.accepts === "box") {
      const point = pointerOf(event);
      // A row out of its box; the only row of a box moves the box, so either handle does the same.
      const fromBox = active.kind === "row" ? arranged.lines.flatMap((line) => line.boxes).find((box) => box.rows.some((row) => row.key === active.row)) : undefined;
      if (active.kind === "row" && !fromBox) return;
      const moving = active.kind === "box" ? active.box : fromBox!.rows.length === 1 ? fromBox!.id : null;
      // The room of a line: the side of the pointer among its boxes.
      const target: BoxDrop = drop.line && drop.target.kind === "room" && point
        ? { ...drop.target, index: placeInLine(table.id, drop.line, point.x, moving ?? undefined) }
        : drop.target;
      const inLine = drop.line ? arranged.lines.find((line) => line.id === drop.line) : undefined;
      // Moving within its own line, the place counts it as gone.
      const own = moving ? inLine?.boxes.findIndex((box) => box.id === moving) ?? -1 : -1;
      const shown = target.kind === "room" && own !== -1 && target.index > own ? { ...target, index: target.index + 1 } : target;
      const position = shown.kind === "new" ? shown.position : arranged.lines.find((line) => line.id === shown.line)?.position;
      const fits = boxStyleOf(table, position).fit === true;
      if (active.kind === "box") {
        onLayout((layout) => withBoxDropped(layout, arranged, active.box, shown, fits));
        return;
      }
      if (!withBoxRowSplit(boxLayoutOf(table) as GeneratedTableLayout, arranged, active.row, shown, fits).box) {
        toast.info("La tabla ya tiene el máximo de recuadros tuyos.");
        return;
      }
      onLayout((layout) => withBoxRowSplit(layout, arranged, active.row, shown, fits).layout);
      return;
    }
    if (active.kind !== "row" || drop.row === active.row) return;
    const rows = arranged.lines.flatMap((line) => line.boxes).find((box) => box.id === drop.box)?.rows.map((row) => row.key) ?? [];
    const others = without(rows, active.row);
    const at = drop.row === null ? others.length : others.indexOf(drop.row) + (afterOf(event) ? 1 : 0);
    onLayout((layout) => withBoxRowMoved(layout, arranged, active.row, drop.box, at));
  };
  const editing: BoxesEditing = {
    table, arranged, readOnly: props.readOnly, captured: Boolean(props.captured), change: onLayout,
    writeCell: props.writeCell, removeTableRow: props.removeTableRow, fresh, setFresh, dragging: dragging?.kind ?? null, over,
    undo: history.past.length && !props.readOnly ? () => restore(undoBoxes(history, present())) : null,
    redo: history.future.length && !props.readOnly ? () => restore(redoBoxes(history, present())) : null,
  };
  return (
    <BoxesContext.Provider value={editing}>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        autoScroll={{ canScroll: editorCanScroll, threshold: { x: 0.05, y: 0.1 } }}
        onDragStart={(event) => setDragging(event.active.data.current as DragData)}
        onDragMove={(event) => {
          setOver(event.over ? { id: String(event.over.id), after: afterOf(event) } : null);
          if (!(event.active.data.current as DragData | undefined) || !transfer) return;
          const elsewhere = otherBoxesAt(pointerOf(event), table.id);
          if (elsewhere?.element.hasAttribute(TRANSFER_MARK)) return;
          unmarkTransfer();
          elsewhere?.element.setAttribute(TRANSFER_MARK, "");
        }}
        onDragCancel={() => {
          setDragging(null);
          setOver(null);
          unmarkTransfer();
        }}
        onDragEnd={onDragEnd}
      >
        {props.children}
        <DragOverlay dropAnimation={null}>
          {dragging ? <span className="inline-flex max-w-72 items-center gap-1 truncate rounded-md border border-primary bg-background px-2 py-1 text-xs font-medium shadow-lg"><GripVertical className="size-3.5 shrink-0" />{dragging.label || "Recuadro"}</span> : null}
        </DragOverlay>
      </DndContext>
    </BoxesContext.Provider>
  );
}

/** The frame of the boxes over the table or under it, with its name, so it is told from the table (video 9.2, 27:08). */
export function ConclusionBoxLines({ position, actions }: { position: Position; actions?: ReactNode }) {
  const editing = useBoxes();
  const { arranged, readOnly, change, dragging } = editing;
  const confirmDelete = useConfirmDelete();
  // The other tone of the surface it sits on: a subbloque's or, under the grid, the table's frame (`surface-tone.tsx`).
  const tone = useNestedTone();
  const transfer = useBoxTransfer();
  const lines = arranged.lines.filter((line) => line.position === position);
  const bottom = position === "bottom";
  const removed = bottom ? arranged.removedRows.length + arranged.removedBoxes.length : 0;
  // With no grid there is no «over the table».
  const only = printsOnlyBoxes(editing.table);
  if (!bottom && only && !lines.length) return null;
  if (!lines.length && !dragging && (!bottom || (readOnly && !removed))) return null;
  const addBox = () => {
    const next = withOwnBox(editing.table.schema?.generated?.layout ?? editing.table.schema?.ownBoxes ?? {}, position);
    if (!next.id) {
      toast.info("La tabla ya tiene el máximo de recuadros tuyos.");
      return;
    }
    change((layout) => withOwnBox(layout, position).layout);
    editing.setFresh({ key: `${next.id}.propio-1`, formula: false });
  };
  if (!lines.length && !only && !dragging) {
    // A table without boxes only offers them: no empty frame under every table. With every box taken out the frame goes
    // too, and what was taken out is put back from beside the button (videos 9.16, 14:57, and 9.17, 10:20: «queda ahí esto
    // inservible… debería de reducirse»).
    return (
      <span className="mt-1 flex flex-wrap items-center gap-1" data-boxes-collapsed={removed ? "" : undefined}>
        <Button type="button" size="sm" variant="ghost" className="h-6 w-fit px-1.5 text-xs text-muted-foreground" onClick={addBox} data-add-conclusion-box="">
          <SquareCheckBig data-icon="inline-start" /> {ADD_VALUE_BOX_LABEL}
        </Button>
        {removed && !readOnly ? <RemovedMenu /> : null}
      </span>
    );
  }
  // Every box of the group taken out at once, as a group apart is (video 9.17, 10:20: «no tiene "quitar el elemento"… pero debería de»);
  // the group over the table too, and only its own boxes (video of 15 Dec 2026: «no tiene las mismas opciones que en todos los demás»).
  const removeAll = () => confirmDelete({
    title: bottom ? "¿Quitar los recuadros de valores de esta tabla?" : "¿Quitar los recuadros de valores de arriba de la tabla?",
    description: `Se quitan del dictamen; el cálculo no cambia. Vuelven desde «Quitados», junto a «${ADD_VALUE_BOX_LABEL}», o con «Deshacer».`,
    confirmLabel: "Quitar los recuadros",
    onConfirm: () => {
      const ids = lines.flatMap((line) => line.boxes.map((box) => box.id));
      change((layout) => ids.reduce((next, id) => withBoxRemoved(next, id, true), layout));
      toast.success("Recuadros quitados.", {
        duration: 10_000,
        action: { label: "Deshacer", onClick: () => change((layout) => ids.reduce((next, id) => withBoxRemoved(next, id, false), layout)) },
      });
    },
  });
  return (
    <section
      className={cn("@container grid min-w-0 gap-1.5 rounded-md border border-primary/30 p-2 data-[box-transfer-over]:border-primary data-[box-transfer-over]:bg-primary/10", SURFACE_TONE_CLASS[tone], bottom ? "mt-3" : "mb-2")}
      data-surface-tone={tone}
      aria-label={bottom ? CONCLUSION_BOXES_TITLE : `${CONCLUSION_BOXES_TITLE}, arriba de la tabla`}
      data-conclusion-boxes={position}
      data-boxes-table={editing.table.id}
      data-generated-table-boxes={bottom ? "" : undefined}
      onKeyDown={(event) => {
        // Ctrl/⌘+Z and Ctrl/⌘+Y (or Shift+Ctrl/⌘+Z) on the boxes, out of a field being written: their own history.
        if (!(event.ctrlKey || event.metaKey) || event.altKey || isTextField(event.target)) return;
        const key = event.key.toLowerCase();
        const step = key === "z" && !event.shiftKey ? editing.undo : (key === "y" || (key === "z" && event.shiftKey)) ? editing.redo : undefined;
        if (step === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        step?.();
      }}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h5 className="flex items-center gap-1.5 text-xs font-semibold text-foreground/80" title="Se imprimen como se ven aquí. Arrastra un recuadro o un renglón a otro lugar; clic derecho para negritas, sombreado y más.">
          <SquareCheckBig className="size-3.5 text-primary" aria-hidden /> {CONCLUSION_BOXES_TITLE}{bottom ? "" : " · arriba de la tabla"}
        </h5>
        <span className="ml-auto flex flex-wrap items-center gap-1">
          {actions}
          {!readOnly ? (
            <>
              <Button type="button" size="icon-xs" variant="ghost" aria-label="Deshacer en los recuadros" title="Deshacer el último cambio de los recuadros (Ctrl/⌘+Z)" disabled={!editing.undo} onClick={() => editing.undo?.()} data-boxes-undo="">
                <Undo2 />
              </Button>
              <Button type="button" size="icon-xs" variant="ghost" aria-label="Rehacer en los recuadros" title="Rehacer en los recuadros (Ctrl/⌘+Y)" disabled={!editing.redo} onClick={() => editing.redo?.()} data-boxes-redo="">
                <Redo2 />
              </Button>
            </>
          ) : null}
          {/* Over the table or under it, the same options for its boxes (video 10.2, 18:46: «el que está arriba de la tabla no tengo la opción de los marcos»). */}
          <BoxFrameSelect position={position} />
          {!readOnly && lines.length ? <GroupEye position={position} /> : null}
          {!readOnly && !only && lines.length && transfer ? (
            // The whole frame beside its table, as a table of boxes that goes anywhere (video 10.2, 13:21: «¿por qué no tengo los puntitos aquí?»).
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-1.5 text-xs"
              title="Pone estos recuadros a la derecha de la tabla, en una tabla de recuadros que se arrastra a cualquier lugar"
              onClick={() => transfer.besideTable(editing.table.id, lines.flatMap((line) => line.boxes.map((box) => box.id)), "right")}
              data-boxes-beside-table={position}
            >
              <Columns2 data-icon="inline-start" /> Al lado de la tabla
            </Button>
          ) : null}
          {!readOnly && !only && lines.length ? (
            <Button type="button" size="icon-xs" variant="ghost" aria-label={bottom ? "Quitar los recuadros de valores de esta tabla" : "Quitar los recuadros de valores de arriba de la tabla"} title={bottom ? "Quitar todos los recuadros de debajo de la tabla" : "Quitar todos los recuadros de arriba de la tabla"} onClick={removeAll} data-boxes-remove-all={position}>
              <Trash2 />
            </Button>
          ) : null}
          {!readOnly ? (
            <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" title={bottom ? undefined : "Agrega un recuadro arriba de la tabla"} onClick={addBox} data-add-conclusion-box={position}>
              <Plus data-icon="inline-start" /> {ADD_VALUE_BOX_LABEL}
            </Button>
          ) : null}
        </span>
      </header>
      <div className="grid min-w-0 gap-1.5">
        {lines.map((line) => (
          <div key={line.id} className="grid min-w-0 gap-1">
            <NewLineZones position={position} before={line.id} />
            <LineRow line={line} />
          </div>
        ))}
        <NewLineZones position={position} before={null} />
      </div>
      {removed && !readOnly ? (
        <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" data-removed-boxes="">
          Quitados:
          {arranged.removedBoxes.map((box) => (
            <Button key={box.id} type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-xs" title="Volver a poner este recuadro" onClick={() => change((layout) => withBoxRemoved(layout, box.id, false))}>
              <Undo2 data-icon="inline-start" /> {box.label}
            </Button>
          ))}
          {arranged.removedRows.map((row) => (
            <Button key={row.key} type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-xs" title="Volver a poner este renglón" onClick={() => change((layout) => withBoxRowRemoved(layout, row.key, false))}>
              <Undo2 data-icon="inline-start" /> {row.label || "Renglón"}
            </Button>
          ))}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The eye of a group of boxes, as every element has one (video 10.3, 10:16: «si quieren que se muestre o no, falta el
 * ojito… para cada recuadro de valor»): every box of the group in the dictamen or out of it; each box keeps its own eye.
 */
function GroupEye({ position }: { position: Position }) {
  const { arranged, change } = useBoxes();
  const boxes = arranged.lines.filter((line) => line.position === position).flatMap((line) => line.boxes);
  const hidden = boxes.length > 0 && boxes.every((box) => box.hidden);
  const where = position === "top" ? " de arriba de la tabla" : "";
  return (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      aria-pressed={hidden}
      aria-label={hidden ? `Mostrar los recuadros de valores${where} en el dictamen` : `Ocultar los recuadros de valores${where} en el dictamen`}
      title={hidden ? "Ocultos en el dictamen: clic para mostrarlos" : "Ocultar estos recuadros en el dictamen (se quedan aquí, atenuados)"}
      onClick={() => change((layout) => withBoxGroupHidden(layout, arranged, position, !hidden))}
      data-boxes-eye={position}
    >
      {hidden ? <EyeOff /> : <Eye />}
    </Button>
  );
}

/** What was taken out of the boxes of a table left without any, to put back from beside «Agregar recuadro de valores». */
function RemovedMenu() {
  const { arranged, change } = useBoxes();
  const count = arranged.removedBoxes.length + arranged.removedRows.length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-xs text-muted-foreground" title="Volver a poner lo que quitaste de los recuadros" data-boxes-removed-menu=""><Undo2 data-icon="inline-start" /> Quitados ({count})</Button>} />
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Volver a poner</DropdownMenuLabel>
          {arranged.removedBoxes.map((box) => (
            <DropdownMenuItem key={box.id} onClick={() => change((layout) => withBoxRemoved(layout, box.id, false))}>{box.label}</DropdownMenuItem>
          ))}
          {arranged.removedRows.map((row) => (
            <DropdownMenuItem key={row.key} onClick={() => change((layout) => withBoxRowRemoved(layout, row.key, false))}>{row.label || "Renglón"}</DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The same names as «Marco de la tabla» of «Formato de la tabla» (video 9.10: one control, one wording). */
const BOX_FRAME_OPTIONS = [
  { value: "", label: "Marco automático" },
  { value: "none", label: "Sin marco" },
  { value: "thin", label: "Marco delgado" },
  { value: "medium", label: "Marco medio" },
  { value: "thick", label: "Marco grueso" },
] as const;
const BOX_WIDTH_OPTIONS = [
  { value: "", label: "Repartir el renglón" },
  { value: "fit", label: "Ajustar al contenido" },
] as const;
const BOX_RELIEF_OPTIONS = [
  { value: "", label: "Plano" },
  { value: "shadow", label: "Con sombra" },
  { value: "tone", label: "Con fondo tenue" },
] as const;
const BOX_SELECT = "h-6 rounded-md border border-input bg-background px-1.5 text-xs";
/** One box's own frame, over the one chosen for every box of the table. */
const BOX_OWN_FRAME_OPTIONS: Array<{ value: "" | "none" | "thin" | "medium" | "thick"; label: string }> = [
  { value: "", label: "El de su grupo" },
  { value: "none", label: "Sin marco" },
  { value: "thin", label: "Marco delgado" },
  { value: "medium", label: "Marco medio" },
  { value: "thick", label: "Marco grueso" },
];
/** One box's own width in a line it shares. */
const BOX_OWN_WIDTH_OPTIONS: Array<{ value: "" | "fit" | "share"; label: string }> = [
  { value: "", label: "El de su grupo" },
  { value: "fit", label: "Ajustar al contenido" },
  { value: "share", label: "Repartir el renglón" },
];

/**
 * How the boxes of one group print, the ones over the table or the ones under
 * it: the thickness of their frame or none (video 9.2, 20:05; video 9.10), as
 * wide as what each holds (video 9.11, 19:43: «ajustarlo a su ancho») and a
 * relief so they do not read flat (video 9.11, 03:15: «darle algún tipo de
 * textura»). Each group keeps its own (video of 15 Dec 2026: «pongo marco y se
 * me cambia igual a este; deberían de ser independientes»).
 */
function BoxFrameSelect({ position }: { position: Position }) {
  const { table, readOnly, change } = useBoxes();
  const chosen = boxFrameOf(table, position) ?? "";
  const style = boxStyleOf(table, position);
  return (
    <>
      <select
        aria-label="Marco de los recuadros"
        title="Marco de los recuadros de este grupo, como se imprime; el otro grupo de la tabla conserva el suyo. Automático: el «Marco de las tablas» de Formato del documento (Carátula), o el de siempre si no tiene"
        className={BOX_SELECT}
        disabled={readOnly}
        value={chosen}
        data-box-frame-select=""
        onChange={(event) => {
          const value = event.target.value;
          change((layout) => withBoxGroupLook(layout, position, { frame: value === "none" || value === "thin" || value === "medium" || value === "thick" ? value : "auto" }));
        }}
      >
        {BOX_FRAME_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <select
        aria-label="Ancho de los recuadros"
        title="Con varios recuadros en un renglón: repartirlo entre ellos, o que cada uno mida lo que lleva. Uno solo en su renglón mide siempre lo que lleva."
        className={BOX_SELECT}
        disabled={readOnly}
        value={style.fit ? "fit" : ""}
        data-box-width-select=""
        onChange={(event) => change((layout) => withBoxGroupLook(layout, position, { fit: event.target.value === "fit" }))}
      >
        {BOX_WIDTH_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <select
        aria-label="Relieve de los recuadros"
        title="Una sombra o un fondo tenue para que el recuadro no se vea plano; se imprime así"
        className={BOX_SELECT}
        disabled={readOnly}
        value={style.relief ?? ""}
        data-box-relief-select=""
        onChange={(event) => {
          const value = event.target.value;
          change((layout) => withBoxGroupLook(layout, position, { relief: value === "shadow" || value === "tone" ? value : "none" }));
        }}
      >
        {BOX_RELIEF_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </>
  );
}

const ALIGNS: Array<{ align: Align; label: string }> = [
  { align: "start", label: "Izquierda" },
  { align: "center", label: "Centro" },
  { align: "end", label: "Derecha" },
];

/** Between two lines, while a box is dragged: a line of its own, to the left, in the middle or to the right. */
function NewLineZones({ position, before }: { position: Position; before: string | null }) {
  const { dragging } = useBoxes();
  if (!dragging) return null;
  return (
    <div className="grid grid-cols-3 gap-1" data-box-new-line={before ?? "final"}>
      {ALIGNS.map(({ align, label }) => <Zone key={align} id={`nuevo|${position}|${before ?? ""}|${align}`} target={{ kind: "new", position, before, align }} label={label} />)}
    </div>
  );
}

function Zone({ id, target, label }: { id: string; target: BoxDrop; label: string }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { accepts: "box", target } satisfies DropData });
  return (
    <div
      ref={setNodeRef}
      className={cn("flex h-6 items-center justify-center rounded-sm border-2 border-dashed border-primary/40 text-[10px] text-primary/70", isOver && "border-solid border-primary bg-primary/15 font-semibold text-primary")}
      data-box-zone={id}
    >
      {label}
    </div>
  );
}

/**
 * A line of two or three boxes shares its room by what each box holds, as the
 * dictamen prints it (print rules, entry 4), and stays one line: a long label
 * goes to a second line inside its box, as it prints (entry 7, video 10.2,
 * 11:21: «según están en el mismo nivel… y me aparecen diferente»).
 */
function LineRow({ line }: { line: BoxLineView }) {
  const alone = line.boxes.length === 1;
  // Where each box sits and how wide, as the dictamen prints it (placeBoxes; video 10.2, 10:07), and the line on its side (03:40).
  const places = placeBoxes(line, boxStyleOf(useBoxes().table, line.position).fit === true);
  const fit = places.every((place) => place.fit);
  return (
    <div
      className={cn("relative min-w-0 items-start gap-1.5", alone ? "grid" : cn("flex flex-nowrap", LINE_SIDE[line.align]))}
      data-box-line={line.boxes.length}
      data-box-line-id={line.id}
      data-box-line-align={alone || fit ? line.align : undefined}
    >
      <LineRoom line={line} />
      {line.boxes.map((box, index) => (
        <BoxCard
          key={box.id}
          box={box}
          line={line}
          index={index}
          place={places[index]}
          className={cn(
            alone ? "w-fit max-w-full min-w-[min(100%,20rem)]" : places[index].fit ? "max-w-full min-w-0 flex-[0_1_auto]" : "max-w-full min-w-0 flex-[1_1_auto]",
            places[index].margin === "both" ? "mx-auto" : places[index].margin === "left" ? "ml-auto" : places[index].margin === "right" ? "mr-auto" : "",
          )}
        />
      ))}
    </div>
  );
}

/** Where a line of boxes, each as wide as what it holds, sits; the dictamen prints it so (print rules, entry 7). */
const LINE_SIDE = { start: "justify-start", center: "justify-center", end: "justify-end" } as const;

/**
 * The room of a line beside its boxes, while a box or a row is dragged (video
 * 10.2, 02:23: «yo lo quiero al mismo nivel que acá, pero no me deja… me los
 * sube ahí arriba»): its left, its centre and its right, each one named.
 * Dropped there, the box joins the line among the others by the pointer and
 * sits on that side; alone in that line already, it moves to that side (video
 * of 15 Dec 2026: «lo moví al centro y ya no pude regresarlo»). A full line
 * (three boxes) takes no more.
 */
function LineRoom({ line }: { line: BoxLineView }) {
  const { dragging } = useBoxes();
  if (!dragging || line.boxes.length >= 3) return null;
  return (
    <div className="pointer-events-none absolute -inset-y-0.5 inset-x-0 z-10 grid grid-cols-3 gap-1" data-box-line-room={line.id}>
      {ALIGNS.map(({ align, label }) => <LineRoomSide key={align} line={line} side={align} label={label} />)}
    </div>
  );
}

function LineRoomSide({ line, side, label }: { line: BoxLineView; side: Align; label: string }) {
  const { over } = useBoxes();
  const id = `renglon|${line.id}|${side}`;
  const { setNodeRef } = useDroppable({ id, data: { accepts: "box", target: { kind: "room", line: line.id, index: line.boxes.length, side }, line: line.id } satisfies DropData });
  const isOver = over?.id === id;
  return (
    <div
      ref={setNodeRef}
      className={cn("relative rounded-md border-2 border-dashed border-primary/25", isOver && "border-solid border-primary bg-primary/10")}
      data-box-zone={id}
    >
      {isOver ? <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded bg-primary px-1.5 text-[10px] font-medium whitespace-nowrap text-primary-foreground">En este renglón · {label.toLowerCase()}</span> : null}
    </div>
  );
}

/** The places at the sides of a box of a line: before it and after it. */
function SideZones({ line, index }: { line: BoxLineView; index: number }) {
  const { dragging } = useBoxes();
  if (dragging !== "box") return null;
  return (
    <>
      <SideZone id={`lado|${line.id}|${index}`} target={{ kind: "line", line: line.id, index }} side="left" />
      <SideZone id={`lado|${line.id}|${index + 1}|fin`} target={{ kind: "line", line: line.id, index: index + 1 }} side="right" />
    </>
  );
}

function SideZone({ id, target, side }: { id: string; target: BoxTarget; side: "left" | "right" }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { accepts: "box", target, beside: true } satisfies DropData });
  return (
    <div
      ref={setNodeRef}
      className={cn("absolute inset-y-0 z-30 w-1/2 rounded-md border-primary/40", side === "left" ? "left-0 border-l-4" : "right-0 border-r-4", isOver && "border-primary bg-primary/15")}
      data-box-zone={id}
    />
  );
}

/** One box: its title, optional, its rows and what is added to it. */
function BoxCard({ box, line, index, place, className }: { box: BoxView; line: BoxLineView; index: number; place: BoxPlace; className?: string }) {
  const editing = useBoxes();
  const { readOnly, change, arranged } = editing;
  const label = box.title || box.rows[0]?.label || "Recuadro";
  const chosenFrame = boxFrameFor(editing.table, box, line.position);
  const frameWidth = chosenFrame ? BOX_FRAME_PX[chosenFrame] : undefined;
  const relief = boxStyleOf(editing.table, line.position).relief;
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({ id: `recuadro|${box.id}`, disabled: readOnly, data: { kind: "box", box: box.id, label } satisfies DragData });
  const { setNodeRef: setBodyRef, isOver: overBody } = useDroppable({ id: `cuerpo|${box.id}`, data: { accepts: "row", box: box.id, row: null } satisfies DropData });
  const move = (target: BoxTarget) => change((layout) => withBoxMoved(layout, arranged, box.id, target));
  const remove = () => {
    // A box of his own with nothing written in it leaves nothing to put back.
    const empty = box.own && box.rows.every((row) => !row.label.trim() && !row.value.trim() && row.cell?.kind !== "formula");
    if (empty) {
      change((layout) => {
        const own = (layout.boxes?.own ?? []).filter((item) => item.id !== box.id);
        const { [box.id]: _rows, ...boxRows } = layout.boxRows ?? {};
        return { ...layout, boxRows, boxes: { ...layout.boxes, own } };
      });
      return;
    }
    change((layout) => withBoxRemoved(layout, box.id, true));
    toast.success(`Recuadro «${label.replace(/:$/, "")}» quitado.`, {
      description: "El cálculo no cambia. Vuelve desde «Quitados».",
      duration: 10_000,
      action: { label: "Deshacer", onClick: () => change((layout) => withBoxRemoved(layout, box.id, false)) },
    });
  };
  const sameSide = arranged.lines.filter((item) => item.position === line.position);
  const at = sameSide.indexOf(line);
  const lone = line.boxes.length === 1;
  const ownWidth = box.look.fit === undefined ? "" : box.look.fit ? "fit" : "share";
  /** With the arrows on its handle: to a side in its line, or to the line over or under it. */
  const stepBox = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const [above, below] = [sameSide[at - 1], sameSide[at + 1]];
    const target: BoxTarget | null | undefined = ({
      ArrowLeft: index > 0 ? { kind: "line", line: line.id, index: index - 1 } : null,
      ArrowRight: index < line.boxes.length - 1 ? { kind: "line", line: line.id, index: index + 2 } : null,
      ArrowUp: above && above.boxes.length < 3 ? { kind: "line", line: above.id, index: above.boxes.length } : null,
      ArrowDown: below && below.boxes.length < 3 ? { kind: "line", line: below.id, index: 0 } : null,
    } as Record<string, BoxTarget | null>)[event.key];
    if (target === undefined) return;
    event.preventDefault();
    if (!target) return;
    move(target);
    focusAgain(`[data-box-grip="${window.CSS.escape(box.id)}"]`);
  };
  return (
    <div
      // The whole box takes a row dropped on it, its title too.
      ref={(element) => {
        setDragRef(element);
        setBodyRef(element);
      }}
      className={cn(
        "group/box relative min-w-0 rounded-sm border-2 bg-background data-[box-transfer-over]:ring-2 data-[box-transfer-over]:ring-primary data-[box-transfer-over]:ring-offset-1",
        // «Con fondo tenue»: its fields let the tone through, so the box reads tinted as it prints (video 9.16, 03:06).
        relief === "tone" && "[&_input:not(:focus)]:bg-transparent [&_textarea:not(:focus)]:bg-transparent",
        isDragging && "opacity-40", box.hidden && "opacity-50", className,
      )}
      // The frame in the colour it prints in, the document's palette's (QA of videos 9.2 and 9.3: navy here, light blue printed), and the thickness chosen.
      // Without a frame it prints none; here a dashed line still shows where it is.
      style={{
        borderColor: BOX_RULE_COLOR,
        ...(frameWidth === 0 ? { borderWidth: 1, borderStyle: "dashed" } : frameWidth ? { borderWidth: frameWidth } : {}),
        ...(relief === "shadow" ? { boxShadow: `2px 2px 0 ${BOX_SHADOW_COLOR}` } : {}),
        ...(relief === "tone" ? { backgroundColor: BOX_TONE_COLOR } : {}),
      }}
      data-box-relief={relief}
      data-box-editor={box.id}
      data-box-hidden={box.hidden ? "" : undefined}
      data-box-align={place.align}
      data-box-fit={place.fit ? "" : undefined}
      data-box-frame={chosenFrame ?? undefined}
      data-box-text={box.look.text}
    >
      <SideZones line={line} index={index} />
      <div className="flex min-w-0 items-center gap-0.5 border-b border-primary/15 pr-0.5">
        {!readOnly ? (
          <Button type="button" size="icon-xs" variant="ghost" className="cursor-grab touch-none text-muted-foreground" aria-label={`Mover el recuadro «${label}»`} title="Arrastra el recuadro a otro lugar" data-box-grip={box.id} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown" {...attributes} {...listeners} onKeyDown={stepBox}>
            <GripVertical />
          </Button>
        ) : null}
        <BoxTitle box={box} label={label} relief={relief} />
        {!readOnly ? (
          <AddRow box={box} />
        ) : null}
        {!readOnly ? (
          <span className="flex shrink-0 items-center opacity-60 group-hover/box:opacity-100 focus-within:opacity-100">
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              aria-pressed={box.hidden}
              aria-label={box.hidden ? `Mostrar el recuadro «${label}» en el dictamen` : `Ocultar el recuadro «${label}» en el dictamen`}
              title={box.hidden ? "Oculto en el dictamen: clic para mostrarlo" : "Ocultar el recuadro en el dictamen"}
              onClick={() => change((layout) => withBoxHidden(layout, box.id, !box.hidden))}
            >
              {box.hidden ? <EyeOff /> : <Eye />}
            </Button>
            <Button type="button" size="icon-xs" variant="ghost" aria-label={`Quitar el recuadro «${label}»`} title="Quitar el recuadro" onClick={remove}><Trash2 /></Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label={`Mover o acomodar el recuadro «${label}»`} title="Mover o acomodar" data-box-menu={box.id}><MoreHorizontal /></Button>} />
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Lugar del recuadro</DropdownMenuLabel>
                  <DropdownMenuItem disabled={index === 0} onClick={() => move({ kind: "line", line: line.id, index: index - 1 })}>A la izquierda</DropdownMenuItem>
                  <DropdownMenuItem disabled={index === line.boxes.length - 1} onClick={() => move({ kind: "line", line: line.id, index: index + 2 })}>A la derecha</DropdownMenuItem>
                  <DropdownMenuItem disabled={at === 0 || sameSide[at - 1].boxes.length >= 3} onClick={() => move({ kind: "line", line: sameSide[at - 1].id, index: sameSide[at - 1].boxes.length })}>Al renglón de arriba</DropdownMenuItem>
                  <DropdownMenuItem disabled={at === sameSide.length - 1 || sameSide[at + 1].boxes.length >= 3} onClick={() => move({ kind: "line", line: sameSide[at + 1].id, index: 0 })}>Al renglón de abajo</DropdownMenuItem>
                  <DropdownMenuItem disabled={lone && at === 0} onClick={() => move({ kind: "new", position: line.position, before: lone ? sameSide[at - 1].id : line.id, align: "start" })}>Renglón propio, arriba</DropdownMenuItem>
                  <DropdownMenuItem disabled={lone && at === sameSide.length - 1} onClick={() => move({ kind: "new", position: line.position, before: sameSide[at + (lone ? 2 : 1)]?.id ?? null, align: "start" })}>Renglón propio, abajo</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                {/* Its place, its frame and its width, as a concept's (video 10.2, 18:44 and 19:37: «si lo quiero en la izquierda, centrarlo, a la derecha… como el tema de los conceptos»). */}
                <BoxAlignItems parts={DROPDOWN_PARTS} box={box} place={place} flat />
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Marco del recuadro</DropdownMenuLabel>
                  {BOX_OWN_FRAME_OPTIONS.map((option) => (
                    <DropdownMenuItem key={option.value} onClick={() => change((layout) => withBoxLook(layout, box.id, { frame: option.value || null }))} data-box-own-frame={option.value || "table"}>
                      <Check className={cn("size-3.5", (box.look.frame ?? "") !== option.value && "invisible")} aria-hidden /> {option.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Ancho del recuadro</DropdownMenuLabel>
                  {BOX_OWN_WIDTH_OPTIONS.map((option) => (
                    <DropdownMenuItem key={option.value} disabled={lone && option.value === "share"} onClick={() => change((layout) => withBoxLook(layout, box.id, { fit: option.value === "" ? null : option.value === "fit" }))} data-box-own-width={option.value || "table"}>
                      <Check className={cn("size-3.5", ownWidth !== option.value && "invisible")} aria-hidden /> {option.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                {printsOnlyBoxes(editing.table) && line.position === "bottom" ? null : <DropdownMenuItem className="mt-1 border-t" onClick={() => move({ kind: "new", position: line.position === "top" ? "bottom" : "top", before: line.position === "top" ? arranged.lines.find((item) => item.position === "bottom")?.id ?? null : null, align: lone ? line.align : "start" })}>
                  {line.position === "top" ? "Poner debajo de la tabla" : "Poner arriba de la tabla"}
                </DropdownMenuItem>}
                <BoxElsewhereItems box={box} />
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        ) : null}
      </div>
      <div className={cn("grid min-w-0", box.look.text && TEXT_ALIGN_BODY[box.look.text], overBody && editing.dragging === "row" && !box.rows.length && "bg-primary/10")}>
        {box.rows.map((row) => <BoxRow key={row.key} row={row} box={box} place={place} roomyTools={ROOMY_TOOLS[line.boxes.length]} />)}
      </div>
    </div>
  );
}

/**
 * «Alineación del texto» (video of 15 Dec 2026: «los valores dentro de un
 * recuadro deben poder alinearse como cualquier tabla»): the rows of a box,
 * its names and its figures together, at the left, in the middle or at the
 * right of the box, as the dictamen prints them. The names of a box share a
 * column and its figures another, so they stay one under the other.
 */
const TEXT_ALIGN_BODY: Record<BoxAlign, string> = {
  start: "grid-cols-[auto_minmax(0,auto)_auto_minmax(0,1fr)]",
  center: "grid-cols-[auto_minmax(0,1fr)_minmax(0,auto)_auto_minmax(0,1fr)]",
  end: "grid-cols-[auto_minmax(0,1fr)_auto_auto]",
};
const TEXT_ALIGN_TITLE: Record<BoxAlign, string> = { start: "text-left", center: "text-center", end: "text-right" };

/**
 * The two alignments of a box, each with its name (video of 15 Dec 2026:
 * «alineaciones de recuadro y alineaciones de texto, por favor»), with the
 * words of a table's «Alineación»: where the box sits in its line, and where
 * its text sits inside it. In its «⋯» and in the right click of its rows.
 */
function BoxAlignItems({ parts, box, place, flat = false }: { parts: MenuParts; box: BoxView; place: BoxPlace; flat?: boolean }) {
  const { change, arranged } = useBoxes();
  const { Item, Sub, SubTrigger, SubContent } = parts;
  const check = (on: boolean) => <Check aria-hidden className={cn("size-3.5", !on && "invisible")} />;
  const ofBox = ALIGNS.map(({ align, label }) => (
    // Alone, its line is placed; sharing it, the box goes to that end of the line, as wide as what it holds.
    <Item key={align} onClick={() => change((layout) => withBoxAligned(layout, arranged, box.id, align, place.fit))} data-box-align-item={align}>
      {check(place.align === align)}{label}
    </Item>
  ));
  const ofText = ALIGNS.map(({ align, label }) => (
    // The one chosen, chosen again, gives back the text of always: the figures at the right.
    <Item key={align} onClick={() => change((layout) => withBoxLook(layout, box.id, { text: box.look.text === align ? null : align }))} data-box-text-item={align}>
      {check(box.look.text === align)}{label}
    </Item>
  ));
  if (flat) {
    return (
      <>
        <DropdownMenuGroup>
          <DropdownMenuLabel title="Dónde queda el recuadro en su renglón">Alineación del recuadro</DropdownMenuLabel>
          {ofBox}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel title="Dónde quedan los nombres y las cifras dentro del recuadro; se nota cuando el recuadro es más ancho que lo que lleva">Alineación del texto</DropdownMenuLabel>
          {ofText}
        </DropdownMenuGroup>
      </>
    );
  }
  return (
    <>
      <Sub>
        <SubTrigger data-box-align-menu="">Alineación del recuadro</SubTrigger>
        <SubContent>{ofBox}</SubContent>
      </Sub>
      <Sub>
        <SubTrigger data-box-text-menu="">Alineación del texto</SubTrigger>
        <SubContent>{ofText}</SubContent>
      </Sub>
    </>
  );
}

/**
 * A box out of its table (videos 10.2, 13:21, and 10.3, 04:20): beside the
 * table, in a table of boxes of its own that then goes anywhere as any
 * table, or to the boxes of another table of the section.
 */
function BoxElsewhereItems({ box }: { box: BoxView }) {
  const { table } = useBoxes();
  const transfer = useBoxTransfer();
  if (!transfer) return null;
  const others = transfer.groups.filter((group) => group.tableId !== table.id);
  const beside = !printsOnlyBoxes(table);
  if (!beside && !others.length) return null;
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>Fuera de esta tabla</DropdownMenuLabel>
        {beside ? (
          <>
            <DropdownMenuItem onClick={() => transfer.besideTable(table.id, [box.id], "right")} data-box-beside-table="right">Al lado de la tabla, a la derecha</DropdownMenuItem>
            <DropdownMenuItem onClick={() => transfer.besideTable(table.id, [box.id], "left")} data-box-beside-table="left">Al lado de la tabla, a la izquierda</DropdownMenuItem>
          </>
        ) : null}
        {others.map((group) => (
          <DropdownMenuItem key={group.tableId} onClick={() => transfer.moveBox({ fromTable: table.id, boxId: box.id, toTable: group.tableId })} data-box-to-group={group.tableId}>
            A {group.title}
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </>
  );
}

/**
 * «+ Renglón»: a row of his own, where a figure or a text is written, or «=»
 * for a formula or a link, as in a cell (video 9.15, 01:57: «si esto es lo
 * mismo, pues nomás dejar agregar renglón»). Only where the calculation has
 * rows of its own to put there it opens a menu with them.
 */
function AddRow({ box }: { box: BoxView }) {
  const { table, change, arranged, setFresh } = useBoxes();
  const managed = useCaptureColumnsOf(table.id);
  const [open, setOpen] = useState(false);
  const optionsNow = () => (managed?.boxRowOptions?.() ?? []).filter((option) => !option.beside || box.rows.some((row) => row.key === option.beside));
  // Read when the menu opens: what the calculation can add changes with it.
  const options = open ? optionsNow() : [];
  const add = () => {
    const next = withOwnBoxRow(table.schema?.generated?.layout ?? table.schema?.ownBoxes ?? {}, box.id);
    if (!next.key) {
      toast.info("El recuadro ya tiene el máximo de renglones tuyos.");
      return;
    }
    const { key } = next;
    change((layout) => withBoxRowPlaced(withOwnBoxRow(layout, box.id).layout, arranged, box.id, key));
    setFresh({ key, formula: false });
  };
  const choose = (option: BoxRowOption) => {
    const key = option.run();
    if (key) change((layout) => withBoxRowPlaced(withBoxRowRemoved(layout, key, false), arranged, box.id, key));
  };
  const trigger = (props: Record<string, unknown> = {}) => (
    <Button type="button" size="sm" variant="ghost" className="ml-auto h-6 shrink-0 px-1 text-xs text-muted-foreground" title="Agregar un renglón: escribe su nombre y su valor; con «=» el valor es una fórmula o un vínculo" data-box-add-row={box.id} {...props}>
      <Plus data-icon="inline-start" /> Renglón
    </Button>
  );
  if (!managed?.boxRowOptions) return trigger({ onClick: add });
  const groups = [...new Set(options.map((option) => option.group))];
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger render={trigger()} />
      <DropdownMenuContent align="start" className="max-h-80 w-72 overflow-y-auto">
        <DropdownMenuItem onClick={add} data-box-add="propio">Renglón propio (dato, o «=» para una fórmula)</DropdownMenuItem>
        {groups.map((group) => (
          <DropdownMenuGroup key={group}>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{group}</DropdownMenuLabel>
            {options.filter((option) => option.group === group).map((option) => (
              <DropdownMenuItem key={option.key} onClick={() => choose(option)} data-box-add={option.key}>{option.label}</DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The title of a box, written in place, with the same format as its rows (video 9.15, 02:37: «el título también debería de tener la opción del formato»). */
function BoxTitle({ box, label, relief }: { box: BoxView; label: string; relief: "shadow" | "tone" | undefined }) {
  const { change, readOnly, table } = useBoxes();
  const key = summaryCaptionKey(box);
  const style = box.titleStyle;
  const styled = Boolean(boxLayoutOf(table).boxes?.styles?.[key]);
  const mark = (name: "bold" | "italic" | "underline") => change((layout) => withBoxRowStyle(layout, key, { [name]: !style[name] }));
  const items = (parts: MenuParts) => (
    <StyleItems parts={parts} style={style} styled={styled} toned={relief === "tone"} onMark={mark} onStyle={(next) => change((layout) => withBoxRowStyle(layout, key, next))} />
  );
  const field = (
    <span
      className={cn("flex min-w-0 flex-1 items-center rounded-sm", EDITOR_SHADE[style.shade], style.bold ? "font-bold" : "font-normal", style.italic && "italic", style.underline && "underline")}
      onKeyDown={(event) => {
        if (readOnly || (!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey) return;
        const name = ({ b: "bold", i: "italic", u: "underline" } as const)[event.key.toLowerCase()];
        if (!name) return;
        event.preventDefault();
        event.stopPropagation();
        mark(name);
      }}
      data-box-title={box.id}
      data-box-title-shade={style.shade === "none" ? undefined : style.shade}
      data-box-title-size={style.size === "normal" ? undefined : style.size}
    >
      <TextField
        ariaLabel={`Título del recuadro ${label}`}
        value={box.title}
        placeholder="Título (opcional)"
        disabled={readOnly}
        className={cn("text-xs", EDITOR_SIZE[style.size] && `${EDITOR_SIZE[style.size]}!`, box.look.text && TEXT_ALIGN_TITLE[box.look.text])}
        onCommit={(text) => change((layout) => withBoxTitle(layout, box, text))}
      />
      {!readOnly ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" className="shrink-0 text-current opacity-40 hover:opacity-100 focus-visible:opacity-100" aria-label={`Formato del título «${label}»`} title="Negrita, cursiva, subrayado, sombreado y tamaño del título" data-box-title-format={box.id}><PaintBucket /></Button>} />
          <DropdownMenuContent align="start" className="w-60">{items(DROPDOWN_PARTS)}</DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </span>
  );
  if (readOnly) return field;
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<span className="contents" />}>{field}</ContextMenuTrigger>
      <ContextMenuContent className="w-60">{items(CONTEXT_PARTS)}</ContextMenuContent>
    </ContextMenu>
  );
}

/** The row as it prints: the shade of the palette and the letter that reads over it. */
const EDITOR_SHADE: Record<BoxShade, string> = {
  none: "",
  pastel: "bg-[var(--doc-zebra-strong,#E2E8F0)] text-[color:var(--doc-on-zebra-strong,#1a1a1a)]",
  solid: "bg-[var(--caratula-dark-blue,#00285A)] text-[color:var(--doc-on-strong,#fff)]",
};

/** The eye and the trash of a row show where the box has room for them; the menu of its format has them always. */
const ROOMY_TOOLS = ["", "", "hidden @2xl:inline-flex @max-md:inline-flex", "hidden @4xl:inline-flex @max-xl:inline-flex"] as const;

function BoxRow({ row, box, place, roomyTools }: { row: BoxRowView; box: BoxView; place: BoxPlace; roomyTools: string }) {
  const editing = useBoxes();
  const { table, change, readOnly, arranged, over, dragging } = editing;
  const managed = useCaptureColumnsOf(table.id);
  const name = row.label.replace(/:\s*$/, "") || "renglón";
  const id = `renglon|${row.key}`;
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({ id, disabled: readOnly, data: { kind: "row", row: row.key, label: name, own: row.own && !row.at } satisfies DragData });
  const { setNodeRef: setDropRef } = useDroppable({ id, data: { accepts: "row", box: box.id, row: row.key } satisfies DropData });
  const printing = managed?.boxRowShown?.(row.key) ?? null;
  const hidden = row.hidden || (printing ? !printing.shown : false);
  const toggleHidden = () => {
    // Its printing is a choice of the calculation: shown by it, unless it was hidden in the box before.
    if (printing) printing.set(hidden);
    if (printing && !row.hidden) return;
    change((layout) => {
      const next = withBoxRowHidden(layout, row.key, !row.hidden);
      // A row of a closing table hidden while it was a table.
      return row.at && row.hidden && layout.hiddenRows ? { ...next, hiddenRows: without(layout.hiddenRows, row.at.row) } : next;
    });
  };
  const remove = () => {
    const taken = managed?.boxRowRemove?.(row.key);
    if (taken) {
      toast.success(taken.message, { duration: 10_000, action: { label: "Deshacer", onClick: taken.undo } });
      return;
    }
    if (row.own && !row.label.trim() && !row.value.trim() && row.cell?.kind !== "formula" && !row.at) {
      change((layout) => withoutOwnBoxRow(layout, row.key));
      return;
    }
    change((layout) => withBoxRowRemoved(layout, row.key, true));
    toast.success(`«${name}» quitado del recuadro.`, {
      description: row.own ? "Vuelve desde «Quitados»." : "El cálculo no cambia. Vuelve desde «Quitados».",
      duration: 10_000,
      action: { label: "Deshacer", onClick: () => change((layout) => withBoxRowRemoved(layout, row.key, false)) },
    });
  };
  const rename = (text: string) => {
    if (row.at) {
      editing.writeCell?.(row.at.row, row.at.label, { kind: "value", value: text });
      return;
    }
    if (managed?.boxRowRename?.(row.key, text)) return;
    if (row.own) change((layout) => withOwnBoxRowChange(layout, row.key, { label: text }));
    else change((layout) => withBoxLabel(layout, row.key, text === row.writtenLabel ? "" : text));
  };
  const toggle = (mark: "bold" | "italic" | "underline") => change((layout) => withBoxRowStyle(layout, row.key, { [mark]: !row.style[mark] }));
  const keys = (event: KeyboardEvent) => {
    if (readOnly || (!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey) return;
    const mark = ({ b: "bold", i: "italic", u: "underline" } as const)[event.key.toLowerCase()];
    if (!mark) return;
    event.preventDefault();
    event.stopPropagation();
    toggle(mark);
  };
  const at = box.rows.indexOf(row);
  /** With the arrows on its handle it moves one place, and the handle keeps the focus. */
  const stepRow = (event: KeyboardEvent) => {
    if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const step = event.key === "ArrowUp" ? -1 : 1;
    if (at + step < 0 || at + step >= box.rows.length) return;
    shift(step);
    focusAgain(`[data-sortable-handle="${window.CSS.escape(row.key)}"]`);
  };
  const shift = (step: -1 | 1) => change((layout) => withBoxRowMoved(layout, arranged, row.key, box.id, at + step));
  const menu = (parts: MenuParts) => (
    <RowMenu
      parts={parts}
      row={row}
      box={box}
      place={place}
      hidden={hidden}
      onMark={toggle}
      onShift={shift}
      onHide={toggleHidden}
      onRemove={remove}
    />
  );
  // While a formula is written in another field, a click on the row writes its figure in it.
  const { index } = useFormulaEditing();
  const reference = useFormulaReferenceTarget(ownFieldKey(table.id, row.key), (homeTableId) => (row.at
    ? cellReferenceText(index, table.id, table, row.at.row, row.at.value, homeTableId)
    : conceptReferenceText(index, boxRowReferenceId(table.id, row.key))));
  // The figure of a capture is its panel's (a portal): React hands its clicks to the panel, not to this row. While a
  // formula is being written, a click on it writes this row's reference, as on any row (video 9.17, 06:55: «no la selecciona»).
  const referenceHandler = useRef(reference.onMouseDownCapture);
  useLayoutEffect(() => {
    referenceHandler.current = reference.onMouseDownCapture;
  });
  const captureRowRef = useCallback((element: HTMLDivElement | null) => {
    if (!element) return undefined;
    const onDown = (event: MouseEvent) => {
      const handler = referenceHandler.current;
      const slot = element.querySelector("[data-capture-slot]");
      if (!handler || !slot || !(event.target instanceof Node) || !slot.contains(event.target)) return;
      handler(event as unknown as Parameters<NonNullable<typeof handler>>[0]);
    };
    element.addEventListener("mousedown", onDown, true);
    return () => element.removeEventListener("mousedown", onDown, true);
  }, []);
  const overThis = dragging === "row" && !isDragging && over?.id === id;
  const shaded = row.style.shade !== "none";
  const textAlign = box.look.text;
  const content = (
    <div
      ref={(element) => {
        setDragRef(element);
        setDropRef(element);
        const release = captureRowRef(element);
        // A ref that returns its cleanup is not called with null: let go of the drag too.
        return () => {
          release?.();
          setDragRef(null);
          setDropRef(null);
        };
      }}
      className={cn(
        "group/row relative grid min-w-0 items-center gap-0.5 pr-0.5 text-sm",
        // With an «Alineación del texto», the rows share the columns of their box (TEXT_ALIGN_BODY).
        textAlign ? "col-span-full grid-cols-subgrid" : "grid-cols-[auto_minmax(0,1fr)_auto_auto]",
        EDITOR_SHADE[row.style.shade],
        EDITOR_SIZE[row.style.size],
        row.style.size !== "normal" && "[&_input]:[font-size:inherit] [&_textarea]:[font-size:inherit] [&_input]:h-auto",
        row.style.bold && "font-bold",
        row.style.italic && "italic",
        row.style.underline && "underline",
        hidden && "opacity-45",
        isDragging && "opacity-40",
        overThis && (over?.after ? "shadow-[inset_0_-3px_0_var(--primary)]" : "shadow-[inset_0_3px_0_var(--primary)]"),
      )}
      onKeyDown={keys}
      onMouseDownCapture={reference.onMouseDownCapture}
      data-box-row={row.key}
      data-box-row-hidden={hidden ? "" : undefined}
      data-box-shade={shaded ? row.style.shade : undefined}
      data-box-row-size={row.style.size === "normal" ? undefined : row.style.size}
    >
      {!readOnly ? (
        <button type="button" className="flex h-6 w-4 cursor-grab touch-none items-center justify-center opacity-40 group-hover/row:opacity-100" aria-label={`Mover «${name}»`} title="Arrastra para cambiar el orden o llevarlo a otro recuadro" data-sortable-handle={row.key} aria-keyshortcuts="ArrowUp ArrowDown" {...attributes} {...listeners} onKeyDown={stepRow}>
          <GripVertical className="size-3.5" />
        </button>
      ) : <span className="w-1" />}
      {textAlign === "center" ? <span aria-hidden /> : null}
      {/* The «x» of an option next to its label, as it prints (audio of 15 Dec 2026; print rules, entry 11). */}
      <span className={cn("flex min-w-0 items-center gap-1", row.mark !== undefined && textAlign !== "start" && "justify-end")}>
        {row.mark !== undefined ? <span className={cn("flex size-4 shrink-0 items-center justify-center border border-current/30 text-[10px] font-bold", row.mark && "bg-[var(--doc-pastel,#BDD7EE)]")} aria-hidden data-box-row-mark={row.mark ? "on" : "off"}>{row.mark ? "x" : ""}</span> : null}
        <TextField
          ariaLabel={`Etiqueta ${row.label || "del renglón"}`}
          value={row.label}
          placeholder={row.own ? "Nombre del renglón" : row.writtenLabel}
          disabled={readOnly || (row.at !== undefined && !editing.writeCell)}
          autoFocus={editing.fresh?.key === row.key && !editing.fresh.formula}
          onFocused={() => editing.setFresh(null)}
          className={cn(textAlign === "start" ? "text-left" : "text-right", row.mark !== undefined && "w-auto max-w-full")}
          onCommit={rename}
        />
        {renamedFrom(row) ? (
          // A figure of the calculation under another name: what it really is stays in sight (video 9.12, 00:00: «parece moda y no es la moda»).
          <span className="shrink-0 text-muted-foreground" title={`Cifra del cálculo: ${renamedFrom(row)}`} aria-label={`Cifra del cálculo: ${renamedFrom(row)}`} data-box-row-renamed={row.key}>
            <Info className="size-3" aria-hidden />
          </span>
        ) : null}
      </span>
      <RowValue row={row} name={name} shaded={shaded} />
      {!readOnly ? (
        // Beside the figure, never over it: the figure is a field, or has its rounding.
        <span className={cn("flex shrink-0 items-center text-current opacity-40 no-underline group-hover/row:opacity-100 focus-within:opacity-100 [&_button]:size-5 [&_button]:text-current [&_button:hover]:bg-foreground/10", textAlign && "justify-self-end")} data-box-row-tools="">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label={`Formato de «${name}»`} title="Negrita, cursiva, subrayado y sombreado" data-box-row-format={row.key}><PaintBucket /></Button>} />
            <DropdownMenuContent align="end" className="w-60">{menu(DROPDOWN_PARTS)}</DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            className={roomyTools}
            aria-pressed={hidden}
            aria-label={hidden ? `Mostrar «${name}» en el dictamen` : `Ocultar «${name}» en el dictamen`}
            title={hidden ? "Oculto en el dictamen: clic para mostrarlo" : "Ocultar en el dictamen"}
            onClick={toggleHidden}
          >
            {hidden ? <EyeOff /> : <Eye />}
          </Button>
          <Button type="button" size="icon-xs" variant="ghost" className={roomyTools} aria-label={`Quitar «${name}»`} title="Quitar el renglón" onClick={remove}><Trash2 /></Button>
        </span>
      ) : null}
    </div>
  );
  if (readOnly) return content;
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div className="contents" />}>{content}</ContextMenuTrigger>
      <ContextMenuContent className="w-60">{menu(CONTEXT_PARTS)}</ContextMenuContent>
    </ContextMenu>
  );
}

const SHADES: Array<{ shade: BoxShade; label: string }> = [
  { shade: "none", label: "Sin sombreado" },
  { shade: "pastel", label: "Sombreado pastel" },
  { shade: "solid", label: "Sombreado sólido" },
];

/** «Tamaño» of a row or a title, the same names as a formula's (video 9.15, 03:31). */
const SIZES: Array<{ size: BoxTextSize; label: string }> = [
  { size: "normal", label: "Normal" },
  { size: "large", label: "Grande" },
  { size: "xlarge", label: "Muy grande" },
];
/** The letter of a row or a title in the editor, as it prints larger. */
const EDITOR_SIZE: Record<BoxTextSize, string> = { normal: "", large: "text-base", xlarge: "text-lg" };

/** Negrita, cursiva, subrayado, sombreado and tamaño: the same for a row and for a title. */
function StyleItems({ parts, style, styled, toned = false, onMark, onStyle }: {
  parts: MenuParts;
  style: ResolvedBoxStyle;
  styled: boolean;
  /** The group's boxes go «Con fondo tenue»: a row without a shade of its own shows that tone, and says so. */
  toned?: boolean;
  onMark: (mark: "bold" | "italic" | "underline") => void;
  onStyle: (style: BoxRowStyle | null) => void;
}) {
  const { Item, Separator, Sub, SubTrigger, SubContent } = parts;
  const check = (on: boolean) => <Check aria-hidden className={cn("size-3.5", !on && "invisible")} />;
  return (
    <>
      <Item onClick={() => onMark("bold")} data-box-mark="bold">{check(style.bold)}Negrita</Item>
      <Item onClick={() => onMark("italic")} data-box-mark="italic">{check(style.italic)}Cursiva</Item>
      <Item onClick={() => onMark("underline")} data-box-mark="underline">{check(style.underline)}Subrayado</Item>
      <Separator />
      {SHADES.map(({ shade, label }) => (
        <Item key={shade} onClick={() => onStyle({ shade })} data-box-shade-option={shade}>
          {check(style.shade === shade)}
          {/* Video 9.16, 03:06: «está sin sombreado… y me aparece sombreado»: the tone is the box's, not the row's. */}
          {shade === "none" && toned ? "Sin sombreado propio (fondo tenue del recuadro)" : label}
        </Item>
      ))}
      <Sub>
        <SubTrigger data-box-size-menu="">Tamaño</SubTrigger>
        <SubContent>
          {SIZES.map(({ size, label }) => (
            <Item key={size} onClick={() => onStyle({ size })} data-box-size-option={size}>{check(style.size === size)}{label}</Item>
          ))}
        </SubContent>
      </Sub>
      {styled ? <Item onClick={() => onStyle(null)}>{check(false)}Formato original</Item> : null}
    </>
  );
}

/** What a right click on a row offers, the same as its format button. */
function RowMenu(props: {
  parts: MenuParts;
  row: BoxRowView;
  box: BoxView;
  /** Where its box sits, for «Alineación del recuadro». */
  place: BoxPlace;
  hidden: boolean;
  onMark: (mark: "bold" | "italic" | "underline") => void;
  onShift: (step: -1 | 1) => void;
  onHide: () => void;
  onRemove: () => void;
}) {
  const { change, arranged, table } = useBoxes();
  const transfer = useBoxTransfer();
  const { row, box } = props;
  const { Item, Separator, Sub, SubTrigger, SubContent } = props.parts;
  const check = (on: boolean) => <Check aria-hidden className={cn("size-3.5", !on && "invisible")} />;
  const others = arranged.lines.flatMap((line) => line.boxes).filter((item) => item.id !== box.id);
  // The boxes of the other «Recuadros de valores» of the section (video 9.15, 03:02): a row of his own goes there too.
  const elsewhere = !row.at && transfer ? transfer.groups.filter((group) => group.tableId !== table.id && group.boxes.length) : [];
  const at = box.rows.indexOf(row);
  const layout = boxLayoutOf(table);
  const styled = Boolean(layout.boxes?.styles?.[row.key]);
  const presentation = useNumberPresentation();
  const results = useMemo(() => evaluateTableFormulas(table), [table]);
  // Every row offers the same: its unit, decimals, in words and rounding, whoever wrote it (video 9.15, 04:42).
  const chosen = row.valueFormat ?? {};
  const legacy = row.own && !row.at && row.cell?.kind === "formula" ? row.cell : null;
  const current = chosen.format ?? boxRowBaseFormat(table, row, results, presentation);
  const setValueFormat = (patch: NonNullable<Parameters<typeof withBoxValueFormat>[2]>) => change((layout) => {
    if (!legacy?.format) return withBoxValueFormat(layout, row.key, patch);
    // A formula's own format of before goes to the row's, so «Automático» means automatic.
    const { format, ...cell } = legacy;
    return withOwnBoxRowChange(withBoxValueFormat(layout, row.key, { format, ...patch }), row.key, { cell });
  });
  const restoreSystem = useRestoreSystemFigure(row);
  const units = (unit: TableValueUnit) => setValueFormat({ format: tableValueFormat(unit, tableValueDecimals(current)), words: null });
  const decimals = (count: number | undefined) => setValueFormat({ format: tableValueFormat(tableValueUnit(current), count), words: null });
  return (
    <>
      <StyleItems
        parts={props.parts}
        style={row.style}
        styled={styled}
        toned={boxStyleOf(table, arranged.lines.find((line) => line.boxes.some((item) => item.id === box.id))?.position).relief === "tone"}
        onMark={props.onMark}
        onStyle={(style) => change((layout) => withBoxRowStyle(layout, row.key, style))}
      />
      {/* The alignments of its box, where a table has its «Alineación» (video of 15 Dec 2026). */}
      <BoxAlignItems parts={props.parts} box={box} place={props.place} />
      <Separator />
      <Sub>
        <SubTrigger data-box-units-menu="">Unidades de valor</SubTrigger>
        <SubContent className="max-h-80 overflow-y-auto">
          <ValueFormatItems kind="units" parts={props.parts} current={current} onUnit={units} onDecimals={() => undefined} words={{ chosen: chosen.words === true, onChoose: () => setValueFormat({ words: true }) }} />
        </SubContent>
      </Sub>
      <Sub>
        <SubTrigger data-box-decimals-menu="">Decimales</SubTrigger>
        <SubContent>
          <ValueFormatItems kind="decimals" parts={props.parts} current={current} onUnit={() => undefined} onDecimals={decimals} />
        </SubContent>
      </Sub>
      <Sub>
        <SubTrigger data-box-rounding-menu="">Redondeo</SubTrigger>
        <SubContent>
          {ROUNDING_OPTIONS.map((option) => (
            <Item key={option.label} onClick={() => setValueFormat({ rounding: option.digits })} data-box-rounding-option={option.digits ?? "none"}>
              {check((chosen.rounding ?? null) === option.digits)}{option.label}
            </Item>
          ))}
        </SubContent>
      </Sub>
      <Separator />
      <Item disabled={at <= 0} onClick={() => props.onShift(-1)}>Subir</Item>
      <Item disabled={at === box.rows.length - 1} onClick={() => props.onShift(1)}>Bajar</Item>
      {others.length || elsewhere.length || box.rows.length > 1 ? (
        <Sub>
          <SubTrigger data-box-move-menu="">Mover al recuadro</SubTrigger>
          <SubContent className="max-h-72 max-w-80 overflow-y-auto">
            {box.rows.length > 1 ? (
              // Out of its box, to one of its own under it: what dragging it to a place of the lines does.
              <Item onClick={() => {
                const lines = arranged.lines;
                const at = lines.findIndex((line) => line.boxes.some((item) => item.id === box.id));
                const position = lines[at]?.position ?? "bottom";
                const before = lines[at + 1]?.position === position ? lines[at + 1].id : null;
                const drop: BoxDrop = { kind: "new", position, before, align: "start" };
                if (!withBoxRowSplit(layout, arranged, row.key, drop, false).box) return void toast.info("La tabla ya tiene el máximo de recuadros tuyos.");
                change((current) => withBoxRowSplit(current, arranged, row.key, drop, false).layout);
              }} data-box-row-split="">
                Un recuadro nuevo
              </Item>
            ) : null}
            {others.map((item) => (
              <Item key={item.id} onClick={() => change((layout) => withBoxRowMoved(layout, arranged, row.key, item.id, item.rows.length))}>
                <span className="truncate">{item.title || item.rows[0]?.label || "Recuadro vacío"}</span>
              </Item>
            ))}
            {elsewhere.map((group) => (
              <Fragment key={group.tableId}>
                <Separator />
                <span className="block px-2 py-1 text-xs text-muted-foreground">{group.title}</span>
                {group.boxes.map((target) => (
                  <Item key={target.id} onClick={() => {
                    const moved = transfer?.move({ fromTable: table.id, rowKey: row.key, toTable: group.tableId, toBox: target.id, ...(row.own ? {} : { calculated: true }) });
                    if (moved && !row.own) change((layout) => withBoxRowHidden(layout, row.key, true));
                  }} data-box-move-elsewhere={`${group.tableId}:${target.id}`}>
                    <span className="truncate">{target.label}</span>
                  </Item>
                ))}
              </Fragment>
            ))}
          </SubContent>
        </Sub>
      ) : null}
      <Separator />
      {row.typedOver ? <Item onClick={restoreSystem} data-box-restore-system="">Volver a la cifra del sistema</Item> : null}
      <Item onClick={props.onHide}>{props.hidden ? "Mostrar en el dictamen" : "Ocultar en el dictamen"}</Item>
      <Item onClick={props.onRemove}>Quitar el renglón</Item>
    </>
  );
}

/** The figure of a row: the calculation's, in gray, the field of its capture, or the appraiser's. */
function RowValue({ row, name, shaded }: { row: BoxRowView; name: string; shaded: boolean }) {
  const { table, captured, readOnly } = useBoxes();
  const presentation = useNumberPresentation();
  const results = useMemo(() => evaluateTableFormulas(table), [table]);
  const address: CaptureAddress = row.at ? { table: table.id, row: row.at.row, column: row.at.value } : { table: table.id, box: row.key };
  const declared = useCaptureDeclared(address);
  // Over a shade the figure takes its letter, not the gray of a calculated cell; the fields of the capture keep their white.
  const tone = cn("[&_input]:text-right [&_input]:text-foreground", shaded && "[&_span]:bg-transparent! [&_button]:text-current");
  if (captured && declared) return <CaptureSlotTarget address={address} className={cn("flex items-center justify-end font-[inherit]", tone)} />;
  const text = boxRowText(table, row, results, presentation);
  if (row.own) return <OwnValue row={row} name={name} text={text} readOnly={readOnly} />;
  return <CalculatedBoxFigure row={row} table={table.id} rowKey={row.key} name={name} text={text} shaded={shaded} />;
}

const TYPE_OVER_BOX_HINT = "Puedes escribir encima tu cifra; vacía el campo para volver a la del sistema.";
const TYPED_OVER_BOX_HINT = "Escrita por ti sobre la cifra del sistema: se imprime la tuya y la leen las fórmulas. Vacía el campo, o «Volver a la cifra del sistema» en su menú, para regresar a la del sistema.";

/** The figure of the calculation back in a row written over: in the box, or in the cell of the closing table it shows. */
function useRestoreSystemFigure(row: BoxRowView) {
  const { table, change, writeCell } = useBoxes();
  return () => {
    if (!row.at) return change((layout) => withBoxRowTyped(layout, row.key, null));
    const system = systemCellOf(table, row.at.row, row.at.value);
    if (system) writeCell?.(row.at.row, row.at.value, system);
  };
}

/**
 * A figure the calculation writes in a box (video 9.17, 00:00: «todo
 * editable»): entered, its formula is read in the bar, as a calculated
 * cell's; written over, the appraiser's prints and is read in its place,
 * marked, and emptied it is the system's again. The calculation warns, it never locks.
 */
function CalculatedBoxFigure({ row, table, rowKey, name, text, shaded }: { row: BoxRowView; table: string; rowKey: string; name: string; text: string; shaded: boolean }) {
  const { readOnly, change, writeCell } = useBoxes();
  const managed = useCaptureColumnsOf(table);
  const formula = managed?.boxFormula?.(rowKey) ?? null;
  const { begin, end } = useFormulaEditing();
  const fieldKey = `recuadro-calculado:${table}:${rowKey}`;
  const [draft, setDraft] = useState<string | null>(null);
  const restore = useRestoreSystemFigure(row);
  const typedOver = row.typedOver === true;
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft.trim() === text.trim()) return;
    if (!draft.trim()) {
      if (typedOver) restore();
      return;
    }
    if (row.at) writeCell?.(row.at.row, row.at.value, { kind: "value", value: draft.trim(), typedOver: true });
    else change((layout) => withBoxRowTyped(layout, row.key, draft));
  };
  const writable = !readOnly && (!row.at || Boolean(writeCell));
  return (
    // As wide as its figure, and a long one («Cifra en letras») in lines, as it read before it could be written over.
    <textarea
      rows={1}
      className={cn(
        "field-sizing-content min-w-16 max-w-64 resize-none rounded-sm bg-transparent px-1.5 py-0.5 text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        typedOver ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" : !shaded && "bg-muted/70",
      )}
      value={draft ?? text}
      readOnly={!writable}
      aria-label={name || COMPUTED_FIGURE_TITLE}
      title={typedOver ? TYPED_OVER_BOX_HINT : `${formula ?? CALCULATED_CELL_HINT} ${writable ? TYPE_OVER_BOX_HINT : ""}`.trim()}
      autoComplete="off"
      data-box-formula={formula ?? undefined}
      data-box-calculated-figure={rowKey}
      data-typed-over={typedOver ? "" : undefined}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === "Escape") {
          setDraft(null);
          event.currentTarget.blur();
        }
      }}
      onFocus={formula ? (event) => {
        const field = event.currentTarget;
        begin({ fieldKey, label: name || COMPUTED_FIGURE_TITLE, readOnly: { text: formula, note: "La calcula el sistema con los datos de las tablas de este enfoque. Escribe encima para poner tu cifra." } }, {
          insert: () => undefined, edit: () => undefined, setText: () => undefined, apply: () => undefined, cancel: () => undefined, clear: () => undefined, input: () => field,
        });
      } : undefined}
      onBlur={(event) => {
        commit();
        if (formula && !(event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest("[data-formula-bar]"))) end(fieldKey);
      }}
    />
  );
}

/** The field of a row's own figure, among the ones that write formulas. */
const ownFieldKey = (tableId: string, rowKey: string) => `recuadro:${tableId}:${rowKey}`;

/** A figure of the appraiser's: a text, a formula or a link, written as in any cell. */
function OwnValue({ row, name, text, readOnly }: { row: BoxRowView; name: string; text: string; readOnly: boolean }) {
  const { table, change, writeCell, fresh, setFresh } = useBoxes();
  const { index } = useFormulaEditing();
  const fieldKey = ownFieldKey(table.id, row.key);
  const stored = row.cell?.kind === "formula" ? `=${formulaToText(row.cell.formula, { index, table })}` : null;
  const written = row.cell?.kind === "formula" ? "" : row.value;
  const unread = !stored && isFormulaText(written);
  const set = (patch: { value: string; cell?: TableCellV2 }) => {
    if (row.at) writeCell?.(row.at.row, row.at.value, patch.cell ?? { kind: "value", value: patch.value });
    else change((layout) => withOwnBoxRowChange(layout, row.key, { value: patch.value, cell: patch.cell }));
  };
  const [draft, setDraft] = useState<string | null>(null);
  const { inputRef, draftText, writingFormula, change: changeText, onMouseDown, onFocus, onBlur, onKeyDown, start } = useFormulaField({
    fieldKey,
    homeTableId: table.id,
    storedFormulaText: () => stored ?? (unread ? written : null),
    onCommit: (next) => {
      setDraft(null);
      if (!isFormulaText(next)) {
        set({ value: next });
        return;
      }
      const compiled = compileFormula(next, { index, table });
      if (compiled.ok) {
        set({ value: "", cell: { kind: "formula", formula: compiled.formula, ...(row.cell?.format ? { format: row.cell.format } : {}) } });
        return;
      }
      toast.error("La fórmula no se aplicó", { description: compiled.message, duration: 12_000 });
      set({ value: next });
    },
  });
  const startsFormula = fresh?.key === row.key && fresh.formula;
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  useEffect(() => {
    if (!startsFormula) return;
    startRef.current();
    setFresh(null);
  }, [startsFormula, setFresh]);
  const owns = draftText !== null;
  const commit = () => {
    if (draft !== null && draft !== written) set({ value: draft });
    setDraft(null);
  };
  // A written figure shows as it prints (its rounding, unit, «En letra», video 9.15, 05:41) and as typed while it is written.
  const [focused, setFocused] = useState(false);
  const shown = draftText ?? draft ?? (stored || !focused ? text : written);
  return (
    <span className="relative min-w-0">
      <input
        ref={inputRef}
        autoComplete="off"
        aria-label={`Valor de ${name}`}
        title={unread ? unreadFormulaReason(written, { index, table }) ?? undefined : stored ?? undefined}
        disabled={readOnly}
        placeholder="Valor o =fórmula"
        className={cn(
          "field-sizing-content h-6 max-w-56 min-w-20 rounded-sm border border-input bg-background px-1 text-right text-sm text-foreground tabular-nums outline-none focus:border-ring focus:ring-2 focus:ring-ring/30",
          (stored || writingFormula) && "font-mono text-blue-700",
          unread && !owns && "text-destructive",
        )}
        value={shown}
        onMouseDown={onMouseDown}
        onFocus={(event) => {
          setFocused(true);
          onFocus(event);
        }}
        onChange={(event) => {
          if (!changeText(event.target.value)) setDraft(event.target.value);
        }}
        onBlur={(event) => {
          setFocused(false);
          if (owns) onBlur(event);
          else commit();
        }}
        onKeyDown={(event) => {
          if (owns) {
            onKeyDown(event);
            return;
          }
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(null);
            event.currentTarget.value = written;
          }
        }}
        data-box-own-value={row.key}
      />
    </span>
  );
}

/** A text that takes the lines it needs, written in place: Enter or leaving it keeps it, Escape does not. */
function TextField(props: {
  ariaLabel: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  autoFocus?: boolean;
  onFocused?: () => void;
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const { autoFocus, onFocused } = props;
  const focusedRef = useRef(onFocused);
  useEffect(() => {
    focusedRef.current = onFocused;
  });
  useEffect(() => {
    if (!autoFocus) return;
    ref.current?.focus();
    focusedRef.current?.();
  }, [autoFocus]);
  return (
    <textarea
      ref={ref}
      rows={1}
      autoComplete="off"
      aria-label={props.ariaLabel}
      aria-invalid={draft !== null && titleRefusal(draft) ? true : undefined}
      title={(draft !== null && titleRefusal(draft)) || undefined}
      disabled={props.disabled}
      placeholder={props.placeholder}
      className={cn(
        "field-sizing-content min-h-6 w-full min-w-0 resize-none rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-sm leading-5 text-current outline-none [font-style:inherit] [font-weight:inherit] [text-decoration:inherit]",
        "placeholder:font-normal placeholder:text-muted-foreground/60 hover:border-input focus:border-ring focus:bg-background focus:text-foreground focus:ring-2 focus:ring-ring/30 disabled:cursor-default disabled:hover:border-transparent",
        props.className,
      )}
      value={draft ?? props.value}
      onFocus={() => setDraft(props.value)}
      onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))}
      onBlur={() => {
        // The name of a box of values never values intangibles (15 Dec 2026): it goes back to what it was, and says why.
        const reason = !cancelled.current && draft !== null && draft !== props.value ? titleRefusal(draft) : null;
        if (reason) toast.error(reason);
        else if (!cancelled.current && draft !== null && draft !== props.value) props.onCommit(draft);
        cancelled.current = false;
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === "Escape") {
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}
