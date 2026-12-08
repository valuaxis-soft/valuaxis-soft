/**
 * Audio and screenshot of Álvaro (7 Dec 2026), «Resumen de valores»:
 * - «El valor concluido lleva el nombre de la fila del resumen» seemed to do
 *   nothing: «Cómo se concluye» kept saying the calculation's name
 *   («Valor por enfoque de mercado») and, turned off, the concluded value
 *   kept the row's name.
 * - The approach's value must be found by what it is, never by its name.
 * Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CONCLUSION_KEYS,
  conclusionSourceLabels,
  conclusionValues,
  concludedValueNames,
  withConceptValues,
  withManualConclusionEdit,
  withSummaryRowConcepts,
} from "../src/features/valuations/calculation/conclusion-document";
import { conclusionViewQuerySchema, conclusionSettingsSchema } from "../src/features/valuations/calculation/conclusion-schemas";
import { conclusionInput, type ConclusionCalculationDto } from "../src/features/valuations/calculation/conclusion-types";
import { concludeValue } from "../src/features/valuations/engine/conclusion";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { conceptMetadataFromContent, hydrateConceptMetadata } from "../src/features/valuations/metadata";
import type { AppSection, Concept } from "../src/features/valuations/model";

const ROW = "Valor por enfoque de mercado (inmuebles en venta)";

const calculation = (extra: Partial<ConclusionCalculationDto> = {}): ConclusionCalculationDto => ({
  values: { costos: 300_000, mercado: 7_788_000, ingresos: null },
  available: { costos: 300_000, "mercado-inmuebles": 7_788_000 },
  marketSource: "INMUEBLE_VENTA",
  method: { kind: "single", approach: "mercado" },
  summaryRows: [{ source: "costos", label: "Valor por enfoque de costos" }, { source: "mercado-inmuebles", label: ROW }],
  concludeWith: "mercado-inmuebles",
  justification: null,
  configured: true,
  locked: false,
  ...extra,
});

const concept = (id: string, label: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value: "", enabled: true, ...extra });
const section = (concluded: Partial<Concept> = {}): AppSection => ({
  id: "conclusiones", label: "XVI", title: "CONCLUSIÓN", sourceFile: "", enabled: true, required: false,
  blocks: [{
    id: "conclusiones-block-1", title: "CONCLUSIÓN DEL VALOR", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [], images: [],
    apartados: [
      { id: "conclusiones-resumen-de-valores", title: "RESUMEN DE VALORES", enabled: true, tables: [], images: [], concepts: [
        concept("r1", "Valor por enfoque de costos", { calculationKey: CONCLUSION_KEYS.costos }),
        concept("r2", "Valor por enfoque de mercado", { calculationKey: CONCLUSION_KEYS.mercado }),
      ] },
      { id: "conclusiones-valor-concluido", title: "VALOR CONCLUIDO", enabled: true, tables: [], images: [], concepts: [
        concept("v1", "Valor de mercado", { calculationKey: CONCLUSION_KEYS.value, ...concluded }),
        concept("v2", "Valor concluido con letra", { calculationKey: CONCLUSION_KEYS.words }),
      ] },
    ],
  }],
} as AppSection);
const concludedOf = (target: AppSection) => target.blocks[0].apartados[1].concepts[0];
const sync = (target: AppSection, dto: ConclusionCalculationDto) =>
  withConceptValues(withSummaryRowConcepts(target, dto), conclusionValues(dto, concludeValue(conclusionInput(dto), DEFAULT_ENGINE_CONFIG)));

test("on, the concluded value prints under the row's name; off, it takes back the name he gave it", () => {
  const on = sync(section(), calculation({ concludedNameFromRow: true }));
  assert.equal(concludedOf(on).label, ROW);
  assert.equal(concludedOf(on).ownLabel, "Valor de mercado", "his name is kept aside");
  assert.equal(concludedOf(on).value, "7790000.00", "and it still receives the concluded value");
  assert.deepEqual(concludedValueNames(on), { label: ROW, ownLabel: "Valor de mercado" });

  const off = sync(on, calculation({ concludedNameFromRow: false }));
  assert.equal(concludedOf(off).label, "Valor de mercado", "before the fix it kept the row's name");
  assert.equal(concludedOf(off).ownLabel, undefined);
  assert.equal(concludedOf(off).value, "7790000.00");
  assert.deepEqual(concludedValueNames(off), { label: "Valor de mercado" });

  // Concluding with another row while on: the new row's name, his own still kept.
  const other = sync(on, calculation({ concludedNameFromRow: true, concludeWith: "costos", method: { kind: "single", approach: "costos" } }));
  assert.deepEqual([concludedOf(other).label, concludedOf(other).ownLabel], ["Valor por enfoque de costos", "Valor de mercado"]);
  // Without rows the option has nothing to name it after: his name back.
  assert.equal(concludedOf(withSummaryRowConcepts(on, calculation({ concludedNameFromRow: true, summaryRows: [], concludeWith: undefined }))).label, "Valor de mercado");
});

test("a concluded value that took the row's name before its own was kept goes back to the template's name when the option is off", () => {
  const before = section({ label: ROW });
  assert.equal(concludedOf(withSummaryRowConcepts(before, calculation({ concludedNameFromRow: false }))).label, "Valor concluido");
  assert.equal(concludedOf(withSummaryRowConcepts(before, calculation({ concludedNameFromRow: false }), "Valor comercial de la maquinaria")).label, "Valor comercial de la maquinaria");
  // Named by him otherwise, it is his: left alone.
  assert.equal(concludedOf(withSummaryRowConcepts(section(), calculation({ concludedNameFromRow: false }))).label, "Valor de mercado");
});

test("renamed by hand while it takes the row's name, the name he writes is the one it takes back", () => {
  const on = concludedOf(sync(section(), calculation({ concludedNameFromRow: true })));
  assert.equal(withManualConclusionEdit("CONCLUSIONES", on, { label: "Valor comercial" }).ownLabel, "Valor comercial");
  assert.equal(withManualConclusionEdit("CONCLUSIONES", concludedOf(section()), { label: "Valor comercial" }).ownLabel, undefined);
});

test("its own name is saved with the concept and read back", () => {
  const stored = conceptMetadataFromContent(concludedOf(sync(section(), calculation({ concludedNameFromRow: true }))));
  assert.equal(hydrateConceptMetadata({ kind: "concept", payload: stored }).ownLabel, "Valor de mercado");
  assert.equal(hydrateConceptMetadata({ kind: "concept", payload: conceptMetadataFromContent(concludedOf(section())) }).ownLabel, undefined);
});

test("«Cómo se concluye» names the row it concludes with as the appraiser wrote it in the resumen", () => {
  const sources = conclusionSourceLabels(calculation());
  assert.equal(sources[CONCLUSION_KEYS.value], ROW, "before: «Valor por enfoque de mercado»");
  assert.equal(sources[CONCLUSION_KEYS.words], `${ROW}, en letra`);
  // The approach concepts of the resumen are still named by what they are.
  assert.equal(sources["conclusion-resumen-2"], "Valor por enfoque de mercado");
  // Concluding by the weighting is said as always.
  assert.match(conclusionSourceLabels(calculation({ concludeWith: undefined, method: { kind: "weighted", weights: { costos: 0.5, mercado: 0.5 } } }))[CONCLUSION_KEYS.value], /^Ponderación de enfoques/);
});

test("the resumen's market row is found by what it is: renamed any way, it receives the market's value", () => {
  for (const label of [ROW, "Valor de mercado (inmuebles en venta)", "Valor de mercado", "Mercado"]) {
    const dto = calculation({ summaryRows: [{ source: "mercado-inmuebles", label }] });
    const synced = sync(section(), dto);
    const row = synced.blocks[0].apartados[0].concepts.find((item) => item.label === label);
    assert.equal(row?.value, "7788000.00", label);
  }
  // An approach concept renamed in the block keeps its key, and its value.
  const renamed = withManualConclusionEdit("CONCLUSIONES", concept("old", "Valor por enfoque de mercado"), { label: "Valor de mercado (inmuebles en venta)" });
  assert.equal(renamed.calculationKey, CONCLUSION_KEYS.mercado);
});

test("the approaches the editor leaves out now travel with the request, validated", () => {
  assert.equal(conclusionViewQuerySchema.parse(null), undefined, "absent: the saved document's");
  assert.deepEqual(conclusionViewQuerySchema.parse(""), [], "empty: none left out");
  assert.deepEqual(conclusionViewQuerySchema.parse("costos,mercado-terrenos"), ["costos", "mercado-terrenos"]);
  assert.equal(conclusionViewQuerySchema.safeParse("costos,inventado").success, false);
  assert.equal(conclusionSettingsSchema.safeParse({ method: { kind: "single", approach: "costos" }, justification: null, excluded: ["otro"] }).success, false);
  assert.deepEqual(conclusionSettingsSchema.parse({ method: { kind: "single", approach: "costos" }, justification: null, excluded: ["mercado-inmuebles"] }).excluded, ["mercado-inmuebles"]);
});
