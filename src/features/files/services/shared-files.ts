import type { Prisma } from "@prisma/client";

/**
 * Which of the files another valuation shows: a copy is related to the same
 * stored files as its source (valuation-file-relations.ts), and a file leaves
 * the storage only when the valuation deleting it is the last one.
 */
export async function filesShownElsewhere(
  client: Prisma.TransactionClient,
  fileIds: readonly bigint[],
  valuationPublicId: string,
): Promise<Set<bigint>> {
  if (!fileIds.length) return new Set();
  const others = await client.relacionArchivo.findMany({
    where: {
      IdArchivo: { in: [...fileIds] },
      // The identifier is the valuation's id, or starts with it («valuation:block»).
      NOT: { SIdentificadorEntidad: { startsWith: valuationPublicId } },
      // One it replaced (no longer its principal) is not shown; the images of a block are all shown.
      OR: [{ BPrincipal: true }, { SIdentificadorEntidad: { contains: ":" } }],
    },
    select: { IdArchivo: true },
  });
  return new Set(others.map((row) => row.IdArchivo));
}
