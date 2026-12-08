import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonthsToIsoDate, formatValuationFolio, looksLikeRfc, normalizeFolioPrefix, normalizeRfc, todayInMexico } from "../src/features/firm/firm-rules";
import { firmSettingsSchema } from "../src/features/firm/firm-schemas";
import { caratulaSection } from "../src/features/valuations/sections/caratula";
import { hydrateGeneralCaratulaTemplate } from "../src/features/valuations/services/general-valuation-template";

test("the validity adds calendar months and clamps to the month's last day", () => {
  assert.equal(addMonthsToIsoDate("2026-09-28", 6), "2027-03-28");
  assert.equal(addMonthsToIsoDate("2026-08-31", 6), "2027-02-28");
  assert.equal(addMonthsToIsoDate("2027-08-31", 6), "2028-02-29");
  assert.equal(addMonthsToIsoDate("2026-12-15", 1), "2027-01-15");
});

test("today is the date in Mexico City, not the server's", () => {
  // 03:00 UTC on 29 Sep is still 28 Sep in Guadalajara.
  assert.equal(todayInMexico(new Date("2026-09-29T03:00:00Z")), "2026-09-28");
});

test("folio prefixes are uppercase letters and digits", () => {
  assert.equal(normalizeFolioPrefix(" vda-26 "), "VDA26");
  assert.equal(formatValuationFolio("VDA", 12), "VDA-0012");
});

const valid = {
  legalName: "Valuadores de los Altos S.A. de C.V.",
  rfc: "val010101ab1",
  address: "Av. Despacho 100",
  phone: "33 1111 1111",
  email: "Contacto@Despacho.MX",
  signers: [{ name: "Ing. Álvaro Gutiérrez", cedula: "CED-12345", role: "" }],
  validityMonths: 6,
  folioPrefix: "vda",
};

test("firm settings are normalized and empty texts become null", () => {
  const parsed = firmSettingsSchema.parse({ ...valid, address: "  ", phone: "" });
  assert.equal(parsed.rfc, "VAL010101AB1");
  assert.equal(parsed.email, "contacto@despacho.mx");
  assert.equal(parsed.folioPrefix, "VDA");
  assert.equal(parsed.address, null);
  assert.equal(parsed.phone, null);
});

test("video 10.1: the RFC is optional and never stops a save; the form only warns when it has not the form of one", () => {
  assert.equal(firmSettingsSchema.parse({ ...valid, rfc: "ABC" }).rfc, "ABC", "a made-up one saves as written");
  assert.equal(firmSettingsSchema.parse({ ...valid, rfc: "  " }).rfc, null);
  assert.equal(firmSettingsSchema.parse({ ...valid, rfc: undefined }).rfc, null);
  assert.equal(firmSettingsSchema.parse({ ...valid, rfc: "xaxx-010101 000" }).rfc, "XAXX010101000");
  assert.equal(firmSettingsSchema.safeParse({ ...valid, rfc: "A".repeat(21) }).success, false, "only a text far too long");
  assert.equal(normalizeRfc("abc-010101.xy1"), "ABC010101XY1");
  for (const rfc of ["XAXX010101000", "XEXX010101000", "VAL010101AB1", "GARB800101AB1", "ñañ010101ab1"]) assert.equal(looksLikeRfc(rfc), true, rfc);
  for (const rfc of ["ABC123", "ABCD0101AB1", "1234567890123"]) assert.equal(looksLikeRfc(rfc), false, rfc);
});

test("invalid email, validity or prefix are rejected", () => {
  assert.equal(firmSettingsSchema.safeParse({ ...valid, email: "no-es-correo" }).success, false);
  assert.equal(firmSettingsSchema.safeParse({ ...valid, validityMonths: 0 }).success, false);
  assert.equal(firmSettingsSchema.safeParse({ ...valid, validityMonths: 13 }).success, false);
  assert.equal(firmSettingsSchema.safeParse({ ...valid, comparableValidityMonths: 13 }).success, false, "comparables: 1 to 12 months");
  assert.equal(firmSettingsSchema.safeParse({ ...valid, comparableValidityMonths: 3 }).data?.comparableValidityMonths, 3);
  assert.equal(firmSettingsSchema.safeParse(valid).data?.comparableValidityMonths, undefined, "a client of before leaves them as stored");
  assert.equal(firmSettingsSchema.safeParse({ ...valid, validityMonths: 6.5 }).success, false);
  assert.equal(firmSettingsSchema.safeParse({ ...valid, validityMonths: 12 }).success, true);
  assert.equal(firmSettingsSchema.safeParse({ ...valid, folioPrefix: "--" }).success, false);
});

test("a new valuation shows its date and validity in the carátula's DATOS DEL AVALÚO too", () => {
  const hydrated = hydrateGeneralCaratulaTemplate(structuredClone(caratulaSection), { valuationDate: "2026-09-28", validity: "6 meses" });
  const block = hydrated.blocks.find((item) => item.id === "caratula-block-4-datos-del-avaluo");
  const values = Object.fromEntries(block!.concepts.map((concept) => [concept.label, concept.value]));
  assert.match(String(values["Fecha de avalúo"]), /28 de septiembre de 2026/i);
  assert.equal(values["Vigencia de avalúo"], "6 meses");
});

test("the firm's signers are trimmed, optional, and each needs a name and a cédula", () => {
  assert.deepEqual(firmSettingsSchema.parse({ validityMonths: 6, folioPrefix: "VDA" }).signers, []);
  const parsed = firmSettingsSchema.parse({ ...valid, signers: [{ name: " Arq. Ana Ruiz ", cedula: " 7654321 ", role: " Perito valuador " }, { name: "Ing. B", cedula: "1" }] });
  assert.deepEqual(parsed.signers, [
    { name: "Arq. Ana Ruiz", cedula: "7654321", role: "Perito valuador" },
    { name: "Ing. B", cedula: "1", role: "" },
  ]);
  const withoutCedula = firmSettingsSchema.safeParse({ ...valid, signers: [{ name: "Arq. Ana Ruiz", cedula: "" }] });
  assert.equal(withoutCedula.success, false);
  assert.match(withoutCedula.error!.issues[0].message, /Firma 1: Escribe la cédula profesional/);
  assert.equal(firmSettingsSchema.safeParse({ ...valid, signers: "Ana" }).success, false);
});
