import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import {
  SAVE_BASE_HEADER, SAVE_MARK_HEADER, SAVE_TAB_HEADER, STALE_SAVE_CODE, describeSaveConflict, type SaveConflict,
} from "./save-marks";

/**
 * The marks of what is saved whole, in a table of their own that no save locks
 * (migration 068). A save leaves a row while it runs (the claim) and, once
 * what it wrote is committed, a finished one, whose id is the mark: taken
 * after the commit, whoever read the part before has a lower one, however
 * long the save took.
 *
 * Saving a part never waits for another part: the claim takes an advisory lock
 * of its valuation and part for two statements, and reads the valuation
 * without locking it. And the marks never stop a save: when they cannot be
 * read or written, it is logged and the save goes on without the question.
 *
 * A process that dies in between leaves its claim; past CLAIM_MS it says
 * nothing. A save longer than that is still seen when it finishes.
 */
const CLAIM_MS = 3 * 60_000;
/** First key of the advisory locks of a part being claimed; the second is the hash of valuation and part. */
const SAVE_LOCK_NAMESPACE = 8268;
/** Longest the claim may take: two statements, behind another claim of the same part at most. */
const CLAIM_OPTIONS = { maxWait: 2_000, timeout: 2_000 } as const;

/** Longest a save waits for its marks at each step, the table itself locked (a migration) included. */
const MARKS_WAIT_MS = 5_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type MarkInput = { publicId: string; user: Pick<AuthUser, "id" | "organizationId">; key: string; tab: string };

/** The valuation of the firm being worked on, read without locking it. */
const valuationOf = (input: { publicId: string; organizationId: number }) => Prisma.sql`
  SELECT a."IdAvaluo" FROM "devpware_avaluos" a
  WHERE a."UIdentificadorPublico" = ${input.publicId}::uuid AND a."IdOrganizacion" = ${input.organizationId} AND a."BActivo" AND NOT a."BBloqueado"`;

const underWay = Prisma.sql`"DFechaGuardado" > now() - make_interval(secs => ${CLAIM_MS / 1000}::double precision)`;

/** A save of the part, or why it does not start. `claimId` is null when the valuation takes no mark or the marks failed. */
type Claim = { ok: true; claimId: number | null } | { ok: false; conflict: SaveConflict };

type ClaimRow = { claimId: number | null; mark: number | null; userId: number | null; at: Date | null };

async function claimSave(input: MarkInput & { base: number | null }): Promise<Claim> {
  if (!UUID.test(input.publicId)) return { ok: true, claimId: null };
  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(${SAVE_LOCK_NAMESPACE}::int, hashtext(${`${input.publicId}:${input.key}`}))`);
    // A statement of its own: what the claim before wrote is seen only after its lock is released.
    const rows = await tx.$queryRaw<ClaimRow[]>(Prisma.sql`
      WITH valuation AS (${valuationOf({ publicId: input.publicId, organizationId: input.user.organizationId })}),
      newer AS (
        SELECT g."IdGuardadoParte", g."IdUsuario", g."DFechaGuardado" FROM "devpware_guardados_partes" g JOIN valuation USING ("IdAvaluo")
        WHERE g."SParte" = ${input.key} AND g."SPestana" <> ${input.tab} AND g."IdGuardadoParte" > ${input.base}::int AND (g."BTerminado" OR ${underWay})
        ORDER BY g."IdGuardadoParte" DESC LIMIT 1
      ),
      claim AS (
        INSERT INTO "devpware_guardados_partes" ("IdAvaluo", "SParte", "SPestana", "IdUsuario")
        SELECT "IdAvaluo", ${input.key}, ${input.tab}, ${input.user.id}::int FROM valuation WHERE NOT EXISTS (SELECT 1 FROM newer)
        RETURNING "IdGuardadoParte"
      )
      SELECT (SELECT "IdGuardadoParte" FROM claim) AS "claimId", n."IdGuardadoParte" AS "mark", n."IdUsuario" AS "userId", n."DFechaGuardado" AS "at"
      FROM valuation LEFT JOIN newer n ON TRUE`);
    return rows[0] ?? null;
  }, CLAIM_OPTIONS);
  if (!row || row.mark === null) return { ok: true, claimId: row?.claimId ?? null };
  const person = await prisma.usuario.findUnique({ where: { IdUsuario: row.userId! }, select: { SNombre: true, SApellidoPaterno: true } });
  return {
    ok: false,
    conflict: {
      key: input.key, mark: row.mark, sameUser: row.userId === input.user.id, at: row.at!.toISOString(),
      name: [person?.SNombre, person?.SApellidoPaterno].filter(Boolean).join(" "),
    },
  };
}

/** The mark the save leaves, once committed; the claim and the marks before it are not needed any more. */
async function finishSave(input: MarkInput, claimId: number | null): Promise<number | null> {
  if (!UUID.test(input.publicId)) return null;
  const rows = await prisma.$queryRaw<Array<{ mark: number }>>(Prisma.sql`
    WITH valuation AS (${valuationOf({ publicId: input.publicId, organizationId: input.user.organizationId })}),
    finished AS (
      INSERT INTO "devpware_guardados_partes" ("IdAvaluo", "SParte", "SPestana", "IdUsuario", "BTerminado")
      SELECT "IdAvaluo", ${input.key}, ${input.tab}, ${input.user.id}::int, TRUE FROM valuation
      RETURNING "IdGuardadoParte", "IdAvaluo"
    ),
    pruned AS (
      DELETE FROM "devpware_guardados_partes" g USING finished f
      WHERE g."IdAvaluo" = f."IdAvaluo" AND g."SParte" = ${input.key}
        AND (g."IdGuardadoParte" = ${claimId}::int OR (g."BTerminado" AND g."IdGuardadoParte" < f."IdGuardadoParte") OR (NOT g."BTerminado" AND NOT ${underWay}))
    )
    SELECT "IdGuardadoParte" AS "mark" FROM finished`);
  return rows[0]?.mark ?? null;
}

/** What was not saved in the end leaves no mark. */
async function releaseSave(claimId: number | null) {
  if (claimId !== null) await prisma.$executeRaw(Prisma.sql`DELETE FROM "devpware_guardados_partes" WHERE "IdGuardadoParte" = ${claimId}`);
}

/** The marks are beside the save: what fails or hangs in them is logged, never answered. */
async function orWithout<T>(step: string, key: string, run: () => Promise<T>, without: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer in ${MARKS_WAIT_MS} ms`)), MARKS_WAIT_MS); }),
    ]);
  } catch (error) {
    console.error("[SAVE_MARKS]", step, key, error instanceof Error ? error.message : error);
    return without;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Saves what a tab sends, unless another one saved the same part since the
 * tab read it, or is saving it: then nothing is written and the answer (409)
 * says who and when. The answer of a save carries the mark it left. One that
 * says no base (a client of before, a script) writes as always, and the tab's
 * own saves never conflict with each other.
 */
export async function withSaveMark(input: { request: Request; publicId: string; user: AuthUser; key: string }, save: () => Promise<NextResponse>): Promise<NextResponse> {
  const { publicId, user, key } = input;
  const sent = Number.parseInt(input.request.headers.get(SAVE_BASE_HEADER) ?? "", 10);
  const base = Number.isInteger(sent) && sent >= 0 && sent <= 2_147_483_647 ? sent : null;
  const part = { publicId, user, key, tab: (input.request.headers.get(SAVE_TAB_HEADER) ?? "").slice(0, 60) };
  const claim = await orWithout<Claim>("claim", key, () => claimSave({ ...part, base }), { ok: true, claimId: null });
  if (!claim.ok) {
    return NextResponse.json({ error: `No se guardó. ${describeSaveConflict(claim.conflict)}`, code: STALE_SAVE_CODE, conflict: claim.conflict }, { status: 409 });
  }
  let response: NextResponse;
  try {
    response = await save();
  } catch (error) {
    await orWithout("release", key, () => releaseSave(claim.claimId), undefined);
    throw error;
  }
  if (!response.ok) {
    await orWithout("release", key, () => releaseSave(claim.claimId), undefined);
    return response;
  }
  const mark = await orWithout("finish", key, () => finishSave(part, claim.claimId), null);
  if (mark !== null) response.headers.set(SAVE_MARK_HEADER, String(mark));
  return response;
}

/** The mark of what is about to be read: of the last save finished, zero when nobody has saved it; null when it cannot be known. */
export async function readSaveMark(input: { publicId: string; organizationId: number; key: string }): Promise<number | null> {
  if (!UUID.test(input.publicId)) return 0;
  return orWithout<number | null>("read", input.key, async () => {
    const rows = await prisma.$queryRaw<Array<{ mark: number | null }>>(Prisma.sql`
      SELECT max(g."IdGuardadoParte") AS "mark" FROM "devpware_guardados_partes" g JOIN "devpware_avaluos" a USING ("IdAvaluo")
      WHERE a."UIdentificadorPublico" = ${input.publicId}::uuid AND a."IdOrganizacion" = ${input.organizationId} AND g."SParte" = ${input.key} AND g."BTerminado"`);
    return rows[0]?.mark ?? 0;
  }, null);
}

/** What a panel reads, with the mark its next save is based on. */
export async function markedResponse(read: () => Promise<unknown>, input: { publicId: string; organizationId: number; key: string }): Promise<NextResponse> {
  // Before the data: a save in between is seen as later than what was read.
  const mark = await readSaveMark(input);
  const response = NextResponse.json({ data: await read() });
  if (mark !== null) response.headers.set(SAVE_MARK_HEADER, String(mark));
  return response;
}
