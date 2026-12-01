"use client";

import { toast } from "sonner";

import { isOwnTable, tableRowsOf, withTableRows } from "@/features/valuations/calculation/generated-block-layout";
import type { Block, ContentLayout, TableContent } from "@/features/valuations/model";
import { resolveContentLayout } from "@/features/valuations/services/content-layout";
import { ensureTableV2 } from "@/features/valuations/services/table";
import { isGeneratedOut } from "@/features/valuations/calculation/generated-visibility";
import { EditorTable } from "./construction-capture-table";
import { EditableContentLayout } from "./editable-content-layout-v2";
import { GeneratedTableEditor } from "./generated-table-editor";

export const PENDING_TABLE_NOTICE = {
  title: "Esta tabla todavía no está en el dictamen.",
  description: "Captura sus datos: en cuanto el cálculo tenga resultado podrás darle formato, renombrar sus encabezados y agregarle columnas.",
};

/**
 * The tables of a block the calculation writes, laid out as they print and
 * arranged as the tables of any block (video 8.10, 25:40: «aquí yo puedo
 * arrastrar… acá me las hicieron diferentes»): each one is dragged by its
 * handle to another row, or beside another table (two or three in a row),
 * with the same drop places as the editor's. A table of the appraiser's own
 * («Agregar → Tabla») is edited and deleted as in any block.
 */
export function GeneratedBlockTables(props: {
  block: Block;
  /** Its tables are where its calculation is captured. */
  capture: boolean;
  /** The dictamen does not have the block yet: its tables are captured, not formatted. */
  pending: boolean;
  /** The valuation is read only. */
  readOnly: boolean;
  onLayoutChange: (layout: ContentLayout) => void;
  onUpdateTable: (tableId: string, updater: (table: TableContent) => TableContent) => void;
  onAddTableColumn: (tableId: string) => void;
  onAddTableRow: (tableId: string) => void;
  /** Deletes a table of the appraiser's own. */
  onRemoveTable: (tableId: string) => void;
  /** Hides a table of the calculation in the dictamen, or deletes it from it (generated-visibility.ts). */
  onTableOut: (table: TableContent, state: "hidden" | "removed", out: boolean) => void;
}) {
  const { block, pending } = props;
  const all = block.tables.filter((table) => !ensureTableV2(table).schema?.plain);
  const tables = all.filter((table) => !isGeneratedOut(block, "table", "removed", table.id));
  if (!tables.length) return null;
  const ids = new Set(all.map((table) => table.id));
  const layout = resolveContentLayout(block);
  const goneIds = new Set(all.filter((table) => !tables.includes(table)).map((table) => table.id.toLowerCase()));
  const tableLayout = withoutTables(tableRowsOf(layout, ids), goneIds);
  const arranging = !props.readOnly && !pending && tables.length > 1;
  const renderTable = (table: TableContent) => (isOwnTable(table) ? (
    <EditorTable
      table={table}
      readOnly={props.readOnly}
      onAddColumn={props.onAddTableColumn}
      onAddRow={props.onAddTableRow}
      onRemove={props.onRemoveTable}
      onUpdate={props.onUpdateTable}
    />
  ) : (
    <GeneratedTableEditor
      table={table}
      readOnly={props.readOnly}
      capture={props.capture}
      onHiddenChange={(hidden) => props.onTableOut(table, "hidden", hidden)}
      onRemove={() => props.onTableOut(table, "removed", true)}
      onUpdate={(updater) => {
        if (pending) {
          toast.info(PENDING_TABLE_NOTICE.title, { id: "capture-pending-table", description: PENDING_TABLE_NOTICE.description });
          return;
        }
        props.onUpdateTable(table.id, updater);
      }}
    />
  ));

  return (
    <div className="grid gap-4" data-generated-block-tables="">
      <EditableContentLayout
        container={{ concepts: [], images: [], tables, contentLayout: tableLayout }}
        allConcepts={[]}
        allContainers={[]}
        conceptCallbacks={NO_CONCEPTS}
        imageCallbacks={NO_IMAGES}
        tableCallbacks={{
          onAddColumn: props.onAddTableColumn,
          onAddRow: props.onAddTableRow,
          onRemove: props.onRemoveTable,
          onUpdate: props.onUpdateTable,
        }}
        readOnly={props.readOnly}
        containerRef={{ kind: "block", blockId: block.id }}
        renderTable={renderTable}
        onContentLayoutChange={arranging ? (next) => {
          // The deleted ones keep a place, to come back to.
          const gone = all.filter((table) => goneIds.has(table.id.toLowerCase()))
            .map((table) => ({ id: `r-table-${table.id}`, columns: [{ id: `c-table-${table.id}`, items: [{ type: "table" as const, id: table.id }] }] }));
          const merged = withTableRows(layout, { version: 2, rows: [...next.rows, ...gone] }, ids);
          if (JSON.stringify(merged) !== JSON.stringify(layout)) props.onLayoutChange(merged);
        } : undefined}
      />
    </div>
  );
}

/** The rows without some tables; a row left empty goes. */
function withoutTables(layout: ContentLayout, gone: ReadonlySet<string>): ContentLayout {
  if (!gone.size) return layout;
  return {
    version: 2,
    rows: layout.rows
      .map((row) => ({ ...row, columns: row.columns.map((column) => ({ ...column, items: column.items.filter((item) => !gone.has(item.id.toLowerCase())) })).filter((column) => column.items.length > 0) }))
      .filter((row) => row.columns.length > 0),
  };
}

const NO_CONCEPTS = { onRemove: () => undefined, onUpdate: () => undefined };
const NO_IMAGES = { onRemove: () => undefined, onUpdate: () => undefined };
