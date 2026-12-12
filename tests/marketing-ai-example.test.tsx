/**
 * Álvaro, 4 Dec 2026 (A7): the home page's «Pega el anuncio» showed four data
 * of a listing that says more («no toma los datos completos ni siquiera en
 * ese ejemplo»). The example now goes through the real reading and shows
 * every datum it takes, each with its fragment.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { EXAMPLE_LISTING, exampleProposal, listingSegments } from "../src/features/marketing/ai-example";
import { AiMockup } from "../src/features/marketing/components/ai-mockup";

test("the example shows every datum of the listing: rooms, floors, garden, credit and distance; never the advertiser (AI annex 3.3)", () => {
  const { fields, discarded } = exampleProposal();
  assert.equal(discarded, 0, "every fragment of the example is literally in the listing");
  const byLabel = Object.fromEntries(fields.map((field) => [field.label, field.value]));
  assert.deepEqual(byLabel, {
    "Operación": "Venta",
    Colonia: "Real del Valle",
    "Precio de oferta": "$3,980,000",
    "Superficie construida": "168.00 m²",
    "Tipo de construcción": "casa",
    "Recámaras": "3",
    Niveles: "2",
    "Uso de suelo": "uso habitacional",
    Observaciones: "Amenidades: jardín. Forma de pago: acepto crédito. A dos cuadras de la avenida.",
  });
  // Nothing the listing says of the property is left without its field: only connecting words and the advertiser stay unmarked.
  const unmarked = listingSegments(fields.flatMap((field) => field.fragments))
    .filter((segment) => segment.read === null)
    .map((segment) => segment.text.trim())
    .join(" ");
  assert.equal(unmarked.replace(/[\s.,]+/g, " ").trim(), "de con en Precio Informes con Laura");
});

test("the mockup highlights each fragment in reading order and lists each field with its source", () => {
  const html = renderToStaticMarkup(<AiMockup />);
  const marks = [...html.matchAll(/<mark [^>]*--vx-i:(\d+)[^>]*>([^<]+)<\/mark>/g)].map((match) => [Number(match[1]), match[2]]);
  assert.equal(marks.length, 11);
  assert.deepEqual(marks.map(([read]) => read), [...marks.keys()]);
  for (const [, fragment] of marks) assert.ok(EXAMPLE_LISTING.includes(String(fragment)));
  assert.match(html, /9 datos leídos/);
  for (const source of ["«Tres recámaras»", "«dos plantas»", "«jardín»", "«acepto crédito»", "«a dos cuadras de la avenida»"]) {
    assert.ok(html.includes(source), source);
  }
  assert.ok(!html.includes("«Laura»"), "the advertiser is not read");
});
