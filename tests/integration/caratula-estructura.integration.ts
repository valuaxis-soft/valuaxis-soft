/**
 * Video 9.1: the name of the document, the style of a block's title and the
 * appraiser's own concepts of «Dictamen valuatorio» are saved, read back and
 * copied by «Duplicar»; a valuation that has none is saved as before.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { COMPANY_HEADER_BLOCK_ID } from "../../src/features/valuations/services/caratula-company-header";
import { printedCoverLines, removedCoverImage } from "../../src/features/valuations/services/cover-lines";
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
