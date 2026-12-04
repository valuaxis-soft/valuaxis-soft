/**
 * The lines under a signature (videos 9.6 and 9.7, 3 Dec 2026): the cédula
 * with its colon and the name the appraiser gives it, his own data, his
 * order and his bold lines, each signature as wide as its longest line. A
 * dictamen concluded before print rule 5 prints as it did. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SignatureLines } from "../src/features/valuations/components/caratula-preview-modules";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { SignaturesEditor } from "../src/features/valuations/components/editor/signatures-editor";
import { createInitialSections } from "../src/features/valuations/sections";
import { signerEntries, withSignerValues } from "../src/features/valuations/services/document-signers";
import {
  parseSignatures,
  printedSignatureLines,
  resolveSignatures,
  type ValuationSignature,
} from "../src/features/valuations/services/valuation-signatures";

const signer: ValuationSignature = {
  name: "M. en Val. Ing. Persona Inventada",
  cedula: "11223344",
  role: "Perito valuador",
  specialty: "Maestría en Valuación Inmobiliaria, Industrial y de Bienes Nacionales",
  id: "f1",
};

test("the cédula prints with its colon, and with the name the appraiser gives it (video 9.7, 03:30 and 05:03)", () => {
  assert.equal(printedSignatureLines(signer).find((line) => line.key === "cedula")?.text, "Cédula profesional: 11223344");
  const federal = printedSignatureLines({ ...signer, cedulaLabel: "Cédula federal" });
  assert.equal(federal.find((line) => line.key === "cedula")?.text, "Cédula federal: 11223344");
  assert.equal(printedSignatureLines({ ...signer, cedula: "", cedulaLabel: "Cédula estatal" }).find((line) => line.key === "cedula")?.text, "Cédula estatal pendiente");
  // «Vincular con…» lists his cédula by that name too.
  assert.ok(signerEntries([{ ...signer, cedulaLabel: "Cédula federal" }]).some((entry) => entry.label === "Cédula federal" && entry.value === "11223344"));
});

test("his own data, his order and his bold lines print; the name stays first and an empty cargo prints nothing (video 9.6, 22:19–23:29)", () => {
  const own: ValuationSignature = {
    ...signer,
    role: "",
    extras: [{ id: "d1", label: "Registro INDAABIN", value: "R-0099" }, { id: "d2", label: "Vacío", value: "" }],
    lines: ["specialty", "cedula", "extra:d1"],
    bold: ["specialty", "extra:d1"],
  };
  const lines = printedSignatureLines(own);
  assert.deepEqual(lines.map((line) => line.key), ["name", "specialty", "cedula", "extra:d1"]);
  assert.equal(lines[3].text, "Registro INDAABIN: R-0099");
  assert.deepEqual(lines.filter((line) => line.bold).map((line) => line.key), ["specialty", "extra:d1"]);
  // Absent: only the name in bold, in the usual order.
  assert.deepEqual(printedSignatureLines(signer).map((line) => [line.key, line.bold]), [["name", true], ["cedula", false], ["specialty", false], ["role", false]]);
});

test("what a client sends is validated and kept: unknown lines and bad ids go, limits are errors", () => {
  const parsed = parseSignatures([{
    ...signer,
    cedulaLabel: "  Cédula federal ",
    extras: [{ id: "d1", label: " Registro ", value: " 1 " }, { id: "no válido", label: "x", value: "y" }],
    lines: ["role", "role", "extra:d1", "extra:d9", "nada"],
    bold: [],
  }]);
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.value[0], {
    name: signer.name, cedula: signer.cedula, role: signer.role, specialty: signer.specialty, id: "f1",
    cedulaLabel: "Cédula federal",
    extras: [{ id: "d1", label: "Registro", value: "1" }],
    lines: ["role", "extra:d1"],
    bold: [],
  });
  // A signature saved before reads exactly as it was.
  assert.deepEqual(resolveSignatures([{ name: "A", cedula: "1", role: "" }], {}), [{ name: "A", cedula: "1", role: "" }]);
  const tooMany = parseSignatures([{ ...signer, extras: [1, 2, 3, 4, 5].map((n) => ({ id: `d${n}`, label: "a", value: "b" })) }]);
  assert.equal(tooMany.ok, false);
  const longLabel = parseSignatures([{ ...signer, cedulaLabel: "x".repeat(61) }]);
  assert.equal(longLabel.ok, false);
});

const html = (version: number, signatures: ValuationSignature[]) =>
  renderToStaticMarkup(<PrintVersionProvider version={version}><SignatureLines signatures={signatures} /></PrintVersionProvider>);

test("print rule 5: each signature as wide as its longest line, so the specialty reads «de lado a lado»; a concluded one before prints as it did", () => {
  const current = html(5, [{ ...signer, bold: ["name", "role"] }]);
  assert.match(current, /class="[^"]*w-max max-w-full[^"]*"/);
  assert.doesNotMatch(current, /w-\[30%\]/);
  assert.match(current, />Cédula profesional: 11223344</);
  assert.match(current, /data-signature-line="role"[^>]*>Perito valuador/);
  assert.match(current, /font-bold[^"]*" data-signature-line="role"|data-signature-line="role" data-signature-bold/);

  const before = html(4, [{ ...signer, cedulaLabel: "Cédula federal", lines: ["role"], bold: [] }]);
  assert.match(before, /w-\[30%\] min-w-\[150px\]/);
  assert.match(before, />Cédula profesional 11223344</);
  assert.doesNotMatch(before, /Cédula federal/);
  assert.match(before, /font-bold text-slate-700" data-signature-name="true">M\. en Val\./);
});

test("the Firmas editor names the cédula, adds data and offers order and bold per line", () => {
  const markup = renderToStaticMarkup(
    <SignaturesEditor description="" idPrefix="f" readOnly={false} onChange={() => undefined}
      signatures={[{ ...signer, cedulaLabel: "Cédula catastral", extras: [{ id: "d1", label: "Registro", value: "R-1" }] }]} />,
  );
  assert.match(markup, /Nombre de la cédula/);
  assert.match(markup, /value="Cédula catastral"/);
  assert.match(markup, /Agregar dato/);
  assert.match(markup, /data-signature-line-row="extra:d1"/);
  assert.match(markup, /aria-label="Negritas en Cédula de la firma 1"/);
  assert.match(markup, /aria-label="Subir Especialidad de la firma 1"/);
});

test("the template's «Perito valuador» of Datos follows who signs first (video 9.6, 21:12)", () => {
  const datos = createInitialSections().find((section) => section.id === "datos")!;
  const perito = datos.blocks.flatMap((block) => block.concepts).find((concept) => concept.label === "Perito valuador")!;
  assert.equal(perito.calculationKey, "signer:f1:name");
  assert.equal(perito.value, "");
  const filled = withSignerValues(datos, [signer]);
  assert.equal(filled.blocks.flatMap((block) => block.concepts).find((concept) => concept.id === perito.id)?.value, signer.name);
});
