/**
 * «Quitar huecos por columna» (videos 9.7, 13:59 and 9.8, 01:44, 09:15 and
 * 10:25): in the appraiser's Excel each column of concepts runs on its own,
 * so a concept of two lines in one column does not leave a blank line in the
 * other, and «Espacio antes» moves only its column. With the option on, the
 * rows of concepts of a block or subbloque that follow one another with the
 * same number of columns print as one group: each column that flows stacks
 * its concepts, the others keep them row by row.
 *
 * Pure: no React. The printed document renders the groups it gives.
 */
import type { ContentLayoutItemRef, ContentLayoutRowV2 } from "../model";
import { flowingColumns, type ColumnGaps } from "./concept-presentation";

/**
 * Rows of a group, at most: the group prints as one piece of the page, so a
 * long list still breaks between groups instead of jumping whole to the
 * next page. The next group starts under the longest column of the one before.
 */
export const FLOW_GROUP_MAX_ROWS = 12;

/** A row of concepts that print, merged from rows that flow: `flowRows` are the rows it stands for. */
export type FlowingRow = ContentLayoutRowV2 & { flowRows?: ContentLayoutRowV2[]; flowing?: boolean[] };

/**
 * The rows with the ones that flow merged into groups: a group's columns
 * hold every item of that column of its rows, in order. A row alone, a row
 * with an image or a table, or one with another number of columns, stays as it is.
 * `onlyConcepts` tells the rows whose printed items are all concepts.
 */
export function mergeFlowingRows(
  rows: ContentLayoutRowV2[],
  columnGaps: ColumnGaps | undefined,
  onlyConcepts: (row: ContentLayoutRowV2) => boolean,
): FlowingRow[] {
  if (!columnGaps) return rows;
  const result: FlowingRow[] = [];
  let run: ContentLayoutRowV2[] = [];
  const close = () => {
    if (run.length > 1) result.push(groupOf(run, columnGaps));
    else result.push(...run);
    run = [];
  };
  for (const row of rows) {
    const flows = row.columns.length > 1 && flowingColumns(columnGaps, row.columns.length).some(Boolean) && onlyConcepts(row);
    if (!flows) {
      close();
      result.push(row);
      continue;
    }
    if (run.length && (run[0].columns.length !== row.columns.length || run.length >= FLOW_GROUP_MAX_ROWS)) close();
    run.push(row);
  }
  close();
  return result;
}

function groupOf(rows: ContentLayoutRowV2[], columnGaps: ColumnGaps): FlowingRow {
  const count = rows[0].columns.length;
  return {
    id: `flow-${rows[0].id}`,
    columns: Array.from({ length: count }, (_, index) => ({
      id: `flow-${rows[0].columns[index].id}`,
      items: rows.flatMap((row) => row.columns[index]?.items ?? []) as ContentLayoutItemRef[],
    })),
    flowRows: rows,
    flowing: flowingColumns(columnGaps, count),
  };
}
