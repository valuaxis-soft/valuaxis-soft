/**
 * Audio of Álvaro (7 Dec 2026, «Métodos alternativos»): one tab per method,
 * like the markets' tabs, each method with its own comparables, criteria,
 * tables and conclusion, every market in order inside it; the dictamen prints
 * every market's regression and then every market's goal programming. A
 * valuation saved before (both methods on the same data) reads, computes and
 * remembers the same. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { solveGoalProgram } from "../src/features/valuations/calculation/goal-programming-solver";
import { statisticalDocumentBlocks, statisticalMemoryTables } from "../src/features/valuations/calculation/statistical-document";
import { statisticalInputSchema } from "../src/features/valuations/calculation/statistical-schemas";
import {
  computeStatisticalGoal,
  computeStatisticalRegression,
  defaultStatisticalSettings,
  goalView,
  methodView,
  statisticalGoalProblem,
  withMethodView,
  withOwnGoalCapture,
  type StatisticalCalculationDto,
  type StatisticalComparableDto,
} from "../src/features/valuations/calculation/statistical-types";
import { HereTabs } from "../src/features/valuations/components/calculation/here-tabs";
import { shownForActiveMarket } from "../src/features/valuations/components/workspace/model/active-market";
import { statisticalRuns } from "../src/features/valuations/memory/statistical-memory";
import { buildFormulaIndex } from "../src/features/valuations/services/formula-references";
import { followMethodsFormulas, liveFormulaText } from "../src/features/valuations/services/live-formulas";
import type { AppSection } from "../src/features/valuations/model";

/** Six invented houses: area, age and price. */
const HOUSES: Array<[number, number, number]> = [[120, 10, 2_400_000], [150, 5, 3_100_000], [90, 20, 1_500_000], [200, 8, 4_200_000], [110, 15, 2_000_000], [170, 3, 3_700_000]];
const comparables = (rows: Array<[number, number, number]>, prefix: string): StatisticalComparableDto[] => rows.map(([area, age, price], index) => ({
  id: `${prefix}${index + 1}`, reference: index + 1, price, values: { area: String(area), "custom:edad": String(age) },
}));

/** Saved before 7 Dec 2026: both methods on the same comparables and criteria, no `goalCapture`. */
function sharedBefore(): StatisticalCalculationDto {
  const defaults = defaultStatisticalSettings("INMUEBLE_VENTA");
  return {
    settings: {
      ...defaults,
      fields: [{ key: "area", label: "SUPERFICIE" }, { key: "custom:edad", label: "EDAD" }],
      subject: { area: "140", "custom:edad": "7" },
      variables: [{ key: "area", coding: "DIRECT" }, { key: "custom:edad", coding: "DIRECT" }],
      regression: { enabled: true, showInDictamen: true, title: null, showResidual: false },
      goal: { enabled: true, showInDictamen: true, title: null },
      showComparison: false,
    },
    comparables: comparables(HOUSES, "c"),
    goal: null,
    market: null,
    locked: false,
    configured: true,
    fromMarket: false,
  };
}

async function solved(calculation: StatisticalCalculationDto): Promise<StatisticalCalculationDto> {
  const stated = statisticalGoalProblem(calculation);
  assert.ok(stated?.ok, stated && !stated.ok ? stated.reason : "off");
  return { ...calculation, goal: { problem: stated.problem, solution: await solveGoalProgram(stated.problem) } };
}

test("a valuation saved before keeps its values: the goal programming reads the shared data until it has its own copy, which gives the same", async () => {
  const before = await solved(sharedBefore());
  const regression = computeStatisticalRegression(before);
  const goal = computeStatisticalGoal(before);
  assert.ok(regression?.ok && goal?.outcome.ok);
  assert.equal(goalView(before), before, "without its own data, the same object");

  const copied = await solved({ ...before, ...withOwnGoalCapture(before) });
  assert.deepEqual(copied.settings.goalCapture?.comparables, before.comparables);
  const regressionCopied = computeStatisticalRegression(copied);
  assert.ok(regressionCopied?.ok);
  assert.equal(regressionCopied.result.value, regression.result.value);
  const goalCopied = computeStatisticalGoal(copied);
  assert.ok(goalCopied?.outcome.ok);
  assert.equal(goalCopied.outcome.fit.estimate, goal.outcome.fit.estimate);
  assert.equal(withOwnGoalCapture(copied), copied, "copied once");
  // The calculation memory of a valuation saved before is the same: codings and tables.
  assert.deepEqual(statisticalRuns([before])[0].captured, statisticalRuns([{ ...before }])[0].captured);
  assert.deepEqual(statisticalMemoryTables(copied), statisticalMemoryTables(before));
});

test("each tab captures its own method: a comparable removed from the goal programming stays in the regression, and the other way", async () => {
  const start = withOwnGoalCapture(sharedBefore());
  // In the goal programming's tab: the sixth house out, a seventh in, and a criterion less.
  const goalTab = methodView(start, "goal");
  const changed = withMethodView(start, "goal", {
    settings: { ...goalTab.settings, variables: goalTab.settings.variables.slice(0, 1), goal: { ...goalTab.settings.goal, title: "Mi programación" } },
    comparables: [...goalTab.comparables.slice(0, 5), { id: "n7", reference: 6, price: 2_800_000, values: { area: "130", "custom:edad": "6" } }],
  });
  assert.equal(changed.comparables.length, 6, "the regression keeps its six");
  assert.deepEqual(changed.comparables.map((row) => row.id), start.comparables.map((row) => row.id));
  assert.equal(changed.settings.variables.length, 2, "and its two criteria");
  assert.deepEqual(changed.settings.goalCapture?.comparables.map((row) => row.id), ["c1", "c2", "c3", "c4", "c5", "n7"]);
  assert.equal(changed.settings.goalCapture?.variables.length, 1);
  assert.equal(changed.settings.goal.title, "Mi programación", "the method's own settings are the apartado's");
  // In the regression's tab: a house out; the goal programming keeps its own.
  const regressionTab = methodView(changed, "regression");
  const back = withMethodView(changed, "regression", { ...regressionTab, comparables: regressionTab.comparables.slice(1) });
  assert.equal(back.comparables.length, 5);
  assert.equal(back.settings.goalCapture, changed.settings.goalCapture);
  // The server takes both, and each method computes with its own.
  const parsed = statisticalInputSchema.parse({ settings: back.settings, comparables: back.comparables });
  assert.equal(parsed.settings.goalCapture?.comparables.length, 6);
  const goal = computeStatisticalGoal(await solved({ ...sharedBefore(), ...back }));
  assert.ok(goal?.outcome.ok);
  assert.equal(goal.outcome.fit.n, 6);
  assert.equal(goal.outcome.fit.k, 1);
  const regression = computeStatisticalRegression({ ...sharedBefore(), ...back });
  assert.ok(regression?.ok);
  assert.equal(regression.result.fit.n, 5);
});

test("the dictamen prints a block per method, each with its own data and conclusion", async () => {
  const start = withOwnGoalCapture(sharedBefore());
  const goalTab = methodView(start, "goal");
  const own = await solved({ ...sharedBefore(), ...withMethodView(start, "goal", { ...goalTab, comparables: goalTab.comparables.slice(0, 5) }) });
  const blocks = statisticalDocumentBlocks(own);
  assert.deepEqual(blocks.map((block) => [block.id, block.title]), [
    ["motor-estadistico-inmueble_venta-metodo-regresion", "REGRESIÓN LINEAL MÚLTIPLE (INMUEBLES EN VENTA)"],
    ["motor-estadistico-inmueble_venta-metodo-metas", "PROGRAMACIÓN POR METAS (INMUEBLES EN VENTA)"],
  ]);
  const rowsOf = (index: number) => {
    const table = blocks[index].apartados[0].tables[0] as { rows?: unknown[] };
    return Array.isArray(table.rows) ? table.rows.length : 0;
  };
  // The subject and the comparables of each: six in the regression, five in the goal programming.
  assert.equal(rowsOf(0), 7);
  assert.equal(rowsOf(1), 6);
  // The regression keeps the ids its tables had, so the format the appraiser gave them stays.
  assert.deepEqual(blocks[0].apartados.map((apartado) => apartado.id), ["motor-estadistico-inmueble_venta-datos", "motor-estadistico-inmueble_venta-regresion"]);
  assert.equal(blocks[0].apartados[0].tables[0].id, "motor-estadistico-inmueble_venta-tabla-datos");
  assert.equal(blocks[1].apartados[0].tables[0].id, "motor-estadistico-inmueble_venta-metas-tabla-datos");
  // Turned off in its tab, a method leaves the dictamen; the other stays.
  const off = { ...own, settings: { ...own.settings, goal: { ...own.settings.goal, enabled: false } } };
  assert.deepEqual(statisticalDocumentBlocks(off).map((block) => block.id), ["motor-estadistico-inmueble_venta-metodo-regresion"]);
});

test("a method's tab shows below only its pages, of every market; the block of both methods of before until it is written again", () => {
  const regression = { tab: "metodos" as const, type: "TERRENO_VENTA" as const, method: "regression" as const };
  const goal = { ...regression, method: "goal" as const };
  const id = (value: string) => ({ id: value });
  assert.equal(shownForActiveMarket(id("motor-estadistico-terreno_venta-metodo-regresion"), regression), true);
  assert.equal(shownForActiveMarket(id("motor-estadistico-inmueble_renta-metodo-regresion"), regression), true, "every market of the method");
  assert.equal(shownForActiveMarket(id("motor-estadistico-terreno_venta-metodo-metas"), regression), false);
  assert.equal(shownForActiveMarket(id("motor-estadistico-terreno_venta-metodo-metas"), goal), true);
  assert.equal(shownForActiveMarket(id("motor-estadistico-terreno_venta"), goal), true, "the block of before");
  assert.equal(shownForActiveMarket(id("bloque-propio"), goal), true, "the appraiser's own blocks always");
  // The markets' tabs are as they were.
  assert.equal(shownForActiveMarket(id("motor-mercado-terreno_venta-enfoque"), { tab: "mercado", type: "TERRENO_VENTA" }), true);
  assert.equal(shownForActiveMarket(id("motor-mercado-inmueble_venta-enfoque"), { tab: "mercado", type: "TERRENO_VENTA" }), false);
});

test("the goal programming's own live formulas are followed too, without touching the regression's", () => {
  const section = (value: string): AppSection => ({
    id: "datos", label: "I", title: "DATOS", sourceFile: "", enabled: true, required: false,
    blocks: [{ id: "b", title: "Terreno", sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [], concepts: [{ id: "sup", label: "Superficie del sujeto", value, type: "number" }] }],
  });
  const typed = liveFormulaText("=[Superficie del sujeto]", buildFormulaIndex([section("140")]));
  assert.ok(typed.ok);
  const start = withOwnGoalCapture(sharedBefore());
  const withFormula = withMethodView(start, "goal", { ...methodView(start, "goal"), settings: { ...methodView(start, "goal").settings, subject: { area: typed.text, "custom:edad": "7" } } });
  const index = buildFormulaIndex([section("150")]);
  const next = followMethodsFormulas({ settings: withFormula.settings, comparables: withFormula.comparables }, index, "ESTADISTICO:INMUEBLE_VENTA");
  assert.ok(next, "the subject's area of the goal programming follows the concept");
  assert.match(next.settings.goalCapture?.subject.area ?? "", /150/);
  assert.equal(next.settings.subject.area, "140", "the regression's own subject is not a formula and stays");
  assert.equal(followMethodsFormulas({ settings: sharedBefore().settings, comparables: sharedBefore().comparables }, index, "ESTADISTICO:INMUEBLE_VENTA"), null);
});

test("the methods' bar is the markets' bar: «Estás en» with a tab per method, its dot and its colour", () => {
  const html = renderToStaticMarkup(createElement(HereTabs<"regression" | "goal">, {
    label: "Métodos alternativos",
    tabs: [
      { key: "regression", label: "Regresión lineal múltiple", dot: "bg-status-turquesa", border: "border-status-turquesa" },
      { key: "goal", label: "Programación por metas", dot: "bg-status-rosa", border: "border-status-rosa" },
    ],
    active: "goal",
    onSelect: () => undefined,
    border: "border-status-rosa",
    here: "bg-approach-goal",
    "data-methods-here": "goal",
  }));
  assert.match(html, /Estás en:/);
  // It sticks over the section: on a solid card, so the tables' headers never show through it.
  assert.match(html, /^<div class="rounded-md bg-card" data-here-bar="">/);
  assert.match(html, /data-methods-here="goal"/);
  assert.equal([...html.matchAll(/role="tab"/g)].length, 2);
  assert.match(html, /aria-selected="true"[^>]*class="[^"]*border-status-rosa[^"]*"[^>]*><span class="[^"]*bg-status-rosa/);
});

test("the «Estás en» bars are opaque: every tab's pastel is a solid token, never a transparency", () => {
  const sources = [
    "src/features/valuations/components/calculation/statistical-methods-panel.tsx",
    "src/features/valuations/components/calculation/market-accent.ts",
    "src/features/valuations/components/calculation/approach-here.tsx",
  ].map((file) => readFileSync(file, "utf8"));
  const heres = sources.flatMap((source) => [...source.matchAll(/here: "([^"]+)"/g)].map((match) => match[1]));
  assert.ok(heres.length >= 8, "the methods', the markets' and the approaches' bars");
  for (const here of heres) assert.doesNotMatch(here, /\bbg-[\w-]+\/\d+/, here);
  assert.match(readFileSync("src/app/globals.css", "utf8"), /--approach-goal: oklch\(/);
});
