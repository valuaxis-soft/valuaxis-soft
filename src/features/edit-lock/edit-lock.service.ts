/**
 * Who is inside what (migration 069): one row per valuation or template that
 * was ever opened to edit. It is held while its last heartbeat is recent; on
 * leaving, the row stays with its heartbeat in the past, so a page that comes
 * back knows whether somebody else was inside meanwhile.
 *
 * Taking it is one statement on the primary key: of two requests at the same
 * instant only one gets it. No foreign keys: a heartbeat neither waits for a
 * save nor makes one wait.
 */
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import { AUTH_PERMISSIONS, type AuthUser } from "@/features/auth/model";
import { hasPermission } from "@/features/auth/permissions";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { auditValuation } from "@/features/valuations/services/valuation-audit";
import { prisma } from "@/infrastructure/database/prisma-client";
import {
  EDIT_LOCKED_CODE, EDIT_LOCK_LEAVING_MS, EDIT_LOCK_TTL_MS, EDIT_TAB_HEADER, deviceName, refusalText,
  type EditLockAnswer, type EditLockHolder, type EditLockObject, type EditLockRequest,
} from "./edit-lock";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LockUser = Pick<AuthUser, "id" | "organizationId">;
type Target = { object: EditLockObject; id: string };

type LockRow = {
  userId: number; tab: string; since: Date; device: string; live: boolean; leaving: boolean; previousTab: string | null; releasedTab: string | null; releasedBy: number | null;
};

const seconds = (ms: number) => Prisma.sql`make_interval(secs => ${ms / 1000}::double precision)`;
/** Recent enough to be inside; a page that is going away, only for the moment a reload takes. */
const live = (table: Prisma.Sql) => Prisma.sql`(${table}."DFechaLatido" > now() - (CASE WHEN ${table}."BSaliendo" THEN ${seconds(EDIT_LOCK_LEAVING_MS)} ELSE ${seconds(EDIT_LOCK_TTL_MS)} END))`;
const row = Prisma.sql`c`;

/** Whether there is something to edit: the firm's, alive and not concluded. */
async function isEditable({ object, id }: Target, organizationId: number): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const found = object === "AVALUO"
    ? await prisma.avaluo.findFirst({
        where: { UIdentificadorPublico: id, IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null, BBloqueado: false },
        select: { IdAvaluo: true },
      })
    : await prisma.plantillaAvaluo.findFirst({
        where: { UIdentificadorPublico: id, IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null },
        select: { IdPlantillaAvaluo: true },
      });
  return found !== null;
}

async function readLock({ object, id }: Target, organizationId: number): Promise<LockRow | null> {
  if (!UUID.test(id)) return null;
  const rows = await prisma.$queryRaw<LockRow[]>(Prisma.sql`
    SELECT c."IdUsuario" AS "userId", c."SPestana" AS "tab", c."DFechaInicio" AS "since", c."SEquipo" AS "device", ${live(row)} AS "live",
      c."BSaliendo" AS "leaving", c."SPestanaAnterior" AS "previousTab", c."SPestanaLiberada" AS "releasedTab", c."IdUsuarioLibero" AS "releasedBy"
    FROM "devpware_candados_edicion" c
    WHERE c."SObjeto" = ${object} AND c."UIdentificador" = ${id}::uuid AND c."IdOrganizacion" = ${organizationId}`);
  return rows[0] ?? null;
}

async function personName(userId: number | null): Promise<string> {
  if (userId === null) return "";
  const person = await prisma.usuario.findUnique({ where: { IdUsuario: userId }, select: { SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true } });
  return [person?.SNombre, person?.SApellidoPaterno, person?.SApellidoMaterno].filter(Boolean).join(" ");
}

const holderOf = async (lock: LockRow, userId: number): Promise<EditLockHolder> =>
  ({ name: await personName(lock.userId), since: lock.since.toISOString(), sameUser: lock.userId === userId, device: lock.device });

type TakeRow = { since: Date; beforeTab: string | null };

/**
 * Takes the lock, in one statement: nobody holds it, or this same tab does (or
 * did before its reload), or it is the same person asking to go on here, or
 * the page that had it is going away. A heartbeat takes nothing from a page
 * that is reloading, nor takes back what an administrator let go.
 */
async function take(target: Target, user: LockUser, input: { tab: string; previous?: string | null; own?: boolean; beat?: boolean; force?: boolean; device: string }): Promise<TakeRow | null> {
  const mine = input.previous ? [input.tab, input.previous] : [input.tab];
  const allowed = input.force ? Prisma.sql`TRUE` : Prisma.sql`
    (NOT ${live(row)}
      OR (c."IdUsuario" = ${user.id}::int AND (c."SPestana" IN (${Prisma.join(mine)}) OR (c."BSaliendo" AND NOT ${input.beat === true}::boolean) OR ${input.own === true}::boolean)))
    AND (${input.beat !== true}::boolean OR c."SPestanaLiberada" IS DISTINCT FROM ${input.tab})`;
  const rows = await prisma.$queryRaw<TakeRow[]>(Prisma.sql`
    WITH before AS (
      SELECT "SPestana" FROM "devpware_candados_edicion" WHERE "SObjeto" = ${target.object} AND "UIdentificador" = ${target.id}::uuid
    )
    INSERT INTO "devpware_candados_edicion" AS c ("SObjeto", "UIdentificador", "IdOrganizacion", "IdUsuario", "SPestana", "SPestanaAnterior", "SEquipo")
    VALUES (${target.object}, ${target.id}::uuid, ${user.organizationId}::int, ${user.id}::int, ${input.tab}, ${input.previous ?? null}, ${input.device})
    ON CONFLICT ("SObjeto", "UIdentificador") DO UPDATE SET
      "IdOrganizacion" = EXCLUDED."IdOrganizacion",
      "IdUsuario" = EXCLUDED."IdUsuario",
      "SPestana" = EXCLUDED."SPestana",
      "SPestanaAnterior" = COALESCE(EXCLUDED."SPestanaAnterior", CASE WHEN c."SPestana" = ${input.tab} THEN c."SPestanaAnterior" END),
      "SEquipo" = EXCLUDED."SEquipo",
      "DFechaInicio" = CASE WHEN ${live(row)} AND c."IdUsuario" = ${user.id}::int AND c."SPestana" IN (${Prisma.join(mine)}) THEN c."DFechaInicio" ELSE now() END,
      "DFechaLatido" = now(),
      "BSaliendo" = FALSE,
      "SPestanaLiberada" = ${input.force ? Prisma.sql`c."SPestana"` : Prisma.sql`NULL`},
      "IdUsuarioLibero" = ${input.force ? Prisma.sql`${user.id}::int` : Prisma.sql`NULL`}
    WHERE ${allowed}
    RETURNING c."DFechaInicio" AS "since", (SELECT "SPestana" FROM before) AS "beforeTab"`);
  return rows[0] ?? null;
}

/** Why it was not taken: who is inside, or who let it go from this page. */
async function refused(target: Target, user: LockUser, tab: string): Promise<EditLockAnswer | null> {
  const lock = await readLock(target, user.organizationId);
  if (!lock) return null;
  if (lock.live && !(lock.userId === user.id && lock.tab === tab)) return { state: "taken", holder: await holderOf(lock, user.id) };
  if (lock.releasedTab === tab) return { state: "released", by: await personName(lock.releasedBy) };
  return null;
}

/** Enters, goes on, beats or leaves; what it answers is what the page shows. */
export async function editLockAction(target: Target, user: AuthUser, input: EditLockRequest, request: Request): Promise<EditLockAnswer> {
  if (input.action === "salir") {
    await leave(target, user, input.tab, input.leaving === true);
    return { state: "closed" };
  }
  if (!(await isEditable(target, user.organizationId))) return { state: "closed" };
  const device = deviceName(request.headers.get("user-agent"));
  const previous = input.action === "entrar" ? input.previous ?? null : null;
  const forced = input.action === "liberar" ? await readLock(target, user.organizationId) : null;
  // Who lets it go may come in while the holder leaves: tried again, nobody is left out by that instant.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const taken = await take(target, user, {
      tab: input.tab,
      previous,
      own: input.action === "continuar",
      beat: input.action === "latir",
      force: input.action === "liberar",
      device,
    });
    if (taken) {
      if (forced?.live && !(forced.userId === user.id && forced.tab === input.tab)) await auditRelease(target, user, forced, request);
      return { state: "inside", since: taken.since.toISOString(), changed: taken.beforeTab !== null && taken.beforeTab !== input.tab && taken.beforeTab !== previous };
    }
    const answer = await refused(target, user, input.tab);
    if (answer) return answer;
  }
  throw new Error("The edit lock could not be read");
}

/** Out: nobody is inside any more; going away, the place is kept for the moment a reload takes. */
async function leave({ object, id }: Target, user: LockUser, tab: string, leaving: boolean) {
  if (!UUID.test(id)) return;
  await prisma.$executeRaw(Prisma.sql`
    UPDATE "devpware_candados_edicion" c
    SET "BSaliendo" = ${leaving}::boolean, "DFechaLatido" = ${leaving ? Prisma.sql`now()` : Prisma.sql`'epoch'::timestamptz`}
    WHERE c."SObjeto" = ${object} AND c."UIdentificador" = ${id}::uuid AND c."IdOrganizacion" = ${user.organizationId} AND c."IdUsuario" = ${user.id} AND c."SPestana" = ${tab}
      AND (NOT ${leaving}::boolean OR ${live(row)})`);
}

/** Who may let somebody else's lock go: whoever administers the firm. */
export const canReleaseEditLock = (user: AuthUser) => hasPermission(user, AUTH_PERMISSIONS.manageUsers);

/** In the valuation's history (and the firm's log): who let whom out. */
async function auditRelease(target: Target, user: AuthUser, lock: LockRow, request: Request) {
  const metadata = { liberado: await personName(lock.userId), desde: lock.since.toISOString() };
  if (target.object === "AVALUO") {
    await auditValuation({ action: "LOCK_RELEASE", user, valuationPublicId: target.id, request, metadata });
    return;
  }
  await recordAuditEvent({
    typeKey: "MODIFICACION", organizationId: user.organizationId, userId: user.id,
    entity: "PlantillaAvaluo", entityId: target.id, action: "TEMPLATE_LOCK_RELEASE", result: "EXITOSO", metadata,
  });
}

/** Who is inside now, read before showing the editor; null when it is free (or it is this same person's, going away). */
export async function currentEditLock(target: Target, user: LockUser): Promise<EditLockHolder | null> {
  const lock = await readLock(target, user.organizationId);
  return lock?.live ? holderOf(lock, user.id) : null;
}

/** Who is inside each of the valuations of a list, by their public id. */
export async function editLocksOf(ids: string[], organizationId: number): Promise<Map<string, string>> {
  const valid = ids.filter((id) => UUID.test(id));
  if (!valid.length) return new Map();
  const rows = await prisma.$queryRaw<Array<{ id: string; name: string | null; last: string | null }>>(Prisma.sql`
    SELECT c."UIdentificador"::text AS "id", u."SNombre" AS "name", u."SApellidoPaterno" AS "last"
    FROM "devpware_candados_edicion" c JOIN "devpware_usuarios" u ON u."IdUsuario" = c."IdUsuario"
    WHERE c."SObjeto" = 'AVALUO' AND c."IdOrganizacion" = ${organizationId} AND c."UIdentificador" IN (${Prisma.join(valid.map((id) => Prisma.sql`${id}::uuid`))}) AND ${live(row)}`);
  return new Map(rows.map((item) => [item.id, [item.name, item.last].filter(Boolean).join(" ")]));
}

/**
 * The refusal (409) of a write sent by whoever is not inside, or null to go
 * on. Nobody inside, or a page whose heartbeats were late and whose place
 * nobody took: it goes on. A request that names no tab (a client of before, a
 * script) is the person's own, as is one while their other page is closing.
 */
export async function editLockRefusal(request: Request, target: Target, user: LockUser): Promise<NextResponse | null> {
  const lock = await readLock(target, user.organizationId);
  if (!lock) return null;
  const tab = request.headers.get(EDIT_TAB_HEADER)?.slice(0, 60) ?? "";
  const refuse = (error: string, holder: EditLockHolder) => NextResponse.json({ error, code: EDIT_LOCKED_CODE, lock: holder }, { status: 409 });
  if (tab && lock.releasedTab === tab) {
    const by = await personName(lock.releasedBy);
    return refuse(`No se hizo el cambio: ${by || "un administrador"} liberó ${target.object === "AVALUO" ? "este avalúo" : "esta plantilla"} y tu página quedó en pausa.`, await holderOf(lock, user.id));
  }
  if (!lock.live) return null;
  if (lock.userId === user.id && (!tab || lock.leaving || tab === lock.tab || tab === lock.previousTab)) return null;
  const holder = await holderOf(lock, user.id);
  return refuse(refusalText(target.object, holder), holder);
}

/** `editLockRefusal` of a route of a valuation, with its params still to be read. */
export async function valuationEditRefusal(request: Request, params: Promise<{ id: string }>, user: LockUser) {
  return editLockRefusal(request, { object: "AVALUO", id: (await params).id }, user);
}
