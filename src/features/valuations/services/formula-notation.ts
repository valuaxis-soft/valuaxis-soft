/**
 * The formulas the document shows (video 9.2, 5:33: «insertar fórmula, con
 * potencias, subíndices, corchetes, y que se vea más grande»): they are
 * written on one line as they are said, and shown as they are set in a book.
 *
 *   Costo A = (Capacidad A / Capacidad B)^n × (Costo B)
 *   VAN = Cr × [1 − (E/T × A + Fc × B + Fo × C)]
 *
 * a/b a fraction, a^b a power, a_b a subscript, √(a) and √[n](a) roots,
 * ‾(a) an average, ∑_(i=1)^n a sum, "…" a text as written, □ a place still
 * to fill in. Parentheses that only hold the two parts of a fraction, or
 * what goes above or below, are not shown: ((a))/b shows them.
 *
 * It never calculates: it is how a formula looks. What cannot be read (a
 * parenthesis left open) shows as written, so nothing typed is lost.
 *
 * Pure: no React, no side effects.
 */

export type FormulaNode =
  | { kind: "row"; items: FormulaNode[] }
  | { kind: "name"; text: string }
  | { kind: "number"; text: string }
  | { kind: "text"; text: string }
  | { kind: "operator"; text: string }
  | { kind: "space" }
  | { kind: "place" }
  | { kind: "fraction"; over: FormulaNode; under: FormulaNode }
  | { kind: "script"; base: FormulaNode; sub?: FormulaNode; sup?: FormulaNode }
  | { kind: "limits"; operator: string; sub?: FormulaNode; sup?: FormulaNode }
  | { kind: "root"; of: FormulaNode; index?: FormulaNode }
  | { kind: "overline"; of: FormulaNode }
  | { kind: "fence"; open: string; close: string; of: FormulaNode };

/** The longest formula kept, in characters. */
export const FORMULA_MAX = 2_000;
/** Deeper than this, what is written shows on one line instead of nesting further. */
const MAX_DEPTH = 40;

export const FORMULA_PLACE = "□";

const CLOSE_OF: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
const CLOSERS = new Set(Object.values(CLOSE_OF));
const BIG_OPERATORS = new Set(["∑", "∏"]);
/** What is typed on a keyboard and the sign it is. */
const DIGRAPHS: Record<string, string> = { "<=": "≤", ">=": "≥", "!=": "≠", "->": "→", "+-": "±", "=>": "⇒", "~=": "≈" };
const SIGNS: Record<string, string> = { "-": "−", "*": "×" };
const OPERATORS = new Set([..."+−=<>≤≥≠≈±×·÷→⇒,;:∈|∞!∕⟶↔"]);
const WORD = /[\p{L}\p{N}\p{M}.%$°#&@'’′…²³¹⁰⁴-⁹₀-₉¢€]/u;

type Token =
  | { kind: "word"; text: string; spaced: boolean }
  | { kind: "quoted"; text: string; spaced: boolean }
  | { kind: "sign"; text: string; spaced: boolean };

const isOperand = (token: Token | undefined, closing: boolean) =>
  token !== undefined && (token.kind !== "sign" || token.text === FORMULA_PLACE || (closing ? CLOSERS.has(token.text) : token.text in CLOSE_OF || token.text === "√" || token.text === "∛" || token.text === "‾"));

function tokens(line: string): Token[] {
  const found: Token[] = [];
  let at = 0;
  let spaced = false;
  while (at < line.length) {
    const char = String.fromCodePoint(line.codePointAt(at)!);
    if (/\s/.test(char)) {
      spaced = true;
      at += char.length;
      continue;
    }
    const quote = char === '"' || char === "“" ? (char === "“" ? "”" : '"') : null;
    const end = quote ? line.indexOf(quote, at + 1) : -1;
    if (quote && end > at) {
      found.push({ kind: "quoted", text: line.slice(at + 1, end), spaced });
      at = end + 1;
    } else if (WORD.test(char) || (char === "," && /\d/.test(line[at - 1] ?? "") && /\d/.test(line[at + 1] ?? ""))) {
      let text = "";
      while (at < line.length) {
        const next = String.fromCodePoint(line.codePointAt(at)!);
        // "1,234.56": the comma between figures is the number's.
        if (!WORD.test(next) && !(next === "," && /\d/.test(line[at - 1] ?? "") && /\d/.test(line[at + 1] ?? ""))) break;
        text += next;
        at += next.length;
      }
      found.push({ kind: "word", text, spaced });
    } else {
      const digraph = DIGRAPHS[line.slice(at, at + 2)];
      found.push({ kind: "sign", text: digraph ?? SIGNS[char] ?? char, spaced });
      at += digraph ? 2 : char.length;
    }
    spaced = false;
  }
  // "Cr x [1 − …": an x on its own between two things is a multiplication, as the appraiser writes it.
  return found.map((token, index) => (token.kind === "word" && /^x$/i.test(token.text) && token.spaced && found[index + 1]?.spaced
    && isOperand(found[index - 1], true) && isOperand(found[index + 1], false) ? { kind: "sign", text: "×", spaced: true } : token));
}

const row = (items: FormulaNode[]): FormulaNode => (items.length === 1 ? items[0] : { kind: "row", items });
const isNumber = (text: string) => /^[$]?\d[\d.,]*%?$/.test(text);
const wordNode = (text: string): FormulaNode => (isNumber(text) ? { kind: "number", text } : { kind: "name", text });

/** The openings that have their closing: found once, so a formula of any length reads in one pass. */
function paired(list: readonly Token[]): ReadonlySet<Token> {
  const found = new Set<Token>();
  const open: Token[] = [];
  for (const token of list) {
    if (token.kind !== "sign") continue;
    if (token.text in CLOSE_OF) open.push(token);
    else if (CLOSERS.has(token.text)) {
      const at = open.findLastIndex((opening) => CLOSE_OF[opening.text] === token.text);
      if (at === -1) continue;
      if (at < MAX_DEPTH) {
        found.add(open[at]);
        found.add(token);
      }
      open.length = at;
    }
  }
  return found;
}

class Reader {
  private at = 0;
  private readonly paired: ReadonlySet<Token>;
  constructor(private readonly list: Token[]) {
    this.paired = paired(list);
  }

  private get next(): Token | undefined {
    return this.list[this.at];
  }

  private sign(text: string) {
    return this.next?.kind === "sign" && this.next.text === text;
  }

  /** The next token closes a group: a closing without its opening is a sign like any other. */
  private get closes() {
    return this.next?.kind === "sign" && CLOSERS.has(this.next.text) && this.paired.has(this.next);
  }

  /** Items up to the closing of the group, or to the end of the line. */
  items(): FormulaNode[] {
    const items: FormulaNode[] = [];
    while (this.next) {
      const token = this.next;
      if (this.closes) break;
      if (token.kind === "sign" && OPERATORS.has(token.text)) {
        this.at += 1;
        items.push({ kind: "operator", text: token.text });
        continue;
      }
      const before = items.at(-1);
      if (token.spaced && before && before.kind !== "operator" && before.kind !== "space") items.push({ kind: "space" });
      items.push(this.fraction());
    }
    return items;
  }

  /** Something to go under a fraction, above another or inside a root comes next. */
  private get holds() {
    return this.next !== undefined && !(this.next.kind === "sign" && (OPERATORS.has(this.next.text) || CLOSERS.has(this.next.text)));
  }

  private fraction(): FormulaNode {
    let node = this.scripted(false);
    while (this.sign("/")) {
      this.at += 1;
      const under = this.holds ? this.scripted(false) : place;
      node = { kind: "fraction", over: bare(node), under: bare(under) };
    }
    return node;
  }

  /** `single`: one word at most, what goes above or below another. */
  private scripted(single: boolean): FormulaNode {
    const base = this.primary(single);
    if (single) return base;
    let sub: FormulaNode | undefined;
    let sup: FormulaNode | undefined;
    while (this.next && (this.sign("^") || this.sign("_"))) {
      const up = this.sign("^");
      if (up ? sup : sub) break;
      this.at += 1;
      const negative = this.sign("−") || this.sign("+") ? (this.next as Token).text : null;
      if (negative) this.at += 1;
      const value = this.holds ? bare(this.primary(true)) : place;
      const node: FormulaNode = negative ? { kind: "row", items: [{ kind: "operator", text: negative }, value] } : value;
      if (up) sup = node;
      else sub = node;
    }
    if (!sub && !sup) return base;
    if (base.kind === "limits") return { ...base, ...(sub ? { sub } : {}), ...(sup ? { sup } : {}) };
    return { kind: "script", base, ...(sub ? { sub } : {}), ...(sup ? { sup } : {}) };
  }

  private primary(single: boolean): FormulaNode {
    const token = this.next!;
    this.at += 1;
    if (token.kind === "quoted") return { kind: "text", text: token.text };
    if (token.kind === "word") {
      // «Costo A»: the words of a name stay together, with the space they were written with.
      let text = token.text;
      while (!single && this.next?.kind === "word" && !(isNumber(text) && isNumber(this.next.text))) {
        text += ` ${this.next.text}`;
        this.at += 1;
      }
      return wordNode(text);
    }
    if (token.text === FORMULA_PLACE) return place;
    if (BIG_OPERATORS.has(token.text)) return { kind: "limits", operator: token.text };
    if (token.text === "√" || token.text === "∛" || token.text === "‾") {
      const index = token.text === "√" && this.sign("[") ? this.group() : null;
      const of = this.holds ? bare(this.primary(true)) : place;
      if (token.text === "‾") return { kind: "overline", of };
      return { kind: "root", of, ...(token.text === "∛" ? { index: { kind: "number", text: "3" } as const } : index ? { index: index.kind === "fence" ? index.of : index } : {}) };
    }
    if (token.text in CLOSE_OF) {
      this.at -= 1;
      return this.group();
    }
    // A sign with nothing to hold on to (a «)» or a «^» alone) shows as written.
    return { kind: "operator", text: token.text };
  }

  /** A parenthesis, a bracket or a brace and what it holds; without its closing, its sign and what follows. */
  private group(): FormulaNode {
    const opening = this.next!;
    this.at += 1;
    if (!this.paired.has(opening)) return { kind: "operator", text: opening.text };
    const items = this.items();
    const closing = this.next;
    this.at += 1;
    return { kind: "fence", open: opening.text, close: closing?.text ?? CLOSE_OF[opening.text], of: row(items) };
  }
}

const place: FormulaNode = { kind: "place" };

/** Without the parentheses that only kept it together; brackets and braces are always shown. */
const bare = (node: FormulaNode): FormulaNode => (node.kind === "fence" && node.open === "(" ? node.of : node);

/** The formula read: a line each, as many as were written. */
export function readFormula(source: string): FormulaNode[] {
  return source.slice(0, FORMULA_MAX).split(/\r?\n/).filter((line) => line.trim()).map((line) => row(new Reader(tokens(line)).items()));
}

/** What keeps the formula from being shown as meant, said to the appraiser; it never stops him. */
export function formulaNotices(source: string): string[] {
  const notices: string[] = [];
  const open: string[] = [];
  let unbalanced: string | null = null;
  for (const line of source.split(/\r?\n/)) {
    for (const token of tokens(line)) {
      if (token.kind !== "sign") continue;
      if (token.text in CLOSE_OF) open.push(CLOSE_OF[token.text]);
      else if (CLOSERS.has(token.text) && open.pop() !== token.text) unbalanced ??= token.text;
    }
    if (open.length && !unbalanced) unbalanced = open.at(-1)!;
    open.length = 0;
  }
  if (unbalanced) notices.push(`Hay un paréntesis, corchete o llave sin su pareja («${unbalanced}»).`);
  if (source.includes(FORMULA_PLACE)) notices.push("Quedan lugares □ por llenar.");
  return notices;
}

/* ── How it prints ────────────────────────────────────────────────── */

export const FORMULA_SIZES = [
  { value: "normal", label: "Normal", scale: 1.15 },
  { value: "large", label: "Grande", scale: 1.5 },
  { value: "xlarge", label: "Muy grande", scale: 2 },
] as const;
export type FormulaSize = (typeof FORMULA_SIZES)[number]["value"];
export type FormulaAlign = "left" | "center" | "right";

/**
 * How a concept that shows a formula prints. Its formula is the concept's
 * value and its type a paragraph, so a version of the code that does not know
 * it prints the line as written instead of losing it.
 */
export type FormulaDisplay = {
  size: FormulaSize;
  align: FormulaAlign;
  /** «Donde: …»: what each letter is, under the formula; a line each. */
  legend?: string;
};

export const FORMULA_LEGEND_MAX = 4_000;
export const DEFAULT_FORMULA_DISPLAY: FormulaDisplay = { size: "large", align: "center" };

/** The display as stored, or undefined when the concept shows no formula. */
export function readFormulaDisplay(value: unknown): FormulaDisplay | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const { size, align, legend } = value as Record<string, unknown>;
  const text = typeof legend === "string" ? legend.slice(0, FORMULA_LEGEND_MAX) : "";
  return {
    size: FORMULA_SIZES.some((option) => option.value === size) ? (size as FormulaSize) : DEFAULT_FORMULA_DISPLAY.size,
    align: align === "left" || align === "right" ? align : "center",
    ...(text.trim() ? { legend: text } : {}),
  };
}

export const formulaScale = (size: FormulaSize) => FORMULA_SIZES.find((option) => option.value === size)?.scale ?? 1.5;

export type FormulaLegendLine = { indent: number; term?: string; text: string; heading: boolean };

/** The lines of «Donde:»: the letter before «=» apart, so it prints bold; a line that only ends in «:» is a heading. */
export function formulaLegendLines(legend: string | undefined): FormulaLegendLine[] {
  return (legend ?? "").split(/\r?\n/).filter((line) => line.trim()).map((line) => {
    const spaces = /^[\t ]*/.exec(line)![0].replace(/\t/g, "    ").length;
    const text = line.trim();
    const defined = /^([^=]{1,40}?)\s*=\s*(.+)$/.exec(text);
    return { indent: Math.min(6, Math.floor(spaces / 2)), ...(defined ? { term: defined[1], text: defined[2] } : { text }), heading: !defined && text.endsWith(":") };
  });
}
