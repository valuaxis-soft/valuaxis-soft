/**
 * QA of 16 Dec 2026: «C1 #723» typed in the REF. column of the machinery
 * market was sent, refused by the save (HTTP 400) and left the calculation
 * «Este cálculo no se está guardando». The cells check the reference with the
 * schema's own rule before sending it, and say why in Spanish.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { machineryRefProblem } from "../src/features/valuations/calculation/machinery-refs";
import { machineryInputSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { workbookMarket } from "./machinery-workbook.fixture";

const withFirstRef = (ref: string) => ({ market: { ...workbookMarket, offers: workbookMarket.offers.map((offer, index) => (index === 0 ? { ...offer, ref } : offer)) } });
const others = workbookMarket.offers.slice(1).map((offer) => offer.ref);

test("a reference with a space or a dot is caught in the cell, with what to write instead", () => {
  assert.equal(machineryInputSchema.safeParse(withFirstRef("C1 #723")).success, false, "the save refuses it");
  assert.equal(
    machineryRefProblem("C1 #723", others),
    "La referencia «C1 #723» no se guardó: no lleva espacios ni puntos. Escríbela, por ejemplo, como C1-#723.",
  );
  assert.match(machineryRefProblem("C1.5", others) ?? "", /no lleva espacios ni puntos.*C1-5/);
});

test("too long, or the reference of another row, is caught too; the save refuses both", () => {
  const long = "C".repeat(21);
  assert.equal(machineryInputSchema.safeParse(withFirstRef(long)).success, false);
  assert.match(machineryRefProblem(long, others) ?? "", /hasta 20 caracteres/);
  assert.equal(machineryInputSchema.safeParse(withFirstRef("c2")).success, false);
  assert.match(machineryRefProblem("c2", others) ?? "", /ya la tiene otro renglón/);
});

test("what the cell lets through, the save takes", () => {
  for (const ref of ["C1", "C1-723", "C1#723", "Oferta_7", " C6 "]) {
    assert.equal(machineryRefProblem(ref, others), null, ref);
    assert.equal(machineryInputSchema.safeParse(withFirstRef(ref.trim())).success, true, ref);
  }
  // Empty waits in the capture, as a row still being written.
  assert.equal(machineryRefProblem("  ", others), null);
});
