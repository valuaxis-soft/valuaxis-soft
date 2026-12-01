"use client";

import { SquareCheckBig, Trash2 } from "lucide-react";
import { useMemo, type ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { arrangeBoxes, withOwnBox, withOwnTableBoxes } from "@/features/valuations/calculation/conclusion-boxes";
import type { TableContent } from "@/features/valuations/model";
import { ensureTableV2, type GeneratedTableLayout, type TableV2 } from "@/features/valuations/services/table";
import { ConclusionBoxLines, ConclusionBoxesScope } from "./conclusion-boxes-editor";
import { useConfirmDelete } from "./delete-confirm";
import { TableEditorItem, requestTableRemoval } from "./table-editor";
import { TableNotesEditor } from "./table-notes-editor";

const asContent = (table: TableV2) => table as unknown as TableContent;

/**
 * A table of the appraiser's own with its boxes of concluded values, the same
 * ones the calculation's tables have (video 9.2, 08:55), or the boxes alone
 * («Agregar → Recuadro de conclusión»).
 */
export function OwnTableEditor(props: ComponentProps<typeof TableEditorItem>) {
  const { table, readOnly, onUpdate, onRemove } = props;
  const shown = useMemo(() => ensureTableV2(table), [table]);
  const confirmDelete = useConfirmDelete();
  const changeLayout = (change: (layout: GeneratedTableLayout) => GeneratedTableLayout) =>
    onUpdate(table.id, (current) => asContent(withOwnTableBoxes(ensureTableV2(current), change)));
  const arranged = arrangeBoxes(shown);
  const hasBoxes = arranged.lines.length + arranged.removedBoxes.length + arranged.removedRows.length > 0;
  const only = shown.schema?.boxesOnly === true;

  if (only) {
    return (
      <section className="min-w-0" data-table-editor={table.id} data-boxes-only="">
        <ConclusionBoxesScope table={shown} readOnly={readOnly} onLayout={changeLayout}>
          <ConclusionBoxLines position="top" />
          <ConclusionBoxLines
            position="bottom"
            onlyBoxes
            actions={readOnly ? null : (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={`Quitar ${shown.title}`}
                title="Quitar todo el elemento"
                data-remove-table={table.id}
                onClick={() => requestTableRemoval(confirmDelete, { id: table.id, title: shown.title }, onRemove)}
              >
                <Trash2 />
              </Button>
            )}
          />
        </ConclusionBoxesScope>
        <TableNotesEditor
          notes={shown.schema?.notes ?? []}
          readOnly={readOnly}
          onChange={(notes) => onUpdate(table.id, (current) => {
            const v2 = ensureTableV2(current);
            return asContent({ ...v2, schema: { ...(v2.schema ?? { zones: [] }), notes } });
          })}
        />
      </section>
    );
  }
  return (
    <ConclusionBoxesScope table={shown} readOnly={readOnly} onLayout={changeLayout}>
      <ConclusionBoxLines position="top" />
      <TableEditorItem
        {...props}
        footer={(
          <>
            {props.footer}
            {hasBoxes ? <ConclusionBoxLines position="bottom" /> : readOnly ? null : (
              // A table without boxes only offers them: no frame of its own in every table of the document.
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="mt-1 h-6 w-fit px-1.5 text-xs text-muted-foreground"
                onClick={() => changeLayout((layout) => withOwnBox(layout).layout)}
                data-add-conclusion-box=""
              >
                <SquareCheckBig data-icon="inline-start" /> Agregar recuadro de conclusión
              </Button>
            )}
          </>
        )}
      />
    </ConclusionBoxesScope>
  );
}
