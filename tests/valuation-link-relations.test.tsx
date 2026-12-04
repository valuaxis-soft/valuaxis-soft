/**
 * Links of the editor, uniform whatever they follow (video 9.7, 04:15–11:01):
 * the search of «Vincular con…» ignores accents and capitals, every link
 * offers the same «Relación», and «Seleccionar conceptos» changes the link of
 * many concepts at once. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { Concept } from "../src/features/valuations/model";
import { conceptLinkIndicator, createIndependentConcept, linkConceptToCollection } from "../src/features/valuations/concept-links";
import {
  applyRelationToConcepts,
  conceptLinkKind,
  matchesSearch,
  relationApplies,
  searchableText,
  unavailableRelations,
} from "../src/features/valuations/services/link-relations";
import { LinkRelationChoices, SelectionLinkRelation } from "../src/features/valuations/components/editor/link-relation-choices";
import { HeaderDateLinkIcon } from "../src/features/valuations/components/editor/header-date-notice";

const noop = () => undefined;

test("the search ignores accents and capitals: «cedula» finds «Cédula profesional» (video 9.7, 04:15)", () => {
  assert.equal(searchableText("  Cédula   PROFESIONAL "), "cedula profesional");
  assert.ok(matchesSearch("Cédula profesional (firma 1)", "cedula"));
  assert.ok(matchesSearch("Cédula profesional", "CÉDULA prof"));
  assert.ok(matchesSearch("Fecha del avalúo › Datos", "avaluo datos"));
  assert.ok(matchesSearch("Lo que sea", "   "));
  assert.equal(matchesSearch("Especialidad", "cedula"), false);
});

/** Solicitante in the carátula, and two concepts of Datos linked to its datum. */
function linkedDocument(): Concept[] {
  const source = createIndependentConcept({ id: "src", label: "Solicitante", value: "Ana Pérez Ruiz" });
  let concepts: Concept[] = [source, createIndependentConcept({ id: "free", label: "Uso", value: "Venta" })];
  concepts = linkConceptToCollection(concepts, "src", "a", "value");
  concepts = linkConceptToCollection(concepts, "src", "b", "value");
  return concepts;
}

const signerCedula: Concept = { id: "ced", label: "Cédula Federal", value: "12345678", type: "text", enabled: true, calculationKey: "signer:f1:cedula" };
const linkedDate: Concept = { id: "fecha", label: "Fecha del Avalúo", value: "2026-12-02", type: "date", enabled: true, headerDate: "valuation" };

test("every kind of link has the same choices; one that does not apply says why", () => {
  const concepts = [...linkedDocument(), signerCedula, linkedDate];
  const kindOf = (id: string) => conceptLinkKind(concepts.find((concept) => concept.id === id)!, concepts);
  assert.equal(kindOf("a"), "concept");
  assert.equal(kindOf("ced"), "calculation");
  assert.equal(kindOf("fecha"), "headerDate");
  assert.equal(kindOf("free"), "none");
  assert.equal(conceptLinkKind({ ...signerCedula, calculationUnlinked: true }, concepts), "none");
  assert.deepEqual(Object.keys(unavailableRelations("concept")), []);
  assert.deepEqual(Object.keys(unavailableRelations("calculation")), ["full"]);
  assert.deepEqual(Object.keys(unavailableRelations("headerDate")), ["full"]);
});

test("«Vínculo» of the selection changes the link of every chosen concept at once (video 9.7, 09:21)", () => {
  const start = linkedDocument();
  assert.equal(conceptLinkIndicator(start.find((c) => c.id === "a")!, start), "partial");
  // Blue for both: title and datum linked.
  const full = applyRelationToConcepts(start, ["a", "b"], "full");
  for (const id of ["a", "b"]) assert.equal(conceptLinkIndicator(full.find((c) => c.id === id)!, full), "full", id);
  // And broken for both: each keeps its datum.
  const unlinked = applyRelationToConcepts(full, ["a", "b", "free"], "unlink");
  for (const id of ["a", "b"]) {
    const concept = unlinked.find((c) => c.id === id)!;
    assert.equal(concept.value, "Ana Pérez Ruiz");
    assert.notEqual(concept.valueKey, unlinked.find((c) => c.id === "src")!.valueKey);
  }
  assert.deepEqual(unlinked.find((c) => c.id === "free"), start.find((c) => c.id === "free"), "a concept not linked stays as it is");
});

test("the link to a signer and to the header's date take the same choices, alone or with others (video 9.7, 10:28)", () => {
  const concepts = [...linkedDocument(), signerCedula, linkedDate];
  const copied = applyRelationToConcepts(concepts, ["a", "ced", "fecha"], "copyConcept");
  const cedula = copied.find((c) => c.id === "ced")!;
  assert.equal(cedula.calculationUnlinked, true);
  assert.equal(cedula.value, "12345678");
  assert.equal(cedula.label, "Cédula profesional", "«Copiar concepto» takes the signer datum's name");
  const date = copied.find((c) => c.id === "fecha")!;
  assert.equal(date.headerDate, undefined);
  assert.equal(date.value, "2026-12-02");
  assert.equal(date.label, "Fecha del avalúo");
  // «Copiar solo dato» keeps their own titles.
  const values = applyRelationToConcepts(concepts, ["ced", "fecha"], "copyValue");
  assert.equal(values.find((c) => c.id === "ced")!.label, "Cédula Federal");
  assert.equal(values.find((c) => c.id === "fecha")!.label, "Fecha del Avalúo");
  // «Vincular concepto» does not apply to them: they stay as they are.
  assert.deepEqual(applyRelationToConcepts(concepts, ["ced", "fecha"], "full"), concepts);
  assert.equal(relationApplies(concepts, ["a", "ced", "fecha", "free"], "unlink"), 3);
  assert.equal(relationApplies(concepts, ["a", "ced", "fecha", "free"], "full"), 1);
  assert.equal(relationApplies(concepts, ["free"], "unlink"), 0);
});

test("«Relación» shows its five choices; one that does not apply is disabled with why on hover", () => {
  const html = renderToStaticMarkup(createElement(LinkRelationChoices, { current: "value", unavailable: unavailableRelations("calculation"), onChoose: noop }));
  for (const label of ["Vincular concepto", "Vincular solo dato", "Copiar concepto", "Copiar solo dato", "Desvincular"]) assert.match(html, new RegExp(`aria-label="${label}"`));
  assert.match(html, /title="Vincular concepto: Este dato sigue a la carátula o al cálculo[^"]*"><button[^>]*disabled=""/);
  assert.match(html, /aria-label="Vincular solo dato" aria-pressed="true"/);
  assert.doesNotMatch(html, /<span title="Desvincular"><button[^>]*disabled=""/);
});

test("a date linked to the header shows the chain icon of every linked concept, not a line of text (video 9.7, 10:15)", () => {
  const html = renderToStaticMarkup(createElement(HeaderDateLinkIcon, { concept: { id: "fecha", type: "date", headerDate: "valuation" }, readOnly: false, onPatch: noop }));
  assert.match(html, /data-header-date-linked="valuation"/);
  assert.match(html, /aria-label="Vinculada con la fecha del avalúo del encabezado"/);
  assert.match(html, /lucide-link/);
  assert.equal(renderToStaticMarkup(createElement(HeaderDateLinkIcon, { concept: { id: "f", type: "date" }, readOnly: false, onPatch: noop })), "");
});

test("«Vínculo» is in the selection bar, disabled where links cannot change", () => {
  const html = renderToStaticMarkup(createElement(SelectionLinkRelation, { chosenIds: ["a"] }));
  assert.match(html, /data-selection-link-relation=""[^>]*>|disabled=""[^>]*data-selection-link-relation/);
  assert.match(html, /disabled=""/);
  assert.match(html, /Vínculo/);
});
