/**
 * Findings of the independent QA of integra/sem9d (6 dic 2026) on the account,
 * the editor and the comparables with AI: the phone card off the editor (N3),
 * a page that is not a listing (N4), a hidden formula that said it printed
 * (N5) and the machinery search with the map and the filters of a property
 * market (9.17.5). Every place, listing and person is invented.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { phoneReminderHiddenOn } from "../src/features/account/phone-reminder-routes";
import { MACHINERY_QUICK_LAYER_GROUPS, layerVisibility, toggledQuickGroup } from "../src/features/maps/base-map/layers";
import { readsAsListing, verifyListingExtraction } from "../src/features/ai/listing-extraction";
import { buildComparableListHref, parseComparableListParams } from "../src/features/valuations/comparable-base/comparable-list-params";
import { machineryMapQuery } from "../src/features/valuations/comparable-search/map-query";
import { FormulaConceptField } from "../src/features/valuations/components/editor/formula-concept-field";
import type { Concept } from "../src/features/valuations/model";
import { EMPTY_EXTRACTION } from "./support/fake-ai-gateway";

test("N3: «Verifica tu teléfono» stays out of the editor and of «Mi cuenta», and every other private page keeps it", () => {
  for (const path of ["/workspace", "/workspace/preview-window", "/organizacion/plantillas/8b1c0a52-1111-4c4c-9d9d-000000000001/editar", "/cuenta"]) {
    assert.equal(phoneReminderHiddenOn(path), true, path);
  }
  for (const path of ["/dashboard", "/avaluos", "/comparables", "/organizacion/plantillas", "/avaluos/8b1c0a52-1111-4c4c-9d9d-000000000001/dictamen", "/workspacex", null]) {
    assert.equal(phoneReminderHiddenOn(path), false, String(path));
  }
});

test("N4: a page with no price and nothing of the good is not a listing; a price or one datum of the good makes one", () => {
  const page = "Example Domain. This domain is for use in documentation examples. Portal Inventado. Informes con Rosa Ficticia, acepto crédito.";
  const read = (extraction: Partial<typeof EMPTY_EXTRACTION>) => verifyListingExtraction(page, "https://example.com/", { ...EMPTY_EXTRACTION, ...extraction });
  assert.equal(readsAsListing(read({})), false, "nothing read");
  assert.equal(readsAsListing(read({ portal: "Portal Inventado", contactName: "Rosa Ficticia", financing: "acepto crédito", otherFacts: ["This domain is for use in documentation examples"] })), false,
    "who publishes it, how to pay and loose facts are not the good");

  const listing = "Retroexcavadora Caterpillar 420F modelo 2018 en venta, $1,250,000, 3,200 horas. Casa con jardín.";
  const of = (extraction: Partial<typeof EMPTY_EXTRACTION>) => verifyListingExtraction(listing, null, { ...EMPTY_EXTRACTION, ...extraction });
  assert.equal(readsAsListing(of({ price: "$1,250,000" })), true, "a price");
  assert.equal(readsAsListing(of({ brand: "Caterpillar" })), true, "a brand");
  assert.equal(readsAsListing(of({ year: "modelo 2018" })), true, "a year");
  assert.equal(readsAsListing(of({ amenities: ["jardín"] })), true, "an amenity");
});

test("N5: a formula hidden in the dictamen says so, not «Se muestra en el dictamen»", () => {
  const formula = { id: "f-1", label: "", value: "V = A x B", formulaDisplay: { size: "large", align: "center" } } as unknown as Concept;
  const shown = renderToStaticMarkup(<FormulaConceptField concept={formula} readOnly={false} onChange={() => undefined} />);
  assert.match(shown, /Se muestra en el dictamen; no calcula\./);
  const hidden = renderToStaticMarkup(<FormulaConceptField concept={{ ...formula, enabled: false }} readOnly={false} onChange={() => undefined} />);
  assert.match(hidden, /Oculta: no sale en el dictamen; no calcula\./);
  assert.doesNotMatch(hidden, /Se muestra en el dictamen/);
});

test("9.17.5: the machinery map asks for the machinery class with the list's kind, brand and years; «Venta» and «Renta» are its quick filters", () => {
  const empty = { q: "", operation: "" as const, kind: "", brand: "", yearMin: "", yearMax: "" };
  assert.equal(machineryMapQuery(null), "tipo=INMUEBLE_VENTA&tipo=INMUEBLE_RENTA&clase=maquinaria");
  const query = machineryMapQuery({ q: " Zapopan ", operation: "VENTA", kind: "MAQUINARIA_CONSTRUCCION", brand: "Caterpillar", yearMin: "2015", yearMax: "20" });
  assert.equal(query, "q=Zapopan&tipo=INMUEBLE_VENTA&clase=maquinaria&tipoBien=MAQUINARIA_CONSTRUCCION&marca=Caterpillar&anioDesde=2015", "a year that is not one is left out");
  const params = parseComparableListParams(Object.fromEntries(new URLSearchParams(query)));
  assert.deepEqual([params.assetClass, params.kind, params.brand, params.yearMin, params.yearMax], ["MAQUINARIA", "MAQUINARIA_CONSTRUCCION", "Caterpillar", 2015, null]);
  assert.equal(parseComparableListParams({ anioDesde: "1850", anioHasta: "abcd" }).yearMin, null);
  assert.match(buildComparableListHref({ brand: "Suzuki", yearMax: 2022 }), /marca=Suzuki&anioHasta=2022/);
  assert.equal(machineryMapQuery({ ...empty, operation: "RENTA" }), "tipo=INMUEBLE_RENTA&clase=maquinaria");

  // «Venta» and «Renta» turn the two layers of machinery on and off.
  const [sale, rent] = MACHINERY_QUICK_LAYER_GROUPS;
  const both = layerVisibility(["INMUEBLE_VENTA", "INMUEBLE_RENTA"]);
  const onlyRent = toggledQuickGroup(both, sale);
  assert.deepEqual([onlyRent.INMUEBLE_VENTA, onlyRent.INMUEBLE_RENTA], [false, true]);
  const back = toggledQuickGroup(onlyRent, sale);
  assert.deepEqual([back.INMUEBLE_VENTA, back.INMUEBLE_RENTA], [true, true]);
  assert.equal(toggledQuickGroup(both, rent).INMUEBLE_RENTA, false);
});
