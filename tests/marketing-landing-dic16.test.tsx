import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { APPROACH_MOCKUPS } from "../src/features/marketing/components/approach-mockups";
import { HeroCovers } from "../src/features/marketing/components/hero-covers";
import { APPROACHES, APPROACHES_HEADING, BEFORE_AFTER, HERO, PRICE_PER_VALUATION_MXN, PROOF_POINTS } from "../src/features/marketing/content";
import { rateTableBreakdown } from "../src/features/valuations/engine/income";
import { DOCUMENT_PALETTE_PRESETS } from "../src/features/valuations/services/document-palette";

// The landing texts the client wrote himself (references of 16 Dec 2026): they go word for word.

test("the hero reads as the client wrote it, with the price from its constant", () => {
  assert.equal(`${HERO.headline} ${HERO.accent}.`, "Análisis, mapas, comparables y cálculos de tus avalúos, en un solo software.");
  assert.equal(HERO.primaryCta, "Prueba gratis");
  assert.equal(HERO.trial, "3 avalúos de prueba gratis al crear tu cuenta");
  assert.deepEqual(HERO.checks, ["Sin instalar nada", `$${PRICE_PER_VALUATION_MXN} MXN por avalúo, IVA incluido`, "Editable a tu formato"]);
  assert.equal(HERO.motto, "Tus avalúos como eje de referencia");
});

test("the four figures and the comparison read as the client wrote them", () => {
  assert.deepEqual(
    PROOF_POINTS.map((point) => [point.value, point.title]),
    [
      ["1", "Solo lugar para tus comparables, cálculos y dictamen"],
      ["3", "Avalúos de prueba sin costo al crear tu cuenta"],
      [`$${PRICE_PER_VALUATION_MXN}`, "MXN por avalúo, IVA incluido, sin suscripción"],
      ["12", "Meses de almacenamiento de tus avalúos en el software"],
    ],
  );
  assert.equal(BEFORE_AFTER.title.join(" "), "Deja de ser el capturista de tu propio Excel.");
  assert.equal(BEFORE_AFTER.before.length, 5);
  assert.equal(BEFORE_AFTER.after.length, 5);
  assert.equal(BEFORE_AFTER.after[0], "Capturas una vez y reutilizas cuando lo necesites.");
});

test("the approaches go costs, market, income, each with its tables", () => {
  assert.equal(APPROACHES_HEADING.title.join(" "), "Los tres enfoques, con las fórmulas de tus libros.");
  assert.deepEqual(
    APPROACHES.map((approach) => approach.id),
    ["costos", "mercado", "ingresos"],
  );
  const cost = renderToStaticMarkup(APPROACH_MOCKUPS.costos());
  assert.match(cost, /\$1,257,120\.00/);
  assert.match(cost, /\$3,370,000\.00/);
  const market = renderToStaticMarkup(APPROACH_MOCKUPS.mercado());
  assert.match(market, /\$17,794\.27/);
  assert.match(market, /\$3,870,000\.00/);
  const income = renderToStaticMarkup(APPROACH_MOCKUPS.ingresos());
  assert.match(income, /\$260,064\.00/);
  assert.match(income, /Bravo Armejo/);
});

test("the hero covers list every palette of the dictamen by its real name", () => {
  const html = renderToStaticMarkup(<HeroCovers />);
  for (const palette of DOCUMENT_PALETTE_PRESETS) assert.match(html, new RegExp(`>${palette.name}<`));
  assert.match(html, /Colores del dictamen/);
  assert.match(html, /Se aplican a todo el documento/);
});

test("the Bravo Armejo example adds up with the engine's own arithmetic", () => {
  // Ratings of the example (EDAD … CLASIFICACIÓN DE ZONA): column 0 is 7 %.
  const breakdown = rateTableBreakdown([1, 1, 1, 0, 3, 0, 1]);
  assert.deepEqual(breakdown.sums, [2, 4, 0, 1, 0, 0]);
  assert.equal(((breakdown.resultant ?? 0) * 100).toFixed(4), "8.0000");
  assert.equal(Math.round(260_064 / 0.08), 3_250_800);
});

test("the cost approach names machinery as the client wrote it (17 Dec 2026)", () => {
  const points: string[] = APPROACHES.flatMap((approach) => [...approach.points]);
  assert.ok(points.includes("Maquinaria y equipo; con tipo de cambio y FEES"));
  assert.ok(!points.includes("Maquinaria y equipo con tipo de cambio"));
});
