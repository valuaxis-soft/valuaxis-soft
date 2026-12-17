/**
 * «Importar Excel» and «Exportar Excel» of the machinery market (16 Dec
 * 2026), against the local database, through the routes: the export of a
 * valuation, edited and uploaded again, comes back with its rows and their
 * errors; the offers ready save through the capture's own save; the template
 * downloads; another firm's valuation, a real estate one, a concluded one and
 * a user who only views are refused. Every datum is invented.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import ExcelJS from "exceljs";
import { GET as exportOffers } from "../../src/app/api/avaluos/[id]/maquinaria/exportar/route";
import { GET as getTemplate, POST as previewImport } from "../../src/app/api/avaluos/[id]/maquinaria/importar/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import type { MachineryOfferImport } from "../../src/features/valuations/calculation/machinery-offer-import";
import { withImportedOffers } from "../../src/features/valuations/calculation/machinery-offer-import";
import { machineryInputSchema } from "../../src/features/valuations/calculation/machinery-schemas";
import { getMachineryCalculation, saveMachineryCalculation } from "../../src/features/valuations/calculation/machinery.service";
import { MACHINERY_PROPERTY_TYPE, emptyOffer } from "../../src/features/valuations/calculation/machinery-types";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { createValuationFixture, prisma, TestCookieJar, withCookies } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;
const BASE = "http://localhost/api/avaluos";

async function signIn(fixture: Fixture, roleKey: string) {
  const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: roleKey } });
  await prisma.miembroOrganizacion.create({
    data: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: role.IdRol, DFechaModificacion: new Date() },
  });
  const token = createSecureToken();
  await prisma.sesion.create({
    data: {
      IdUsuario: fixture.user.id,
      IdOrganizacion: fixture.organizationId,
      STokenHash: hashToken(token),
      DFechaExpiracion: new Date(Date.now() + 60 * 60 * 1000),
      DFechaUltimaActividad: new Date(),
    },
  });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return jar;
}

async function machineryFixture() {
  const fixture = await createValuationFixture();
  const type = await prisma.tipoInmueble.findUniqueOrThrow({ where: { SClave: MACHINERY_PROPERTY_TYPE } });
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { IdTipoInmueble: type.IdTipoInmueble } });
  const market = {
    ...workbookMarket,
    offers: [
      { ...emptyOffer(0), ref: "C1", description: "Retroexcavadora de prueba", brand: "Marca Uno", model: "RX-1", year: "2019", price: 1_000_000, phone: "33 0000 0001", age: 5 },
      { ...emptyOffer(1), ref: "C2", description: "Retroexcavadora usada", brand: "Marca Dos", model: "RX-2", year: "2018", price: 900_000, age: 6 },
    ],
    characteristics: [],
  };
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: workbookCost, market }));
  return fixture;
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function upload(jar: TestCookieJar, id: string, buffer: Buffer, name = "ofertas.xlsx") {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(buffer)], name));
  const request = new Request(`${BASE}/${id}/maquinaria/importar`, { method: "POST", body: form, headers: { "x-real-ip": "203.0.113.41", "user-agent": "Pruebas" } });
  const response = await withCookies(jar, () => previewImport(request, params(id)));
  return { status: response.status, body: (await response.json()) as { data?: { preview: MachineryOfferImport }; error?: string } };
}

async function exported(jar: TestCookieJar, id: string) {
  const response = await withCookies(jar, () => exportOffers(new Request(`${BASE}/${id}/maquinaria/exportar`), params(id)));
  assert.equal(response.status, 200);
  return Buffer.from(await response.arrayBuffer());
}

test("an exported market, edited in Excel, imports back with each row's errors, and the offers ready save", async () => {
  const fixture = await machineryFixture();
  const jar = await signIn(fixture, "ADMINISTRADOR");

  // The appraiser edits the exported file: a price, a new offer and a row with errors.
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await exported(jar, fixture.publicId)) as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  const headers = (sheet.getRow(2).values as unknown[]).slice(1) as string[];
  const column = (header: string) => headers.indexOf(header) + 1;
  sheet.getRow(3).getCell(column("Precio")).value = 1_050_000;
  sheet.addRow(headers.map((header) => ({ "Ref.": "C3", Descripción: "Retroexcavadora nueva", Marca: "Marca Tres", Año: 2022, Precio: 1_400_000, "F.E.E.S.": 0.03, Edad: 2 } as Record<string, unknown>)[header] ?? null));
  sheet.addRow(headers.map((header) => ({ "Ref.": "C4", Descripción: "Con errores", Precio: "sin precio", Calificación: 12 } as Record<string, unknown>)[header] ?? null));
  const edited = Buffer.from(await workbook.xlsx.writeBuffer());

  const { status, body } = await upload(jar, fixture.publicId, edited);
  assert.equal(status, 200);
  const preview = body.data!.preview;
  assert.deepEqual(preview.rows.map((row) => [row.row, row.offer?.ref ?? null]), [[3, "C1"], [4, "C2"], [5, "C3"], [6, null]]);
  assert.equal(preview.rows[0].offer?.price, 1_050_000);
  assert.equal(preview.rows[0].offer?.phone, "", "the advertiser's phone is never imported");
  assert.equal(preview.rows[2].offer?.fees, 0.03);
  assert.deepEqual(preview.rows[3].errors, ["«Precio»: \"sin precio\" no es un número.", "«Calificación»: La calificación de conservación va de 1 a 10."]);
  // Nothing was saved by the preview.
  assert.equal((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).market.offers.length, 2);

  // The panel puts the ready ones in place of its offers and saves the capture as always.
  const current = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  const ready = preview.rows.flatMap((row) => (row.offer ? [row.offer] : []));
  const replaced = { ...current.market, ...withImportedOffers(current.market, ready, "replace") };
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ market: replaced }));
  const saved = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(saved.market.offers.map((offer) => [offer.ref, offer.price]), [["C1", 1_050_000], ["C2", 900_000], ["C3", 1_400_000]]);

  // Appended, the references go on after the market's.
  const appended = { ...saved.market, ...withImportedOffers(saved.market, ready.slice(0, 1), "append") };
  assert.deepEqual(appended.offers.map((offer) => offer.ref), ["C1", "C2", "C3", "C4"]);
  assert.ok(machineryInputSchema.safeParse({ market: appended }).success);

  const template = await withCookies(jar, () => getTemplate(new Request(`${BASE}/${fixture.publicId}/maquinaria/importar`), params(fixture.publicId)));
  assert.equal(template.status, 200);
  assert.match(template.headers.get("content-disposition") ?? "", /Plantilla-ofertas-maquinaria\.xlsx/);
});

test("the import is refused for another firm's valuation, a real estate one, a concluded one and who only views", async () => {
  const fixture = await machineryFixture();
  const file = await exported(await signIn(fixture, "ADMINISTRADOR"), fixture.publicId);

  const other = await createValuationFixture();
  const otherJar = await signIn(other, "ADMINISTRADOR");
  assert.equal((await upload(otherJar, fixture.publicId, file)).status, 404);
  const realEstate = await upload(otherJar, other.publicId, file);
  assert.deepEqual([realEstate.status, realEstate.body.error], [400, "Este avalúo no es de maquinaria y equipo."]);

  const viewer = await createValuationFixture();
  assert.equal((await upload(await signIn(viewer, "CONSULTA"), viewer.publicId, file)).status, 403);

  const locked = await machineryFixture();
  await prisma.avaluo.update({ where: { UIdentificadorPublico: locked.publicId }, data: { BBloqueado: true, DFechaBloqueo: new Date() } });
  assert.equal((await upload(await signIn(locked, "ADMINISTRADOR"), locked.publicId, file)).status, 409);

  const open = await machineryFixture();
  const notExcel = await upload(await signIn(open, "ADMINISTRADOR"), open.publicId, Buffer.from("hola"), "ofertas.pdf");
  assert.deepEqual([notExcel.status, notExcel.body.error], [400, "Sube un archivo .xlsx o .csv."]);
});
