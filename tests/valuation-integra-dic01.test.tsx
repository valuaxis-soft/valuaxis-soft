/**
 * Integration of the round of videos 9.2 and 9.3 (1 Dec 2026): what only
 * shows when the branches are together. Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";

import type { AppSection, Concept } from "../src/features/valuations/model";
import { METHOD_TEMPLATES } from "../src/features/valuations/services/method-templates";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";
import { formatConceptValueForDocument } from "../src/features/valuations/services/concept-value-format";
import { DEFAULT_NUMBER_PRESENTATION } from "../src/features/valuations/services/number-presentation";

let n = 0;
const newId = () => `id-${++n}`;
const sectionWith = (blocks: AppSection["blocks"]): AppSection => ({ id: "metodos", label: "XII", title: "MÉTODOS", sourceFile: "", enabled: true, required: false, blocks });
const results = (sections: AppSection[]) => sections[0].blocks.flatMap((block) => block.apartados.flatMap((apartado) => apartado.concepts))
  .filter((concept: Concept) => concept.valueFormat === "words" || concept.valueFormat === "mxn-mn");

test("a «Método» not filled in prints no figure nor words; a dictamen concluded before keeps its zero", () => {
  for (const method of METHOD_TEMPLATES) {
    const sections = [sectionWith([method.build(newId)])];
    const now = results(applyValuationFormulas(sections));
    assert.ok(now.length >= 2, method.name);
    for (const concept of now) {
      assert.equal(concept.value, "", `${method.name}: ${concept.label}`);
      assert.equal(formatConceptValueForDocument(concept, DEFAULT_NUMBER_PRESENTATION), "");
    }
    const before = results(applyValuationFormulas(sections, { blankAsEmpty: false }));
    assert.ok(before.some((concept) => concept.value !== ""), `${method.name}: a zero as before`);
  }
});
