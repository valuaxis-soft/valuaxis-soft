/**
 * The tables of the construction section that are the capture of the cost
 * approach (video 5.3, Álvaro: «una sola tabla»): the construction types
 * table and the special installations table. Each row is a type (or an
 * installation) and its columns are what used to be typed in the panel
 * «Tipos de construcción» (or in the cost panel): reference, description,
 * classification, quality, surface, age and useful life; for an
 * installation, its description, unit, quantity, age, useful life and
 * maintenance. The figures the system works out (VUR, the conservation
 * factor the cost approach gives, its unit replacement value) are written
 * here and locked. The rest of the table is the appraiser's: columns of his
 * own, headers renamed or combined, formats, hidden rows and columns.
 *
 * The table and the server are kept in step both ways: what the appraiser
 * writes in the table is read as items (`readCapture`) and saved; what the
 * server holds is written back into the table (`mergeCapture`) only where it
 * changed since the last time both agreed, so a figure being written is
 * never overwritten by an older one.
 */
import type { AppSection, TableContent } from "../model";
import { gridColumn } from "./generated-content";
import { construccionSection } from "../sections/construccion";
import { getCanonicalSectionKey } from "../sections/section-registry";
import {
  ensureTableV2,
  getDisplayColumns,
  readTypedNumber,
  type TableCaptureMarker,
  type TableCellV2,
  type TableColumn,
  type TableRow,
  type TableV2,
} from "../services/table";
import {
  conservationWord,
  effectiveConservation,
  remainingUsefulLife,
  type ConstructionTypeDto,
  type CostCalculationDto,
  type InstallationDto,
} from "./cost-types";

export type CaptureKind = TableCaptureMarker["kind"];

const CONSTRUCTION_TYPES_TABLE = "construccion_tipos";
const SPECIAL_INSTALLATIONS_TABLE = "instalaciones_especiales";

/**
 * Whether a table of the construction section is the capture of the cost
 * approach, found by the ID of the template's table (it is pinned to the
 * Apartado it was created in) or by its mark.
 */
export function isCostCaptureTable(tableId: string) {
  return tableKindById(tableId) !== null;
}

function tableKindById(tableId: string): CaptureKind | null {
  const id = tableId.toLowerCase();
  if (id.endsWith(CONSTRUCTION_TYPES_TABLE)) return "types";
  if (id.endsWith(SPECIAL_INSTALLATIONS_TABLE)) return "installations";
  return null;
}

/** What a table of the construction section captures, if it is a capture table. */
export function captureKindOf(table: TableContent | TableV2): CaptureKind | null {
  const marker = (table as TableV2).schema?.capture;
  return marker?.kind ?? tableKindById(table.id);
}

/** The table is already the capture (it was marked when it became one). */
export const isCaptureMarked = (table: TableContent | TableV2) => Boolean((table as TableV2).schema?.capture);

/** The table's link with the cost approach was taken off by the appraiser. */
export const isCaptureUnlinked = (table: TableContent | TableV2) => Boolean((table as TableV2).schema?.capture?.unlinked);

/* ------------------------------------------------------------------ */
/*  Columns                                                            */
/* ------------------------------------------------------------------ */

/**
 * What a column of a capture table holds:
 * - `ref`: the row's reference (T-1, 1…), the key of the type or installation;
 * - `field`: a datum of the type or installation, written here and saved;
 * - `computed`: a figure the system works out, locked;
 * - `conservation`: the state of the cost approach's criterion, by its name: picked or written here, the cost approach takes its factor, and the other way round;
 * - `legacy`: written once from the capture when the table became the capture (the installation's P/C), then the appraiser's;
 * - `free`: the appraiser's.
 */
type ColumnRole = "ref" | "field" | "computed" | "conservation" | "legacy" | "free";

type CaptureColumn = {
  key: string;
  names: readonly string[];
  role: ColumnRole;
  /** The item's field, for `ref` and `field` columns. */
  field?: string;
  number?: boolean;
  /** Decimals a number is written with. */
  digits?: number;
  /** Part of the template's columns, in their order: a table whose headers were all renamed is read by position. */
  positional?: boolean;
};

const CONSERVATION_NAMES = ["conservacion", "cons", "estado de conservacion"] as const;

/**
 * The columns of the construction types table, in the order of the template
 * (sections/construccion): the key of the column and the headers it is
 * known by. The template has two "Tipo" columns: the first is the
 * reference, the second the type's description.
 */
const TYPES_COLUMNS: readonly CaptureColumn[] = [
  { key: "tipo", names: ["ref", "referencia", "tipo"], role: "ref", field: "ref", positional: true },
  { key: "tipo_construccion", names: ["tipo", "tipo de construccion"], role: "field", field: "description", positional: true },
  { key: "clasificacion", names: ["clasificacion"], role: "field", field: "classification", positional: true },
  { key: "calidad", names: ["calidad"], role: "field", field: "quality", positional: true },
  { key: "conservacion", names: CONSERVATION_NAMES, role: "conservation", digits: 2, positional: true },
  { key: "edad", names: ["edad"], role: "field", field: "age", number: true, digits: 0, positional: true },
  { key: "vut", names: ["vut", "vida util", "vida util total"], role: "field", field: "usefulLife", number: true, digits: 0, positional: true },
  { key: "vur", names: ["vur", "vida remanente", "vida util remanente"], role: "computed", digits: 0, positional: true },
  { key: "sup_m2", names: ["sup m2", "superficie", "superficie m2", "sup"], role: "field", field: "area", number: true, digits: 2, positional: true },
  { key: "descripcion", names: ["descripcion"], role: "free", positional: true },
  { key: "vrn_unitario", names: ["valor unitario", "valor unitario de reposicion", "vrn unitario", "vrn unit", "vru"], role: "computed", digits: 2 },
];

const INSTALLATIONS_COLUMNS: readonly CaptureColumn[] = [
  { key: "numero", names: ["", "no", "num", "numero", "ref"], role: "ref", field: "ref", positional: true },
  { key: "tipo", names: ["tipo"], role: "legacy", positional: true },
  { key: "edad", names: ["edad"], role: "field", field: "age", number: true, digits: 0, positional: true },
  { key: "vut", names: ["vut", "vida util", "vida util total"], role: "field", field: "usefulLife", number: true, digits: 0, positional: true },
  { key: "vur", names: ["vur", "vida remanente", "vida util remanente"], role: "computed", digits: 0, positional: true },
  { key: "conservacion", names: CONSERVATION_NAMES, role: "conservation", digits: 3, positional: true },
  { key: "mantenimiento", names: ["mantenimiento", "mantenim"], role: "field", field: "maintenance", positional: true },
  { key: "descripcion", names: ["descripcion"], role: "field", field: "description", positional: true },
  { key: "unidad", names: ["unidad", "unid"], role: "field", field: "unit" },
  { key: "cantidad", names: ["cant", "cantidad"], role: "field", field: "quantity", number: true, digits: 2 },
  { key: "vrn_unitario", names: ["valor unitario", "valor unitario de reposicion", "vrn unitario", "vrn unit", "vru"], role: "computed", digits: 2 },
];

const columnsOf = (kind: CaptureKind) => (kind === "types" ? TYPES_COLUMNS : INSTALLATIONS_COLUMNS);

const headerName = (name: string) =>
  name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The capture column of each column of the table, or null for a column of
 * the appraiser's. A column is known by its id (the template's key) or by its
 * header; a header two columns share ("Tipo") goes to them in order. A table
 * whose headers were all renamed is read by position, as before.
 */
function captureColumns(columns: TableColumn[], kind: CaptureKind, byPosition = true): (CaptureColumn | null)[] {
  const known = columnsOf(kind);
  const taken = new Set<string>();
  const found = columns.map((column): CaptureColumn | null => {
    const byId = known.find((item) => item.key === column.id.toLowerCase() && !taken.has(item.key));
    const name = headerName(column.name);
    const match = byId ?? known.find((item) => !taken.has(item.key) && item.names.includes(name));
    if (!match) return null;
    taken.add(match.key);
    return match;
  });
  const positional = known.filter((item) => item.positional);
  if (!byPosition || found.filter(Boolean).length >= Math.min(2, positional.length)) return found;
  return columns.map((_, index) => positional[index] ?? null);
}

/** The table's columns by the capture column they hold. */
function columnMap(table: TableV2, kind: CaptureKind) {
  const display = getDisplayColumns(table);
  const keys = captureColumns(display, kind);
  const byColumn = new Map<string, CaptureColumn>();
  const byKey = new Map<string, string>();
  display.forEach((column, index) => {
    const capture = keys[index];
    if (!capture) return;
    byColumn.set(column.id, capture);
    byKey.set(capture.key, column.id);
  });
  return { byColumn, byKey };
}

/** The ids of the columns the system writes, locked in the editor. */
export function computedColumnIds(table: TableContent | TableV2): string[] {
  const kind = captureKindOf(table);
  if (!kind) return [];
  const { byColumn } = columnMap(ensureTableV2(table), kind);
  return [...byColumn.entries()].filter(([, column]) => column.role === "computed").map(([id]) => id);
}

/** The formula of a figure the system works out in a row, as the table names its cells: «=MAX(G1-F1;0)»; null for any other. */
export function computedFormulaText(content: TableContent | TableV2, rowId: string, columnId: string): string | null {
  const kind = captureKindOf(content);
  if (!kind) return null;
  const table = ensureTableV2(content);
  const { byColumn, byKey } = columnMap(table, kind);
  const columns = getDisplayColumns(table);
  const row = table.rows.findIndex((item) => item.id === rowId) + 1;
  const letter = (key: string) => {
    const index = columns.findIndex((column) => column.id === byKey.get(key));
    return index === -1 ? null : gridColumn(index);
  };
  const [age, life] = [letter("edad"), letter("vut")];
  if (byColumn.get(columnId)?.key !== "vur" || !age || !life || !row) return null;
  return `=MAX(${life}${row}-${age}${row};0)`;
}

/**
 * The ids of the columns of a capture table whose text the cost approach
 * reads or writes (description, classification, age, useful life, VUR,
 * conservation…), all but the unit: a base template keeps nothing written in
 * them, not even its filler of dots, which would be captured as a datum.
 */
export function captureDataColumnIds(table: TableContent | TableV2): string[] {
  const kind = captureKindOf(table);
  if (!kind) return [];
  const { byColumn } = columnMap(ensureTableV2(table), kind);
  return [...byColumn.entries()]
    .filter(([, column]) => (column.role === "field" && column.field !== "unit") || column.role === "computed" || column.role === "conservation")
    .map(([id]) => id);
}

/** The id of the column of the references of a capture table; null without one. */
export function captureRefColumnId(content: TableContent | TableV2): string | null {
  const kind = captureKindOf(content);
  return kind ? columnMap(ensureTableV2(content), kind).byKey.get(columnsOf(kind)[0].key) ?? null : null;
}

/** The ids of the columns whose data enter the cost approach: they are hidden, not deleted. */
export function captureColumnIds(table: TableContent | TableV2): string[] {
  const kind = captureKindOf(table);
  if (!kind) return [];
  const { byColumn } = columnMap(ensureTableV2(table), kind);
  return [...byColumn.entries()].filter(([, column]) => column.role === "ref" || column.role === "field").map(([id]) => id);
}

/* ------------------------------------------------------------------ */
/*  Items                                                              */
/* ------------------------------------------------------------------ */

export type TypeItem = Omit<ConstructionTypeDto, "id">;
export type InstallationItem = Pick<InstallationDto, "ref" | "description" | "unit" | "quantity" | "age" | "usefulLife" | "maintenance">;
export type CaptureItem = TypeItem | InstallationItem;
type ItemRecord = Record<string, string | number | null>;

/**
 * A type or an installation as the server holds it, and the row of the table
 * that shows it. `id` is the type's own row on the server (renaming its
 * reference keeps it, with what the cost approach captured for it).
 */
export type SyncedItem = { rowId: string | null; id?: number; item: CaptureItem };

const emptyItem = (kind: CaptureKind): ItemRecord => (kind === "types"
  ? { ref: "", description: "", classification: "", quality: "", area: null, age: null, usefulLife: null }
  : { ref: "", description: "", unit: "", quantity: null, age: null, usefulLife: null, maintenance: "" });

const itemFields = (kind: CaptureKind) => Object.keys(emptyItem(kind));

/** The capture of the server, as items. */
export function serverItems(kind: CaptureKind, calculation: Pick<CostCalculationDto, "types" | "installations">): Array<{ id?: number; item: CaptureItem }> {
  if (kind === "types") {
    return calculation.types.map(({ id, ...type }) => ({ ...(id === undefined ? {} : { id }), item: type }));
  }
  return calculation.installations.map((row) => ({
    item: { ref: row.ref, description: row.description, unit: row.unit, quantity: row.quantity, age: row.age, usefulLife: row.usefulLife, maintenance: row.maintenance },
  }));
}

const refKey = (ref: string) => ref.trim().toLowerCase();
const EMPTY_MARK = "—";
const number = (digits: number) => new Intl.NumberFormat("es-MX", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** How a datum is written in its cell: numbers with the column's decimals, nothing for nothing. */
function fieldText(column: CaptureColumn, value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return number(column.digits ?? 2).format(value);
  return value;
}

const computedText = (value: number | null | undefined, digits: number) =>
  (value === null || value === undefined ? EMPTY_MARK : number(digits).format(value));

/** The text of a cell; a formula gives its result. */
function cellText(table: TableV2, row: TableRow, columnId: string): string {
  const cell = row.cells[columnId];
  if (!cell) return "";
  if (cell.kind === "value") return cell.value.trim() === EMPTY_MARK ? "" : cell.value.trim();
  const result = table.formulaResults?.[`${row.id}:${columnId}`];
  return result?.ok ? String(result.value) : "";
}

/**
 * A datum read from its cell. A number shown as the server's value is the
 * server's value (with all its decimals: 11.555 shown as 11.56 stays
 * 11.555); otherwise what is written, or the result of its formula.
 */
function readField(table: TableV2, row: TableRow, columnId: string, column: CaptureColumn, known: ItemRecord | null): string | number | null {
  const cell = row.cells[columnId];
  if (!column.number) return cellText(table, row, columnId);
  if (cell?.kind === "formula") {
    const result = table.formulaResults?.[`${row.id}:${columnId}`];
    return result?.ok ? result.value : (known?.[column.field!] as number | null | undefined) ?? null;
  }
  const written = cellText(table, row, columnId);
  const knownValue = known?.[column.field!];
  if (typeof knownValue === "number" && written === fieldText(column, knownValue)) return knownValue;
  if (!written) return null;
  const value = readTypedNumber(written);
  return value !== null && value >= 0 ? value : (typeof knownValue === "number" ? knownValue : null);
}

/** What a row holds, by field, with what the server knows for the fields the table has no column for. */
function rowRecord(table: TableV2, row: TableRow, kind: CaptureKind, map: ReturnType<typeof columnMap>, known: ItemRecord | null): ItemRecord {
  const record: ItemRecord = { ...emptyItem(kind), ...(known ?? {}) };
  for (const [columnId, column] of map.byColumn) {
    if (!column.field) continue;
    record[column.field] = readField(table, row, columnId, column, known);
  }
  return record;
}

/**
 * The row's own data (beyond its reference) has something written. Its unit
 * alone, which a base template leaves written to classify the row («Pieza»,
 * «Lote»), is not yet an installation: a new valuation opens with it and
 * captures nothing (15 Dec 2026).
 */
function rowHasData(table: TableV2, row: TableRow, map: ReturnType<typeof columnMap>): boolean {
  return [...map.byColumn].some(([columnId, column]) => column.role === "field" && column.field !== "unit" && cellText(table, row, columnId) !== "");
}

const refOfRow = (table: TableV2, row: TableRow, map: ReturnType<typeof columnMap>) => {
  const columnId = map.byKey.get(columnsOf(captureKindOf(table) ?? "types")[0].key);
  return columnId ? cellText(table, row, columnId) : "";
};

/**
 * The types (or installations) the table holds, in its order: each row with
 * a reference and something written, or that the server already knows.
 * `synced` is what the server held the last time both agreed, by row: a
 * figure shown as it was saved keeps its decimals, and a column the table
 * does not have keeps the server's datum. An installation is one as soon as
 * something of it is written, its description or not: one waiting for its
 * description was never saved, and was lost on reloading.
 */
export function readCapture(tableContent: TableContent | TableV2, kind: CaptureKind, synced: SyncedItem[] | null): Array<{ rowId: string; id?: number; item: CaptureItem }> {
  const table = ensureTableV2(tableContent);
  const map = columnMap(table, kind);
  if (!map.byKey.has(columnsOf(kind)[0].key)) return [];
  const byRow = new Map((synced ?? []).flatMap((entry) => (entry.rowId ? [[entry.rowId, entry] as const] : [])));
  const byRef = new Map((synced ?? []).map((entry) => [refKey(entry.item.ref), entry]));
  const fields = itemFields(kind);
  // Each saved item goes to one row: its own (by row), else the first row with its reference.
  const used = new Set<SyncedItem>();
  return table.rows.flatMap((row) => {
    const ref = refOfRow(table, row, map);
    if (!ref) return [];
    const mine = byRow.get(row.id);
    const sameRef = byRef.get(refKey(ref));
    const known = (mine && !used.has(mine) ? mine : sameRef && !used.has(sameRef) && (!sameRef.rowId || !table.rows.some((other) => other.id === sameRef.rowId)) ? sameRef : null) ?? null;
    if (known) used.add(known);
    if (!known && !rowHasData(table, row, map)) return [];
    const record = rowRecord(table, row, kind, map, known ? (known.item as unknown as ItemRecord) : null);
    record.ref = ref;
    const item = Object.fromEntries(fields.map((field) => [field, record[field]])) as unknown as CaptureItem;
    return [{ rowId: row.id, ...(known?.id === undefined ? {} : { id: known.id }), item }];
  });
}

/**
 * Whether the table still has the column of its references: without it
 * nothing can be read from it, and reading it as empty would take every type
 * (or installation) out of the server, with what the cost approach captured
 * for them (B disappeared from the physical value, video 8.14, 42:27).
 */
export function captureReadable(tableContent: TableContent | TableV2, kind: CaptureKind): boolean {
  return columnMap(ensureTableV2(tableContent), kind).byKey.has(columnsOf(kind)[0].key);
}

/** The two lists hold the same types (or installations), in the same order. */
export function sameItems(left: Array<{ item: CaptureItem }> | null, right: Array<{ item: CaptureItem }> | null): boolean {
  if (!left || !right) return left === right;
  const text = (list: Array<{ item: CaptureItem }>) => JSON.stringify(list.map(({ item }) => item));
  return text(left) === text(right);
}

/* ------------------------------------------------------------------ */
/*  Writing the table                                                  */
/* ------------------------------------------------------------------ */

const asContent = (table: TableV2, title: string) => ({ ...table, title }) as unknown as TableContent;

function withCell(row: TableRow, columnId: string, text: string): TableRow {
  const current = row.cells[columnId];
  if (current?.kind === "value" && current.value === text) return row;
  const format = current?.format;
  return { ...row, cells: { ...row.cells, [columnId]: { kind: "value", value: text, ...(format ? { format } : {}) } } };
}

/** A reference not yet in the table: T-4 after T-1…T-3, 6 after 1…5. */
export function nextCaptureRef(kind: CaptureKind, refs: string[]): string {
  const taken = new Set(refs.map(refKey));
  if (kind === "types") {
    const numbers = refs.flatMap((ref) => /^T-(\d+)$/i.exec(ref.trim())?.[1] ?? []).map(Number);
    let next = Math.max(...numbers, 0) + 1;
    while (taken.has(`t-${next}`)) next += 1;
    return `T-${next}`;
  }
  const numbers = refs.map((ref) => Number(ref.trim())).filter((value) => Number.isInteger(value));
  let next = Math.max(...numbers, 0) + 1;
  while (taken.has(String(next))) next += 1;
  return String(next);
}

/**
 * The table as the capture keeps it, after any edit: a row with data and no
 * reference takes the next one, a reference written twice (a duplicated row)
 * takes the next one in its second row, and the figures the system works out
 * are written: VUR from the row's own age and useful life, the conservation
 * factor and the unit replacement value from the cost approach.
 */
export function normalizeCapture(tableContent: TableContent, costs: Pick<CostCalculationDto, "constructions" | "installations"> | null): TableContent {
  const table = ensureTableV2(tableContent);
  const kind = captureKindOf(table);
  if (!kind) return tableContent;
  const map = columnMap(table, kind);
  const refColumn = map.byKey.get(columnsOf(kind)[0].key);
  if (!refColumn) return tableContent;
  const linked = !isCaptureUnlinked(table);

  // References: the rows with data get one, and each is used once.
  const refs = table.rows.map((row) => refOfRow(table, row, map));
  const seen = new Set<string>();
  let rows = table.rows.map((row, index) => {
    const ref = refs[index];
    const duplicated = ref && seen.has(refKey(ref));
    if (ref && !duplicated) {
      seen.add(refKey(ref));
      return row;
    }
    if (!duplicated && !rowHasData(table, row, map)) return row;
    // Emptied, it takes the number of its place when no other row has it (3 stays 3; it became 14 and could not be
    // written back, video 9.2, 21:40); a repeated one, the next number.
    const own = kind === "types" ? `T-${index + 1}` : String(index + 1);
    const taken = new Set([...refs, ...seen].filter(Boolean).map(refKey));
    const next = !ref && !taken.has(refKey(own)) ? own : nextCaptureRef(kind, [...refs.filter(Boolean), ...seen]);
    seen.add(refKey(next));
    refs[index] = next;
    return withCell(row, refColumn, next);
  });

  // The figures of the system, in the rows that are types (or installations).
  if (linked) {
    const costRows = kind === "types" ? costs?.constructions ?? [] : costs?.installations ?? [];
    const costOf = (ref: string) => costRows.find((row) => refKey(row.ref) === refKey(ref));
    const current = { ...table, rows };
    rows = rows.map((row, index) => {
      const ref = refs[index];
      const isItem = Boolean(ref) && rowHasData(current, row, map);
      const record = isItem ? rowRecord(current, row, kind, map, null) : null;
      let next = row;
      for (const [columnId, column] of map.byColumn) {
        // The conservation is the appraiser's too: only an empty one takes the cost approach's.
        if (column.role === "conservation" && !isBlankCell(cellText(current, row, columnId))) continue;
        if (column.role !== "computed" && column.role !== "conservation") continue;
        let text = "";
        if (record) {
          const cost = costOf(ref);
          if (column.key === "vur") text = computedText(remainingUsefulLife({ age: record.age as number | null, usefulLife: record.usefulLife as number | null }), column.digits ?? 0);
          else if (column.role === "conservation") text = conservationCellText(cost, column.digits ?? 2);
          else if (column.key === "vrn_unitario") text = computedText(cost?.unitReplacementCost ?? null, column.digits ?? 2);
        }
        next = withCell(next, columnId, text);
      }
      return next;
    });
  }

  if (rows.every((row, index) => row === table.rows[index])) return tableContent;
  return asContent({ ...table, rows }, tableContent.title);
}

/**
 * The table with what the server holds where it changed since the last time
 * both agreed (`synced`): a type changed in the server (by the cost panel, or
 * on opening) writes its data in its row (found by its reference), a new one
 * takes a row after the one before it, and one the server no longer has
 * leaves the table when the table had it as saved. Without `synced` (on
 * opening) nothing leaves the table: a row written and not yet saved is
 * saved after. A datum shown as the server has it is left as written (with
 * its formula, if it has one).
 */
export function mergeCapture(
  tableContent: TableContent,
  server: Array<{ item: CaptureItem }>,
  synced: SyncedItem[] | null,
  costs: Pick<CostCalculationDto, "constructions" | "installations"> | null,
): TableContent {
  const table = ensureTableV2(tableContent);
  const kind = captureKindOf(table);
  if (!kind || isCaptureUnlinked(table)) return tableContent;
  const map = columnMap(table, kind);
  const refColumn = map.byKey.get(columnsOf(kind)[0].key);
  if (!refColumn) return tableContent;
  if (synced && sameItems(server, synced)) return normalizeCapture(tableContent, costs);
  // Renumbered in the cost approach: each row takes its new reference first, then the rest as always.
  const renumbered = synced ? followRenumbering(table, refColumn, server, synced) : null;
  if (renumbered) return mergeCapture(asContent(renumbered.table, tableContent.title), server, renumbered.synced, costs);

  const serverRefs = new Set(server.map(({ item }) => refKey(item.ref)));
  const syncedByRef = new Map((synced ?? []).map((entry) => [refKey(entry.item.ref), entry]));
  // A type the server no longer has leaves the table, if the table had it as saved.
  let rows = table.rows.filter((row) => {
    const ref = refKey(refOfRow(table, row, map));
    return !(ref && syncedByRef.has(ref) && !serverRefs.has(ref));
  });
  const ids = new Set(table.rows.map((row) => row.id));
  let after = -1;
  for (const [position, { item }] of server.entries()) {
    const record = item as unknown as ItemRecord;
    const before = syncedByRef.get(refKey(item.ref))?.item as unknown as ItemRecord | undefined;
    const index = rows.findIndex((row) => refKey(refOfRow(table, row, map)) === refKey(item.ref));
    if (index >= 0) {
      let row = rows[index];
      for (const [columnId, column] of map.byColumn) {
        if (!column.field) continue;
        // Only what the server changed is written: what the table changed since is being saved.
        if (before && before[column.field] === record[column.field]) continue;
        const shown = readField(table, row, columnId, column, record);
        if (shown === record[column.field] || (shown === "" && record[column.field] === null)) continue;
        row = withCell(row, columnId, fieldText(column, record[column.field]));
      }
      rows[index] = row;
      after = index;
      continue;
    }
    // Saved before and gone from the table: the appraiser took it out, and that is being saved.
    if (before) continue;
    let id = `r-${table.id}-${position}`;
    while (ids.has(id)) id = `${id}-n`;
    ids.add(id);
    const cells = Object.fromEntries(table.columns.map((column): [string, TableCellV2] => {
      const capture = map.byColumn.get(column.id);
      return [column.id, { kind: "value", value: capture?.field ? fieldText(capture, record[capture.field]) : "" }];
    }));
    rows = [...rows.slice(0, after + 1), { id, cells }, ...rows.slice(after + 1)];
    after += 1;
  }
  const unchanged = rows.length === table.rows.length && rows.every((row, index) => row === table.rows[index]);
  return normalizeCapture(unchanged ? tableContent : asContent({ ...table, rows }, tableContent.title), costs);
}

/**
 * An installation taken out in the cost approach renumbers the others (video
 * 7.4, 20:30), and «Deshacer» numbers them back: the server holds the same
 * items, one fewer or one more, with new references. Each row keeps what it
 * shows, its columns of the appraiser's included, and takes its new
 * reference; the row of one taken out leaves (one brought back is added by
 * the merge). Null when the items are not the same ones, in order, or no
 * reference changed.
 */
function followRenumbering(
  table: TableV2, refColumn: string, server: Array<{ item: CaptureItem }>, synced: SyncedItem[],
): { table: TableV2; synced: SyncedItem[] } | null {
  const data = (item: CaptureItem) => JSON.stringify({ ...item, ref: "" });
  const fewer = server.length <= synced.length;
  const [small, large] = fewer ? [server.map(({ item }) => item), synced.map((entry) => entry.item)] : [synced.map((entry) => entry.item), server.map(({ item }) => item)];
  // Each item of the shorter list, in order, is one of the longer list.
  const matched: number[] = [];
  let at = 0;
  for (const item of small) {
    while (at < large.length && data(large[at]) !== data(item)) at += 1;
    if (at >= large.length) return null;
    matched.push(at);
    at += 1;
  }
  const pairs = small.map((item, index) => (fewer
    ? { ref: item.ref, entry: synced[matched[index]] }
    : { ref: server[matched[index]].item.ref, entry: synced[index] }));
  if (!pairs.some(({ ref, entry }) => refKey(ref) !== refKey(entry.item.ref))) return null;
  const rowIds = new Set(table.rows.map((row) => row.id));
  if (pairs.some(({ entry }) => !entry.rowId || !rowIds.has(entry.rowId))) return null;
  const refOf = new Map(pairs.map(({ ref, entry }) => [entry.rowId as string, ref]));
  const gone = new Set(synced.flatMap((entry) => (entry.rowId && !pairs.some((pair) => pair.entry === entry) ? [entry.rowId] : [])));
  const rows = table.rows
    .filter((row) => !gone.has(row.id))
    .map((row) => (refOf.has(row.id) ? withCell(row, refColumn, refOf.get(row.id) as string) : row));
  return {
    table: { ...table, rows },
    synced: pairs.map(({ ref, entry }) => ({ ...entry, item: { ...entry.item, ref } })),
  };
}

/**
 * The server's items with the rows that show them, matched by reference; an
 * item whose reference is not in the table (renamed there, and being saved)
 * keeps the row it had in `previous`.
 */
export function syncedFromTable(tableContent: TableContent, server: Array<{ id?: number; item: CaptureItem }>, previous: SyncedItem[] | null = null): SyncedItem[] {
  const table = ensureTableV2(tableContent);
  const kind = captureKindOf(table);
  const map = kind ? columnMap(table, kind) : null;
  const rowByRef = new Map(map ? table.rows.map((row) => [refKey(refOfRow(table, row, map)), row.id] as const) : []);
  const rowIds = new Set(table.rows.map((row) => row.id));
  const before = (entry: { id?: number; item: CaptureItem }) =>
    previous?.find((item) => (entry.id !== undefined && item.id === entry.id) || refKey(item.item.ref) === refKey(entry.item.ref));
  return server.map((entry) => {
    const kept = before(entry)?.rowId;
    const rowId = rowByRef.get(refKey(entry.item.ref)) ?? (kept && rowIds.has(kept) ? kept : null);
    return { rowId, ...(entry.id === undefined ? {} : { id: entry.id }), item: entry.item };
  });
}

/**
 * The table with one row more, at the end, for a new type (or installation):
 * its reference is the next one (T-4, 6…). Says which row and which column
 * to write in first.
 */
export function withNewCaptureRow(tableContent: TableContent): { table: TableContent; rowIndex: number; columnId: string | null } {
  const table = ensureTableV2(tableContent);
  const kind = captureKindOf(table);
  if (!kind) return { table: tableContent, rowIndex: -1, columnId: null };
  const map = columnMap(table, kind);
  const refColumn = map.byKey.get(columnsOf(kind)[0].key);
  const refs = table.rows.map((row) => refOfRow(table, row, map)).filter(Boolean);
  const ids = new Set(table.rows.map((row) => row.id));
  let id = `r-${table.id}-${table.rows.length}`;
  while (ids.has(id)) id = `${id}-n`;
  const cells = Object.fromEntries(table.columns.map((column): [string, TableCellV2] => [
    column.id,
    { kind: "value", value: column.id === refColumn ? nextCaptureRef(kind, refs) : "" },
  ]));
  const first = getDisplayColumns(table).find((column) => map.byColumn.get(column.id)?.role === "field");
  return { table: asContent({ ...table, rows: [...table.rows, { id, cells }] }, tableContent.title), rowIndex: table.rows.length, columnId: first?.id ?? null };
}

/* ------------------------------------------------------------------ */
/*  Conservation, one with the cost approach                           */
/* ------------------------------------------------------------------ */

const isBlankCell = (text: string) => !text.trim() || text.trim() === EMPTY_MARK;

/** The word of the state (Nuevo, Bueno…) when the cost approach has one; its factor otherwise (video 8.6, 1:10). */
function conservationCellText(cost: { conservation: number | null; conservationRating?: number | null; conservationState?: string | null } | undefined, digits: number): string {
  return (cost && conservationWord(cost)) ?? computedText(cost ? effectiveConservation(cost) : null, digits);
}

/** The tables whose conservation is one with the cost approach's, by id: its captures, and the appraiser's own that list the same types or installations. */
export function conservationTablesOf(section: AppSection, scope?: CaptureScope): Map<string, CaptureKind> {
  const captures = captureTablesOf(section, scope);
  const found = new Map<string, CaptureKind>();
  for (const table of tablesIn(section)) {
    const kind = captures.get(table.id) ?? ownTableKind(table);
    if (kind && conservationColumn(ensureTableV2(table), kind)) found.set(table.id, kind);
  }
  return found;
}

/**
 * What a table of the appraiser's own lists, by its headers (video 8.16,
 * 05:43: his types were in a table of his, not the capture): types when it
 * has their classification, quality or surface; installations when it has
 * units or quantities; null for any other table.
 */
export function ownTableKind(table: TableContent | TableV2): CaptureKind | null {
  const display = getDisplayColumns(ensureTableV2(table));
  const keys = (kind: CaptureKind) => new Set(captureColumns(display, kind, false).flatMap((column) => (column ? [column.key] : [])));
  const types = keys("types");
  const installations = keys("installations");
  if (installations.has("unidad") || installations.has("cantidad")) return installations.has("numero") && installations.has("descripcion") ? "installations" : null;
  return types.has("tipo") && (types.has("clasificacion") || types.has("calidad") || types.has("sup_m2")) ? "types" : null;
}

function conservationColumn(table: TableV2, kind: CaptureKind): { columnId: string; refColumn: string; digits: number } | null {
  const own = captureColumns(getDisplayColumns(table), kind, captureKindOf(table) !== null);
  const display = getDisplayColumns(table);
  const at = own.findIndex((column) => column?.role === "conservation");
  const ref = own.findIndex((column) => column?.role === "ref");
  return at === -1 || ref === -1 ? null : { columnId: display[at].id, refColumn: display[ref].id, digits: own[at]?.digits ?? 2 };
}

/** A row of a table and the conservation written in it. */
export type ConservationCell = { tableId: string; rowId: string; columnId: string; kind: CaptureKind; ref: string; text: string };

/** The conservation of each row of a table, by the reference of its type or installation. */
export function conservationCells(tableContent: TableContent, kind: CaptureKind): ConservationCell[] {
  const table = ensureTableV2(tableContent);
  const found = conservationColumn(table, kind);
  if (!found) return [];
  return table.rows.flatMap((row) => {
    const ref = cellText(table, row, found.refColumn);
    return ref ? [{ tableId: table.id, rowId: row.id, columnId: found.columnId, kind, ref, text: cellText(table, row, found.columnId) }] : [];
  });
}

type ConservationCosts = Pick<CostCalculationDto, "constructions" | "installations">;

/** What the cost approach holds of the type or installation of a row. */
export function conservationCostOf(kind: CaptureKind, ref: string, costs: ConservationCosts | null) {
  const rows: Array<ConservationCosts["constructions"][number] | ConservationCosts["installations"][number]> = (kind === "types" ? costs?.constructions : costs?.installations) ?? [];
  return rows.find((row) => refKey(row.ref) === refKey(ref));
}

/** How the conservation of a row reads in the cost approach, as its cell writes it. */
export const conservationTextOf = (kind: CaptureKind, ref: string, costs: ConservationCosts | null) =>
  conservationCellText(conservationCostOf(kind, ref, costs), kind === "types" ? 2 : 3);

/** The section with the conservation of some rows written. */
export function withConservationTexts(section: AppSection, texts: ReadonlyArray<{ tableId: string; rowId: string; columnId: string; text: string }>): AppSection {
  if (!texts.length) return section;
  const change = (content: TableContent): TableContent => {
    const own = texts.filter((item) => item.tableId === content.id);
    if (!own.length) return content;
    const table = ensureTableV2(content);
    const rows = table.rows.map((row) => own.filter((item) => item.rowId === row.id).reduce((next, item) => withCell(next, item.columnId, item.text), row));
    return rows.every((row, index) => row === table.rows[index]) ? content : asContent({ ...table, rows }, content.title);
  };
  const blocks = section.blocks.map((block) => ({
    ...block,
    tables: block.tables.map(change),
    apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map(change) })),
  }));
  const before = tablesIn(section);
  const after = tablesIn({ ...section, blocks });
  return after.every((table, index) => table === before[index]) ? section : { ...section, blocks };
}

/**
 * The section with the conservation the cost approach holds written where it
 * changed since `previous` (on opening, `previous` is null): a row of a
 * linked table, one that is empty, and one whose conservation changed in the
 * cost approach. A row the appraiser is writing (`pending`) is left to him,
 * and one of a table of his own keeps what he wrote until it changes there.
 */
export function withCostConservation(
  section: AppSection,
  costs: ConservationCosts,
  previous: ConservationCosts | null,
  pending: (cell: ConservationCell) => boolean,
  scope?: CaptureScope,
): AppSection {
  const captures = captureTablesOf(section, scope);
  const texts = [...conservationTablesOf(section, scope)].flatMap(([tableId, kind]) => {
    const table = tablesIn(section).find((item) => item.id === tableId)!;
    // Unlinked by the appraiser, a capture table is his and nothing is written in it.
    if (isCaptureUnlinked(table)) return [];
    const linked = captures.has(tableId);
    return conservationCells(table, kind).flatMap((cell) => {
      if (!conservationCostOf(kind, cell.ref, costs)) return [];
      const text = conservationTextOf(kind, cell.ref, costs);
      const changed = previous ? conservationTextOf(kind, cell.ref, previous) !== text : linked;
      const write = isBlankCell(cell.text) ? text !== EMPTY_MARK : changed && !pending(cell);
      return write && text !== cell.text ? [{ tableId, rowId: cell.rowId, columnId: cell.columnId, text }] : [];
    });
  });
  return withConservationTexts(section, texts);
}

/* ------------------------------------------------------------------ */
/*  Tables saved before the table was the capture                      */
/* ------------------------------------------------------------------ */

/** The example row the template's installations table was born with; it never entered the cost approach. */
const TEMPLATE_EXAMPLE_INSTALLATION = "Aire acondicionado de 1 tonelada, con accesorios incluidos e instalado en sala principal.";

/**
 * Unit and quantity of an installation used to be printed inside its
 * description («Tanque de gas (6 Pza)»); a table that becomes the capture
 * gets them as columns of their own, after the description, unless it has
 * them (or its columns are laid out in zones).
 */
function withInstallationColumns(table: TableV2): TableV2 {
  if (table.schema?.zones?.length) return table;
  const map = columnMap(table, "installations");
  const missing = [
    { id: "unidad", name: "Unidad" },
    { id: "cantidad", name: "Cant." },
  ].filter((column) => !map.byKey.has(column.id) && !table.columns.some((existing) => existing.id === column.id));
  if (!missing.length) return table;
  const description = map.byKey.get("descripcion");
  const at = description ? table.columns.findIndex((column) => column.id === description) + 1 : table.columns.length;
  const columns = [...table.columns.slice(0, at), ...missing, ...table.columns.slice(at)];
  const rows = table.rows.map((row) => ({ ...row, cells: { ...row.cells, ...Object.fromEntries(missing.map((column) => [column.id, { kind: "value", value: "" } as TableCellV2])) } }));
  return { ...table, columns, rows };
}

/**
 * A table of the construction section that was filled from the capture
 * (before video 5.3) becomes the capture: its rows are the server's types
 * (or installations), in their order, each in the row it had (the columns
 * of the appraiser keep what was written in them, row by row), as it was
 * printed; the P/C of an installation is written in its "Tipo" once. Before
 * anything is captured the table stays as it is (the example installation of
 * the template leaves it). Its title does not print, as it never did in this
 * section.
 */
export function asCaptureTable(tableContent: TableContent, calculation: CaptureCosts): TableContent {
  let table = ensureTableV2(tableContent);
  const kind = captureKindOf(table);
  if (!kind || table.schema?.capture) return tableContent;
  if (kind === "installations") table = withInstallationColumns(table);
  const map = columnMap(table, kind);
  const captured = kind === "types" ? calculation.types.length > 0 || calculation.typesCaptured : calculation.installations.length > 0 || calculation.configured;
  let rows = table.rows;
  if (captured) {
    const items = serverItems(kind, calculation);
    const ids = new Set(table.rows.map((row) => row.id));
    rows = items.map(({ item }, index): TableRow => {
      const record = item as unknown as ItemRecord;
      const current = table.rows[index];
      let id = current?.id ?? `r-${table.id}-${index}`;
      if (!current) {
        while (ids.has(id)) id = `${id}-n`;
        ids.add(id);
      }
      const installation = kind === "installations" ? calculation.installations[index] : null;
      const cells = Object.fromEntries(table.columns.map((column): [string, TableCellV2] => {
        const capture = map.byColumn.get(column.id);
        if (capture?.field) return [column.id, { kind: "value", value: fieldText(capture, record[capture.field]) }];
        if (capture?.role === "legacy" && installation) return [column.id, { kind: "value", value: installation.share === "C" ? "Común" : "Privativa" }];
        if (capture?.role === "computed" || capture?.role === "conservation") return [column.id, { kind: "value", value: "" }];
        // The column of the appraiser keeps what was written in it; the template's free "Descripción" of a type was always left empty.
        return [column.id, current?.cells[column.id] ?? { kind: "value", value: "" }];
      }));
      return { id, cells };
    });
  } else if (kind === "installations") {
    rows = rows.filter((row) => !Object.values(row.cells).some((cell) => cell.kind === "value" && cell.value.trim() === TEMPLATE_EXAMPLE_INSTALLATION));
  }
  const schema = { ...(table.schema ?? { zones: [] }), capture: { kind } as TableCaptureMarker };
  if (schema.hideCaption === undefined) schema.hideCaption = true;
  return normalizeCapture(asContent({ ...table, rows, schema }, tableContent.title), calculation);
}

/** What the conversion of a table into the capture reads of the cost approach. */
type CaptureCosts = Pick<CostCalculationDto, "types" | "typesCaptured" | "installations" | "configured" | "constructions">;

/** The cost approach of a valuation that has captured nothing yet. */
const NOTHING_CAPTURED: CaptureCosts = { types: [], typesCaptured: false, installations: [], configured: false, constructions: [] };

/**
 * The construction section with its capture tables already the capture, as
 * the first reading of the cost approach of a new valuation leaves them. A
 * valuation is created with it, so opening it untouched changes nothing (24
 * nov 2026: a new valuation opened with «Cambios pendientes» and the
 * browser's «¿Salir del sitio?»).
 */
export function withCaptureMarks(section: AppSection): AppSection {
  return withCaptureTables(section, (table) => asCaptureTable(table, NOTHING_CAPTURED));
}

/** Every table of a section, in its order. */
const tablesIn = (section: AppSection) => section.blocks.flatMap((block) => [block, ...block.apartados].flatMap((container) => container.tables));

/**
 * The capture tables of a section: of each kind, the table marked and linked
 * (one the appraiser linked with «Vincular con Costos»), else the first one
 * (another one of the same kind is a table of the appraiser's).
 */
export function captureTablesOf(section: AppSection, scope?: CaptureScope): Map<string, CaptureKind> {
  if (scope) return new Map(tablesIn(section).flatMap((table) => (scope.has(table.id) ? [[table.id, scope.get(table.id) as CaptureKind] as const] : [])));
  const found = new Map<string, CaptureKind>();
  const tables = tablesIn(section);
  for (const kind of ["types", "installations"] as const) {
    const ofKind = tables.filter((table) => captureKindOf(table) === kind);
    const chosen = ofKind.find((table) => isCaptureMarked(table) && !isCaptureUnlinked(table)) ?? ofKind[0];
    if (chosen) found.set(chosen.id, kind);
  }
  return found;
}

/* ------------------------------------------------------------------ */
/*  Linking a table of the appraiser's                                 */
/* ------------------------------------------------------------------ */

const FIELD_NAMES: Record<string, string> = {
  ref: "Ref.", description: "Descripción", unit: "Unidad", quantity: "Cantidad", age: "Edad", usefulLife: "Vida útil", maintenance: "Mantenimiento",
  classification: "Clasificación", quality: "Calidad", area: "Superficie",
};

/** What «Vincular con Costos» takes from a table, read by the names of its headers. */
export type CaptureLinkPlan =
  | {
    ok: true;
    /** Each header taken and the datum it fills. */
    taken: Array<{ header: string; field: string }>;
    /** Headers the system writes (VUR, conservation, unit value): what they hold is replaced. */
    computed: string[];
    /** The table has no reference column (#, No., Ref.): one is added, numbered. */
    addsRef: boolean;
    /** Rows that become installations. */
    rows: number;
  }
  | { ok: false; reason: string };

/**
 * How a table of the appraiser's in the construction section (video 7.4,
 * 21:53: a «Tabla configurable» with his installations) would be the
 * capture of the installations: its columns are known by their headers (#,
 * Descripción, Unidad, Cant., Edad, VUT, Mantenim.…). It needs at least its
 * description.
 */
export function captureLinkPlan(tableContent: TableContent | TableV2, kind: CaptureKind): CaptureLinkPlan {
  const table = ensureTableV2(tableContent);
  const display = getDisplayColumns(table);
  const known = captureColumns(display, kind, false);
  const taken = display.flatMap((column, index) => {
    const capture = known[index];
    return capture?.field ? [{ header: column.name.trim() || "(sin nombre)", field: FIELD_NAMES[capture.field] ?? capture.field }] : [];
  });
  const computed = display.flatMap((column, index) => (known[index]?.role === "computed" ? [column.name.trim()] : []));
  const fields = new Set(known.flatMap((capture) => (capture?.field ? [capture.field] : [])));
  if (!fields.has("description")) {
    return { ok: false, reason: "Para vincularla con Costos la tabla necesita una columna «Descripción» (y de preferencia #, Unidad, Cant., Edad y VUT)." };
  }
  const addsRef = !fields.has("ref");
  const linked = asLinkedCaptureTable(table as unknown as TableContent, kind, null);
  return { ok: true, taken, computed, addsRef, rows: readCapture(linked, kind, null).length };
}

/**
 * The table as the capture of a kind: marked, with a numbered reference
 * column first if it had none, and the figures of the system written.
 */
export function asLinkedCaptureTable(tableContent: TableContent, kind: CaptureKind, costs: Pick<CostCalculationDto, "constructions" | "installations"> | null): TableContent {
  let table = ensureTableV2(tableContent);
  const known = captureColumns(getDisplayColumns(table), kind, false);
  if (!known.some((capture) => capture?.role === "ref")) {
    let id = "numero";
    while (table.columns.some((column) => column.id === id)) id = `${id}-ref`;
    const columns = [{ id, name: "#" }, ...table.columns];
    const rows = table.rows.map((row) => ({ ...row, cells: { [id]: { kind: "value", value: "" } as TableCellV2, ...row.cells } }));
    table = { ...table, columns, rows };
  }
  const schema = { ...(table.schema ?? { zones: [] }), capture: { kind } as TableCaptureMarker };
  return normalizeCapture(asContent({ ...table, schema }, tableContent.title), costs);
}

/**
 * The construction section with a table of the appraiser's as the capture of
 * a kind: the capture table it had of that kind stays as the appraiser's,
 * unlinked (it keeps what it shows).
 */
export function withLinkedCaptureTable(
  section: AppSection, tableId: string, kind: CaptureKind, costs: Pick<CostCalculationDto, "constructions" | "installations"> | null, scope?: CaptureScope,
): AppSection {
  const previous = [...captureTablesOf(section, scope)].find(([, found]) => found === kind)?.[0];
  const change = (table: TableContent): TableContent => {
    if (table.id === tableId) return asLinkedCaptureTable(table, kind, costs);
    if (table.id !== previous) return table;
    const v2 = ensureTableV2(table);
    return { ...v2, schema: { ...(v2.schema ?? { zones: [] }), capture: { kind, unlinked: true } } } as unknown as TableContent;
  };
  return {
    ...section,
    blocks: section.blocks.map((block) => ({
      ...block,
      tables: block.tables.map(change),
      apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map(change) })),
    })),
  };
}

/** The section with each of its capture tables changed by `change`; the same section when none changes. */
export function withCaptureTables(section: AppSection, change: (table: TableContent, kind: CaptureKind) => TableContent, scope?: CaptureScope): AppSection {
  const captures = captureTablesOf(section, scope);
  if (!captures.size) return section;
  let changed = false;
  const tablesOf = (tables: TableContent[]) => {
    const next = tables.map((table) => {
      const kind = captures.get(table.id);
      if (!kind) return table;
      const updated = change(table, kind);
      if (updated !== table) changed = true;
      return updated;
    });
    return next.some((table, index) => table !== tables[index]) ? next : tables;
  };
  const blocks = section.blocks.map((block) => {
    const tables = tablesOf(block.tables);
    const apartados = block.apartados.map((apartado) => {
      const next = tablesOf(apartado.tables);
      return next === apartado.tables ? apartado : { ...apartado, tables: next };
    });
    return tables === block.tables && apartados.every((apartado, index) => apartado === block.apartados[index]) ? block : { ...block, tables, apartados };
  });
  return changed ? { ...section, blocks } : section;
}

/**
 * The section with the template's capture table of a kind, in its subbloque,
 * for a construction section that has none (its table was deleted, or the
 * valuation was created without it): it goes in the template's block if the
 * section has it, else in the first block (types) or the last one
 * (installations). The next reading of the cost approach fills it.
 */
export function withTemplateCaptureTable(section: AppSection, kind: CaptureKind): AppSection {
  if (findCaptureTable(section, kind)) return section;
  const templateBlock = construccionSection.blocks.find((block) => block.apartados.some((apartado) => apartado.tables.some((table) => captureKindOf(table) === kind)));
  const templateApartado = templateBlock?.apartados.find((apartado) => apartado.tables.some((table) => captureKindOf(table) === kind));
  if (!templateBlock || !templateApartado) return section;
  if (!section.blocks.length) return { ...section, blocks: [structuredClone({ ...templateBlock, apartados: [templateApartado] })] };
  const index = Math.max(0, section.blocks.findIndex((block) => block.id === templateBlock.id));
  const at = section.blocks.some((block) => block.id === templateBlock.id) ? index : kind === "types" ? 0 : section.blocks.length - 1;
  const taken = new Set(section.blocks.flatMap((block) => block.apartados.map((apartado) => apartado.id)));
  let id = templateApartado.id;
  while (taken.has(id)) id = `${id}-captura`;
  const apartado = { ...structuredClone(templateApartado), id };
  return { ...section, blocks: section.blocks.map((block, position) => (position === at ? { ...block, apartados: [...block.apartados, apartado] } : block)) };
}

/** The capture table of a kind in the section, if it has one. */
export function findCaptureTable(section: AppSection, kind: CaptureKind, scope?: CaptureScope): TableContent | null {
  const captures = captureTablesOf(section, scope);
  for (const block of section.blocks) {
    for (const container of [block, ...block.apartados]) {
      const table = container.tables.find((item) => captures.get(item.id) === kind);
      if (table) return table;
    }
  }
  return null;
}

/**
 * The construction section with its capture tables following the cost
 * calculation: a table saved before becomes the capture, and each one takes
 * what the server changed since `synced` (by kind). Unlinked tables are left
 * as the appraiser has them.
 */
export function withConstructionTables(
  section: AppSection,
  calculation: CostCalculationDto,
  synced: Partial<Record<CaptureKind, SyncedItem[] | null>> = {},
  scope?: CaptureScope,
): AppSection {
  return withCaptureTables(section, (table, kind) => {
    const converted = asCaptureTable(table, calculation);
    if (converted !== table) return converted;
    return mergeCapture(table, serverItems(kind, calculation), synced[kind] ?? null, calculation);
  }, scope);
}

/* ------------------------------------------------------------------ */
/*  The capture wherever its table is (video 10.2, 09:41)              */
/* ------------------------------------------------------------------ */

/**
 * The capture tables of the whole valuation, by id: of each kind, one. The
 * table is what counts, not the section it is in (video 10.2, 09:41: «no se
 * tiene que regir por la pestaña, tiene que regirse por la tabla»): a land
 * valuation without the construction section keeps its installations in
 * INFO. TERRENO, and moving or deleting a section does not break the cost
 * approach. Of each kind, the table marked and linked first, else the first
 * one, in the order of the document; the sections of the calculations are
 * not searched (their tables are the calculation's).
 */
export type CaptureScope = ReadonlyMap<string, CaptureKind>;

const CALCULATION_SECTIONS = new Set(["COSTOS", "MERCADO_VENTA", "MERCADO_RENTAS", "INGRESOS", "METODOS_ALTERNATIVOS", "HOMOLOGACION", "INDIRECTOS", "CONCLUSIONES", "CROQUIS_COMPARABLES"]);

/**
 * The sections whose tables may be the capture of the cost approach: every
 * one but the calculations' and the ones deleted (video 10.2, 06:22: he
 * deleted INF. CONSTRUCCIÓN and its tables still were the capture).
 */
export const captureSectionsOf = (sections: readonly AppSection[]) =>
  sections.filter((section) => !section.removed && !CALCULATION_SECTIONS.has(getCanonicalSectionKey(section.id)));

export function captureScopeOf(sections: readonly AppSection[]): CaptureScope {
  const tables = captureSectionsOf(sections).flatMap(tablesIn);
  const scope = new Map<string, CaptureKind>();
  for (const kind of ["types", "installations"] as const) {
    const ofKind = tables.filter((table) => captureKindOf(table) === kind);
    const chosen = ofKind.find((table) => isCaptureMarked(table) && !isCaptureUnlinked(table)) ?? ofKind[0];
    if (chosen) scope.set(chosen.id, kind);
  }
  return scope;
}

/** The section that holds the capture table of a kind; none when the valuation has no such table. */
export function captureSectionOf(sections: readonly AppSection[], kind: CaptureKind, scope: CaptureScope = captureScopeOf(sections)): AppSection | undefined {
  return captureSectionsOf(sections).find((section) => findCaptureTable(section, kind, scope) !== null);
}

const plainTitle = (text: string | undefined) => (text ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const INSTALLATIONS_TITLE = /instalaciones especiales|elementos accesorios|obras complementarias/;

/**
 * A table of the appraiser's that lists the special installations (#,
 * Descripción, Unidad, Cant.…) under a title that says so (his «Tabla
 * configurable» in the subbloque «INSTALACIONES ESPECIALES, ELEMENTOS
 * ACCESORIOS Y OBRAS COMPLEMENTARIAS» of INFO. TERRENO, video 10.2, 08:36):
 * the cost approach takes it as its capture while the valuation has no other
 * (the workspace links it as «Vincular con Costos» does). Null while there is
 * a capture of the installations, or no such table.
 */
export function installationsTableToLink(sections: readonly AppSection[], scope: CaptureScope = captureScopeOf(sections)): string | null {
  if ([...scope.values()].includes("installations")) return null;
  return ownTableToLink(sections, "installations", INSTALLATIONS_TITLE);
}

const TYPES_TITLE = /tipos? de (las )?construcci/;

/**
 * The same for the construction types (video 10.5, 00:25: his base valuation
 * had a «Tabla configurable» with Ref., Tipo, Clasificación, Calidad, Edad,
 * VUT and Sup. under «IV.2 TIPOS DE CONSTRUCCIONES, CALIDADES Y
 * CLASIFICACIONES», not the template's table, and B) took nothing until he
 * pressed «Vincular con Costos»): a table of his that lists types by its
 * headers, in INF. CONSTRUCCIÓN or under a title of construction types, with
 * at least one type written, while the valuation has no capture of the types
 * or one with none written. The workspace links it only when every type the
 * cost approach has is in it, so nothing leaves the calculation.
 */
export function typesTableToLink(sections: readonly AppSection[], scope: CaptureScope = captureScopeOf(sections)): string | null {
  const current = [...scope].find(([, kind]) => kind === "types")?.[0];
  if (current) {
    const table = captureSectionsOf(sections).flatMap(tablesIn).find((item) => item.id === current);
    if (table && readCapture(table, "types", null).length) return null;
  }
  return ownTableToLink(sections, "types", TYPES_TITLE, (table) => readCapture(asLinkedCaptureTable(table, "types", null), "types", null).length > 0);
}

/** The first table of the appraiser's (never a capture, linked or not) that lists a kind where its capture would be: in INF. CONSTRUCCIÓN or under a title that names it. */
function ownTableToLink(sections: readonly AppSection[], kind: CaptureKind, titles: RegExp, accept: (table: TableContent) => boolean = () => true): string | null {
  for (const section of captureSectionsOf(sections)) {
    const construction = getCanonicalSectionKey(section.id) === "CONSTRUCCION";
    for (const block of section.blocks) {
      for (const container of [block, ...block.apartados]) {
        const titled = construction || titles.test(plainTitle(block.title)) || titles.test(plainTitle(container.title));
        const table = container.tables.find((item) => !isCaptureMarked(item) && captureKindOf(item) === null && ownTableKind(item) === kind
          && (titled || titles.test(plainTitle(item.title))) && accept(item));
        if (table) return table.id;
      }
    }
  }
  return null;
}

/** The capture table of a kind and the section it is in, linked or not; none when the valuation has no such table. */
export function captureOf(sections: readonly AppSection[], kind: CaptureKind, scope: CaptureScope = captureScopeOf(sections)): { table: TableContent; section: AppSection } | null {
  for (const section of captureSectionsOf(sections)) {
    const table = findCaptureTable(section, kind, scope);
    if (table) return { table, section };
  }
  return null;
}

/** A table that can be picked from the cost approach as the capture of a kind, and where it is. */
export type CaptureChoice = { id: string; title: string; place: string; sectionId: string; table: TableContent };

/**
 * The tables the cost approach offers in «Vincular con la tabla de
 * construcciones / de instalaciones especiales…» (video 10.5, 00:50): of any
 * section that is not a calculation's nor deleted, the tables that list
 * construction types by their headers (or were the capture of the types);
 * for the installations, the ones that list them or have a «Descripción»
 * and list no types.
 */
export function captureChoices(sections: readonly AppSection[], kind: CaptureKind): CaptureChoice[] {
  return captureSectionsOf(sections).flatMap((section) => {
    const sectionName = (section.label || section.title).trim();
    return section.blocks.flatMap((block) => [block, ...block.apartados].flatMap((container) => container.tables.flatMap((table): CaptureChoice[] => {
      const own = captureKindOf(table) ?? ownTableKind(table);
      const fits = kind === "types" ? own === "types" : own === "installations" || (own === null && captureLinkPlan(table, "installations").ok);
      if (!fits) return [];
      const place = [sectionName, block.title.trim(), container === block ? "" : container.title.trim()].filter(Boolean).join(" › ");
      return [{ id: table.id, title: table.title.trim() || "Tabla sin título", place, sectionId: section.id, table }];
    })));
  });
}

/** The section with a capture table linked again with the cost approach, or unlinked from it (it stays as the appraiser's, as it is). */
export function withCaptureLinked(section: AppSection, tableId: string, kind: CaptureKind, linked: boolean): AppSection {
  if (!tablesIn(section).some((table) => table.id === tableId)) return section;
  const change = (table: TableContent): TableContent => {
    if (table.id !== tableId) return table;
    const v2 = ensureTableV2(table);
    return { ...v2, schema: { ...(v2.schema ?? { zones: [] }), capture: { kind, ...(linked ? {} : { unlinked: true }) } } } as unknown as TableContent;
  };
  return {
    ...section,
    blocks: section.blocks.map((block) => ({
      ...block,
      tables: block.tables.map(change),
      apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map(change) })),
    })),
  };
}

/**
 * The tables that can be linked with the cost approach («Vincular con
 * Costos»): any other table of the construction section, as always, and in
 * any other section one that lists types or installations by its headers.
 */
export function linkableTablesAcross(sections: readonly AppSection[], scope: CaptureScope = captureScopeOf(sections)): Set<string> {
  return new Set(captureSectionsOf(sections).flatMap((section) => {
    const construction = getCanonicalSectionKey(section.id) === "CONSTRUCCION";
    return tablesIn(section).flatMap((table) => (scope.has(table.id) || (!construction && !ownTableKind(table)) ? [] : [table.id]));
  }));
}

/** The sections that may hold the capture, each changed by `change`: the same list when none changes. */
export function withCaptureSections(sections: AppSection[], change: (section: AppSection) => AppSection): AppSection[] {
  const eligible = new Set(captureSectionsOf(sections));
  let changed = false;
  const next = sections.map((section) => {
    if (!eligible.has(section)) return section;
    const updated = change(section);
    if (updated !== section) changed = true;
    return updated;
  });
  return changed ? next : sections;
}
