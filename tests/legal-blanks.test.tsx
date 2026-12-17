/**
 * Álvaro, 4 Dec 2026 (A8): the legal texts on screen go justified, and the
 * blanks of the lawyer's documents get the provider's address and website.
 * Only the blanks change; what is still missing stays as «______». The
 * provider's data lives outside the repository: these are invented.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { LegalText } from "../src/features/legal/components/legal-text";
import { fillLegalBlanks, legalBlanks, parseLegalBlankValues } from "../src/features/legal/legal-blanks";
import { LEGAL_BLANK, LEGAL_DOCUMENT_KEYS } from "../src/features/legal/legal-documents";

const raw = (key: string) => readFileSync(`docs/legal/v1/${key}.md`, "utf8");
const PROVIDER = parseLegalBlankValues(JSON.stringify({
  domicilio: "Calle Inventada número 1, Colonia Centro, código postal 00000, Ciudad de Prueba, Jalisco",
  sitio: "ejemplo.com",
  correoAtencion: null,
  telefono: "",
}));

test("every blank of the seven documents is told apart by the words before it", () => {
  const fields = Object.fromEntries(LEGAL_DOCUMENT_KEYS.map((key) => [key, legalBlanks(raw(key)).map((blank) => blank.field)]));
  assert.deepEqual(fields, {
    terminos: ["domicilio", "correoAtencion", "telefono", "sitio"],
    licencia: [],
    "privacidad-integral": ["domicilio", "correoPrivacidad", "sitio"],
    "privacidad-simplificado": ["domicilio", "correoPrivacidad", "sitio"],
    "politicas-comerciales": ["banco", "clabe", "titular", "plazoAbono"],
    "anexo-ia": [],
    "informacion-disociada": ["domicilio", "correoAtencion", "telefono", "sitio"],
  });
});

test("the latest version came with every blank filled, except the source of «Bravo Armejo» that legal:fill does not know", () => {
  for (const key of LEGAL_DOCUMENT_KEYS) {
    const blanks = legalBlanks(readFileSync(`docs/legal/${key}.md`, "utf8"));
    if (key !== "terminos") assert.deepEqual(blanks, [], key);
    else assert.deepEqual(blanks.map((blank) => blank.field), [null], key);
  }
  for (const key of ["terminos", "licencia", "anexo-ia"]) {
    assert.deepEqual(legalBlanks(readFileSync(`docs/legal/v2/${key}.md`, "utf8")), [], key);
  }
});

test("the address and the website fill their blanks and nothing else of the lawyer's text changes", () => {
  for (const key of LEGAL_DOCUMENT_KEYS) {
    const text = raw(key);
    const fill = fillLegalBlanks(text, PROVIDER);
    assert.deepEqual(fill.unknown, [], key);
    // Putting the blanks back gives the lawyer's text, character by character.
    let restored = fill.text;
    for (const value of [PROVIDER.domicilio!, PROVIDER.sitio!]) restored = restored.split(value).join(LEGAL_BLANK);
    assert.equal(restored, text, key);
  }
  const terms = fillLegalBlanks(raw("terminos"), PROVIDER);
  assert.match(terms.text, /1\. Domicilio: Calle Inventada número 1, Colonia Centro, código postal 00000, Ciudad de Prueba, Jalisco\.\n/);
  assert.match(terms.text, /4\. Sitio web: ejemplo\.com\.\n/);
  assert.deepEqual(terms.missing, ["correoAtencion", "telefono"]);
  const integral = fillLegalBlanks(raw("privacidad-integral"), PROVIDER);
  assert.match(integral.text, /con este aviso: Calle Inventada número 1, Colonia Centro, código postal 00000, Ciudad de Prueba, Jalisco\. Medios de contacto/);
  assert.match(integral.text, /el sitio web de la Plataforma, ejemplo\.com, donde se publica este aviso/);
  // Still a draft: the email is missing, so legal:publish keeps refusing it.
  assert.ok(integral.text.includes(LEGAL_BLANK));
  assert.deepEqual(fillLegalBlanks(raw("politicas-comerciales"), PROVIDER).missing, ["banco", "clabe", "titular", "plazoAbono"]);
});

test("with every datum the documents have no blank left; a bad value is refused", () => {
  const all = {
    ...PROVIDER,
    correoAtencion: "atencion@ejemplo.com", correoPrivacidad: "privacidad@ejemplo.com", telefono: "33 0000 0000",
    banco: "Banco de prueba", clabe: "000000000000000000", titular: "Persona de prueba", plazoAbono: "dos días hábiles",
  };
  for (const key of LEGAL_DOCUMENT_KEYS) {
    const fill = fillLegalBlanks(raw(key), all);
    assert.ok(!fill.text.includes(LEGAL_BLANK), key);
    assert.deepEqual(fill.missing, [], key);
  }
  assert.throws(() => fillLegalBlanks(raw("politicas-comerciales"), { clabe: "1234" }), /18 dígitos/);
  assert.throws(() => fillLegalBlanks(raw("terminos"), { correoAtencion: "sin arroba" }), /no es un correo/);
  assert.throws(() => fillLegalBlanks(raw("terminos"), { domicilio: "Calle ______" }), /sin «_»/);
  // The data file only takes the known data, as text; null or "" keeps the blank.
  assert.deepEqual(parseLegalBlankValues('{"sitio":"ejemplo.com","banco":null}'), { sitio: "ejemplo.com" });
  assert.throws(() => parseLegalBlankValues('{"domicilo":"x"}'), /Dato desconocido: «domicilo»/);
  assert.throws(() => parseLegalBlankValues('{"clabe":123}'), /va como texto/);
});

test("the legal text on screen is justified; headings and tables keep the left edge", () => {
  const html = renderToStaticMarkup(<LegalText text={"# TÍTULO\n\n## 1. SECCIÓN\n\nUn párrafo.\n\n1. Un punto.\n\n| A | B |\n|---|---|\n| x | y |"} />);
  assert.match(html, /<div data-legal-text="" class="[^"]*\btext-justify\b/);
  assert.doesNotMatch(html, /hyphens-auto/);
  assert.match(html, /<h2 class="text-left /);
  assert.match(html, /<h3 class="text-left /);
  assert.match(html, /<table class="[^"]*\btext-left\b/);
});
