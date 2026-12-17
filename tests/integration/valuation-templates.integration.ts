/**
 * The firm's templates against the local database: saved from a valuation,
 * listed, renamed and removed through their routes, private to the firm; a
 * new valuation started from one; a Block imported from one; and Blocks moved
 * to another section saved and read back in their new place.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { workAsyncStorage, type WorkStore } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage, type WorkUnitStore } from "next/dist/server/app-render/work-unit-async-storage.external";
import { POST as postValuation } from "../../src/app/api/avaluos/route";
import { GET as listTemplates, POST as postTemplate } from "../../src/app/api/plantillas/route";
import { DELETE as deleteTemplate, GET as getTemplate, PATCH as patchTemplate } from "../../src/app/api/plantillas/[id]/route";
import { PUT as putTemplateDocument } from "../../src/app/api/plantillas/[id]/documento/route";
import { POST as duplicateTemplate } from "../../src/app/api/plantillas/[id]/duplicar/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { withConstructionTables } from "../../src/features/valuations/calculation/construction-capture";
import { getCostCalculation } from "../../src/features/valuations/calculation/cost.service";
import { createCustomSection } from "../../src/features/valuations/components/workspace/model/content-factories";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection, Block, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { baseTemplateSections, storedBaseTemplateFiles } from "../../src/features/valuations/services/base-template-document";
import { importableBlocks, type DocumentTemplateContent } from "../../src/features/valuations/services/document-template";
import { moveBlockToSection, pasteBlock } from "../../src/features/valuations/services/structure-transfer";
import { templateTexts, textsToReview } from "../../src/features/valuations/services/template-texts";
import { copyTemplateToOrganization, type ValuationTemplateSummary } from "../../src/features/valuations/services/valuation-template.service";
import { getValuationCreationCatalogs } from "../../src/features/valuations/services/valuation-catalogs.service";
import { concludeValuation, saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createValuationFixture, prisma, TestCookieJar, withCookies } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

/** The fixture's user as a member with `roleKey`, signed in. */
async function signIn(fixture: Fixture, roleKey = "ADMINISTRADOR") {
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

type Handler = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;

/**
 * Creating a valuation revalidates the dashboard and schedules a notice with
 * `after`: both need the stores of a request in an action, not only cookies.
 */
function inAction<T>(jar: TestCookieJar, fn: () => Promise<T>): Promise<T> {
  return withCookies(jar, () => {
    const workStore = { route: "/integration-test", incrementalCache: {}, afterContext: { after: () => undefined } } as unknown as WorkStore;
    const unitStore = { type: "request", phase: "action", cookies: jar, userspaceMutableCookies: jar } as unknown as WorkUnitStore;
    return workAsyncStorage.run(workStore, () => workUnitAsyncStorage.run(unitStore, fn));
  });
}

async function call(jar: TestCookieJar, handler: Handler, method: string, path: string, body?: unknown, id = "") {
  const request = new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", "x-real-ip": "203.0.113.30", "user-agent": "Pruebas" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const run = () => handler(request, { params: Promise.resolve({ id }) });
  const response = await (handler === (postValuation as Handler) ? inAction(jar, run) : withCookies(jar, run));
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as { data?: unknown; error?: string } | null };
}

const load = async (publicId: string, organizationId: number) => initialSectionsFor((await getValuationByPublicId(publicId, organizationId))!);
const save = (fixture: Fixture, sections: AppSection[], publicId = fixture.publicId) =>
  saveValuationSections({ publicId, organizationId: fixture.organizationId, user: fixture.user, sections: buildSectionsPayload(sections) });

/** A custom section with a captured concept, and a block the calculation would write in the market section. */
async function captureDocument(fixture: Fixture) {
  const custom = createCustomSection();
  const sections = [...(await load(fixture.publicId, fixture.organizationId)), custom].map((section): AppSection => {
    if (section.id === custom.id) {
      return {
        ...section,
        title: "PLANOS",
        blocks: section.blocks.map((block) => ({ ...block, title: "PLANOS", concepts: [{ ...block.concepts[0], label: "Plano", value: "Planta baja", type: "text" }] })),
      };
    }
    if (section.id === "mercadoVenta") {
      const generated: Block = {
        id: "motor-mercado-terreno_venta-1",
        title: "COMPARABLES",
        sectionLabel: "",
        enabled: true,
        required: false,
        concepts: [{ id: "motor-c", label: "Valor unitario", value: "8,500.00", enabled: true }],
        apartados: [],
        tables: [],
        images: [],
      };
      return { ...section, blocks: [...section.blocks, generated] };
    }
    return section;
  });
  await save(fixture, sections);
  return custom.id;
}

test("a template is saved from the firm's valuation, listed, renamed and removed; its name is unique in the firm", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const customId = await captureDocument(fixture);

  const created = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Casa habitación", valuationId: fixture.publicId });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const summary = created.body!.data as ValuationTemplateSummary;
  assert.equal(summary.name, "Casa habitación");
  assert.equal(summary.includeData, false);

  const listed = await call(jar, listTemplates as Handler, "GET", "/api/plantillas");
  assert.deepEqual((listed.body!.data as ValuationTemplateSummary[]).map((item) => item.id), [summary.id]);

  const read = await call(jar, getTemplate, "GET", `/api/plantillas/${summary.id}`, undefined, summary.id);
  const content = (read.body!.data as { content: DocumentTemplateContent }).content;
  const custom = content.sections.find((section) => section.id === customId)!;
  assert.equal(custom.title, "PLANOS");
  assert.deepEqual(custom.blocks[0].concepts.map((concept) => [concept.label, concept.value]), [["Plano", ""]], "values are not kept by default");
  const market = content.sections.find((section) => section.id === "mercadoVenta")!;
  assert.equal(market.blocks.some((block) => block.id.startsWith("motor-")), false, "the calculation's blocks are not kept");

  const duplicate = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "  casa HABITACIÓN ", valuationId: fixture.publicId });
  assert.equal(duplicate.status, 409);

  const renamed = await call(jar, patchTemplate, "PATCH", `/api/plantillas/${summary.id}`, { name: "Casa sola" }, summary.id);
  assert.equal((renamed.body!.data as ValuationTemplateSummary).name, "Casa sola");

  const removed = await call(jar, deleteTemplate, "DELETE", `/api/plantillas/${summary.id}`, undefined, summary.id);
  assert.equal(removed.status, 204);
  assert.equal((await call(jar, getTemplate, "GET", `/api/plantillas/${summary.id}`, undefined, summary.id)).status, 404);
  assert.deepEqual((await call(jar, listTemplates as Handler, "GET", "/api/plantillas")).body!.data, []);
});

test("video 9.11: a concluded valuation is saved as a template and stays concluded, as it was", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const customId = await captureDocument(fixture);
  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user });
  const before = await getValuationByPublicId(fixture.publicId, fixture.organizationId);

  const created = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Casa concluida", valuationId: fixture.publicId });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const summary = created.body!.data as ValuationTemplateSummary;
  const read = await call(jar, getTemplate, "GET", `/api/plantillas/${summary.id}`, undefined, summary.id);
  const content = (read.body!.data as { content: DocumentTemplateContent }).content;
  assert.equal(content.sections.find((section) => section.id === customId)?.title, "PLANOS");

  const after = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  assert.equal(after?.locked, true, "it is still concluded");
  assert.deepEqual(after, before, "nothing of the concluded valuation changed");
});

test("saving under a taken name is refused unless replaced: a new version, read by new valuations and by the import", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const customId = await captureDocument(fixture);
  const first = await call(jar, postTemplate, "POST", "/api/plantillas", {
    name: "Departamento",
    description: "Para departamentos en condominio",
    valuationId: fixture.publicId,
  });
  assert.equal(first.status, 201);
  const original = first.body!.data as ValuationTemplateSummary;
  assert.equal(original.version, 1);
  assert.equal(original.description, "Para departamentos en condominio");
  assert.equal(original.createdBy, "Perito");
  assert.equal(original.versionBy, "Perito");

  // The document changes: the concept now carries another label.
  const sections = (await load(fixture.publicId, fixture.organizationId)).map((section): AppSection => section.id === customId
    ? { ...section, blocks: section.blocks.map((block) => ({ ...block, concepts: [{ ...block.concepts[0], label: "Plano nuevo" }] })) }
    : section);
  await save(fixture, sections);

  const refused = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "DEPARTAMENTO", valuationId: fixture.publicId, includeData: true });
  assert.equal(refused.status, 409, "without asking to replace, the name is still taken");
  const replaced = await call(jar, postTemplate, "POST", "/api/plantillas", {
    name: "departamento",
    valuationId: fixture.publicId,
    includeData: true,
    replace: true,
  });
  assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
  const second = replaced.body!.data as ValuationTemplateSummary;
  assert.equal(second.id, original.id, "the same template");
  assert.equal(second.name, "Departamento", "the name stays as it was");
  assert.equal(second.version, 2);
  // «Incluir datos del inmueble» (26 Nov 2026): kept when asked, never the personal data; a new valuation still starts without them.
  assert.equal(second.includeData, true);
  assert.equal(second.description, "Para departamentos en condominio", "a replacement without a description keeps it");
  assert.equal(second.createdBy, "Perito");

  const listed = (await call(jar, listTemplates as Handler, "GET", "/api/plantillas")).body!.data as ValuationTemplateSummary[];
  assert.deepEqual(listed.map((item) => [item.name, item.version]), [["Departamento", 2]], "one template, not two");
  const versions = await prisma.versionPlantilla.findMany({
    where: { plantillaAvaluo: { UIdentificadorPublico: original.id } },
    orderBy: { INumeroVersion: "asc" },
    select: { INumeroVersion: true, BActiva: true },
  });
  assert.deepEqual(versions.map((version) => [version.INumeroVersion, version.BActiva]), [[1, false], [2, true]]);

  // "Importar bloque" and a new valuation read the latest version.
  const read = await call(jar, getTemplate, "GET", `/api/plantillas/${original.id}`, undefined, original.id);
  const content = (read.body!.data as { content: DocumentTemplateContent }).content;
  assert.deepEqual(content.sections.find((section) => section.id === customId)!.blocks[0].concepts.map((concept) => [concept.label, concept.value]), [["Plano nuevo", "Planta baja"]], "saved «con datos del inmueble», the template keeps them for «Importar»");
  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const option = catalogs.templates.find((template) => template.publicId === original.id)!;
  assert.equal(option.description, "Para departamentos en condominio");
  const created = await call(jar, postValuation as Handler, "POST", "/api/avaluos", {
    title: "Desde la versión 2",
    clientName: "Cliente",
    appraisalTypeId: catalogs.appraisalTypes[0].id,
    propertyTypeId: catalogs.propertyTypes[0].id,
    operationTypeId: catalogs.operationTypes[0].id,
    templateId: option.id,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const fromTemplate = await load((created.body!.data as { publicId: string }).publicId, fixture.organizationId);
  assert.equal(fromTemplate.find((section) => section.id === customId)!.blocks[0].concepts[0].label, "Plano nuevo");

  // A replacement with a description changes it; an empty one in the rename clears it.
  const third = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Departamento", description: "Otra", valuationId: fixture.publicId, replace: true });
  assert.equal((third.body!.data as ValuationTemplateSummary).description, "Otra");
  assert.equal((third.body!.data as ValuationTemplateSummary).version, 3);
  const cleared = await call(jar, patchTemplate, "PATCH", `/api/plantillas/${original.id}`, { name: "Departamento", description: "" }, original.id);
  assert.equal((cleared.body!.data as ValuationTemplateSummary).description, null);

  // `replace` with a free name simply creates the template.
  const fresh = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Bodega", valuationId: fixture.publicId, replace: true });
  assert.equal(fresh.status, 201);
  assert.equal((fresh.body!.data as ValuationTemplateSummary).version, 1);
});

test("a rename keeps the name unique ignoring case and accents, and a removed template leaves its valuations as they were", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const customId = await captureDocument(fixture);
  const a = (await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Casa habitación", valuationId: fixture.publicId, includeData: true })).body!.data as ValuationTemplateSummary;
  const b = (await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Terreno", valuationId: fixture.publicId })).body!.data as ValuationTemplateSummary;

  assert.equal((await call(jar, patchTemplate, "PATCH", `/api/plantillas/${b.id}`, { name: "CASA  HABITACION" }, b.id)).status, 409);
  const same = await call(jar, patchTemplate, "PATCH", `/api/plantillas/${a.id}`, { name: "Casa Habitacion", description: "Con datos de ejemplo" }, a.id);
  assert.equal(same.status, 200, "its own name, written another way, is not taken");
  assert.equal((same.body!.data as ValuationTemplateSummary).description, "Con datos de ejemplo");
  assert.equal((await call(jar, patchTemplate, "PATCH", `/api/plantillas/${b.id}`, { name: " " }, b.id)).status, 400);

  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const option = catalogs.templates.find((template) => template.publicId === a.id)!;
  const created = await call(jar, postValuation as Handler, "POST", "/api/avaluos", {
    title: "Antes de eliminar",
    clientName: "Cliente",
    appraisalTypeId: catalogs.appraisalTypes[0].id,
    propertyTypeId: catalogs.propertyTypes[0].id,
    operationTypeId: catalogs.operationTypes[0].id,
    templateId: option.id,
  });
  const publicId = (created.body!.data as { publicId: string }).publicId;
  const before = await load(publicId, fixture.organizationId);

  assert.equal((await call(jar, deleteTemplate, "DELETE", `/api/plantillas/${a.id}`, undefined, a.id)).status, 204);
  assert.equal((await call(jar, deleteTemplate, "DELETE", `/api/plantillas/${a.id}`, undefined, a.id)).status, 404, "already removed");
  const row = await prisma.plantillaAvaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: a.id }, select: { BActivo: true, DFechaEliminacion: true } });
  assert.equal(row.BActivo, false);
  assert.ok(row.DFechaEliminacion, "a soft delete: the row stays");
  assert.deepEqual(await load(publicId, fixture.organizationId), before, "the valuation created from it is unchanged");
  assert.equal(before.find((section) => section.id === customId)!.blocks[0].concepts[0].value, "", "a new valuation never inherits the data");
  assert.ok(!(await getValuationCreationCatalogs(fixture.organizationId)).templates.some((template) => template.publicId === a.id));

  // The name is free again once removed.
  assert.equal((await call(jar, patchTemplate, "PATCH", `/api/plantillas/${b.id}`, { name: "Casa habitación" }, b.id)).status, 200);
});

test("another firm's templates and valuations are not found, the roles that do not edit are refused, and without a session nothing", async () => {
  const fixture = await createValuationFixture();
  const other = await createValuationFixture();
  const jar = await signIn(fixture);
  const otherJar = await signIn(other);
  await captureDocument(fixture);
  const created = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Privada", valuationId: fixture.publicId });
  const id = (created.body!.data as ValuationTemplateSummary).id;

  assert.equal((await call(otherJar, getTemplate, "GET", `/api/plantillas/${id}`, undefined, id)).status, 404);
  assert.equal((await call(otherJar, patchTemplate, "PATCH", `/api/plantillas/${id}`, { name: "Robada" }, id)).status, 404);
  assert.equal((await call(otherJar, deleteTemplate, "DELETE", `/api/plantillas/${id}`, undefined, id)).status, 404);
  assert.deepEqual((await call(otherJar, listTemplates as Handler, "GET", "/api/plantillas")).body!.data, []);
  assert.equal((await call(otherJar, postTemplate, "POST", "/api/plantillas", { name: "Ajena", valuationId: fixture.publicId })).status, 404, "another firm's valuation");
  assert.equal((await call(jar, getTemplate, "GET", "/api/plantillas/no-es-uuid", undefined, "no-es-uuid")).status, 404);
  assert.ok(!(await getValuationCreationCatalogs(other.organizationId)).templates.some((template) => template.label === "Privada"));

  // "Reemplazar" from another firm under the same name saves a template of its own; A's stays as it was.
  await captureDocument(other);
  const foreign = await call(otherJar, postTemplate, "POST", "/api/plantillas", { name: "privada", valuationId: other.publicId, replace: true });
  assert.equal(foreign.status, 201);
  assert.notEqual((foreign.body!.data as ValuationTemplateSummary).id, id);
  const mine = (await call(jar, getTemplate, "GET", `/api/plantillas/${id}`, undefined, id)).body!.data as ValuationTemplateSummary;
  assert.deepEqual([mine.name, mine.version], ["Privada", 1]);

  for (const roleKey of ["REVISOR", "CONSULTA"]) {
    const member = await createValuationFixture();
    const memberJar = await signIn(member, roleKey);
    assert.equal((await call(memberJar, listTemplates as Handler, "GET", "/api/plantillas")).status, 403, roleKey);
    assert.equal((await call(memberJar, postTemplate, "POST", "/api/plantillas", { name: "X", valuationId: member.publicId })).status, 403, roleKey);
    // Their own firm's template, saved by someone who edits.
    const row = await prisma.plantillaAvaluo.create({
      data: { IdOrganizacion: member.organizationId, IdTipoAvaluo: (await prisma.tipoAvaluo.findFirstOrThrow()).IdTipoAvaluo, SNombre: "De su despacho" },
      select: { UIdentificadorPublico: true },
    });
    const path = `/api/plantillas/${row.UIdentificadorPublico}`;
    assert.equal((await call(memberJar, postTemplate, "POST", "/api/plantillas", { name: "De su despacho", valuationId: member.publicId, replace: true })).status, 403, roleKey);
    assert.equal((await call(memberJar, getTemplate, "GET", path, undefined, row.UIdentificadorPublico)).status, 403, roleKey);
    assert.equal((await call(memberJar, patchTemplate, "PATCH", path, { name: "Otra" }, row.UIdentificadorPublico)).status, 403, roleKey);
    assert.equal((await call(memberJar, deleteTemplate, "DELETE", path, undefined, row.UIdentificadorPublico)).status, 403, roleKey);
    const unchanged = await prisma.plantillaAvaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: row.UIdentificadorPublico }, select: { SNombre: true, BActivo: true } });
    assert.deepEqual(unchanged, { SNombre: "De su despacho", BActivo: true }, roleKey);
  }

  const anonymous = new TestCookieJar();
  assert.equal((await call(anonymous, listTemplates as Handler, "GET", "/api/plantillas")).status, 401);
  assert.equal((await call(anonymous, getTemplate, "GET", `/api/plantillas/${id}`, undefined, id)).status, 401);
});

test("a new valuation starts from the firm's template, never with the data of the valuation it came from", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const customId = await captureDocument(fixture);
  const withData = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Con datos", valuationId: fixture.publicId, includeData: true });
  assert.equal(withData.status, 201);

  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const option = catalogs.templates.find((template) => template.label === "Con datos")!;
  assert.equal(option.document, true);
  assert.equal(option.system, false);
  // The template serves another appraisal type than the one it was saved from.
  const otherType = catalogs.appraisalTypes.find((type) => type.id !== option.appraisalTypeId) ?? catalogs.appraisalTypes[0];
  const created = await call(jar, postValuation as Handler, "POST", "/api/avaluos", {
    title: "Desde plantilla",
    clientName: "Cliente nuevo",
    appraisalTypeId: otherType.id,
    propertyTypeId: catalogs.propertyTypes[0].id,
    operationTypeId: catalogs.operationTypes[0].id,
    templateId: option.id,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const publicId = (created.body!.data as { publicId: string }).publicId;

  const sections = await load(publicId, fixture.organizationId);
  const custom = sections.find((section) => section.id === customId);
  assert.ok(custom, "the firm's own section comes with the template");
  assert.deepEqual(custom.blocks[0].concepts.map((concept) => [concept.label, concept.value]), [["Plano", ""]], "the client's data stay with the original");
  assert.equal(sections.find((section) => section.id === "mercadoVenta")!.blocks.some((block) => block.id.startsWith("motor-")), false);
  const row = await prisma.avaluo.findFirstOrThrow({ where: { UIdentificadorPublico: publicId }, select: { IdPlantillaAvaluo: true, IdOrganizacion: true } });
  assert.equal(row.IdPlantillaAvaluo, option.id);
  assert.equal(row.IdOrganizacion, fixture.organizationId);

  // Another firm cannot start from it.
  const other = await createValuationFixture();
  const otherJar = await signIn(other);
  const refused = await call(otherJar, postValuation as Handler, "POST", "/api/avaluos", {
    title: "Ajeno",
    appraisalTypeId: otherType.id,
    propertyTypeId: catalogs.propertyTypes[0].id,
    operationTypeId: catalogs.operationTypes[0].id,
    templateId: option.id,
  });
  assert.equal(refused.status, 400);
  assert.equal((refused.body as { code?: string }).code, "TEMPLATE_MISSING");
});

test("QA 30 Nov: the conclusion's paragraph of one valuation starts another only when the appraiser chose it, with any option; a template of before passes it on and asks to review it", async () => {
  const secret = "Texto propio del valuador: el inmueble de la calle Inventada 45 vale por su esquina.";
  for (const options of [{}, { includeData: true }, { includeImages: true }, { includeData: true, includeImages: true }]) {
    const fixture = await createValuationFixture();
    const jar = await signIn(fixture);
    const written = (await load(fixture.publicId, fixture.organizationId)).map((section) => (section.id !== "conclusiones" ? section : {
      ...section,
      blocks: section.blocks.map((block) => ({
        ...block,
        apartados: block.apartados.map((apartado) => (apartado.id === "conclusiones-como-se-concluye"
          ? { ...apartado, title: "CONSIDERACIONES DEL VALUADOR", concepts: apartado.concepts.map((concept) => (concept.type === "paragraph" ? { ...concept, value: secret } : concept)) }
          : apartado)),
      })),
    }));
    await save(fixture, written);
    const name = JSON.stringify(options);
    const template = (await call(jar, postTemplate, "POST", "/api/plantillas", { name, valuationId: fixture.publicId, ...options })).body!.data as ValuationTemplateSummary;
    const content = ((await call(jar, getTemplate, "GET", `/api/plantillas/${template.id}`, undefined, template.id)).body!.data as { content: DocumentTemplateContent }).content;
    assert.equal(JSON.stringify(content).includes(secret), Boolean(options.includeData), `${name}: only a template «con datos» keeps it, for «Importar»`);

    const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
    const create = async () => {
      const created = await call(jar, postValuation as Handler, "POST", "/api/avaluos", {
        title: "Desde plantilla", clientName: "Cliente nuevo", appraisalTypeId: catalogs.appraisalTypes[0].id, propertyTypeId: catalogs.propertyTypes[0].id,
        operationTypeId: catalogs.operationTypes[0].id, templateId: catalogs.templates.find((item) => item.publicId === template.id)!.id,
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      return load((created.body!.data as { publicId: string }).publicId, fixture.organizationId);
    };
    const sections = await create();
    assert.doesNotMatch(JSON.stringify(sections), /Texto propio del valuador|Inventada 45/, name);
    const reasoning = sections.find((section) => section.id === "conclusiones")!.blocks.flatMap((block) => block.apartados).find((apartado) => apartado.title === "CONSIDERACIONES DEL VALUADOR");
    assert.match(reasoning!.concepts.find((concept) => concept.type === "paragraph")!.value, /^Se considera que el Valor/, "the subbloque as it was named, with the system's wording");

    // Chosen in «Textos que se lleva la plantilla»: it travels, without the client's name.
    const text = templateTexts(await load(fixture.publicId, fixture.organizationId), { names: [], places: [], folios: [] }).find((item) => item.text.includes("Texto propio"))!;
    await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { SNombreCliente: "Calle Inventada Cliente" } });
    const replaced = await call(jar, postTemplate, "POST", "/api/plantillas", { name, valuationId: fixture.publicId, replace: true, texts: [text.key], ...options });
    assert.equal(replaced.status, 200);
    assert.equal((replaced.body!.data as ValuationTemplateSummary).textsToReview, false);
    const withChosen = await create();
    assert.match(JSON.stringify(withChosen), /Texto propio del valuador/, name);
    assert.deepEqual(textsToReview(withChosen), [], "the appraiser chose it: nothing to review");

    // As the template was stored until then: without saying whose its texts are.
    const version = await prisma.versionPlantilla.findFirstOrThrow({ where: { plantillaAvaluo: { UIdentificadorPublico: template.id }, BActiva: true } });
    const { valuationTexts: _unknown, ...legacy } = JSON.parse(JSON.stringify(content)) as DocumentTemplateContent;
    const sectionsWithText = legacy.sections.map((section) => (section.id === "conclusiones" ? written.find((item) => item.id === "conclusiones")! : section));
    await prisma.versionPlantilla.update({ where: { IdVersionPlantilla: version.IdVersionPlantilla }, data: { JConfiguracionGeneral: JSON.parse(JSON.stringify({ ...legacy, sections: sectionsWithText })) } });
    const ofBefore = await create();
    assert.match(JSON.stringify(ofBefore), /Texto propio del valuador/, `${name}, of before: it still travels`);
    assert.deepEqual(textsToReview(ofBefore).map((item) => item.place), ["CONCLUSIÓN › CONSIDERACIONES DEL VALUADOR"], "and the valuation asks to review it, also when it is opened again");
    const listed = ((await call(jar, listTemplates as Handler, "GET", "/api/plantillas")).body!.data as ValuationTemplateSummary[]).find((item) => item.id === template.id)!;
    assert.deepEqual([listed.textsToReview, listed.valuationTexts], [true, null]);

    // Its texts chosen in the template's editor: what is left out no longer travels.
    const current = ((await call(jar, getTemplate, "GET", `/api/plantillas/${template.id}`, undefined, template.id)).body!.data as { content: DocumentTemplateContent }).content;
    const chosen = await call(jar, putTemplateDocument, "PUT", `/api/plantillas/${template.id}/documento`, { sections: current.sections, version: listed.version, sameSession: false, texts: [] }, template.id);
    assert.equal(chosen.status, 200, JSON.stringify(chosen.body));
    assert.equal((chosen.body!.data as ValuationTemplateSummary).textsToReview, false);
    const settled = await create();
    assert.doesNotMatch(JSON.stringify(settled), /Texto propio del valuador/, `${name}: left out in the editor`);
    assert.deepEqual(textsToReview(settled), []);
  }
});

test("a block imported from a template is saved as a copy of its own, and a block moved to another section is read back there", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const customId = await captureDocument(fixture);
  const created = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Para importar", valuationId: fixture.publicId });
  const id = (created.body!.data as ValuationTemplateSummary).id;
  const content = ((await call(jar, getTemplate, "GET", `/api/plantillas/${id}`, undefined, id)).body!.data as { content: DocumentTemplateContent }).content;
  const imported = importableBlocks(content.sections).find((item) => item.sectionId === customId)!.block;

  // Into the same valuation: the copy takes new ids, so it does not collide with the block it came from.
  const before = await load(fixture.publicId, fixture.organizationId);
  const pasted = pasteBlock(before, customId, imported, { includeData: false, includeImages: false });
  assert.equal(pasted.changed, true);
  await save(fixture, pasted.sections);
  const reloaded = await load(fixture.publicId, fixture.organizationId);
  const blocks = reloaded.find((section) => section.id === customId)!.blocks;
  assert.equal(blocks.length, 2);
  assert.notEqual(blocks[1].id, blocks[0].id);
  assert.notEqual(blocks[1].concepts[0].id, blocks[0].concepts[0].id);
  assert.deepEqual(blocks.map((block) => block.concepts[0].value), ["Planta baja", ""]);

  // The imported block goes to Consideraciones, and back: each save reads it where it is.
  const moved = moveBlockToSection(reloaded, customId, blocks[1].id, "consideraciones");
  assert.equal(moved.changed, true);
  await save(fixture, moved.sections);
  const afterMove = await load(fixture.publicId, fixture.organizationId);
  assert.deepEqual(afterMove.find((section) => section.id === customId)!.blocks.map((block) => block.id), [blocks[0].id]);
  assert.equal(afterMove.find((section) => section.id === "consideraciones")!.blocks.at(-1)!.id, blocks[1].id);
  const back = moveBlockToSection(afterMove, "consideraciones", blocks[1].id, customId);
  await save(fixture, back.sections);
  const afterBack = await load(fixture.publicId, fixture.organizationId);
  assert.deepEqual(afterBack.find((section) => section.id === customId)!.blocks.map((block) => block.id), [blocks[0].id, blocks[1].id]);
  assert.equal(afterBack.find((section) => section.id === "consideraciones")!.blocks.some((block) => block.id === blocks[1].id), false);
  assert.equal(afterBack.find((section) => section.id === customId)!.blocks[1].concepts[0].label, "Plano");
});

type Detail = ValuationTemplateSummary & { content: DocumentTemplateContent };

test("«Nueva plantilla» starts as a new valuation does, the editor saves it without the client's data, and valuations, «Importar», «Duplicar» and «Datos» read it", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const house = catalogs.propertyTypes.find((type) => type.key === "CASA_HABITACION")!;
  const appraisalType = catalogs.appraisalTypes[0];

  const created = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Desde cero", description: "Casas", appraisalTypeId: appraisalType.id, propertyTypeId: house.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const summary = created.body!.data as ValuationTemplateSummary;
  assert.equal(summary.version, 1);
  assert.deepEqual(summary.appraisalType, { id: appraisalType.id, name: appraisalType.label });
  assert.equal(summary.propertyType?.key, "CASA_HABITACION");
  assert.equal(summary.includeImages, false, "a new template has no pictures");
  assert.equal((await call(jar, postTemplate, "POST", "/api/plantillas", { name: "desde CERO", appraisalTypeId: appraisalType.id })).status, 409);
  assert.equal((await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Tipo raro", appraisalTypeId: 999_999 })).status, 400);

  // It starts with the sections a new valuation has, each with a block to add to.
  const opened = (await call(jar, getTemplate, "GET", `/api/plantillas/${summary.id}`, undefined, summary.id)).body!.data as Detail;
  const ids = opened.content.sections.map((section) => section.id);
  for (const id of ["caratula", "datosGenerales", "consideraciones", "costos", "mercadoVenta", "conclusiones"]) assert.ok(ids.includes(id), id);
  assert.ok(opened.content.sections.every((section) => section.blocks.length > 0));
  assert.equal(opened.content.propertyTypeKey, "CASA_HABITACION");

  // The editor adds a block of the appraiser's own and types a datum of a client.
  const edited = opened.content.sections.map((section): AppSection => {
    if (section.id === "consideraciones") {
      const block: Block = {
        id: "plantilla-bloque-fracc", title: "CONDICIONES DEL FRACCIONAMIENTO", sectionLabel: "", enabled: true, required: false,
        concepts: [{ id: "plantilla-c-barda", label: "Barda", value: "Barda perimetral y caseta de vigilancia.", type: "longText", enabled: true }],
        apartados: [], tables: [], images: [],
      };
      return { ...section, blocks: [...section.blocks, block] };
    }
    if (section.id === "datosGenerales") {
      return { ...section, blocks: [{ ...section.blocks[0], concepts: [{ id: "plantilla-c-solicitante", label: "Solicitante", value: "Cliente Inventado S.A.", type: "text", enabled: true }] }] };
    }
    return section;
  });
  const put = (body: unknown) => call(jar, putTemplateDocument, "PUT", `/api/plantillas/${summary.id}/documento`, body, summary.id);
  // A template just created completes its version 1; another session adds one.
  const first = await put({ sections: edited, version: 1, sameSession: true });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal((first.body!.data as ValuationTemplateSummary).version, 1);
  const second = await put({ sections: edited, version: 1, sameSession: false });
  assert.equal((second.body!.data as ValuationTemplateSummary).version, 2);
  const again = await put({ sections: edited, version: 2, sameSession: true });
  assert.equal((again.body!.data as ValuationTemplateSummary).version, 2, "autosave does not pile up versions");
  assert.equal(await prisma.versionPlantilla.count({ where: { plantillaAvaluo: { UIdentificadorPublico: summary.id } } }), 2);
  // Someone else saved meanwhile: refused, not undone.
  const stale = await put({ sections: edited, version: 1, sameSession: true });
  assert.equal(stale.status, 409);
  assert.match(stale.body!.error ?? "", /versión 2/);
  assert.equal((await put({ sections: [], version: 2 })).status, 400);

  const stored = (await call(jar, getTemplate, "GET", `/api/plantillas/${summary.id}`, undefined, summary.id)).body!.data as Detail;
  const considerations = stored.content.sections.find((section) => section.id === "consideraciones")!;
  assert.equal(considerations.blocks.at(-1)!.concepts[0].value, "Barda perimetral y caseta de vigilancia.", "the appraiser's texts stay");
  assert.equal(stored.content.sections.find((section) => section.id === "datosGenerales")!.blocks[0].concepts[0].value, "", "the client's data never");
  assert.equal(stored.containsData, false);
  assert.equal(stored.content.propertyTypeKey, "CASA_HABITACION", "a save keeps what it is meant for");

  // A new valuation created from it comes with the edited structure; «Importar» offers its block.
  const option = (await getValuationCreationCatalogs(fixture.organizationId)).templates.find((template) => template.publicId === summary.id)!;
  assert.equal(option.propertyTypeId, house.id, "creating from it proposes its kind of property");
  const valuation = await call(jar, postValuation as Handler, "POST", "/api/avaluos", {
    title: "Casa desde plantilla", clientName: "Otra persona", appraisalTypeId: appraisalType.id, propertyTypeId: house.id,
    operationTypeId: catalogs.operationTypes[0].id, templateId: option.id,
  });
  assert.equal(valuation.status, 201, JSON.stringify(valuation.body));
  const sections = await load((valuation.body!.data as { publicId: string }).publicId, fixture.organizationId);
  const block = sections.find((section) => section.id === "consideraciones")!.blocks.find((item) => item.title === "CONDICIONES DEL FRACCIONAMIENTO");
  // Opened untouched, nothing changes: its construction tables were stored as the capture (24 nov 2026).
  const construction = sections.find((section) => section.id === "construccion")!;
  const costs = await getCostCalculation((valuation.body!.data as { publicId: string }).publicId, fixture.organizationId);
  assert.equal(withConstructionTables(construction, costs), construction, "no «Cambios pendientes» on opening");
  assert.ok(block, "the block added in the template editor");
  assert.equal(block.concepts[0].value, "Barda perimetral y caseta de vigilancia.");
  assert.ok(importableBlocks(stored.content.sections).some((item) => item.block.title === "CONDICIONES DEL FRACCIONAMIENTO"));

  // «Duplicar»: a template of its own, version 1, with the same document and type.
  const copy = await call(jar, duplicateTemplate, "POST", `/api/plantillas/${summary.id}/duplicar`, { name: "Desde cero (copia)" }, summary.id);
  assert.equal(copy.status, 201, JSON.stringify(copy.body));
  const copied = copy.body!.data as ValuationTemplateSummary;
  assert.equal(copied.version, 1);
  assert.equal(copied.propertyType?.key, "CASA_HABITACION");
  const copyDetail = (await call(jar, getTemplate, "GET", `/api/plantillas/${copied.id}`, undefined, copied.id)).body!.data as Detail;
  assert.deepEqual(copyDetail.content.sections, stored.content.sections);
  assert.equal((await call(jar, duplicateTemplate, "POST", `/api/plantillas/${summary.id}/duplicar`, { name: "DESDE CERO" }, summary.id)).status, 409);

  // «Datos»: another kind of valuation, any kind of property; the version stays.
  const otherType = catalogs.appraisalTypes.find((type) => type.id !== appraisalType.id) ?? appraisalType;
  const patched = await call(jar, patchTemplate, "PATCH", `/api/plantillas/${copied.id}`, { name: "Copia hipotecaria", appraisalTypeId: otherType.id, propertyTypeId: null }, copied.id);
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  const renamed = patched.body!.data as ValuationTemplateSummary;
  assert.deepEqual([renamed.name, renamed.appraisalType.id, renamed.propertyType, renamed.version], ["Copia hipotecaria", otherType.id, null, 1]);

  // Another firm cannot edit or duplicate it.
  const other = await createValuationFixture();
  const otherJar = await signIn(other);
  assert.equal((await call(otherJar, putTemplateDocument, "PUT", `/api/plantillas/${summary.id}/documento`, { sections: edited, version: 2 }, summary.id)).status, 404);
  assert.equal((await call(otherJar, duplicateTemplate, "POST", `/api/plantillas/${summary.id}/duplicar`, { name: "Ajena" }, summary.id)).status, 404);
  // A role that does not edit valuations is refused.
  const viewer = await createValuationFixture();
  const viewerJar = await signIn(viewer, "CONSULTA");
  assert.equal((await call(viewerJar, postTemplate, "POST", "/api/plantillas", { name: "No", appraisalTypeId: appraisalType.id })).status, 403);
});

test("a machinery template starts with the real estate sections hidden, as a machinery valuation does", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const machinery = catalogs.propertyTypes.find((type) => type.key === "MAQUINARIA_EQUIPO")!;
  const created = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Maquinaria", appraisalTypeId: catalogs.appraisalTypes[0].id, propertyTypeId: machinery.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = (created.body!.data as ValuationTemplateSummary).id;
  const detail = (await call(jar, getTemplate, "GET", `/api/plantillas/${id}`, undefined, id)).body!.data as Detail;
  const enabled = (sectionId: string) => detail.content.sections.find((section) => section.id === sectionId)?.enabled;
  assert.equal(enabled("terreno"), false);
  assert.equal(enabled("costos"), true);
});

/**
 * Video 9.11 (14:38): the templates Álvaro shapes are given to the appraisers'
 * firms as theirs, «no llevan datos… la estructura, los conceptos». The
 * operator's `pnpm templates:share` copies them; another firm still never
 * reads one of its own.
 */
test("video 9.11: a firm's template is given to another as its own, without data or images; one of that name stays", async () => {
  const origin = await createValuationFixture();
  const jar = await signIn(origin);
  const customId = await captureDocument(origin);
  const saved = await call(jar, postTemplate, "POST", "/api/plantillas", { name: "Casa base inventada", valuationId: origin.publicId, includeData: true, includeImages: true });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  const templateId = (saved.body!.data as ValuationTemplateSummary).id;

  const receiver = await createValuationFixture();
  await signIn(receiver);
  const copied = await copyTemplateToOrganization({ templatePublicId: templateId, fromOrganizationId: origin.organizationId, toOrganizationId: receiver.organizationId });
  assert.equal(copied.status, "copied");
  const option = (await getValuationCreationCatalogs(receiver.organizationId)).templates.find((template) => template.label === "Casa base inventada");
  assert.ok(option?.document, "the receiving firm starts valuations from it");
  const row = await prisma.plantillaAvaluo.findFirstOrThrow({
    where: { IdOrganizacion: receiver.organizationId, SNombre: "Casa base inventada" },
    select: { versiones: { select: { JConfiguracionGeneral: true, IdUsuarioCreador: true } } },
  });
  const content = row.versiones[0].JConfiguracionGeneral as unknown as DocumentTemplateContent;
  assert.equal(row.versiones[0].IdUsuarioCreador, receiver.user.id);
  assert.equal(content.includeData, false);
  assert.equal(content.includeImages, false);
  assert.equal(content.coverImage, undefined, "the cover's file is the first firm's");
  const custom = content.sections.find((section) => section.id === customId)!;
  assert.deepEqual(custom.blocks[0].concepts.map((concept) => [concept.label, concept.value]), [["Plano", ""]], "the structure and the concepts, without the data");
  assert.ok(content.sections.every((section) => section.blocks.every((block) => !block.images.length)));

  // Given again: the firm keeps the one it has. And the origin's own template stays private to the origin.
  assert.deepEqual(await copyTemplateToOrganization({ templatePublicId: templateId, fromOrganizationId: origin.organizationId, toOrganizationId: receiver.organizationId }), { status: "name-taken", name: "Casa base inventada" });
  assert.deepEqual(await copyTemplateToOrganization({ templatePublicId: templateId, fromOrganizationId: receiver.organizationId, toOrganizationId: origin.organizationId }), { status: "not-found" });
});

test("a valuation starts from a base template of the Provider: its structure without data, all of it adaptable; another firm's template is not found", async (t) => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const typeOf = (key: string) => catalogs.propertyTypes.find((type) => type.key?.toUpperCase() === key)?.id ?? catalogs.propertyTypes[0].id;
  const create = (body: Record<string, unknown>) => call(jar, postValuation as Handler, "POST", "/api/avaluos", {
    title: "Casa inventada",
    clientName: "Cliente Inventado",
    appraisalTypeId: catalogs.appraisalTypes[0].id,
    propertyTypeId: catalogs.propertyTypes[0].id,
    operationTypeId: catalogs.operationTypes[0].id,
    ...body,
  });

  // The system's structure, whatever files the repository holds: the next test starts one from a file.
  const files = { ...storedBaseTemplateFiles };
  Object.assign(storedBaseTemplateFiles, { TERRENO_URBANO_CONSTRUCCION: null, EQUIPO_MAQUINARIA: null });
  t.after(() => Object.assign(storedBaseTemplateFiles, files));
  for (const [baseTemplate, appraisalClass, essence, kind] of [
    ["TERRENO_URBANO_CONSTRUCCION", "INMUEBLE", "Casa habitación", "CASA_HABITACION"],
    ["EQUIPO_MAQUINARIA", "MAQUINARIA", "Retroexcavadora", "MAQUINARIA_EQUIPO"],
  ] as const) {
    const created = await create({ baseTemplate, appraisalClass, essence, propertyTypeId: typeOf(kind) });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const publicId = (created.body!.data as { publicId: string }).publicId;
    const sections = await load(publicId, fixture.organizationId);
    const row = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId }, select: { IdPlantillaAvaluo: true } });
    assert.equal(row.IdPlantillaAvaluo, null, "a base template is the platform's, not a template of the firm");
    // Outside the carátula (which takes this valuation's own title, client, date and signer) nothing is written.
    const written = sections.filter((section) => section.id !== "caratula").flatMap((section) => section.blocks.filter((block) => !block.id.startsWith("motor-"))
      .flatMap((block) => [block, ...block.apartados]).flatMap((container) => [
        ...container.concepts.filter((concept) => concept.value.trim() && !concept.calculationKey).map((concept) => `${section.id} › ${concept.label}: ${concept.value}`),
        ...container.images.filter((image) => image.src.trim()).map((image) => `${section.id} › ${image.title}`),
      ]));
    assert.deepEqual(written, [], baseTemplate);
    const caratula = sections.find((section) => section.id === "caratula")!;
    assert.ok(caratula.blocks.length > 2, `${baseTemplate}: the carátula's structure`);

    // The appraiser adapts it all: renames, removes and adds, and captures his own information.
    const adapted = sections.map((section): AppSection => section.id === "consideraciones"
      ? { ...section, title: "MIS CONSIDERACIONES", titleEdited: true, blocks: [{ ...section.blocks[0], title: "PROPIAS", apartados: [], concepts: [{ id: "propio-1", label: "Nota propia", value: "Información capturada por el valuador", enabled: true }] }] }
      : section);
    await save({ ...fixture, publicId }, [...adapted, createCustomSection()], publicId);
    const reread = (await load(publicId, fixture.organizationId)).find((section) => section.id === "consideraciones")!;
    assert.equal(reread.title, "MIS CONSIDERACIONES");
    assert.deepEqual(reread.blocks.map((block) => [block.title, block.apartados.length, block.concepts.map((concept) => concept.value)]), [["PROPIAS", 0, ["Información capturada por el valuador"]]]);
  }

  // Templates are not shared between accounts: another firm's id is not found.
  const other = await createValuationFixture();
  const foreign = await prisma.plantillaAvaluo.create({
    data: { IdOrganizacion: other.organizationId, IdTipoAvaluo: catalogs.appraisalTypes[0].id, SNombre: "De otra cuenta" },
    select: { IdPlantillaAvaluo: true },
  });
  const refused = await create({ templateId: foreign.IdPlantillaAvaluo });
  assert.equal(refused.status, 400);
  assert.equal((refused.body as { code?: string }).code, "TEMPLATE_MISSING");
  assert.equal((await create({ baseTemplate: "PLANTILLA_INVENTADA" })).status, 400, "only the two base templates");
});

/** Where the export of the invented template is kept for the unit tests and the screenshots (`UPDATE_BASE_TEMPLATE_FIXTURE=1` writes it again). */
const BASE_TEMPLATE_FIXTURE = join(__dirname, "..", "fixtures", "plantilla-base-ejemplo.json");

/**
 * A firm's template as the client prepared his: the structure of a machinery
 * valuation with dots as filling, captured data, a short legend and a
 * paragraph with figures, a reference table, a table that classifies its rows
 * (type and unit) with sample values, one of marks «X» with its note, a
 * formula, pictures, a page of the calculation and a column header written
 * with symbols the PDF's fonts lack. All of it invented.
 */
function inventedFirmTemplate(): AppSection[] {
  const table = {
    id: "tbl-coeficientes",
    title: "COEFICIENTES DE DEPRECIACIÓN",
    version: 2,
    columns: [{ id: "col-estado", name: "Estado" }, { id: "col-alfa", name: "Coeficiente \u{1D6FC}" }, { id: "col-vida", name: "Vida \uF0B7 años" }, { id: "col-total", name: "\u03A3 Total" }],
    rows: [
      { id: "row-1", cells: { "col-estado": { kind: "value", value: "Nuevo" }, "col-alfa": { kind: "value", value: "0.9876" }, "col-vida": { kind: "value", value: "15" }, "col-total": { kind: "value", value: "" } } },
      { id: "row-2", cells: { "col-estado": { kind: "value", value: "Usado" }, "col-alfa": { kind: "value", value: "0.4321" }, "col-vida": { kind: "value", value: "......" }, "col-total": { kind: "value", value: "" } } },
      {
        id: "row-3",
        cells: {
          "col-estado": { kind: "value", value: "Suma" },
          "col-alfa": { kind: "formula", formula: { expression: { type: "binary", operator: "+", left: { type: "operand", operand: { type: "cell", rowId: "row-1", columnId: "col-alfa" } }, right: { type: "operand", operand: { type: "cell", rowId: "row-2", columnId: "col-alfa" } } } } },
          "col-vida": { kind: "value", value: "" },
          "col-total": { kind: "value", value: "" },
        },
      },
    ],
    schema: { zones: [], columnPresentation: { "col-alfa": { width: 140, align: "right" } }, notes: [{ position: "bottom", text: "Fuente: tabla de pruebas", small: true }] },
    enabled: true,
  } as unknown as TableContent;
  const cell = (value: string) => ({ kind: "value", value });
  const works = {
    id: "tbl-obras", title: "OBRAS DE PRUEBA (O.A., O.B.)", version: 2, enabled: true,
    columns: [{ id: "n", name: "#" }, { id: "tipo", name: "Tipo" }, { id: "desc", name: "Descripción" }, { id: "unidad", name: "Unidad" }, { id: "cant", name: "Cant." }, { id: "estado", name: "Conservación" }],
    rows: [
      { id: "obra-1", cells: { n: cell("1"), tipo: cell("O.A."), desc: cell("."), unidad: cell("Pieza"), cant: cell("77"), estado: cell("Nuevo") } },
      { id: "obra-2", cells: { n: cell("2"), tipo: cell("O.B."), desc: cell("."), unidad: cell("m²"), cant: cell("9"), estado: cell("Normal") } },
    ],
  } as unknown as TableContent;
  const grades = {
    id: "tbl-calificacion", title: "CALIFICACIÓN DE PRUEBA", version: 2, enabled: true,
    columns: [{ id: "equipo", name: "Equipo" }, { id: "g8", name: "8" }, { id: "g9", name: "9" }],
    rows: [
      { id: "cal-motor", cells: { equipo: cell("MOTOR"), g8: cell(""), g9: cell("X") } },
      { id: "cal-chasis", cells: { equipo: cell("CHASIS"), g8: cell("X"), g9: cell("") } },
    ],
    schema: { zones: [], notes: [{ position: "bottom", text: "CALIFICACIÓN DE PRUEBA: 8 (BUENA)." }] },
  } as unknown as TableContent;
  const legacyTable: TableContent = { id: "tbl-medidas", title: "MEDIDAS", columns: ["Lado", "Metros"], rows: [["Norte", "12.50"], ["Sur", "98,765.43"]], enabled: true };
  const custom = createCustomSection();
  const own: AppSection = {
    ...custom,
    title: "FICHA TÉCNICA",
    titleEdited: true,
    blocks: [{
      ...custom.blocks[0],
      title: "FICHA TÉCNICA DEL EQUIPO",
      pageBreak: "new-page",
      concepts: [
        { id: "ficha-marca", label: "Marca", value: "..........", type: "text", enabled: true },
        { id: "ficha-serie", label: "Número de serie", value: "SERIE-INVENTADA-001", type: "text", enabled: true },
        { id: "ficha-leyenda", label: "", value: "<b><i>•Bitácora de mantenimiento del equipo</i></b>", type: "paragraph", enabled: true },
        { id: "ficha-parrafo", label: "", value: "Párrafo inventado con 3 cifras de un bien.", type: "paragraph", enabled: true },
        { id: "ficha-formula", label: "Depreciación", value: "D = VRN \u00d7 (1 - \u{1D6FC})", type: "paragraph", formulaDisplay: { size: "large", align: "center", legend: "Donde: VRN es el valor inventado" }, enabled: true },
        { id: "ficha-estado", label: "Estado", value: "Bueno", type: "list", options: ["Bueno", "Regular", "Malo"], enabled: true },
      ],
      tables: [table, legacyTable, works, grades],
      images: [{ id: "ficha-foto", title: "IMG_0001.jpg", src: "https://deposito-inventado.s3.amazonaws.com/org-1/foto-inventada.jpg", captionText: "Vista inventada del equipo", captionEnabled: true, layoutWidth: "full", enabled: true }],
    }],
  };
  // The system's structure, asked for without a stored file, is what «Nueva plantilla» starts a machinery template with.
  const sections = baseTemplateSections("EQUIPO_MAQUINARIA", undefined, undefined, null).map((section): AppSection => {
    const filled = {
      ...section,
      blocks: section.blocks.map((block) => ({
        ...block,
        concepts: block.concepts.map((concept, index) => ({ ...concept, value: index % 2 ? "......" : `Dato inventado ${index}` })),
        ...(block.id === "caratula-company-header" ? { valueTitle: "VALOR DE LA MÁQUINA INVENTADA", headerData: { hidden: ["rfc" as const], own: ["nombre" as const], nombre: "Despacho Inventado" } } : {}),
      })),
    };
    if (section.id === "caratula") return { ...filled, documentTitle: "DICTAMEN DE LA MÁQUINA INVENTADA", workingNotes: [{ id: "apunte", src: "/api/archivos/apunte-inventado", title: "Apunte inventado" }] };
    if (section.id === "mercadoVenta") {
      return { ...filled, blocks: [...filled.blocks, { id: "motor-mercado-maquinaria-1", title: "COMPARABLES", sectionLabel: "", enabled: true, required: false, concepts: [{ id: "motor-c", label: "Valor unitario", value: "8,500.00", enabled: true }], apartados: [], tables: [], images: [] }] };
    }
    return filled;
  });
  const conclusion = sections.findIndex((section) => section.id === "conclusion");
  return [...sections.slice(0, conclusion), own, ...sections.slice(conclusion)];
}

/** A valuation of a new firm started from a base template, as «Crear avalúo» starts it. */
async function startFromBaseTemplate(baseTemplate: "TERRENO_URBANO_CONSTRUCCION" | "EQUIPO_MAQUINARIA") {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const machinery = baseTemplate === "EQUIPO_MAQUINARIA";
  const kind = machinery ? "MAQUINARIA_EQUIPO" : "CASA_HABITACION";
  const created = await call(jar, postValuation as Handler, "POST", "/api/avaluos", {
    title: machinery ? "Torno de prueba" : "Casa de prueba", clientName: "Cliente de Prueba", appraisalTypeId: catalogs.appraisalTypes[0].id,
    propertyTypeId: (catalogs.propertyTypes.find((type) => type.key?.toUpperCase() === kind) ?? catalogs.propertyTypes[0]).id, operationTypeId: catalogs.operationTypes[0].id,
    baseTemplate, appraisalClass: machinery ? "MAQUINARIA" : "INMUEBLE", essence: machinery ? "Torno" : "Casa habitación",
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const publicId = (created.body!.data as { publicId: string }).publicId;
  return { fixture, publicId, sections: await load(publicId, fixture.organizationId) };
}

test("the client's own template becomes a base template: exported from the database as a structure, kept in a file and started from, without any of its data", async () => {
  const origin = await createValuationFixture();
  const catalogs = await getValuationCreationCatalogs(origin.organizationId);
  const source = inventedFirmTemplate();
  const name = `PLANTILLA BASE INVENTADA ${origin.publicId.slice(0, 8)}`;
  const template = await prisma.plantillaAvaluo.create({
    data: {
      IdOrganizacion: origin.organizationId,
      IdTipoAvaluo: catalogs.appraisalTypes[0].id,
      SNombre: name,
      versiones: { create: { IdUsuarioCreador: origin.user.id, INumeroVersion: 1, BPublicada: true, DFechaPublicacion: new Date(), JConfiguracionGeneral: { format: 1, includeData: true, includeImages: true, propertyTypeKey: "MAQUINARIA_EQUIPO", sections: source } as object } },
    },
    select: { UIdentificadorPublico: true, DFechaModificacion: true },
  });

  const folder = mkdtempSync(join(tmpdir(), "plantilla-base-"));
  const script = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "scripts/ops/exportar-plantilla-base.ts", ...args], { cwd: join(__dirname, "..", ".."), encoding: "utf8" });

  // The list finds it, by firm, and tells it holds data and a picture.
  const listed = script("--listar", "--org", String(origin.organizationId));
  assert.equal(listed.status, 0, listed.stderr);
  const line = listed.stdout.split("\n").find((row) => row.includes(template.UIdentificadorPublico))!.split("\t");
  assert.deepEqual(line.slice(4), [String(source.length), String(source.reduce((total, section) => total + section.blocks.length, 0)), "sí", "1", name]);

  // Exported by its exact name, to a file; the texts to ask about, to another one.
  const file = join(folder, "exportada.json");
  const doubtsFile = join(folder, "dudas.json");
  const exported = script("--plantilla", name, "--org", String(origin.organizationId), "--salida", file, "--textos-dudosos", doubtsFile);
  assert.equal(exported.status, 0, exported.stderr);
  assert.equal(exported.stdout, "", "with --salida nothing is printed");
  const text = readFileSync(file, "utf8");
  // No datum of the source, nor its sample values: the quantities, the states, the marks «X» and the note of the table.
  for (const datum of ["nventad", "98,765.43", "0.9876", "12.50", "SERIE-", "s3.amazonaws", "IMG_0001", "8,500.00", "/api/archivos", "\"Normal\"", "\"77\"", "CALIFICACIÓN DE PRUEBA: 8"]) {
    assert.ok(!text.includes(datum), `the export holds «${datum}»`);
  }
  assert.match(exported.stderr, /Conservado por decisión del operador: 0 marcas «X» \(sin --conservar-marcas\), 0 notas de tabla \(sin --conservar-notas\)/);
  const result = JSON.parse(text) as {
    origen: { nombre: string; tipoDeBien: string };
    valoresDeMuestra: { marcas: boolean; notas: boolean };
    reporte: {
      conteo: Record<string, number>; quitado: Record<string, number>;
      conservado: {
        conteo: Record<string, number>; porDecisionDelOperador: { marcasX: number; notasDeTabla: number };
        textos: Array<{ regla: string; ubicacion: string; texto: string }>; rellenoPorUbicacion: Array<{ ubicacion: string; conceptos: number; celdas: number }>;
      };
      porConsultar: Array<{ tipo: string; ubicacion: string; texto?: unknown }>;
      caracteresRaros: Array<{ codigo: string; ubicacion: string; campo: string }>;
    };
    plantilla: DocumentTemplateContent;
  };
  assert.equal(result.origen.nombre, name);
  assert.equal(result.origen.tipoDeBien, "MAQUINARIA_EQUIPO");
  assert.equal(result.reporte.conteo.secciones, source.length);
  assert.equal(result.reporte.conteo.bloques, source.reduce((total, section) => total + section.blocks.length, 0) - 1, "without the page of the calculation");
  assert.equal(result.reporte.quitado.bloquesDelCalculo, 1);
  assert.equal(result.reporte.quitado.imagenesConArchivo, 1);
  assert.ok(result.reporte.quitado.conceptosConTexto > 5);
  // What is written and emptied is listed to be asked, without its text; the marks and the notes say how they are kept.
  const doubtKinds = result.reporte.porConsultar.map((doubt) => doubt.tipo).sort();
  assert.deepEqual(doubtKinds.filter((kind) => kind !== "Tabla con celdas escritas" && kind !== "Relleno no conservado"), [
    "Fórmula mostrada", "Marcas «X»", "Notas de tabla", "Notas de tabla", "Párrafo", "Título del documento", "Título del recuadro del valor",
  ]);
  assert.ok(doubtKinds.includes("Tabla con celdas escritas"));
  assert.ok(result.reporte.porConsultar.every((doubt) => doubt.texto === undefined));
  assert.match(readFileSync(doubtsFile, "utf8"), /Párrafo inventado con 3 cifras de un bien/, "the texts to ask about go apart");
  // What the structure keeps written, one by one: the legend, the types and the units; the filler, by place.
  assert.deepEqual(result.valoresDeMuestra, { marcas: false, notas: false });
  assert.deepEqual(result.reporte.conservado.porDecisionDelOperador, { marcasX: 0, notasDeTabla: 0 });
  assert.deepEqual(result.reporte.conservado.textos.map((kept) => [kept.regla, kept.texto]), [
    ["Párrafo corto sin cifras (leyenda)", "<b><i>•Bitácora de mantenimiento del equipo</i></b>"],
    ["Clave en una columna «Tipo»", "O.A."], ["Unidad en una columna «Unidad»", "Pieza"],
    ["Clave en una columna «Tipo»", "O.B."], ["Unidad en una columna «Unidad»", "m²"],
  ]);
  assert.ok(result.reporte.conservado.conteo.conceptosDeRelleno > 5 && result.reporte.conservado.conteo.celdasDeRelleno === 3, JSON.stringify(result.reporte.conservado.conteo));
  assert.ok(result.reporte.conservado.rellenoPorUbicacion.some((place) => place.ubicacion.includes("FICHA TÉCNICA DEL EQUIPO") && place.conceptos === 1 && place.celdas === 3));
  // The names of the rows: the system's tables («T-1», «IE-1»…) and the firm's four.
  assert.equal(result.reporte.conservado.conteo.nombresDeRenglon, 15);
  // The symbols outside Latin-1 and basic Greek, with where they are; sigma is Greek.
  assert.deepEqual(result.reporte.caracteresRaros.map((found) => [found.codigo, found.ubicacion.split(" › ").slice(-2).join(" › ")]), [
    ["U+1D6FC", "Tabla «COEFICIENTES DE DEPRECIACIÓN» › Columna 2"],
    ["U+F0B7", "Tabla «COEFICIENTES DE DEPRECIACIÓN» › Columna 3"],
  ]);

  // The structure the client wants stays: titles, order, columns, widths, formulas, formats, options, page breaks, what he hid.
  const own = result.plantilla.sections.find((section) => section.title === "FICHA TÉCNICA")!;
  assert.equal(result.plantilla.sections.indexOf(own), source.findIndex((section) => section.title === "FICHA TÉCNICA"));
  const [block] = own.blocks;
  assert.equal(block.pageBreak, "new-page");
  assert.deepEqual(block.concepts.map((concept) => [concept.label, concept.type, concept.value]), [
    ["Marca", "text", ".........."], ["Número de serie", "text", ""], ["", "paragraph", "<b><i>•Bitácora de mantenimiento del equipo</i></b>"], ["", "paragraph", ""],
    ["Depreciación", "paragraph", ""], ["Estado", "list", ""],
  ]);
  assert.deepEqual(block.concepts[5].options, ["Bueno", "Regular", "Malo"]);
  assert.deepEqual(block.concepts[4].formulaDisplay, { size: "large", align: "center" });
  type Grid = { columns: Array<{ id: string; name: string }>; rows: Array<{ id: string; cells: Record<string, { kind: string; value?: string }> }>; schema: Record<string, unknown> };
  const grid = (item: Grid) => item.rows.map((row) => item.columns.map((column) => row.cells[column.id].value));
  const [coefficients, measures, works, grades] = block.tables as unknown as [Grid, TableContent, Grid, Grid];
  assert.deepEqual(grid(works), [["1", "O.A.", ".", "Pieza", "", ""], ["2", "O.B.", ".", "m²", "", ""]], "the type and the unit classify the row; its quantity and its state are sample values");
  assert.deepEqual(grid(grades), [["MOTOR", "", ""], ["CHASIS", "", ""]]);
  assert.equal(grades.schema.notes, undefined);
  assert.deepEqual(coefficients.columns.map((column) => column.name), ["Estado", "Coeficiente \u{1D6FC}", "Vida \uF0B7 años", "\u03A3 Total"]);
  assert.deepEqual(coefficients.rows.map((row) => [row.id, row.cells["col-estado"].value, row.cells["col-alfa"].kind, row.cells["col-alfa"].value]), [
    ["row-1", "Nuevo", "value", ""], ["row-2", "Usado", "value", ""], ["row-3", "Suma", "formula", undefined],
  ], "the rows stay with their names, so the formula still reads them; what was written in them goes");
  assert.equal(coefficients.rows[1].cells["col-vida"].value, "......", "the filler stays where it was");
  assert.deepEqual(coefficients.schema.columnPresentation, { "col-alfa": { width: 140, align: "right" } });
  assert.equal(coefficients.schema.notes, undefined);
  assert.deepEqual([measures.columns, measures.rows], [["Lado", "Metros"], [["Norte", ""], ["Sur", ""]]]);
  assert.deepEqual(block.images.map((image) => [image.title, image.src, image.captionText, image.layoutWidth]), [["", "", undefined, "full"]], "the place of the picture, without it");
  const header = result.plantilla.sections[0].blocks.find((item) => item.id === "caratula-company-header")!;
  assert.deepEqual([header.headerData, header.valueTitle], [{ hidden: ["rfc"] }, undefined]);
  // Nor the dots written in that block: its title, address, phone and email are data of each valuation, checked when it is saved.
  assert.deepEqual(header.concepts.map((concept) => concept.value).filter(Boolean), []);
  assert.deepEqual(result.plantilla.sections.map((section) => [section.id, section.enabled]), source.map((section) => [section.id, section.enabled]), "the sections, their order and the hidden ones");

  // Reading a template writes nothing.
  const after = await prisma.plantillaAvaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: template.UIdentificadorPublico }, select: { DFechaModificacion: true, versiones: { select: { JConfiguracionGeneral: true } } } });
  assert.equal(after.DFechaModificacion.getTime(), template.DFechaModificacion.getTime());
  assert.equal(JSON.stringify(after.versiones.map((version) => version.JConfiguracionGeneral)).includes("SERIE-INVENTADA-001"), true);

  // By a decision of the operator, the marks «X» and the notes stay: the file records it and the report counts them.
  const decided = join(folder, "exportada-con-muestra.json");
  const withSample = script("--plantilla", name, "--org", String(origin.organizationId), "--salida", decided, "--conservar-marcas", "--conservar-notas");
  assert.equal(withSample.status, 0, withSample.stderr);
  assert.match(withSample.stderr, /Conservado por decisión del operador: 2 marcas «X» \(--conservar-marcas\), 2 notas de tabla \(--conservar-notas\)/);
  const decidedText = readFileSync(decided, "utf8");
  const sampled = JSON.parse(decidedText) as typeof result;
  assert.deepEqual(sampled.valoresDeMuestra, { marcas: true, notas: true });
  assert.deepEqual(sampled.reporte.conservado.porDecisionDelOperador, { marcasX: 2, notasDeTabla: 2 });
  assert.deepEqual(sampled.reporte.conservado.textos.filter((kept) => kept.regla.includes("decisión del operador")).map((kept) => kept.texto), ["Fuente: tabla de pruebas", "X", "X", "CALIFICACIÓN DE PRUEBA: 8 (BUENA)."]);
  const sampledGrades = sampled.plantilla.sections.find((section) => section.title === "FICHA TÉCNICA")!.blocks[0].tables[3] as unknown as Grid;
  assert.deepEqual(grid(sampledGrades), [["MOTOR", "", "X"], ["CHASIS", "X", ""]]);
  assert.deepEqual(sampledGrades.schema.notes, [{ position: "bottom", text: "CALIFICACIÓN DE PRUEBA: 8 (BUENA)." }]);
  for (const datum of ["nventad", "98,765.43", "0.9876", "SERIE-", "\"Normal\"", "\"77\""]) assert.ok(!decidedText.includes(datum), `the export with the sample holds «${datum}»`);
  if (process.env.UPDATE_BASE_TEMPLATE_FIXTURE) copyFileSync(decided, BASE_TEMPLATE_FIXTURE);

  // Nothing kept may read like a contact, an address, a file or an amount: the export stops and says where.
  const risky = await prisma.plantillaAvaluo.create({
    data: {
      IdOrganizacion: origin.organizationId,
      IdTipoAvaluo: catalogs.appraisalTypes[0].id,
      SNombre: `${name} CON CONTACTO`,
      versiones: { create: { IdUsuarioCreador: origin.user.id, INumeroVersion: 1, BPublicada: true, DFechaPublicacion: new Date(), JConfiguracionGeneral: { format: 1, includeData: true, includeImages: true, sections: source.map((section) => (section.title !== "FICHA TÉCNICA" ? section : {
        ...section,
        blocks: section.blocks.map((item) => ({
          ...item,
          concepts: [...item.concepts, { id: "ficha-contacto", label: "", value: "Informes: pruebas@example.com", type: "paragraph", enabled: true }],
          tables: item.tables.map((one) => (one.id === "tbl-calificacion" ? { ...one, schema: { zones: [], notes: [{ position: "bottom", text: "Costo de prueba: $1,234.00" }] } } : one)),
        })),
      })) } as object } },
    },
    select: { UIdentificadorPublico: true },
  });
  const refusedFile = join(folder, "con-contacto.json");
  const refusedExport = script("--plantilla", risky.UIdentificadorPublico, "--salida", refusedFile, "--conservar-notas");
  assert.equal(refusedExport.status, 1);
  assert.match(refusedExport.stderr, /no se exporta[\s\S]*Concepto «sin título»: parece correo[\s\S]*CALIFICACIÓN DE PRUEBA» › nota: parece importe/);
  assert.equal(existsSync(refusedFile), false, "nothing is written");

  // The file as the platform's base template: a valuation of another firm starts with that structure and none of the data.
  const before = storedBaseTemplateFiles.EQUIPO_MAQUINARIA;
  storedBaseTemplateFiles.EQUIPO_MAQUINARIA = JSON.parse(decidedText);
  try {
    const { fixture, publicId, sections } = await startFromBaseTemplate("EQUIPO_MAQUINARIA");
    const shape = (list: AppSection[]) => list.map((section) => [section.title, section.enabled, section.blocks
      // An empty block of a section of the calculation is the editor's placeholder, not kept by a save.
      .filter((item) => !item.id.startsWith("motor-") && item.concepts.length + item.apartados.length + item.tables.length + item.images.length > 0).map((item) => [
      item.title, item.concepts.map((concept) => concept.label), item.apartados.map((apartado) => [apartado.title, apartado.concepts.map((concept) => concept.label)]),
      item.tables.map((item2) => item2.title), item.images.length,
    ])]);
    // Print rule 17 (16 Dec 2026): the concluded value the template names after the machinery is named after the good valued, a lathe.
    const expected = JSON.parse(JSON.stringify(shape(result.plantilla.sections)).replaceAll("Valor comercial de la maquinaria", "Valor comercial del torno"));
    assert.deepEqual(shape(sections), expected, "the client's structure, section by section");
    const stored = JSON.stringify(sections);
    for (const datum of ["nventad", "98,765.43", "0.9876", "SERIE-", "s3.amazonaws", "IMG_0001", "\"Normal\"", "\"77\""]) assert.ok(!stored.includes(datum), `the valuation holds «${datum}»`);
    // What the base template keeps written is in the valuation as it is created: the dots, the legend, the types, the units, the marks and the note.
    const kept = (list: AppSection[]) => {
      const [ficha] = list.find((section) => section.title === "FICHA TÉCNICA")!.blocks;
      const [, , obras, calificacion] = ficha.tables as unknown as Grid[];
      return { values: ficha.concepts.map((concept) => concept.value), obras: grid(obras), calificacion: grid(calificacion), notes: calificacion.schema?.notes };
    };
    const expectedKept = {
      values: ["..........", "", "<b><i>•Bitácora de mantenimiento del equipo</i></b>", "", "", ""],
      obras: [["1", "O.A.", ".", "Pieza", "", ""], ["2", "O.B.", ".", "m²", "", ""]],
      calificacion: [["MOTOR", "", "X"], ["CHASIS", "X", ""]],
      notes: [{ position: "bottom", text: "CALIFICACIÓN DE PRUEBA: 8 (BUENA)." }],
    };
    assert.deepEqual(kept(sections), expectedKept);
    // His carátula takes this valuation's own data, and nothing else is written.
    const caratula = sections.find((section) => section.id === "caratula")!;
    const values = caratula.blocks.flatMap((item) => item.concepts.map((concept) => concept.value)).filter(Boolean);
    assert.ok(values.includes("Torno de prueba") && values.includes("Cliente de Prueba"), JSON.stringify(values));
    assert.equal(caratula.documentTitle, undefined);
    // The first save and the next one keep it as it is.
    await save({ ...fixture, publicId }, sections, publicId);
    const saved = await load(publicId, fixture.organizationId);
    assert.deepEqual(shape(saved), shape(sections));
    assert.deepEqual(kept(saved), expectedKept, "a save and a reload keep it all");
    const table = saved.find((section) => section.title === "FICHA TÉCNICA")!.blocks[0].tables[0] as unknown as { columns: Array<{ name: string }>; rows: Array<{ id: string; cells: Record<string, { kind: string; value?: string }> }> };
    assert.deepEqual(table.columns.map((column) => column.name), ["Estado", "Coeficiente \u{1D6FC}", "Vida \uF0B7 años", "\u03A3 Total"]);
    // The rows the client named are there to be filled, and the formula reads them.
    assert.deepEqual(table.rows.map((row) => [row.id, row.cells["col-estado"].value, row.cells["col-alfa"].kind]), [["row-1", "Nuevo", "value"], ["row-2", "Usado", "value"], ["row-3", "Suma", "formula"]]);
    const measured = saved.find((section) => section.title === "FICHA TÉCNICA")!.blocks[0].tables[1] as unknown as { rows: Array<{ cells: Record<string, { value?: string }> }> };
    assert.deepEqual(measured.rows.map((row) => Object.values(row.cells).map((cell) => cell.value)), [["Norte", ""], ["Sur", ""]]);
  } finally {
    storedBaseTemplateFiles.EQUIPO_MAQUINARIA = before;
  }
});

test("the definitive base templates kept in the repository start a valuation that saves as it opened", async (t) => {
  const stored = (["TERRENO_URBANO_CONSTRUCCION", "EQUIPO_MAQUINARIA"] as const).filter((key) => storedBaseTemplateFiles[key] !== null);
  if (!stored.length) return t.skip("the client's files have not arrived: the base templates are the system's");
  for (const key of stored) {
    const { fixture, publicId, sections } = await startFromBaseTemplate(key);
    const expected = baseTemplateSections(key);
    assert.deepEqual(sections.map((section) => [section.id, section.title, section.enabled]), expected.map((section) => [section.id, section.title, section.enabled]), key);
    await save({ ...fixture, publicId }, sections, publicId);
    const saved = await load(publicId, fixture.organizationId);
    assert.deepEqual(saved.map((section) => [section.title, section.blocks.map((block) => block.title)]), sections.map((section) => [section.title, section.blocks.map((block) => block.title)]), key);
  }
});
