/**
 * Video 10.1 (7 Dec 2026): «Datos del despacho» saves with an RFC that is not
 * a real one; the firm's data hidden or written in a valuation's header are
 * saved and read back; a template does not carry the firm's data of the
 * valuation it came from (nor one saved before does to a new valuation); and
 * a concluded valuation keeps the firm's data it was issued with when they
 * change. Every datum is invented.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { firmSettingsSchema } from "../../src/features/firm/firm-schemas";
import { getLetterhead, saveFirmSettings } from "../../src/features/firm/firm.service";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { readCompanyHeaderFields, updateCompanyHeaderFields } from "../../src/features/valuations/services/caratula-company-header";
import type { DocumentTemplateContent } from "../../src/features/valuations/services/document-template";
import { letterheadOfValuation } from "../../src/features/valuations/services/issued-letterhead";
import { createValuationTemplate, templateDocumentForCreation } from "../../src/features/valuations/services/valuation-template.service";
import { concludeValuation, saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

const load = async (fixture: Pick<Fixture, "publicId" | "organizationId">) =>
  initialSectionsFor((await getValuationByPublicId(fixture.publicId, fixture.organizationId))!);

const save = (fixture: Fixture, sections: AppSection[]) =>
  saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: buildSectionsPayload(sections) });

const firm = (address: string, rfc: string) => firmSettingsSchema.parse({
  legalName: "Despacho Inventado S.C.",
  rfc,
  address,
  phone: "3300000000",
  email: "contacto@despacho-inventado.test",
  validityMonths: 6,
  folioPrefix: "INV",
});

test("«Datos del despacho» saves with a made-up RFC, with none, and with the generic one", async () => {
  const fixture = await createValuationFixture();
  for (const [written, kept] of [["ABC123", "ABC123"], ["", null], ["xaxx-010101-000", "XAXX010101000"]] as const) {
    await saveFirmSettings(fixture.user, firm("Calle Inventada 1", written));
    const letterhead = await getLetterhead(fixture.organizationId);
    assert.equal(letterhead.rfc, kept);
    assert.equal(letterhead.address, "Calle Inventada 1", "the rest saves with it");
  }
});

test("the firm's data hidden, emptied or written in the header are saved and read back", async () => {
  const fixture = await createValuationFixture();
  const sections = updateCompanyHeaderFields(await load(fixture), {
    telefonoEmpresa: "",
    direccionEmpresa: "Otra calle 2",
    datosEncabezado: { hidden: ["rfc"], own: ["telefono", "direccion", "nombre"], nombre: "Nombre de este avalúo" },
  });
  await save(fixture, sections);
  const read = readCompanyHeaderFields(await load(fixture));
  assert.equal(read.direccionEmpresa, "Otra calle 2");
  assert.equal(read.telefonoEmpresa, "");
  assert.deepEqual(read.datosEncabezado, { hidden: ["rfc"], own: ["nombre", "direccion", "telefono"], nombre: "Nombre de este avalúo" });

  // A valuation that never touched them has no settings: it prints as it always did.
  const untouched = await createValuationFixture();
  assert.equal(readCompanyHeaderFields(await load(untouched)).datosEncabezado, undefined);
});

test("a template does not carry the firm's data of its valuation, and one saved with them does not pass them on", async () => {
  const fixture = await createValuationFixture();
  await save(fixture, updateCompanyHeaderFields(await load(fixture), {
    direccionEmpresa: "Dirección vieja 9",
    correoEmpresa: "viejo@despacho-inventado.test",
    datosEncabezado: { hidden: ["telefono"], own: ["rfc"], rfc: "OLD010101AAA" },
  }));
  const { id } = await createValuationTemplate({ user: fixture.user, name: `Encabezado ${fixture.publicId}`, valuationId: fixture.publicId, includeData: true, includeImages: false });
  const row = await prisma.plantillaAvaluo.findFirstOrThrow({
    where: { UIdentificadorPublico: id },
    include: { versiones: { where: { BActiva: true }, orderBy: { INumeroVersion: "desc" }, take: 1 } },
  });
  const content = row.versiones[0].JConfiguracionGeneral as unknown as DocumentTemplateContent;
  const header = readCompanyHeaderFields(content.sections);
  assert.equal(header.direccionEmpresa, "");
  assert.equal(header.correoEmpresa, "");
  assert.deepEqual(header.datosEncabezado, { hidden: ["telefono"] }, "what is hidden is a choice of the format, and stays");

  // A template saved before this change, with the address of its valuation: the new valuation follows the firm.
  const old = content.sections.map((section) => updateCompanyHeaderFields([section], { direccionEmpresa: "Dirección vieja 9" })[0]);
  await prisma.versionPlantilla.update({
    where: { IdVersionPlantilla: row.versiones[0].IdVersionPlantilla },
    data: { JConfiguracionGeneral: { ...content, sections: old } as never },
  });
  const created = await prisma.$transaction((tx) => templateDocumentForCreation(tx, row.IdPlantillaAvaluo, fixture.organizationId));
  assert.equal(readCompanyHeaderFields(created!.sections).direccionEmpresa, "");
});

test("a concluded valuation keeps the firm's data it was issued with when they change", async () => {
  const fixture = await createValuationFixture();
  await saveFirmSettings(fixture.user, firm("Dirección al concluir 1", "XAXX010101000"));
  // A document with something to conclude, as in dictamen-print-version.integration.ts.
  await saveValuationSections({
    publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user,
    sections: [{ id: "costos", label: "ENF. COSTOS", title: "ENF. COSTOS", blocks: [{ id: "bloque", title: "BLOQUE", concepts: [{ id: "valor", label: "Valor", value: "1.00" }], images: [] }] }],
  });
  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user });

  await saveFirmSettings(fixture.user, firm("Dirección nueva 2", ""));
  const today = await getLetterhead(fixture.organizationId);
  const concluded = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  assert.equal(concluded?.locked, true);
  const printed = letterheadOfValuation(today, concluded);
  assert.equal(printed.address, "Dirección al concluir 1");
  assert.equal(printed.rfc, "XAXX010101000");
  assert.equal(printed.logoUrl, today.logoUrl, "the logo is the firm's file");

  // One concluded before the stamp has none and reads the firm's of today.
  const { IdVersionFinal } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  await prisma.versionAvaluo.update({ where: { IdVersionAvaluo: IdVersionFinal! }, data: { JConfiguracionCalculo: { dictamenPrintVersion: 6 } } });
  const before = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  assert.equal(letterheadOfValuation(today, before).address, "Dirección nueva 2");
});
