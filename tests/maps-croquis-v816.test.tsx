/**
 * Video 8.16 (30 nov 2026), 1:55 to 3:55: the boxes of «Comparables en cada
 * mapa» (each stays as it was left, each map on its own, the count of the
 * included ones only) and the names on the generator's map, with the place,
 * size and angle the image prints. On screen: tests/e2e/croquis-generator.e2e.ts.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ComparableMarketsChoice, CroquisFramesSection, CroquisLabelsSection } from "../src/features/maps/components/croquis-generator-parts";
import {
  DEFAULT_CROQUIS_SETTINGS,
  MAX_DRAFTS,
  comparablePins,
  comparablesChoice,
  croquisSettingsSchema,
  pinsOfChoice,
  printedLabels,
  readCroquisSettings,
  streetLabelBox,
  tickedMarkets,
  withComparablesChoice,
  withComparablesIncluded,
  withDraft,
  withMarketTicked,
  type ComparablesChoice,
} from "../src/features/maps/croquis";
import { readCroquisMarker } from "../src/features/maps/croquis-marker";
import { newCroquisImage, placeGeneratedCroquis } from "../src/features/maps/croquis-document";
import { drawnParts, pendingItems, pendingText, type CroquisState } from "../src/features/maps/croquis-pending";
import { withPlacedLabel } from "../src/features/maps/highlights";
import { STATIC_MAP_SIZE, imagePixel, pointAtPixel } from "../src/features/maps/static-map";
import type { LatLon } from "../src/features/maps/types";
import type { ComparableType } from "../src/features/valuations/calculation/market-types";

const PRESENT: ComparableType[] = ["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA"];
const ALL: ComparablesChoice = { on: true, markets: [] };
const SUBJECT: LatLon = [20.6344, -103.4024];
const PINS = comparablePins(
  PRESENT.flatMap((type, row) => Array.from({ length: row === 2 ? 4 : 5 }, (_, index) => ({ type, comparable: { id: `${type}-${index}`, reference: index + 1, latitude: 20.63 + row / 1000, longitude: -103.4 + index / 1000, location: "Inventado" } }))),
);

test("each box stays as it was left: unticking the last one no longer brings the others back", () => {
  let choice = withMarketTicked(ALL, PRESENT, "TERRENO_VENTA", false);
  choice = withMarketTicked(choice, PRESENT, "INMUEBLE_RENTA", false);
  assert.deepEqual(tickedMarkets(choice, PRESENT), ["INMUEBLE_VENTA"]);
  assert.deepEqual(pinsOfChoice(PINS, choice).map((pin) => pin.type), Array(5).fill("INMUEBLE_VENTA"));
  const none = withMarketTicked(choice, PRESENT, "INMUEBLE_VENTA", false);
  assert.equal(none.on, false, "without any market, «Incluir comparables» is off");
  assert.deepEqual(tickedMarkets(none, PRESENT), []);
  assert.deepEqual(pinsOfChoice(PINS, none), []);
  // On again: his choice; a box ticked while it was off: only that one.
  assert.deepEqual(tickedMarkets(withComparablesIncluded(none, PRESENT, true), PRESENT), ["INMUEBLE_VENTA"]);
  assert.deepEqual(tickedMarkets(withMarketTicked(none, PRESENT, "TERRENO_VENTA", true), PRESENT), ["TERRENO_VENTA"]);
  assert.deepEqual(withComparablesIncluded(choice, PRESENT, false), { ...choice, on: false });
  // The three ticked one by one are all of them again, also a market that arrives later.
  const all = PRESENT.reduce((current, type) => withMarketTicked(current, PRESENT, type, true), none);
  assert.deepEqual(all, ALL);
  // A market the valuation no longer has shows nothing: on again, all of them.
  assert.deepEqual(withComparablesIncluded({ on: false, markets: ["TERRENO_RENTA"] }, PRESENT, true), ALL);
});

test("each map has its own choice: macro and micro no longer share «Incluir comparables», nor two croquis of the same kind their boxes", () => {
  const stored = readCroquisSettings({ ...DEFAULT_CROQUIS_SETTINGS, includeComparables: true, markets: { macro: ["INMUEBLE_VENTA"] } });
  // Settings of before: the switches they had.
  assert.deepEqual(comparablesChoice("macro", stored), { on: true, markets: ["INMUEBLE_VENTA"] });
  assert.deepEqual(comparablesChoice("micro", stored), ALL);
  assert.deepEqual(comparablesChoice("comparables", stored), ALL);
  assert.deepEqual(comparablesChoice("micro", readCroquisSettings({})), { on: false, markets: [] });
  const off = { ...stored, ...withComparablesChoice(stored, "macro", { on: false, markets: ["INMUEBLE_VENTA"] }) };
  assert.equal(comparablesChoice("macro", off).on, false);
  assert.deepEqual(comparablesChoice("micro", off), ALL, "the micro keeps its own");
  // A croquis of the document: its boxes as left, else as it was generated, else its kind's.
  const generated: ComparablesChoice = { on: true, markets: ["INMUEBLE_RENTA"] };
  assert.deepEqual(comparablesChoice("macro", off, { id: "a", generated }), generated);
  const own = { ...off, ...withComparablesChoice(off, "macro", { on: true, markets: ["TERRENO_VENTA"] }, "a") };
  assert.deepEqual(comparablesChoice("macro", own, { id: "a", generated }).markets, ["TERRENO_VENTA"]);
  assert.deepEqual(comparablesChoice("macro", own, { id: "b", generated }), generated, "the other macro croquis is not touched");
  assert.deepEqual(comparablesChoice("macro", own), comparablesChoice("macro", off));
  // Saved and read again.
  assert.deepEqual(readCroquisSettings(JSON.parse(JSON.stringify(own))), own);
  assert.deepEqual(readCroquisMarker({ kind: "macro", comparables: generated })?.comparables, generated);
  assert.equal(readCroquisMarker({ kind: "macro", comparables: { on: "sí" } })?.kind, "macro", "a damaged choice does not lose the croquis");
  // The oldest make room, so the settings always save.
  let many = own;
  for (let index = 0; index < MAX_DRAFTS + 5; index += 1) many = { ...many, ...withComparablesChoice(many, "macro", generated, `imagen-${index}`) };
  assert.equal(Object.keys(many.drafts).length, MAX_DRAFTS);
  assert.ok(croquisSettingsSchema.safeParse(many).success);
});

test("the panel: «Incluir comparables» per map, and the count of the ones out of the frame is of the included ones", () => {
  const html = renderToStaticMarkup(
    <ComparableMarketsChoice
      kinds={["macro", "micro"]}
      comparables={PINS}
      choiceOf={(kind) => (kind === "macro" ? { on: false, markets: ["INMUEBLE_VENTA"] } : ALL)}
      subjectLegend=""
      disabled={false}
      onChoiceChange={() => {}}
      onSubjectLegendChange={() => {}}
    />,
  );
  const [, macro, micro] = html.split("data-comparable-markets-kind");
  assert.equal((html.match(/Incluir comparables/g) ?? []).length, 2);
  assert.equal((macro.match(/aria-checked="true"/g) ?? []).length, 0);
  assert.equal((micro.match(/aria-checked="true"/g) ?? []).length, 4);
  const outside = PINS.filter((pin) => pin.type === "INMUEBLE_VENTA").slice(0, 2);
  const frames = renderToStaticMarkup(
    <CroquisFramesSection rows={[{ kind: "macro", zoom: 15.25, outside, included: 5 }]} active="macro" placed mapReady canEdit alikeZoom={null} onFrameOnMap={() => {}} onFitComparables={() => {}} />,
  );
  assert.match(frames, /2 de 5 comparables quedan fuera de este encuadre: Inmuebles en venta: C-1, C-2\./);
});

test("a name on the map is the image's box: its size, its angle and its place, pulled inside the frame like the image does", () => {
  const center: LatLon = SUBJECT;
  const zoom = 15.25;
  const edge = pointAtPixel(center, zoom, 6, 100);
  const out = pointAtPixel(center, zoom, -40, 100);
  const labels = printedLabels(center, zoom, [
    { name: "Avenida Inventada", point: edge, color: "#c0392b", angle: 30, size: 11.5 },
    { name: "Calle Fuera", point: out, color: "#c0392b", angle: 0, size: 11.5 },
  ]);
  const box = streetLabelBox(center, zoom, { name: "Avenida Inventada", point: edge, angle: 30, size: 11.5 });
  const at = imagePixel(center, zoom, labels[0].at);
  assert.ok(Math.abs(at.x - box.x) < 1e-6 && Math.abs(at.y - box.y) < 1e-6 && at.x > 6);
  assert.deepEqual([labels[0].width, labels[0].height, labels[0].fontSize], [box.width, box.height, 11.5]);
  assert.ok(labels[0].at[1] > center[1] - 1 && at.x < STATIC_MAP_SIZE.width);
  assert.equal(labels[1].inside, false);
  assert.deepEqual(labels[1].at, out, "out of the frame it stays where it is, and is said");
  assert.match(renderToStaticMarkup(<CroquisLabelsSection title="Macrolocalización" labels={labels} placed={1} disabled={false} onFollowAll={() => {}} />), /Fuera del recuadro, no se imprime: Calle Fuera\./);
  // Turned from the map: the place stays; moved: the angle stays.
  const turned = withPlacedLabel([], labels[0], { angle: 200 });
  assert.deepEqual(turned, [{ name: "Avenida Inventada", point: [...edge], angle: 20 }], "never upside down");
  assert.deepEqual(withPlacedLabel(turned, { ...labels[0], angle: 20 }, { point: SUBJECT }), [{ name: "Avenida Inventada", point: [...SUBJECT], angle: 20 }]);
});

test("the small «Letreros» window only stays for when Google's map does not load", () => {
  const panel = readFileSync("src/features/maps/components/location-panel.tsx", "utf8");
  assert.match(panel, /mode === "failed"\s*\? captures\.map/);
  assert.match(panel, /mode !== "failed" \? \(\s*<CroquisLabelsSection/);
});

test("what is not in the image yet: each change is named, a rounding of the map is none, and what an old image does not say is not guessed", () => {
  const settings = readCroquisSettings({});
  const parts = drawnParts({ ...settings, pins: PINS, subject: SUBJECT });
  const image: CroquisState = { frame: { offset: [0, 0], zoom: 15.25 }, labels: [{ name: "A", point: SUBJECT, angle: 0 }, { name: "B", point: SUBJECT, angle: 10 }], parts };
  assert.deepEqual(pendingItems({ ...image, frame: { offset: [1e-6, -1e-6], zoom: 15.25 }, labels: [...image.labels].reverse() }, image), []);
  // Stored and read back, a coordinate may come with another last digit.
  assert.deepEqual(pendingItems({ ...image, labels: [{ ...image.labels[0], point: [SUBJECT[0] + 4e-15, SUBJECT[1] - 1.5e-14] }, image.labels[1]] }, image), []);
  assert.deepEqual(pendingItems({ ...image, frame: { offset: [0.001, 0], zoom: 15.25 } }, image), ["frame"]);
  assert.deepEqual(pendingItems({ ...image, labels: [{ name: "A", point: SUBJECT, angle: 45 }, image.labels[1]] }, image), ["labels"]);
  const changed = {
    pins: drawnParts({ ...settings, pins: PINS.slice(1), subject: SUBJECT }),
    streets: drawnParts({ ...settings, streets: { ...settings.streets, streets: [{ name: "Avenida Inventada", category: "principal" }] }, pins: PINS, subject: SUBJECT }),
    lines: drawnParts({ ...settings, lines: [{ id: "l", color: "#000000", weight: 4, points: [SUBJECT, [20, -103]] }], pins: PINS, subject: SUBJECT }),
    north: drawnParts({ ...settings, northArrow: { style: "flecha", corner: "bottom-left" }, pins: PINS, subject: SUBJECT }),
    legend: drawnParts({ ...settings, subjectLegend: "Bien sujeto", pins: PINS, subject: SUBJECT }),
    subject: drawnParts({ ...settings, pins: PINS, subject: [20.7, -103.4] }),
  };
  for (const [part, value] of Object.entries(changed)) assert.deepEqual(pendingItems({ ...image, parts: value }, image), [part]);
  assert.deepEqual(pendingItems({ ...image, parts: changed.streets }, { ...image, parts: {} }), []);
  assert.equal(pendingText(["frame", "labels", "pins"]), "encuadre, letreros y comparables");
  // What the marker carries reads back.
  assert.deepEqual(readCroquisMarker({ kind: "macro", drawn: parts })?.drawn, parts);
});

test("the arrangement of a croquis survives closing: its draft is kept per image and read back, and its first base stays", () => {
  let settings = readCroquisSettings({});
  const base = { frame: { offset: [0, 0] as const, zoom: 15 }, parts: { streets: "abc" } };
  settings = { ...settings, ...withDraft(settings, "a", { base }) };
  settings = { ...settings, ...withDraft(settings, "a", { labels: [{ name: "A", point: SUBJECT, angle: 45 }] }) };
  settings = { ...settings, ...withDraft(settings, "a", { frame: { offset: [0.001, 0], zoom: 16 }, base: { ...base, parts: { streets: "otro" } } }) };
  settings = { ...settings, ...withComparablesChoice(settings, "macro", { on: true, markets: ["TERRENO_VENTA"] }, "a") };
  const read = readCroquisSettings(JSON.parse(JSON.stringify(settings)));
  assert.deepEqual(read.drafts.a, { base, labels: [{ name: "A", point: SUBJECT, angle: 45 }], frame: { offset: [0.001, 0], zoom: 16 }, comparables: { on: true, markets: ["TERRENO_VENTA"] } });
});

test("a croquis just inserted is generated again in its place, and goes in again when it was undone", () => {
  const block = { id: "b", title: "Bloque", sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [newCroquisImage({ kind: "macro" }, "/uno.jpg", "img-1")] };
  const sections = [{ id: "terreno", title: "Terreno", blocks: [block] }] as unknown as Parameters<typeof placeGeneratedCroquis>[0];
  const at = { sectionId: "terreno", blockId: "b" };
  const target = { mode: "inserted" as const, at, captures: ["macro" as const], imageIds: { macro: "img-1" } };
  const again = placeGeneratedCroquis(sections, target, [{ kind: "macro", src: "/dos.jpg", marker: { kind: "macro" }, id: "img-2" }]);
  assert.deepEqual(again.sections![0].blocks[0].images.map((image) => [image.id, image.src]), [["img-1", "/dos.jpg"]]);
  const undone = [{ ...sections[0], blocks: [{ ...block, images: [] }] }] as unknown as typeof sections;
  const inserted = placeGeneratedCroquis(undone, target, [{ kind: "macro", src: "/dos.jpg", marker: { kind: "macro" }, id: "img-2" }]);
  assert.deepEqual(inserted.sections![0].blocks[0].images.map((image) => image.id), ["img-2"]);
});
