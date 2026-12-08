/**
 * The ficha of a land comparable in hectares (video 10.3): its surface in m²
 * and in hectares, and its unit value per m² and per hectare. The figures of
 * the firm's Excel: 4,780 m² offered at $3,120,000 is 00-47-80.00 ha and
 * $6,527,196.65/ha. A memory concluded before print rule 7 prints as before.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { ComparableCardDto } from "../src/features/valuations/calculation/comparable-card.service";
import { comparableValidity } from "../src/features/valuations/calculation/comparable-validity";
import type { ComparableDto } from "../src/features/valuations/calculation/market-types";
import { ComparableCardView } from "../src/features/valuations/components/calculation/comparable-card-view";

const land = (extra: Partial<ComparableDto> = {}): ComparableDto => ({
  id: "comparable-rancho", reference: 1, location: "Rancho inventado, km 6, Jalisco", area: 4_780, price: 3_120_000, landUse: "Agrícola",
  shape: null, zone: null, frontage: null, depth: null, topography: null, services: null, notes: null, sourceName: "Portal de prueba",
  contactName: null, contactPhone: null, url: null, offerDate: "2025-02-06", photos: [], factors: [],
  ...extra,
});

const cardOf = (comparable: ComparableDto, extra: Partial<ComparableCardDto> = {}): ComparableCardDto => ({
  comparable, type: "TERRENO_VENTA", valuation: null, validity: comparableValidity("2026-12-01", "2026-12-08"), warnings: [], uses: [], history: [], ...extra,
});

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("a land comparable gives its surface in hectares and its unit value per hectare", () => {
  const html = renderToStaticMarkup(<ComparableCardView card={cardOf(land())} />);
  const shown = text(html);
  assert.ok(shown.includes("Superficie de terreno (ha) 0.478 ha (00-47-80.00)"), shown);
  assert.ok(shown.includes("$/ha $6,527,196.65"), shown);
  assert.ok(shown.includes("$/m² $652.72"), shown);

  // Printed in the memory too.
  assert.match(renderToStaticMarkup(<ComparableCardView card={cardOf(land())} printable="compact" />), /data-card-hectares/);
});

test("a built comparable shows its land in hectares only when it reaches one; a rent no $/ha", () => {
  const house = text(renderToStaticMarkup(<ComparableCardView card={cardOf(land({ area: 180, landArea: 220 }), { type: "INMUEBLE_VENTA" })} />));
  assert.ok(!house.includes("Superficie de terreno (ha)") && !house.includes("$/ha"), house);
  const ranch = text(renderToStaticMarkup(<ComparableCardView card={cardOf(land({ area: 400, landArea: 125_000 }), { type: "INMUEBLE_VENTA" })} />));
  assert.ok(ranch.includes("Superficie de terreno (ha) 12.5 ha (12-50-00.00)"), ranch);
  const rent = text(renderToStaticMarkup(<ComparableCardView card={cardOf(land({ price: 20_000 }), { type: "TERRENO_RENTA" })} />));
  assert.ok(rent.includes("Superficie de terreno (ha)") && !rent.includes("$/ha"), rent);
});

test("the ficha of a memory concluded before print rule 7 has no hectares", () => {
  const html = renderToStaticMarkup(<ComparableCardView card={cardOf(land(), { hectares: false })} printable="compact" />);
  assert.ok(!html.includes("data-card-hectares") && !html.includes("data-card-per-hectare"));
});
