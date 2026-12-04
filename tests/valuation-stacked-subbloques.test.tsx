/**
 * Video 9.7 (01:11–01:58 and 16:53–20:41): a subbloque goes to the left of
 * another as it goes to the right, and two or three short subbloques stack
 * on one side beside a long one, as in the appraiser's Excel, in every
 * section. A flow saved before reads and prints as it always did. Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import type { Apartado, Block, BlockFlowV2 } from "../src/features/valuations/model";
import {
  apartadoSides,
  canMoveBlockFlowV2ApartadoOneStep,
  isValidStructuralRow,
  moveBlockFlowV2Apartado,
  moveBlockFlowV2ApartadoOneStep,
  normalizeBlockFlowV2,
  resolveBlockFlowV2,
} from "../src/features/valuations/services/block-flow";
import { planApartadoSideSlots } from "../src/features/valuations/services/content-drop";
import { apartadoRowSides, placeApartado } from "../src/features/valuations/services/generated-apartado-flow";
import { getBlockFlowApartadoOrder } from "../src/features/valuations/services/visible-numbering";

const apartado = (id: string, title: string, value = "Dato inventado"): Apartado => ({
  id, title, enabled: true, tables: [], images: [],
  concepts: [{ id: `${id}-c`, label: `Concepto ${title}`, value, enabled: true }],
});

const block = (blockFlow?: BlockFlowV2, ids = ["bien", "solicitante", "avaluo", "notas"]): Block => ({
  id: "datos", title: "DATOS DEL BIEN A VALUAR", sectionLabel: "", enabled: true, required: false,
  concepts: [], tables: [], images: [],
  apartados: ids.map((id) => apartado(id, id.toUpperCase())),
  ...(blockFlow ? { blockFlow } : {}),
});

const row = (id: string, ...items: Array<string | [string, "stacked"]>) => ({
  id,
  items: items.map((item) => (typeof item === "string"
    ? { type: "apartado" as const, apartadoId: item }
    : { type: "apartado" as const, apartadoId: item[0], stacked: true as const })),
});

const flowOf = (...rows: ReturnType<typeof row>[]): BlockFlowV2 => ({ version: 2, rows });

/** The arrangement as the appraiser sees it: rows, by row its columns, by column its subbloques. */
const shape = (flow: BlockFlowV2) => flow.rows.map((current) => apartadoSides(current).map((side) => side.map((item) => item.apartadoId).join("/")).join(" | "));

/* ------------------------------------------------------------------ */
/*  The model                                                          */
/* ------------------------------------------------------------------ */

test("a long subbloque on one side and two short ones stacked on the other", () => {
  const flow = flowOf(row("r1", "bien", "solicitante"), row("r2", "avaluo"), row("r3", "notas"));
  const stacked = moveBlockFlowV2Apartado(flow, { apartadoId: "avaluo", target: { type: "apartado", apartadoId: "solicitante", placement: "below" } });
  assert.equal(stacked.changed, true);
  assert.deepEqual(shape(stacked.flow), ["bien | solicitante/avaluo", "notas"]);
  assert.equal(stacked.flow.rows.every(isValidStructuralRow), true);
  // A third one fits, over the others too; a fourth does not.
  const three = moveBlockFlowV2Apartado(stacked.flow, { apartadoId: "notas", target: { type: "apartado", apartadoId: "solicitante", placement: "above" } });
  assert.deepEqual(shape(three.flow), ["bien | notas/solicitante/avaluo"]);
  const extra = { ...three.flow, rows: [...three.flow.rows, row("r9", "otro")] };
  assert.equal(moveBlockFlowV2Apartado(extra, { apartadoId: "otro", target: { type: "apartado", apartadoId: "avaluo", placement: "below" } }).changed, false);
});

test("a stack goes only beside another column: under a subbloque alone in its row it would just be the next row", () => {
  const flow = flowOf(row("r1", "bien"), row("r2", "solicitante"));
  assert.equal(moveBlockFlowV2Apartado(flow, { apartadoId: "solicitante", target: { type: "apartado", apartadoId: "bien", placement: "below" } }).changed, false);
});

test("the left side takes a subbloque as the right one does", () => {
  const flow = flowOf(row("r1", "bien"), row("r2", "solicitante"));
  const left = moveBlockFlowV2Apartado(flow, { apartadoId: "solicitante", target: { type: "apartado", apartadoId: "bien", placement: "left" } });
  assert.deepEqual(shape(left.flow), ["solicitante | bien"]);
  const right = moveBlockFlowV2Apartado(flow, { apartadoId: "solicitante", target: { type: "apartado", apartadoId: "bien", placement: "right" } });
  assert.deepEqual(shape(right.flow), ["bien | solicitante"]);
});

test("taken out of a stack, the one under it takes its place; a stack left alone becomes rows in the same order", () => {
  const flow = flowOf(row("r1", "bien", "solicitante", ["avaluo", "stacked"], ["notas", "stacked"]));
  const out = moveBlockFlowV2Apartado(flow, { apartadoId: "solicitante", target: { type: "structural-row", rowId: "r1", placement: "after" } });
  assert.deepEqual(shape(out.flow), ["bien | avaluo/notas", "solicitante"]);
  // The long one leaves: the stack left alone is three rows, the dragged one after all of them.
  const alone = moveBlockFlowV2Apartado(flow, { apartadoId: "bien", target: { type: "structural-row", rowId: "r1", placement: "after" } });
  assert.deepEqual(shape(alone.flow), ["solicitante", "avaluo", "notas", "bien"]);
  assert.deepEqual(getBlockFlowApartadoOrder(block(alone.flow)).map((item) => item.id), ["solicitante", "avaluo", "notas", "bien"]);
});

test("the up and down buttons take a subbloque out of its stack, one step", () => {
  const flow = flowOf(row("r0", "notas"), row("r1", "bien", "solicitante", ["avaluo", "stacked"]));
  assert.equal(canMoveBlockFlowV2ApartadoOneStep(flow, "avaluo", "down"), true);
  assert.deepEqual(shape(moveBlockFlowV2ApartadoOneStep(flow, "avaluo", "down").flow), ["notas", "bien | solicitante", "avaluo"]);
  assert.deepEqual(shape(moveBlockFlowV2ApartadoOneStep(flow, "solicitante", "up").flow), ["notas", "solicitante", "bien | avaluo"]);
});

test("a flow saved before reads exactly as it did", () => {
  const saved = flowOf(row("r1", "bien", "solicitante"), row("r2", "avaluo"), row("r3", "notas"));
  assert.deepEqual(normalizeBlockFlowV2(block(saved), saved), saved);
  // Three side by side as before: two in the row, the third on a row of its own.
  const three = flowOf(row("r1", "bien", "solicitante", "avaluo"), row("r3", "notas"));
  assert.deepEqual(shape(normalizeBlockFlowV2(block(three), three)), ["bien | solicitante", "avaluo", "notas"]);
});

test("normalizing: a deleted subbloque leaves its stack sound, and a stack with nothing beside it is rows", () => {
  const saved = flowOf(row("r1", "bien", "solicitante", ["avaluo", "stacked"]), row("r2", "notas"));
  // «solicitante» deleted: «avaluo» heads its column.
  const deleted = block(saved, ["bien", "avaluo", "notas"]);
  assert.deepEqual(shape(resolveBlockFlowV2(deleted)!), ["bien | avaluo", "notas"]);
  assert.equal(resolveBlockFlowV2(deleted)!.rows[0].items.some((item) => item.type === "apartado" && item.stacked), false);
  // «bien» deleted: the stack is alone.
  assert.deepEqual(shape(resolveBlockFlowV2(block(saved, ["solicitante", "avaluo", "notas"]))!), ["solicitante", "avaluo", "notas"]);
  // A fourth stacked goes to a row of its own.
  const four = flowOf(row("r1", "bien", "solicitante", ["avaluo", "stacked"], ["notas", "stacked"], ["quinto", "stacked"]));
  assert.deepEqual(shape(resolveBlockFlowV2(block(four, ["bien", "solicitante", "avaluo", "notas", "quinto"]))!), ["bien | solicitante/avaluo/notas", "quinto"]);
});

test("while a subbloque is dragged every place beside the others is offered: left, right, and over or under them in a column beside another", () => {
  const flow = flowOf(row("r1", "bien", "solicitante"), row("r2", "avaluo"), row("r3", "notas"));
  const plan = planApartadoSideSlots(flow, "notas");
  assert.deepEqual(plan.get("bien"), ["above", "below"]);
  assert.deepEqual(plan.get("solicitante"), ["above", "below"]);
  assert.deepEqual(plan.get("avaluo"), ["left", "right"]);
  // Its own place is no slot, and a side that cannot take it offers nothing.
  const pair = planApartadoSideSlots(flowOf(row("r1", "bien", "solicitante")), "solicitante");
  assert.deepEqual(pair.get("bien"), ["left"]);
});

test("the calculation's subbloques stack the same way", () => {
  const flow = flowOf(row("r1", "bien", "solicitante"), row("r2", "avaluo"));
  const next = placeApartado(flow, "avaluo", "solicitante", "below");
  assert.deepEqual(apartadoRowSides(block(next, ["bien", "solicitante", "avaluo"])), [[["bien"], ["solicitante", "avaluo"]]]);
  const single = flowOf(row("r1", "bien"), row("r2", "avaluo"));
  assert.equal(placeApartado(single, "avaluo", "bien", "below"), single, "no stack without a column beside it");
});

/* ------------------------------------------------------------------ */
/*  The dictamen                                                       */
/* ------------------------------------------------------------------ */

const html = (item: Block) => documentBlockFlowItems(item, { renderTitleBar: false }).map((flowItem) => renderToStaticMarkup(<>{flowItem.node}</>));

test("the dictamen prints the stack beside the long one, in one item that keeps them together", () => {
  const printed = html(block(flowOf(row("r1", "bien", "solicitante", ["avaluo", "stacked"]), row("r2", "notas"))));
  assert.equal(printed.length, 2);
  const [pair] = printed;
  assert.match(pair, /grid-cols-2/);
  assert.match(pair, /data-apartado-stack="2"/);
  // Left the long one, right the two, one under the other.
  const at = (text: string) => pair.indexOf(text);
  assert.ok(at("Concepto BIEN") < at("data-apartado-stack"));
  assert.ok(at("data-apartado-stack") < at("Concepto SOLICITANTE"));
  assert.ok(at("Concepto SOLICITANTE") < at("Concepto AVALUO"));
});

test("a pair saved before prints exactly as before", () => {
  const printed = html(block(flowOf(row("r1", "bien", "solicitante"), row("r2", "avaluo"), row("r3", "notas"))));
  assert.equal(printed.length, 3);
  assert.doesNotMatch(printed[0], /data-apartado-stack/);
  assert.match(printed[0], /^<div class="mt-1 grid items-start gap-4 grid-cols-2/);
});
