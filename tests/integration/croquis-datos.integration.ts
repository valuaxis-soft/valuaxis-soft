/**
 * Video 10.2, 14:12: a croquis of location added in Datos generales is saved
 * and reloaded there, with its file and its marker (what the generator opens
 * again from it), though the Datos file service does not list it.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { withInsertedCroquis } from "../../src/features/maps/croquis-document";
import { initialSectionsFor, mergeDatosImages } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import type { AppSection } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { extractStorageKey } from "../../src/features/valuations/services/image-source";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

const datosSection = (): AppSection => ({
  id: "datos",
  label: "",
  title: "DATOS GENERALES",
  sourceFile: "",
  enabled: true,
  required: false,
  blocks: [{ id: "datos-uno", title: "DATOS GENERALES", sectionLabel: "", enabled: true, required: false, concepts: [{ id: "datos-a", label: "Solicitante", value: "Cliente de prueba", enabled: true }], apartados: [], tables: [], images: [] }],
});

test("a croquis in Datos generales reloads there with its file and its marker", async () => {
  const fixture = await createValuationFixture();
  const key = "uploads/2026-12/croquis-datos.png";
  const inserted = withInsertedCroquis([datosSection()], { sectionId: "datos", blockId: "datos-uno" }, [
    { kind: "micro", id: "croquis-micro", src: `/api/archivos/imagen?key=${encodeURIComponent(key)}`, marker: { kind: "micro", frame: { offset: [0, 0], zoom: 15 } } },
  ]);
  assert.deepEqual(inserted.imageIds, ["croquis-micro"]);

  await saveValuationSections({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user: fixture.user,
    sections: buildSectionsPayload(inserted.sections) as never,
  });

  const detail = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  const reloaded = initialSectionsFor(detail).find((section) => getCanonicalSectionKey(section.id) === getCanonicalSectionKey("datos"));
  assert.ok(reloaded, "Datos generales reloads");
  const [section] = mergeDatosImages([reloaded], []);
  const image = section.blocks.flatMap((block) => block.images).find((item) => item.id === "croquis-micro");
  assert.ok(image, "the croquis is still in Datos generales");
  assert.equal(extractStorageKey(image.src), key);
  assert.equal(image.croquis?.kind, "micro");
  assert.equal(image.croquis?.frame?.zoom, 15);
});
