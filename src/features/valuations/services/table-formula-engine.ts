/**
 * Formula Engine — evaluation of the formulas of table cells and concepts,
 * in dependency order, with cycle detection and safe error handling.
 *
 * A formula reads cells of its own table, cells of other tables and concepts
 * of the valuation. `evaluateFormulaWorld` computes every formula of a set of
 * tables and concepts; `evaluateTableFormulas` answers for one table.
 *
 * Pure TypeScript — no React, no side effects.
 */

import { FORMULA_FUNCTIONS, compareValues, roundDecimal, type FormulaComparison } from "../calculation/free-formula";
import type { ConceptValueFormat } from "../model";
import {
  NUMERIC_VALUE_FORMAT_OPTIONS,
  areaOfUnitPrice,
  convertUnitValue,
  formatAgrarianHectares,
  isAreaUnit,
  isUnitPriceUnit,
  parseAgrarianHectares,
  quantityUnit,
  sameUnitFamily,
  unitPriceOfArea,
} from "./concept-value-format";
import { DEFAULT_NUMBER_PRESENTATION, withoutThousandsSeparator, type NumberPresentation } from "./number-presentation";
import {
  getDisplayColumns,
  isHomologationFactorColumn,
  isNumericCell,
  readTypedNumber,
  tableDecimals,
  type TableV2,
  type TableRow,
  type TableCellFormat,
  type FormulaExpression,
  type FormulaOperand,
  type FormulaBinaryOp,
  type FormulaCompareOp,
  type FormulaResult,
  type TableFormula,
} from "./table";

type FormulaFailure = Extract<FormulaResult, { ok: false }>;
type FormulaError = FormulaFailure["error"];

/* ================================================================== */
/*  WORLD — what formulas can read                                     */
/* ================================================================== */

/** What a cell or a concept that is not a formula contributes to one. */
export type SourceValue =
  /** `unit`: a surface or a unit value per surface, when the world reads units (`FormulaWorld.units`). */
  | { kind: "number"; value: number; money: boolean; unit?: ConceptValueFormat }
  /** Nothing written: zero in arithmetic, left out of sums and averages. */
  | { kind: "blank" }
  /** Text that is not a number. */
  | { kind: "text" };

export type FormulaConceptSource =
  | { kind: "value"; value: SourceValue }
  /** Concepts that share a value share the formula: `key` names the one computation. */
  /** `homeTableId`: the table whose cells it reads without naming it (a row of its boxes). */
  | { kind: "formula"; key: string; formula: TableFormula; homeTableId?: string };

export type FormulaWorld = {
  /** Tables by id. */
  tables: ReadonlyMap<string, TableV2>;
  /** Concepts by `referenceKey(id)`. */
  concepts: ReadonlyMap<string, FormulaConceptSource>;
  /**
   * Surfaces and unit values carry their unit through the formula (print
   * rule 7, video 10.3): a surface in m² read where hectares are shown is
   * converted, m² times $/ha is computed in hectares, and an amount over a
   * surface is a unit value per it. Off, every figure is a bare number, as a
   * dictamen concluded before computed it.
   */
  units?: boolean;
};

export type FormulaWorldResults = {
  /** Table id → "rowId:columnId" → result, for every formula cell. */
  cells: Map<string, Map<string, FormulaResult>>;
  /** Key of the concept source → result. */
  concepts: Map<string, FormulaResult>;
};

/**
 * How an id is compared. Saving a concept turns its id into a database key
 * (lower case, no accents or symbols), so a reference written before the
 * first save must still find the concept after a reload.
 */
export function referenceKey(id: string) {
  return id
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .toLowerCase();
}

export const formulaCellKey = (rowId: string, columnId: string) => `${rowId}:${columnId}`;

const BLANK: SourceValue = { kind: "blank" };
const TEXT: SourceValue = { kind: "text" };

/**
 * The number a written value stands for: "$ 9,000.00" is 9000, "169.78 m²" is
 * 169.78 and "5%" is 0.05. Text that is not a number with a unit is text.
 */
export function readSourceNumber(text: string): SourceValue {
  const written = String(text ?? "").trim();
  if (!written || written === "—" || written === "-") return BLANK;
  // A unit may follow the number ("m²", "MXN", "%"); more figures mean a date, a range or an address.
  const value = readTypedNumber(written);
  if (value === null) return TEXT;
  return { kind: "number", value, money: written.includes("$") || /\d\s*(mxn|pesos)\b/i.test(written) };
}

/* ================================================================== */
/*  EVALUATION CONTEXT                                                 */
/* ================================================================== */

type Read = SourceValue | { kind: "error"; failure: FormulaFailure };
type Value = { value: number; money: boolean; unit?: ConceptValueFormat };

type Context = {
  world: FormulaWorld;
  /** Table of the formula being evaluated: where a cell without `tableId` lives. */
  homeTableId: string | undefined;
  /** Results of the formulas already computed, by node key. */
  results: Map<string, FormulaResult>;
  rowMaps: WeakMap<TableV2, Map<string, TableRow>>;
};

const MAX_EXPRESSION_DEPTH = 200;
const NODE_SEPARATOR = "\u0000";
const cellNodeKey = (tableId: string, rowId: string, columnId: string) => ["cell", tableId, rowId, columnId].join(NODE_SEPARATOR);

const failure = (error: FormulaError, detail?: string): FormulaFailure => ({ ok: false, error, ...(detail ? { detail } : {}) });
const errorRead = (error: FormulaError, detail?: string): Read => ({ kind: "error", failure: failure(error, detail) });

function rowsOf(ctx: Context, table: TableV2) {
  let rows = ctx.rowMaps.get(table);
  if (!rows) {
    rows = new Map(table.rows.map((row) => [row.id, row]));
    ctx.rowMaps.set(table, rows);
  }
  return rows;
}

function tableOf(ctx: Context, tableId: string | undefined) {
  const id = tableId ?? ctx.homeTableId;
  return id === undefined ? undefined : ctx.world.tables.get(id);
}

/** What a formula's result contributes where another formula reads it. */
function readResult(result: FormulaResult | undefined): Read {
  // A formula is computed after the ones it reads; one that is not there yet is part of a cycle.
  if (!result) return errorRead("CIRCULAR_REFERENCE");
  // A formula of empty cells is empty for the formulas that read it too.
  if (result.blank) return BLANK;
  return result.ok ? { kind: "number", value: result.value, money: result.money === true, ...(result.unit ? { unit: result.unit } : {}) } : { kind: "error", failure: result };
}


function readCell(ctx: Context, tableId: string | undefined, rowId: string, columnId: string): Read {
  const table = tableOf(ctx, tableId);
  if (!table) return errorRead("MISSING_REFERENCE", "Table not found");
  const row = rowsOf(ctx, table).get(rowId);
  if (!row) return errorRead("DELETED_ROW", `Row ${rowId} not found`);
  if (!table.columns.some((column) => column.id === columnId)) return errorRead("DELETED_COLUMN", `Column ${columnId} not found`);
  const cell = row.cells[columnId];
  if (!cell) return BLANK;
  if (cell.kind === "formula") return readResult(ctx.results.get(cellNodeKey(table.id, rowId, columnId)));
  const read = readSourceNumber(cell.value);
  if (!ctx.world.units) return read;
  const format = cell.format ?? table.columns.find((column) => column.id === columnId)?.format;
  // A figure shown in pesos is an amount, written with its «$» or not: over a surface it is a unit value.
  if (read.kind === "number" && format?.type === "currency" && !read.money) return readCellUnit({ ...read, money: true }, format, cell.value);
  return readCellUnit(read, format, cell.value);
}

function readCellUnit(read: SourceValue, format: TableCellFormat | undefined, written: string): Read {
  const unit = formatQuantityUnit(format);
  if (!unit) return read;
  if (read.kind === "number") return { ...read, unit };
  // «00-47-80.00» in a cell shown in hectares is 0.478 ha.
  const hectares = read.kind === "text" && isAreaUnit(unit) ? parseAgrarianHectares(written) : null;
  return hectares === null ? read : { kind: "number", value: convertUnitValue(hectares, "ha", unit) ?? hectares, money: false, unit };
}

/** The unit a cell's format shows that a formula carries: a surface or a unit value per surface. */
function formatQuantityUnit(format: TableCellFormat | undefined): ConceptValueFormat | undefined {
  if (format?.type !== "measurement" && format?.type !== "currency") return undefined;
  return quantityUnit(format.unit);
}

function readConcept(ctx: Context, conceptId: string): Read {
  const source = ctx.world.concepts.get(referenceKey(conceptId));
  if (!source) return errorRead("MISSING_REFERENCE", "Concept not found");
  return source.kind === "formula" ? readResult(ctx.results.get(source.key)) : source.value;
}

/** The cells an operand names, in reading order; a failure when a corner of a range is gone. */
function operandCells(ctx: Context, operand: FormulaOperand): Array<{ tableId: string | undefined; rowId: string; columnId: string }> | FormulaFailure {
  switch (operand.type) {
    case "cell":
      return [{ tableId: operand.tableId, rowId: operand.rowId, columnId: operand.columnId }];
    case "range":
      return operand.cells.map((cell) => ({ tableId: undefined, rowId: cell.rowId, columnId: cell.columnId }));
    case "row": {
      const table = tableOf(ctx, undefined);
      if (!table || !rowsOf(ctx, table).has(operand.rowId)) return failure("DELETED_ROW");
      return table.columns.map((column) => ({ tableId: undefined, rowId: operand.rowId, columnId: column.id }));
    }
    case "column": {
      const table = tableOf(ctx, undefined);
      if (!table?.columns.some((column) => column.id === operand.columnId)) return failure("DELETED_COLUMN");
      return table.rows.map((row) => ({ tableId: undefined, rowId: row.id, columnId: operand.columnId }));
    }
    case "span": {
      const table = tableOf(ctx, operand.tableId);
      if (!table) return failure("MISSING_REFERENCE", "Table not found");
      const columns = getDisplayColumns(table);
      const rowIndex = (rowId: string) => table.rows.findIndex((row) => row.id === rowId);
      const columnIndex = (columnId: string) => columns.findIndex((column) => column.id === columnId);
      const rows = [rowIndex(operand.from.rowId), rowIndex(operand.to.rowId)];
      const cols = [columnIndex(operand.from.columnId), columnIndex(operand.to.columnId)];
      if (rows.includes(-1)) return failure("DELETED_ROW");
      if (cols.includes(-1)) return failure("DELETED_COLUMN");
      const cells = [];
      for (let row = Math.min(...rows); row <= Math.max(...rows); row += 1) {
        for (let column = Math.min(...cols); column <= Math.max(...cols); column += 1) {
          cells.push({ tableId: operand.tableId, rowId: table.rows[row].id, columnId: columns[column].id });
        }
      }
      return cells;
    }
    default:
      return [];
  }
}

const isList = (operand: FormulaOperand) => operand.type === "range" || operand.type === "row" || operand.type === "column" || operand.type === "span";

/** Numbers of the cells of a list; empty cells and text are left out, as a spreadsheet does. */
function listValues(ctx: Context, operand: FormulaOperand): Value[] | FormulaFailure {
  const cells = operandCells(ctx, operand);
  if (!Array.isArray(cells)) return cells;
  const values: Value[] = [];
  for (const cell of cells) {
    const read = readCell(ctx, cell.tableId, cell.rowId, cell.columnId);
    if (read.kind === "error") return read.failure;
    if (read.kind === "number") values.push({ value: read.value, money: read.money, ...(read.unit ? { unit: read.unit } : {}) });
  }
  return values;
}

/** A single value where the formula does arithmetic with it. */
function scalar(read: Read): FormulaResult {
  if (read.kind === "error") return read.failure;
  if (read.kind === "text") return failure("INVALID_NUMBER");
  if (read.kind === "blank") return { ok: true, value: 0, blank: true };
  return number(read.value, read.money, read.unit);
}

function number(value: number, money: boolean, unit?: ConceptValueFormat): FormulaResult {
  if (!Number.isFinite(value)) return failure("INVALID_OPERATION", "Not a finite number");
  const result: FormulaResult = money ? { ok: true, value, money: true } : { ok: true, value };
  return unit ? { ...result, unit } : result;
}

/** The unit values share, when all of them are in the same one; none otherwise. */
function commonUnit(values: Array<{ unit?: ConceptValueFormat }>): ConceptValueFormat | undefined {
  const first = values[0]?.unit;
  return first && values.every((item) => item.unit === first) ? first : undefined;
}

const convertedTo = (value: number, from: ConceptValueFormat, to: ConceptValueFormat) => convertUnitValue(value, from, to) ?? value;

function resolveOperand(ctx: Context, operand: FormulaOperand): FormulaResult {
  switch (operand.type) {
    case "constant":
      return number(Number(operand.value), false);
    case "cell":
      return scalar(readCell(ctx, operand.tableId, operand.rowId, operand.columnId));
    case "concept":
      return scalar(readConcept(ctx, operand.conceptId));
    default: {
      if (!isList(operand)) return failure("INVALID_OPERATION", "Unknown operand");
      // A range where a single value is expected is its sum.
      const values = listValues(ctx, operand);
      if (!Array.isArray(values)) return values;
      return number(values.reduce((total, item) => total + item.value, 0), values.some((item) => item.money), commonUnit(values));
    }
  }
}

/* ================================================================== */
/*  EXPRESSION EVALUATOR                                               */
/* ================================================================== */

function evaluateExpression(ctx: Context, expr: FormulaExpression, depth = 0): FormulaResult {
  if (depth > MAX_EXPRESSION_DEPTH || !expr || typeof expr !== "object") return failure("INVALID_OPERATION", "Malformed expression");
  switch (expr.type) {
    case "constant":
      return number(Number(expr.value), false);

    case "operand":
      return expr.operand && typeof expr.operand === "object" ? resolveOperand(ctx, expr.operand) : failure("INVALID_OPERATION", "Malformed operand");

    case "binary":
      return evaluateBinary(ctx, expr.operator, expr.left, expr.right, depth);

    case "compare":
      return evaluateCompare(ctx, expr.operator, expr.left, expr.right, depth);

    case "function":
      return evaluateFunction(ctx, String(expr.name ?? ""), Array.isArray(expr.args) ? expr.args : [], depth);

    default:
      return failure("INVALID_OPERATION", "Unknown expression type");
  }
}

function evaluateBinary(
  ctx: Context,
  operator: FormulaBinaryOp,
  left: FormulaExpression,
  right: FormulaExpression,
  depth: number,
): FormulaResult {
  const l = evaluateExpression(ctx, left, depth + 1);
  if (!l.ok) return l;
  const r = evaluateExpression(ctx, right, depth + 1);
  if (!r.ok) return r;
  const lMoney = l.money === true;
  const rMoney = r.money === true;
  // Empty in, empty out: a product with an empty factor, a sum of empties (a method not filled in prints nothing).
  const blank = operator === "ADD" || operator === "SUBTRACT" ? Boolean(l.blank && r.blank) : Boolean(l.blank || r.blank);
  const result = binaryResult(operator, l, r, lMoney, rMoney);
  return blank ? { ...result, blank: true } : result;
}

type Ok = Extract<FormulaResult, { ok: true }>;

/**
 * An operation of two figures with units (print rule 7): a sum or a ratio of
 * surfaces in different units is taken in the left one's (4,780 m² ÷ 1 ha is
 * 0.478); a surface by a unit value is computed in the surface the value is
 * quoted on (3,857.50 m² × $7,000,000/ha is $2,700,250); an amount over a
 * surface is a unit value per it ($3,120,000 ÷ 0.478 ha is $6,527,196.65/ha)
 * and an amount over a unit value is a surface. A bare number keeps the unit
 * of the figure it scales. Null when no unit is involved.
 */
function unitResult(operator: FormulaBinaryOp, l: Ok, r: Ok, lMoney: boolean, rMoney: boolean): FormulaResult | null {
  const lUnit = l.unit;
  const rUnit = r.unit;
  if (!lUnit && !rUnit) return null;
  switch (operator) {
    case "ADD":
    case "SUBTRACT": {
      if (lUnit && rUnit) {
        // A surface plus a unit value is no unit at all.
        if (!sameUnitFamily(lUnit, rUnit)) return null;
        const right = convertedTo(r.value, rUnit, lUnit);
        return number(operator === "ADD" ? l.value + right : l.value - right, lMoney || rMoney, lUnit);
      }
      return number(operator === "ADD" ? l.value + r.value : l.value - r.value, lMoney || rMoney, lUnit ?? rUnit);
    }
    case "MULTIPLY": {
      if (isAreaUnit(lUnit) && isUnitPriceUnit(rUnit)) return number(convertedTo(l.value, lUnit!, areaOfUnitPrice(rUnit!)) * r.value, true);
      if (isAreaUnit(rUnit) && isUnitPriceUnit(lUnit)) return number(convertedTo(r.value, rUnit!, areaOfUnitPrice(lUnit!)) * l.value, true);
      if (lUnit && rUnit) return null;
      return number(l.value * r.value, lMoney || rMoney, lUnit ?? rUnit);
    }
    case "DIVIDE": {
      if (r.value === 0) return failure("DIVIDE_BY_ZERO");
      if (lUnit && rUnit) return sameUnitFamily(lUnit, rUnit) ? number(l.value / convertedTo(r.value, rUnit, lUnit), false) : null;
      // An amount over a surface: what it is worth per m² or per hectare.
      if (rUnit && isAreaUnit(rUnit) && lMoney) {
        const per = unitPriceOfArea(rUnit);
        return number(l.value / convertedTo(r.value, rUnit, per.area), true, per.unit);
      }
      // An amount over a unit value: the surface it pays for.
      if (rUnit && isUnitPriceUnit(rUnit)) return number(l.value / r.value, false, lMoney ? areaOfUnitPrice(rUnit) : undefined);
      return number(l.value / r.value, lMoney && !rMoney, lUnit);
    }
    default:
      return null;
  }
}

function binaryResult(operator: FormulaBinaryOp, l: Ok, r: Ok, lMoney: boolean, rMoney: boolean): FormulaResult {
  const withUnits = unitResult(operator, l, r, lMoney, rMoney);
  if (withUnits) return withUnits;
  switch (operator) {
    case "ADD": return number(l.value + r.value, lMoney || rMoney);
    case "SUBTRACT": return number(l.value - r.value, lMoney || rMoney);
    case "MULTIPLY": return number(l.value * r.value, lMoney || rMoney);
    case "DIVIDE":
      if (r.value === 0) return failure("DIVIDE_BY_ZERO");
      // An amount by a quantity is a unit price; an amount by an amount is a ratio.
      return number(l.value / r.value, lMoney && !rMoney);
    case "MODULO":
      if (r.value === 0) return failure("DIVIDE_BY_ZERO");
      return number(l.value % r.value, false);
    case "POWER": return number(Math.pow(l.value, r.value), false);
    default:
      return failure("INVALID_OPERATION", `Unknown operator ${String(operator)}`);
  }
}

function evaluateCompare(
  ctx: Context,
  operator: FormulaCompareOp,
  left: FormulaExpression,
  right: FormulaExpression,
  depth: number,
): FormulaResult {
  const l = evaluateExpression(ctx, left, depth + 1);
  if (!l.ok) return l;
  const r = evaluateExpression(ctx, right, depth + 1);
  if (!r.ok) return r;

  let result: boolean;
  switch (operator) {
    case "EQUAL": result = l.value === r.value; break;
    case "NOT_EQUAL": result = l.value !== r.value; break;
    case "GREATER_THAN": result = l.value > r.value; break;
    case "GREATER_OR_EQUAL": result = l.value >= r.value; break;
    case "LESS_THAN": result = l.value < r.value; break;
    case "LESS_OR_EQUAL": result = l.value <= r.value; break;
    default:
      return failure("INVALID_OPERATION", `Unknown compare operator ${String(operator)}`);
  }
  return { ok: true, value: result ? 1 : 0 };
}

/* ================================================================== */
/*  BUILT-IN FUNCTIONS                                                 */
/* ================================================================== */

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

const exactly = (count: number, fn: (...args: number[]) => number) => (args: number[]) => (args.length === count ? fn(...args) : Number.NaN);

/** Functions over the numbers of their arguments; a range contributes each of its cells. */
const NUMERIC_FUNCTIONS: Record<string, (args: number[]) => number> = {
  ...FORMULA_FUNCTIONS,
  // The average of nothing is zero, as tables saved before typed formulas computed it.
  AVERAGE: (args) => (args.length ? FORMULA_FUNCTIONS.AVERAGE(args) : 0),
  MIN: (args) => (args.length ? Math.min(...args) : 0),
  MAX: (args) => (args.length ? Math.max(...args) : 0),
  NEG: exactly(1, (value) => -value),
  PERCENT: exactly(1, (value) => value / 100),
  COUNT: (args) => args.length,
  COUNT_NUMERIC: (args) => args.length,
  MEDIAN: median,
  ROUND_UP: exactly(1, Math.ceil),
  ROUND_DOWN: exactly(1, Math.floor),
  FLOOR: exactly(1, Math.floor),
  CEIL: exactly(1, Math.ceil),
  SIGN: exactly(1, Math.sign),
  CLAMP: exactly(3, (value, min, max) => Math.max(min, Math.min(max, value))),
  PERCENT_OF: exactly(2, (percent, base) => (percent / 100) * base),
};

/** Functions whose result is an amount when what they read is one. */
const KEEPS_MONEY = new Set<string>([
  "SUM", "AVERAGE", "PRODUCT", "MIN", "MAX", "ABS", "ROUND", "NEG", "PERCENT", "MEDIAN", "MODE",
  "ROUND_UP", "ROUND_DOWN", "ROUNDUP", "ROUNDDOWN", "INT", "FLOOR", "CEIL", "CLAMP",
]);
/** Of these, the ones that take the kind of their first argument only. */
const MONEY_OF_FIRST = new Set<string>(["ROUND", "ROUNDUP", "ROUNDDOWN", "CLAMP"]);

/** The comparison of a stored criterion (CRITERION_GREATER_THAN), as formula-references.ts writes it. */
const CRITERION_COMPARISONS: Record<string, FormulaComparison> = {
  CRITERION_EQUAL: "=",
  CRITERION_NOT_EQUAL: "<>",
  CRITERION_LESS_THAN: "<",
  CRITERION_GREATER_THAN: ">",
  CRITERION_LESS_OR_EQUAL: "<=",
  CRITERION_GREATER_OR_EQUAL: ">=",
};

function evaluateFunction(ctx: Context, rawName: string, args: FormulaExpression[], depth: number): FormulaResult {
  const name = rawName.toUpperCase();
  const evaluate = (arg: FormulaExpression) => evaluateExpression(ctx, arg, depth + 1);

  // Logic picks what to evaluate.
  switch (name) {
    // Parentheses as the appraiser wrote them: the value inside, as it is.
    case "PAREN": {
      if (args.length !== 1) return failure("INVALID_OPERATION", "PAREN needs 1 arg");
      return evaluate(args[0]);
    }
    case "IF": {
      if (args.length !== 2 && args.length !== 3) return failure("INVALID_OPERATION", "IF needs 2 or 3 args (condition, true, false)");
      const condition = evaluate(args[0]);
      if (!condition.ok) return condition;
      // Without the third argument, a condition that does not hold gives 0, as FALSO counts in Excel.
      if (condition.value === 0 && args.length === 2) return { ok: true, value: 0 };
      return evaluate(condition.value !== 0 ? args[1] : args[2]);
    }
    // CONTAR.SI, SUMAR.SI and PROMEDIO.SI: the numbers of a range that meet the criterion (5, or ">5").
    case "COUNTIF":
    case "SUMIF":
    case "AVERAGEIF": {
      if (args.length !== 2) return failure("INVALID_OPERATION", `${name} needs 2 args (range, criterion)`);
      const [range, criterion] = args;
      let values: Value[];
      if (range?.type === "operand" && range.operand && isList(range.operand)) {
        const list = listValues(ctx, range.operand);
        if (!Array.isArray(list)) return list;
        values = list;
      } else {
        const single = evaluate(range);
        if (!single.ok) return single;
        values = [{ value: single.value, money: single.money === true, ...(single.unit ? { unit: single.unit } : {}) }];
      }
      const comparison = criterion?.type === "function" ? CRITERION_COMPARISONS[String(criterion.name).toUpperCase()] : undefined;
      const against = evaluate(comparison && criterion.type === "function" && Array.isArray(criterion.args) ? criterion.args[0] : criterion);
      if (!against.ok) return against;
      const met = values.filter((item) => compareValues(comparison ?? "=", item.value, against.value));
      if (name === "COUNTIF") return { ok: true, value: met.length };
      const total = met.reduce((sum, item) => sum + item.value, 0);
      const money = met.some((item) => item.money);
      if (name === "SUMIF") return number(total, money, commonUnit(met));
      return met.length ? number(total / met.length, money, commonUnit(met)) : { ...failure("DIVIDE_BY_ZERO", "AVERAGEIF met nothing"), ...(values.length ? {} : { blank: true }) };
    }
    case "IFERROR": {
      if (args.length !== 2) return failure("INVALID_OPERATION", "IFERROR needs 2 args (expression, fallback)");
      const result = evaluate(args[0]);
      if (result.ok) return result;
      // An error only because nothing is captured yet stays empty, whatever it falls back to.
      const fallback = evaluate(args[1]);
      return result.blank && fallback.ok ? { ...fallback, blank: true } : fallback;
    }
    case "AND":
    case "OR": {
      for (const arg of args) {
        const result = evaluate(arg);
        if (!result.ok) return result;
        if ((result.value !== 0) === (name === "OR")) return { ok: true, value: name === "OR" ? 1 : 0 };
      }
      return { ok: true, value: name === "OR" ? 0 : 1 };
    }
    case "NOT": {
      if (args.length !== 1) return failure("INVALID_OPERATION", "NOT needs 1 arg");
      const result = evaluate(args[0]);
      return result.ok ? { ok: true, value: result.value === 0 ? 1 : 0 } : result;
    }
    case "PERCENT_CHANGE": {
      if (args.length !== 2) return failure("INVALID_OPERATION", "PERCENT_CHANGE needs 2 args (old, new)");
      const before = evaluate(args[0]);
      if (!before.ok) return before;
      const after = evaluate(args[1]);
      if (!after.ok) return after;
      if (before.value === 0) return failure("DIVIDE_BY_ZERO", "PERCENT_CHANGE base is 0");
      return number(((after.value - before.value) / Math.abs(before.value)) * 100, false);
    }
  }

  const fn = Object.hasOwn(NUMERIC_FUNCTIONS, name) ? NUMERIC_FUNCTIONS[name] : undefined;
  if (!fn) return failure("UNKNOWN_FUNCTION", `Function ${rawName} not found`);

  const values: Value[] = [];
  // Empty when what it reads is: every range without a number and every value read empty (of ROUND, its first argument only).
  let blank = true;
  let readsSomething = false;
  for (const [index, arg] of args.entries()) {
    const counts = index === 0 || !MONEY_OF_FIRST.has(name);
    if (arg?.type === "operand" && arg.operand && isList(arg.operand)) {
      const list = listValues(ctx, arg.operand);
      if (!Array.isArray(list)) return list;
      if (counts) {
        readsSomething = true;
        if (list.length) blank = false;
      }
      if (index === 0 || !MONEY_OF_FIRST.has(name)) values.push(...list);
      else values.push(...list.map((item) => ({ value: item.value, money: false })));
      continue;
    }
    const result = evaluate(arg);
    if (!result.ok) return result;
    if (counts && readsReference(arg)) {
      readsSomething = true;
      if (!result.blank) blank = false;
    }
    const kept = index === 0 || !MONEY_OF_FIRST.has(name);
    values.push({ value: result.value, money: result.money === true && kept, ...(result.unit && kept ? { unit: result.unit } : {}) });
  }
  // A sum, an average, a minimum… of surfaces in one unit is a surface in it; a product of them is not.
  const unitArgs = MONEY_OF_FIRST.has(name) ? values.slice(0, 1) : values;
  const unit = KEEPS_MONEY.has(name) && name !== "PRODUCT" ? commonUnit(unitArgs) : undefined;
  const result = number(fn(values.map((item) => item.value)), KEEPS_MONEY.has(name) && values.some((item) => item.money), unit);
  return readsSomething && blank ? { ...result, blank: true } : result;
}

/* ================================================================== */
/*  DEPENDENCIES                                                       */
/* ================================================================== */

/** Keys of the formulas an expression reads. */
function expressionDependencies(ctx: Context, expr: FormulaExpression, into: Set<string>, depth = 0): void {
  if (depth > MAX_EXPRESSION_DEPTH || !expr || typeof expr !== "object") return;
  switch (expr.type) {
    case "operand": {
      const operand = expr.operand;
      if (!operand || typeof operand !== "object") return;
      if (operand.type === "concept") {
        const source = ctx.world.concepts.get(referenceKey(String(operand.conceptId)));
        if (source?.kind === "formula") into.add(source.key);
        return;
      }
      const cells = operandCells(ctx, operand);
      if (!Array.isArray(cells)) return;
      for (const cell of cells) {
        const table = tableOf(ctx, cell.tableId);
        if (table && rowsOf(ctx, table).get(cell.rowId)?.cells[cell.columnId]?.kind === "formula") {
          into.add(cellNodeKey(table.id, cell.rowId, cell.columnId));
        }
      }
      return;
    }
    case "binary":
    case "compare":
      expressionDependencies(ctx, expr.left, into, depth + 1);
      expressionDependencies(ctx, expr.right, into, depth + 1);
      return;
    case "function":
      if (Array.isArray(expr.args)) for (const arg of expr.args) expressionDependencies(ctx, arg, into, depth + 1);
      return;
    default:
  }
}

type FormulaNode = { key: string; homeTableId: string | undefined; formula: TableFormula };

/**
 * Formulas in the order they must be computed, each after the ones it reads,
 * and the ones that read themselves through any path. Walks the graph with
 * its own stack: a long chain of formulas does not exhaust the call stack.
 */
function orderNodes(nodes: Map<string, FormulaNode>, dependenciesOf: (node: FormulaNode) => string[]) {
  const order: FormulaNode[] = [];
  const circular = new Set<string>();
  const state = new Map<string, "visiting" | "done">();

  for (const root of nodes.values()) {
    if (state.has(root.key)) continue;
    const stack: Array<{ node: FormulaNode; dependencies: string[]; next: number }> = [];
    const enter = (node: FormulaNode) => {
      state.set(node.key, "visiting");
      stack.push({ node, dependencies: dependenciesOf(node), next: 0 });
    };
    enter(root);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      if (frame.next >= frame.dependencies.length) {
        state.set(frame.node.key, "done");
        order.push(frame.node);
        stack.pop();
        continue;
      }
      const key = frame.dependencies[frame.next];
      frame.next += 1;
      const dependency = nodes.get(key);
      if (!dependency) continue;
      const seen = state.get(key);
      if (seen === "visiting") {
        // Everything on the path from the formula found again back to itself is the cycle.
        for (let index = stack.length - 1; index >= 0; index -= 1) {
          circular.add(stack[index].node.key);
          if (stack[index].node.key === key) break;
        }
      } else if (!seen) {
        enter(dependency);
      }
    }
  }
  return { order, circular };
}

/* ================================================================== */
/*  PUBLIC API                                                         */
/* ================================================================== */

/**
 * Computes every formula of the tables and concepts of a world.
 *
 * Each formula is computed once, after the ones it reads. A formula that
 * reads itself, directly or through others, is a CIRCULAR_REFERENCE, and so
 * is whatever reads it. A malformed formula is an error, never an exception.
 */
export function evaluateFormulaWorld(world: FormulaWorld): FormulaWorldResults {
  const ctx: Context = { world, homeTableId: undefined, results: new Map(), rowMaps: new WeakMap() };
  const nodes = new Map<string, FormulaNode>();
  const cellNodes: Array<{ tableId: string; cellKey: string; nodeKey: string }> = [];

  for (const table of world.tables.values()) {
    for (const row of table.rows) {
      for (const column of table.columns) {
        const cell = row.cells[column.id];
        if (cell?.kind !== "formula") continue;
        const nodeKey = cellNodeKey(table.id, row.id, column.id);
        nodes.set(nodeKey, { key: nodeKey, homeTableId: table.id, formula: cell.formula });
        cellNodes.push({ tableId: table.id, cellKey: formulaCellKey(row.id, column.id), nodeKey });
      }
    }
  }
  const conceptKeys = new Set<string>();
  for (const source of world.concepts.values()) {
    if (source.kind !== "formula" || nodes.has(source.key)) continue;
    nodes.set(source.key, { key: source.key, homeTableId: source.homeTableId, formula: source.formula });
    conceptKeys.add(source.key);
  }

  const { order, circular } = orderNodes(nodes, (node) => {
    const dependencies = new Set<string>();
    try {
      expressionDependencies({ ...ctx, homeTableId: node.homeTableId }, node.formula?.expression, dependencies);
    } catch {
      // A formula that cannot be read has no dependencies; evaluating it reports the error.
    }
    return [...dependencies];
  });

  for (const node of order) {
    if (circular.has(node.key)) {
      ctx.results.set(node.key, failure("CIRCULAR_REFERENCE"));
      continue;
    }
    let result: FormulaResult;
    try {
      result = evaluateExpression({ ...ctx, homeTableId: node.homeTableId }, node.formula?.expression);
    } catch {
      result = failure("INVALID_OPERATION", "Malformed formula");
    }
    ctx.results.set(node.key, result);
  }

  const cells = new Map<string, Map<string, FormulaResult>>();
  for (const { tableId, cellKey, nodeKey } of cellNodes) {
    let ofTable = cells.get(tableId);
    if (!ofTable) cells.set(tableId, (ofTable = new Map()));
    ofTable.set(cellKey, ctx.results.get(nodeKey) ?? failure("INVALID_OPERATION"));
  }
  const concepts = new Map<string, FormulaResult>();
  for (const key of conceptKeys) concepts.set(key, ctx.results.get(key) ?? failure("INVALID_OPERATION"));
  return { cells, concepts };
}

/**
 * The results of the formulas of a table: a map of "rowId:columnId" → result.
 *
 * A table of a valuation carries the results computed with the whole document
 * (`formulaResults`). A table on its own is computed here: its formulas read
 * its own cells, and a reference to another table or to a concept is missing.
 */
export function evaluateTableFormulas(table: TableV2): Map<string, FormulaResult> {
  if (table.formulaResults) return new Map(Object.entries(table.formulaResults));
  return evaluateFormulaWorld({ tables: new Map([[table.id, table]]), concepts: new Map() }).cells.get(table.id) ?? new Map();
}

/** How an error is written in a cell, as spreadsheets write theirs. */
export function formulaErrorLabel(error: FormulaError): string {
  switch (error) {
    case "DIVIDE_BY_ZERO": return "#DIV/0!";
    case "INVALID_NUMBER": return "#VALOR!";
    case "MISSING_REFERENCE":
    case "DELETED_ROW":
    case "DELETED_COLUMN": return "#REF!";
    case "CIRCULAR_REFERENCE": return "#CIRCULAR";
    case "UNKNOWN_FUNCTION": return "#NOMBRE?";
    default: return "#ERROR";
  }
}

/** What the dictamen prints where a formula has no number: never a spreadsheet error. */
export const PRINTED_FORMULA_ERROR = "—";

const ERROR_LABELS = new Set(["#DIV/0!", "#VALOR!", "#REF!", "#CIRCULAR", "#NOMBRE?", "#ERROR", "#PENDING"]);

/** Whether a value is the mark of a formula that has no number (#DIV/0!, #REF!…), as a computed concept stores it. */
export function isFormulaErrorLabel(value: string) {
  return ERROR_LABELS.has(value.trim());
}

/**
 * A formula typed that could not be read («=BUSCARV(A1;B:C;2)», «=A1+»): it
 * stays in its cell as written, to be corrected, and never prints as written
 * (FAL-09). A line of signs («=====») is not one.
 */
export const isUnreadFormulaText = (value: string) => /^\s*=/.test(value) && /[\p{L}\d]/u.test(value);

/**
 * A cell as the dictamen and the memoria print it: as the editor shows it,
 * except that a formula without a number (it divides by zero, reads an
 * empty or deleted cell) or that cannot be read prints «—», never «#DIV/0!»
 * nor its text. The editor marks it and says why.
 */
export function getCellPrintedValue(
  table: TableV2,
  rowId: string,
  columnId: string,
  formulaResults: Map<string, FormulaResult>,
  presentation: NumberPresentation = DEFAULT_NUMBER_PRESENTATION,
): string {
  const shown = getCellDisplayValue(table, rowId, columnId, formulaResults, presentation);
  const cell = table.rows.find((row) => row.id === rowId)?.cells[columnId];
  if (cell?.kind === "value" && isUnreadFormulaText(cell.value)) return PRINTED_FORMULA_ERROR;
  return isFormulaErrorLabel(shown) ? PRINTED_FORMULA_ERROR : shown;
}

/** The same error, explained to whoever wrote the formula. */
export function formulaErrorMessage(error: FormulaError): string {
  switch (error) {
    case "DIVIDE_BY_ZERO": return "La fórmula divide entre cero.";
    case "INVALID_NUMBER": return "La fórmula usa un valor que no es un número.";
    case "MISSING_REFERENCE":
    case "DELETED_ROW":
    case "DELETED_COLUMN": return "La fórmula usa una celda, una tabla o un concepto que ya no existe.";
    case "CIRCULAR_REFERENCE": return "La fórmula se usa a sí misma, directamente o a través de otras.";
    case "UNKNOWN_FUNCTION": return "La fórmula usa una función que no existe.";
    default: return "La fórmula no se puede calcular.";
  }
}

/**
 * Get the display value for a cell, considering formulas and formatting.
 * `presentation`: a document without the thousands separator shows a number
 * typed as "40,000" as "40000"; with it, what was typed is shown as typed.
 */
export function getCellDisplayValue(
  table: TableV2,
  rowId: string,
  columnId: string,
  formulaResults: Map<string, FormulaResult>,
  presentation: NumberPresentation = DEFAULT_NUMBER_PRESENTATION,
): string {
  const row = table.rows.find((r) => r.id === rowId);
  if (!row) return "";
  const cell = row.cells[columnId];
  if (!cell) return "";

  const factor = isHomologationFactorColumn(table, columnId);
  const decimals = tableDecimals(table);
  if (cell.kind === "value") {
    // A number typed in a cell or a column given a format is written as the format says; "abc" there stays as typed, marked.
    const format = cell.format ?? table.columns.find((column) => column.id === columnId)?.format;
    if (format && format.type !== "text" && isNumericCell(table, columnId, cell)) {
      const written = readSourceNumber(cell.value);
      if (written.kind === "number") return formatFormulaNumber(written.value, format, written.money, presentation);
    }
    // A factor written as a plain number shows two decimals: "0.9" reads "0.90". What it is worth does not change.
    const written = factor ? readSourceNumber(cell.value) : null;
    if (written?.kind === "number" && !written.money && !cell.value.includes("%")) return formatFactor(written.value, presentation, decimals);
    // A table the calculation writes, given decimals in "Formato de la tabla" or on a selection of
    // its cells (video 5.7): its figures print with them, the cell's own first.
    const figureDecimals = table.schema?.generated ? table.schema.cellStyles?.[formulaCellKey(rowId, columnId)]?.decimals ?? decimals : undefined;
    if (figureDecimals !== undefined) {
      const figure = figureWithDecimals(cell.value, figureDecimals, presentation);
      if (figure !== null) return figure;
    }
    return presentation.thousandsSeparator ? cell.value : withoutThousandsSeparator(cell.value);
  }

  // Formula cell
  const result = formulaResults.get(formulaCellKey(rowId, columnId));
  if (!result) return "#PENDING";
  if (!result.ok) return formulaErrorLabel(result.error);
  // Nothing it reads is captured yet: blank, not «$0.00» (print rule 3; a dictamen concluded before has no blank marks).
  // An error stays one (FAL-07: «=A1/B1» with B1 empty says #DIV/0!).
  if (result.blank) return "";
  // A surface or a unit value (print rule 7) shows in the unit of its column when the cell has none of its own:
  // «=A1/B1» in the column «$/ha» reads per hectare.
  const columnFormat = table.columns.find((column) => column.id === columnId)?.format;
  const format = cell.format ?? (result.unit && formatQuantityUnit(columnFormat) && sameUnitFamily(result.unit, formatQuantityUnit(columnFormat)!) ? columnFormat : undefined);
  // The resultant factor and any factor computed by a formula show two decimals unless the cell was given a format.
  if (factor && !format && !result.money) return formatFactor(result.value, presentation, decimals);
  // The table's decimals apply to every result without a format of its own.
  if (!format && decimals !== undefined) {
    return formatFormulaNumber(result.value, { type: result.money ? "currency" : "number", precision: decimals }, result.money === true, presentation);
  }
  return formatFormulaNumber(valueInFormatUnit(result, format), format, result.money === true, presentation);
}

/** A result with a unit in the unit its cell shows (print rule 7): 3,857.50 m² in a cell in hectares is 0.38575. */
function valueInFormatUnit(result: Extract<FormulaResult, { ok: true }>, format: TableCellFormat | undefined) {
  const shown = formatQuantityUnit(format);
  return result.unit && shown && sameUnitFamily(result.unit, shown) ? convertedTo(result.value, result.unit, shown) : result.value;
}

/**
 * A figure the calculation wrote ("$ 1,234,567.89", "169.78 m²", "12%",
 * "0.8523") with `decimals` decimals, its sign and unit as written. Only a
 * figure with decimals, money or a percentage: a reference, an age or a count
 * ("1", "10") stays as written, as does any text. Null when it is not one.
 * The value stored is not touched; this is how it is shown.
 */
export function figureWithDecimals(written: string, decimals: number, presentation: NumberPresentation = DEFAULT_NUMBER_PRESENTATION): string | null {
  const match = /^(\s*-?\s*\$?\s*-?\s*)(\d[\d,]*\.?\d*|\.\d+)([^\n]*)$/.exec(written);
  if (!match || readTypedNumber(written.trim()) === null) return null;
  const [, prefix, digits, suffix] = match;
  if (!digits.includes(".") && !prefix.includes("$") && !suffix.trim().startsWith("%")) return null;
  const magnitude = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(magnitude)) return null;
  const formatted = new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: presentation.thousandsSeparator,
  }).format(roundDecimal(magnitude, decimals));
  return `${prefix}${formatted}${suffix}`;
}

/** Decimals a homologation factor is shown with, in the editor and in print; it is computed with all of them. */
export const HOMOLOGATION_FACTOR_DECIMALS = 2;

function formatFactor(value: number, presentation: NumberPresentation, decimals = HOMOLOGATION_FACTOR_DECIMALS) {
  return formatFormulaNumber(value, { type: "number", precision: decimals }, false, presentation);
}

/** Longest tail of decimals a result shows when nothing says how many; REDONDEAR asks for fewer. */
export const FORMULA_RESULT_MAX_DECIMALS = 4;

const UNIT_SYMBOLS = new Map<string, string>(NUMERIC_VALUE_FORMAT_OPTIONS.flatMap((option) => (option.symbol ? [[option.value, option.symbol] as const] : [])));

const currencyFormat = (precision: number) => new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: precision,
  maximumFractionDigits: precision,
});

/**
 * A result as the cell shows it. Without a format of its own it follows its
 * sources: an amount of money reads "$9,000.00", anything else is a number
 * with thousands separators (unless the document hides them) and up to four
 * decimals.
 */
export function formatFormulaNumber(value: number, format: TableCellFormat | undefined, money = false, presentation: NumberPresentation = DEFAULT_NUMBER_PRESENTATION): string {
  // Rounded as written in decimal before it is formatted, so a half rounds up as it reads.
  const rounded = (decimals: number) => roundDecimal(value, decimals);
  const useGrouping = presentation.thousandsSeparator;
  if (!format) {
    if (money) return currencyFormat(2).format(rounded(2));
    return new Intl.NumberFormat("es-MX", { maximumFractionDigits: FORMULA_RESULT_MAX_DECIMALS, useGrouping }).format(rounded(FORMULA_RESULT_MAX_DECIMALS));
  }
  switch (format.type) {
    case "currency": {
      const money = currencyFormat(format.precision ?? 2).format(rounded(format.precision ?? 2));
      if (format.unit === "mxn-m2") return `${money}/m²`;
      if (format.unit === "mxn-ha") return `${money}/ha`;
      return format.unit === "mxn-mn" ? `${money} M.N.` : money;
    }
    case "percent":
      return `${roundDecimal(value * 100, format.precision ?? 0).toFixed(format.precision ?? 0)}%`;
    case "number":
      return new Intl.NumberFormat("es-MX", {
        minimumFractionDigits: format.precision ?? 0,
        maximumFractionDigits: format.precision ?? 6,
        useGrouping,
      }).format(rounded(format.precision ?? 6));
    case "measurement": {
      // Hectares as the agrarian surveys write them: «00-47-80.00 ha».
      if (format.unit === "ha-a-ca") return `${formatAgrarianHectares(value)} ha`;
      // The symbol the concepts print ("m²", not "m2"); a firm's unit as it was typed.
      const unitSymbol = UNIT_SYMBOLS.get(format.unit ?? "m") ?? format.unit ?? "m";
      const unitLabel = format.unit === "custom" || !format.unit ? format.customUnit?.trim() || unitSymbol : unitSymbol;
      const precision = format.precision ?? 2;
      return `${new Intl.NumberFormat("es-MX", { minimumFractionDigits: precision, maximumFractionDigits: precision, useGrouping }).format(rounded(precision))} ${unitLabel}`;
    }
    case "date":
      return new Date(value).toLocaleDateString("es-MX");
    case "boolean":
      return value !== 0 ? "Sí" : "No";
    default:
      return String(value);
  }
}

/** Whether an expression reads a cell, a range or a concept, not only numbers written in it. */
function readsReference(expression: FormulaExpression | undefined): boolean {
  if (!expression || typeof expression !== "object") return false;
  switch (expression.type) {
    case "operand": return Boolean(expression.operand) && expression.operand.type !== "constant";
    case "binary":
    case "compare": return readsReference(expression.left) || readsReference(expression.right);
    case "function": return Array.isArray(expression.args) && expression.args.some(readsReference);
    default: return false;
  }
}
