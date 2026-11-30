import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import {
  SAVE_BASE_HEADER, SAVE_MARKS_KEY, SAVE_MARK_HEADER, SAVE_TAB_HEADER, STALE_SAVE_CODE, describeSaveConflict, saveConflictOf, saveMarkOf, type SaveConflict, type SaveMark,
} from "./save-marks";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The working version of a valuation of the firm, locked while its marks are read and written. */
async function lockedVersion(tx: Prisma.TransactionClient, publicId: string, organizationId: number) {
  if (!UUID.test(publicId)) return null;
  const rows = await tx.$queryRaw<Array<{ id: number; configuration: Prisma.JsonValue }>>(Prisma.sql`
    SELECT v."IdVersionAvaluo" AS "id", v."JConfiguracionCalculo" AS "configuration"
    FROM "devpware_versiones_avaluos" v
    JOIN "devpware_avaluos" a ON a."IdVersionTrabajo" = v."IdVersionAvaluo"
    WHERE a."UIdentificadorPublico" = ${publicId}::uuid AND a."IdOrganizacion" = ${organizationId} AND a."BActivo" AND NOT a."BBloqueado"
    FOR UPDATE OF v`);
  return rows[0] ?? null;
}

/** One mark written beside the others, and beside the rest of the configuration. */
const writeMark = (tx: Prisma.TransactionClient, versionId: number, key: string, mark: SaveMark | null) => tx.$executeRaw(Prisma.sql`
  UPDATE "devpware_versiones_avaluos" SET "JConfiguracionCalculo" = COALESCE("JConfiguracionCalculo", '{}'::jsonb)
    || jsonb_build_object(${SAVE_MARKS_KEY}::text, ${mark
      ? Prisma.sql`COALESCE("JConfiguracionCalculo"->${SAVE_MARKS_KEY}::text, '{}'::jsonb) || jsonb_build_object(${key}::text, ${JSON.stringify(mark)}::jsonb)`
      : Prisma.sql`COALESCE("JConfiguracionCalculo"->${SAVE_MARKS_KEY}::text, '{}'::jsonb) - ${key}::text`})
  WHERE "IdVersionAvaluo" = ${versionId}`);

type Claim =
  | { ok: true; versionId: number | null; mark: SaveMark | null; previous: SaveMark | null }
  | { ok: false; conflict: SaveConflict };

async function claimSave(input: { request: Request; publicId: string; user: AuthUser; key: string }): Promise<Claim> {
  const tab = (input.request.headers.get(SAVE_TAB_HEADER) ?? "").slice(0, 60);
  const base = Number.parseInt(input.request.headers.get(SAVE_BASE_HEADER) ?? "", 10);
  return prisma.$transaction(async (tx) => {
    const version = await lockedVersion(tx, input.publicId, input.user.organizationId);
    if (!version) return { ok: true, versionId: null, mark: null, previous: null };
    const previous = saveMarkOf(version.configuration, input.key);
    const conflict = saveConflictOf(previous, { key: input.key, tab, base: Number.isInteger(base) && base >= 0 ? base : null, userId: input.user.id });
    if (conflict) {
      const person = await tx.usuario.findUnique({ where: { IdUsuario: previous!.userId }, select: { SNombre: true, SApellidoPaterno: true } });
      return { ok: false, conflict: { ...conflict, name: [person?.SNombre, person?.SApellidoPaterno].filter(Boolean).join(" ") } };
    }
    const mark = { n: (previous?.n ?? 0) + 1, tab, userId: input.user.id, at: new Date().toISOString() };
    await writeMark(tx, version.id, input.key, mark);
    return { ok: true, versionId: version.id, mark, previous };
  });
}

/** What was not saved in the end leaves no mark, unless somebody saved after. */
async function releaseSave(claim: Extract<Claim, { ok: true }>, key: string) {
  if (claim.versionId === null || !claim.mark) return;
  const { versionId, mark, previous } = claim;
  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ configuration: Prisma.JsonValue }>>(Prisma.sql`
      SELECT "JConfiguracionCalculo" AS "configuration" FROM "devpware_versiones_avaluos" WHERE "IdVersionAvaluo" = ${versionId} FOR UPDATE`);
    const current = saveMarkOf(rows[0]?.configuration, key);
    if (current && current.n === mark.n && current.tab === mark.tab) await writeMark(tx, versionId, key, previous);
  });
}

/**
 * Saves what a tab sends, unless another one saved the same part since the
 * tab read it: then nothing is written and the answer (409) says who and
 * when. The answer of a save carries the mark it left.
 */
export async function withSaveMark(input: { request: Request; publicId: string; user: AuthUser; key: string }, save: () => Promise<NextResponse>): Promise<NextResponse> {
  const claim = await claimSave(input);
  if (!claim.ok) {
    return NextResponse.json({ error: `No se guardó. ${describeSaveConflict(claim.conflict)}`, code: STALE_SAVE_CODE, conflict: claim.conflict }, { status: 409 });
  }
  try {
    const response = await save();
    if (!response.ok) await releaseSave(claim, input.key);
    else if (claim.mark) response.headers.set(SAVE_MARK_HEADER, String(claim.mark.n));
    return response;
  } catch (error) {
    await releaseSave(claim, input.key).catch(() => undefined);
    throw error;
  }
}

/** What a panel reads, with the mark its next save is based on. */
export async function markedResponse(read: () => Promise<unknown>, input: { publicId: string; organizationId: number; key: string }): Promise<NextResponse> {
  // Before the data: a save in between is seen as later than what was read.
  const version = UUID.test(input.publicId) ? await prisma.avaluo.findFirst({
    where: { UIdentificadorPublico: input.publicId, IdOrganizacion: input.organizationId },
    select: { versionTrabajo: { select: { JConfiguracionCalculo: true } } },
  }) : null;
  const response = NextResponse.json({ data: await read() });
  response.headers.set(SAVE_MARK_HEADER, String(saveMarkOf(version?.versionTrabajo?.JConfiguracionCalculo, input.key)?.n ?? 0));
  return response;
}
