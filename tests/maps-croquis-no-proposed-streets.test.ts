/**
 * Video «OBS CROQUIS» (15 Dec 2026): «le puse a buscar Guadalajara, Jalisco,
 * me marcó tantas calles; no debe de ser así… prefiero que no salga ni una;
 * si acaso la de enfrente y nada más». Placing the subject used to paint
 * every avenue within 900 m and every street within 110 m. The generator
 * now highlights the front street alone, and none when a whole city was
 * searched; the rest is what the appraiser paints.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_HIGHLIGHT_STYLES, highlightedWays, paintStreet, reseededHighlights, streetsFromPaint, type StreetPaint } from "../src/features/maps/highlights";
import { FRONT_STREET_METERS, frontStreet, type StreetWay } from "../src/features/maps/streets";
import { geocodeAddress, isAreaResult } from "../src/features/maps/server/geocoding.service";
import { readSubjectLocation, subjectLocationInputSchema, withSubjectLocation } from "../src/features/maps/subject-location";
import type { LatLon } from "../src/features/maps/types";

/** Invented: the middle of a city, on an avenue, with avenues and streets all around as in the video. */
const CENTER: LatLon = [20.6752, -103.3473];
const METER = 1 / 111_195;
const at = (north: number, east: number): LatLon => [CENTER[0] + north * METER, CENTER[1] + (east * METER) / Math.cos((CENTER[0] * Math.PI) / 180)];
const CITY: StreetWay[] = [
  { id: 1, n: "Avenida Central Inventada", r: 1, g: [at(-2000, 4), at(2000, 4)] },
  { id: 2, n: "Avenida Oriente Inventada", r: 1, g: [at(-2000, 400), at(2000, 400)] },
  { id: 3, n: "Calzada Sur Inventada", r: 2, g: [at(-600, -2000), at(-600, 2000)] },
  { id: 4, n: "Avenida Norte Inventada", r: 2, g: [at(700, -2000), at(700, 2000)] },
  { id: 5, n: "Calle Uno Inventada", r: 4, g: [at(60, -500), at(60, 500)] },
  { id: 6, n: "Calle Dos Inventada", r: 3, g: [at(-90, -500), at(-90, 500)] },
  { id: 7, n: "", r: 4, g: [at(1, -50), at(1, 50)] },
];
const NOTHING = { front: null, paint: new Map() as StreetPaint };
const drawn = (highlights: { front: string | null; paint: StreetPaint }) => highlightedWays(highlights, DEFAULT_HIGHLIGHT_STYLES, CITY).map((item) => item.way.n);

test("a whole city searched (the video): the pin and not one street, the front one included", () => {
  // Google answers a city or a colonia as APPROXIMATE: its centroid faces no street of the subject, even when it falls on an avenue.
  const found = reseededHighlights(NOTHING, frontStreet(CENTER, CITY, true), "moved");
  assert.deepEqual(found, { front: null, paint: new Map() });
  assert.deepEqual(drawn(found), []);
});

test("an address searched or the pin placed by hand: the front street alone, no avenue or neighbor proposed", () => {
  const front = frontStreet(CENTER, CITY);
  assert.equal(front, "Avenida Central Inventada");
  const placed = reseededHighlights(NOTHING, front, "moved");
  assert.deepEqual([...placed.paint], [], "the avenues within 900 m and the streets within 110 m were painted until 15 Dec 2026");
  assert.deepEqual(drawn(placed), ["Avenida Central Inventada"]);
  // On a new valuation, opened with nothing painted, the same: it used to take the whole suggestion.
  assert.deepEqual(drawn(reseededHighlights(NOTHING, frontStreet(at(55, 200), CITY), "moved")), ["Calle Uno Inventada"]);
});

test("the front street only when it can be told: a named street within 110 m, else none", () => {
  assert.equal(FRONT_STREET_METERS, 110);
  // In the middle of a big lot, 200 m from every street: none, rather than a street it does not face.
  assert.equal(frontStreet(at(-300, -200), CITY), null);
  assert.equal(frontStreet(at(-300, 300), CITY), "Avenida Oriente Inventada");
  // An unnamed piece is never the front street, and without streets there is none.
  assert.equal(frontStreet(at(1, 30), CITY), "Avenida Central Inventada");
  assert.equal(frontStreet(CENTER, []), null);
});

test("the streets the appraiser painted stay when the pin moves; a search elsewhere starts clean", () => {
  const painted = { front: "Avenida Central Inventada", paint: paintStreet(paintStreet(new Map(), "Calzada Sur Inventada", "principal", null), "Calle Uno Inventada", "terciaria", null) };
  const moved = reseededHighlights(painted, frontStreet(at(-85, 100), CITY), "moved");
  assert.equal(moved.front, "Calle Dos Inventada");
  assert.deepEqual(streetsFromPaint(moved.paint).map((street) => street.name), ["Calzada Sur Inventada", "Calle Uno Inventada"]);
  // Moved to where no front street can be told: his streets stay all the same.
  assert.deepEqual([...reseededHighlights(painted, null, "moved").paint.keys()], ["Calzada Sur Inventada", "Calle Uno Inventada"]);
  // Another place: the streets painted were the other one's (the panel offers «Deshacer»).
  assert.deepEqual(reseededHighlights(painted, null, "elsewhere"), { front: null, paint: new Map() });
});

test("the pin remembers that the search was only approximate, so opening the generator again detects no front street", () => {
  const input = subjectLocationInputSchema.parse({ location: { point: CENTER, address: "Ciudad Inventada, Jal., México", source: "busqueda", approximate: true } });
  const stored = readSubjectLocation(withSubjectLocation({ otra: 1 }, input));
  assert.equal(stored?.approximate, true);
  assert.equal(frontStreet(stored!.point, CITY, stored!.approximate), null);
  // A pin placed by hand or found by its address says nothing, as the ones stored before.
  for (const location of [{ point: CENTER, source: "pin", approximate: true }, { point: CENTER, address: "Calle Uno Inventada 10", source: "busqueda" }]) {
    const kept = readSubjectLocation(withSubjectLocation({}, subjectLocationInputSchema.parse({ location })));
    assert.equal("approximate" in kept!, false);
    assert.equal(frontStreet(kept!.point, CITY, kept!.approximate), "Avenida Central Inventada");
  }
});

test("the search says when it found a city or a colonia and not an address", async () => {
  const result = (location_type: string, types: string[]) => ({ formatted_address: "Lugar Inventado, Jal., México", types, geometry: { location: { lat: CENTER[0], lng: CENTER[1] }, location_type } });
  // A city, a colonia, a postal code: areas, by their precision or by their types.
  assert.equal(isAreaResult(result("APPROXIMATE", ["locality", "political"])), true);
  assert.equal(isAreaResult(result("GEOMETRIC_CENTER", ["sublocality_level_1", "sublocality", "political"])), true);
  assert.equal(isAreaResult(result("APPROXIMATE", [])), true);
  assert.equal(isAreaResult(result("GEOMETRIC_CENTER", ["administrative_area_level_1", "political"])), true);
  // An address, a street, a place on it: the pin faces a street.
  assert.equal(isAreaResult(result("ROOFTOP", ["street_address"])), false);
  assert.equal(isAreaResult(result("RANGE_INTERPOLATED", ["street_address"])), false);
  assert.equal(isAreaResult(result("GEOMETRIC_CENTER", ["route"])), false);
  assert.equal(isAreaResult(result("GEOMETRIC_CENTER", ["establishment", "point_of_interest"])), false);
  const fakeFetch = (async () => new Response(JSON.stringify({ status: "OK", results: [result("APPROXIMATE", ["locality", "political"]), result("ROOFTOP", ["premise"])] }))) as typeof fetch;
  assert.deepEqual((await geocodeAddress("Ciudad Inventada, Jalisco.", fakeFetch, "clave-inventada")).map((found) => found.approximate), [true, false]);
});
