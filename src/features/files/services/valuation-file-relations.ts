/**
 * The files a valuation is related to by its public id: the carátula's
 * principal image, the header's, the images of Datos generales and the land
 * sketches. They hang from the valuation, not from its version, so a copy of
 * the valuation is related to the same stored files, as a valuation made from
 * a template is to its cover (shared-files.ts says when one is deleted).
 */
import type { Prisma } from "@prisma/client";

import { COVER_IMAGE_ENTITY } from "./valuation-cover-image";
import { DATOS_IMAGE_ENTITY } from "./valuation-datos-image";
import { HEADER_IMAGE_ENTITY } from "./valuation-document-header-image";
import { TERRAIN_SKETCH_ENTITY } from "./valuation-terrain-sketch";

/** Relates the copy to the files its source shows today; the ones it replaced stay with it. */
export async function copyValuationFileRelations(
  tx: Prisma.TransactionClient,
  input: { fromPublicId: string; toPublicId: string; organizationId: number },
): Promise<number> {
  const relations = await tx.relacionArchivo.findMany({
    where: {
      archivo: { IdOrganizacion: input.organizationId, BActivo: true, DFechaEliminacion: null },
      OR: [
        { SEntidad: { in: [COVER_IMAGE_ENTITY, HEADER_IMAGE_ENTITY, TERRAIN_SKETCH_ENTITY] }, SIdentificadorEntidad: input.fromPublicId, BPrincipal: true },
        // «valuation:block[:subblock]»: the copy's blocks keep their ids.
        { SEntidad: DATOS_IMAGE_ENTITY, SIdentificadorEntidad: { startsWith: `${input.fromPublicId}:` } },
      ],
    },
    orderBy: { IdRelacionArchivo: "asc" },
  });
  if (!relations.length) return 0;
  const created = await tx.relacionArchivo.createMany({
    // Each with its date, which breaks the ties in the order of the images.
    data: relations.map(({ IdRelacionArchivo: _id, SIdentificadorEntidad, ...data }) => ({
      ...data,
      SIdentificadorEntidad: `${input.toPublicId}${SIdentificadorEntidad.slice(input.fromPublicId.length)}`,
    })),
  });
  return created.count;
}
