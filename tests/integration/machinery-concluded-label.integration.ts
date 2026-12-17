/**
 * Request of 16 Dec 2026, against the local database: a machinery dictamen
 * names its concluded value after what is valued («Valor comercial del
 * automóvil») while it keeps the base template's «Valor comercial de la
 * maquinaria»; a name the appraiser wrote stays, and a dictamen concluded
 * with print rules before 17 reads «de la maquinaria» as it was issued.
 * Every text is invented.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { MACHINERY_PROPERTY_TYPE } from "../../src/features/valuations/calculation/machinery-types";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { concludeValuation, saveValuationSections, type SectionPayload } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

const GENERIC = "Valor comercial de la maquinaria";

const conclusion = (label: string): SectionPayload[] => [{
  id: "conclusiones",
  label: "CONCLUSIÓN",
  title: "CONCLUSIÓN",
  blocks: [{
    id: "conclusiones-bloque",
    title: "CONCLUSIÓN",
    concepts: [{ id: "conclusiones-valor-concluido-concept-1", label, value: "", calculationKey: "conclusion:value" }],
    images: [],
  }],
}] as SectionPayload[];

async function machineryFixture(essence: string, label: string) {
  const fixture = await createValuationFixture();
  const type = await prisma.tipoInmueble.findUniqueOrThrow({ where: { SClave: MACHINERY_PROPERTY_TYPE } });
  const subject = await prisma.propiedad.create({
    data: {
      IdOrganizacion: fixture.organizationId,
      IdTipoInmueble: type.IdTipoInmueble,
      JCaracteristicas: { claseAvaluo: "MAQUINARIA", queSeValua: essence },
    },
  });
  await prisma.avaluo.update({
    where: { UIdentificadorPublico: fixture.publicId },
    data: { IdTipoInmueble: type.IdTipoInmueble, IdPropiedadSujeto: subject.IdPropiedad },
  });
  const user = { ...fixture.user, permissions: [...fixture.user.permissions, "AVALUO_CONCLUIR"] };
  await saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user, sections: conclusion(label) });
  return { ...fixture, user };
}

async function concludedLabel(fixture: Awaited<ReturnType<typeof machineryFixture>>) {
  const valuation = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  const section = valuation?.sections.find((candidate) => candidate.id === "conclusiones");
  return section?.blocks.flatMap((block) => block.concepts).find((concept) => concept.calculationKey === "conclusion:value")?.label;
}

test("a draft reads the base template's name after what is valued, and saving keeps it", async () => {
  const fixture = await machineryFixture("Automóvil", GENERIC);
  assert.equal(await concludedLabel(fixture), "Valor comercial del automóvil");
  // The editor saves what it read: the name stays the good's.
  await saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: conclusion("Valor comercial del automóvil") });
  assert.equal(await concludedLabel(fixture), "Valor comercial del automóvil");
});

test("a name the appraiser wrote is never overwritten", async () => {
  const fixture = await machineryFixture("Retroexcavadora", "Valor de liquidación de la retroexcavadora");
  assert.equal(await concludedLabel(fixture), "Valor de liquidación de la retroexcavadora");
});

test("with nothing known about the good it reads «de la maquinaria»", async () => {
  const fixture = await machineryFixture("", GENERIC);
  assert.equal(await concludedLabel(fixture), GENERIC);
});

test("a dictamen concluded with print rules before 17 keeps «de la maquinaria»; one concluded now names the good", async () => {
  const fixture = await machineryFixture("Camioneta", GENERIC);
  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user });
  assert.equal(await concludedLabel(fixture), "Valor comercial de la camioneta");

  const { IdVersionFinal, IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const versionId = (IdVersionFinal ?? IdVersionTrabajo)!;
  await prisma.versionAvaluo.update({ where: { IdVersionAvaluo: versionId }, data: { JConfiguracionCalculo: { dictamenPrintVersion: 16 } } });
  assert.equal(await concludedLabel(fixture), GENERIC);
});
