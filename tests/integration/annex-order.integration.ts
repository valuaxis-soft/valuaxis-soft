/**
 * A5 (audio of 4 Dec 2026, 21:11): the script that sends to the end the
 * annex of a valuation concluded with it before the conclusion changes only
 * the order of its sections, of that valuation, and leaves everything else
 * as it was; and the «Apuntes» of a section are saved and read back.
 * Invented data.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { createCustomSection } from "../../src/features/valuations/components/workspace/model/content-factories";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { applyAnnexOrder, findAnnexOrderValuations, planAnnexOrder } from "../../src/features/valuations/services/annex-order.service";
import { annexesAmongChapters } from "../../src/features/valuations/services/document-structure";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

async function save(fixture: Fixture, sections: AppSection[]) {
  await saveValuationSections({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user: fixture.user,
    sections: buildSectionsPayload(sections) as never,
  });
}

const sectionsOf = async (fixture: Fixture) => initialSectionsFor(await getValuationByPublicId(fixture.publicId, fixture.organizationId));

/** An annex of his own, left right before the conclusion. */
function withAnnexBeforeConclusion(sections: AppSection[]) {
  const annex = { ...createCustomSection("annex"), title: "Fotografías del recorrido" };
  const conclusion = sections.findIndex((section) => getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  return { annex, sections: [...sections.slice(0, conclusion), annex, ...sections.slice(conclusion)] };
}

test("A5: a concluded valuation with an annex before the conclusion gets it last; nothing else changes, nor other valuations", async () => {
  const fixture = await createValuationFixture();
  const other = await createValuationFixture();
  const { annex, sections } = withAnnexBeforeConclusion(await sectionsOf(fixture));
  await save(fixture, sections);
  const otherPlaced = withAnnexBeforeConclusion(await sectionsOf(other));
  await save(other, otherPlaced.sections);

  // Concluded: its final version is the one the dictamen prints.
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  await prisma.avaluo.update({ where: { IdAvaluo: valuation.IdAvaluo }, data: { BBloqueado: true, DFechaBloqueo: new Date(), IdVersionFinal: valuation.IdVersionTrabajo } });

  const before = await sectionsOf(fixture);
  assert.equal(annexesAmongChapters(before), true, "the annex prints among the chapters");
  const rowsBefore = await prisma.seccionDocumento.findMany({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! }, orderBy: { IdSeccionDocumento: "asc" } });

  const [found] = await findAnnexOrderValuations({ publicId: fixture.publicId });
  const plan = await planAnnexOrder(found);
  assert.equal(plan.valuation.concluded, true);
  assert.ok(plan.changes.length > 0);
  const conclusionAt = (list: Array<{ id: string }>) => list.findIndex((section) => getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  assert.ok(plan.after.findIndex((section) => section.id === annex.id) > conclusionAt(plan.after), "the annex goes after the conclusion, with the others");
  assert.equal(await applyAnnexOrder(plan), plan.changes.length);

  const now = await sectionsOf(fixture);
  assert.equal(annexesAmongChapters(now), false);
  assert.deepEqual(now.map((section) => section.id), plan.after.map((section) => section.id));
  assert.ok(now.findIndex((section) => section.id === annex.id) > conclusionAt(now));
  // Only the order: the same sections, with the same content and settings.
  const byId = (list: AppSection[]) => new Map(list.map((section) => [section.id, JSON.stringify(section)]));
  assert.deepEqual(byId(now), byId(before));
  const rowsAfter = await prisma.seccionDocumento.findMany({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! }, orderBy: { IdSeccionDocumento: "asc" } });
  assert.deepEqual(rowsAfter.map(({ IOrden: _order, DFechaModificacion: _modified, ...row }) => row), rowsBefore.map(({ IOrden: _order, DFechaModificacion: _modified, ...row }) => row));
  const after = await prisma.avaluo.findUniqueOrThrow({ where: { IdAvaluo: valuation.IdAvaluo } });
  assert.equal(after.BBloqueado, true, "still concluded");

  // The PDFs of the version kept in its «Historial» are listed, never touched (QA of 6 dic 2026).
  assert.deepEqual(plan.storedPdfs, [], "none before");
  const fileType = await prisma.tipoArchivo.findFirstOrThrow({ where: { SClave: "PDF_FINAL" } });
  const file = await prisma.archivo.create({
    data: {
      UIdentificadorPublico: randomUUID(), IdOrganizacion: fixture.organizationId, IdUsuarioCarga: fixture.user.id, IdTipoArchivo: fileType.IdTipoArchivo,
      SBucket: "pruebas", SClaveObjeto: `pruebas/${randomUUID()}.pdf`, SNombreOriginal: "Dictamen.pdf", SNombreAlmacenado: "Dictamen.pdf",
      STipoMime: "application/pdf", SExtension: ".pdf", ITamanoBytes: BigInt(10), SChecksum: "b".repeat(64), BPrivado: true,
    },
  });
  const at = new Date("2026-12-04T21:11:00Z");
  const kept = await prisma.exportacionAvaluo.create({
    data: {
      IdAvaluo: valuation.IdAvaluo, IdVersionAvaluo: valuation.IdVersionTrabajo!, IdUsuario: fixture.user.id, IdArchivo: file.IdArchivo, STipoExportacion: "DICTAMEN",
      SFormato: "PDF", SEstado: "COMPLETADA", SHashContenido: "a".repeat(64), DFechaSolicitud: at, DFechaInicio: at, DFechaFinalizacion: at,
    },
  });
  const listed = await planAnnexOrder(found);
  assert.deepEqual(listed.storedPdfs, [{ at, type: "DICTAMEN" }]);
  const still = await prisma.exportacionAvaluo.findUniqueOrThrow({ where: { IdExportacionAvaluo: kept.IdExportacionAvaluo } });
  assert.deepEqual([still.IdArchivo, still.SHashContenido], [file.IdArchivo, "a".repeat(64)], "the kept PDF is as it was");

  // Run again: nothing to change. The other valuation is as it was.
  assert.equal((await planAnnexOrder(found)).changes.length, 0);
  assert.equal(annexesAmongChapters(await sectionsOf(other)), true);
});

test("A5: a section left before the conclusion with no role is a chapter; --anexo takes it after the conclusion, as an annex", async () => {
  const fixture = await createValuationFixture();
  const initial = await sectionsOf(fixture);
  const conclusionAt = (list: Array<{ id: string }>) => list.findIndex((section) => getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  // Like PTTCH10-0026: the template's «FOTOGRAFÍAS SUJETO» (no role marked) still before the conclusion.
  const photos = initial.find((section) => section.id === "fotosSujeto")!;
  assert.ok(initial.indexOf(photos) < conclusionAt(initial));
  await save(fixture, initial);
  const [found] = await findAnnexOrderValuations({ publicId: fixture.publicId });

  const plain = await planAnnexOrder(found);
  assert.equal(plain.changes.length, 0, "by where it is, it is a chapter: nothing to move");
  assert.equal(plain.before.find((section) => section.id === photos.id)?.role, "chapter");

  const plan = await planAnnexOrder(found, { markAsAnnex: ["fotografias  sujeto"] });
  const moved = plan.after.findIndex((section) => section.id === photos.id);
  assert.equal(moved, conclusionAt(plan.after) + 1, "just after the conclusion");
  assert.equal(plan.after[moved].role, "annex");
  assert.equal(await applyAnnexOrder(plan), plan.changes.length);
  const now = await sectionsOf(fixture);
  assert.deepEqual(now.map((section) => section.id), plan.after.map((section) => section.id));
  assert.equal((await planAnnexOrder(found, { markAsAnnex: ["FOTOGRAFÍAS SUJETO"] })).changes.length, 0, "run again: nothing to change");

  await assert.rejects(() => planAnnexOrder(found, { markAsAnnex: ["No existe"] }), /no es ninguna sección/);
  await assert.rejects(() => planAnnexOrder(found, { markAsAnnex: ["CARATULA"] }), /no puede ser anexo/);
  await assert.rejects(() => planAnnexOrder(found, { markAsAnnex: [now[conclusionAt(now)].title] }), /no puede ser anexo/);
});

test("A5: a folio in more than one organization is not guessed", async () => {
  const first = await createValuationFixture();
  const second = await createValuationFixture();
  const folio = `ANX-${first.publicId.slice(0, 6)}`;
  await prisma.avaluo.updateMany({ where: { UIdentificadorPublico: { in: [first.publicId, second.publicId] } }, data: { SFolio: folio } });
  assert.equal((await findAnnexOrderValuations({ folio })).length, 2);
  assert.equal((await findAnnexOrderValuations({ folio, organizationId: second.organizationId })).length, 1);
  await assert.rejects(() => findAnnexOrderValuations({}), /Falta el avalúo/);
});

test("9.16.12: the «Apuntes» of a section are saved with it and read back", async () => {
  const fixture = await createValuationFixture();
  const sections = await sectionsOf(fixture);
  const index = sections.findIndex((section) => getCanonicalSectionKey(section.id) === "TERRENO");
  const noted = sections.map((section, at) => (at === index ? { ...section, workingNotes: [{ id: "n1", src: "uploads/2026-12/apunte.png", title: "Tabla de consulta" }] } : section));
  await save(fixture, noted);
  const read = (await sectionsOf(fixture)).find((section) => getCanonicalSectionKey(section.id) === "TERRENO");
  assert.equal(read?.workingNotes?.length, 1);
  assert.equal(read?.workingNotes?.[0].title, "Tabla de consulta");
  assert.match(read?.workingNotes?.[0].src ?? "", /apunte\.png/);
});
