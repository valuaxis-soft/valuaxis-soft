import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";

import { readComparableFile } from "../src/features/valuations/calculation/comparable-workbook";
import { buildMachineryOffersTemplate, buildMachineryOffersWorkbook } from "../src/features/valuations/calculation/machinery-export";
import { parseMachineryOfferRows, withImportedOffers } from "../src/features/valuations/calculation/machinery-offer-import";
import { machineryOfferSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { emptyOffer, type MachineryOfferDto } from "../src/features/valuations/calculation/machinery-types";

/** Invented offers: no real advertiser, phone or e-mail. */
const offers: MachineryOfferDto[] = [
  {
    ...emptyOffer(0), ref: "C1", folio: 91, description: "Retroexcavadora de prueba", brand: "Marca Uno", model: "RX-100", year: "2019", hours: "4500",
    attachments: "Martillo", date: "2026-11-02", price: 1_250_000, contact: "Persona Inventada", company: "Maquinaria Ficticia SA", phone: "33 0000 0000",
    email: "ventas@example.com", link: "https://example.com/oferta-1", location: "Zapopan, Jal.", notes: "Buen estado", fees: 0.02, installation: 0.015,
    age: 7, usefulLife: 15, rating: 8, conservation: 0.95, maintenance: 1, technological: 0.9, economic: 1,
  },
  { ...emptyOffer(1), ref: "C2", description: "Retroexcavadora usada", brand: "Marca Dos", model: "B-2", year: "2017", price: 980_000, age: 9 },
];

async function readBack(buffer: Buffer, name = "ofertas.xlsx") {
  return parseMachineryOfferRows((await readComparableFile(buffer, name)).rows);
}

const withoutContact = (offer: MachineryOfferDto): MachineryOfferDto => ({ ...offer, folio: null, contact: "", phone: "", email: "" });

test("an exported file reads back as it went, without the advertiser's contact", async () => {
  const imported = await readBack(await buildMachineryOffersWorkbook(offers, { includeContact: true, folio: "PRUEBA-1" }));
  assert.deepEqual(imported.missingColumns, []);
  assert.deepEqual(imported.rows.map((row) => row.errors), [[], []]);
  assert.deepEqual(imported.rows.map((row) => row.row), [3, 4], "under the title and the header");
  assert.deepEqual(imported.rows.map((row) => row.offer), offers.map(withoutContact));
  // The contact columns and the folio are not read back.
  assert.deepEqual(imported.ignoredColumns, ["ID del despacho", "Contacto", "Teléfono", "Correo"]);
  // Every offer passes the schema the capture is saved with.
  for (const row of imported.rows) assert.ok(machineryOfferSchema.safeParse(row.offer).success);
  // Without contact the same.
  const plain = await readBack(await buildMachineryOffersWorkbook(offers, { includeContact: false, folio: "PRUEBA-1" }));
  assert.deepEqual(plain.rows.map((row) => row.offer), offers.map(withoutContact));
});

test("the template has the import's columns, no contact, and reads empty", async () => {
  const buffer = await buildMachineryOffersTemplate();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const headers = (workbook.worksheets[0].getRow(2).values as unknown[]).slice(1);
  assert.ok(headers.includes("Ref.") && headers.includes("Precio") && headers.includes("Conservación FCo"));
  for (const personal of ["Contacto", "Teléfono", "Correo", "ID del despacho"]) assert.ok(!headers.includes(personal), personal);
  assert.equal(workbook.worksheets[1].name, "Instrucciones");
  const imported = await readBack(buffer);
  assert.deepEqual([imported.rows, imported.missingColumns], [[], []]);
});

test("each row says its errors in Spanish and is left out", () => {
  const sheet = [
    ["Ref.", "Descripción", "Precio", "Edad", "Calificación", "F.E.E.S.", "Conservación FCo"],
    ["C1", "Grúa de prueba", "$1,200,000.50", 5, 8, "2 %", ""],
    ["C 2", "Montacargas de prueba", "mucho", -3, 11, 0.02, 25],
    ["C1", "Repetida", 1000, "", "", "", ""],
    ["", "", "", "", "", "", ""],
    ["", "Sin referencia", 500_000, "", "", 3, 0.9],
  ];
  const imported = parseMachineryOfferRows(sheet);
  assert.deepEqual(imported.rows.map((row) => row.row), [2, 3, 4, 6], "the empty row is skipped");
  const [first, second, third, fourth] = imported.rows;
  assert.equal(first.offer?.price, 1_200_000.5);
  assert.equal(first.offer?.fees, 0.02, "«2 %» is 0.02");
  assert.equal(first.offer?.conservation, 1, "an empty factor is 1");
  assert.equal(second.offer, null);
  assert.deepEqual(second.errors, [
    "«Precio»: \"mucho\" no es un número.",
    "«Ref.»: «C 2» no lleva espacios ni puntos.",
    "«Edad»: Los años no pueden ser negativos.",
    "«Calificación»: La calificación de conservación va de 1 a 10.",
    "«Conservación FCo»: Un factor no puede pasar de 10.",
  ]);
  assert.deepEqual(third.errors, ["«Ref.»: «C1» ya la tiene el renglón 2."]);
  assert.equal(fourth.offer?.ref, "", "numbered when added");
  assert.equal(fourth.offer?.fees, 0.03, "3 is 3 %");
});

test("headers in any order, without accents, with the market's own names; a sheet without them says so", () => {
  const sheet = [
    ["Titulo libre"],
    ["precio", "DESCRIPCION", "Kms", "Mi marca"],
    [350_000, "Camioneta de prueba", "82000", "Marca Tres"],
  ];
  const imported = parseMachineryOfferRows(sheet, { brand: "Mi marca" });
  assert.deepEqual(imported.rows[0].offer && [imported.rows[0].offer.price, imported.rows[0].offer.description, imported.rows[0].offer.hours, imported.rows[0].offer.brand],
    [350_000, "Camioneta de prueba", "82000", "Marca Tres"]);
  assert.deepEqual(parseMachineryOfferRows([["a", "b"], [1, 2]]).missingColumns, ["Ref.", "Descripción", "Precio"]);
});

test("more than thirty offers are flagged", () => {
  const sheet = [["Ref.", "Descripción"], ...Array.from({ length: 31 }, (_, index) => [`C${index + 1}`, `Oferta ${index + 1}`])];
  assert.equal(parseMachineryOfferRows(sheet).tooManyRows, true);
});

test("a CSV saved by Excel in Spanish reads the same", async () => {
  const csv = Buffer.from("Ref.;Descripción;Precio;Año\nC1;Tractor de prueba;\"450,000\";2020\n", "utf8");
  const imported = await readBack(csv, "ofertas.csv");
  assert.deepEqual(imported.rows[0].offer && [imported.rows[0].offer.description, imported.rows[0].offer.price, imported.rows[0].offer.year], ["Tractor de prueba", 450_000, "2020"]);
});

test("appended after the market's, a taken or empty reference is numbered on; replaced, the file's stay", () => {
  const current = { offers: [{ ref: "C1" }, { ref: "C2" }], characteristics: [{ label: "Motor", values: ["Diésel", "Gasolina"] }] };
  const appended = withImportedOffers(current, [{ ref: "C1" }, { ref: "" }, { ref: "Propia" }], "append");
  assert.deepEqual(appended.offers.map((offer) => offer.ref), ["C1", "C2", "C3", "C4", "Propia"]);
  assert.deepEqual(appended.characteristics, [{ label: "Motor", values: ["Diésel", "Gasolina", "", "", ""] }]);
  const replaced = withImportedOffers(current, [{ ref: "C7" }, { ref: "" }], "replace");
  assert.deepEqual(replaced.offers.map((offer) => offer.ref), ["C7", "C1"]);
  assert.deepEqual(replaced.characteristics, [{ label: "Motor", values: ["", ""] }]);
});
