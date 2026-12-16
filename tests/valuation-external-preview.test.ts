import assert from "node:assert/strict";
import test from "node:test";

import {
  PREVIEW_HEARTBEAT_MS,
  externalPreviewNavigation,
  externalPreviewOnArrival,
  externalPreviewReveal,
  externalPreviewWindowAction,
  livePreviewWindows,
  previewDirectoryAction,
  previewWindowLabel,
  type ExternalPreviewPayload,
  type OpenPreviewDirectory,
} from "../src/features/valuations/components/workspace/external-preview-sync";

const NO_EDITOR = { editorId: null, changedAt: null, activeAt: null };
const payload = { letterhead: { name: "Valuadores" } } as ExternalPreviewPayload;

test("the preview window shows the editor's state, and waits for a current editor when the letterhead is missing", () => {
  assert.deepEqual(externalPreviewWindowAction({ type: "preview-state", payload }, "a"), { kind: "show", payload, shown: NO_EDITOR });
  assert.deepEqual(externalPreviewWindowAction({ type: "preview-state", payload: {} }, "a"), { kind: "ignore" }, "an editor of an older version");
  assert.deepEqual(externalPreviewWindowAction({ type: "main-ready" }, "a"), { kind: "request-state" }, "an editor reloaded or signed in again");
});

test("the editor tab going away closes its preview window unless an editor answers", () => {
  assert.deepEqual(externalPreviewWindowAction({ type: "main-closed" }, "a"), { kind: "close-unless-answered" });
});

test("a newer preview window of the valuation takes the place of the older one; its own announcement does nothing", () => {
  assert.deepEqual(externalPreviewWindowAction({ type: "preview-opened", windowId: "b" }, "a"), { kind: "close" });
  assert.deepEqual(externalPreviewWindowAction({ type: "preview-opened", windowId: "a" }, "a"), { kind: "ignore" });
  assert.deepEqual(externalPreviewWindowAction({ type: "preview-opened" }, "a"), { kind: "ignore" });
});

test("anything else on the channel is ignored", () => {
  for (const message of [null, "hola", 3, {}, { type: "preview-ready" }, { type: "otro" }]) {
    assert.deepEqual(externalPreviewWindowAction(message, "a"), { kind: "ignore" });
  }
});

/* ── The window follows the editor (#98 for the preview beside it) ── */

const state = (sectionId: string, follow?: ExternalPreviewPayload["follow"]) =>
  ({ activeSection: { id: sectionId }, follow }) as Pick<ExternalPreviewPayload, "activeSection" | "follow">;

test("the preview window moves to the block the appraiser clicks or types in, as the preview beside the editor", () => {
  const before = state("costos", { blockId: "bloque-terreno", startBlockId: null });
  const now = state("costos", { blockId: "bloque-resumen", startBlockId: null });
  assert.deepEqual(externalPreviewReveal(before, now), { blockId: "bloque-resumen", behavior: "smooth" });
  // Typing in the same block does not move it again (the appraiser may have scrolled the window).
  assert.equal(externalPreviewReveal(now, state("costos", { blockId: "bloque-resumen", startBlockId: null })), null);
  // A market chosen in the calculation panel is a block of the dictamen too.
  assert.deepEqual(
    externalPreviewReveal(now, state("costos", { blockId: "motor-mercado-terreno_venta-enfoque", startBlockId: null })),
    { blockId: "motor-mercado-terreno_venta-enfoque", behavior: "smooth" },
  );
});

test("a section that continues the one before («Continuar donde terminó») opens in the window where it starts", () => {
  const costos = state("costos", { blockId: "bloque-resumen", startBlockId: null });
  const mercado = state("mercadoVenta", { blockId: null, startBlockId: "bloque-mercado-intro" });
  assert.deepEqual(externalPreviewReveal(costos, mercado), { blockId: "bloque-mercado-intro", behavior: "auto" });
  // A block clicked in it then wins, and another section's block opens at once.
  assert.deepEqual(
    externalPreviewReveal(mercado, state("mercadoVenta", { blockId: "bloque-mercado-final", startBlockId: "bloque-mercado-intro" })),
    { blockId: "bloque-mercado-final", behavior: "smooth" },
  );
  assert.deepEqual(
    externalPreviewReveal(mercado, state("terreno", { blockId: "bloque-medidas", startBlockId: null })),
    { blockId: "bloque-medidas", behavior: "auto" },
  );
});

test("a window that opens (or reopens) goes straight to where the editor is; an older editor sends nothing to follow", () => {
  assert.deepEqual(externalPreviewReveal(null, state("costos", { blockId: "bloque-resumen", startBlockId: null })), { blockId: "bloque-resumen", behavior: "auto" });
  assert.equal(externalPreviewReveal(null, state("costos", { blockId: null, startBlockId: null })), null);
  assert.equal(externalPreviewReveal(null, state("costos")), null);
});

test("the editor's state reaches the window with the sections it shares pages with and the block followed", () => {
  const withFollow = { ...payload, group: [{ id: "datos" }, { id: "mercadoVenta" }], follow: { blockId: "b", startBlockId: "a" } } as ExternalPreviewPayload;
  assert.deepEqual(externalPreviewWindowAction({ type: "preview-state", payload: withFollow }, "a"), { kind: "show", payload: withFollow, shown: NO_EDITOR });
});

/* ── Other preview windows open ─────────────────────────────────── */

test("each preview window lists the others open, of any valuation, never itself, until they go or stop answering", () => {
  const here = (windowId: string, folio: string, title = "") => ({ type: "preview-here", windowId, valuationId: `v-${windowId}`, folio, title });
  let directory: OpenPreviewDirectory = {};
  const receive = (message: unknown, now: number) => {
    const action = previewDirectoryAction(directory, message, "a", now);
    directory = action.directory;
    return action;
  };
  receive(here("b", "2026-014", "Casa Arandas"), 0);
  receive(here("c", "2026-002", "Bodega"), 0);
  assert.equal(receive(here("a", "2026-001"), 0).directory, directory, "its own announcement is not listed");
  assert.deepEqual(livePreviewWindows(directory, 1000).map((entry) => entry.windowId), ["c", "b"], "by folio");
  assert.deepEqual(livePreviewWindows(directory, 1000)[1], { windowId: "b", valuationId: "v-b", folio: "2026-014", title: "Casa Arandas" });

  // A window that stops answering drops off; one that keeps answering stays.
  receive(here("b", "2026-014", "Casa Arandas"), 3 * PREVIEW_HEARTBEAT_MS);
  assert.deepEqual(livePreviewWindows(directory, 3 * PREVIEW_HEARTBEAT_MS + 1).map((entry) => entry.windowId), ["b"]);
  receive({ type: "preview-gone", windowId: "b" }, 0);
  assert.deepEqual(Object.keys(directory), ["c"]);
});

test("a window answers a roll call and comes to the front only when it is the one asked for", () => {
  assert.deepEqual(previewDirectoryAction({}, { type: "preview-roll-call" }, "a", 0), { directory: {}, answer: true, focus: false });
  assert.equal(previewDirectoryAction({}, { type: "preview-focus", windowId: "a" }, "a", 0).focus, true);
  assert.equal(previewDirectoryAction({}, { type: "preview-focus", windowId: "b" }, "a", 0).focus, false);
  for (const message of [null, "hola", {}, { type: "preview-here" }, { type: "preview-gone", windowId: "z" }, { type: "preview-state" }]) {
    assert.deepEqual(previewDirectoryAction({}, message, "a", 0), { directory: {}, answer: false, focus: false });
  }
});

test("a preview window is listed by its folio and title", () => {
  assert.equal(previewWindowLabel({ folio: "2026-014", title: "Casa Arandas", valuationId: "x" }), "Folio 2026-014 · Casa Arandas");
  assert.equal(previewWindowLabel({ folio: " ", title: "", valuationId: "x" }), "Avalúo sin folio");
  assert.equal(previewWindowLabel({ folio: "", title: "Terreno", valuationId: null }), "Borrador · Terreno");
});

/* ── Two editor tabs of the same valuation (video 9.3, 26:57: «ya se muestra y se quita») ── */

test("with the valuation open in two editor tabs, the window shows the one the appraiser was last in", () => {
  const from = (editorId: string, activeAt: number, changedAt: number) => ({ type: "preview-state", payload, editorId, activeAt, changedAt });
  const shown = { editorId: "uno", activeAt: 100, changedAt: 100 };
  assert.deepEqual(externalPreviewWindowAction(from("dos", 50, 900), "w", shown), { kind: "ignore" }, "a later change of the tab left behind");
  assert.deepEqual(externalPreviewWindowAction(from("dos", 200, 60), "w", shown), { kind: "show", payload, shown: { editorId: "dos", activeAt: 200, changedAt: 60 } }, "he went to it");
  assert.equal(externalPreviewWindowAction(from("uno", 100, 130), "w", shown).kind, "show");
  assert.equal(externalPreviewWindowAction(from("uno", 100, 90), "w", shown).kind, "ignore", "an older state of the same tab");
  assert.equal(externalPreviewWindowAction({ type: "main-closed", editorId: "dos" }, "w", shown).kind, "ignore", "the other tab closed");
  assert.equal(externalPreviewWindowAction({ type: "main-closed", editorId: "uno" }, "w", shown).kind, "close-unless-answered");
});

test("the window browses the editor it shows, not the other tab of the valuation", () => {
  assert.deepEqual(externalPreviewNavigation({ type: "preview-navigate", direction: 1, to: "uno" }, "uno"), { direction: 1 });
  assert.equal(externalPreviewNavigation({ type: "preview-navigate", direction: 1, to: "uno" }, "dos"), null);
  assert.deepEqual(externalPreviewNavigation({ type: "preview-navigate", direction: -1 }, "dos"), { direction: -1 }, "a window of an older version");
});

test("«2 pantallas» remembered after a reload: no window opened without a click, a window still open is enough, else one click (QA 16 Dec 2026)", () => {
  // The window left open across the reload answered: it shows this editor, nothing is opened nor said.
  assert.equal(externalPreviewOnArrival({ windowAnswered: true, userActivated: false }), "none");
  assert.equal(externalPreviewOnArrival({ windowAnswered: true, userActivated: true }), "none");
  // No window and no click: the browser would block it, so the editor offers «Abrir la segunda pantalla» instead of an error.
  assert.equal(externalPreviewOnArrival({ windowAnswered: false, userActivated: false }), "offer");
  // Just after a click (the layout chosen again with another button): it opens.
  assert.equal(externalPreviewOnArrival({ windowAnswered: false, userActivated: true }), "open");
});
