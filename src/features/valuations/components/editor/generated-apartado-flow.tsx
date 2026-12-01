"use client";

import { DndContext, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { GripVertical, Undo2 } from "lucide-react";
import { useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { CapturePages } from "@/features/valuations/calculation/capture-display";
import type { Apartado, Block, BlockFlowV2 } from "@/features/valuations/model";
import { resolveBlockFlowV2 } from "@/features/valuations/services/block-flow";
import { apartadoRows, placeApartado, type ApartadoSide } from "@/features/valuations/services/generated-apartado-flow";
import { cn } from "@/lib/utils";
import { useCaptureStore } from "./capture-host";
import { editorCanScroll } from "./editor-dnd-autoscroll";
import { SubblockHandleContext } from "./subblock-handle-context";

const SIDES: Array<{ side: ApartadoSide; className: string; mark: string }> = [
  { side: "before", className: "inset-x-0 top-0 h-1/4", mark: "border-t-4" },
  { side: "after", className: "inset-x-0 bottom-0 h-1/4", mark: "border-b-4" },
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
  const rows = apartadoRows(props.block)
    .map((row) => row.flatMap((id) => byId.get(id.toLowerCase()) ?? []))
    .filter((row) => row.length > 0);
  const order = rows.flat();
  const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    setActive(null);
    if (!over) return;
    const [, side, targetId] = String(over.id).split("::");
    const flow = resolveBlockFlowV2(props.block);
    if (!flow) return;
    const next = placeApartado(flow, String(dragged.id), targetId, side as ApartadoSide);
    if (next === flow) {
      if (String(dragged.id) !== targetId) toast.info("Un renglón lleva hasta dos subbloques: suéltalo arriba o abajo.");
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
          key={row.map((apartado) => apartado.id).join("|")}
          className={cn("grid min-w-0 gap-4", row.length > 1 && "grid-cols-2 items-start")}
          data-generated-apartado-row={row.length}
        >
          {row.map((apartado) => (
            <DraggableApartado key={apartado.id} apartado={apartado} disabled={props.disabled || props.shown.length < 2} dragging={active}>
              {props.render(apartado, order.indexOf(apartado))}
            </DraggableApartado>
          ))}
        </div>
      ))}
    </DndContext>
  );
}

function DraggableApartado(props: { apartado: Apartado; disabled: boolean; dragging: string | null; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: props.apartado.id, disabled: props.disabled });
  return (
    <div ref={setNodeRef} className={cn("relative min-w-0", isDragging && "opacity-50")}>
      <SubblockHandleContext.Provider value={props.disabled ? null : { attributes, listeners, aloneWith: props.apartado.tables.length === 1 ? props.apartado.tables[0].id : null }}>
        {props.children}
      </SubblockHandleContext.Provider>
      {props.dragging && !isDragging ? SIDES.map((zone) => <DropZone key={zone.side} apartadoId={props.apartado.id} {...zone} />) : null}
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

/** The handle of a subbloque, beside its title. */
export function GeneratedApartadoHandle({ title }: { title: string }) {
  const handle = useContext(SubblockHandleContext);
  // A table alone in its subbloque has the handle itself.
  if (!handle || handle.aloneWith) return null;
  return (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      className="cursor-grab touch-none text-muted-foreground"
      aria-label={`Mover el subbloque ${title}`.trim()}
      title="Arrastra para mover el subbloque arriba, abajo o al lado de otro"
      data-generated-apartado-grip=""
      {...handle.attributes}
      {...handle.listeners}
    >
      <GripVertical />
    </Button>
  );
}

const NO_SUBSCRIPTION = () => () => undefined;

/** The subbloques the appraiser deleted from the block, to put back (video 8.16, 22:15: «¿cómo lo vuelvo a…?»). */
export function RemovedApartados(props: { block: Block; onRestore: (patch: Pick<Block, "apartados" | "removedApartados">) => void }) {
  const store = useCaptureStore();
  const read = () => store?.pages() ?? null;
  const pages = useSyncExternalStore<CapturePages | null>(store?.subscribe ?? NO_SUBSCRIPTION, read, () => null);
  const removed = new Set((props.block.removedApartados ?? []).map((id) => id.toLowerCase()));
  if (!removed.size) return null;
  const written = pages?.blocks.find((block) => block.id.toLowerCase() === props.block.id.toLowerCase())?.apartados ?? [];
  const saved = props.block.apartados.filter((apartado) => removed.has(apartado.id.toLowerCase()));
  const savedIds = new Set(saved.map((apartado) => apartado.id.toLowerCase()));
  const gone = [...saved, ...written.filter((apartado) => removed.has(apartado.id.toLowerCase()) && !savedIds.has(apartado.id.toLowerCase()))];
  if (!gone.length) return null;
  const restore = (apartado: Apartado) => {
    if (savedIds.has(apartado.id.toLowerCase())) {
      // Kept since it was deleted: it comes back as it was.
      props.onRestore({
        apartados: props.block.apartados.map((item) => (item.id === apartado.id ? { ...item, enabled: true } : item)),
        removedApartados: (props.block.removedApartados ?? []).filter((id) => id.toLowerCase() !== apartado.id.toLowerCase()),
      });
      return;
    }
    const kept = new Map(props.block.apartados.map((item) => [item.id.toLowerCase(), item]));
    // Where the calculation writes it, among the ones the block has.
    const apartados = [...props.block.apartados];
    const index = written.indexOf(apartado);
    const before = written.slice(0, index).reverse().find((item) => kept.has(item.id.toLowerCase()));
    const at = before ? apartados.findIndex((item) => item.id.toLowerCase() === before.id.toLowerCase()) + 1 : 0;
    apartados.splice(at, 0, apartado);
    const removedApartados = (props.block.removedApartados ?? []).filter((id) => id.toLowerCase() !== apartado.id.toLowerCase());
    props.onRestore({ apartados, removedApartados });
  };
  return (
    <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" data-removed-apartados="">
      Subbloques eliminados:
      {gone.map((apartado) => (
        <Button key={apartado.id} type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-xs" title="Volver a agregar este subbloque" onClick={() => restore(apartado)}>
          <Undo2 data-icon="inline-start" /> {apartado.title}
        </Button>
      ))}
    </p>
  );
}
