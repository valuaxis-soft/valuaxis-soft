/**
 * QA of videos 8.13 and 8.14 (27 Nov 2026), what the editor shows whole: the
 * value in words of the conclusion read «(CU…» and the concluded value only
 * «M.N.», squeezed by «Vinculado con: …» in the same row (8.14, 49:13); the
 * label of the box where the market's «valor homologado a utilizar» is typed
 * was cut (8.13, 04:14).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CONCLUSION_KEYS, readsInWords } from "../src/features/valuations/calculation/conclusion-document";
import { generatedTable, moneyColumn } from "../src/features/valuations/calculation/generated-content";
import { ConceptCalculationLinkScope, ConceptEditorList, ConclusionSourcesScope } from "../src/features/valuations/components/editor/concept-editor";
import { GeneratedTableEditor } from "../src/features/valuations/components/editor/generated-table-editor";
import type { Concept } from "../src/features/valuations/model";

const noop = () => undefined;
const WORDS = "(OCHO MILLONES QUINIENTOS MIL PESOS 00/100 M.N.)";
const concluded: Concept = { id: "valor", label: "Valor concluido", value: "8500000.00", type: "currency", valueFormat: "mxn-mn", calculationKey: CONCLUSION_KEYS.value, enabled: true };
const inWords: Concept = { id: "letra", label: "Valor concluido con letra", value: WORDS, calculationKey: CONCLUSION_KEYS.words, enabled: true };

const conclusionHtml = (concepts: Concept[]) => renderToStaticMarkup(
  <ConclusionSourcesScope value={{ [CONCLUSION_KEYS.value]: "Enfoque de costos", [CONCLUSION_KEYS.words]: "Enfoque de costos, en letra" }}>
    <ConceptCalculationLinkScope value={{ isCalculated: () => true, onSetLinked: noop }}>
      <ConceptEditorList concepts={concepts} layout="caratulaGrid" enableLayoutControls onRemove={noop} onUpdate={noop} readOnly={false} />
    </ConceptCalculationLinkScope>
  </ConclusionSourcesScope>,
);

/** The rows of a concept: its grid, and the cells of the grid in order. */
const rowOf = (html: string, id: string) => {
  const start = html.indexOf(`data-concept-id="${id}"`);
  assert.ok(start >= 0, `concept ${id}`);
  const next = html.indexOf("data-concept-id=", start + 1);
  return html.slice(start, next === -1 ? undefined : next);
};

test("the value in words is a field that wraps, with the whole text (QA of video 8.14, 49:13)", () => {
  assert.equal(readsInWords(inWords), true);
  assert.equal(readsInWords({ label: "Cifra en letras", value: "" } as Concept), true, "the carátula's, saved before it carried its key");
  assert.equal(readsInWords({ ...concluded, valueFormat: "words" }), true, "an amount with the format «En letra»");
  assert.equal(readsInWords(concluded), false);

  const row = rowOf(conclusionHtml([inWords]), "letra");
  const field = row.match(/<textarea[^>]*data-value-in-words=""[^>]*>([^<]*)<\/textarea>/);
  assert.ok(field, "a textarea, not a one-line input cut at its width");
  assert.equal(field[1], WORDS);
  assert.match(field[0], /rows="1"/);
  assert.doesNotMatch(row, /<input[^>]*value="\(OCHO/, "no one-line input with the words");

  // An amount printed «En letra» shows its words whole too; it is typed as its figure.
  const amount = rowOf(conclusionHtml([{ ...concluded, valueFormat: "words" }]), "valor");
  assert.match(amount, /<textarea[^>]*data-value-in-words=""[^>]*>\(OCHO MILLONES QUINIENTOS MIL PESOS 00\/100 M\.N\.\)<\/textarea>/);
});

test("what a concept is linked to is the icon of any linked concept, with its source (video 8.16, 11:00–12:18)", () => {
  const html = conclusionHtml([concluded, inWords]);
  assert.match(rowOf(html, "valor"), /<button[^>]*(title|aria-label)="Vinculado con: Enfoque de costos"[^>]*>/);
  assert.match(rowOf(html, "letra"), /<button[^>]*(title|aria-label)="Vinculado con: Enfoque de costos, en letra"[^>]*>/);
  // No label under the value: it repeated the source and took its room.
  assert.doesNotMatch(html, /data-calculation-link-row|>Vinculado con/);
  // The concluded value is still the one-line field with its figure.
  assert.match(rowOf(html, "valor"), /<input[^>]*value="\$8,500,000\.00 M\.N\."/);
});

test("an unlinked concept says it under its value, with the calculation's figure and «Volver a vincular» (video 8.16, 08:55)", () => {
  const render = (value: string) => renderToStaticMarkup(
    <ConclusionSourcesScope value={{}} expected={{ [CONCLUSION_KEYS.value]: { amount: 8510000, valueFormat: "mxn" } }}>
      <ConceptCalculationLinkScope value={{ isCalculated: () => true, onSetLinked: noop }}>
        <ConceptEditorList concepts={[{ ...concluded, value, calculationUnlinked: true }]} layout="caratulaGrid" enableLayoutControls onRemove={noop} onUpdate={noop} readOnly={false} />
      </ConceptCalculationLinkScope>
    </ConclusionSourcesScope>,
  );
  const differs = render("8530000.00");
  assert.match(differs, /data-calculation-mismatch=""/);
  assert.match(differs, /el cálculo da <span class="tabular-nums">\$8,510,000\.00<\/span>/);
  assert.match(differs, /Volver a vincular/);
  const same = render("8510000.00");
  assert.doesNotMatch(same, /data-calculation-mismatch/);
  assert.match(same, /con el mismo dato/);
  assert.match(same, /Volver a vincular/);
});

test("the name of a value of the conclusion reads whole, on the lines it takes (video 8.16, 12:21)", () => {
  const long = "Valor por enfoque de mercado de inmuebles comparables en venta";
  const row = rowOf(conclusionHtml([{ ...concluded, label: long }]), "valor");
  assert.match(row, new RegExp(`<textarea[^>]*data-concept-title[^>]*>${long}</textarea>`));
  assert.match(conclusionHtml([{ ...concluded, label: long }]), /@xl:grid-cols-/, "without room, the value goes under its name");
});

test("the label of a box row is as wide as its text: «Valor homologado a utilizar» whole beside the figure he types (QA of video 8.13, 04:14)", () => {
  for (const label of ["Valor homologado a utilizar:", "Renta homologada a utilizar:"]) {
    const table = generatedTable("motor-mercado-tabla-homologacion", "Homologación", [moneyColumn("Valor")], [["$ 1.00"]], {
      summaryBoxes: [{ id: "adoptado", position: "bottom", align: "end", rows: [{ id: "valor", label, value: "$ 35,000.00", emphasis: "strong" }] }],
    });
    const html = renderToStaticMarkup(createElement(GeneratedTableEditor, { table, readOnly: false, onUpdate: noop }));
    const field = html.match(new RegExp(`<textarea[^>]*aria-label="Etiqueta ${label}"[^>]*>${label}</textarea>`));
    assert.ok(field, label);
    assert.match(field[0], /field-sizing-content/, "the field grows with its text");
  }
});
