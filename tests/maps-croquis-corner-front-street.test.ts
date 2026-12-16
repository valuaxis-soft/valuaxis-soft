/**
 * Production test of 16 Dec 2026: «Av. Chapultepec Sur 480, Americana,
 * Guadalajara» put the pin on a corner and the croquis highlighted «Calle
 * Vidrio» as the «Calle de frente»: the closest named street, not the avenue
 * of the address. The street the search found now wins among the streets
 * within range, however OpenStreetMap spells it; with no such street in
 * range, the closest one as before. Invented streets and geometry.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { geocodeAddress } from "../src/features/maps/server/geocoding.service";
import { addressStreetMatch } from "../src/features/maps/street-names";
import { frontStreet, type StreetWay } from "../src/features/maps/streets";
import { foundStreet, readSubjectLocation, subjectLocationInputSchema, withSubjectLocation } from "../src/features/maps/subject-location";
import type { LatLon } from "../src/features/maps/types";

const CORNER: LatLon = [20.6678, -103.369];
const METER = 1 / 111_195;
const at = (north: number, east: number): LatLon => [CORNER[0] + north * METER, CORNER[1] + (east * METER) / Math.cos((CORNER[0] * Math.PI) / 180)];
/** The pin on the lot of the corner: 6 m from the side street, 18 m from the avenue of its address. */
const PIN = at(0, 0);
const streets = (avenue: string): StreetWay[] => [
  { id: 1, n: avenue, r: 2, g: [at(-400, -18), at(400, -18)] },
  { id: 2, n: "Calle Cristal Inventada", r: 4, g: [at(6, -400), at(6, 400)] },
  { id: 3, n: "Calle Lejana Inventada", r: 4, g: [at(-90, -400), at(-90, 400)] },
  { id: 4, n: "", r: 4, g: [at(1, -30), at(1, 30)] },
];

test("on a corner the closest street was taken as the front one (the bug)", () => {
  // Without the address's street, as before 16 Dec 2026 and as a pin placed by hand: the closest named street.
  assert.equal(frontStreet(PIN, streets("Avenida Bosque Inventado")), "Calle Cristal Inventada");
});

test("the street of the address wins over a closer one, however each side spells it", () => {
  for (const [osm, google] of [
    ["Avenida Bosque Inventado", "Av. Bosque Inventado Sur"],
    ["Avenida Bosque Inventado Sur", "Av. Bosque Inventado Sur"],
    ["Avenida Bosque Inventado Sur", "Avenida Bosque Inventado"],
    ["AVENIDA BOSQUE INVENTADO", "av. bosque inventado nte."],
    ["Avenida del Bósque Inventado", "Av Bosque Inventado"],
    ["Calzada Bosque Inventado", "Avenida Bosque Inventado"],
  ]) {
    assert.equal(frontStreet(PIN, streets(osm), false, google), osm, `${osm} / ${google}`);
  }
});

test("between two stretches of the avenue within range, the one the address names", () => {
  const ways: StreetWay[] = [
    { n: "Avenida Bosque Inventado Norte", r: 2, g: [at(10, -15), at(400, -15)] },
    { n: "Avenida Bosque Inventado Sur", r: 2, g: [at(-400, -18), at(-20, -18)] },
    { n: "Calle Cristal Inventada", r: 4, g: [at(6, -400), at(6, 400)] },
  ];
  assert.equal(frontStreet(PIN, ways, false, "Av. Bosque Inventado Sur"), "Avenida Bosque Inventado Sur");
  assert.equal(frontStreet(PIN, ways, false, "Av. Bosque Inventado Norte"), "Avenida Bosque Inventado Norte");
  // The address does not say which: the closest of the two.
  assert.equal(frontStreet(PIN, ways, false, "Av. Bosque Inventado"), "Avenida Bosque Inventado Norte");
  assert.deepEqual([addressStreetMatch("Avenida Bosque Inventado Sur", "Av. Bosque Inventado Sur"), addressStreetMatch("Avenida Bosque Inventado", "Av. Bosque Inventado Sur"), addressStreetMatch("Calle Cristal Inventada", "Av. Bosque Inventado Sur"), addressStreetMatch("Calle Sur", "Avenida Norte")], [2, 1, 0, 0]);
});

test("the rules of 15 Dec 2026 stay: none for an area, the closest when the address's street is not in range", () => {
  const ways = streets("Avenida Bosque Inventado");
  // A city or a colonia searched: no street, whatever its address says.
  assert.equal(frontStreet(PIN, ways, true, "Av. Bosque Inventado"), null);
  // The address names a street that is not among the ones in range (another name, or farther than 110 m): the closest.
  assert.equal(frontStreet(PIN, ways, false, "Calle Que No Está"), "Calle Cristal Inventada");
  assert.equal(frontStreet(at(0, 150), ways, false, "Av. Bosque Inventado"), "Calle Cristal Inventada");
  // Only one street is ever told, and an unnamed piece never.
  assert.equal(frontStreet(at(-300, 200), ways, false, "Av. Bosque Inventado"), null);
});

test("the search gives the street of each result and the pin keeps it", async () => {
  const result = (types: string[], components: { long_name: string; types: string[] }[]) => ({
    formatted_address: "Av. Bosque Inventado Sur 480, Col Inventada, 44160 Ciudad Inventada, Jal., México",
    types,
    address_components: components,
    geometry: { location: { lat: PIN[0], lng: PIN[1] }, location_type: "ROOFTOP" },
  });
  const fakeFetch = (async () =>
    new Response(JSON.stringify({
      status: "OK",
      results: [
        result(["street_address"], [{ long_name: "480", types: ["street_number"] }, { long_name: "Avenida Bosque Inventado Sur", types: ["route"] }]),
        result(["premise"], [{ long_name: "Ciudad Inventada", types: ["locality", "political"] }]),
      ],
    }))) as typeof fetch;
  const found = await geocodeAddress("Av. Bosque Inventado Sur 480", fakeFetch, "clave-inventada");
  assert.deepEqual(found.map((item) => item.street), ["Avenida Bosque Inventado Sur", undefined]);

  const stored = readSubjectLocation(withSubjectLocation({}, subjectLocationInputSchema.parse({ location: { point: PIN, address: found[0].address, source: "busqueda", street: found[0].street } })));
  assert.equal(stored?.street, "Avenida Bosque Inventado Sur");
  assert.equal(frontStreet(stored!.point, streets("Avenida Bosque Inventado"), stored!.approximate, foundStreet(stored)), "Avenida Bosque Inventado");

  // A pin found before the search kept the street: the one its found address starts with.
  const before = readSubjectLocation(withSubjectLocation({}, subjectLocationInputSchema.parse({ location: { point: PIN, address: found[1].address, source: "busqueda" } })));
  assert.equal("street" in before!, false);
  assert.equal(foundStreet(before), "Av. Bosque Inventado Sur");
  assert.equal(frontStreet(before!.point, streets("Avenida Bosque Inventado"), before!.approximate, foundStreet(before)), "Avenida Bosque Inventado");

  // A pin placed by hand faces the closest street: it has no address, and a street sent with it is not kept.
  const byHand = readSubjectLocation(withSubjectLocation({}, subjectLocationInputSchema.parse({ location: { point: PIN, source: "pin", street: "Avenida Bosque Inventado" } })));
  assert.equal("street" in byHand!, false);
  assert.equal(foundStreet(byHand), null);
  assert.equal(frontStreet(byHand!.point, streets("Avenida Bosque Inventado"), byHand!.approximate, foundStreet(byHand)), "Calle Cristal Inventada");
});
