/**
 * Free calculations, as in a spreadsheet: a value that starts with "=" is
 * computed. Operators + − * / ^ and %, comparisons (= <> < > <= >=, true
 * is 1 and false 0), parentheses, and the functions SUMA, PROMEDIO,
 * PRODUCTO, MIN, MAX, ABS, RAIZ(x), RAIZ(x; n), POTENCIA(x; n),
 * REDONDEAR(x; decimales), REDONDEAR.MAS, REDONDEAR.MENOS, ENTERO, EXP(x), LN(x),
 * LOG(x) (base 10, or LOG(x; base)), MEDIANA, MODA, CONTAR, CONTAR.SI,
 * SUMAR.SI, PROMEDIO.SI (a range and a criterion: 5 or ">5"), SI, SI.ERROR,
 * Y, O and NO, also by their English names. Parentheses are kept as written: the formula reads
 * back with the ones the appraiser typed, no more and no fewer. Precedence follows
 * Excel: a sign binds first, then ^ (left to right), then * /, then + −.
 * So =(1345*235)^1/6 is the product divided by six; the sixth root is
 * =(1345*235)^(1/6) or =RAIZ(1345*235; 6).
 *
 * Arguments are separated with ";". A "," separates them too, except between
 * a digit and exactly three digits, where it is the thousands separator of a
 * number: =SUMA(A1,B2) adds two cells and =SUMA(1,234) is 1234.
 *
 * A formula may name other values: a cell by its position (B2), a range
 * (A1:A5), a cell of another table ([Tabla de homologación]!C3) and a concept
 * ([Superficie total de terreno]). This module only reads them; what they
 * point at is resolved in services/formula-references.ts. The numeric fields
 * of the calculation panels take plain arithmetic: a formula that names a
 * value has no result there.
 *
 * A "$" fixes the part of a cell that follows it, as in Excel: $B$2, B$2 and
 * $B2 read the same cell as B2, but a copy of the formula to other rows keeps
 * a fixed row where it is.
 */

/** Which parts of a reference a "$" fixes ($B$2: both); only set when fixed. */
export type CellAnchors = { fixedColumn?: true; fixedRow?: true };

/** Zero-based position of a cell in its table as shown: column A row 1 is { column: 0, row: 0 }. */
export type CellPosition = { column: number; row: number } & CellAnchors;

export type FormulaFunctionName =
  | "SUM" | "AVERAGE" | "PRODUCT" | "MIN" | "MAX" | "ABS" | "SQRT" | "POWER" | "ROUND" | "LN" | "LOG"
  | "MEDIAN" | "MODE" | "COUNT" | "COUNTIF" | "SUMIF" | "AVERAGEIF" | "IF" | "IFERROR" | "AND" | "OR" | "NOT"
  | "ROUNDUP" | "ROUNDDOWN" | "INT" | "EXP";

/** A comparison as written: =, <>, <, >, <= or >=. */
export type FormulaComparison = "=" | "<>" | "<" | ">" | "<=" | ">=";

/** Functions over a range and a criterion: CONTAR.SI(A1:A5; ">5"). */
export const CRITERIA_FUNCTIONS: ReadonlySet<FormulaFunctionName> = new Set(["COUNTIF", "SUMIF", "AVERAGEIF"]);

/** A formula as written, before its references are resolved. */
export type FormulaSyntax =
  | { type: "number"; value: number }
  | { type: "unary"; operator: "-" | "%"; operand: FormulaSyntax }
  | { type: "binary"; operator: "+" | "-" | "*" | "/" | "^"; left: FormulaSyntax; right: FormulaSyntax }
  /** A comparison: 1 when it holds, 0 when it does not. */
  | { type: "compare"; operator: FormulaComparison; left: FormulaSyntax; right: FormulaSyntax }
  /** The criterion of CONTAR.SI and its kin, written between quotes: ">5". */
  | { type: "criteria"; operator: FormulaComparison; value: number }
  | { type: "call"; name: FormulaFunctionName; args: FormulaSyntax[] }
  /** Parentheses the appraiser wrote, kept so the formula reads back as typed. */
  | { type: "group"; inner: FormulaSyntax }
  | { type: "cell"; table?: string; position: CellPosition }
  | { type: "range"; table?: string; from: CellPosition; to: CellPosition }
  /** Whole columns, B:B or B:D: every row of them, also the rows added later. */
  | { type: "columns"; table?: string; from: number; to: number }
  | { type: "name"; name: string };

/** Longest formula read; anything longer is not a formula someone typed. */
export const FORMULA_MAX_LENGTH = 2_000;
const MAX_DEPTH = 50;

/**
 * Rounds to `decimals` as written in decimal, halves away from zero:
 * 0.95 × 1.05 × 0.98 is 0.97755 and rounds to 0.9776, although the binary
 * number that stands for it falls just short of the half.
 */
export function roundDecimal(value: number, decimals: number): number {
  if (!Number.isFinite(value) || !Number.isInteger(decimals)) return Number.NaN;
  // Beyond fifteen digits there are no decimals left to round.
  if (decimals >= 0 && Math.abs(value) >= 1e15) return value;
  // Fifteen significant digits are what a double holds exactly; the rest is noise of the arithmetic.
  const [mantissa, exponent = "0"] = Math.abs(value).toPrecision(15).split("e");
  const rounded = Math.round(Number(`${mantissa}e${Number(exponent) + decimals}`));
  return Math.sign(value) * Number(`${rounded}e${-decimals}`);
}

/** Rounds away from zero (`up`) or toward it, at `decimals`, as REDONDEAR.MAS and REDONDEAR.MENOS of Excel. */
function roundDirected(value: number, decimals: number, up: boolean) {
  if (!Number.isFinite(value) || !Number.isInteger(decimals)) return Number.NaN;
  const scaled = Number((Math.abs(value) * 10 ** decimals).toPrecision(15));
  return Math.sign(value) * Number(`${up ? Math.ceil(scaled) : Math.floor(scaled)}e${-decimals}`);
}

/** The middle value; the mean of the two middle ones when they are even. */
function medianOf(args: number[]) {
  if (!args.length) return Number.NaN;
  const sorted = [...args].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The value that repeats most, the first of them on a tie; none repeated has no mode (#N/A in Excel). */
function modeOf(args: number[]) {
  const counts = new Map<number, number>();
  for (const value of args) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = Number.NaN;
  let times = 1;
  for (const value of args) {
    const count = counts.get(value) ?? 0;
    if (count > times) {
      best = value;
      times = count;
    }
  }
  return best;
}

/** Whether `value` meets a comparison with `against`. */
export function compareValues(operator: FormulaComparison, value: number, against: number) {
  switch (operator) {
    case "=": return value === against;
    case "<>": return value !== against;
    case "<": return value < against;
    case ">": return value > against;
    case "<=": return value <= against;
    default: return value >= against;
  }
}

/** What each function computes from its numbers; NaN when the arguments do not fit. */
export const FORMULA_FUNCTIONS: Record<FormulaFunctionName, (args: number[]) => number> = {
  SUM: (args) => args.reduce((total, value) => total + value, 0),
  AVERAGE: (args) => (args.length ? args.reduce((total, value) => total + value, 0) / args.length : Number.NaN),
  PRODUCT: (args) => args.reduce((total, value) => total * value, 1),
  MIN: (args) => (args.length ? Math.min(...args) : Number.NaN),
  MAX: (args) => (args.length ? Math.max(...args) : Number.NaN),
  ABS: (args) => (args.length === 1 ? Math.abs(args[0]) : Number.NaN),
  SQRT: (args) => (args.length === 1 ? Math.sqrt(args[0]) : args.length === 2 ? args[0] ** (1 / args[1]) : Number.NaN),
  POWER: (args) => (args.length === 2 ? args[0] ** args[1] : Number.NaN),
  ROUND: (args) => (args.length === 2 ? roundDecimal(args[0], args[1]) : args.length === 1 ? roundDecimal(args[0], 0) : Number.NaN),
  LN: (args) => (args.length === 1 && args[0] > 0 ? Math.log(args[0]) : Number.NaN),
  // Base 10, as LOG of Excel; a second argument is the base.
  LOG: (args) => (args.length === 1 && args[0] > 0 ? Math.log10(args[0])
    : args.length === 2 && args[0] > 0 && args[1] > 0 && args[1] !== 1 ? Math.log(args[0]) / Math.log(args[1]) : Number.NaN),
  MEDIAN: medianOf,
  MODE: modeOf,
  COUNT: (args) => args.length,
  // A criterion needs the cells of a range: the tables compute these (table-formula-engine.ts).
  COUNTIF: () => Number.NaN,
  SUMIF: () => Number.NaN,
  AVERAGEIF: () => Number.NaN,
  // SI without its third argument gives 0 when the condition does not hold, as FALSO counts in Excel.
  IF: (args) => (args.length === 2 || args.length === 3 ? (args[0] !== 0 ? args[1] : args[2] ?? 0) : Number.NaN),
  IFERROR: (args) => (args.length === 2 ? (Number.isFinite(args[0]) ? args[0] : args[1]) : Number.NaN),
  AND: (args) => (args.length ? (args.every((value) => value !== 0) ? 1 : 0) : Number.NaN),
  OR: (args) => (args.length ? (args.some((value) => value !== 0) ? 1 : 0) : Number.NaN),
  NOT: (args) => (args.length === 1 ? (args[0] === 0 ? 1 : 0) : Number.NaN),
  ROUNDUP: (args) => (args.length === 2 ? roundDirected(args[0], args[1], true) : args.length === 1 ? roundDirected(args[0], 0, true) : Number.NaN),
  ROUNDDOWN: (args) => (args.length === 2 ? roundDirected(args[0], args[1], false) : args.length === 1 ? roundDirected(args[0], 0, false) : Number.NaN),
  INT: (args) => (args.length === 1 ? Math.floor(args[0]) : Number.NaN),
  EXP: (args) => (args.length === 1 ? Math.exp(args[0]) : Number.NaN),
};

/** The names a function is written with; the first one is how a formula is shown back. */
export const FORMULA_FUNCTION_NAMES: Record<FormulaFunctionName, string[]> = {
  SUM: ["SUMA", "SUM"],
  AVERAGE: ["PROMEDIO", "AVERAGE"],
  PRODUCT: ["PRODUCTO", "PRODUCT"],
  MIN: ["MIN"],
  MAX: ["MAX"],
  ABS: ["ABS"],
  SQRT: ["RAIZ", "SQRT"],
  POWER: ["POTENCIA", "POWER"],
  ROUND: ["REDONDEAR", "ROUND"],
  LN: ["LN"],
  LOG: ["LOG"],
  MEDIAN: ["MEDIANA", "MEDIAN"],
  MODE: ["MODA", "MODA.UNO", "MODE", "MODE.SNGL"],
  COUNT: ["CONTAR", "COUNT"],
  COUNTIF: ["CONTAR.SI", "COUNTIF"],
  SUMIF: ["SUMAR.SI", "SUMIF"],
  AVERAGEIF: ["PROMEDIO.SI", "AVERAGEIF"],
  IF: ["SI", "IF"],
  IFERROR: ["SI.ERROR", "IFERROR"],
  AND: ["Y", "AND"],
  OR: ["O", "OR"],
  NOT: ["NO", "NOT"],
  ROUNDUP: ["REDONDEAR.MAS", "ROUNDUP"],
  ROUNDDOWN: ["REDONDEAR.MENOS", "ROUNDDOWN"],
  INT: ["ENTERO", "INT"],
  EXP: ["EXP"],
};

const FUNCTION_BY_NAME = new Map<string, FormulaFunctionName>(
  (Object.entries(FORMULA_FUNCTION_NAMES) as Array<[FormulaFunctionName, string[]]>).flatMap(([name, aliases]) =>
    aliases.map((alias): [string, FormulaFunctionName] => [alias, name])),
);

type Token =
  | { kind: "number"; value: number }
  | { kind: "name"; value: string }
  | { kind: "cell"; position: CellPosition }
  /** B:B or B:D, whole columns by their letters. */
  | { kind: "columns"; from: number; to: number }
  /** A name between brackets or quotes: a concept, or a table when "!" follows. */
  | { kind: "quoted"; value: string }
  /** Text between double quotes: the criterion of CONTAR.SI (">5"). */
  | { kind: "text"; value: string }
  | { kind: "symbol"; value: string };

const withoutAccents = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "A" → 0, "Z" → 25, "AA" → 26. */
function columnIndex(letters: string) {
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function tokenize(source: string): Token[] | null {
  if (source.length > FORMULA_MAX_LENGTH) return null;
  const tokens: Token[] = [];
  const text = source.replace(/÷/g, "/");
  /** The last token closes an operand, so a name cannot follow it: an "x" there multiplies. */
  const afterOperand = () => {
    const last = tokens.at(-1);
    return Boolean(last && (last.kind === "number" || last.kind === "cell" || last.kind === "quoted" || (last.kind === "symbol" && (last.value === ")" || last.value === "%"))));
  };
  let index = 0;
  while (index < text.length) {
    const rest = text.slice(index);
    // The currency sign is noise; the "$" of $A$1 is read with its cell.
    const skipped = /^(?:\s|\$(?![A-Za-z]))+/.exec(rest);
    if (skipped) {
      index += skipped[0].length;
      continue;
    }
    // Thousands separators belong to the number: "1,260,000.50".
    const number = /^(\d+(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+\.?\d*|\.\d+)/.exec(rest);
    if (number) {
      tokens.push({ kind: "number", value: Number(number[0].replace(/,/g, "")) });
      index += number[0].length;
      continue;
    }
    if (rest[0] === "×" || (/^x/i.test(rest) && afterOperand())) {
      tokens.push({ kind: "symbol", value: "*" });
      index += 1;
      continue;
    }
    const columns = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})(?![\w(])/.exec(rest);
    if (columns) {
      tokens.push({ kind: "columns", from: columnIndex(columns[1]), to: columnIndex(columns[2]) });
      index += columns[0].length;
      continue;
    }
    const cell = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,5})(?![\w(])/.exec(rest);
    if (cell && Number(cell[4]) > 0) {
      const position: CellPosition = { column: columnIndex(cell[2]), row: Number(cell[4]) - 1 };
      if (cell[1]) position.fixedColumn = true;
      if (cell[3]) position.fixedRow = true;
      tokens.push({ kind: "cell", position });
      index += cell[0].length;
      continue;
    }
    // A "$" before anything that is not a cell is noise, like the currency sign.
    if (rest[0] === "$") {
      index += 1;
      continue;
    }
    // A function's name may have parts joined by dots: CONTAR.SI, REDONDEAR.MAS.
    const name = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ_]+(?:\.[A-Za-zÁÉÍÓÚÜÑáéíóúüñ_]+)*/.exec(rest);
    if (name) {
      tokens.push({ kind: "name", value: name[0] });
      index += name[0].length;
      continue;
    }
    if (rest[0] === '"') {
      const end = rest.indexOf('"', 1);
      if (end === -1) return null;
      tokens.push({ kind: "text", value: rest.slice(1, end).trim() });
      index += end + 1;
      continue;
    }
    const comparison = /^(<>|<=|>=|<|>|=)/.exec(rest);
    if (comparison) {
      tokens.push({ kind: "symbol", value: comparison[0] });
      index += comparison[0].length;
      continue;
    }
    if (rest[0] === "[" || rest[0] === "'") {
      const end = rest.indexOf(rest[0] === "[" ? "]" : "'", 1);
      const value = end === -1 ? "" : rest.slice(1, end).trim();
      if (!value) return null;
      tokens.push({ kind: "quoted", value });
      index += end + 1;
      continue;
    }
    if (!"+-*/^%();,:!".includes(rest[0])) return null;
    tokens.push({ kind: "symbol", value: rest[0] });
    index += 1;
  }
  return tokens;
}

/** Where a formula names a cell or a range, as written: `start` and `end` are offsets into the text. */
export type FormulaReferenceSpan = {
  start: number;
  end: number;
  /** The table named before "!"; the formula's own table when missing. */
  table?: string;
  from: CellPosition;
  to: CellPosition;
};

/**
 * The cells and ranges a formula names, with where each is written, while
 * it is still being typed: an unfinished formula still shows the references
 * it already has. Concepts are values, not cells, and are left out.
 */
export function formulaReferenceSpans(text: string): FormulaReferenceSpan[] {
  if (text.length > FORMULA_MAX_LENGTH) return [];
  const spans: FormulaReferenceSpan[] = [];
  const cellAt = (at: number) => {
    const match = /^\$?([A-Za-z]{1,3})\$?(\d{1,5})(?![\w(])/.exec(text.slice(at));
    return match && Number(match[2]) > 0
      ? { length: match[0].length, position: { column: columnIndex(match[1]), row: Number(match[2]) - 1 } }
      : null;
  };
  const cellsAt = (at: number, start: number, table?: string): FormulaReferenceSpan | null => {
    const first = cellAt(at);
    if (!first) return null;
    let end = at + first.length;
    let to = first.position;
    const second = text[end] === ":" ? cellAt(end + 1) : null;
    if (second) {
      to = second.position;
      end += 1 + second.length;
    }
    return { start, end, ...(table === undefined ? {} : { table }), from: first.position, to };
  };

  let index = 0;
  while (index < text.length) {
    const rest = text.slice(index);
    const number = /^(\d+(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+\.?\d*|\.\d+)/.exec(rest);
    if (number) {
      index += number[0].length;
      continue;
    }
    let span: FormulaReferenceSpan | null = null;
    let next = index + 1;
    if (rest[0] === "[" || rest[0] === "'") {
      const close = rest.indexOf(rest[0] === "[" ? "]" : "'", 1);
      if (close === -1) break;
      next = index + close + 1;
      if (text[next] === "!") span = cellsAt(next + 1, index, rest.slice(1, close).trim());
    } else {
      span = cellsAt(index, index);
      const name = span ? null : /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ_]+/.exec(rest);
      if (name) {
        next = index + name[0].length;
        if (text[next] === "!") span = cellsAt(next + 1, index, name[0]);
      }
    }
    if (span) {
      spans.push(span);
      index = span.end;
    } else {
      index = next;
    }
  }
  return spans;
}

const COMPARISONS = new Set<string>(["=", "<>", "<", ">", "<=", ">="]);

/** Reads a formula without its "=". Null when it is not a valid one. */
export function parseFormula(source: string): FormulaSyntax | null {
  const tokens = tokenize(source);
  if (!tokens?.length) return null;
  let position = 0;
  let depth = 0;
  const peek = (value: string) => { const token = tokens[position]; return token?.kind === "symbol" && token.value === value; };
  const take = (value: string) => { if (!peek(value)) return false; position += 1; return true; };
  const fail = (): never => { throw new SyntaxError("formula"); };
  /** Signs, parentheses and calls nest; a formula deeper than anyone writes is rejected. */
  const nested = <T,>(read: () => T): T => {
    if (++depth > MAX_DEPTH) fail();
    try {
      return read();
    } finally {
      depth -= 1;
    }
  };

  /** A comparison is the loosest: =A1+1>5 compares the sum. */
  const expression = (): FormulaSyntax => {
    const left = additive();
    const token = tokens[position];
    if (token?.kind === "symbol" && COMPARISONS.has(token.value)) {
      position += 1;
      return { type: "compare", operator: token.value as FormulaComparison, left, right: additive() };
    }
    return left;
  };
  const additive = (): FormulaSyntax => {
    let left = term();
    for (;;) {
      if (take("+")) left = { type: "binary", operator: "+", left, right: term() };
      else if (take("-")) left = { type: "binary", operator: "-", left, right: term() };
      else return left;
    }
  };
  const term = (): FormulaSyntax => {
    let left = power();
    for (;;) {
      if (take("*")) left = { type: "binary", operator: "*", left, right: power() };
      else if (take("/")) left = { type: "binary", operator: "/", left, right: power() };
      else return left;
    }
  };
  const power = (): FormulaSyntax => {
    let left = unary();
    while (take("^")) left = { type: "binary", operator: "^", left, right: unary() };
    return left;
  };
  const unary = (): FormulaSyntax => {
    if (take("-")) return nested(() => ({ type: "unary", operator: "-", operand: unary() }));
    if (take("+")) return nested(unary);
    let value = primary();
    while (take("%")) value = { type: "unary", operator: "%", operand: value };
    return value;
  };
  /** B2, A1:A5 or B:B, of the formula's own table or of `table`. */
  const cells = (table?: string): FormulaSyntax => {
    const from = tokens[position];
    if (from?.kind === "columns") {
      position += 1;
      return { type: "columns", ...(table === undefined ? {} : { table }), from: from.from, to: from.to };
    }
    if (from?.kind !== "cell") return fail();
    position += 1;
    const qualifier = table === undefined ? {} : { table };
    if (!take(":")) return { type: "cell", ...qualifier, position: from.position };
    const to = tokens[position];
    if (to?.kind !== "cell") return fail();
    position += 1;
    return { type: "range", ...qualifier, from: from.position, to: to.position };
  };
  /** The criterion of CONTAR.SI: a value (equal to it) or a comparison between quotes, ">5". */
  const criterion = (): FormulaSyntax => {
    const token = tokens[position];
    if (token?.kind !== "text") return expression();
    position += 1;
    const match = /^(<>|<=|>=|<|>|=)?\s*(-?(?:\d[\d,]*\.?\d*|\.\d+))$/.exec(token.value);
    if (!match) return fail();
    const value = Number(match[2].replace(/,/g, ""));
    if (!Number.isFinite(value)) return fail();
    return { type: "criteria", operator: (match[1] ?? "=") as FormulaComparison, value };
  };
  const primary = (): FormulaSyntax => {
    const token = tokens[position];
    if (!token) return fail();
    if (token.kind === "number") { position += 1; return { type: "number", value: token.value }; }
    if (token.kind === "cell" || token.kind === "columns") return cells();
    if (token.kind === "quoted") {
      position += 1;
      return take("!") ? cells(token.value) : { type: "name", name: token.value };
    }
    return nested(() => {
      if (token.kind === "name") {
        position += 1;
        // A table named with a single word needs no brackets: Homologación!C3.
        if (take("!")) return cells(token.value);
        const name = FUNCTION_BY_NAME.get(withoutAccents(token.value).toUpperCase());
        if (!name || !take("(")) return fail();
        const args = [expression()];
        while (take(";") || take(",")) args.push(CRITERIA_FUNCTIONS.has(name) && args.length === 1 ? criterion() : expression());
        if (!take(")")) return fail();
        return { type: "call", name, args };
      }
      if (take("(")) {
        const inner = expression();
        if (!take(")")) return fail();
        return { type: "group", inner };
      }
      return fail();
    });
  };

  try {
    const parsed = expression();
    return position === tokens.length ? parsed : null;
  } catch {
    return null;
  }
}

/** The value of plain arithmetic; NaN when the formula names a cell or a concept. */
function computePlain(node: FormulaSyntax): number {
  switch (node.type) {
    case "number":
      return node.value;
    case "unary":
      return node.operator === "-" ? -computePlain(node.operand) : computePlain(node.operand) / 100;
    case "binary": {
      const left = computePlain(node.left);
      const right = computePlain(node.right);
      if (node.operator === "+") return left + right;
      if (node.operator === "-") return left - right;
      if (node.operator === "*") return left * right;
      if (node.operator === "/") return left / right;
      return left ** right;
    }
    case "compare":
      return compareValues(node.operator, computePlain(node.left), computePlain(node.right)) ? 1 : 0;
    case "call":
      return FORMULA_FUNCTIONS[node.name](node.args.map(computePlain));
    case "group":
      return computePlain(node.inner);
    default:
      return Number.NaN;
  }
}

/**
 * A reference of a live formula (services/live-formulas.ts) as it is stored:
 * what it reads, by id, and the number it read last, "{c:concept-7|20}". The
 * capture reads it as that number, so a stored live formula computes here as
 * the formula with values it stands for ("=20*2").
 */
export const LIVE_REFERENCE_TAG = /\{([a-z]):([^{}|]*)\|([^{}]*)\}/g;

/** The formula with each live reference written as the number it read last: "={c:concept-7|20}*2" as "=20*2". */
export function withLastReadValues(text: string): string {
  if (!text.includes("{")) return text;
  // An empty cell of a list (SUMA, PROMEDIO…) is left out of it, as a spreadsheet does.
  const listed = text.replace(/\{b:[^{}|]*\|\}\s*;\s*/g, "").replace(/\s*;\s*\{b:[^{}|]*\|\}/g, "");
  return listed.replace(LIVE_REFERENCE_TAG, (_tag, _kind, _ref, value: string) => value.trim() || "#");
}

/**
 * A formula that reads a datum still empty ("={c:…|0.95}*{t:…|}"): it is kept
 * and gives nothing until that datum is written; everything else in it reads.
 */
export function isPendingFormula(text: string | null | undefined): boolean {
  const typed = (text ?? "").trim();
  if (!typed.startsWith("=") || !/\{[a-z]:[^{}|]*\|\s*\}/.test(typed) || parseDecimal(typed) !== null) return false;
  return parseFormula(typed.replace(/^(=\s*)+/, "").replace(LIVE_REFERENCE_TAG, "1")) !== null;
}

/** Only the «=» that starts a formula, nothing after it: a formula begun and left, never a value to keep (video 9.6, 06:34). */
export const isUnfinishedFormula = (text: string | null | undefined) => /^\s*=\s*$/.test(text ?? "");

/** The value of a formula without its "=", or null when it is not a valid one. */
export function evaluateFormula(source: string): number | null {
  const parsed = parseFormula(withLastReadValues(source));
  if (!parsed) return null;
  const value = computePlain(parsed);
  return Number.isFinite(value) ? value : null;
}

/** What a numeric field or cell says when what is typed in it is not a number. */
export const NUMERIC_FIELD_MESSAGE = "Este campo es numérico";

/**
 * The problem of what is typed in a numeric field, if any: letters that do
 * not read as a number ("abc", "12 metros") are marked and left out of the
 * calculation. It only warns: nothing typed is refused or changed. Empty
 * fields and formulas (which the formula bar checks) have none.
 */
export function numericFieldProblem(text: string): string | null {
  const typed = text.trim();
  if (!typed || typed.startsWith("=")) return null;
  return parseDecimal(typed) === null ? NUMERIC_FIELD_MESSAGE : null;
}

/** "10%" typed in a numeric field, written as the number it counts as ("0.1"), as a spreadsheet does; anything else as typed. */
export function percentAsNumberText(text: string): string {
  const typed = text.trim();
  if (!typed.endsWith("%") || typed.startsWith("=")) return text;
  const value = parseDecimal(typed);
  return value === null ? text : String(Number(value.toPrecision(12)));
}

/**
 * A field that is written in percent ("3" for 3 %): "3 %" or "3%" is the 3
 * typed with its sign (video 8.14, 22:14: «aquí ya está como porcentaje… 3»),
 * not the 0.03 a plain field reads; anything else stays as typed.
 */
export function percentUnitsText(text: string): string {
  const typed = text.trim();
  if (!typed.endsWith("%") || typed.startsWith("=")) return text;
  const value = parseDecimal(typed);
  return value === null ? text : String(Number((value * 100).toPrecision(12)));
}

/** "1,260,000.50", "$ 9000" or "=5*10000" → number; empty or invalid → null. */
export function parseDecimal(value: string): number | null {
  const trimmed = value.trim();
  // An "==" typed by habit is one "=".
  if (trimmed.startsWith("=")) return evaluateFormula(trimmed.replace(/^(=\s*)+/, ""));
  const cleaned = trimmed.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  // "10%" and "10 %" are a tenth, as in a spreadsheet; "-5%" is -0.05.
  const percent = cleaned.endsWith("%");
  const parsed = Number(percent ? cleaned.slice(0, -1) : cleaned);
  if (!Number.isFinite(parsed) || (percent && !cleaned.slice(0, -1))) return null;
  return percent ? parsed / 100 : parsed;
}
