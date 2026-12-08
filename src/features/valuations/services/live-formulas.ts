/**
 * Live formulas of the calculation panels: a numeric field that reads a
 * concept or a cell of the valuation ("=[Medidas y colindancias]!B1*2")
 * follows it, as a formula of the document's tables does.
 *
 * Stored: the formula with each reference written as a tag that names what
 * it reads by id and carries the number it read last,
 *
 *   =[Superficie total de terreno]*2   →  ={c:concept-7|1250}*2
 *   =[Lotes]!B1+[Lotes]!B2             →  ={t:table-3:row-1:col-2|600}+{t:table-3:row-2:col-2|650}
 *
 * so renaming or moving what it reads keeps the reference, and everything
 * that computed the formulas with values of before ("=1250*2": the panels,
 * the server's check, the memory) still computes it: the free formula reads
 * a tag as its last number (free-formula.ts, `withLastReadValues`). A
 * formula without tags is one of before, or plain arithmetic, and stays as
 * it is.
 *
 * Resolving reads every reference again against the document. A reference
 * to a column or a row deleted gives no number, as a spreadsheet's #REF!
 * (video 9.3, 11:16): the tag drops the number it read and the field counts
 * as empty until the formula is corrected or the deletion undone. A concept
 * or a whole table not found, a value without a
 * number, or a figure that the field feeds (a circular reference: the cost
 * approach reading the concluded value), keeps the last number and says why;
 * nothing is blocked.
 *
 * A field that sits in a cell of its calculation's pages (`FormulaCellPlace`)
 * reads the other cells of those pages as a spreadsheet does (video 9.3,
 * 06:00: FRe =Cons*Edad*Mant*Columna): each with all its decimals, and only a
 * cell that is calculated with the field itself is circular, followed cell by
 * cell through the formulas (`CalculatedFigure`). A cell still empty leaves
 * the formula waiting for it («pendiente»): it is kept, and the field counts
 * as if nothing was typed in it until that cell has its number.
 * Pure TypeScript.
 */
import { isConclusionCalculatedConcept } from "../calculation/conclusion-document";
import { LIVE_REFERENCE_TAG, isPendingFormula, parseDecimal, roundDecimal, withLastReadValues } from "../calculation/free-formula";
import { COMPARABLE_TYPES, factorKey, NUMERIC_CHARACTERISTICS, type ComparableDto, type ComparableType } from "../calculation/market-types";
import { goalView, withMethodView, type StatisticalCalculationDto, type StatisticalComparableDto, type StatisticalSettingsDto } from "../calculation/statistical-types";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { capturedFormulaText, cellNumber, formulaNumber, spanCells } from "./formula-reference-values";
import { cellReferenceText, compileFormula, conceptReferenceText, formulaToText, MISSING_REFERENCE_TEXT, type FormulaIndex } from "./formula-references";
import { getDisplayColumns, type CalculatedFigure, type FormulaExpression, type FormulaOperand, type TableV2 } from "./table";
import { referenceKey } from "./table-formula-engine";
import { conceptSourceValue } from "./valuation-formulas";

/* ================================================================== */
/*  WHO CALCULATES WHAT                                                */
/* ================================================================== */

/** A calculation of the valuation: the one a panel field belongs to, or the one that wrote a figure of the document. */
export type LiveFormulaOwner =
  | `MERCADO:${ComparableType}`
  | `ESTADISTICO:${ComparableType}`
  | "CONSTRUCCIONES"
  | "COSTOS"
  | "INGRESOS"
  | "MAQUINARIA"
  | "CONCLUSION";

/** The calculation of a field: one, or the ones a panel may be (the market section holds the land and the buildings markets). */
export type LiveFormulaOwners = LiveFormulaOwner | readonly LiveFormulaOwner[] | null | undefined;

/** What each calculation feeds when it changes, as the server chains them (market.service.ts `recomputeDependents`). */
const FEEDS: Partial<Record<LiveFormulaOwner, LiveFormulaOwner[]>> = {
  "MERCADO:TERRENO_VENTA": ["COSTOS", "CONCLUSION", "ESTADISTICO:TERRENO_VENTA"],
  "MERCADO:INMUEBLE_VENTA": ["CONCLUSION", "ESTADISTICO:INMUEBLE_VENTA"],
  "MERCADO:INMUEBLE_RENTA": ["INGRESOS", "ESTADISTICO:INMUEBLE_RENTA"],
  // In a land valuation the land rents are the income approach's (video 10.2, 20:42).
  "MERCADO:TERRENO_RENTA": ["INGRESOS", "ESTADISTICO:TERRENO_RENTA"],
  CONSTRUCCIONES: ["COSTOS"],
  COSTOS: ["CONCLUSION"],
  INGRESOS: ["CONCLUSION"],
  MAQUINARIA: ["CONCLUSION"],
};

/**
 * The calculation of the panel of a section (by canonical key). A market
 * section holds several markets: each market's panel names its own
 * (`MERCADO:<tipo>`, market-calculation-panel.tsx), so the section names
 * none and a field of the buildings market that reads the cost pages is not
 * taken for circular.
 */
export function sectionLiveFormulaOwner(sectionKey: string, machinery: boolean): LiveFormulaOwners {
  if (machinery && (sectionKey === "COSTOS" || sectionKey === "MERCADO_VENTA")) return "MAQUINARIA";
  switch (sectionKey) {
    case "COSTOS":
      return "COSTOS";
    case "CONSTRUCCION":
      return "CONSTRUCCIONES";
    case "INGRESOS":
      return "INGRESOS";
    case "CONCLUSIONES":
      return "CONCLUSION";
    default:
      return null;
  }
}

/** Every calculation that changes when `owner` changes, itself included. */
export function downstreamOf(owners: Iterable<LiveFormulaOwner>): Set<LiveFormulaOwner> {
  const reached = new Set<LiveFormulaOwner>();
  const pending = [...owners];
  while (pending.length) {
    const owner = pending.pop() as LiveFormulaOwner;
    if (reached.has(owner)) continue;
    reached.add(owner);
    pending.push(...(FEEDS[owner] ?? []));
  }
  return reached;
}

/** The cell of a calculation's pages a field sits in. */
export type FormulaCellPlace = { tableId: string; rowId: string; columnId: string };

const ownersOf = (owner: LiveFormulaOwners): readonly LiveFormulaOwner[] => (typeof owner === "string" ? [owner] : owner ?? []);

/** The figure of a cell of the field's own calculation, as its pages hold it while it is captured; undefined for any other cell. */
function ownFigure(reference: LiveReference, index: FormulaIndex, owners: readonly LiveFormulaOwner[]): CalculatedFigure | undefined {
  if (reference.kind !== "cell") return undefined;
  const entry = index.tableById.get(reference.tableId);
  if (!entry || !blockProducers(entry.blockId).some((producer) => owners.includes(producer))) return undefined;
  const cell = entry.table.rows.find((row) => row.id === reference.rowId)?.cells[reference.columnId];
  return cell?.kind === "value" ? cell.calc : undefined;
}

/**
 * Whether what a reference reads is calculated with the field of the cell
 * `home`: that cell itself, a figure of another calculation the field feeds,
 * or a cell of its own pages whose formula comes back to it.
 */
function comesFromCell(reference: LiveReference, home: FormulaCellPlace, index: FormulaIndex, owners: readonly LiveFormulaOwner[], fed: Set<LiveFormulaOwner>): boolean {
  const seen = new Set<string>();
  const visit = (next: LiveReference): boolean => {
    const key = next.kind === "concept" ? `c:${referenceKey(next.conceptId)}` : `t:${next.tableId}:${next.rowId}:${next.columnId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    if (next.kind === "concept") {
      const entry = index.conceptById.get(referenceKey(next.conceptId));
      if (!entry) return false;
      if (blockProducers(entry.blockId).some((producer) => fed.has(producer))) return true;
      if (!entry.concept.calculationUnlinked && isConclusionCalculatedConcept(getCanonicalSectionKey(entry.sectionId), entry.concept) && fed.has("CONCLUSION")) return true;
      return follow(operandsOf(entry.concept.formula?.expression), null);
    }
    if (next.tableId === home.tableId && next.rowId === home.rowId && next.columnId === home.columnId) return true;
    const entry = index.tableById.get(next.tableId);
    if (!entry) return false;
    const place = { id: entry.id, table: entry.table };
    const cell = entry.table.rows.find((row) => row.id === next.rowId)?.cells[next.columnId];
    if (cell?.kind === "formula") return follow(operandsOf(cell.formula?.expression), place);
    const producers = blockProducers(entry.blockId);
    if (producers.some((producer) => owners.includes(producer))) {
      const calc = cell?.calc;
      if (calc) {
        if (calc.typed !== undefined && calc.typed !== null) return tagsOf(calc.typed, next).some((tag) => tag.reference !== null && visit(tag.reference));
        return calc.typed === undefined && follow(operandsOf(calc.formula?.expression), place);
      }
      // A column or a row of the appraiser's own holds what he wrote; a figure the pages say nothing of may come from anything.
      const source = entry.table.schema?.generated?.source;
      const written = !source || (source.columns.some((column) => column.id === next.columnId) && source.rows.some((row) => row.id === next.rowId));
      return written;
    }
    return producers.some((producer) => fed.has(producer));
  };
  const follow = (operands: FormulaOperand[], place: { id: string; table: TableV2 } | null) =>
    operands.some((operand) => operandReferences(operand, index, place).some(visit));
  return visit(reference);
}

/** The calculation that writes a generated block, by its id (motor-costos-…, motor-mercado-terreno_venta-…). */
function blockProducers(blockId: string): LiveFormulaOwner[] {
  const id = blockId.toLowerCase();
  if (!id.startsWith("motor-")) return [];
  const typed = (prefix: "mercado" | "estadistico") =>
    COMPARABLE_TYPES.filter((type) => id.startsWith(`motor-${prefix}-${type.toLowerCase()}`))
      .map((type) => `${prefix === "mercado" ? "MERCADO" : "ESTADISTICO"}:${type}` as LiveFormulaOwner);
  if (id.startsWith("motor-mercado-")) return typed("mercado");
  if (id.startsWith("motor-estadistico-")) return typed("estadistico");
  if (id.startsWith("motor-anexo-factores")) return COMPARABLE_TYPES.map((type) => `MERCADO:${type}` as const);
  if (id.startsWith("motor-costos")) return ["COSTOS"];
  if (id.startsWith("motor-ingresos")) return ["INGRESOS"];
  if (id.startsWith("motor-maquinaria")) return ["MAQUINARIA"];
  return [];
}

/** The references of a stored formula of the document, wherever they sit in it. */
function operandsOf(expression: FormulaExpression | undefined, found: FormulaOperand[] = [], depth = 0): FormulaOperand[] {
  if (!expression || typeof expression !== "object" || depth > 200) return found;
  if (expression.type === "operand" && expression.operand) found.push(expression.operand);
  if (expression.type === "binary" || expression.type === "compare") {
    operandsOf(expression.left, found, depth + 1);
    operandsOf(expression.right, found, depth + 1);
  }
  if (expression.type === "function" && Array.isArray(expression.args)) for (const arg of expression.args) operandsOf(arg, found, depth + 1);
  return found;
}

/**
 * The calculations whose figures a concept or a cell shows: the one that
 * wrote it (a generated block, a concept the conclusion fills) and, through
 * its own formula, the ones of what it reads.
 */
function producersOf(reference: LiveReference, index: FormulaIndex, seen = new Set<string>()): Set<LiveFormulaOwner> {
  const producers = new Set<LiveFormulaOwner>();
  const key = reference.kind === "concept" ? `c:${reference.conceptId}` : `t:${reference.tableId}:${reference.rowId}:${reference.columnId}`;
  if (seen.has(key)) return producers;
  seen.add(key);
  const follow = (operands: FormulaOperand[], home: { id: string; table: TableV2 } | null) => {
    for (const operand of operands) {
      for (const next of operandReferences(operand, index, home)) for (const producer of producersOf(next, index, seen)) producers.add(producer);
    }
  };
  if (reference.kind === "concept") {
    const entry = index.conceptById.get(referenceKey(reference.conceptId));
    if (!entry) return producers;
    for (const producer of blockProducers(entry.blockId)) producers.add(producer);
    if (!entry.concept.calculationUnlinked && isConclusionCalculatedConcept(getCanonicalSectionKey(entry.sectionId), entry.concept)) producers.add("CONCLUSION");
    follow(operandsOf(entry.concept.formula?.expression), null);
    return producers;
  }
  const entry = index.tableById.get(reference.tableId);
  if (!entry) return producers;
  for (const producer of blockProducers(entry.blockId)) producers.add(producer);
  const cell = entry.table.rows.find((row) => row.id === reference.rowId)?.cells[reference.columnId];
  if (cell?.kind === "formula") follow(operandsOf(cell.formula?.expression), { id: entry.id, table: entry.table });
  return producers;
}

/** The single values an operand of a document formula reads. */
function operandReferences(operand: FormulaOperand, index: FormulaIndex, home: { id: string; table: TableV2 } | null): LiveReference[] {
  const tableOf = (tableId: string | undefined) => {
    if (!tableId || tableId === home?.id) return home;
    const entry = index.tableById.get(tableId);
    return entry ? { id: entry.id, table: entry.table } : null;
  };
  const cells = (place: { id: string; table: TableV2 } | null, list: Array<{ rowId: string; columnId: string }> | null) =>
    place && list ? list.map((cell): LiveReference => ({ kind: "cell", tableId: place.id, rowId: cell.rowId, columnId: cell.columnId })) : [];
  switch (operand.type) {
    case "concept":
      return [{ kind: "concept", conceptId: String(operand.conceptId) }];
    case "cell":
      return cells(tableOf(operand.tableId), [operand]);
    case "span": {
      const place = tableOf(operand.tableId);
      return cells(place, place ? spanCells(place.table, operand.from, operand.to) : null);
    }
    case "range":
      return cells(home, operand.cells);
    case "row":
      return cells(home, home ? getDisplayColumns(home.table).map((column) => ({ rowId: operand.rowId, columnId: column.id })) : null);
    case "column":
      return cells(home, home?.table.rows.map((row) => ({ rowId: row.id, columnId: operand.columnId })) ?? null);
    default:
      return [];
  }
}

/* ================================================================== */
/*  TAGS                                                               */
/* ================================================================== */

export type LiveReference =
  | { kind: "concept"; conceptId: string }
  | { kind: "cell"; tableId: string; rowId: string; columnId: string };

const encode = (id: string) => encodeURIComponent(id);
const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/**
 * A figure of the field's own calculation with all its decimals: rounded to
 * six, the formula the system already used would give another peso.
 */
function exactNumber(value: number) {
  const text = roundDecimal(Math.abs(value), 12).toFixed(12).replace(/\.?0+$/, "");
  return value < 0 ? `(-${text})` : text;
}

/**
 * The row of the field itself, in its own table: the formula follows its row
 * when the calculation numbers its rows again or gives them another id.
 */
const OWN_ROW = "@";

/** `listed`: one cell of a range, left out of it while it is empty. `home`: the cell of the field, whose row is its own. */
function tagOf(reference: LiveReference, value: number | null, options: { exact?: boolean; listed?: boolean; home?: FormulaCellPlace | null } = {}) {
  const own = reference.kind === "cell" && options.home?.tableId === reference.tableId && options.home.rowId === reference.rowId;
  const ref = reference.kind === "concept"
    ? `c:${encode(reference.conceptId)}`
    : `${options.listed ? "b" : "t"}:${[reference.tableId, own ? OWN_ROW : reference.rowId, reference.columnId].map((part) => (part === OWN_ROW ? part : encode(part))).join(":")}`;
  return `{${ref}|${value === null ? "" : options.exact ? exactNumber(value) : formulaNumber(value)}}`;
}

function referenceOfTag(kind: string, ref: string, home?: FormulaCellPlace | null): LiveReference | null {
  if (kind === "c") return ref ? { kind: "concept", conceptId: decode(ref) } : null;
  if (kind !== "t" && kind !== "b") return null;
  const [tableId, rowId, columnId] = ref.split(":").map(decode);
  if (!tableId || !rowId || !columnId) return null;
  if (rowId !== OWN_ROW) return { kind: "cell", tableId, rowId, columnId };
  return home?.tableId === tableId ? { kind: "cell", tableId, rowId: home.rowId, columnId } : null;
}

type Tag = { text: string; reference: LiveReference | null; last: number | null };

function tagsOf(text: string, home?: FormulaCellPlace | null): Tag[] {
  return [...text.matchAll(LIVE_REFERENCE_TAG)].map((match) => ({
    text: match[0],
    reference: referenceOfTag(match[1], match[2], home),
    last: parseDecimal(match[3]),
  }));
}

/** Whether a stored formula reads the valuation (it has references to follow). */
export function hasLiveReferences(text: string | null | undefined): boolean {
  return Boolean(text?.includes("{")) && tagsOf(text as string).length > 0;
}

/** Nothing is written where a reference reads (not a text): a formula may wait for it. */
function isBlank(reference: LiveReference, index: FormulaIndex): boolean {
  if (reference.kind === "concept") return (index.conceptById.get(referenceKey(reference.conceptId))?.concept.value ?? "x").trim() === "";
  const cell = index.tableById.get(reference.tableId)?.table.rows.find((row) => row.id === reference.rowId)?.cells[reference.columnId];
  return !cell || (cell.kind === "value" && (cell.calc ? cell.calc.value === null : ["", "—"].includes(cell.value.trim())));
}

/** The number a reference reads in the document today; null when it has none, undefined when it is gone. */
function currentValue(reference: LiveReference, index: FormulaIndex, owners: readonly LiveFormulaOwner[] = []): number | null | undefined {
  if (reference.kind === "concept") {
    const entry = index.conceptById.get(referenceKey(reference.conceptId));
    if (!entry) return undefined;
    const read = conceptSourceValue(entry.concept);
    return read.kind === "number" ? read.value : null;
  }
  const entry = index.tableById.get(reference.tableId);
  if (!entry || !entry.table.rows.some((row) => row.id === reference.rowId) || !entry.table.columns.some((column) => column.id === reference.columnId)) return undefined;
  const own = ownFigure(reference, index, owners);
  return own ? own.value : cellNumber(entry.table, reference.rowId, reference.columnId);
}

/** How the appraiser reads a reference: [Concepto], [Tabla]!B3 or, in its own table, B3; #REF! once it is gone. */
function referenceText(reference: LiveReference | null, index: FormulaIndex, homeTableId?: string): string {
  if (!reference) return MISSING_REFERENCE_TEXT;
  if (reference.kind === "concept") return conceptReferenceText(index, reference.conceptId) ?? MISSING_REFERENCE_TEXT;
  const entry = index.tableById.get(reference.tableId);
  return (entry && cellReferenceText(index, entry.id, entry.table, reference.rowId, reference.columnId, homeTableId)) ?? MISSING_REFERENCE_TEXT;
}

/* ================================================================== */
/*  WRITING, READING AND RESOLVING                                     */
/* ================================================================== */

export type LiveFormulaText = { ok: true; text: string } | { ok: false; message: string };

/**
 * What a panel field keeps of a formula typed in it. With references to the
 * valuation, the formula with its tags ("=[Superficie]*2" kept as
 * "={c:…|1250}*2"); without them, as before (capturedFormulaText): plain
 * arithmetic as typed. A reference to a text answers with the reason; one to
 * a cell still empty stays, waiting for it, where the field takes pending
 * formulas (`pending`). `home`: the cell of the field, whose table needs no name.
 */
export function liveFormulaText(
  typed: string,
  index: FormulaIndex,
  options: { home?: FormulaCellPlace | null; owner?: LiveFormulaOwners; pending?: boolean } = {},
): LiveFormulaText {
  const home = options.home ? index.tableById.get(options.home.tableId) : undefined;
  const place = home ? { id: home.id, table: home.table } : null;
  const owners = ownersOf(options.owner);
  // A stored live formula pasted or copied along a row reads as the appraiser writes it.
  const text = hasLiveReferences(typed) ? readableFormulaText(typed, index, options.home) : typed;
  const compiled = compileFormula(text, { index, ...(place ? { table: place.table } : {}) });
  if (!compiled.ok) return place ? { ok: false, message: compiled.message } : capturedFormulaText(text, index);
  let missing: string | null = null;
  let empty: string | null = null;
  let circular: string | null = null;
  let referenced = false;
  const fed = downstreamOf(owners);
  const tagged = formulaToText(compiled.formula, {
    index,
    ...(place ? { table: place.table } : {}),
    referenceValue: (operand) => {
      const references = operandReferences(operand, index, place);
      if (!references.length) return null;
      referenced = true;
      const listed = operand.type !== "cell" && operand.type !== "concept";
      const tags = references.map((reference) => {
        const value = currentValue(reference, index, owners);
        const own = ownFigure(reference, index, owners) !== undefined;
        if (own && options.home && comesFromCell(reference, options.home, index, owners, fed)) circular ??= referenceText(reference, index, place?.id);
        if (typeof value === "number") return tagOf(reference, value, { exact: own, listed, home: options.home });
        if (listed) return tagOf(reference, null, { listed, home: options.home });
        if (value === null && isBlank(reference, index)) empty ??= referenceText(reference, index, place?.id);
        else missing ??= referenceText(reference, index, place?.id);
        return tagOf(reference, null, { home: options.home });
      });
      return tags.join("; ");
    },
  });
  // Plain arithmetic stays as typed, as before.
  if (!referenced) return capturedFormulaText(text, index);
  if (missing) return { ok: false, message: `${missing} no tiene un número: la fórmula no se puede calcular.` };
  if (circular) return { ok: false, message: `Referencia circular: ${circular} se calcula con esta misma celda. Quítala de la fórmula.` };
  if (empty && !options.pending) return { ok: false, message: `${empty} está vacía: escribe primero su número y vuelve a aplicar la fórmula.` };
  return { ok: true, text: `=${tagged}` };
}

/** The formula as the appraiser reads and corrects it: "=[Superficie]*2", "=I1*J1" in its own table. A formula without references, as stored. */
export function readableFormulaText(text: string, index: FormulaIndex, home?: FormulaCellPlace | null): string {
  if (!hasLiveReferences(text)) return text;
  return text.replace(LIVE_REFERENCE_TAG, (_tag, kind: string, ref: string) => referenceText(referenceOfTag(kind, ref, home), index, home?.tableId));
}

/** The formula the calculation computes a cell of its pages with, as the appraiser reads it: "=I1*J1*K1"; null without one. */
export function systemFormulaText(home: FormulaCellPlace | null | undefined, index: FormulaIndex): string | null {
  const entry = home ? index.tableById.get(home.tableId) : undefined;
  const cell = entry?.table.rows.find((row) => row.id === home!.rowId)?.cells[home!.columnId];
  if (!entry || cell?.kind !== "value" || !cell.calc?.formula) return null;
  const text = formulaToText(cell.calc.formula, { index, table: entry.table });
  // A column it reads was taken out of the table: there is nothing to show of it.
  return text.includes(MISSING_REFERENCE_TEXT) ? null : `=${text}`;
}

/** The formula with the numbers it read last: "=1250*2". */
export const formulaWithLastValues = (text: string) => withLastReadValues(text);

export type LiveFormulaProblem = {
  kind: "broken" | "empty" | "circular" | "pending";
  /** The reference as the appraiser reads it. */
  reference: string;
  /** The number kept. */
  last: number | null;
};

export type ResolvedLiveFormula = {
  /** The formula with the numbers its references read today (the stored one where a reference has a problem). */
  text: string;
  /** Whether a number changed. */
  changed: boolean;
  problems: LiveFormulaProblem[];
};

/**
 * The formula read again against the document. `owner` is the calculation
 * the field belongs to: a reference to a figure it produces, directly or
 * through what depends on it, is circular and keeps its last number. With the
 * cell the field sits in (`home`), only what is calculated with that cell.
 */
export function resolveLiveFormula(text: string, index: FormulaIndex, owner?: LiveFormulaOwners, home?: FormulaCellPlace | null): ResolvedLiveFormula {
  if (!hasLiveReferences(text)) return { text, changed: false, problems: [] };
  const owners = ownersOf(owner);
  const inPages = Boolean(home && index.tableById.has(home.tableId));
  const fed = owners.length ? downstreamOf(owners) : null;
  const problems: LiveFormulaProblem[] = [];
  let changed = false;
  const resolved = text.replace(LIVE_REFERENCE_TAG, (tag: string, kind: string, ref: string, lastText: string) => {
    const reference = referenceOfTag(kind, ref, home);
    const last = parseDecimal(lastText);
    const shown = referenceText(reference, index, inPages ? home?.tableId : undefined);
    // What it read is gone (#REF!): as in a spreadsheet the formula gives no number until it is corrected.
    // The tag keeps where it pointed, so undoing the deletion brings the value back. Only where the
    // deletion is certain: a cell of a table the document still has (its column or row was taken out);
    // a concept or a table not found keeps its last number, since a document still loading has none
    // of them either.
    const broken = () => {
      const certain = reference?.kind === "cell" && index.tableById.has(reference.tableId);
      problems.push({ kind: "broken", reference: shown, last: certain ? null : last });
      if (!certain || last === null) return tag;
      changed = true;
      return tag.replace(/\|[^{}|]*\}$/, "|}");
    };
    if (!reference) return broken();
    if (inPages && currentValue(reference, index, owners) === undefined) return broken();
    const circular = fed && (inPages ? comesFromCell(reference, home!, index, owners, fed) : [...producersOf(reference, index)].some((producer) => fed.has(producer)));
    if (circular) {
      problems.push({ kind: "circular", reference: shown, last });
      return tag;
    }
    const own = ownFigure(reference, index, owners) !== undefined;
    const value = currentValue(reference, index, owners);
    if (value === undefined) return broken();
    if (value === null) {
      // A cell of a range, or one it was already waiting for.
      if (kind === "b") {
        if (last !== null) changed = true;
        return tagOf(reference, null, { listed: true, home: inPages ? home : null });
      }
      if (last === null || (inPages && isBlank(reference, index))) {
        problems.push({ kind: "pending", reference: shown, last: null });
        // In its own pages an emptied cell leaves the formula waiting for it: a number that is no longer there does not count.
        if (last !== null) changed = true;
        return tagOf(reference, null, { home: inPages ? home : null });
      }
      problems.push({ kind: "empty", reference: shown, last });
      return tag;
    }
    const next = tagOf(reference, value, { exact: own, listed: kind === "b", home: inPages ? home : null });
    const written = own ? exactNumber : formulaNumber;
    if (next !== tag && (last === null || written(last) !== written(value))) changed = true;
    return next;
  });
  return { text: changed ? resolved : text, changed, problems };
}

/**
 * The formula with the cells it reads where the calculation moved them: a
 * column among its factors added or taken out, a row with another number.
 * `to` gives the place of a cell now; the cell itself when it did not move.
 */
export function withReferencesMoved(text: string, to: (cell: FormulaCellPlace) => FormulaCellPlace): string {
  if (!text.includes("{")) return text;
  return text.replace(LIVE_REFERENCE_TAG, (tag: string, kind: string, ref: string, last: string) => {
    if (kind === "c") return tag;
    const [tableId, rowId, columnId] = ref.split(":").map(decode);
    if (!tableId || !rowId || !columnId) return tag;
    const cell = { tableId, rowId, columnId };
    const next = to(cell);
    if (next.tableId === tableId && next.rowId === rowId && next.columnId === columnId) return tag;
    return `{${kind}:${[next.tableId, next.rowId, next.columnId].map((part) => (part === OWN_ROW ? part : encode(part))).join(":")}|${last}}`;
  });
}

/** A reference to a column or a row deleted, that gives no number (#REF!). */
export const isMissingReference = (problem: LiveFormulaProblem) => problem.kind === "broken" && problem.last === null;

/** What a formula gives while it waits for an empty cell is nothing. */
export const isWaiting = (text: string | null | undefined) => isPendingFormula(text);

/** What a field says about its references, in the appraiser's words; null when they all read. */
export function liveFormulaWarning(problems: LiveFormulaProblem[]): string | null {
  if (!problems.length) return null;
  const kept = (problem: LiveFormulaProblem) => (problem.last === null ? "" : ` Se conserva el último valor (${formulaNumber(problem.last).replace(/[()]/g, "")}).`);
  return problems.map((problem) => {
    if (problem.kind === "circular") {
      return `Referencia circular: ${problem.reference} se calcula con este campo, así que no se vuelve a leer.${kept(problem)}`;
    }
    if (problem.kind === "pending") return `${problem.reference} está vacía: la fórmula se queda escrita y se calcula en cuanto tenga su número; mientras tanto cuenta la del sistema.`;
    if (problem.kind === "empty") return `${problem.reference} ya no tiene un número.${kept(problem)}`;
    if (problem.last !== null) return `La fórmula lee algo que ya no existe (#REF!): se borró la columna, el dato o su tabla.${kept(problem)} Corrígela, o bórrala para quitarla.`;
    return "La fórmula lee algo que ya no existe (#REF!): se borró la columna, el dato o su tabla. No da ningún valor y no entra en el cálculo"
      + " (mientras tanto cuenta como vacía: la del sistema, si la tiene). Corrígela, o bórrala para quitarla; Ctrl+Z regresa lo borrado.";
  }).join(" ");
}

/* ================================================================== */
/*  THE FORMULAS OF A CAPTURE                                          */
/* ================================================================== */

/** Path of a field → the formula typed in it (captured-formulas.ts). */
type Formulas = Record<string, string>;

export type LiveCaptureUpdate = {
  /** The formulas with the numbers read today. */
  formulas: Formulas;
  /** Path → the value its formula gives now, for the fields whose value changed. */
  values: Record<string, number | null>;
  /** Path → what its references say, for the fields with a problem. */
  warnings: Record<string, string>;
};

/**
 * The live formulas of a capture read again: the new formulas, the values
 * of the fields that changed (a percentage field gives its fraction) and the
 * warnings of the ones that could not follow their references.
 */
export function resolveCaptureFormulas(
  formulas: Formulas,
  index: FormulaIndex,
  owner: LiveFormulaOwners,
  percent: (path: string) => boolean = () => false,
  /** The cell of the calculation's pages each field sits in, when it does. */
  place: (path: string) => FormulaCellPlace | null = () => null,
): LiveCaptureUpdate {
  const next: Formulas = {};
  const values: Record<string, number | null> = {};
  const warnings: Record<string, string> = {};
  for (const [path, formula] of Object.entries(formulas)) {
    const resolved = resolveLiveFormula(formula, index, owner, place(path));
    next[path] = resolved.text;
    const warning = liveFormulaWarning(resolved.problems);
    if (warning) warnings[path] = warning;
    if (!resolved.changed) continue;
    const result = parseDecimal(resolved.text);
    if (result === null) {
      // Waiting for a cell now empty: the field counts as if nothing was typed in it.
      if (isPendingFormula(resolved.text)) {
        values[path] = null;
        continue;
      }
      next[path] = formula;
      continue;
    }
    values[path] = percent(path) ? result / 100 : result;
  }
  return { formulas: next, values, warnings };
}

/** Fields that count as 1 while they are empty: the factors, and the percentages of completion and of undivided share. */
const NEUTRAL_FIELD = /(^|\.)(otherFactor|completion|undivided)$|(^|\.)(factors|extraFactors)\./;

/** `source` with `value` at `path` ("constructions.0.unitReplacementCost"); a path that is not there is left alone. */
export function withValueAtPath<T>(source: T, path: string, value: number | null): T {
  const segments = path.split(".");
  const copy = structuredClone(source);
  let current: unknown = copy;
  for (const segment of segments.slice(0, -1)) {
    if (current === null || typeof current !== "object") return source;
    const record = current as Record<string, unknown>;
    if (segment === "figures" && record[segment] === undefined && value !== null) record[segment] = {};
    current = record[segment];
  }
  const last = segments.at(-1) as string;
  if (current === null || typeof current !== "object") return source;
  // A figure typed over has no value of its own while its formula waits.
  if (segments.at(-2) === "figures") {
    if (value === null) delete (current as Record<string, unknown>)[last];
    else (current as Record<string, unknown>)[last] = value;
    return copy;
  }
  if (!Object.hasOwn(current, last)) return source;
  // A factor left without its number counts as 1, as an empty one does; what has no such rule is empty.
  (current as Record<string, unknown>)[last] = value ?? (NEUTRAL_FIELD.test(path) ? 1 : null);
  return copy;
}

/* ================================================================== */
/*  THE CELLS OF THE CAPTURE TABLES                                    */
/* ================================================================== */

/** A formula of a cell read again: the formula and its value when the value changed; null otherwise. */
function followedText(text: string | null | undefined, index: FormulaIndex, owner: LiveFormulaOwners, home?: FormulaCellPlace | null): { text: string; value: number } | null {
  if (!text || !hasLiveReferences(text)) return null;
  const resolved = resolveLiveFormula(text.trim(), index, owner, home);
  if (!resolved.changed) return null;
  const value = parseDecimal(resolved.text);
  return value === null ? null : { text: resolved.text, value };
}

type FollowedComparable = Pick<ComparableDto, "factors" | "formulas">;

/**
 * A comparable of a market with the live formulas of its card, of its
 * characteristics and of its homologation factors read again (the paths of
 * `comparable.formulas`: "area", "price", "frontage", "depth", "frontCount",
 * "factors.<key>"); null when no value changed. A factor that follows its
 * formula drops the ratings it was typed with, as typing it does.
 */
export function followComparableFormulas<T extends FollowedComparable>(
  comparable: T, index: FormulaIndex, owner: LiveFormulaOwners, place: (path: string) => FormulaCellPlace | null = () => null,
): T | null {
  let next = comparable;
  let changed = false;
  for (const [path, formula] of Object.entries(comparable.formulas ?? {})) {
    const followed = followedText(formula, index, owner, place(path));
    if (!followed) continue;
    if (path.startsWith("factors.")) {
      const key = path.slice("factors.".length);
      if (!next.factors.some((factor) => factorKey(factor) === key)) continue;
      next = {
        ...next,
        factors: next.factors.map((factor) => (factorKey(factor) === key ? { ...factor, value: followed.value, subjectRating: null, comparableRating: null } : factor)),
      };
    } else if (NUMERIC_CHARACTERISTICS.has(path)) {
      next = { ...next, [path]: followed.value };
    } else {
      continue;
    }
    next = { ...next, formulas: { ...next.formulas, [path]: followed.text } };
    changed = true;
  }
  return changed ? next : null;
}

type FollowedStatistical = {
  settings: Pick<StatisticalSettingsDto, "subject" | "variables">;
  comparables: Array<Pick<StatisticalComparableDto, "price" | "priceFormula" | "values">>;
};

/**
 * The apartado of the alternative methods with its live formulas read again:
 * the subject's and the comparables' values (kept as typed: the formula is
 * the value), the prices, the bases of the contrary criteria and the ratings
 * of the scales; null when no value changed.
 */
export function followStatisticalFormulas<T extends FollowedStatistical>(calculation: T, index: FormulaIndex, owner: LiveFormulaOwners): T | null {
  let changed = false;
  const values = (record: Record<string, string>) => Object.fromEntries(Object.entries(record).map(([key, value]) => {
    const followed = followedText(value, index, owner);
    if (!followed) return [key, value];
    changed = true;
    return [key, followed.text];
  }));
  const subject = values(calculation.settings.subject);
  const comparables = calculation.comparables.map((comparable) => {
    const price = followedText(comparable.priceFormula, index, owner);
    if (price) changed = true;
    return { ...comparable, values: values(comparable.values), ...(price ? { price: price.value, priceFormula: price.text } : {}) };
  });
  const variables = calculation.settings.variables.map((variable) => {
    const base = followedText(variable.baseFormula, index, owner);
    if (base) changed = true;
    const scale = variable.scale?.map((level) => {
      const rating = followedText(level.formula, index, owner);
      if (!rating) return level;
      changed = true;
      return { ...level, value: rating.value, formula: rating.text };
    });
    return { ...variable, ...(base ? { base: base.value, baseFormula: base.text } : {}), ...(scale ? { scale } : {}) };
  });
  if (!changed) return null;
  return { ...calculation, settings: { ...calculation.settings, subject, variables }, comparables };
}

/**
 * Both methods' data with their live formulas read again: the regression's
 * and the goal programming's own (`goalCapture`, audio of 7 Dec 2026); null
 * when no value changed.
 */
export function followMethodsFormulas(calculation: Pick<StatisticalCalculationDto, "settings" | "comparables">, index: FormulaIndex, owner: LiveFormulaOwners) {
  const regression = followStatisticalFormulas(calculation, index, owner);
  const current = regression ?? calculation;
  if (!current.settings.goalCapture) return regression;
  const goal = followStatisticalFormulas(goalView(current), index, owner);
  return goal ? withMethodView(current, "goal", goal) : regression;
}
