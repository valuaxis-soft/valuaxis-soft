"use client";

import { DndContext, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { GripVertical, Undo2 } from "lucide-react";
import { useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { CapturePages } from "@/features/valuations/calculation/capture-display";
import type { Apartado, Block, BlockFlowV2, TableContent } from "@/features/valuations/model";
import { resolveBlockFlowV2 } from "@/features/valuations/services/block-flow";
import { apartadoRowSides, placeApartado, type ApartadoSide } from "@/features/valuations/services/generated-apartado-flow";
import { cn } from "@/lib/utils";
import { useCaptureStore } from "./capture-host";
import { editorCanScroll } from "./editor-dnd-autoscroll";
import { SubblockHandleContext } from "./subblock-handle-context";

type Zone = { side: ApartadoSide; className: string; mark: string };

const SIDES: Zone[] = [
  { side: "before", className: "inset-x-0 top-0 h-1/4", mark: "border-t-4" },
  { side: "after", className: "inset-x-0 bottom-0 h-1/4", mark: "border-b-4" },
  { side: "left", className: "left-0 top-1/4 h-1/2 w-1/2", mark: "border-l-4" },
  { side: "right", className: "right-0 top-1/4 h-1/2 w-1/2", mark: "border-r-4" },
];

/**
 * A subbloque with another column beside it: the edge of its row over and
 * under it, and over and under it in its own column (video 9.7: two short
 * ones beside a long one).
 */
const SIDES_IN_COLUMNS: Zone[] = [
  { side: "before", className: "inset-x-0 top-0 h-[10%]", mark: "border-t-4" },
  { side: "above", className: "inset-x-0 top-[10%] h-[15%]", mark: "border-t-4 border-dashed" },
  { side: "below", className: "inset-x-0 bottom-[10%] h-[15%]", mark: "border-b-4 border-dashed" },
  { side: "after", className: "inset-x-0 bottom-0 h-[10%]", mark: "border-b-4" },
  { side: "left", className: "left-0 top-1/4 h-1/2 w-1/2", mark: "border-l-4" },
  { side: "right", className: "right-0 top-1/4 h-1/2 w-1/2", mark: "border-r-4" },
];

const zoneId = (apartadoId: string, side: ApartadoSide) => `subbloque::${side}::${apartadoId}`;

/**
 * The subbloques of a block the calculation writes, dragged by their handle
 * above, below or beside another (services/generated-apartado-flow.ts). The
 * handle of a table alone in its subbloque drags the subbloque too: that is
 * the one the appraiser reached for (video 8.16, 25:56).
 */
export function GeneratedApartadoFlow(props: {
  block: Block;
  shown: Apartado[];
  disabled: boolean;
  onFlowChange: (flow: BlockFlowV2) => void;
  render: (apartado: Apartado, index: number) => ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const byId = new Map(props.shown.map((apartado) => [apartado.id.toLowerCase(), apartado]));
  const rows = apartadoRowSides(props.block)
    .map((row) => row.map((side) => side.flatMap((id) => byId.get(id.toLowerCase()) ?? [])).filter((side) => side.length > 0))
    .filter((row) => row.length > 0);
  const order = rows.flat(2);
  const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    setActive(null);
    if (!over) return;
    const [, side, targetId] = String(over.id).split("::");
    const flow = resolveBlockFlowV2(props.block);
    if (!flow) return;
    const next = placeApartado(flow, String(dragged.id), targetId, side as ApartadoSide);
    if (next === flow) {
      if (String(dragged.id) !== targetId) toast.info("Un renglón lleva hasta dos columnas, y cada columna hasta tres subbloques: suéltalo arriba o abajo.");
      return;
    }
    props.onFlowChange(next);
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      autoScroll={{ canScroll: editorCanScroll }}
      onDragStart={(event) => setActive(String(event.active.id))}
      onDragCancel={() => setActive(null)}
      onDragEnd={onDragEnd}
    >
      {rows.map((row) => (
        <div
          key={row.flat().map((apartado) => apartado.id).join("|")}
          className={cn("grid min-w-0 gap-4", row.length > 1 && "grid-cols-2 items-start")}
          data-generated-apartado-row={row.length}
        >
          {row.map((side) => (
            <div className="flex min-w-0 flex-col gap-4" key={side[0].id} data-apartado-stack={side.length}>
              {side.map((apartado) => (
                <DraggableApartado key={apartado.id} apartado={apartado} zones={row.length > 1 ? SIDES_IN_COLUMNS : SIDES} disabled={props.disabled || props.shown.length < 2} dragging={active}>
                  {props.render(apartado, order.indexOf(apartado))}
                </DraggableApartado>
              ))}
            </div>
          ))}
        </div>
      ))}
    </DndContext>
  );
}

function DraggableApartado(props: { apartado: Apartado; zones: Zone[]; disabled: boolean; dragging: string | null; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: props.apartado.id, disabled: props.disabled });
  return (
    <div ref={setNodeRef} className={cn("relative min-w-0", isDragging && "opacity-50")}>
      <SubblockHandleContext.Provider value={props.disabled ? null : { attributes, listeners, aloneWith: props.apartado.tables.length === 1 ? props.apartado.tables[0].id : null }}>
        {props.children}
      </SubblockHandleContext.Provider>
      {props.dragging && !isDragging ? props.zones.map((zone) => <DropZone key={zone.side} apartadoId={props.apartado.id} {...zone} />) : null}
    </div>
  );
}

function DropZone(props: { apartadoId: string; side: ApartadoSide; className: string; mark: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: zoneId(props.apartadoId, props.side) });
  return (
    <div
      ref={setNodeRef}
      className={cn("absolute z-40 rounded-md border-primary", props.className, isOver && cn("bg-primary/15", props.mark))}
      data-apartado-drop={props.side}
    />
  );
}

/** A subbloque with its handle at its left, as any subbloque's (sortable-apartado.tsx). */
export function GeneratedApartadoFrame({ title, children }: { title: string; children: ReactNode }) {
  const handle = useContext(SubblockHandleContext);
  return (
    <div className="flex min-w-0 items-start gap-1">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="mt-4 shrink-0 cursor-grab touch-none active:cursor-grabbing"
        aria-label={`Mover el subbloque ${title}`.trim()}
        title="Arrastra para mover el subbloque arriba, abajo o al lado de otro"
        disabled={!handle}
        data-generated-apartado-grip=""
        {...handle?.attributes}
        {...handle?.listeners}
      >
        <GripVertical />
      </Button>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const NO_SUBSCRIPTION = () => () => undefined;

/** The names of what the appraiser deleted that is not in the block: the calculation's, as its capture writes them now. */
function useWrittenApartados(blockId: string): Apartado[] {
  const store = useCaptureStore();
  const read = () => store?.pages() ?? null;
  const pages = useSyncExternalStore<CapturePages | null>(store?.subscribe ?? NO_SUBSCRIPTION, read, () => null);
  return pages?.blocks.find((block) => block.id.toLowerCase() === blockId.toLowerCase())?.apartados ?? [];
}

function RestoreButton({ kind, title, onClick }: { kind: "subbloque" | "tabla"; title: string; onClick: () => void }) {
  return (
    <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-xs" title={`Volver a poner ${kind === "tabla" ? "la tabla" : "el subbloque"} en el dictamen`} data-restore-removed={kind} onClick={onClick}>
      <Undo2 data-icon="inline-start" /> {title || (kind === "tabla" ? "Tabla" : "Subbloque")}
    </Button>
  );
}

/** The subbloques the appraiser deleted from the block, to put back (video 8.16, 22:15: «¿cómo lo vuelvo a…?»). */
export function RemovedApartados(props: { block: Block; onRestore: (apartadoId: string) => void }) {
  const written = useWrittenApartados(props.block.id);
  const removed = props.block.removedApartados ?? [];
  if (!removed.length) return null;
  const find = (list: Apartado[], id: string) => list.find((apartado) => apartado.id.toLowerCase() === id.toLowerCase());
  const gone = removed.flatMap((id) => {
    const saved = find(props.block.apartados, id);
    const live = find(written, id);
    return saved || live ? [{ id, title: saved?.title ?? props.block.ownTitles?.[id.toLowerCase()]?.title ?? live?.title ?? "" }] : [];
  });
  if (!gone.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" data-removed-apartados="">
      Subbloques eliminados:
      {gone.map((item) => <RestoreButton key={item.id} kind="subbloque" title={item.title} onClick={() => props.onRestore(item.id)} />)}
    </p>
  );
}

/** The tables the appraiser deleted from a block or a subbloque, to put back. */
export function RemovedTables(props: { removed: readonly string[] | undefined; tables: TableContent[]; onRestore: (tableId: string) => void }) {
  const ids = new Set((props.removed ?? []).map((id) => id.toLowerCase()));
  const gone = props.tables.filter((table) => ids.has(table.id.toLowerCase()));
  if (!gone.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" data-removed-tables="">
      Tablas eliminadas:
      {gone.map((table) => <RestoreButton key={table.id} kind="tabla" title={table.title} onClick={() => props.onRestore(table.id)} />)}
    </p>
  );
}
