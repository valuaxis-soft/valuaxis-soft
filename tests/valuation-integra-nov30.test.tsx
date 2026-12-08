/**
 * What was left of the week 8 report (30 Nov 2026): FAL-08, 09, 26, 27, 36,
 * 38, 44, 48 and 50, and what the five branches of the round do together.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { returnPageLabel, returnPageOf } from "../src/features/dashboard/last-page";
import { SHORTCUT_QUIET_MS, createShortcutReader, isEditorPath, isTypingTarget } from "../src/features/dashboard/shortcut-reader";
import { valuationCommands } from "../src/features/dashboard/components/command-palette";
import { exhaustedLifeNote } from "../src/features/valuations/calculation/cost-types";
import { listingSearch } from "../src/features/valuations/comparable-search/normalize";
import { documentBlockFlowItems, inTableHalves } from "../src/features/valuations/components/document-block-renderer";
import { DocumentConceptValue } from "../src/features/valuations/components/document-concept-value";
import { readEditorPlace } from "../src/features/valuations/components/workspace/model/editor-place-memory";
import {
  DRAFT_MAX_AGE_MS, clearDrafts, draftKey, draftToOffer, dropDrafts, keepDraft, readDrafts, type LocalDraft,
} from "../src/features/valuations/components/workspace/model/local-draft";
import type { EditorSnapshot } from "../src/features/valuations/components/workspace/model/editor-history";
import type { AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import { buildFormulaIndex, compileFormula, formulaPlaceGroups, unreadFormulaReason } from "../src/features/valuations/services/formula-references";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { evaluateTableFormulas, getCellPrintedValue, isUnreadFormulaText } from "../src/features/valuations/services/table-formula-engine";
import { columnValueSuggestions, isTypedFigure, setCellFormula, type TableV2 } from "../src/features/valuations/services/table";
import { keepsAlive, setPageLeaving } from "../src/lib/page-leaving";

/* ── FAL-27: single letters ─────────────────────────────────────── */

const reader = () => createShortcutReader({ goKeys: new Set(["a", "c", "i", "p"]), canCreate: true });

test("FAL-27: a letter typed alone is a shortcut; a word typed out of its field is not", () => {
  const alone = reader();
  const read = alone.read("n", 1_000);
  assert.deepEqual(read, { match: { kind: "new" }, at: 1_000 + SHORTCUT_QUIET_MS });
  // «norte»: the «o» cancels the «n» (the palette drops what was waiting), and no letter of the rest fires.
  let at = 1_000;
  for (const key of "orte") assert.equal(alone.read(key, (at += 90)), null, key);
  // «gasto»: G A would have gone to Avalúos; the next letter comes before it fires.
  const word = reader();
  assert.equal(word.read("g", 5_000), null);
  assert.equal(word.read("a", 5_100)?.at, 5_100 + SHORTCUT_QUIET_MS, "it waits");
  assert.equal(word.read("s", 5_200), null);
  // «una casa»: an N in the middle of a word is not one, nor the G of «agua».
  const middle = reader();
  assert.equal(middle.read("u", 9_000), null);
  assert.equal(middle.read("n", 9_120), null);
  assert.equal(middle.read("g", 9_240), null);
  assert.equal(middle.read("a", 9_300), null);
});

test("FAL-27: the shortcuts of the list still work: N, G and its letter, / and ?", () => {
  const keys = reader();
  assert.equal(keys.read("g", 1_000), null);
  assert.deepEqual(keys.read("a", 1_300)?.match, { kind: "go", key: "a" });
  assert.equal(keys.read("g", 4_000), null);
  assert.equal(keys.read("z", 4_200), null, "no such destination");
  assert.deepEqual(keys.read("/", 8_000)?.match, { kind: "search" });
  assert.deepEqual(keys.read("?", 12_000)?.match, { kind: "help" });
  assert.deepEqual(keys.read("N", 16_000)?.match, { kind: "new" });
  assert.equal(keys.read("Shift", 20_000), null, "not text");
  assert.equal(createShortcutReader({ goKeys: new Set(), canCreate: false }).read("n", 1), null);
  keys.read("g", 24_000);
  keys.reset();
  assert.equal(keys.read("a", 24_500), null, "a field was entered in between");
});

test("FAL-27: never in the editor, a valuation's pages, a field, a list or a menu", () => {
  for (const path of ["/workspace", "/avaluos/3b1f/dictamen", "/avaluos/3b1f/memoria-calculo"]) assert.equal(isEditorPath(path), true, path);
  for (const path of ["/dashboard", "/avaluos", "/comparables/8"]) assert.equal(isEditorPath(path), false, path);
  const inside = (found: boolean, isContentEditable = false) => ({ isContentEditable, closest: () => (found ? {} : null) });
  assert.equal(isTypingTarget(inside(true)), true);
  assert.equal(isTypingTarget(inside(false, true)), true);
  assert.equal(isTypingTarget(inside(false)), false);
  assert.equal(isTypingTarget(null), false);
});

/* ── FAL-26: Ctrl+K and a folio ─────────────────────────────────── */

test("FAL-26: the valuation found opens in the editor", () => {
  const opened: string[] = [];
  const [command] = valuationCommands([{ id: "u-1", folio: "PRUEBA-0020", title: "Casa habitación", client: "Cliente Inventado", location: "Calle Uno 1", name: "Casa habitación", detail: "PRUEBA-0020 · Cliente Inventado" }], (href) => opened.push(href));
  assert.equal(command.label, "Casa habitación");
  assert.equal(command.hint, "PRUEBA-0020 · Cliente Inventado · Calle Uno 1");
  command.run();
  assert.deepEqual(opened, ["/workspace?id=u-1"]);
});

/* ── FAL-44: back to where he was ───────────────────────────────── */

test("FAL-44: the arrow returns to the list with its filters, never out of the app nor to the editor", () => {
  assert.equal(returnPageOf("/avaluos?q=casa&estado=nuevo"), "/avaluos?q=casa&estado=nuevo");
  assert.equal(returnPageLabel("/avaluos?q=casa"), "Volver a Avalúos");
  assert.equal(returnPageLabel("/comparables/12"), "Volver a Comparables");
  assert.equal(returnPageLabel("/dashboard"), "Volver al dashboard");
  for (const href of ["https://otro.test/", "//otro.test/avaluos", "/workspace?id=1", "/avaluos/1/dictamen", "/avaluos?x=1#y", "javascript:alert(1)", "/\\otro.test", null, ""]) {
    assert.equal(returnPageOf(href), null, String(href));
  }
});

test("FAL-44: the place is restored in the same valuation only, while it is recent", () => {
  const place = { sectionId: "terreno", scrollTop: 900, anchor: { attribute: "data-concept-id", id: "c1", offset: 12 }, focusConceptId: "c1" };
  const stored = JSON.stringify({ valuationId: "v1", sectionId: "terreno", place, at: 10_000 });
  assert.equal(readEditorPlace(stored, "v1", 20_000)?.sectionId, "terreno");
  assert.equal(readEditorPlace(stored, "v1", 20_000)?.place?.anchor?.id, "c1");
  assert.equal(readEditorPlace(stored, "v2", 20_000), null);
  assert.equal(readEditorPlace(stored, "v1", 10_000 + 13 * 3_600_000), null);
  assert.equal(readEditorPlace("{", "v1", 20_000), null);
  assert.equal(readEditorPlace(null, "v1", 20_000), null);
});

/* ── FAL-36: what was not saved before F5 ───────────────────────── */

function memoryStorage(limit = Number.POSITIVE_INFINITY) {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > limit) throw new Error("QuotaExceededError");
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  };
}

const snapshot = (text: string) => ({ caratula: { cliente: text }, meta: { folio: "PRUEBA-1" }, sections: [{ id: "caratula", title: text }] }) as unknown as EditorSnapshot;
const draft = (session: string, at: number, text: string, saving = false): LocalDraft => ({ session, at, saving, snapshot: snapshot(text) });

test("FAL-36: what was typed before F5 is offered when the valuation is opened again, and never put back by itself", () => {
  const storage = memoryStorage();
  const key = draftKey(7, "v1");
  keepDraft(storage, key, draft("a", 1_000, "uno"));
  keepDraft(storage, key, draft("a", 2_000, "uno dos"));
  assert.equal(readDrafts(storage, key, 3_000).length, 1, "one per opening of the editor");
  const offer = draftToOffer(readDrafts(storage, key, 3_000), snapshot("uno"), 500);
  assert.deepEqual(offer?.draft.snapshot, snapshot("uno dos"));
  assert.equal(offer?.savedAfter, false);
  // Another save after it: the offer says so.
  assert.equal(draftToOffer(readDrafts(storage, key, 3_000), snapshot("otro"), 60_000)?.savedAfter, true);
  // The server already has it: nothing to offer.
  assert.equal(draftToOffer(readDrafts(storage, key, 3_000), snapshot("uno dos"), 60_000), null);
  // The save on its way when the page left did arrive.
  assert.equal(draftToOffer([draft("b", 2_000, "x", true)], snapshot("y"), 2_500), null);
  assert.notEqual(draftToOffer([draft("b", 200_000, "x", true)], snapshot("y"), 2_500), null, "it did not arrive");
  // Not another person's nor another valuation's.
  assert.deepEqual(readDrafts(storage, draftKey(8, "v1"), 3_000), []);
  assert.deepEqual(readDrafts(storage, draftKey(7, "v2"), 3_000), []);
  dropDrafts(storage, key, "a", 4_000);
  assert.equal(storage.length, 0);
});

test("FAL-36: a draft still waiting for an answer is not lost to a newer one; without room, the newest stays", () => {
  const storage = memoryStorage();
  const key = draftKey(7, "v1");
  keepDraft(storage, key, draft("a", 1_000, "primero"));
  keepDraft(storage, key, draft("b", 2_000, "segundo"));
  assert.deepEqual(readDrafts(storage, key, 3_000).map((item) => item.session), ["b", "a"]);
  const one = JSON.stringify([draft("b", 2_000, "segundo")]).length;
  const tight = memoryStorage(one + 5);
  keepDraft(tight, key, draft("a", 1_000, "primero"));
  assert.equal(keepDraft(tight, key, draft("b", 2_000, "segundo")), true);
  assert.deepEqual(readDrafts(tight, key, 3_000).map((item) => item.session), ["b"]);
  assert.equal(keepDraft(memoryStorage(10), key, draft("b", 2_000, "segundo")), false, "no room: nothing breaks");
});

test("FAL-36: drafts go after a week and when signing out", () => {
  const storage = memoryStorage();
  keepDraft(storage, draftKey(7, "v1"), draft("a", 1_000, "uno"));
  storage.setItem("otra-cosa", "1");
  clearDrafts(storage, { olderThan: 2_000 });
  assert.equal(readDrafts(storage, draftKey(7, "v1"), 2_000).length, 1);
  assert.deepEqual(readDrafts(storage, draftKey(7, "v1"), 1_001 + DRAFT_MAX_AGE_MS), []);
  clearDrafts(storage);
  assert.equal(storage.length, 1, "only what is not a draft stays");
});

test("FAL-36: what a calculation sends as the page leaves outlives it, up to what browsers keep", () => {
  assert.equal(keepsAlive("{}"), false);
  setPageLeaving(true);
  assert.equal(keepsAlive("{}"), true);
  assert.equal(keepsAlive("x".repeat(61_000)), false);
  assert.equal(keepsAlive(new FormData()), false);
  setPageLeaving(false);
});

/* ── FAL-38: a listing by its address or its number ─────────────── */

test("FAL-38: the address of a listing or its number in the portal is looked for as such", () => {
  assert.deepEqual(listingSearch("3906277"), { kind: "id", id: "3906277" });
  assert.deepEqual(listingSearch(" MLM-2093847561 "), { kind: "id", id: "mlm-2093847561" });
  assert.deepEqual(listingSearch("https://www.portal.test/casa-en-venta-3906277.html?utm_source=x&gclid=1#fotos"),
    { kind: "url", page: "portal.test/casa-en-venta-3906277.html", params: [] });
  assert.deepEqual(listingSearch("portal.test/ver?id=3906277&utm_medium=m"), { kind: "url", page: "portal.test/ver", params: ["id=3906277"] });
  for (const words of ["Vallarta", "Av. Vallarta 1234", "h-3", "https://www.portal.test/", "colonia centro", ""]) assert.equal(listingSearch(words), null, words);
});

/* ── FAL-48: «Buscar valor» ─────────────────────────────────────── */

const concept = (id: string, label: string, value: string): Concept => ({ id, label, value, enabled: true });
const block = (id: string, title: string, extra: Partial<Block> = {}): Block => ({
  id, title, sectionLabel: "", enabled: true, concepts: [], images: [], tables: [], apartados: [], ...extra,
} as Block);
const section = (id: string, title: string, blocks: Block[], extra: Partial<AppSection> = {}): AppSection =>
  ({ id, label: "", title, enabled: true, blocks, ...extra }) as AppSection;
const table = (id: string, title: string): TableContent => ({
  id, title, enabled: true,
  version: 2,
  columns: [{ id: "c1", name: "A" }],
  rows: [{ id: "r1", cells: { c1: { kind: "value", value: "10" } } }],
} as unknown as TableContent);

test("FAL-48: «Buscar valor» lists the sections in the order of the document, those with tables only in their place", () => {
  const index = buildFormulaIndex([
    section("caratula", "Carátula", [block("b0", "DATOS", { concepts: [concept("k0", "Superficie", "100")] })]),
    section("terreno", "Terreno", [block("b1", "MEDIDAS", { tables: [table("t1", "Medidas")] })]),
    section("borrada", "Borrada", [block("bx", "X", { concepts: [concept("kx", "Nada", "1")] })], { removed: true }),
    section("construccion", "Construcción", [
      block("b2", "TIPOS", { tables: [table("t2", "Tipos")] }),
      block("b3", "ÁREAS", { concepts: [concept("k3", "Área", "50")] }),
    ]),
    section("conclusiones", "Conclusión", [block("b4", "VALOR", { concepts: [concept("k4", "Valor", "1")] })]),
  ]);
  const shown = (entry: { removed: boolean }) => !entry.removed;
  const groups = formulaPlaceGroups(index.concepts.filter(shown), index.tables.filter(shown));
  assert.deepEqual(groups.map((group) => group.title), ["Carátula", "Terreno", "Construcción", "Conclusión"]);
  assert.deepEqual(groups[2].places.map((place) => place.block), ["TIPOS", "ÁREAS"]);
  assert.ok(index.conceptById.size >= 4, "a formula that reads a removed section still finds it");
});

/* ── FAL-50: VUR 0 ──────────────────────────────────────────────── */

test("FAL-50: the rows of costs whose age reached their useful life say which life their age factor takes", () => {
  const row = (ref: string, age: number | null, usefulLife: number | null, ageFactor: number | null = null) => ({ ref, age, usefulLife, ageFactor });
  assert.equal(exhaustedLifeNote([row("T-1", 10, 60), row("T-2", null, 30), row("T-3", 5, 0)]), null);
  assert.match(exhaustedLifeNote([row("1", 30, 30)])!, /^Ref\. 1: vida útil remanente \(VUR\) 0.*edad \+ 1/);
  const both = exhaustedLifeNote([row("T-1", 30, 30), row("T-2", 40, 30), row("T-3", 31, 30, 0.2)])!;
  assert.match(both, /^Ref\. T-1, T-2 y T-3:/);
  assert.match(both, /de T-1 y T-2 se calcula/);
  assert.match(both, /de T-3 es el que escribiste/);
});

/* ── FAL-08 and FAL-09 ──────────────────────────────────────────── */

const gridOf = (values: string[][]): TableV2 => ({
  id: "t", title: "T", enabled: true,
  version: 2,
  columns: values[0].map((_, index) => ({ id: `c${index + 1}`, name: String.fromCharCode(65 + index) })),
  rows: values.map((cells, row) => ({ id: `r${row + 1}`, cells: Object.fromEntries(cells.map((value, index) => [`c${index + 1}`, { kind: "value" as const, value }])) })),
}) as unknown as TableV2;

test("FAL-08: «1» under «12a» is not completed to «12a»; a text still is", () => {
  const grid = gridOf([["12a"], ["1,250.00"], ["12 de octubre"], [""]]);
  for (const typed of ["1", "12", "1,2", "$ 1", "1.", "12 %", "-1"]) assert.deepEqual(columnValueSuggestions(grid, "c1", "r4", typed), [], typed);
  assert.deepEqual(columnValueSuggestions(grid, "c1", "r4", "12a".slice(0, 2) + " d"), ["12 de octubre"]);
  assert.deepEqual(columnValueSuggestions(gridOf([["Regular"], [""]]), "c1", "r2", "re"), ["Regular"]);
  assert.equal(isTypedFigure("12a"), false);
  assert.equal(isTypedFigure("-"), false);
});

test("FAL-09: a formula that cannot be read prints «—», never as written, and the editor says why", () => {
  const grid = gridOf([["100", "=BUSCARV(A1;A1:A1;1)"], ["=A1+", "=SUMA(A1"]]);
  const results = evaluateTableFormulas(grid);
  assert.equal(getCellPrintedValue(grid, "r1", "c2", results), "—");
  assert.equal(getCellPrintedValue(grid, "r2", "c1", results), "—");
  assert.equal(getCellPrintedValue(grid, "r1", "c1", results), "100");
  assert.equal(getCellPrintedValue(gridOf([["====="]]), "r1", "c1", new Map()), "=====", "a line of signs is not a formula");
  const scope = { index: buildFormulaIndex([]), table: grid };
  assert.match(unreadFormulaReason("=BUSCARV(A1;A1:A1;1)", scope)!, /La función «BUSCARV» no existe/);
  assert.match(unreadFormulaReason("=SUMA(A1", scope)!, /paréntesis/);
  assert.equal(unreadFormulaReason("=", scope), null);
  assert.equal(isUnreadFormulaText("Superficie = 20"), false);
  const unread = { id: "k", label: "Superficie", value: "=BUSCARV(A1;B:C;2)", enabled: true } as Concept;
  assert.equal(renderToStaticMarkup(createElement(DocumentConceptValue, { concept: unread })), "—");
  // The text of a paragraph is the appraiser's: nothing in it is a formula.
  assert.match(renderToStaticMarkup(createElement(DocumentConceptValue, { concept: { ...unread, type: "paragraph" } as Concept })), /BUSCARV/);
});

test("FAL-09: EXP is a function, as in Excel", () => {
  const grid = gridOf([["1", ""]]);
  const compiled = compileFormula("=EXP(A1)", { index: buildFormulaIndex([]), table: grid });
  assert.ok(compiled.ok);
  const written = setCellFormula(grid, "r1", "c2", compiled.formula);
  const result = evaluateTableFormulas(written).get("r1:c2");
  assert.ok(result?.ok);
  assert.ok(Math.abs(result.value - Math.E) < 1e-12);
});

/* ── The branches together ──────────────────────────────────────── */

test("a long table in two halves repeats «Continuación: …» on its next page, as any table", () => {
  const items = documentBlockFlowItems(block("b", "MÉTODOS", {
    apartados: [{ id: "a", title: "DATOS", enabled: true, concepts: [], images: [], tables: [table("t", "Datos")] }] as unknown as Block["apartados"],
  }), { renderTitleBar: true } as Parameters<typeof documentBlockFlowItems>[1]);
  const titled = items.filter((item) => item.continuation);
  assert.ok(titled.length > 0, "the rows with a table carry the title they are under");
  const halves = inTableHalves(items);
  assert.deepEqual(halves.map((item) => item.continuation), items.map((item) => item.continuation));
  assert.deepEqual(halves.map((item) => Boolean(item.renderTableFragment)), items.map((item) => Boolean(item.renderTableFragment)), "and split by rows as before");
});

test("the round has one print version: a dictamen concluded before it keeps every earlier rule", () => {
  // 3 is the round of the videos 9.2 and 9.3; 4, its QA of 2 Dec 2026 (boxes as wide as what they hold);
  // 5, the week 9 round: boxes only framed, frame of the tables from the document, and the concepts
  // of the videos 9.6–9.9 (MXN, framed cells, sangría of paragraphs, half the gap), the carátula
  // (spacer dot, signature lines, title as written, marked captions) and the dictamen
  // (page numbers, tight conclusion, comparable fichas framed, a lone image that does not load);
  // 6, the round of the videos 9.16 and 9.17 (6 Dec 2026).
  // 7, hectares (video 10.3, 8 Dec 2026): surfaces and unit values carry their unit through the formulas.
  assert.equal(CURRENT_PRINT_VERSION, 7);
});
