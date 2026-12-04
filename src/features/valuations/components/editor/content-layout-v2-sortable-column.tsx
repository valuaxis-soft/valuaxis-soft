"use client";

import { useContext } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { ContentDragHandle } from "./content-layout-drag-handle";
import { buildContentColumnDndId, type ContentContainerRef } from "./content-dnd-ids";
import { ContentItemSelectionCheckbox, useConceptSelection } from "./concept-selection";
import { SubblockHandleContext } from "./subblock-handle-context";

/* ------------------------------------------------------------------ */
/*  Sortable column wrapper                                            */
/* ------------------------------------------------------------------ */

/**
 * Wraps a V2 column with sortable behavior.
 *
 * Uses a container-scoped DnD ID to ensure uniqueness across all
 * containers sharing a single DndContext (Block + Apartados).
 *
 * Registers sortable with:
 *   id: scoped DnD ID (e.g., content::block::blockId::c-0-0)
 *   data: { kind, container, columnId, itemType, itemId }
 *
 * Domain operations use data.current.columnId (domain column ID)
 * and data.current.itemId (business UUID).
 */
export function V2SortableColumn({
  columnId,
  containerRef,
  itemType,
  itemId,
  disabled,
  data,
  children,
}: {
  columnId: string;
  containerRef?: ContentContainerRef;
  /** Business item type — required for cross-container transfer. */
  itemType?: "concept" | "image" | "table";
  /** Business item UUID — required for cross-container transfer. */
  itemId?: string;
  disabled: boolean;
  /** Optional additional semantic metadata. */
  data?: Record<string, unknown>;
  children: React.ReactNode;
}) {
  const dndId = containerRef
    ? buildContentColumnDndId(containerRef, columnId)
    : columnId;

  // A table alone in a subbloque the calculation writes: its handle moves the subbloque.
  const subblock = useContext(SubblockHandleContext);
  const outer = subblock && itemType === "table" && itemId === subblock.aloneWith ? subblock : null;
  // A chosen concept takes the rest of the selection along (video 5.6, 4:13).
  const selection = useConceptSelection();
  const groupIds = itemType === "concept" && itemId && selection?.selected.has(itemId) && selection.selected.size > 1
    ? [...selection.selected]
    : undefined;

  const sortableData = containerRef
    ? {
        kind: "content-column" as const,
        container: containerRef,
        columnId,
        itemType,
        itemId,
        groupIds,
        ...data,
      }
    : data;

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: dndId, disabled, data: sortableData });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "relative min-w-0",
        isDragging && "z-50",
      )}
    >
      <div className="flex items-start gap-1">
        <ContentDragHandle
          disabled={outer ? false : disabled}
          attributes={outer ? outer.attributes : attributes}
          listeners={outer ? outer.listeners : listeners}
        />
        {/* While selecting, an image or a table is chosen with the concepts (video 9.9, 01:31). */}
        {(itemType === "image" || itemType === "table") && itemId ? <ContentItemSelectionCheckbox type={itemType} id={itemId} /> : null}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
