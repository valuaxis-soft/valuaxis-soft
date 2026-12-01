/**
 * Video 9.1: the name of the document, the style of a block's title and the
 * appraiser's own concepts of «Dictamen valuatorio» are saved, read back and
 * copied by «Duplicar»; a valuation that has none is saved as before.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { COVER_IMAGE_FILE_TYPE, relateTemplateCoverImage } from "../../src/features/files/services/valuation-cover-image";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { COMPANY_HEADER_BLOCK_ID } from "../../src/features/valuations/services/caratula-company-header";
import { printedCoverLines, removedCoverImage } from "../../src/features/valuations/services/cover-lines";
import type { DocumentTemplateContent } from "../../src/features/valuations/services/document-template";
import { createValuationTemplate, saveValuationTemplateDocument } from "../../src/features/valuations/services/valuation-template.service";
import { documentPagePresentation } from "../../src/features/valuations/services/page-presentation";
import { duplicateValuation } from "../../src/features/valuations/services/valuation-duplicate.service";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

const load = async (fixture: Pick<Fixture, "publicId" | "organizationId">) =>
  initialSectionsFor((await getValuationByPublicId(fixture.publicId, fixture.organizationId))!);

const save = (fixture: Fixture, sections: AppSection[]) =>
  saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: buildSectionsPayload(sections) });

const headerOf = (sections: AppSection[]) => sections.find((section) => section.id === "caratula")!.blocks.find((block) => block.id === COMPANY_HEADER_BLOCK_ID)!;

test("the structure of the carátula is kept by a save, by «Duplicar», and by taking it away", async () => {
  const fixture = await createValuationFixture();
  const initial = await load(fixture);
  assert.equal(documentPagePresentation(initial).documentTitle, undefined);
  assert.deepEqual(printedCoverLines(headerOf(initial)), []);

  const edited = initial.map((section) => ({
    ...section,
    ...(section.id === "caratula" ? { documentTitle: "AVALÚO COMERCIAL" } : {}),
    blocks: section.blocks.map((block) => block.id === COMPANY_HEADER_BLOCK_ID
      ? { ...block, coverImageRemoved: "0d7c7a11-9e57-4f3d-8a57-3c6c1b7f0a02", coverImageCaptions: [{ id: "c", text: "Fachada", position: "bottom" as const, align: "center" as const }], concepts: [...block.concepts, { id: "0d7c7a11-9e57-4f3d-8a57-3c6c1b7f0a01", label: "Municipio", value: "Ciudad Ejemplo", enabled: true, coverLine: true }] }
      : section.id === "consideraciones" ? { ...block, titleStyle: "subblock" as const } : block),
  }));
  await save(fixture, edited);

  const check = (sections: AppSection[], whose: string) => {
    assert.equal(documentPagePresentation(sections).documentTitle, "AVALÚO COMERCIAL", whose);
    assert.deepEqual(printedCoverLines(headerOf(sections)).map((row) => row.map((line) => [line.label, line.value])), [[["Municipio", "Ciudad Ejemplo"]]], whose);
    assert.equal(removedCoverImage(sections), "0d7c7a11-9e57-4f3d-8a57-3c6c1b7f0a02", whose);
    assert.equal(headerOf(sections).coverImageCaptions?.[0]?.text, "Fachada", whose);
    assert.ok(sections.find((section) => section.id === "consideraciones")!.blocks.every((block) => block.titleStyle === "subblock"), whose);
  };
  check(await load(fixture), "read back");
  const duplicated = await duplicateValuation(fixture.user, fixture.publicId);
  check(await load({ publicId: duplicated.id, organizationId: fixture.organizationId }), "its duplicate");

  const cleared = (await load(fixture)).map((section) => ({
    ...section,
    documentTitle: undefined,
    blocks: section.blocks.map((block) => ({ ...block, titleStyle: undefined, coverImageRemoved: undefined, coverImageCaptions: undefined, concepts: block.concepts.filter((concept) => !concept.coverLine) })),
  }));
  await save(fixture, cleared);
  const again = await load(fixture);
  assert.equal(documentPagePresentation(again).documentTitle, undefined);
  assert.equal(removedCoverImage(again), undefined);
  assert.deepEqual(printedCoverLines(headerOf(again)), []);
  assert.ok(again.every((section) => section.blocks.every((block) => block.titleStyle === undefined)));
});

test("a template saved from a valuation takes neither the name of its document nor an image taken out; its editor keeps its own name", async () => {
  const fixture = await createValuationFixture();
  const fileType = await prisma.tipoArchivo.findFirstOrThrow({ where: { SClave: COVER_IMAGE_FILE_TYPE, BActivo: true } });
  const fileId = randomUUID();
  await prisma.archivo.create({
    data: {
      UIdentificadorPublico: fileId, IdOrganizacion: fixture.organizationId, IdUsuarioCarga: fixture.user.id, IdTipoArchivo: fileType.IdTipoArchivo,
      SBucket: "local", SClaveObjeto: `prueba/${fileId}`, SNombreOriginal: "fachada.png", SNombreAlmacenado: `${fileId}.jpg`, STipoMime: "image/jpeg",
      SExtension: ".jpg", SChecksum: "prueba", ITamanoBytes: BigInt(1), BPrivado: true,
    },
  });
  await prisma.$transaction((tx) => relateTemplateCoverImage(tx, { fileId, valuationPublicId: fixture.publicId, organizationId: fixture.organizationId }));
  const set = async (documentTitle: string | undefined, coverImageRemoved: string | undefined) => save(fixture, (await load(fixture)).map((section) => section.id !== "caratula" ? section : {
    ...section, documentTitle, blocks: section.blocks.map((block) => (block.id === COMPANY_HEADER_BLOCK_ID ? { ...block, coverImageRemoved } : block)),
  }));
  const stored = async (publicId: string) => {
    const row = await prisma.plantillaAvaluo.findFirstOrThrow({ where: { UIdentificadorPublico: publicId }, include: { versiones: { where: { BActiva: true }, orderBy: { INumeroVersion: "desc" }, take: 1 } } });
    const content = row.versiones[0].JConfiguracionGeneral as unknown as DocumentTemplateContent;
    return { content, version: row.versiones[0].INumeroVersion, title: content.sections.find((section) => section.id === "caratula")!.documentTitle };
  };
  const template = (name: string, includeData: boolean, replace = false) =>
    createValuationTemplate({ user: fixture.user, name, valuationId: fixture.publicId, includeData, includeImages: true, replace });

  await set("AVALÚO PAZ GIL", fileId);
  for (const includeData of [false, true]) {
    const made = await stored((await template(`Plantilla ${fileId} ${includeData}`, includeData)).id);
    assert.equal(made.title, undefined);
    assert.equal(made.content.coverImage, undefined, "the image taken out stays out");
  }
  await set("AVALÚO PAZ GIL", undefined);
  const name = `Plantilla ${fileId}`;
  const { id } = await template(name, false);
  assert.deepEqual((await stored(id)).content.coverImage, { fileId }, "the one it shows goes");

  // Written in the template's editor, it is the template's, until a valuation replaces its document.
  const first = await stored(id);
  const named = first.content.sections.map((section) => (section.id === "caratula" ? { ...section, documentTitle: "DICTAMEN DEL DESPACHO" } : section));
  await saveValuationTemplateDocument({ user: fixture.user, publicId: id, sections: named, version: first.version, sameSession: false });
  assert.equal((await stored(id)).title, "DICTAMEN DEL DESPACHO");
  await template(name, false, true);
  assert.equal((await stored(id)).title, undefined);
});
