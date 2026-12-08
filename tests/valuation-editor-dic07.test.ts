/**
 * Two regressions Álvaro reported on 7 Dec 2026 while recording tutorials:
 * «Buscar valor» of a formula opened and closed at once in every concept
 * after it was opened from an amount in words, and a new concept linked to
 * the «Solicitante» of the template kept its own type (a date, a number) and
 * showed nothing. Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { formulaPickerOpen } from "../src/features/valuations/components/editor/formula-editing";
import { changeExistingConceptRelation, linkConceptValueTo, resolveEffectiveConcept } from "../src/features/valuations/concept-links";
import type { Concept } from "../src/features/valuations/model";
import { linkedToSource } from "../src/features/valuations/services/concept-link-suggestions";
import { isNumericConcept } from "../src/features/valuations/services/concept-value-format";

test("«Buscar valor» belongs to the formula it was opened for: once that one ends, the next «=» starts without it", () => {
  assert.equal(formulaPickerOpen("concept:monto", { fieldKey: "concept:monto" }), true);
  // The amount in words left the screen with the picker open: nothing is being written…
  assert.equal(formulaPickerOpen("concept:monto", null), false);
  // …and the «=» of another concept does not open it (it took the focus and closed the formula at once).
  assert.equal(formulaPickerOpen("concept:monto", { fieldKey: "concept:otro" }), false);
  assert.equal(formulaPickerOpen(null, { fieldKey: "concept:otro" }), false);
});

// The template's concepts carry no type: «Solicitante» of Datos is a text.
const solicitante: Concept = { id: "datos-block-1-antecedentes-concept-1", label: "Solicitante", value: "Lourdes Inventada Gómez", enabled: true };
const fresh = (type: Concept["type"], extra: Partial<Concept> = {}): Concept => ({ id: "nuevo", label: "Solicitante", value: "", type, enabled: true, ...extra });

for (const type of ["date", "number", "currency", "phone"] as const) {
  test(`a new ${type} concept linked to the template's «Solicitante» takes its datum as a text and shows it`, () => {
    const linked = linkConceptValueTo([solicitante, fresh(type)], "nuevo", solicitante.id);
    const concept = linked.find((item) => item.id === "nuevo")!;
    assert.equal(concept.type, "text");
    assert.equal(isNumericConcept(concept), false);
    assert.equal(resolveEffectiveConcept(concept, linked).value, "Lourdes Inventada Gómez");
    assert.equal(concept.valueKey, linked[0].valueKey, "still linked to the original");
    assert.equal(concept.label, "Solicitante", "its title stays its own");
  });
}

test("«Vincular con…» (a relation with its source) and «Copiar solo dato» bring the datum as a text too", () => {
  const viaRelation = changeExistingConceptRelation([solicitante, fresh("date", { headerDate: "valuation" })], "nuevo", "value", solicitante.id);
  const linked = viaRelation.find((item) => item.id === "nuevo")!;
  assert.equal(linked.type, "text");
  assert.equal(linked.headerDate, undefined, "it no longer follows the header's date");

  const peers = linkConceptValueTo([solicitante, fresh("text")], "nuevo", solicitante.id);
  const copied = changeExistingConceptRelation(peers.map((item) => (item.id === "nuevo" ? { ...item, type: "number" as const } : item)), "nuevo", "copyValue");
  assert.equal(copied.find((item) => item.id === "nuevo")?.type, "text");
});

test("the automatic link of an import takes the datum as a text when its source has no type", () => {
  const linked = linkedToSource(fresh("date"), { ...solicitante, valueKey: "k-solicitante" });
  assert.equal(linked.type, "text");
  assert.equal(linked.value, "Lourdes Inventada Gómez");
});

test("a typed source keeps giving its own type", () => {
  const superficie: Concept = { id: "sup", label: "Superficie", value: "160", type: "measurement", enabled: true };
  const linked = linkConceptValueTo([superficie, fresh("text")], "nuevo", "sup");
  assert.equal(linked.find((item) => item.id === "nuevo")?.type, "measurement");
});
