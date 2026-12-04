/**
 * Video 9.9 (14:10–16:59): the card of an offer of the machinery market is
 * the real estate card in its machinery class. It opens with what the tables
 * of the offer say, and what is saved in it is written in the offer, without
 * losing what the card cannot hold. Its date is a date: today when it has none.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cardDateFromOffer,
  cardValuesFromOffer,
  cardWithOffer,
  offerDateFromCard,
  offerDescriptionFromCard,
  offerPatchFromCard,
} from "../src/features/valuations/calculation/machinery-offer-card";
import { machineryInputSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { DEFAULT_MACHINERY_MARKET, emptyOffer } from "../src/features/valuations/calculation/machinery-types";

const offer = {
  brand: "Marca Inventada", model: "GLX", year: "2022", hours: "52,000", attachments: "Ninguno", date: "02/12/2026",
  price: "740000", contact: "Vendedor Inventado", company: "Portal de prueba", phone: "33 0000 0000", link: "https://example.test/anuncio",
  location: "Guadalajara, Jalisco", age: "3",
};

test("the dates go between the offer's day/month/year and the card's date field", () => {
  assert.equal(offerDateFromCard("2026-12-15"), "15/12/2026");
  assert.equal(offerDateFromCard(null), "");
  assert.equal(cardDateFromOffer("15/12/2026"), "2026-12-15");
  assert.equal(cardDateFromOffer("2-12-26"), "2026-12-02");
  assert.equal(cardDateFromOffer("2026-12-15"), "2026-12-15");
  // «2/» (video 9.9, 15:29) is not a date: the card leaves its date empty.
  assert.equal(cardDateFromOffer("2/12/"), null);
});

test("a vehicle's offer opens its card with its data, read in km, as an automobile of the machinery class", () => {
  const card = cardValuesFromOffer(offer, { vehicle: true });
  assert.equal(card.price, 740000);
  assert.equal(card.location, "Guadalajara, Jalisco");
  assert.equal(card.sourceName, "Portal de prueba");
  assert.equal(card.offerDate, "2026-12-02");
  assert.deepEqual(card.machinery, { brand: "Marca Inventada", model: "GLX", year: 2022, meterKind: "ODOMETRO", meterReading: 52000, attachments: "Ninguno" });
  assert.deepEqual(card.propertyDetails, { kind: "AUTOMOVIL", kindLabel: "Automóvil", assetClass: "MAQUINARIA", age: 3 });
  // A machine's use is in hours, and it starts as «Equipo».
  const machine = cardValuesFromOffer({ hours: "8,498" });
  assert.equal(machine.machinery?.meterKind, "HOROMETRO");
  assert.equal(machine.propertyDetails?.kind, "EQUIPO");
});

test("saving the card writes its data in the offer; what the card could not hold stays", () => {
  const saved = { ...cardValuesFromOffer(offer, { vehicle: true }), price: 735000, contactName: "Otro vendedor" };
  const patch = offerPatchFromCard(saved, offer, { vehicle: true });
  assert.equal(patch.price, "735000");
  assert.equal(patch.contact, "Otro vendedor");
  assert.equal(patch.hours, "52000");
  assert.equal(patch.date, "02/12/2026");
  // A year with letters and a date the card cannot read are the offer's: the card leaves them empty and they stay.
  const odd = { ...offer, year: "2021 GLX", date: "2/12/" };
  const kept = offerPatchFromCard(cardValuesFromOffer(odd, { vehicle: true }), odd, { vehicle: true });
  assert.equal(kept.year, undefined);
  assert.equal(kept.date, undefined);
  // A datum the card held and the appraiser emptied there is emptied in the offer.
  const emptied = offerPatchFromCard({ ...cardValuesFromOffer(offer, { vehicle: true }), contactPhone: null }, offer, { vehicle: true });
  assert.equal(emptied.phone, "");
});

test("a new offer without a date of its own takes the day the card was consulted, today", () => {
  const patch = offerPatchFromCard({ ...cardValuesFromOffer({}, { vehicle: true }), location: "Zapopan, Jalisco", offerDate: null, consultedOn: "2026-12-03" }, {}, { vehicle: true });
  assert.equal(patch.date, "03/12/2026");
  assert.equal(patch.location, "Zapopan, Jalisco");
});

test("a stored card opens saying what the tables of the offer say, keeping its kind and the data the offer does not have", () => {
  const stored = {
    price: 700000, location: "Tlaquepaque, Jalisco", sourceName: "Portal viejo", contactName: null, contactPhone: null, url: null, offerDate: "2026-11-30",
    propertyDetails: { kind: "CAMIONETA", kindLabel: "Camioneta", assetClass: "MAQUINARIA" as const, age: 5 },
    machinery: { brand: "Marca vieja", color: "Gris", meterKind: "ODOMETRO" as const, meterReading: 10 },
  };
  const merged = cardWithOffer(stored, offer, { vehicle: true });
  assert.equal(merged.price, 740000);
  assert.equal(merged.location, "Guadalajara, Jalisco");
  assert.equal(merged.offerDate, "2026-12-02");
  assert.equal(merged.propertyDetails?.kind, "CAMIONETA", "its kind stays");
  assert.equal(merged.propertyDetails?.age, 3);
  assert.equal(merged.machinery?.brand, "Marca Inventada");
  assert.equal(merged.machinery?.color, "Gris", "what only the card has stays");
  assert.equal(offerDescriptionFromCard(merged), "Camioneta Marca Inventada GLX 2022");
});

test("an offer keeps the id of its card through the save", () => {
  assert.equal(emptyOffer(0).comparableId, "");
  const parsed = machineryInputSchema.parse({ market: { ...DEFAULT_MACHINERY_MARKET, offers: [{ ...emptyOffer(0), comparableId: "3f2c8a1e-0000-4000-8000-000000000001" }] } });
  assert.equal(parsed.market?.offers[0].comparableId, "3f2c8a1e-0000-4000-8000-000000000001");
  assert.throws(() => machineryInputSchema.parse({ market: { ...DEFAULT_MACHINERY_MARKET, offers: [{ ...emptyOffer(0), comparableId: "<script>" }] } }));
});
