/**
 * Video 10.1 (7 Dec 2026): every datum of the firm the page header prints is
 * listed in «Encabezado del documento», each with «Imprimir»; a datum emptied
 * there stays empty (it refilled with the firm's at once) and prints nothing;
 * «Usar … del despacho» brings the firm's back; a valuation of before prints
 * as it always did. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { DocumentPreviewHeader } from "../src/features/valuations/components/document-preview-header";
import { CaratulaHeaderSettings } from "../src/features/valuations/components/editor/caratula-editor";
import { blockMetadataFromContent, hydrateBlockMetadata } from "../src/features/valuations/metadata";
import type { CaratulaFormData, Letterhead, ValuationMeta } from "../src/features/valuations/model";
import {
  COMPANY_HEADER_BLOCK_ID,
  ensureCompanyHeaderFields,
  readCompanyHeaderFields,
  updateCompanyHeaderFields,
  withoutFirmHeaderData,
} from "../src/features/valuations/services/caratula-company-header";
import {
  followFirmHeaderDatum,
  headerDatum,
  normalizeHeaderData,
  printedHeaderDatum,
  showHeaderDatum,
  writeHeaderDatum,
} from "../src/features/valuations/services/document-header-data";
import { issuedLetterheadOf, letterheadOfValuation, withIssuedLetterhead } from "../src/features/valuations/services/issued-letterhead";
import { createInitialSections } from "../src/features/valuations/sections";

const firm: Letterhead = {
  name: "Equipo Inventado",
  legalName: "Despacho Inventado S.C.",
  rfc: "XAXX010101000",
  address: "Calle Inventada 10, Ciudad Ficticia",
  phone: "3300000000",
  email: "contacto@despacho-inventado.test",
  logoUrl: null,
};

const caratula = {
  folio: "INV-0001", numeroAvaluo: "INV-0001", tituloInmueble: "Casa de prueba", fechaAvaluo: "2026-12-07", mesesVigencia: 6, fechaVigencia: "",
  telefonoEmpresa: "", correoEmpresa: "", direccionEmpresa: "", camposEncabezado: [], firmas: [], valorTotal: "", valorConLetra: "",
  solicitante: "", propietario: "", objeto: "", proposito: "",
} as CaratulaFormData;
const meta = { folio: "INV-0001", client: "", postalCode: "", location: "", valuationKind: "venta", propertyKind: "casa_habitacion" } as ValuationMeta;
const noop = () => undefined;

/** The carátula after a patch, as the editor merges it. */
const apply = (current: CaratulaFormData, patch: Partial<CaratulaFormData>) => ({ ...current, ...patch });

const header = (data: CaratulaFormData, letterhead: Letterhead = firm) =>
  renderToStaticMarkup(<DocumentPreviewHeader caratula={data} letterhead={letterhead} />);

test("a valuation of before prints its header as always: the firm's data, its own over them, «pendiente» where the firm has none", () => {
  const html = header(caratula);
  for (const text of ["Despacho Inventado S.C.", "RFC XAXX010101000", "Calle Inventada 10, Ciudad Ficticia", "3300000000", "contacto@despacho-inventado.test"]) assert.match(html, new RegExp(text.replace(".", "\\.")));
  assert.match(header(apply(caratula, { direccionEmpresa: "Otra calle 2" })), /Otra calle 2/);
  const bare = header(caratula, { name: "Equipo Inventado", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null });
  assert.match(bare, /Equipo Inventado/);
  assert.match(bare, /Dirección pendiente[\s\S]*Teléfono pendiente[\s\S]*Correo pendiente/);
  assert.doesNotMatch(bare, /RFC/, "without an RFC, nothing");
});

test("every datum can be hidden in this valuation: it prints no line", () => {
  let data = caratula;
  for (const key of ["nombre", "rfc", "direccion", "telefono", "correo"] as const) data = apply(data, showHeaderDatum(data, key, false));
  const html = header(data);
  for (const text of ["Despacho Inventado", "RFC", "Calle Inventada", "3300000000", "contacto@", "pendiente"]) assert.doesNotMatch(html, new RegExp(text), text);
  // Shown again, it prints again.
  assert.match(header(apply(data, showHeaderDatum(data, "rfc", true))), /RFC XAXX010101000/);
});

test("a datum emptied here stays empty, prints nothing, and «Usar … del despacho» brings the firm's back", () => {
  const emptied = apply(caratula, writeHeaderDatum(caratula, "direccion", ""));
  const datum = headerDatum(emptied, firm, "direccion");
  assert.deepEqual({ value: datum.value, source: datum.source }, { value: "", source: "own" }, "it does not refill with the firm's");
  assert.equal(printedHeaderDatum(emptied, firm, "direccion", "Dirección pendiente"), null);
  assert.doesNotMatch(header(emptied), /Calle Inventada|Dirección pendiente/);
  // Typed again, letter by letter, from empty.
  let typing = emptied;
  for (const value of ["C", "Ca", "Calle Nueva 5"]) typing = apply(typing, writeHeaderDatum(typing, "direccion", value));
  assert.equal(headerDatum(typing, firm, "direccion").value, "Calle Nueva 5");
  // Once marked, a keystroke is the text alone: one step of «Deshacer» for the field.
  assert.deepEqual(writeHeaderDatum(typing, "direccion", "Calle Nueva 5 "), { direccionEmpresa: "Calle Nueva 5 " });
  const back = apply(typing, followFirmHeaderDatum(typing, "direccion"));
  assert.deepEqual({ value: headerDatum(back, firm, "direccion").value, source: headerDatum(back, firm, "direccion").source }, { value: firm.address, source: "firm" });
  // The phone and the email behave alike; the name and the RFC are written here too.
  const phone = apply(caratula, writeHeaderDatum(caratula, "telefono", ""));
  assert.equal(headerDatum(phone, firm, "telefono").value, "");
  const rfc = apply(caratula, writeHeaderDatum(caratula, "rfc", "ABC123"));
  assert.match(header(rfc), /RFC ABC123/);
  assert.match(header(apply(rfc, writeHeaderDatum(rfc, "rfc", ""))), /^(?![\s\S]*RFC)/);
});

test("«Encabezado del documento» lists the name and the RFC with the rest, each with «Imprimir», and an emptied field shows empty", () => {
  const settings = (data: CaratulaFormData) => renderToStaticMarkup(
    <CaratulaHeaderSettings caratula={data} letterhead={firm} meta={meta} onUpdate={noop} readOnly={false} headerImage={null} headerImageUploading={false} />,
  );
  const html = settings(caratula);
  for (const label of ["Nombre o razón social", "RFC", "Dirección del encabezado", "Teléfono", "Correo"]) assert.match(html, new RegExp(`>${label}</label>`), label);
  for (const noun of ["el nombre", "el RFC", "la dirección", "el teléfono", "el correo"]) assert.match(html, new RegExp(`aria-label="Imprimir ${noun}"`), noun);
  assert.match(html, /value="XAXX010101000"/);
  assert.match(html, /value="Calle Inventada 10, Ciudad Ficticia"/);

  const emptied = settings(apply(caratula, writeHeaderDatum(caratula, "direccion", "")));
  assert.match(emptied, /data-header-datum="direccion" data-header-datum-source="own"[\s\S]*?value=""/);
  assert.match(emptied, /Vacía: no se imprime en el encabezado\.[\s\S]*?Usar la del despacho/);
  const hidden = settings(apply(caratula, showHeaderDatum(caratula, "rfc", false)));
  assert.match(hidden, /No se imprime en este avalúo\./);
});

test("the settings travel with the header block: saved, read back and normalized", () => {
  const settings = { hidden: ["rfc" as const], own: ["direccion" as const], nombre: "Nombre propio" };
  const sections = updateCompanyHeaderFields(ensureCompanyHeaderFields(createInitialSections()), { direccionEmpresa: "", datosEncabezado: settings });
  assert.deepEqual(readCompanyHeaderFields(sections).datosEncabezado, settings);
  const block = sections.find((section) => section.id === "caratula")!.blocks.find((item) => item.id === COMPANY_HEADER_BLOCK_ID)!;
  const stored = blockMetadataFromContent(block);
  assert.deepEqual(hydrateBlockMetadata({ kind: "block", payload: stored }).headerData, settings);
  assert.deepEqual(normalizeHeaderData({ hidden: ["rfc", "rfc", "otro"], own: [], nombre: "" }), { hidden: ["rfc"] });
  assert.equal(normalizeHeaderData(null), undefined);

  // A template keeps only what is hidden; the firm's data written here are not carried.
  const template = withoutFirmHeaderData(updateCompanyHeaderFields(sections, { direccionEmpresa: "Dirección vieja", correoEmpresa: "viejo@x.test" }));
  const read = readCompanyHeaderFields(template);
  assert.deepEqual([read.direccionEmpresa, read.correoEmpresa, read.datosEncabezado], ["", "", { hidden: ["rfc"] }]);
});

test("a concluded valuation prints the firm's data it was issued with; the logo stays the firm's", () => {
  const config = withIssuedLetterhead({ dictamenPrintVersion: 6, decimals: 2 }, firm);
  assert.equal((config as { decimals: number }).decimals, 2, "the rest of the configuration stays");
  assert.equal(issuedLetterheadOf(config, false), undefined, "a draft follows the firm's of today");
  const issued = issuedLetterheadOf(config, true);
  const today = { ...firm, address: "Dirección nueva", logoUrl: "/logo?v=2" };
  assert.deepEqual(letterheadOfValuation(today, { issuedLetterhead: issued }), { ...firm, logoUrl: "/logo?v=2" });
  assert.deepEqual(letterheadOfValuation(today, {}), today, "concluded before the stamp: the firm's of today");
});
