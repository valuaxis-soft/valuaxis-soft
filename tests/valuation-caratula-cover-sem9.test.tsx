/**
 * The carátula and its surroundings, videos 9.6 and 9.7 (3 Dec 2026): the
 * title of the property prints as written, the framing panel keeps the zoom
 * in its place, the header shows the firm's data where the valuation has
 * none, the unsaved firm data are noticed, captions and table titles take
 * bold, italics and underline, and «Lista de una columna» says when it
 * serves (in the browser: tests/e2e/caratula-cover-sem9.e2e.ts). Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { CaratulaCoverModule } from "../src/features/valuations/components/caratula-preview-modules";
import { ImageCaptionLine } from "../src/features/valuations/components/document-image";
import { headerDatum } from "../src/features/valuations/services/document-header-data";
import { ImageFramingControl, framingNote } from "../src/features/valuations/components/editor/image-framing-control";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { firmFormChanged } from "../src/features/firm/components/firm-settings-form";
import type { FirmSettingsDto } from "../src/features/firm/firm.service";
import type { CaratulaFormData, ValuationMeta } from "../src/features/valuations/model";
import { coverImagePannableAxes, type CoverImageSize } from "../src/features/valuations/services/cover-image-focus";
import { TITLE_STYLE_KEY, cellStyleCss, tableCellStyle, toggleTitleMark } from "../src/features/valuations/services/table-cell-style";
import { ensureTableV2 } from "../src/features/valuations/services/table";
import { applyTextMark } from "../src/features/valuations/services/text-marks";
import "./support/ssr-portal-shim";

const caratula = { folio: "INV-0001", tituloInmueble: "Automóvil SUV, marca Ficticia, modelo 2021", fechaAvaluo: "2026-12-01", mesesVigencia: 6, fechaVigencia: "", telefonoEmpresa: "", correoEmpresa: "", direccionEmpresa: "", camposEncabezado: [], firmas: [], valorTotal: "", valorConLetra: "" } as unknown as CaratulaFormData;
const meta = { folio: "INV-0001", client: "", postalCode: "44100", location: "Calle Ficticia 123", valuationKind: "venta", propertyKind: "casa" } as unknown as ValuationMeta;

const cover = (version: number) => renderToStaticMarkup(
  <PrintVersionProvider version={version}>
    <CaratulaCoverModule caratula={caratula} meta={meta} principalImage={null} />
  </PrintVersionProvider>,
);

test("9.7.1: the title of the property prints as written; a carátula concluded before keeps its capitals", () => {
  const now = cover(5);
  const title = /<h1 class="([^"]*)"[^>]*data-cover-title[^>]*>([^<]*)</.exec(now);
  assert.ok(title);
  assert.doesNotMatch(title[1], /uppercase/);
  assert.equal(title[2], "Automóvil SUV, marca Ficticia, modelo 2021");
  assert.match(/<h1 class="([^"]*)"/.exec(cover(4))![1], /uppercase/);
});

test("9.7.2: the zoom comes before the sliders and the note keeps its room, so nothing above the zoom changes height", () => {
  const wide = 3;
  const panel = (size: CoverImageSize) => renderToStaticMarkup(
    <ImageFramingControl idPrefix="t" title="Encuadre" description="" focus={{ x: 50, y: 50 }} size={size} defaultSize={{ fit: "cover", scale: 100 }}
      imageUrl="/x.jpg" pannableFor={() => coverImagePannableAxes(wide, size)} readOnly={false} onFocusChange={() => undefined} onSizeChange={() => undefined} />,
  );
  for (const scale of [100, 105, 140]) {
    const html = panel({ fit: "cover", scale });
    const zoom = html.indexOf('id="t-tamano"');
    // Everything above the zoom is the same whatever the zoom: its place does not move under the pointer.
    const above = (markup: string) => markup.slice(0, markup.indexOf('for="t-tamano"'));
    assert.equal(above(html), above(panel({ fit: "cover", scale: 100 })));
    assert.ok(zoom < html.indexOf('id="t-horizontal"'), "the zoom comes before the sliders");
    assert.ok(html.indexOf("data-framing-note") > html.indexOf('id="t-vertical"'), "the note is under the sliders");
  }
  // The note says why a slider is off, and nothing when both move.
  assert.equal(framingNote({ x: true, y: true }, { fit: "cover", scale: 140 }), "");
  assert.match(framingNote({ x: true, y: false }, { fit: "cover", scale: 100 }), /solo se mueve en horizontal/);
  assert.match(framingNote({ x: false, y: true }, { fit: "cover", scale: 100 }), /solo se mueve en vertical/);
  assert.match(framingNote({ x: false, y: false }, { fit: "contain", scale: 100 }), /súbele el zoom/);
});

test("9.7.19: the header shows the firm's datum where the valuation has none, and its own when it has one", () => {
  const firm = { name: "Equipo", legalName: null, rfc: null, address: "Calle Inventada 10, Guadalajara", phone: null, email: null, logoUrl: null };
  const caratula = (direccionEmpresa: string) => ({ direccionEmpresa, telefonoEmpresa: "", correoEmpresa: "" });
  assert.deepEqual(
    { value: headerDatum(caratula(""), firm, "direccion").value, source: headerDatum(caratula(""), firm, "direccion").source },
    { value: "Calle Inventada 10, Guadalajara", source: "firm" },
  );
  assert.equal(headerDatum(caratula("  "), { ...firm, address: null }, "direccion").value, "");
  assert.deepEqual(
    { value: headerDatum(caratula("Otra dirección"), firm, "direccion").value, source: headerDatum(caratula("Otra dirección"), firm, "direccion").source },
    { value: "Otra dirección", source: "own" },
  );
});

test("9.7.4: the firm's form knows when it holds changes not saved", () => {
  const settings = { legalName: "Despacho Ficticio", rfc: null, address: "Calle 1", phone: null, email: null, signers: [], validityMonths: 6, folioPrefix: "FIC" } as unknown as FirmSettingsDto;
  const form = { legalName: "Despacho Ficticio", rfc: "", address: "Calle 1", phone: "", email: "", signers: [], validityMonths: "6", folioPrefix: "FIC" };
  assert.equal(firmFormChanged(form, settings), false);
  assert.equal(firmFormChanged({ ...form, legalName: "Ing. Nombre Ficticio" }, settings), true);
});

test("9.6.26: a caption prints the bold, italics and underline it was given; one concluded before prints its text", () => {
  const marked = applyTextMark("Vista lateral del vehículo", "bold", 0, 13).value;
  const line = (version: number) => renderToStaticMarkup(
    <PrintVersionProvider version={version}><ImageCaptionLine caption={{ id: "c", text: marked, position: "bottom", align: "center" }} /></PrintVersionProvider>,
  );
  assert.match(line(5), /<strong>Vista lateral<\/strong><\/span><span> del vehículo/);
  assert.doesNotMatch(line(5), /&lt;/);
  assert.equal(line(4).includes("<strong"), false);
  // Without marks, nothing changes.
  const plain = renderToStaticMarkup(<PrintVersionProvider version={5}><ImageCaptionLine caption={{ id: "c", text: " Fachada ", position: "bottom", align: "left" }} /></PrintVersionProvider>);
  assert.match(plain, />Fachada<\/figcaption>/);
});

test("9.6.26: N on a table's title takes its bold off first (it prints bold), K and S put theirs on, again takes them off", () => {
  const table = ensureTableV2({ id: "t", title: "Datos generales", columns: ["Concepto", "Dato"], rows: [["", ""]] });
  const noBold = toggleTitleMark(table, "bold");
  assert.deepEqual(cellStyleCss(tableCellStyle(noBold, TITLE_STYLE_KEY)), { fontWeight: 400 });
  assert.deepEqual(cellStyleCss(tableCellStyle(toggleTitleMark(noBold, "bold"), TITLE_STYLE_KEY)), {});
  const italic = toggleTitleMark(table, "italic");
  assert.equal(cellStyleCss(tableCellStyle(italic, TITLE_STYLE_KEY)).fontStyle, "italic");
  assert.deepEqual(cellStyleCss(tableCellStyle(toggleTitleMark(italic, "italic"), TITLE_STYLE_KEY)), {});
});
