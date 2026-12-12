import { Prisma, type SuspensionCuenta } from "@prisma/client";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { revokeUserSessions } from "@/features/auth/repositories/session.repository";
import { prisma } from "@/infrastructure/database/prisma-client";
import { sendLoggedAccountNotice } from "./account-notice-log";
import {
  ACCOUNT_DATA_BLOCKING_YEARS,
  ACCOUNT_RESTRICTION_KINDS,
  ACCOUNT_STATES,
  ARCO_ANSWER_BUSINESS_DAYS,
  CLARIFICATION_BUSINESS_DAYS,
  accountStanding,
  addYears,
  businessDaysDeadline,
  isIdentityCheck,
  isSuspensionCause,
  restrictionFromRow,
  terminationDownloadEnds,
  type AccountRestrictionEnd,
  type AccountRestrictionKind,
  type AccountStanding,
  type AccountState,
  type SuspensionCause,
} from "./account-standing-rules";

/**
 * The states of an account (Terms 14.1–14.4; docs/CUENTAS.md). Nothing here
 * touches the credit ledger or deletes data: every state but «Activa» closes
 * the access, and each keeps its own records (dates in the row, the other
 * steps in its log, an entry in the audit, every email in the notice log).
 */

export class AccountStandingError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 400) {
    super(message);
    this.name = "AccountStandingError";
  }
}

type Person = { id: number; name: string; email: string };
type Operator = { id: number; organizationId: number };
type RequestMeta = { ip?: string | null; userAgent?: string | null };

const toRestriction = restrictionFromRow;

/** A step of a state without a column of its own (migration 074). */
export type AccountLogEntry = {
  tipo: "SOLICITUD_REACTIVACION" | "ENTREGA" | "VERIFICACION_IDENTIDAD" | "REACTIVACION_USUARIO" | "DEVOLUCION" | "TERMINACION";
  fecha: string;
  detalle?: string;
  /** Who recorded it: the operator's id, or USUARIO. */
  por: number | "USUARIO" | "PROCESO";
  monto?: string;
  referencia?: string;
};

/** Appends a step to the row's log, atomically; the log is never rewritten. */
async function appendLog(rowId: number, entry: AccountLogEntry, db: Prisma.TransactionClient | typeof prisma = prisma) {
  await db.$executeRaw(Prisma.sql`
    UPDATE "devpware_suspensiones_cuentas"
    SET "JBitacora" = "JBitacora" || ${JSON.stringify([entry])}::jsonb, "DFechaModificacion" = CURRENT_TIMESTAMP
    WHERE "IdSuspensionCuenta" = ${rowId}
  `);
}

export const readLog = (value: Prisma.JsonValue): AccountLogEntry[] => (Array.isArray(value) ? (value as unknown as AccountLogEntry[]) : []);

/** The rows still open (a notice not in effect yet, or a restriction in effect). */
export function openRestrictions(userId: number, db: Prisma.TransactionClient = prisma) {
  return db.suspensionCuenta.findMany({ where: { IdUsuario: userId, DFechaFin: null }, orderBy: { DFechaSolicitud: "desc" } });
}

export async function getAccountStanding(userId: number, now = new Date()): Promise<AccountStanding> {
  return accountStanding((await openRestrictions(userId)).map(toRestriction), now);
}

/** What «Mi cuenta» and the private pages show about the account's standing. */
export type AccountStandingView = {
  standing: AccountStanding;
  /** A notice not in effect yet: of suspension, with its deadline to clarify, or of inactivity. */
  pendingNotice: { kind: AccountRestrictionKind; cause: SuspensionCause | null; deadline: string | null } | null;
};

export async function getAccountStandingView(userId: number, now = new Date()): Promise<AccountStandingView> {
  const rows = await openRestrictions(userId);
  const pending = rows.find((row) => !row.DFechaInicio);
  return {
    standing: accountStanding(rows.map(toRestriction), now),
    pendingNotice: pending
      ? {
          kind: pending.STipo as AccountRestrictionKind,
          cause: isSuspensionCause(pending.SCausa) ? pending.SCausa : null,
          deadline: pending.DFechaLimiteAclaracion?.toISOString() ?? null,
        }
      : null,
  };
}

async function audit(action: string, row: SuspensionCuenta, actor: { userId: number; organizationId?: number | null }, meta: RequestMeta = {}) {
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: actor.organizationId ?? null,
    userId: actor.userId,
    entity: "Cuenta",
    entityId: row.UIdentificadorPublico,
    action,
    result: "OK",
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { usuario: row.IdUsuario, tipo: row.STipo, causa: row.SCausa },
  });
}

async function findPerson(where: { id?: number; email?: string }) {
  const user = await prisma.usuario.findFirst({
    where: where.id ? { IdUsuario: where.id } : { SCorreo: { equals: where.email?.trim() ?? "", mode: "insensitive" } },
    select: { IdUsuario: true, SNombre: true, SApellidoPaterno: true, SCorreo: true, DFechaEliminacion: true },
  });
  if (!user || user.DFechaEliminacion) throw new AccountStandingError("No hay una cuenta con ese correo.", 404);
  return { id: user.IdUsuario, name: `${user.SNombre} ${user.SApellidoPaterno ?? ""}`.trim(), email: user.SCorreo };
}

/**
 * A closure (matrix 1.11): the request with its date and time, the access
 * blocked at once and the data's blocking scheduled (privacy notice 7.3: the
 * data are blocked during the prescription and then suppressed). The balance
 * and the valuations stay; the valuations follow their own retention. Asking
 * again while closed returns the same request.
 */
async function closeAccount(person: Person, origin: "USUARIO" | "CORREO", actor: { userId: number; organizationId?: number | null; operatorId?: number }, meta: RequestMeta, now: Date) {
  const open = await prisma.suspensionCuenta.findFirst({
    where: { IdUsuario: person.id, STipo: ACCOUNT_RESTRICTION_KINDS.closure, DFechaFin: null },
  });
  if (open) return { row: open, created: false };

  const row = await prisma.suspensionCuenta.create({
    data: {
      IdUsuario: person.id,
      STipo: ACCOUNT_RESTRICTION_KINDS.closure,
      SOrigen: origin,
      BBloqueaAcceso: true,
      DFechaSolicitud: now,
      DFechaAviso: now,
      DFechaInicio: now,
      DFechaSupresionProgramada: addYears(now, ACCOUNT_DATA_BLOCKING_YEARS),
      IdUsuarioOperador: actor.operatorId ?? null,
      SDireccionIP: meta.ip?.slice(0, 80) ?? null,
    },
  });
  await revokeUserSessions(person.id);
  await audit(origin === "USUARIO" ? "ACCOUNT_CLOSURE_REQUESTED" : "ACCOUNT_CLOSURE_RECORDED", row, actor, meta);
  await sendLoggedAccountNotice({
    userId: person.id,
    to: person.email,
    notice: { kind: "BAJA", recipientName: person.name, email: person.email, requestedAt: now },
    entity: { name: "SuspensionCuenta", id: row.UIdentificadorPublico },
  });
  return { row, created: true };
}

/** «Dar de baja mi cuenta» in «Mi cuenta». */
export async function requestAccountClosure(user: Person & { organizationId: number }, meta: RequestMeta = {}, now = new Date()) {
  const { row } = await closeAccount(user, "USUARIO", { userId: user.id, organizationId: user.organizationId }, meta, now);
  return { requestedAt: row.DFechaSolicitud.toISOString() };
}

/** A closure the person asked for by email (Terms 14.3), recorded by the operator. */
export async function recordClosureByEmail(operator: Operator, email: string, now = new Date()) {
  const person = await findPerson({ email });
  const { row, created } = await closeAccount(person, "CORREO", { userId: operator.id, organizationId: operator.organizationId, operatorId: operator.id }, {}, now);
  return { id: row.UIdentificadorPublico, created };
}

/**
 * A suspension the operator decides (Terms 14.1 and 14.2): a notice with the
 * cause and five business days to clarify; the suspension starts when the
 * operator applies it after the deadline. Urgent cases (security, unlawful
 * use) start at once and the five days run from that notice. A possible
 * identity theft makes the account «Bloqueada» and starts at once. Either
 * way, while in effect the person has no access.
 */
export async function noticeSuspension(
  operator: Operator,
  input: { email: string; cause: SuspensionCause; detail?: string | null; urgent: boolean },
  now = new Date(),
) {
  const person = await findPerson({ email: input.email });
  const existing = await prisma.suspensionCuenta.findFirst({
    where: { IdUsuario: person.id, STipo: { in: [ACCOUNT_RESTRICTION_KINDS.other, ACCOUNT_RESTRICTION_KINDS.termination] }, DFechaFin: null },
  });
  if (existing) throw new AccountStandingError("Esa cuenta ya tiene un aviso, una suspensión o una terminación abierta.", 409);

  const identityCheck = isIdentityCheck(input.cause);
  const urgent = input.urgent || identityCheck;
  const deadline = businessDaysDeadline(now, CLARIFICATION_BUSINESS_DAYS);
  const detail = input.detail?.trim() || null;
  const row = await prisma.suspensionCuenta.create({
    data: {
      IdUsuario: person.id,
      STipo: ACCOUNT_RESTRICTION_KINDS.other,
      SCausa: input.cause,
      SDetalle: detail,
      SOrigen: "OPERADOR",
      BUrgente: urgent,
      BBloqueaAcceso: true,
      DFechaSolicitud: now,
      DFechaAviso: now,
      DFechaLimiteAclaracion: deadline,
      DFechaInicio: urgent ? now : null,
      IdUsuarioOperador: operator.id,
    },
  });
  if (urgent) await revokeUserSessions(person.id);
  await audit(urgent ? "ACCOUNT_SUSPENDED" : "ACCOUNT_SUSPENSION_NOTICE", row, { userId: operator.id, organizationId: operator.organizationId });
  await sendLoggedAccountNotice({
    userId: person.id,
    to: person.email,
    notice: urgent
      ? { kind: "SUSPENSION", recipientName: person.name, email: person.email, cause: input.cause, detail, startedAt: now, urgent: true, noticedAt: now, deadline }
      : { kind: "SUSPENSION_AVISO", recipientName: person.name, email: person.email, cause: input.cause, detail, deadline },
    entity: { name: "SuspensionCuenta", id: row.UIdentificadorPublico },
  });
  return { id: row.UIdentificadorPublico, deadline: deadline.toISOString(), startedAt: row.DFechaInicio?.toISOString() ?? null };
}

async function openRow(publicId: string) {
  const row = await prisma.suspensionCuenta.findUnique({ where: { UIdentificadorPublico: publicId } });
  if (!row) throw new AccountStandingError("No se encontró ese registro.", 404);
  if (row.DFechaFin) throw new AccountStandingError("Ese registro ya está cerrado.", 409);
  return row;
}

/** The suspension noticed earlier takes effect, once the five business days to clarify are over. */
export async function applySuspension(operator: Operator, publicId: string, now = new Date()) {
  const row = await openRow(publicId);
  if (row.STipo !== ACCOUNT_RESTRICTION_KINDS.other || row.DFechaInicio) throw new AccountStandingError("Ese aviso ya está en vigor.", 409);
  if (row.DFechaLimiteAclaracion && row.DFechaLimiteAclaracion.getTime() > now.getTime()) {
    throw new AccountStandingError("Todavía corre el plazo de cinco días hábiles para aclarar.", 409);
  }
  const updated = await prisma.suspensionCuenta.update({ where: { IdSuspensionCuenta: row.IdSuspensionCuenta }, data: { DFechaInicio: now, BBloqueaAcceso: true } });
  await revokeUserSessions(updated.IdUsuario);
  await audit("ACCOUNT_SUSPENDED", updated, { userId: operator.id, organizationId: operator.organizationId });
  const person = await findPerson({ id: updated.IdUsuario });
  await sendLoggedAccountNotice({
    userId: person.id,
    to: person.email,
    notice: {
      kind: "SUSPENSION",
      recipientName: person.name,
      email: person.email,
      cause: isSuspensionCause(updated.SCausa) ? updated.SCausa : "USO_ILICITO",
      detail: updated.SDetalle,
      startedAt: now,
      urgent: false,
      noticedAt: updated.DFechaAviso,
      deadline: updated.DFechaLimiteAclaracion,
    },
    entity: { name: "SuspensionCuenta", id: updated.UIdentificadorPublico },
  });
  return { startedAt: now.toISOString() };
}

/** What the person answered to clarify (by email, typed by the operator). */
export async function recordSuspensionResponse(operator: Operator, publicId: string, response: string, now = new Date()) {
  const row = await openRow(publicId);
  const updated = await prisma.suspensionCuenta.update({
    where: { IdSuspensionCuenta: row.IdSuspensionCuenta },
    data: { SRespuesta: response.trim().slice(0, 2000), DFechaRespuesta: now },
  });
  await audit("ACCOUNT_SUSPENSION_RESPONSE", updated, { userId: operator.id, organizationId: operator.organizationId });
  return { respondedAt: now.toISOString() };
}

/**
 * «Reactivar» (an inactivity or a closure, on the person's request by email)
 * or «Levantar» (the cause was clarified, or the holder's identity verified).
 * The row keeps its whole story and gets its end; the balance was never
 * touched, so it is intact. A terminated account is never recovered (Terms
 * 14.1). For an inactivity, the date the person asked is recorded (matrix
 * 1.11); for an identity check, how it was verified.
 */
export async function endRestriction(
  operator: Operator,
  publicId: string,
  reason: Exclude<AccountRestrictionEnd, "ACTIVIDAD" | "TERMINACION">,
  now = new Date(),
  options: { requestedAt?: Date | null; note?: string | null } = {},
) {
  const row = await openRow(publicId);
  if (row.STipo === ACCOUNT_RESTRICTION_KINDS.termination) throw new AccountStandingError("Una cuenta terminada no se recupera.", 409);
  const note = options.note?.trim().slice(0, 2000) || undefined;
  if (row.STipo === ACCOUNT_RESTRICTION_KINDS.inactivity && row.DFechaInicio) {
    await appendLog(row.IdSuspensionCuenta, { tipo: "SOLICITUD_REACTIVACION", fecha: (options.requestedAt ?? now).toISOString(), detalle: note, por: operator.id });
  } else if (isIdentityCheck(row.SCausa) && row.DFechaInicio && reason === "ACLARADA") {
    await appendLog(row.IdSuspensionCuenta, { tipo: "VERIFICACION_IDENTIDAD", fecha: now.toISOString(), detalle: note, por: operator.id });
  }
  const updated = await prisma.suspensionCuenta.update({
    where: { IdSuspensionCuenta: row.IdSuspensionCuenta },
    data: { DFechaFin: now, SMotivoFin: reason, IdUsuarioOperadorFin: operator.id },
  });
  await audit(reason === "ACLARADA" ? "ACCOUNT_SUSPENSION_LIFTED" : "ACCOUNT_REACTIVATED", updated, { userId: operator.id, organizationId: operator.organizationId });
  // Only a restriction that was in effect changes anything for the person; a withdrawn notice is not news.
  if (row.DFechaInicio) {
    const person = await findPerson({ id: updated.IdUsuario });
    await sendLoggedAccountNotice({
      userId: person.id,
      to: person.email,
      notice: { kind: "REACTIVACION", recipientName: person.name, email: person.email, reactivatedAt: now },
      entity: { name: "SuspensionCuenta", id: updated.UIdentificadorPublico },
    });
  }
  return { endedAt: now.toISOString() };
}

/**
 * The person reactivates their closed account whenever they want, with the
 * same email or the same sign-up method (Terms 14.3): signing in with their
 * password or with Google and confirming. They get back their balance and the
 * valuations still kept. Only a closure ends here: if another state is also
 * in effect (a suspension, a termination), the account stays without access.
 */
export async function reactivateClosedAccount(userId: number, method: "CONTRASENA" | "GOOGLE", meta: RequestMeta = {}, now = new Date()) {
  const rows = await openRestrictions(userId);
  const closures = rows.filter((row) => row.STipo === ACCOUNT_RESTRICTION_KINDS.closure && row.DFechaInicio);
  if (!closures.length) return accountStanding(rows.map(toRestriction), now);
  for (const row of closures) {
    await appendLog(row.IdSuspensionCuenta, { tipo: "REACTIVACION_USUARIO", fecha: now.toISOString(), detalle: method === "GOOGLE" ? "Con Google" : "Con correo y contraseña", por: "USUARIO" });
    const updated = await prisma.suspensionCuenta.update({
      where: { IdSuspensionCuenta: row.IdSuspensionCuenta },
      data: { DFechaFin: now, SMotivoFin: "REACTIVACION" },
    });
    await audit("ACCOUNT_REACTIVATED_BY_USER", updated, { userId }, meta);
  }
  const standing = await getAccountStanding(userId, now);
  if (standing.access) {
    const person = await findPerson({ id: userId });
    await sendLoggedAccountNotice({
      userId,
      to: person.email,
      notice: { kind: "REACTIVACION", recipientName: person.name, email: person.email, reactivatedAt: now },
      entity: { name: "SuspensionCuenta", id: closures[0].UIdentificadorPublico },
    });
  }
  return standing;
}

/** A delivery of reports and memorias to a suspended account that asked for them by email (Terms 14.2: within five business days). */
export async function recordDelivery(operator: Operator, publicId: string, detail: string, now = new Date()) {
  const row = await openRow(publicId);
  if (row.STipo !== ACCOUNT_RESTRICTION_KINDS.other || !row.DFechaInicio) {
    throw new AccountStandingError("Las entregas se registran en una suspensión en vigor.", 409);
  }
  await appendLog(row.IdSuspensionCuenta, { tipo: "ENTREGA", fecha: now.toISOString(), detalle: detail.trim().slice(0, 2000), por: operator.id });
  await audit("ACCOUNT_SUSPENSION_DELIVERY", row, { userId: operator.id, organizationId: operator.organizationId });
  return { deliveredAt: now.toISOString() };
}

/**
 * Termination for a serious breach, after a suspension (Terms 14.4): the
 * suspension in effect gives way to a TERMINACION row. The person may
 * download the report and the memoria of their concluded valuations for ten
 * calendar days from the notice and is never recovered. What they paid and
 * did not use is returned by a person in Stripe (`pnpm accounts:termination-refund`),
 * never by the system; the refund is recorded in the row's log.
 */
export async function terminateAccount(operator: Operator, suspensionId: string, detail: string | null, now = new Date()) {
  const suspension = await openRow(suspensionId);
  if (suspension.STipo !== ACCOUNT_RESTRICTION_KINDS.other || !suspension.DFechaInicio || suspension.DFechaInicio.getTime() > now.getTime()) {
    throw new AccountStandingError("Solo se termina una cuenta con una suspensión en vigor (Términos, sección 14.4).", 409);
  }
  const text = detail?.trim().slice(0, 2000) || suspension.SDetalle;
  const row = await prisma.$transaction(async (tx) => {
    await tx.suspensionCuenta.update({
      where: { IdSuspensionCuenta: suspension.IdSuspensionCuenta },
      data: { DFechaFin: now, SMotivoFin: "TERMINACION", IdUsuarioOperadorFin: operator.id },
    });
    return tx.suspensionCuenta.create({
      data: {
        IdUsuario: suspension.IdUsuario,
        STipo: ACCOUNT_RESTRICTION_KINDS.termination,
        SCausa: suspension.SCausa,
        SDetalle: text,
        SOrigen: "OPERADOR",
        BBloqueaAcceso: false,
        DFechaSolicitud: now,
        DFechaAviso: now,
        DFechaInicio: now,
        IdUsuarioOperador: operator.id,
      },
    });
  });
  await revokeUserSessions(row.IdUsuario);
  await audit("ACCOUNT_TERMINATED", row, { userId: operator.id, organizationId: operator.organizationId });
  const person = await findPerson({ id: row.IdUsuario });
  const downloadUntil = terminationDownloadEnds({ noticedAt: now, startedAt: now });
  await sendLoggedAccountNotice({
    userId: person.id,
    to: person.email,
    notice: { kind: "TERMINACION", recipientName: person.name, email: person.email, cause: isSuspensionCause(row.SCausa) ? row.SCausa : "USO_ILICITO", detail: text, noticedAt: now, downloadUntil },
    entity: { name: "SuspensionCuenta", id: row.UIdentificadorPublico },
  });
  return { id: row.UIdentificadorPublico, downloadUntil: downloadUntil.toISOString() };
}

/** The refund of a terminated account, done by a person in Stripe, written down (Terms 14.4; commercial policies 6.5). */
export async function recordTerminationRefund(
  operator: { id: number },
  userId: number,
  input: { amount: string; reference: string; detail?: string | null },
  now = new Date(),
) {
  const row = await prisma.suspensionCuenta.findFirst({
    where: { IdUsuario: userId, STipo: ACCOUNT_RESTRICTION_KINDS.termination, DFechaFin: null },
    orderBy: { DFechaSolicitud: "desc" },
  });
  if (!row) throw new AccountStandingError("Esa cuenta no está terminada.", 404);
  await appendLog(row.IdSuspensionCuenta, {
    tipo: "DEVOLUCION",
    fecha: now.toISOString(),
    monto: input.amount,
    referencia: input.reference.trim().slice(0, 200),
    detalle: input.detail?.trim().slice(0, 2000) || undefined,
    por: operator.id,
  });
  await audit("ACCOUNT_TERMINATION_REFUND", row, { userId: operator.id });
  return { recordedAt: now.toISOString(), id: row.UIdentificadorPublico };
}

export type AccountRestrictionEntry = {
  id: string;
  kind: AccountRestrictionKind;
  /** The state this row puts the account in while in effect (Terms 14.1). */
  state: AccountState;
  stateLabel: string;
  cause: SuspensionCause | null;
  detail: string | null;
  origin: string;
  urgent: boolean;
  blocksAccess: boolean;
  person: { name: string; email: string };
  requestedAt: string;
  noticedAt: string | null;
  deadline: string | null;
  response: string | null;
  respondedAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  scheduledSuppression: string | null;
  /** The five business days to clarify are over (or there were none). */
  deadlinePassed: boolean;
  /** A closure is a request of cancellation: the answer is due within twenty business days (privacy notice 7.3). */
  arcoAnswerDue: string | null;
  /** A termination: until when the person may download. */
  downloadUntil: string | null;
  log: AccountLogEntry[];
};

function stateOf(row: Pick<SuspensionCuenta, "STipo" | "SCausa">): AccountState {
  if (row.STipo === ACCOUNT_RESTRICTION_KINDS.closure) return "DADA_DE_BAJA";
  if (row.STipo === ACCOUNT_RESTRICTION_KINDS.inactivity) return "INACTIVA";
  if (row.STipo === ACCOUNT_RESTRICTION_KINDS.termination) return "TERMINADA";
  return isIdentityCheck(row.SCausa) ? "BLOQUEADA" : "SUSPENDIDA";
}

/** The operator's list: the open ones first, then the latest closed ones. */
export async function listAccountRestrictions(options: { take?: number; now?: Date } = {}): Promise<AccountRestrictionEntry[]> {
  const now = options.now ?? new Date();
  const rows = await prisma.suspensionCuenta.findMany({
    orderBy: [{ DFechaSolicitud: "desc" }],
    take: options.take ?? 200,
    include: { usuario: { select: { SNombre: true, SApellidoPaterno: true, SCorreo: true } } },
  });
  return rows
    .map((row) => ({
      id: row.UIdentificadorPublico,
      kind: row.STipo as AccountRestrictionKind,
      state: stateOf(row),
      stateLabel: ACCOUNT_STATES[stateOf(row)],
      cause: isSuspensionCause(row.SCausa) ? row.SCausa : null,
      detail: row.SDetalle,
      origin: row.SOrigen,
      urgent: row.BUrgente,
      blocksAccess: row.BBloqueaAcceso,
      person: { name: `${row.usuario.SNombre} ${row.usuario.SApellidoPaterno ?? ""}`.trim(), email: row.usuario.SCorreo },
      requestedAt: row.DFechaSolicitud.toISOString(),
      noticedAt: row.DFechaAviso?.toISOString() ?? null,
      deadline: row.DFechaLimiteAclaracion?.toISOString() ?? null,
      response: row.SRespuesta,
      respondedAt: row.DFechaRespuesta?.toISOString() ?? null,
      startedAt: row.DFechaInicio?.toISOString() ?? null,
      endedAt: row.DFechaFin?.toISOString() ?? null,
      endReason: row.SMotivoFin,
      scheduledSuppression: row.DFechaSupresionProgramada?.toISOString() ?? null,
      deadlinePassed: !row.DFechaLimiteAclaracion || row.DFechaLimiteAclaracion.getTime() <= now.getTime(),
      arcoAnswerDue: row.STipo === ACCOUNT_RESTRICTION_KINDS.closure ? businessDaysDeadline(row.DFechaSolicitud, ARCO_ANSWER_BUSINESS_DAYS).toISOString() : null,
      downloadUntil: row.STipo === ACCOUNT_RESTRICTION_KINDS.termination && row.DFechaInicio ? terminationDownloadEnds({ noticedAt: row.DFechaAviso, startedAt: row.DFechaInicio }).toISOString() : null,
      log: readLog(row.JBitacora),
    }))
    .sort((a, b) => Number(Boolean(a.endedAt)) - Number(Boolean(b.endedAt)));
}
