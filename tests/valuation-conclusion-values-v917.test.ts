/**
 * Video 9.17 (Álvaro, 5 dic 2026), conclusion of a machinery valuation:
 * every block of «Métodos alternativos» is a value of the resumen (obs. 14),
 * the appraiser chooses which values show and which one concludes (obs. 17),
 * and the weighting of the approaches is one more choice (obs. 15).
 * Invented figures.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { alternativeMethodValues, sameMethodValues } from "../src/features/valuations/calculation/alternative-method-values";
import { conclusionSettingsSchema } from "../src/features/valuations/calculation/conclusion-schemas";
import {
  canConclude,
  conclusionInput,
  methodSource,
  summaryRowValues,
  type ConclusionCalculationDto,
} from "../src/features/valuations/calculation/conclusion-types";
import { conclusionSourceLabels, CONCLUSION_KEYS } from "../src/features/valuations/calculation/conclusion-document";
import { concludedChoice } from "../src/features/valuations/components/calculation/conclusion-panel";
import { concludeValue } from "../src/features/valuations/engine/conclusion";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import type { AppSection, Block } from "../src/features/valuations/model";
import { METHOD_TEMPLATES } from "../src/features/valuations/services/method-templates";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";

const block = (id: string, title: string, values: Array<{ label: string; value: string; type?: string; valueFormat?: string }>): Block => ({
  id,
  title,
  enabled: true,
  concepts: values.map((item, index) => ({ id: `${id}-c${index}`, label: item.label, value: item.value, enabled: true, ...(item.type ? { type: item.type } : {}), ...(item.valueFormat ? { valueFormat: item.valueFormat } : {}) })),
  tables: [],
  images: [],
  apartados: [],
} as unknown as Block);

const section = (id: string, blocks: Block[], enabled = true): AppSection => ({ id, label: id, title: id, sourceFile: "", enabled, required: false, blocks });

test("cada bloque de «Métodos alternativos» es un valor: su última cifra en pesos, nunca la cifra en letras", () => {
  const sections = [
    section("metodosAlternativos", [
      block("helio", "Helio de Caires", [
        { label: "Valor del equipo a valor actual", value: "$930,000.00", type: "currency" },
        { label: "Cifra en letras", value: "(NOVECIENTOS TREINTA Y CINCO MIL PESOS 00/100 M.N.)", type: "currency", valueFormat: "words" },
      ]),
      block("desgaste", "Factor de desgaste", [{ label: "Nota", value: "Sin calcular todavía" }]),
      block("motor-mercado-inmueble_venta-regresion", "Regresión del cálculo", [{ label: "Valor", value: "$1.00", type: "currency" }]),
    ]),
    section("conclusiones", [block("otro", "Conclusión", [{ label: "Valor", value: "$5.00", type: "currency" }])]),
  ];
  assert.deepEqual(alternativeMethodValues(sections), [
    { id: "helio", label: "Helio de Caires", value: 930_000 },
    { id: "desgaste", label: "Factor de desgaste", value: null },
  ]);
  // A section hidden from the dictamen lists none.
  assert.deepEqual(alternativeMethodValues([section("metodosAlternativos", sections[0].blocks, false)]), []);
});

test("un método de la plantilla da su valor por su fórmula", () => {
  let next = 0;
  const template = METHOD_TEMPLATES.find((item) => item.key === "helio-de-caires");
  assert.ok(template);
  const built = template.build(() => `m${next++}`);
  const values = alternativeMethodValues(applyValuationFormulas([section("metodosAlternativos", [built])]));
  assert.equal(values.length, 1);
  assert.equal(values[0].id, built.id);
  assert.equal(values[0].label, built.title);
});

test("se concluye con el valor elegido, también con un método alternativo", () => {
  const methods = [{ id: "helio", label: "Helio de Caires", value: 930_000 }];
  const calculation = {
    values: { costos: 641_000, mercado: 690_000, ingresos: null },
    method: { kind: "single", approach: "costos" },
    marketSource: "MAQUINARIA_VENTA",
    available: { costos: 641_000, "mercado-inmuebles": 690_000 },
    summaryRows: [
      { source: "costos", label: "Valor físico" },
      { source: methodSource("helio"), label: "Valor por Helio de Caires" },
    ],
    methods,
    concludeWith: methodSource("helio"),
    justification: null,
    configured: true,
    locked: false,
  } as unknown as ConclusionCalculationDto;
  assert.deepEqual(summaryRowValues(calculation).map((row) => row.value), [641_000, 930_000]);
  assert.ok(canConclude(calculation));
  assert.equal(concludeValue(conclusionInput(calculation), DEFAULT_ENGINE_CONFIG).value, 930_000);
  // Under the name written in its row of the resumen (7 Dec 2026).
  assert.equal(conclusionSourceLabels(calculation)[CONCLUSION_KEYS.value], "Valor por Helio de Caires");
  assert.equal(concludedChoice(calculation), methodSource("helio"));
  // Without a choice, the method decides as always; the weighting is a choice of its own.
  assert.equal(concludedChoice({ ...calculation, concludeWith: undefined }), "costos");
  assert.equal(concludedChoice({ ...calculation, concludeWith: undefined, method: { kind: "weighted", weights: { costos: 0.5, mercado: 0.5 } } }), "ponderado");
  assert.equal(concludedChoice({ ...calculation, concludeWith: undefined, method: { kind: "single", approach: "mercado" } }), "mercado-inmuebles");
  // A method without a figure yet cannot conclude.
  assert.equal(canConclude({ ...calculation, methods: [{ ...methods[0], value: null }] }), false);
});

test("la API acepta un método como fila y como valor con que se concluye; rechaza otra cosa", () => {
  const base = { method: { kind: "single", approach: "costos" }, justification: null };
  const parsed = conclusionSettingsSchema.parse({
    ...base,
    summaryRows: [{ source: "metodo:block-12", label: "Marston y Agg" }],
    concludeWith: "metodo:block-12",
    methods: [{ id: "block-12", label: "Marston y Agg", value: 720_000 }],
  });
  assert.equal(parsed.concludeWith, "metodo:block-12");
  assert.equal(conclusionSettingsSchema.safeParse({ ...base, concludeWith: "cualquier cosa" }).success, false);
  assert.equal(conclusionSettingsSchema.safeParse({ ...base, summaryRows: [{ source: "metodo:", label: "x" }] }).success, false);
  assert.equal(conclusionSettingsSchema.parse({ ...base, concludeWith: null }).concludeWith, null);
});

test("las lecturas de los métodos se comparan sin centavos de ruido", () => {
  const a = [{ id: "x", label: "X", value: 100 }];
  assert.ok(sameMethodValues(a, [{ id: "x", label: "X", value: 100.001 }]));
  assert.equal(sameMethodValues(a, [{ id: "x", label: "X", value: 101 }]), false);
  assert.equal(sameMethodValues(a, []), false);
  assert.ok(sameMethodValues(undefined, []));
});
