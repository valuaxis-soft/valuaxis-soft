/**
 * Video 9.4 (3 Dec 2026): the form of «Buscar comparables» as data. One
 * «Tipo de inmueble», what was found said in words, the filters a search
 * that found nothing was asked with, and the quick filters over the map.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { BASE_MAP_LAYERS, QUICK_LAYER_GROUPS, pinMarketTitle, quickGroupOn, toggledQuickGroup, type LayerVisibility } from "../src/features/maps/base-map/layers";
import {
  KIND_ANY, KIND_BUILT, KIND_LAND, activeFilterTexts, advancedFilterCount, emptySearchDraft, foundCountText, kindFilters, searchFiltersOf, searchedTypesOf, withoutFilters,
} from "../src/features/valuations/comparable-search/search-form";

const group = (key: string) => QUICK_LAYER_GROUPS.find((item) => item.key === key)!;
const only = (...types: string[]) => Object.fromEntries(BASE_MAP_LAYERS.map((layer) => [layer.type, types.includes(layer.type)])) as LayerVisibility;
const on = (layers: LayerVisibility) => Object.entries(layers).filter(([, value]) => value).map(([type]) => type).sort();

test("«Tipo de inmueble» is one field: a kind of the card searches it in any market, the defaults are the market's own", () => {
  assert.deepEqual(kindFilters(KIND_LAND), { kind: "TERRENO", propertyKind: "" });
  assert.deepEqual(kindFilters(KIND_BUILT), { kind: "CONSTRUIDO", propertyKind: "" });
  assert.deepEqual(kindFilters(KIND_ANY), { kind: "TODOS", propertyKind: "" });
  assert.deepEqual(kindFilters("CASA_HABITACION"), { kind: "TODOS", propertyKind: "CASA_HABITACION" });
  assert.equal(emptySearchDraft("TERRENO_VENTA").kindChoice, KIND_LAND);
  assert.equal(emptySearchDraft("INMUEBLE_RENTA").kindChoice, KIND_BUILT);
  assert.equal(emptySearchDraft("INMUEBLE_RENTA").operation, "RENTA");

  // The market's own kind and operation are not sent; the server starts from them.
  const plain = searchFiltersOf({ ...emptySearchDraft("TERRENO_VENTA"), text: "Bugambilias" }, "TERRENO_VENTA");
  assert.ok("filters" in plain);
  assert.equal(plain.filters.kind, undefined);
  assert.equal(plain.filters.propertyKind, undefined);
  const house = searchFiltersOf({ ...emptySearchDraft("TERRENO_VENTA"), text: "Bugambilias", kindChoice: "CASA_HABITACION" }, "TERRENO_VENTA");
  assert.ok("filters" in house);
  assert.equal(house.filters.kind, "TODOS");
  assert.equal(house.filters.propertyKind, "CASA_HABITACION");
  assert.deepEqual(searchedTypesOf({ kindChoice: "CASA_HABITACION", operation: "VENTA" }, "TERRENO_VENTA"), ["TERRENO_VENTA", "INMUEBLE_VENTA"]);
});

test("«Estatus» travels as a filter and counts as one: a search with only it is valid", () => {
  const draft = { ...emptySearchDraft("TERRENO_VENTA"), validity: "VIGENTE" };
  const result = searchFiltersOf(draft, "TERRENO_VENTA");
  assert.ok("filters" in result);
  assert.equal(result.filters.validity, "VIGENTE");
  assert.ok("error" in searchFiltersOf(emptySearchDraft("TERRENO_VENTA"), "TERRENO_VENTA"), "nothing at all is not a search");
  // «Más filtros» counts what is under it, not the quick fields.
  assert.equal(advancedFilterCount(draft), 0);
  assert.equal(advancedFilterCount({ ...draft, neighborhood: "Centro", landAreaMin: "100" }), 2);
});

test("what was found, in words (9.4, 09:44: «veinte qué»)", () => {
  assert.equal(foundCountText(20, ["TERRENO_VENTA"]), "20 terrenos en venta");
  assert.equal(foundCountText(1, ["INMUEBLE_RENTA"]), "1 casa en renta");
  assert.equal(foundCountText(3, ["TERRENO_VENTA", "INMUEBLE_VENTA"]), "3 terrenos y casas en venta");
  assert.equal(foundCountText(4, ["TERRENO_VENTA", "TERRENO_RENTA"]), "4 terrenos en venta y renta");
  assert.equal(foundCountText(5, ["TERRENO_VENTA", "TERRENO_RENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA"]), "5 comparables");
  assert.equal(foundCountText(1, []), "1 comparable");
});

test("a search that found nothing says its filters, and clearing them keeps the text (9.4, 07:03)", () => {
  const draft = { ...emptySearchDraft("TERRENO_VENTA"), text: "Bugambilias", kindChoice: "OTRO_INMUEBLE", neighborhood: "Centro", validity: "VENCIDO", operation: "TODAS" };
  assert.deepEqual(activeFilterTexts(draft, "TERRENO_VENTA", "Otro"), [
    "Tipo de inmueble: Otro", "Operación: Cualquiera", "Estatus: Vencido", "Colonia: Centro",
  ]);
  assert.deepEqual(activeFilterTexts(emptySearchDraft("TERRENO_VENTA"), "TERRENO_VENTA", "Terreno / Lote"), []);
  assert.deepEqual(withoutFilters(draft, "TERRENO_VENTA"), { ...emptySearchDraft("TERRENO_VENTA"), text: "Bugambilias" });
});

test("the quick filters of the map: each one a pair of markets, crossing the other axis", () => {
  const land = only("TERRENO_VENTA");
  assert.ok(quickGroupOn(land, group("terrenos")));
  assert.ok(!quickGroupOn(land, group("casas")));
  // «Casas» with «Venta» on: the houses for sale, not the rent.
  assert.deepEqual(on(toggledQuickGroup(land, group("casas"))), ["INMUEBLE_VENTA", "TERRENO_VENTA"]);
  // «Renta» with land and houses on: both for rent.
  assert.deepEqual(on(toggledQuickGroup(only("TERRENO_VENTA", "INMUEBLE_VENTA"), group("renta"))), ["INMUEBLE_RENTA", "INMUEBLE_VENTA", "TERRENO_RENTA", "TERRENO_VENTA"]);
  // Pressed again, its markets go off.
  assert.deepEqual(on(toggledQuickGroup(only("TERRENO_VENTA", "INMUEBLE_VENTA"), group("venta"))), []);
  // Nothing of the other axis on: all of the group.
  assert.deepEqual(on(toggledQuickGroup(only(), group("terrenos"))), ["TERRENO_RENTA", "TERRENO_VENTA"]);
});

test("a pin says its kind and operation; without a kind, its market", () => {
  assert.equal(pinMarketTitle({ type: "INMUEBLE_VENTA", kind: { label: "Departamento" } }), "Departamento en venta");
  assert.equal(pinMarketTitle({ type: "INMUEBLE_RENTA" }), "Casas en renta (sin tipo)");
});

test("no client's town in the examples the appraiser sees (9.4, 06:43)", () => {
  for (const file of ["src/features/valuations/components/calculation/search-comparables-dialog.tsx", "src/features/firm/components/valuation-display-card.tsx"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /Arandas/, file);
  }
});

test("«Revisión» (9.5, 10:40: «no revisado») travels as a filter, is a search on its own and is said when nothing is found", () => {
  const draft = { ...emptySearchDraft("TERRENO_VENTA"), review: "POR_REVISAR" };
  const result = searchFiltersOf(draft, "TERRENO_VENTA");
  assert.ok("filters" in result);
  assert.equal(result.filters.review, "POR_REVISAR");
  assert.deepEqual(activeFilterTexts(draft, "TERRENO_VENTA", "Terreno / Lote"), ["Revisión: Sin revisar"]);
  assert.equal(advancedFilterCount(draft), 0, "a quick field, not under «Más filtros»");
});
