"use client";

import type { Concept, Apartado, TableContent } from "../model";
import { findBoundaryDistanceColumnId, findBoundarySource, findBoundaryTable, getTerrenoElementKind } from "../sections/terreno";
import { resolveContentLayout } from "../services/content-layout";
import { formatNumericValue } from "@/features/valuations/services/concept-value-format";
import { type NumberPresentation } from "@/features/valuations/services/number-presentation";
import { useNumberPresentation } from "./number-presentation-context";
import { ensureTableV2, type TableCellV2, type TableV2 } from "../services/table";
import { DocumentApartadoTitle, type ApartadoHead } from "./document-block-renderer";
import { DocumentTable } from "./document-table";
import { CURRENT_PRINT_VERSION, printsWith } from "../services/print-version";
import { usePrintVersion } from "./print-version-context";

const EMPTY_VALUE = "No se proporcionó";

/* ------------------------------------------------------------------ */
/*  terrenoApartadoHead — the fixed format of "Medidas y colindancias" */
/* ------------------------------------------------------------------ */

/**
 * "Medidas y colindancias" prints its table of measures and the source of the
 * boundaries in a format of its own; whatever else the appraiser added to the
 * Apartado follows as its remaining content rows. Other Apartados print as usual.
 */
export function terrenoApartadoHead(element: Apartado, displayLabel: string, printVersion = CURRENT_PRINT_VERSION): ApartadoHead | null {
  if (getTerrenoElementKind(element) !== "boundaries") return null;
  const table = findBoundaryTable(element);
  const source = findBoundarySource(element);
  // Print rules, entry 7: the table of measures prints where the appraiser put it, beside another table too, with its
  // source under it, as the editor shows it (video 10.2, 15:21: «me aparecen una abajo de la otra y aparte con un orden diferente»).
  const inPlace = printsWith(printVersion, 7) && table !== undefined;
  const printed = new Set([inPlace ? "" : table ? `table:${table.id}` : "", source ? `concept:${source.id}` : ""]);
  const rows = resolveContentLayout(element).rows
    .map((row) => ({
      ...row,
      columns: row.columns
        .map((column) => ({ ...column, items: column.items.filter((item) => !printed.has(`${item.type}:${item.id}`)) }))
        .filter((column) => column.items.length > 0),
    }))
    .filter((row) => row.columns.length > 0);

  if (inPlace) {
    return {
      node: <DocumentApartadoTitle>{[displayLabel, element.title].filter(Boolean).join(" ")}</DocumentApartadoTitle>,
      rows,
      keepWithNext: true,
      tableNodes: new Map([[table.id, <BoundaryTableWithSource key={table.id} table={table} source={source} />]]),
    };
  }
  return {
    node: <BoundariesPreview label={displayLabel} title={element.title} table={table} source={source} />,
    rows,
  };
}

/** The table of measures and, under it, where the boundaries come from: in the table's place of its row. */
function BoundaryTableWithSource({ table, source }: { table: TableContent; source: Concept | undefined }) {
  return (
    <div data-boundary-table={table.id}>
      <BoundaryTable table={table} />
      <BoundarySource source={source} />
    </div>
  );
}

/** «Linderos y colindancias según: …», the concept's own title and value, edited under the table in the editor. */
function BoundarySource({ source }: { source: Concept | undefined }) {
  if (!source?.value.trim()) return null;
  return (
    <p className="mt-1.5 text-[9.5px] leading-tight text-slate-700">
      <strong>{source.label.trim().replace(/:\s*$/, "")}:</strong> {source.value}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/*  Terrain-specific presentational components                         */
/* ------------------------------------------------------------------ */

function BoundariesPreview({ label, title, table, source }: {
  label: string;
  title: string;
  table: TableContent | undefined;
  source: Concept | undefined;
}) {
  return (
    <section>
      {/* Titled like every other apartado: same size, color, rule and left edge. */}
      <DocumentApartadoTitle>{[label, title].filter(Boolean).join(" ")}</DocumentApartadoTitle>
      {table && table.enabled !== false ? <BoundaryTable table={table} /> : null}
      <BoundarySource source={source} />
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Shared sub-components                                              */
/* ------------------------------------------------------------------ */

/**
 * The table of measures, printed as the other tables of the dictamen: its
 * distances with their unit, in whichever column "Distancia" was moved to.
 * What was not written prints blank, as in every other table (print rules,
 * entry 10; Álvaro, 15 dic 2026: «En blanco, como las demás»); a dictamen
 * concluded before keeps "No se proporcionó".
 */
function BoundaryTable({ table }: { table: TableContent }) {
  const presentation = useNumberPresentation();
  const empty = printsWith(usePrintVersion(), 10) ? "" : EMPTY_VALUE;
  const t2 = ensureTableV2(table);
  const distanceColumnId = findBoundaryDistanceColumnId(table);
  const printed: TableV2 = {
    ...t2,
    schema: { ...t2.schema, zones: t2.schema?.zones ?? [], hideCaption: true },
    rows: t2.rows.map((row, rowIndex) => ({
      ...row,
      cells: Object.fromEntries(t2.columns.map((column): [string, TableCellV2] => {
        const cell = row.cells[column.id];
        const value = cell?.kind === "value" ? cell.value : "";
        const shown = column.id === distanceColumnId
          ? formatDistance(value, table.boundaryDistanceFormats?.[rowIndex], presentation, empty)
          : value.trim() || empty;
        return [column.id, { kind: "value", value: shown }];
      })),
    })),
  };

  return (
    <div className="mt-1.5">
      <DocumentTable table={printed as unknown as TableContent} variant="report" />
    </div>
  );
}
/* ------------------------------------------------------------------ */
/*  Utilities                                                          */
/* ------------------------------------------------------------------ */

function formatDistance(
  value: string | undefined,
  format: Pick<Concept, "valueFormat" | "customUnit"> = { valueFormat: "m" },
  presentation?: NumberPresentation,
  empty = EMPTY_VALUE,
) {
  const distance = value?.trim();
  return distance ? formatNumericValue(distance, format, presentation) : empty;
}
