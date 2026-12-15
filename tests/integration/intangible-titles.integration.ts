/**
 * Álvaro, 15 Dec 2026, against the local database: the titles of sections,
 * blocks and subbloques and the names of the boxes of values never value
 * intangibles. The save refuses one that is new to the document, and a
 * valuation that already had one keeps saving, duplicating, becoming a
 * template and starting new valuations. Every name here is invented.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { workAsyncStorage, type WorkStore } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage, type WorkUnitStore } from "next/dist/server/app-render/work-unit-async-storage.external";
import { PUT as putFull } from "../../src/app/api/avaluos/[id]/full/route";
import { POST as postValuation } from "../../src/app/api/avaluos/route";
import { POST as postTemplate } from "../../src/app/api/plantillas/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { initialMetaFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { valuationMetaPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { INTANGIBLE_REFUSAL_MESSAGE } from "../../src/features/valuations/services/intangible-labels";
import { getValuationCreationCatalogs } from "../../src/features/valuations/services/valuation-catalogs.service";
import { duplicateValuation } from "../../src/features/valuations/services/valuation-duplicate.service";
import { saveValuationSections, type SectionPayload } from "../../src/features/valuations/services/valuation-workflow.service";
import { writeVersionSections } from "../../src/features/valuations/services/valuation-workflow/save-sections";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createValuationFixture, prisma, TestCookieJar, withCookies } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;
type Names = { section?: string; block?: string; part?: string; box?: string; own?: string; text?: string };

/** A section of the appraiser's own with a block, a subbloque and a «Recuadro de valores». */
const document = (names: Names = {}): SectionPayload[] => [{
  id: "seccion-equipo",
  label: "",
  title: names.section ?? "DESCRIPCIÓN DEL EQUIPO",
  custom: true,
  titleEdited: true,
  blocks: [{
    id: "equipo-bloque",
    title: names.block ?? "MARCA Y MODELO",
    concepts: [{ id: "equipo-observaciones", label: "Observaciones", value: names.text ?? "", type: "longText" }],
    tables: [{
      id: "equipo-recuadros",
      title: "Recuadro de valores",
      version: 2,
      columns: [],
      rows: [],
      schema: {
        zones: [],
        boxesOnly: true,
        ownBoxes: {
          boxLabels: { "recuadro-1.caption": names.box ?? "Valor del terreno" },
          boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: names.own ?? "Valor físico", value: "" }] } },
          boxes: { own: [{ id: "recuadro-1" }] },
        },
      },
    }],
    subBlocks: [{ id: "equipo-apartado", title: names.part ?? "CARACTERÍSTICAS" }],
  }],
}];

const refusal = (error: Error & { status?: number }) => error.message === INTANGIBLE_REFUSAL_MESSAGE && error.status === 400;

const save = (fixture: Pick<Fixture, "publicId" | "organizationId" | "user">, names?: Names) =>
  saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: document(names) });

/** A document as one saved before 15 Dec 2026 could be: written without the check. */
async function writeAsBefore(publicId: string, names: Names) {
  const { IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId } });
  await prisma.$transaction((tx) => writeVersionSections(tx, IdVersionTrabajo!, document(names)), { timeout: 60_000 });
}

const savedTitles = async (publicId: string) => {
  const { IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId } });
  const section = await prisma.seccionDocumento.findFirstOrThrow({
    where: { IdVersionAvaluo: IdVersionTrabajo!, SClave: "seccion-equipo" },
    select: { SNombre: true, nodos: { where: { DFechaEliminacion: null, IdNodoPadre: null }, select: { STitulo: true } } },
  });
  return { section: section.SNombre, blocks: section.nodos.map((node) => node.STitulo) };
};

async function signIn(fixture: Fixture) {
  const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: "ADMINISTRADOR" } });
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

const jsonRequest = (path: string, method: string, body: unknown) => new Request(`http://localhost${path}`, {
  method,
  headers: { "content-type": "application/json", "x-real-ip": "203.0.113.47", "user-agent": "Pruebas" },
  body: JSON.stringify(body),
});

/** Creating a valuation revalidates the dashboard and schedules a notice: it needs the stores of an action. */
function inAction<T>(jar: TestCookieJar, fn: () => Promise<T>): Promise<T> {
  return withCookies(jar, () => {
    const workStore = { route: "/integration-test", incrementalCache: {}, afterContext: { after: () => undefined } } as unknown as WorkStore;
    const unitStore = { type: "request", phase: "action", cookies: jar, userspaceMutableCookies: jar } as unknown as WorkUnitStore;
    return workAsyncStorage.run(workStore, () => workUnitAsyncStorage.run(unitStore, fn));
  });
}

test("a new title of a section, block or subbloque, or a new name of a box, that values intangibles is refused; a free text is not", async () => {
  const fixture = await createValuationFixture();
  // Ordinary headings of a machinery valuation, and a text that mentions what is not valued.
  await save(fixture, { text: "La marca del equipo y los intangibles de la empresa no son objeto de este avalúo." });
  assert.deepEqual(await savedTitles(fixture.publicId), { section: "DESCRIPCIÓN DEL EQUIPO", blocks: ["MARCA Y MODELO"] });

  for (const names of [
    { section: "NEGOCIO EN MARCHA" }, { section: "Valor de la marca" }, { block: "VALOR DE LA MARCA" }, { part: "INTANGIBLES" },
    { box: "Valor de intangibles" }, { own: "Crédito mercantil" },
  ] satisfies Names[]) {
    await assert.rejects(save(fixture, names), refusal, JSON.stringify(names));
  }
  // Nothing of the refused saves was written.
  assert.deepEqual(await savedTitles(fixture.publicId), { section: "DESCRIPCIÓN DEL EQUIPO", blocks: ["MARCA Y MODELO"] });
  await save(fixture, { block: "MARCA DEL EQUIPO", box: "Valor del terreno y construcciones", part: "EQUIPO DE CÓMPUTO Y SOFTWARE" });
  assert.deepEqual((await savedTitles(fixture.publicId)).blocks, ["MARCA DEL EQUIPO"]);
});

test("a valuation that already had such titles keeps saving; only another new one is refused", async () => {
  const fixture = await createValuationFixture();
  const old: Names = { section: "VALOR DE LA MARCA", block: "NEGOCIO EN MARCHA", part: "INTANGIBLES", box: "Valor de intangibles", own: "Goodwill" };
  await writeAsBefore(fixture.publicId, old);

  // Editing anything else, twice: what it had is still let through after the first save.
  await save(fixture, { ...old, text: "Se inspeccionó el equipo el día de la visita." });
  await save(fixture, { ...old, text: "Otra observación." });
  assert.deepEqual(await savedTitles(fixture.publicId), { section: "VALOR DE LA MARCA", blocks: ["NEGOCIO EN MARCHA"] });

  // Renaming one of them to another refused title, or a title that was fine, is refused.
  await assert.rejects(save(fixture, { ...old, block: "VALOR DE LA PATENTE" }), refusal);
  await assert.rejects(save(fixture, { ...old, own: "Cartera de clientes" }), refusal);
  // Renamed to a title of tangible goods it saves, and the others stay.
  await save(fixture, { ...old, block: "MARCA Y MODELO" });
  assert.deepEqual(await savedTitles(fixture.publicId), { section: "VALOR DE LA MARCA", blocks: ["MARCA Y MODELO"] });
  // The title it gave up is new again: once taken off, it does not come back.
  await assert.rejects(save(fixture, old), refusal);

  // A block deleted and brought back with «Deshacer» after a save is not new: its title and its boxes are still let through.
  const section = document({ ...old, block: "MARCA Y MODELO" });
  const emptied = [{ ...section[0], blocks: [] }];
  await saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: emptied });
  assert.deepEqual((await savedTitles(fixture.publicId)).blocks, []);
  await save(fixture, { ...old, block: "MARCA Y MODELO" });
});

test("through the route: 400 with the message for a new title, 200 for the document as it was", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  await writeAsBefore(fixture.publicId, { block: "VALOR DE LA MARCA" });
  const meta = valuationMetaPayload(initialMetaFor(await getValuationByPublicId(fixture.publicId, fixture.organizationId)));
  const put = async (names: Names) => {
    const response = await withCookies(jar, () => putFull(
      jsonRequest(`/api/avaluos/${fixture.publicId}/full`, "PUT", { ...meta, sections: document(names) }),
      { params: Promise.resolve({ id: fixture.publicId }) } as never,
    ), { request: true });
    return { status: response.status, body: await response.json() as { error?: string } };
  };
  const kept = await put({ block: "VALOR DE LA MARCA", text: "Sin cambios en los títulos." });
  assert.equal(kept.status, 200, JSON.stringify(kept.body));
  const refused = await put({ block: "VALOR DE LA MARCA", section: "NEGOCIO EN MARCHA" });
  assert.equal(refused.status, 400);
  assert.ok(refused.body.error?.includes(INTANGIBLE_REFUSAL_MESSAGE.replace(/\.$/, "")), refused.body.error);
});

test("duplicating, saving as a template and starting from it do not fail for the titles a valuation already had", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture);
  const old: Names = { section: "VALOR DE LA MARCA", block: "NEGOCIO EN MARCHA", box: "Valor de intangibles" };
  await writeAsBefore(fixture.publicId, old);

  const duplicated = await duplicateValuation(fixture.user, fixture.publicId);
  const copyId = duplicated.id;
  assert.deepEqual(await savedTitles(copyId), { section: "VALOR DE LA MARCA", blocks: ["NEGOCIO EN MARCHA"] });
  // The copy saves with what it brought.
  await save({ ...fixture, publicId: copyId }, { ...old, text: "Copia." });

  const template = await withCookies(jar, () => postTemplate(jsonRequest("/api/plantillas", "POST", { name: "Con títulos de antes", valuationId: fixture.publicId })));
  assert.equal(template.status, 201, JSON.stringify(await template.clone().json()));

  const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
  const created = await inAction(jar, () => postValuation(jsonRequest("/api/avaluos", "POST", {
    title: "Desde la plantilla de antes",
    appraisalTypeId: catalogs.appraisalTypes[0].id,
    propertyTypeId: catalogs.propertyTypes.find((type) => type.key === "CASA_HABITACION")!.id,
    operationTypeId: catalogs.operationTypes.find((type) => type.key === "VENTA")!.id,
    templateId: catalogs.templates.find((item) => item.label === "Con títulos de antes")!.id,
  })));
  const body = await created.json() as { data?: { publicId?: string }; error?: string };
  assert.equal(created.status, 201, JSON.stringify(body));
  const fromTemplate = body.data!.publicId!;
  assert.deepEqual(await savedTitles(fromTemplate), { section: "VALOR DE LA MARCA", blocks: ["NEGOCIO EN MARCHA"] });
  await save({ ...fixture, publicId: fromTemplate }, { ...old, text: "Desde la plantilla." });
  await assert.rejects(save({ ...fixture, publicId: fromTemplate }, { ...old, part: "GOODWILL" }), refusal);
});
