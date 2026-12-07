/**
 * Audio of Álvaro (7 Dec 2026): the weighting of the conclusion may weigh the
 * blocks of «Métodos alternativos» the appraiser chooses, besides the
 * approaches. Expected values computed by hand; invented figures.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { conclusionSettingsSchema } from "../src/features/valuations/calculation/conclusion-schemas";
import {
  canConclude,
  conclusionInput,
  methodSource,
  type ConclusionCalculationDto,
} from "../src/features/valuations/calculation/conclusion-types";
import { CONCLUSION_KEYS, conclusionSourceLabels } from "../src/features/valuations/calculation/conclusion-document";
import { concludeValue } from "../src/features/valuations/engine/conclusion";
import { DEFAULT_ENGINE_CONFIG, withRounding } from "../src/features/valuations/engine/config";
import { Trace } from "../src/features/valuations/engine/trace";

const METHOD = methodSource("bloque-depreciacion");
const OTHER = methodSource("bloque-reposicion");
const NO_ROUNDING = withRounding(DEFAULT_ENGINE_CONFIG, { conclusion: null });

const calculation = (overrides: Partial<ConclusionCalculationDto> = {}): ConclusionCalculationDto => ({
  values: { costos: 1_000_000, mercado: 1_200_000, ingresos: null },
  marketSource: "INMUEBLE_VENTA",
  method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.3, [METHOD]: 0.3 } },
  justification: null,
  methods: [
    { id: "bloque-depreciacion", label: "Valor por depreciación lineal", value: 1_100_000 },
    { id: "bloque-reposicion", label: "Valor de reposición", value: null },
  ],
  configured: true,
  locked: false,
  ...overrides,
});

test("the weighting adds an alternative method by its weight: 1,000,000 × 40 % + 1,200,000 × 30 % + 1,100,000 × 30 % = 1,090,000", () => {
  const current = calculation();
  assert.ok(canConclude(current));
  const result = concludeValue(conclusionInput(current), NO_ROUNDING);
  assert.equal(result.value, 1_090_000);
  assert.equal(result.valueInWords, "(UN MILLÓN NOVENTA MIL PESOS 00/100 M.N.)");
});

test("the alternative method is weighted as the resumen lists it, with the rounding of the conclusion", () => {
  // Default rounding (-4): the method lists 1,104,999 as 1,100,000; costos keeps its own figure.
  // 1,003,456 × 0.4 + 1,200,000 × 0.3 + 1,100,000 × 0.3 = 1,091,382.40 → 1,090,000.
  const current = calculation({
    values: { costos: 1_003_456, mercado: 1_200_000, ingresos: null },
    methods: [{ id: "bloque-depreciacion", label: "Valor por depreciación lineal", value: 1_104_999 }],
  });
  const trace = new Trace();
  const result = concludeValue(conclusionInput(current), DEFAULT_ENGINE_CONFIG, trace);
  assert.equal(result.value, 1_090_000);
  const step = trace.steps.find((item) => item.key === "conclusion.valorConcluido");
  assert.equal(step?.formula, "costos × peso + mercado × peso + Valor por depreciación lineal × peso");
  assert.equal(step?.inputs["Valor por depreciación lineal"], 1_100_000);
  assert.equal(step?.inputs["peso Valor por depreciación lineal"], 0.3);
  assert.equal(trace.steps.find((item) => item.key === `conclusion.${METHOD}`)?.value, 1_100_000);
});

test("a weighted method without a value is left out as an approach without one: the rest must add up to 100 %", () => {
  // The «Valor de reposición» block has no figure: 50 % + 50 % of the others concludes.
  const missing = calculation({ method: { kind: "weighted", weights: { costos: 0.5, [METHOD]: 0.5, [OTHER]: 0.2 } } });
  assert.ok(canConclude(missing));
  assert.equal(concludeValue(conclusionInput(missing), NO_ROUNDING).value, 1_050_000);
  // As «ingresos» without a value: its weight does not count, so 40 % + 30 % does not conclude.
  const short = calculation({ method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.3, [OTHER]: 0.3 } } });
  const shortApproach = calculation({ method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.3, ingresos: 0.3 } } });
  assert.equal(canConclude(short), false);
  assert.equal(canConclude(shortApproach), false);
  assert.throws(() => concludeValue(conclusionInput(short), NO_ROUNDING), /deben sumar 100 %/);
  // A method whose block was deleted has no value either.
  const deleted = calculation({ method: { kind: "weighted", weights: { costos: 0.7, [methodSource("borrado")]: 0.3 } } });
  assert.equal(canConclude(deleted), false);
});

test("weights by approach only, as stored before, compute and trace exactly as before", () => {
  const values = { costos: 8_234_567, mercado: 8_345_678, ingresos: null };
  const old = calculation({ values, methods: undefined, method: { kind: "weighted", weights: { costos: 0.5, mercado: 0.5 } } });
  const input = conclusionInput(old);
  assert.deepEqual(input, { values, method: { kind: "weighted", weights: { costos: 0.5, mercado: 0.5 } } });
  const trace = new Trace();
  // (8,234,567 + 8,345,678) / 2 = 8,290,122.50 → 8,290,000.
  assert.equal(concludeValue(input, DEFAULT_ENGINE_CONFIG, trace).value, 8_290_000);
  const step = trace.steps.find((item) => item.key === "conclusion.valorConcluido");
  assert.equal(step?.formula, "costos × peso + mercado × peso");
  assert.deepEqual(step?.inputs, { costos: 8_234_567, "peso costos": 0.5, mercado: 8_345_678, "peso mercado": 0.5 });
  assert.equal(trace.steps.some((item) => item.key.startsWith("conclusion.metodo:")), false);
  // With methods in the resumen but none weighted, nothing changes either.
  assert.deepEqual(conclusionInput({ ...old, methods: calculation().methods }), input);
  assert.equal(
    conclusionSourceLabels(old)[CONCLUSION_KEYS.value],
    "Ponderación de enfoques (enfoque de costos 50 %, enfoque de mercado 50 %)",
  );
});

test("the link of the concluded value names the alternative method by its block", () => {
  const labels = conclusionSourceLabels(calculation());
  assert.equal(labels[CONCLUSION_KEYS.value], "Ponderación de enfoques (enfoque de costos 40 %, enfoque de mercado 30 %, Valor por depreciación lineal 30 %)");
  assert.equal(labels[CONCLUSION_KEYS.caratulaValue], labels[CONCLUSION_KEYS.value]);
});

test("the settings accept weights of approaches and of alternative methods, each 0–1", () => {
  const parsed = conclusionSettingsSchema.parse({
    method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.3, [METHOD]: 0.3 } },
    justification: null,
  });
  assert.deepEqual(parsed.method, { kind: "weighted", weights: { costos: 0.4, mercado: 0.3, [METHOD]: 0.3 } });
  // Old weights by approach still read.
  assert.deepEqual(conclusionSettingsSchema.parse({ method: { kind: "weighted", weights: { costos: 1 } }, justification: null }).method, { kind: "weighted", weights: { costos: 1 } });
  const rejects = (weights: Record<string, number>) => !conclusionSettingsSchema.safeParse({ method: { kind: "weighted", weights }, justification: null }).success;
  assert.ok(rejects({ [METHOD]: 1.3 }));
  assert.ok(rejects({ [METHOD]: -0.1 }));
  assert.ok(rejects({ terreno: 1 }));
  assert.ok(rejects({ "metodo:": 1 }));
  // A key with a dot would break the path of its formula («method.weights.<key>»).
  assert.ok(rejects({ "metodo:a.b": 1 }));
  assert.ok(rejects(Object.fromEntries(Array.from({ length: 34 }, (_, index) => [methodSource(`b${index}`), 0]))));
});
