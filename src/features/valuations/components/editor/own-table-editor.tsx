"use client";

import { Trash2 } from "lucide-react";
import { useMemo, type ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { withOwnTableBoxes } from "@/features/valuations/calculation/conclusion-boxes";
import type { TableContent } from "@/features/valuations/model";
import { ensureTableV2, type GeneratedTableLayout, type TableV2 } from "@/features/valuations/services/table";
import { ConclusionBoxLines, ConclusionBoxesScope } from "./conclusion-boxes-editor";
import { useConfirmDelete } from "./delete-confirm";
import { TableEditorItem, requestTableRemoval } from "./table-editor";
import { TablePageBreakControl } from "./table-format-control";
import { valueBoxesTitle } from "../workspace/model/content-factories";
import { TableNotesEditor } from "./table-notes-editor";

const asContent = (table: TableV2) => table as unknown as TableContent;

/**
 * A table of the appraiser's own with its boxes of concluded values, the same
 * ones the calculation's tables have (video 9.2, 08:55), or the boxes alone
 * («Agregar → Recuadro de valores»).
 */
export function OwnTableEditor(props: ComponentProps<typeof TableEditorItem>) {
  const { table, readOnly, onUpdate, onRemove } = props;
  const shown = useMemo(() => ensureTableV2(table), [table]);
  const confirmDelete = useConfirmDelete();
  const changeLayout = (change: (layout: GeneratedTableLayout) => GeneratedTableLayout) =>
    onUpdate(table.id, (current) => asContent(withOwnTableBoxes(ensureTableV2(current), change)));
  const only = shown.schema?.boxesOnly === true;

  if (only) {
    return (
      <section className="min-w-0" data-table-editor={table.id} data-boxes-only="">
        <ConclusionBoxesScope table={shown} readOnly={readOnly} onLayout={changeLayout}>
          <ConclusionBoxLines position="top" />
          <ConclusionBoxLines
            position="bottom"
            actions={readOnly ? null : (
              <>
              {/* «Iniciar en nueva página», as every table (video 10.6, 00:17). */}
              <TablePageBreakControl table={shown} readOnly={readOnly} size="icon-sm" onChange={(updater) => onUpdate(table.id, (current) => asContent(updater(ensureTableV2(current))))} />
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={`Quitar ${valueBoxesTitle(shown.title)}`}
                title="Quitar todo el elemento"
                data-remove-table={table.id}
                onClick={() => requestTableRemoval(confirmDelete, { id: table.id, title: valueBoxesTitle(shown.title) }, onRemove)}
              >
                <Trash2 />
              </Button>
              </>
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
            <ConclusionBoxLines position="bottom" />
          </>
        )}
      />
    </ConclusionBoxesScope>
  );
}
