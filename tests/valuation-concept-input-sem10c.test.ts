/**
 * Video 10.4 (8 Dec 2026, 00:00–02:25): capturing concepts.
 *  - With «3,857.50 m2» written, erasing the «2» erased the whole value: a
 *    value field never empties what is written.
 *  - Titles pasted from Excel again erased the values: a paste in the titles
 *    only changes titles; one in the values only values.
 *  - A pasted value brings its unit: «00-38-57.50 ha» shows hectares,
 *    «Agrícola» shows none.
 * Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";

import type { Concept, ContentLayout } from "../src/features/valuations/model";
import { pasteConceptRows, pastedRows } from "../src/features/valuations/services/concept-paste";
import {
  conceptValueFromInput,
  formatNumericConceptValue,
  numericConceptInput,
  pastedConceptValue,
  readWrittenFigure,
} from "../src/features/valuations/services/concept-value-format";

const surface: Concept = { id: "s", label: "Superficie total Terreno", value: "", type: "text", valueFormat: "m2" };

test("erasing the unit of a value written with it erases one character at a time", () => {
  // Each step of Backspace from «3,857.50 m2»: nothing is emptied.
  assert.equal(numericConceptInput(surface, "3,857.50 m2"), "3857.50");
  assert.equal(numericConceptInput(surface, "3,857.50 m²"), "3857.50");
  assert.equal(numericConceptInput(surface, "3,857.50 m"), "3,857.50 m", "kept as written, not emptied");
  assert.equal(numericConceptInput(surface, "3,857.50 "), "3857.50");
  assert.equal(numericConceptInput(surface, "3,857.5"), "3857.5");
  assert.equal(numericConceptInput(surface, ""), "");
  // A text in a figure's field stays as written, as it prints.
  assert.equal(numericConceptInput(surface, "Agrícola"), "Agrícola");
  assert.equal(formatNumericConceptValue({ ...surface, value: "3,857.50 m" }), "3,857.50 m");
  // What always worked still does.
  assert.equal(numericConceptInput(surface, "1,234."), "1234.");
  assert.equal(numericConceptInput({ type: "number", valueFormat: "percent" }, "10%"), "10");
  assert.equal(numericConceptInput({ type: "currency" }, "$1,500,000.00"), "1500000.00");
  assert.equal(numericConceptInput({ type: "currency", valueFormat: "mxn-mn" }, "$1,500,000.00 M.N."), "1500000.00");
  // A figure typed in hectares where the surface is kept in m² is converted, as in video 10.3.
  const shownInHectares: Concept = { ...surface, valueFormat: "ha", sourceUnit: "m2" };
  assert.equal(conceptValueFromInput(shownInHectares, "0.5 ha", (text) => numericConceptInput(shownInHectares, text)), "5000");
});

test("a figure is read with the unit it is written with", () => {
  assert.deepEqual(readWrittenFigure("3,857.50 m²"), { number: "3857.50", unit: "m2" });
  assert.deepEqual(readWrittenFigure("3,857.50 mts2"), { number: "3857.50", unit: "m2" });
  assert.deepEqual(readWrittenFigure("00-38-57.50 ha"), { number: "0.38575", unit: "ha-a-ca" });
  assert.deepEqual(readWrittenFigure("12.5 has"), { number: "12.5", unit: "ha" });
  assert.deepEqual(readWrittenFigure("$700.00/m²"), { number: "700.00", unit: "mxn-m2" });
  assert.deepEqual(readWrittenFigure("$7,000,000.00/ha"), { number: "7000000.00", unit: "mxn-ha" });
  assert.deepEqual(readWrittenFigure("$2,700,250.00 M.N."), { number: "2700250.00", unit: "mxn-mn" });
  assert.deepEqual(readWrittenFigure("15%"), { number: "15", unit: "percent" });
  assert.deepEqual(readWrittenFigure("250"), { number: "250", unit: null });
  for (const text of ["Agrícola", "De temporal", "2 niveles", "349 203 0043", "12 de Febrero de 2024", "N/A", "Kilómetro 6", "$1,000 m²"]) {
    assert.equal(readWrittenFigure(text), null, text);
  }
});

test("a pasted value brings its unit; a text shows none", () => {
  assert.deepEqual(pastedConceptValue(surface, "3,857.50 m²"), { value: "3857.50" });
  const hectares = pastedConceptValue(surface, "00-38-57.50 ha");
  assert.equal(hectares.valueFormat, "ha-a-ca");
  assert.equal(formatNumericConceptValue({ ...surface, ...hectares }), "00-38-57.50 ha");
  const text = pastedConceptValue({ ...surface, valueFormat: "m" }, "Agrícola");
  assert.equal(text.value, "Agrícola");
  assert.ok("valueFormat" in text && text.valueFormat === undefined, "a text shows no unit");
  // A figure without a unit keeps the concept's; a plain text concept takes the pasted unit.
  assert.deepEqual(pastedConceptValue(surface, "250"), { value: "250" });
  assert.equal(pastedConceptValue({ id: "p", label: "", value: "" }, "250.00 m²").valueFormat, "m2");
  assert.deepEqual(pastedConceptValue({ id: "p", label: "", value: "" }, "De temporal"), { value: "De temporal" });
  // A surface kept in m² and shown in hectares takes hectares pasted as hectares.
  assert.deepEqual(pastedConceptValue({ ...surface, valueFormat: "ha", sourceUnit: "m2" }, "0.5 ha"), { value: "5000" });
  // A date or a phone is taken as it is.
  assert.deepEqual(pastedConceptValue({ id: "d", label: "", value: "", type: "phone" }, "349 203 0043"), { value: "349 203 0043" });
});

const block = (concepts: Concept[]): { concepts: Concept[]; contentLayout?: ContentLayout } => ({ concepts });
const oneColumn = (ids: string[]): ContentLayout => ({
  version: 2,
  rows: ids.map((id) => ({ id: `r-${id}`, columns: [{ id: `c-${id}`, items: [{ type: "concept" as const, id }] }] })),
});

test("titles pasted again leave the values; values pasted again leave the titles", () => {
  const concepts: Concept[] = [
    { id: "a", label: "", value: "", type: "text", valueFormat: "m2" },
    { id: "b", label: "", value: "", type: "text", valueFormat: "m2" },
    { id: "c", label: "", value: "", type: "text", valueFormat: "m" },
    { id: "d", label: "", value: "", type: "text" },
  ];
  const layout = oneColumn(["a", "b", "c", "d"]);
  const create = (): Concept => ({ id: "nuevo", label: "", value: "" });
  // As Excel copies them: one column, and the titles of merged cells with an empty cell next to them.
  const values = pastedRows("3,857.50 m²\r\n00-38-57.50 ha\r\nAgrícola\r\nDe temporal\r\n")!;
  const titles = pastedRows("Superficie total Terreno:\r\nSuperficie total Terreno:\r\nUso actual del terreno:\r\nFuente Hídrica:\r\n")!;
  const mergedTitles = pastedRows("Superficie total Terreno:\t\r\nSuperficie total Terreno:\t\r\nUso actual del terreno:\t\r\nFuente Hídrica:\t\r\n")!;

  let next = pasteConceptRows(block(concepts), layout, "a", "value", values, create);
  next = pasteConceptRows(next, layout, "a", "label", titles, create);
  next = pasteConceptRows(next, layout, "a", "label", mergedTitles, create);
  next = pasteConceptRows(next, layout, "a", "label", titles, create);
  assert.deepEqual(next.concepts.map((concept) => [concept.label, formatNumericConceptValue(concept)]), [
    ["Superficie total Terreno:", "3,857.50 m²"],
    ["Superficie total Terreno:", "00-38-57.50 ha"],
    ["Uso actual del terreno:", "Agrícola"],
    ["Fuente Hídrica:", "De temporal"],
  ]);
  // The other way round: values pasted again leave the titles.
  next = pasteConceptRows(next, layout, "a", "value", values, create);
  assert.deepEqual(next.concepts.map((concept) => concept.label), ["Superficie total Terreno:", "Superficie total Terreno:", "Uso actual del terreno:", "Fuente Hídrica:"]);
  // Two columns pasted in the titles still fill both sides; a title of merged cells takes the value after them.
  next = pasteConceptRows(next, layout, "a", "label", pastedRows("Marca\tSuzuki\r\nModelo\t\r\nFrente:\t\t\t8.00 m\r\n")!, create);
  assert.deepEqual(next.concepts.slice(0, 3).map((concept) => [concept.label, formatNumericConceptValue(concept)]), [["Marca", "Suzuki"], ["Modelo", "00-38-57.50 ha"], ["Frente:", "8.00 m"]]);
});
