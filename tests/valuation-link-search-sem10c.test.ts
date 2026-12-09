/**
 * Video 10.4 (02:25–06:35): «Buscar un valor del avalúo (número)» did not
 * offer «Superficie total de construcción» because its datum, «250.00 m²»,
 * was written in a concept of type Texto; and «frente» offered first a
 * definition that only says the word. Both searches find the same concepts,
 * with the same criterion, and a link takes the datum of the concept chosen
 * by its id. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { linkConceptValueTo } from "../src/features/valuations/concept-links";
import type { AppSection, Block, Concept } from "../src/features/valuations/model";
import { linkableConcepts } from "../src/features/valuations/services/concept-link-suggestions";
import { buildFormulaIndex, compileFormula } from "../src/features/valuations/services/formula-references";
import { matchesSearch, rankedBySearch } from "../src/features/valuations/services/link-relations";
import { applyValuationFormulas, conceptHasNumericValue, conceptSourceValue } from "../src/features/valuations/services/valuation-formulas";

const text = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, type: "text", enabled: true, ...extra });
const block = (id: string, title: string, concepts: Concept[]): Block => ({ id, title, sectionLabel: "", enabled: true, required: false, concepts, apartados: [], tables: [], images: [] });
const section = (id: string, title: string, blocks: Block[]): AppSection => ({ id, label: title, title, sourceFile: "", enabled: true, required: false, blocks });

/** The carátula and Info terreno as Álvaro had them: the surfaces written with their unit in concepts of type Texto. */
function document(): AppSection[] {
  return [
    section("caratula", "CARATULA", [block("caracteristicas", "CARACTERÍSTICAS", [
      text("car-sup-c", "Superficie total de construcción", "250.00 m²"),
      { id: "factor", label: "Factor de ubicación", value: "Reconoce la ubicación en la manzana: 1, 2, 3 o 4 frentes o sin frente.", type: "longText", enabled: true },
    ])]),
    section("terreno", "INFO TERRENO", [block("configuracion", "CONFIGURACIÓN Y TOPOGRAFÍA", [
      text("fondo", "Fondo del terreno (m)", "20.00 m", { valueFormat: "m" }),
      text("frente", "Frente del terreno (m)", "15.00 m", { valueFormat: "m" }),
      { id: "sup-t", label: "Superficie total de Terreno (m²)", value: "3857.5", type: "number", valueFormat: "m2", enabled: true },
      text("sup-c", "Sup. total de Construcción (m²)", "250.00 m²", { valueFormat: "m" }),
      text("libre", "Frente que se vincula", ""),
    ])]),
  ];
}

test("a datum written with its unit in a concept of type Texto is a number for the formulas (video 10.4, 02:45)", () => {
  assert.equal(conceptHasNumericValue({ type: "text", value: "250.00 m²" }), true);
  assert.equal(conceptHasNumericValue({ value: "20.00 m" }), true, "a concept without a type, as the template leaves them");
  assert.equal(conceptHasNumericValue({ type: "text", value: "$ 9,000.00 MXN" }), true);
  // As the formula reads it: 250.
  assert.deepEqual(conceptSourceValue(text("sup-c", "Sup. total de Construcción (m²)", "250.00 m²")), { kind: "number", value: 250, money: false });
  // What is not one figure stays a text.
  for (const value of ["Jalisco", "5 de noviembre de 2026", "Casa habitación.", "1 a 3 niveles", ""]) {
    assert.equal(conceptHasNumericValue({ type: "text", value }), false, value);
  }
  assert.equal(conceptHasNumericValue({ type: "date", value: "2026-04-29" }), false);
  // «Buscar texto» still offers the surface as written: only a bare figure is left out there.
  assert.equal(conceptHasNumericValue({ type: "text", value: "250.00 m²" }, { withUnit: false }), false);
  assert.equal(conceptHasNumericValue({ type: "text", value: "250.00" }, { withUnit: false }), true);
});

test("the formula that names «Sup. total de Construcción (m²)» computes 250", () => {
  const sections = document();
  const index = buildFormulaIndex(sections);
  const compiled = compileFormula("=[Sup. total de Construcción (m²)]*2", { index });
  assert.ok(compiled.ok);
  const withFormula = sections.map((item) => item.id !== "terreno" ? item : {
    ...item,
    blocks: item.blocks.map((entry) => ({ ...entry, concepts: [...entry.concepts, { id: "doble", label: "Doble", value: "", type: "number" as const, enabled: true, formula: compiled.formula }] })),
  });
  const computed = applyValuationFormulas(withFormula).flatMap((item) => item.blocks.flatMap((entry) => entry.concepts)).find((concept) => concept.id === "doble");
  assert.equal(Number(computed?.value), 500);
});

test("«sup const» and «tot» find the surfaces of the carátula and of Info terreno, in every search", () => {
  const all = linkableConcepts(document());
  const titles = (query: string) => rankedBySearch(all, query, (item) => ({ title: item.concept.label, rest: `${item.concept.value} ${item.location}` })).map((item) => item.concept.label);
  assert.deepEqual(titles("sup const"), ["Superficie total de construcción", "Sup. total de Construcción (m²)"]);
  assert.deepEqual(titles("SUPERFICIE construccion"), ["Superficie total de construcción"], "accents and capitals aside");
  assert.deepEqual(titles("tot"), ["Superficie total de construcción", "Superficie total de Terreno (m²)", "Sup. total de Construcción (m²)"]);
  // The formula's search reads the same words in the same way.
  assert.ok(matchesSearch("Sup. total de Construcción (m²) INFO TERRENO", "sup const"));
});

test("«frente» lists the concepts called so first, and the definition that only says the word after (video 10.4, 05:20)", () => {
  const all = linkableConcepts(document());
  const ranked = rankedBySearch(all, "frente", (item) => ({ title: item.concept.label, rest: `${item.concept.value} ${item.location}` })).map((item) => item.concept.id);
  assert.deepEqual(ranked, ["frente", "libre", "factor"]);
  // Without a search, everything in document order.
  assert.deepEqual(rankedBySearch(all, "  ", () => ({ title: "", rest: "" })).map((item) => item.concept.id), all.map((item) => item.concept.id));
});

test("a deleted concept is offered by no search, and coming back with «Deshacer» it is offered again", () => {
  const sections = document();
  const without = sections.map((item) => ({ ...item, blocks: item.blocks.map((entry) => ({ ...entry, concepts: entry.concepts.filter((concept) => concept.id !== "fondo") })) }));
  const offered = (doc: AppSection[]) => ({
    link: linkableConcepts(doc).some((item) => item.concept.id === "fondo"),
    formula: buildFormulaIndex(doc).concepts.some((entry) => entry.id === "fondo" && conceptHasNumericValue(entry.concept)),
  });
  assert.deepEqual(offered(sections), { link: true, formula: true });
  assert.deepEqual(offered(without), { link: false, formula: false });
  // «Deshacer» returns the document as it was: the same object, offered again.
  assert.deepEqual(offered(sections), { link: true, formula: true });
});

test("linking takes the datum of the concept chosen by its id, also with another of the same title", () => {
  const concepts = [
    text("frente-a", "Frente", "15.00 m"),
    text("frente-b", "Frente", "22.40 m"),
    text("libre", "Frente que se vincula", ""),
  ];
  const linked = linkConceptValueTo(concepts, "libre", "frente-b");
  assert.equal(linked.find((concept) => concept.id === "libre")?.value, "22.40 m");
  // A concept that no longer exists links nothing: no other datum takes its place.
  assert.deepEqual(linkConceptValueTo(concepts.filter((concept) => concept.id !== "frente-b"), "libre", "frente-b"), concepts.filter((concept) => concept.id !== "frente-b"));
});
