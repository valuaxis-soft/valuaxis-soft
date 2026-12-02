/**
 * «Agregar → Fórmula» and the methods ready to fill in (video 9.2, 5:33 and
 * 6:46): how a formula is read and set, that it travels with every copy, and
 * that the methods give the figures of the firm's workbook.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { copyConceptAsIndependent } from "../src/features/valuations/concept-links";
import { DocumentFormula, FormulaMath } from "../src/features/valuations/components/document-formula";
import { DocumentParagraph } from "../src/features/valuations/components/document-paragraph";
import { createConcept } from "../src/features/valuations/components/workspace/model/content-factories";
import { buildSectionsPayload } from "../src/features/valuations/components/workspace/model/save-payload";
import { conceptMetadataFromContent, hydrateConceptMetadata } from "../src/features/valuations/metadata";
import type { AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import { conceptCreationPreset } from "../src/features/valuations/services/concept-types";
import { stripClientDataFromSections } from "../src/features/valuations/services/document-template";
import { formulaLegendLines, formulaNotices, readFormula, readFormulaDisplay, type FormulaNode } from "../src/features/valuations/services/formula-notation";
import { FORMULA_TEMPLATES, insertFormulaPiece, nextFormulaPlace, FORMULA_STRUCTURES } from "../src/features/valuations/services/formula-templates";
import { METHOD_TEMPLATES } from "../src/features/valuations/services/method-templates";
import { duplicateBlock } from "../src/features/valuations/services/structure-transfer";
import { ensureTableV2, type TableV2 } from "../src/features/valuations/services/table";
import { hasTextToClean } from "../src/features/valuations/services/text-cleanup";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";
import "./support/ssr-portal-shim";

/** The formula in a short notation, to read what was understood. */
const shown = (node: FormulaNode): string => {
  switch (node.kind) {
    case "row": return node.items.map(shown).join(" ");
    case "fraction": return `frac{${shown(node.over)}|${shown(node.under)}}`;
    case "script": return `${shown(node.base)}${node.sub ? `_{${shown(node.sub)}}` : ""}${node.sup ? `^{${shown(node.sup)}}` : ""}`;
    case "fence": return `${node.open}${shown(node.of)}${node.close}`;
    case "root": return `root{${shown(node.of)}${node.index ? `|${shown(node.index)}` : ""}}`;
    case "limits": return `${node.operator}_{${node.sub ? shown(node.sub) : ""}}^{${node.sup ? shown(node.sup) : ""}}`;
    case "overline": return `bar{${shown(node.of)}}`;
    case "space": return "~";
    case "place": return "□";
    default: return node.text;
  }
};
const read = (source: string) => readFormula(source).map(shown).join(" ; ");

test("a formula written on a line is read as it is set: fractions, powers, subscripts, roots and brackets", () => {
  assert.equal(read("Costo A = (Capacidad A / Capacidad B)^n × (Costo B)"), "Costo A = (frac{Capacidad A|Capacidad B})^{n} × (Costo B)");
  // As the appraiser types it, with an x to multiply.
  assert.equal(read("VAN = Cr x [1 - (E/T x A + Fc x B + Fo x C)]"), "VAN = Cr × [1 − (frac{E|T} × A + Fc × B + Fo × C)]");
  assert.equal(read("D_n = (B_d * n)/(T)"), "D_{n} = frac{B_{d} × n|T}");
  assert.equal(read("√[3](x + 1)"), "root{x + 1|3}");
  assert.equal(read("√x"), "root{x}");
  assert.equal(read("∑_(i=1)^n x_i^2"), "∑_{i = 1}^{n} ~ x_{i}^{2}");
  assert.equal(read("x^-1"), "x^{− 1}");
  assert.equal(read("‾(x)"), "bar{x}");
  assert.equal(read("((a))/b"), "frac{(a)|b}");
  assert.equal(read("a ≤ b\nc != d"), "a ≤ b ; c ≠ d");
  assert.equal(read("\"km/h\" + 1,234.50"), "km/h + 1,234.50");
  // A multiplication is an x between two things, not the variable at the end.
  assert.equal(read("y = 2 + x"), "y = 2 + x");
});

test("what cannot be read shows as written, never throws and is said", () => {
  for (const source of ["(a + b", "a)", "a/", "^", "_", "√", "[", "/", "((((", "a^", "∑", "‾", "}{", "(".repeat(300), `${"(".repeat(200)}a${")".repeat(200)}`, "\"abierto"]) {
    assert.doesNotThrow(() => readFormula(source), source);
    assert.doesNotThrow(() => renderToStaticMarkup(<FormulaMath source={source} />), source);
  }
  assert.equal(read("(a + b"), "( a + b");
  assert.deepEqual(formulaNotices("a/b"), []);
  assert.match(formulaNotices("(a + b")[0], /sin su pareja/);
  assert.match(formulaNotices("a/□").join(), /□/);
  assert.deepEqual(readFormula("  \n "), []);
});

test("it prints as MathML, with the brackets that grow, without scripts nor outside resources", () => {
  const html = renderToStaticMarkup(<DocumentFormula source="VAN = Cr × [1 − (E/T × A)]" display={{ size: "large", align: "center", legend: "Donde:\nE = Edad efectiva\n  T = Vida útil" }} />);
  assert.match(html, /<math /);
  assert.match(html, /<mfrac><mi>E<\/mi><mi>T<\/mi><\/mfrac>/);
  assert.match(html, /<mo fence="true" stretchy="true" form="prefix">\[<\/mo>/);
  assert.match(html, /<strong>E<\/strong> = Edad efectiva/);
  assert.match(html, /font-bold italic">Donde:/);
  assert.doesNotMatch(html, /https?:|<script|<img/);
  // Text is text: nothing typed becomes markup.
  assert.doesNotMatch(renderToStaticMarkup(<FormulaMath source={'<script>alert(1)</script>'} />), /<script/);
  assert.deepEqual(formulaLegendLines("A, B = Pesos:\n    A = Edad"), [
    { indent: 0, term: "A, B", text: "Pesos:", heading: false },
    { indent: 2, term: "A", text: "Edad", heading: false },
  ]);
});

test("the buttons insert a piece, wrap what is selected and Tab goes to the next place", () => {
  const fraction = FORMULA_STRUCTURES[0];
  assert.deepEqual(insertFormulaPiece("", 0, 0, fraction), { text: "(□)/(□)", start: 1, end: 2 });
  assert.deepEqual(insertFormulaPiece("x + 1", 0, 5, fraction), { text: "(x + 1)/(□)", start: 9, end: 10 });
  // What is selected is taken as typed, also a dollar sign.
  assert.equal(insertFormulaPiece("$&", 0, 2, fraction).text, "($&)/(□)");
  assert.deepEqual(nextFormulaPlace("(a)/(□)", 0), { start: 5, end: 6 });
  assert.equal(nextFormulaPlace("a", 0), null);
  for (const template of FORMULA_TEMPLATES) assert.deepEqual(formulaNotices(template.source), [], template.name);
});

const formula = (value = "a/b"): Concept => ({ ...createConcept(undefined, "formula"), value, formulaDisplay: { size: "xlarge", align: "left", legend: "Donde:\na = Dato" } });

test("a formula is a paragraph with how it prints: saved, read back, and the old code prints the line", () => {
  const concept = createConcept(undefined, "formula");
  assert.equal(concept.type, "paragraph");
  assert.equal(concept.label, "");
  assert.deepEqual(concept.formulaDisplay, conceptCreationPreset("formula").formulaDisplay);
  const stored = JSON.parse(JSON.stringify(conceptMetadataFromContent(formula())));
  assert.deepEqual(hydrateConceptMetadata(stored).formulaDisplay, { size: "xlarge", align: "left", legend: "Donde:\na = Dato" });
  assert.equal(hydrateConceptMetadata(stored).type, "paragraph");
  // A concept of before has none, and takes none.
  assert.equal("formulaDisplay" in conceptMetadataFromContent({ type: "paragraph" }), false);
  assert.equal("formulaDisplay" in hydrateConceptMetadata({ type: "paragraph" }), false);
  assert.deepEqual(readFormulaDisplay({ size: "x", align: 7, legend: 3 }), { size: "large", align: "center" });
  assert.equal(readFormulaDisplay("x"), undefined);
  assert.match(renderToStaticMarkup(<DocumentParagraph concept={formula()} />), /<mfrac>/);
  assert.doesNotMatch(renderToStaticMarkup(<DocumentParagraph concept={{ ...formula(), formulaDisplay: undefined }} />), /<mfrac>/);
});

const block = (concepts: Concept[]): Block => ({ id: "b", title: "BLOQUE", sectionLabel: "", enabled: true, required: false, concepts, apartados: [{ id: "a", title: "SUB", enabled: true, concepts: concepts.map((concept) => ({ ...concept, id: `${concept.id}-s` })), tables: [], images: [] }], tables: [], images: [] });
const section = (blocks: Block[], id = "metodosAlternativos"): AppSection => ({ id, label: "", title: "MÉTODOS", sourceFile: "", enabled: true, required: false, blocks });

test("duplicated, copied, in the save and in a template without data, the formula keeps how it prints", () => {
  assert.deepEqual(copyConceptAsIndependent(formula(), "nuevo").formulaDisplay, formula().formulaDisplay);
  const duplicated = duplicateBlock([section([block([formula()])])], "metodosAlternativos", "b");
  const copy = duplicated.sections[0].blocks[1];
  assert.equal(copy.concepts[0].value, "a/b");
  assert.deepEqual(copy.apartados[0].concepts[0].formulaDisplay, formula().formulaDisplay);
  const payload = buildSectionsPayload([section([block([formula()])])]);
  assert.deepEqual((payload[0].blocks[0].concepts[0] as { formulaDisplay?: unknown }).formulaDisplay, formula().formulaDisplay);
  // Not chosen among the texts of the template, it still comes: it is the method's.
  const concept = formula();
  const [template] = stripClientDataFromSections([section([block([concept])], "datos")], { includeImages: false, valuationTexts: [`datos/${concept.id}`, `datos/${concept.id}-s`] });
  assert.equal(template.blocks[0].concepts[0].value, "a/b");
  assert.deepEqual(template.blocks[0].concepts[0].formulaDisplay, formula().formulaDisplay);
  // Cleaning texts never touches it.
  assert.equal(hasTextToClean({ ...formula("a   /  b") }), false);
});

/* ── The methods of the workbook ───────────────────────────────────── */

const build = (key: string) => METHOD_TEMPLATES.find((method) => method.key === key)!.build(randomUUID);

/** Fills the cells of the method's last table («row,column» → text) and returns its value. */
function valueOf(key: string, cells: Record<string, string>): string {
  const own = build(key);
  const last = own.apartados.at(-1)!;
  const table = structuredClone(ensureTableV2(last.tables[0])) as TableV2;
  for (const [place, value] of Object.entries(cells)) {
    const [row, column] = place.split(",").map(Number);
    table.rows[row].cells[table.columns[column].id] = { kind: "value", value };
  }
  last.tables = [table as unknown as TableContent];
  const [done] = applyValuationFormulas([section([own])]);
  return done.blocks[0].apartados.at(-1)!.concepts[0].value;
}

test("the methods give the workbook's figures (METODOS ALTERNATIVOS, docs/fase0/metodologia/04)", () => {
  // AH162: 805,000. AH264: 1,290,000. AH356: 930,000.
  assert.equal(valueOf("mexicano", { "0,0": "1600000", "0,1": "14", "0,2": "30", "0,3": "0.55", "0,4": "0.45" }), "805000");
  assert.equal(valueOf("marston-agg", { "0,0": "1600000", "0,2": "30", "0,4": "14" }), "1290000");
  assert.equal(valueOf("helio-de-caires", { "0,0": "1600000", "0,1": "14", "0,2": "0.9955", "0,4": "0.48041" }), "930000");
  // AH55: 855,000, with the subject's resultant depreciation factor of the cost approach (0.5924).
  const offers: Array<[string, string]> = [["7600", "1480000"], ["10150", "1350000"], ["6540", "1475000"], ["11400", "1352000"], ["7150", "1450000"]];
  const cells = Object.fromEntries(offers.flatMap(([capacity, price], row) => [[`${row},5`, capacity], [`${row},6`, price], [`${row},9`, "0.5924"]]));
  assert.equal(valueOf("costo-capacidad", { ...cells, "5,5": "8400" }), "855000");
});

test("a method is an ordinary block with its formula, blank until it is filled in", () => {
  for (const method of METHOD_TEMPLATES) {
    const own = method.build(randomUUID);
    const [done] = applyValuationFormulas([section([own])]);
    const value = done.blocks[0].apartados.at(-1)!.concepts[0];
    assert.equal(value.value, "", `${method.name}: empty until filled in, no «CERO PESOS» (video 9.2)`);
    assert.ok(own.apartados[0].concepts[0].formulaDisplay, method.name);
    assert.equal(own.id.startsWith("motor-"), false);
    // Two of the same method never share an id.
    const ids = (block: Block) => [block.id, ...block.apartados.flatMap((apartado) => [apartado.id, ...apartado.concepts.map((concept) => concept.id), ...apartado.tables.map((table) => table.id)])];
    assert.equal(ids(own).filter((id) => ids(method.build(randomUUID)).includes(id)).length, 0);
  }
});
