/**
 * The legal documents (We Law; docs/LEGAL.md): docs/legal/v1 holds the drafts
 * of 15 Nov 2026 that migration 064 seeds, byte for byte; docs/legal holds the
 * lawyer's latest text of each document, the one `pnpm legal:publish` takes:
 * version 3 (17 Dec 2026) of the Terms, the License and the AI annex, whose
 * version 2 moved to docs/legal/v2, and version 2 (9 Dec 2026) of the rest. The form quotes the simplified notice literally;
 * the boxes load unticked; the log and the versions are never rewritten.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AUTH_SESSION_COOKIE } from "../src/features/auth/constants/auth.constants";
import { parseRegisterInput } from "../src/features/auth/validations/register.schema";
import { ConsentCheckboxes, EMPTY_CONSENT_BOXES, requiredBoxesTicked } from "../src/features/legal/components/consent-checkboxes";
import { LegalComingSoon } from "../src/features/legal/components/legal-document-view";
import { LegalText } from "../src/features/legal/components/legal-text";
import {
  FALLBACK_BOX_TEXTS,
  SCREEN_TEXTS_VERSION,
  TERMS_BOX_SEGMENTS,
  currentOptionalConsents,
  optionalConsentsPatchSchema,
  parseVersionIds,
  pendingAcceptances,
  sameVersions,
} from "../src/features/legal/consent-rules";
import { currentVersionOf, type LegalVersion } from "../src/features/legal/legal-document.repository";
import {
  ACCEPTANCE_DOCUMENTS,
  LEGAL_DOCUMENT_KEYS,
  PRIVACY_DOCUMENTS,
  TERMS_DOCUMENTS,
  canShowDraftPublicly,
  hasLegalBlanks,
  parseLegalSource,
  splitSimplifiedNotice,
} from "../src/features/legal/legal-documents";
import { LEGAL_FOOTER_LINKS } from "../src/features/legal/legal-links";
import { parseLegalInline, parseLegalMarkdown } from "../src/features/legal/legal-markdown";
import { legalTextHash } from "../src/features/legal/legal-text-hash";
import { BROWSER_STORAGE_INVENTORY, COOKIE_INVENTORY, arcoEmailFrom } from "../src/features/legal/privacy-facts";
import { BRAVO_ARMEJO_TABLE_SOURCE, THIRD_PARTY_NOTICES } from "../src/features/legal/third-party-notices";
import ThirdPartyNoticesPage from "../src/app/legal/avisos-de-terceros/page";

const MIGRATION = "prisma/migrations/20261125000000_064_documentos_legales/migration.sql";
/** Version 1, the drafts migration 064 seeds. */
const source = (key: string) => parseLegalSource(readFileSync(`docs/legal/v1/${key}.md`, "utf8"));
/** The documents We Law rewrote in version 3; the rest are still at version 2. */
const VERSION_3 = ["terminos", "licencia", "anexo-ia"] as const;
const isVersion3 = (key: string) => (VERSION_3 as readonly string[]).includes(key);
/** The latest text of each document, the one to publish. */
const latest = (key: string) => parseLegalSource(readFileSync(`docs/legal/${key}.md`, "utf8"));
/** Version 2 (We Law, 9 Dec 2026): kept in docs/legal/v2 once a newer version replaced it. */
const versionTwo = (key: string) => parseLegalSource(readFileSync(isVersion3(key) ? `docs/legal/v2/${key}.md` : `docs/legal/${key}.md`, "utf8"));

test("every document has its markdown source, and only the publishable ones (no research, no matrix)", () => {
  const expected = [...LEGAL_DOCUMENT_KEYS].map((key) => `${key}.md`).sort();
  assert.deepEqual(readdirSync("docs/legal").sort(), [...expected, "v1", "v2"].sort());
  assert.deepEqual(readdirSync("docs/legal/v1").sort(), expected);
  assert.deepEqual(readdirSync("docs/legal/v2").sort(), VERSION_3.map((key) => `${key}.md`).sort());
  for (const key of LEGAL_DOCUMENT_KEYS) {
    const parsed = source(key);
    assert.equal(parsed.document, key);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.date, "2026-11-15");
    // The PDF's running header, footer and page numbers were removed.
    assert.doesNotMatch(parsed.body, /welaw\.com\.mx|Página \d+ de \d+|Elaborado por We Law/);
  }
});

test("version 2 (We Law, 9 Dec 2026): every document, dated, with no blanks and without the PDF's headers", () => {
  for (const key of LEGAL_DOCUMENT_KEYS) {
    const parsed = versionTwo(key);
    assert.equal(parsed.document, key);
    assert.equal(parsed.version, 2, key);
    assert.equal(parsed.date, "2026-12-09", key);
    assert.equal(parsed.title, source(key).title, key);
    assert.equal(hasLegalBlanks(parsed.body), false, `${key} still has «______»`);
    assert.doesNotMatch(parsed.body, /welaw\.com\.mx|Página \d+ de \d+|Elaborado por We Law|9 de diciembre de 2026/, key);
    assert.match(parsed.body, /^# .+ Valuaxis Soft\n/, key);
    assert.notEqual(parsed.body, source(key).body, `${key}: version 2 is a new text`);
  }
  // We Law's correction of 12 Dec 2026: the SMS provider is from the United States.
  for (const key of ["licencia", "privacidad-integral", "privacidad-simplificado"]) {
    assert.match(versionTwo(key).body, /proveedor estadounidense de mensajería SMS/i, key);
  }
  for (const key of LEGAL_DOCUMENT_KEYS) assert.doesNotMatch(versionTwo(key).body, /mexicano de mensajería/, key);
  assert.match(versionTwo("privacidad-integral").body, /^\| Proveedor estadounidense de mensajería SMS \|.*\| Fuera de México \|$/m);
});

test("version 3 (We Law, dated the day it reached the platform): the Terms, the License and the AI annex, and nothing else", () => {
  for (const key of LEGAL_DOCUMENT_KEYS) {
    const parsed = latest(key);
    assert.equal(parsed.document, key);
    assert.equal(parsed.title, source(key).title, key);
    assert.doesNotMatch(parsed.body, /welaw\.com\.mx|Página \d+ de \d+|Elaborado por We Law|de diciembre de 2026|DATO PENDIENTE/, key);
    if (!isVersion3(key)) {
      assert.equal(parsed.version, 2, `${key} did not change in version 3`);
      continue;
    }
    assert.equal(parsed.version, 3, key);
    assert.equal(parsed.date, "2026-12-17", key);
    assert.notEqual(parsed.body, versionTwo(key).body, `${key}: version 3 is a new text`);
    assert.match(parsed.body, /tablas? de referencia editables?/, key);
  }
  // We Law's correction of 12 Dec 2026 still stands, although the new PDF says «mexicano».
  assert.match(latest("licencia").body, /el proveedor estadounidense de mensajería SMS/);
  assert.match(latest("licencia").body, /cuyas fuentes se citan en la página «Avisos de terceros»/);
  assert.match(latest("terminos").body, /El encabezado del Reporte lleva la fecha en que se genera\./);
  // The source of «Bravo Armejo» is still to come from the client: its only blank keeps the Terms from being published.
  assert.equal(latest("terminos").body.split("______").length - 1, 1);
  assert.match(latest("terminos").body, /tasas de capitalización «Bravo Armejo» \(______\), de uso común en valuación/);
  for (const key of LEGAL_DOCUMENT_KEYS.filter((key) => key !== "terminos")) assert.equal(hasLegalBlanks(latest(key).body), false, key);
});

test("version 2 keeps what the platform reads from it: the four boxes, the ARCO email, the tables", () => {
  const split = splitSimplifiedNotice(latest("privacidad-simplificado").body);
  assert.ok(split);
  assert.deepEqual(split.boxes, FALLBACK_BOX_TEXTS);
  assert.match(split.partOne, /^# Parte I\. Aviso de privacidad simplificado/);
  assert.doesNotMatch(split.partOne, /PARTE II/);
  assert.equal(arcoEmailFrom(latest("privacidad-integral").body), "contacto@valuaxissoft.com");
  const tables = (key: string) => parseLegalMarkdown(latest(key).body).filter((block) => block.type === "table");
  assert.deepEqual(tables("privacidad-integral").map((table) => table.type === "table" && table.head.length), [3, 3, 4]);
  assert.deepEqual(tables("terminos").map((table) => table.type === "table" && table.rows.length), [6]);
  assert.deepEqual(tables("politicas-comerciales").map((table) => table.type === "table" && table.rows.length), [4]);
});

test("migration 064 seeds each draft with exactly the text of docs/legal and its SHA-256", () => {
  const sql = readFileSync(MIGRATION, "utf8");
  for (const key of LEGAL_DOCUMENT_KEYS) {
    const { body } = source(key);
    const pattern = new RegExp(`SELECT '${key}', 1, '[^']+', DATE '2026-11-15', \\$legal\\$([\\s\\S]*?)\\$legal\\$, '([0-9a-f]{64})', false, (true|false)`);
    const match = pattern.exec(sql);
    assert.ok(match, `seed of ${key}`);
    assert.equal(match[1], body, `${key}: the seeded text is the source`);
    assert.equal(match[2], legalTextHash(body));
    assert.equal(match[2], createHash("sha256").update(body, "utf8").digest("hex"));
    // Only the dissociated-information policy is not accepted (matrix, section 0).
    assert.equal(match[3], key === "informacion-disociada" ? "false" : "true", key);
  }
  // Only additive statements: new tables, indexes and columns, and new rows.
  assert.doesNotMatch(sql.replace(/\$legal\$[\s\S]*?\$legal\$/g, ""), /\b(DROP|ALTER COLUMN|ALTER TYPE|UPDATE|DELETE|TRUNCATE)\b/);
});

test("the drafts still have the owner's blanks, and they render marked", () => {
  const blanks = Object.fromEntries(LEGAL_DOCUMENT_KEYS.map((key) => [key, source(key).body.split("______").length - 1]));
  assert.deepEqual(blanks, {
    terminos: 4,
    licencia: 0,
    "privacidad-integral": 3,
    "privacidad-simplificado": 3,
    "politicas-comerciales": 4,
    "anexo-ia": 0,
    "informacion-disociada": 4,
  });
  assert.equal(hasLegalBlanks(source("terminos").body), true);
  assert.equal(hasLegalBlanks(source("licencia").body), false);
  const html = renderToStaticMarkup(<LegalText text={"1. Domicilio: ______."} />);
  assert.match(html, /<mark data-legal-blank=""[^>]*>______<\/mark>/);
});

test("the form quotes Part I and the four boxes of the simplified notice literally", () => {
  const split = splitSimplifiedNotice(source("privacidad-simplificado").body);
  assert.ok(split);
  assert.match(split.boxes[1], /^He leído el aviso de privacidad simplificado y el aviso de privacidad integral de /);
  assert.match(split.partOne, /^# Parte I\. Aviso de privacidad simplificado/);
  assert.match(split.partOne, /Este aviso simplificado se presenta conforme al artículo 16, fracción II, de la Ley\./);
  assert.doesNotMatch(split.partOne, /PARTE II/);
  assert.equal(splitSimplifiedNotice("# Sin parte II"), null);
});

test("the markdown keeps the documents' own numbering, their tables and their bold subsection titles", () => {
  const integral = parseLegalMarkdown(source("privacidad-integral").body);
  const tables = integral.filter((block) => block.type === "table");
  assert.equal(tables.length, 3);
  assert.deepEqual(tables[0].type === "table" && tables[0].head, ["Categoría", "Datos", "Origen"]);
  assert.equal(tables[2].type === "table" && tables[2].rows.length, 8);
  const terms = parseLegalMarkdown(source("terminos").body);
  const definitions = terms.find((block) => block.type === "list" && block.items.length === 18);
  assert.ok(definitions && definitions.type === "list");
  assert.equal(definitions.items[17].number, 18);
  assert.deepEqual(parseLegalInline("**1.1 Proveedor.** Ver https://policies.google.com/privacy)."), [
    { type: "bold", text: "1.1 Proveedor." },
    { type: "text", text: " Ver " },
    { type: "link", text: "https://policies.google.com/privacy" },
    { type: "text", text: ")." },
  ]);
});

test("matrix rule 1: before publication only the privacy notices show their draft; the rest, «Se publicará próximamente» without text", () => {
  assert.deepEqual(
    LEGAL_DOCUMENT_KEYS.filter((key) => canShowDraftPublicly(key)),
    ["privacidad-integral", "privacidad-simplificado"],
  );
  const html = renderToStaticMarkup(<LegalComingSoon title="Términos y condiciones de uso" />);
  assert.match(html, /Se publicará próximamente/);
  // Not a word of the draft.
  assert.doesNotMatch(html, /QUIÉNES SOMOS|Proveedor|______/);
  for (const page of ["src/app/legal/[documento]/page.tsx", "src/app/legal/[documento]/v/[version]/page.tsx"]) {
    assert.match(readFileSync(page, "utf8"), /!(current|found)\.published && !canShowDraftPublicly\(documento\)\) return <LegalComingSoon/, page);
  }
});

test("the boxes load unticked; casilla T links its four documents; a draft link says so", () => {
  const html = renderToStaticMarkup(
    <ConsentCheckboxes
      boxTexts={FALLBACK_BOX_TEXTS}
      links={{ terminos: { version: 1, published: false }, licencia: { version: 2, published: true } }}
      state={EMPTY_CONSENT_BOXES}
      onChange={() => {}}
    />,
  );
  assert.doesNotMatch(html, /aria-checked="true"|data-checked=""/);
  for (const name of ["adultDeclaration", "consentPrivacy", "consentTerms", "consentCommercial", "consentNewsletter", "consentStatistics"]) {
    assert.match(html, new RegExp(`id="${name}"`), name);
  }
  for (const text of Object.values(FALLBACK_BOX_TEXTS)) assert.ok(html.includes(text), text);
  const termsLinks = TERMS_BOX_SEGMENTS.filter((segment) => typeof segment !== "string");
  assert.deepEqual(termsLinks.map((link) => link.document), [...TERMS_DOCUMENTS]);
  // Unpublished: the privacy notice says «borrador»; the Terms, that they will be published.
  assert.match(html, /href="\/legal\/terminos\/v\/1"[^>]*>Términos y condiciones de uso \(se publicará próximamente\)<\/a>/);
  assert.match(html, /href="\/legal\/licencia\/v\/2"[^>]*>Licencia de uso del software<\/a>/);
  assert.match(html, /href="\/legal\/politicas-comerciales"/);
  assert.match(html, /href="\/legal\/anexo-ia"/);
  assert.match(html, /href="\/legal\/privacidad-integral"/);
});

test("the button accepts only with casillas 1 and T (and the age) ticked; 2 to 4 never matter", () => {
  assert.equal(requiredBoxesTicked(EMPTY_CONSENT_BOXES), false);
  assert.equal(requiredBoxesTicked({ ...EMPTY_CONSENT_BOXES, privacy: true, terms: true }), false);
  assert.equal(requiredBoxesTicked({ ...EMPTY_CONSENT_BOXES, privacy: true, adult: true }), false);
  assert.equal(requiredBoxesTicked({ ...EMPTY_CONSENT_BOXES, privacy: true, terms: true, adult: true }), true);
  assert.equal(requiredBoxesTicked({ ...EMPTY_CONSENT_BOXES, privacy: true, terms: true }, false), true);
});

test("casilla T reads literally as the matrix v2 writes it, and the screen texts went up a version", () => {
  const text = TERMS_BOX_SEGMENTS.map((segment) => (typeof segment === "string" ? segment : segment.label)).join("");
  assert.equal(
    text,
    "He leído y acepto los Términos y condiciones de uso de Valuaxis Soft, que incluyen la Licencia de uso del software, las Políticas comerciales y el Anexo de inteligencia artificial y uso de comparables.",
  );
  assert.equal(SCREEN_TEXTS_VERSION, 2);
});

test("the sign-up form needs the profile, the age and casillas 1 and T, and records 2 to 4 as chosen", () => {
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    const base = {
      name: "Ana",
      paternalLastName: "Prueba",
      email: "ana@example.test",
      password: "Clave-Segura-2026!",
      confirmPassword: "Clave-Segura-2026!",
      phone: "33 1234 5678",
      rfc: "gapa-800101-ab1",
      municipality: "  San Pedro   Tlaquepaque ",
      state: "Jalisco",
      specialty: "  Maquinaria   y equipo ",
      adultDeclaration: "on",
      consentPrivacy: "on",
      consentTerms: "on",
      legalVersionIds: "3,1,2",
    };
    for (const [key, value] of Object.entries({ ...base, ...values })) if (value) data.set(key, value);
    return parseRegisterInput(data);
  };
  const ok = form({ consentNewsletter: "on", cedula: "1234567" });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.phone, "+523312345678");
  assert.equal(ok.data.specialty, "Maquinaria y equipo");
  assert.equal(ok.data.cedula, "1234567");
  assert.deepEqual([ok.data.rfc, ok.data.municipality, ok.data.state], ["GAPA800101AB1", "San Pedro Tlaquepaque", "Jalisco"]);
  assert.deepEqual(ok.data.consents, { optional: { comercial: false, boletin: true, estadistica: false }, versionIds: [3, 1, 2] });
  // None of the optional boxes is needed.
  assert.equal(form({}).ok, true);
  assert.deepEqual(form({}).data.consents.optional, { comercial: false, boletin: false, estadistica: false });
  for (const missing of ["adultDeclaration", "consentPrivacy", "consentTerms", "phone", "specialty", "rfc", "municipality", "state"]) {
    const parsed = form({ [missing]: "" });
    assert.equal(parsed.ok, false, missing);
    assert.ok(parsed.fieldErrors[missing]?.length, missing);
  }
  assert.ok(form({ cedula: "12ab" }).fieldErrors.cedula);
  assert.ok(form({ phone: "123" }).fieldErrors.phone);
  // Matrix 1.1: RFC of a persona física (13) or moral (12), never the generic one; a state of the list.
  assert.equal(form({ rfc: "ABC800101XY1" }).ok, true, "persona moral");
  assert.match(form({ rfc: "GAPA801301AB1" }).fieldErrors.rfc?.[0] ?? "", /RFC válido/, "month 13 is no date");
  assert.match(form({ rfc: "GAPA8001" }).fieldErrors.rfc?.[0] ?? "", /13 caracteres si eres persona física o 12 si es persona moral/);
  assert.deepEqual(form({ rfc: "XAXX010101000" }).fieldErrors.rfc, ["Escribe tu propio RFC, no el genérico."]);
  assert.deepEqual(form({ state: "Texas" }).fieldErrors.state, ["Elige un estado de la lista."]);
});

test("an account owes the newest published version that asks for acceptance; drafts never count", () => {
  const published = [
    { documento: "terminos" as const, version: 1, requiresAcceptance: true },
    { documento: "terminos" as const, version: 2, requiresAcceptance: true },
    { documento: "terminos" as const, version: 3, requiresAcceptance: false },
    { documento: "privacidad-simplificado" as const, version: 1, requiresAcceptance: true },
  ];
  const ref = (documento: "terminos" | "privacidad-simplificado", version: number, publicable = true) => ({ documento, version, publicable, hash: null, id: null });
  assert.deepEqual(pendingAcceptances(published, []), [
    { documento: "privacidad-simplificado", version: 1 },
    { documento: "terminos", version: 2 },
  ]);
  // A draft accepted at sign-up does not stand for the published version.
  assert.equal(pendingAcceptances(published, [ref("terminos", 2, false), ref("privacidad-simplificado", 1, false)]).length, 2);
  // Version 3 does not ask for acceptance: having accepted 2 is enough.
  assert.deepEqual(pendingAcceptances(published, [ref("terminos", 2), ref("privacidad-simplificado", 1)]), []);
  assert.deepEqual(pendingAcceptances(published, [ref("terminos", 1), ref("privacidad-simplificado", 1)]), [{ documento: "terminos", version: 2 }]);
  // Nothing published: nothing owed.
  assert.deepEqual(pendingAcceptances([], []), []);
  assert.deepEqual([...ACCEPTANCE_DOCUMENTS], [...PRIVACY_DOCUMENTS, ...TERMS_DOCUMENTS]);
});

test("the version in force is the newest published one; a draft stands in only while none is published", () => {
  const version = (id: number, number: number, published: boolean): LegalVersion => ({
    id,
    documento: "terminos",
    version: number,
    title: "Términos",
    updatedOn: new Date("2026-11-15T00:00:00Z"),
    text: "",
    hash: "",
    published,
    requiresAcceptance: true,
    createdAt: new Date(2026, 10, id),
  });
  assert.equal(currentVersionOf([]), null);
  assert.equal(currentVersionOf([version(1, 1, false), version(2, 1, false)])?.id, 2);
  assert.equal(currentVersionOf([version(1, 1, false), version(2, 1, true), version(3, 2, false)])?.id, 2);
  assert.equal(currentVersionOf([version(2, 1, true), version(4, 2, true)])?.id, 4);
});

test("small rules: version ids, optional boxes, the patch schema and the ARCO email", () => {
  assert.deepEqual(parseVersionIds("4, 5,x,0,-1,6"), [4, 5, 6]);
  assert.deepEqual(parseVersionIds(null), []);
  assert.equal(sameVersions([3, 1, 2], [1, 2, 3]), true);
  assert.equal(sameVersions([1, 2], [1, 2, 3]), false);
  assert.deepEqual(currentOptionalConsents({ comercial: true, boletin: "true", estadistica: false }), { comercial: true, boletin: false, estadistica: false });
  assert.equal(optionalConsentsPatchSchema.safeParse({}).success, false);
  assert.equal(optionalConsentsPatchSchema.safeParse({ boletin: true }).success, true);
  assert.equal(optionalConsentsPatchSchema.safeParse({ privacidad: false }).success, false);
  assert.equal(arcoEmailFrom(source("privacidad-integral").body), null);
  assert.equal(
    arcoEmailFrom("el correo electrónico para privacidad y derechos ARCO, privacidad@valuaxis.test, y el sitio web"),
    "privacidad@valuaxis.test",
  );
});

test("the cookies listed are the ones the code sets; the campaign ones only after «Aceptar» (cookie-consent.test.tsx)", () => {
  assert.deepEqual(COOKIE_INVENTORY.map((cookie) => cookie.name), [AUTH_SESSION_COOKIE, "valuaxis_oauth", "valuaxis_registro", "valuaxis_cookies"]);
  assert.match(readFileSync("src/features/auth/oauth/oauth-binding-cookie.ts", "utf8"), /OAUTH_BINDING_COOKIE = "valuaxis_oauth"/);
  assert.match(readFileSync("src/features/legal/registration-cookie.ts", "utf8"), /REGISTRATION_COOKIE = "valuaxis_registro"/);
});

test("what is kept in the browser is listed too, and the draft of a valuation only lasts as long as its tab", () => {
  const names = BROWSER_STORAGE_INVENTORY.map((item) => item.name).join(", ");
  for (const key of ["valuaxis:borrador", "valuaxis:ultima-pagina", "valuaxis:lugar-editor", "valuoWorkspaceMode", "valuoSplitLayout", "valuo_register_form_data", "valuaxis:phone-reminder-dismissed-until"]) {
    assert.ok(names.includes(key), key);
  }
  const draft = readFileSync("src/features/valuations/components/workspace/model/local-draft.ts", "utf8");
  assert.match(draft, /window\.sessionStorage/);
  assert.doesNotMatch(draft, /window\.localStorage/);
});

test("footers link the Terms with their License, the policies, the annex, the notice, the dissociated information and «Avisos de terceros», which lists OpenStreetMap and Google Maps", () => {
  assert.deepEqual(LEGAL_FOOTER_LINKS.map((link) => link.href), [
    "/legal/terminos",
    "/legal/licencia",
    "/legal/politicas-comerciales",
    "/legal/anexo-ia",
    "/legal/privacidad-integral",
    "/legal/informacion-disociada",
    "/legal/avisos-de-terceros",
  ]);
  const names = THIRD_PARTY_NOTICES.map((notice) => notice.name);
  for (const name of ["libvips", "PostGIS", "caniuse-lite", "OpenStreetMap", "Google Maps"]) assert.ok(names.includes(name), name);
  assert.match(THIRD_PARTY_NOTICES.find((notice) => notice.name === "OpenStreetMap")!.notice, /© colaboradores de OpenStreetMap.*ODbL/);
});

test("«Avisos de terceros» cites the two editable reference tables the License sends to it, with nothing invented or blank", () => {
  const notice = (name: string) => THIRD_PARTY_NOTICES.find((item) => item.name === name);
  const ross = notice("Tabla de estado de conservación Ross-Heidecke");
  const bravo = notice("Tabla de tasas de capitalización Bravo Armejo");
  assert.ok(ross && bravo);
  assert.match(ross.notice, /^Método de depreciación de Ross y Heidecke, de uso común en valuación\./);
  for (const item of [ross, bravo]) {
    assert.match(item.notice, /el usuario decide si la usa, la modifica o la sustituye/);
    assert.equal(item.url, undefined);
  }
  for (const item of THIRD_PARTY_NOTICES) assert.doesNotMatch(`${item.use} ${item.notice}`, /_{2,}|TODO|PENDIENTE|undefined|null/, item.name);
  // The source of «Bravo Armejo» comes from the client: it fills the Terms' blank and this notice at once.
  assert.equal(BRAVO_ARMEJO_TABLE_SOURCE === null, hasLegalBlanks(latest("terminos").body));
  if (BRAVO_ARMEJO_TABLE_SOURCE) assert.ok(bravo.notice.startsWith(BRAVO_ARMEJO_TABLE_SOURCE));
  const html = renderToStaticMarkup(<ThirdPartyNoticesPage />);
  assert.match(html, /Tabla de tasas de capitalización Bravo Armejo/);
  assert.doesNotMatch(html, /href="undefined"|href=""/);
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test("the consent log and the document versions are append-only: no code updates or deletes them", () => {
  const offenders: string[] = [];
  for (const file of [...sourceFiles("src"), ...sourceFiles("scripts")]) {
    const text = readFileSync(file, "utf8");
    if (/\b(bitacoraConsentimiento|documentoLegal)\s*\.\s*(update|updateMany|upsert|delete|deleteMany)\b/.test(text)) offenders.push(file);
    if (/(UPDATE|DELETE\s+FROM)\s+"?devpware_(bitacora_consentimientos|documentos_legales)/i.test(text)) offenders.push(file);
  }
  assert.deepEqual(offenders, []);
});
