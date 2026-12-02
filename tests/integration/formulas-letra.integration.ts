/**
 * Videos 9.2 and 9.3 (1 Dec 2026) against the local database: a formula
 * shown, a method ready to fill in, the letter of the document and the
 * heights, frame and lines of a table are saved, read back, and go with
 * «Duplicar» and with a template; the firm's letter is taken by what starts.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { GET, PUT } from "../../src/app/api/organizacion/despacho/letra/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { DOCUMENT_TYPOGRAPHY_FIELD_KEY, applyFirmDocumentTypography, getFirmDocumentTypography, saveFirmDocumentTypography } from "../../src/features/firm/document-typography.service";
import { saveValuation } from "../../src/features/valuations/actions/save-valuation.action";
import { createConcept } from "../../src/features/valuations/components/workspace/model/content-factories";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { METHOD_TEMPLATES } from "../../src/features/valuations/services/method-templates";
import { documentPagePresentation } from "../../src/features/valuations/services/page-presentation";
import { createBlankValuationTemplate, createValuationTemplate, getValuationTemplate } from "../../src/features/valuations/services/valuation-template.service";
import { ensureTableV2, tableLineFormat } from "../../src/features/valuations/services/table";
import { duplicateValuation } from "../../src/features/valuations/services/valuation-duplicate.service";
import { applyValuationFormulas } from "../../src/features/valuations/services/valuation-formulas";
import { saveValuationSections, type SectionPayload } from "../../src/features/valuations/services/valuation-workflow.service";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createValuationFixture, prisma, TestCookieJar, withCookies } from "./support";

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

after(() => prisma.$disconnect());

const LETTER = { typeface: "carlito" as const, textScale: 118 };
const FORMULA = { size: "xlarge" as const, align: "left" as const, legend: "Donde:\nCr = Costo de Reposición Nuevo" };
const SOURCE = "VAN = Cr × [1 − (E/T × A)]\nCr ≥ 0";

const load = async (fixture: Pick<Fixture, "publicId" | "organizationId">) =>
  initialSectionsFor((await getValuationByPublicId(fixture.publicId, fixture.organizationId))!);

const save = (fixture: Fixture, sections: AppSection[]) =>
  saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: JSON.parse(JSON.stringify(buildSectionsPayload(sections))) as SectionPayload[] });

const methodOf = (sections: AppSection[]) => sections.find((section) => section.id === "metodosAlternativos")!.blocks.find((block) => block.title.startsWith("MÉTODO MEXICANO"))!;
const shownFormulas = (sections: AppSection[]) => sections.flatMap((section) => section.blocks.flatMap((block) => [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]))
  .filter((concept) => concept.formulaDisplay);

/** A valuation with a formula in its data, the mexican method and the letter chosen. */
async function written() {
  const fixture = await createValuationFixture();
  const method = METHOD_TEMPLATES.find((item) => item.key === "mexicano")!.build(randomUUID);
  const formula = { ...createConcept(undefined, "formula"), id: randomUUID(), value: SOURCE, formulaDisplay: FORMULA };
  const sections = (await load(fixture)).map((section) => ({
    ...section,
    ...(section.id === "caratula" ? { typography: LETTER } : {}),
    blocks: section.id === "metodosAlternativos" ? [...section.blocks, method]
      : section.id === "conclusiones" ? section.blocks.map((block, index) => (index ? block : { ...block, concepts: [...block.concepts, formula] }))
        : section.blocks,
  }));
  assert.ok(sections.some((section) => section.id === "metodosAlternativos"));
  await save(fixture, sections);
  return fixture;
}

const check = (sections: AppSection[], whose: string) => {
  const shown = shownFormulas(sections);
  const own = shown.find((concept) => concept.value === SOURCE);
  assert.ok(own, whose);
  assert.deepEqual([own.type, own.formulaDisplay], ["paragraph", FORMULA], whose);
  const method = methodOf(sections);
  assert.match(method.apartados[0].concepts[0].formulaDisplay?.legend ?? "", /Costo de Reposición/, whose);
  const table = ensureTableV2(method.apartados.at(-1)!.tables[0]);
  assert.deepEqual(tableLineFormat(table), { headerHeight: "compact", rowHeight: "compact" }, whose);
  assert.equal(table.rows[0].cells[table.columns[8].id].kind, "formula", whose);
  assert.equal(documentPagePresentation(sections).typography?.typeface, "carlito", whose);
};

test("saved, read back and duplicated, a formula, a method and the letter are the same", async () => {
  const fixture = await written();
  check(await load(fixture), "read back");
  const duplicated = await duplicateValuation(fixture.user, fixture.publicId);
  const copy = await load({ publicId: duplicated.id, organizationId: fixture.organizationId });
  check(copy, "its duplicate");
  // The live formulas of the copied method read its own table.
  assert.equal(applyValuationFormulas(copy).length, copy.length);

  // Taken away, nothing is left stored.
  await save(fixture, (await load(fixture)).map((section) => ({ ...section, typography: undefined, blocks: section.blocks.map((block) => ({ ...block, concepts: block.concepts.filter((concept) => !concept.formulaDisplay) })) })));
  const cleared = await load(fixture);
  assert.equal(documentPagePresentation(cleared).typography, undefined);
  assert.equal(shownFormulas(cleared).some((concept) => concept.value === SOURCE), false);
});

test("a template without data keeps the formulas, the methods and the letter", async () => {
  const fixture = await written();
  const template = await createValuationTemplate({ user: fixture.user, valuationId: fixture.publicId, name: "Plantilla inventada con fórmulas", includeImages: false, includeData: false });
  const content = (await getValuationTemplate(fixture.organizationId, template.id))!.content;
  const sections = content.sections;
  const shown = shownFormulas(sections);
  assert.ok(shown.some((concept) => concept.value === SOURCE && concept.formulaDisplay?.legend === FORMULA.legend));
  const method = methodOf(sections);
  assert.equal(method.apartados[0].concepts[0].value.startsWith("VAN = "), true);
  assert.deepEqual(tableLineFormat(ensureTableV2(method.apartados.at(-1)!.tables[0])), { headerHeight: "compact", rowHeight: "compact" });
  assert.deepEqual(documentPagePresentation(sections).typography, LETTER);
  // Its weights are the method's, not the property's: they travel, saved and read back (QA of videos 9.2 and 9.3, A2b).
  const van = ensureTableV2(method.apartados.at(-1)!.tables[0]);
  const weights = [5, 6, 7].map((column) => van.rows[0].cells[van.columns[column].id]);
  assert.deepEqual(weights.map((cell) => (cell.kind === "value" ? cell.value : "")), ["40%", "40%", "20%"]);
  assert.deepEqual(method.apartados[1].tables.map((table) => ensureTableV2(table).rows.length), [5, 5], "the tables of Fc and Fo");
});

async function signIn(fixture: Fixture, roleKey: string) {
  const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: roleKey } });
  await prisma.miembroOrganizacion.create({ data: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: role.IdRol, DFechaModificacion: new Date() } });
  const token = createSecureToken();
  await prisma.sesion.create({
    data: { IdUsuario: fixture.user.id, IdOrganizacion: fixture.organizationId, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() },
  });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return jar;
}

const put = (jar: TestCookieJar, body: unknown) =>
  withCookies(jar, () => PUT(new Request("http://localhost/api/organizacion/despacho/letra", {
    method: "PUT",
    headers: { "content-type": "application/json", "x-real-ip": "203.0.113.21", "user-agent": "Pruebas" },
    body: JSON.stringify(body),
  })));

test("the firm's letter: read by who sees valuations, changed by the administrator, only of the ones offered", async () => {
  const anonymous = new TestCookieJar();
  assert.equal((await withCookies(anonymous, () => GET())).status, 401);
  assert.equal((await put(anonymous, { typography: LETTER })).status, 401);
  for (const roleKey of ["VALUADOR", "REVISOR", "CONSULTA"]) {
    const fixture = await createValuationFixture();
    const jar = await signIn(fixture, roleKey);
    assert.deepEqual((await (await withCookies(jar, () => GET())).json()).data, { typography: null });
    assert.equal((await put(jar, { typography: LETTER })).status, 403, roleKey);
  }
  const firm = await createValuationFixture();
  const admin = await signIn(firm, "ADMINISTRADOR");
  assert.deepEqual((await (await put(admin, { typography: LETTER })).json()).data, { typography: LETTER });
  for (const bad of [{ typography: { typeface: "Comic Sans" } }, { typography: { textScale: 400 } }, { typography: "carlito" }, {}]) {
    assert.equal((await put(admin, bad)).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(await getFirmDocumentTypography(firm.organizationId), { typography: LETTER });
  assert.equal(await prisma.campoPersonalizado.count({ where: { IdOrganizacion: firm.organizationId, SClave: DOCUMENT_TYPOGRAPHY_FIELD_KEY } }), 1);
  // The format's own is no choice.
  assert.deepEqual((await (await put(admin, { typography: { typeface: "geist", textScale: 100 } })).json()).data, { typography: null });
});

test("a new valuation and a new template start with the firm's letter; what existed keeps its own", async () => {
  const firm = await createValuationFixture();
  const jar = await signIn(firm, "ADMINISTRADOR");
  const { IdTipoAvaluo, IdTipoInmueble, IdTipoOperacion } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: firm.publicId } });
  const create = async (title: string) => {
    const result = await withCookies(jar, () => saveValuation({ title, appraisalTypeId: IdTipoAvaluo, propertyTypeId: IdTipoInmueble, operationTypeId: IdTipoOperacion }), { request: true });
    assert.ok(result.ok && result.data, JSON.stringify(result));
    return result.data.id;
  };
  const letterOf = async (publicId: string) => documentPagePresentation(await load({ publicId, organizationId: firm.organizationId })).typography;
  const before = await create("Avalúo inventado antes de la letra");
  await saveFirmDocumentTypography(firm.user, LETTER);
  const born = await create("Avalúo inventado con la letra del despacho");
  assert.deepEqual(await letterOf(born), LETTER);
  assert.equal(await letterOf(before), undefined);
  // One that chose its own is not changed.
  const { IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: born } });
  await saveFirmDocumentTypography(firm.user, { typeface: "tinos" });
  await prisma.$transaction((tx) => applyFirmDocumentTypography(tx, IdVersionTrabajo!, firm.organizationId));
  assert.deepEqual(await letterOf(born), LETTER);
  const template = await createBlankValuationTemplate({ user: firm.user, name: "Plantilla inventada con letra", appraisalTypeId: IdTipoAvaluo, propertyTypeId: null });
  assert.deepEqual(documentPagePresentation((await getValuationTemplate(firm.organizationId, template.id))?.content.sections ?? []).typography, { typeface: "tinos" });
});
