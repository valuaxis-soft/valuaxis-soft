/**
 * Audio of Álvaro (7 Dec 2026): «no me detectaba el valor de enfoque de
 * mercado… verifiqué que estuviera activado, bien calculado». The resumen read
 * «Agregar al informe valuatorio» from the saved document, so an approach
 * turned on in the editor said «Sin calcular» until the document was saved
 * again. The conclusion reads with the switches as the editor has them now;
 * what is stored still follows the saved document. Invented data.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { getConclusionCalculation, saveConclusionSettings } from "../../src/features/valuations/calculation/conclusion.service";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { withApproachIncluded } from "../../src/features/valuations/services/report-approaches";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

const load = async (fixture: Fixture) => initialSectionsFor((await getValuationByPublicId(fixture.publicId, fixture.organizationId))!);
const save = (fixture: Fixture, sections: AppSection[]) =>
  saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: buildSectionsPayload(sections) });

test("an approach turned on in the editor is in the resumen before the document is saved; what is stored follows the saved document", async () => {
  const fixture = await createValuationFixture();
  const user = { ...fixture.user, permissions: [...fixture.user.permissions, "AVALUO_EDITAR"] };
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const versionId = avaluo.IdVersionTrabajo ?? -1;
  await prisma.enfoqueCosto.create({ data: { IdVersionAvaluo: versionId, NValorFisicoTotal: 7_788_000 } });
  // Saved with the cost approach out of the dictamen.
  await save(fixture, (await load(fixture)).map((section) => (section.id === "costos" ? { ...section, excludedFromReport: withApproachIncluded(section, "costos", false) } : section)));
  await saveConclusionSettings(fixture.publicId, user, {
    method: { kind: "single", approach: "costos" }, justification: null, summaryRows: [{ source: "costos", label: "Valor físico (construcciones e instalaciones)" }], concludeWith: "costos",
  });

  const saved = await getConclusionCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(saved.available?.costos, null, "as saved, the approach is out");
  assert.deepEqual(saved.excluded, ["costos"]);

  // The editor turned it on and has not saved: the resumen has the value, under any name.
  const shown = await getConclusionCalculation(fixture.publicId, fixture.organizationId, { excluded: [] });
  assert.equal(shown.available?.costos, 7_788_000);
  assert.equal(shown.values.costos, 7_788_000);
  assert.deepEqual(shown.excluded, []);
  const stored = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: versionId } });
  assert.equal(stored.NValorConcluido, null, "nothing is stored from what the editor has not saved");

  // And the other way: turned off in the editor, out of the resumen at once.
  await save(fixture, (await load(fixture)).map((section) => (section.id === "costos" ? { ...section, excludedFromReport: undefined } : section)));
  assert.equal((await getConclusionCalculation(fixture.publicId, fixture.organizationId)).available?.costos, 7_788_000);
  assert.equal((await getConclusionCalculation(fixture.publicId, fixture.organizationId, { excluded: ["costos"] })).available?.costos, null);
  const concluded = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: versionId } });
  assert.equal(Number(concluded.NValorConcluido), 7_790_000, "saved, the document concludes with it (rounded as the conclusion)");
});
