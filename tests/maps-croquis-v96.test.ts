/**
 * Video 9.6 (3 Dec 2026), 9:07 to 15:30, the croquis generator: what a click
 * on a street will do, the streets a pin dragged by hand keeps, and the
 * proposal of macro and micro frames.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_CROQUIS_SETTINGS, proposedFrames } from "../src/features/maps/croquis";
import { reseededHighlights, streetClickHint, type StreetPaint } from "../src/features/maps/highlights";
import { detectStreets, type StreetWay } from "../src/features/maps/streets";
import type { LatLon } from "../src/features/maps/types";

const SUBJECT: LatLon = [20.6344, -103.4024];
const METER = 1 / 111_195;
const at = (north: number, east: number): LatLon => [SUBJECT[0] + north * METER, SUBJECT[1] + (east * METER) / Math.cos((SUBJECT[0] * Math.PI) / 180)];
/** Invented: the street in front, an avenue 300 m north and a side street 80 m south. */
const WAYS: StreetWay[] = [
  { id: 1, n: "Calle Frente", r: 4, g: [at(-20, -500), at(-20, 500)] },
  { id: 2, n: "Avenida Norte", r: 1, g: [at(300, -800), at(300, 800)] },
  { id: 3, n: "Calle Lateral", r: 4, g: [at(-80, -500), at(-80, 500)] },
];

test("9.6, 9:39: the note beside the mouse says what a click on the street will do", () => {
  const paint: StreetPaint = new Map([["Avenida Norte", "principal"]]);
  const highlights = { front: "Calle Frente", paint };
  assert.equal(streetClickHint("Avenida Norte", highlights, "principal"), "Avenida principal · clic: quitar");
  assert.equal(streetClickHint("Avenida Norte", highlights, "terciaria"), "Avenida principal · clic: cambiar a calle terciaria");
  assert.equal(streetClickHint("Calle Lateral", highlights, "secundaria"), "Clic: resaltar como calle secundaria");
  assert.equal(streetClickHint("Calle Frente", highlights, "principal"), "Calle de frente: siempre se resalta");
});

test("9.6, 9:55: a street taken away does not come back when the pin is dragged; a search suggests them again", () => {
  const detection = detectStreets(SUBJECT, WAYS);
  assert.equal(detection.front, "Calle Frente");
  // The suggestion paints the avenue and the side street; the appraiser took the avenue away.
  const suggested = reseededHighlights({ front: null, paint: new Map() }, detection, WAYS, "front");
  assert.deepEqual([...suggested.paint.keys()].sort(), ["Avenida Norte", "Calle Lateral"]);
  const removed = { front: "Calle Frente", paint: new Map([["Calle Lateral", "terciaria"]]) as StreetPaint };
  // Dragged a little: only the front street is detected again.
  const dragged = reseededHighlights(removed, detectStreets(at(5, 10), WAYS), WAYS, "front");
  assert.equal(dragged.front, "Calle Frente");
  assert.deepEqual([...dragged.paint], [["Calle Lateral", "terciaria"]]);
  // Dragged onto another street: that one becomes the front and is no longer painted as another category.
  const onSide = reseededHighlights(removed, detectStreets(at(-78, 0), WAYS), WAYS, "front");
  assert.equal(onSide.front, "Calle Lateral");
  assert.deepEqual([...onSide.paint], []);
  // A search puts the pin somewhere else: the whole suggestion again.
  assert.deepEqual([...reseededHighlights(removed, detection, WAYS, "all").paint.keys()].sort(), ["Avenida Norte", "Calle Lateral"]);
});

test("9.6, 14:28: the proposal is macro at 13.25 and micro at 15 on the subject, and a new valuation starts there", () => {
  assert.deepEqual(proposedFrames(["macro", "micro"]), { macro: { offset: [0, 0], zoom: 13.25 }, micro: { offset: [0, 0], zoom: 15 } });
  assert.deepEqual(proposedFrames(["micro"]), { micro: { offset: [0, 0], zoom: 15 } });
  // The map of comparables keeps its own frame (it fits the comparables).
  assert.deepEqual(proposedFrames(["comparables"]), {});
  assert.deepEqual([DEFAULT_CROQUIS_SETTINGS.macro.zoom, DEFAULT_CROQUIS_SETTINGS.micro.zoom], [13.25, 15]);
});
