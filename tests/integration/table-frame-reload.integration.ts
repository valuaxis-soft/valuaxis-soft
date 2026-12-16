/**
 * QA of 16 Dec 2026: «Marco de las tablas» (Configuración › Formato del
 * documento) chosen and saved showed «Sin marco» after a reload, and the next
 * save wrote it away. Through the real path: the editor's payload is saved,
 * read back by the repository and hydrated as the editor and the dictamen do.
 * A dictamen concluded before print rule 14 keeps printing without it.
 * Every text is invented.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { documentPagePresentation } from "../../src/features/valuations/services/page-presentation";
import { concludeValuation, saveValuationSections, type SectionPayload } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

const caratula: AppSection = {
  id: "caratula",
  label: "CARÁTULA",
  title: "CARÁTULA",
  sourceFile: "",
  enabled: true,
  required: true,
  blocks: [{ id: "bloque-caratula", title: "DATOS", sectionLabel: "", enabled: true, required: false, concepts: [{ id: "concepto-folio", label: "Folio", value: "PRUEBA-001" }], apartados: [], tables: [], images: [] }],
};

/** What the editor sends with «Guardar»: the sections as they are on screen. */
const save = (fixture: Fixture, sections: AppSection[]) => saveValuationSections({
  publicId: fixture.publicId,
  organizationId: fixture.organizationId,
  user: fixture.user,
  sections: JSON.parse(JSON.stringify(buildSectionsPayload(sections))) as SectionPayload[],
});

/** What the editor (and the dictamen) shows after a reload. */
const reloaded = async (fixture: Fixture) => {
  const valuation = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  assert.ok(valuation);
  return initialSectionsFor(valuation);
};

test("«Marco de las tablas» is kept on reload, and a later save does not write it away", async () => {
  const fixture = await createValuationFixture();
  await save(fixture, [{ ...caratula, tableFrame: "medium" }]);

  const afterReload = await reloaded(fixture);
  assert.equal(documentPagePresentation(afterReload).tableFrame, "medium");

  // The next save starts from what the reload shows: the frame stays.
  await save(fixture, afterReload);
  assert.equal(documentPagePresentation(await reloaded(fixture)).tableFrame, "medium");

  // «Grueso», and back to «Sin marco».
  await save(fixture, (await reloaded(fixture)).map((section) => (section.id === "caratula" ? { ...section, tableFrame: "thick" as const } : section)));
  assert.equal(documentPagePresentation(await reloaded(fixture)).tableFrame, "thick");
  await save(fixture, (await reloaded(fixture)).map((section) => (section.id === "caratula" ? { ...section, tableFrame: "none" as const } : section)));
  assert.equal(documentPagePresentation(await reloaded(fixture)).tableFrame, undefined);
});

test("a dictamen concluded before print rule 14 keeps printing without the frame; one concluded now prints it", async () => {
  const older = await createValuationFixture();
  await save(older, [{ ...caratula, tableFrame: "thin" }]);
  const { IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: older.publicId } });
  assert.ok(IdVersionTrabajo);
  await concludeValuation({ publicId: older.publicId, organizationId: older.organizationId, user: older.user });
  // As concluded with the print rules of before this release.
  const version = await prisma.versionAvaluo.findUniqueOrThrow({ where: { IdVersionAvaluo: IdVersionTrabajo }, select: { JConfiguracionCalculo: true } });
  await prisma.versionAvaluo.update({
    where: { IdVersionAvaluo: IdVersionTrabajo },
    data: { JConfiguracionCalculo: { ...(version.JConfiguracionCalculo as Record<string, unknown>), dictamenPrintVersion: 13 } },
  });
  const concludedBefore = await getValuationByPublicId(older.publicId, older.organizationId);
  assert.equal(concludedBefore?.printVersion, 13);
  assert.equal(documentPagePresentation(initialSectionsFor(concludedBefore)).tableFrame, undefined);

  const current = await createValuationFixture();
  await save(current, [{ ...caratula, tableFrame: "thin" }]);
  await concludeValuation({ publicId: current.publicId, organizationId: current.organizationId, user: current.user });
  assert.equal(documentPagePresentation(await reloaded(current)).tableFrame, "thin");
});
