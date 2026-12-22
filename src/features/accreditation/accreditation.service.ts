import type { Prisma } from "@prisma/client";
import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { prisma } from "@/infrastructure/database/prisma-client";
import { env } from "@/lib/env";
import { requiresUnaccreditedNotice, valuationIssuerUserId } from "./accreditation-notice";
import {
  ACADEMIC_LEVEL_LABELS,
  CONSTANCIA_HOLDING_STATES,
  CONSTANCIA_TAKEN_MESSAGE,
  decideAccreditation,
  findSepVerificationLink,
  gradeProblem,
  storedGrade,
  toAccreditationStatus,
  type AcademicGrade,
  type AccreditationStatus,
  type AutomaticResult,
} from "./accreditation-rules";
import { notifyAccreditationResolved } from "@/features/notifications/notification-events";
import { OPERATOR_USER_DIRECTORY_HREF, parseOperatorEmails } from "@/features/operator/operator-access";
import { getEmailService } from "@/infrastructure/email/email.service";
import { buildPublicAppUrl } from "@/lib/public-url";
import { hashCurp } from "./curp-hash";
import { detectUploadKind, readQrTexts, UnreadableUploadError } from "./qr-reader";
import { unavailableSepVerifier, type SepVerifier } from "./sep-verifier";

/**
 * Professional accreditation of a user (docs/ACREDITACION.md). An upload is
 * read here and thrown away: only the outcome, the folio, the CURP's hash and
 * what the SEP showed are kept, and the SEP link only while in review.
 */

export class AccreditationError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
    this.name = "AccreditationError";
  }
}

/** 10 MB, the same as any upload. */
export const MAX_ACCREDITATION_UPLOAD_BYTES = 10 * 1024 * 1024;

export type AccreditationView = {
  status: AccreditationStatus;
  folio: string | null;
  cedulaNumber: string | null;
  sepName: string | null;
  automatic: AutomaticResult | null;
  reason: string | null;
  requestedAt: string | null;
  verifiedAt: string | null;
  /** The grade the reviewer recorded; null when none was (an account accredited before the rule). */
  grade: AcademicGrade | null;
  /** Accredited before the grade was recorded: the reviewer still has to confirm it (WA-03). */
  levelPending: boolean;
};

const NOT_ACCREDITED: AccreditationView = {
  status: "NO_ACREDITADO",
  folio: null,
  cedulaNumber: null,
  sepName: null,
  automatic: null,
  reason: null,
  requestedAt: null,
  verifiedAt: null,
  grade: null,
  levelPending: false,
};

type AccreditationRow = NonNullable<Awaited<ReturnType<typeof prisma.acreditacionUsuario.findUnique>>>;

function toView(row: AccreditationRow | null): AccreditationView {
  if (!row) return NOT_ACCREDITED;
  return {
    status: toAccreditationStatus(row.SEstado),
    folio: row.SFolio,
    cedulaNumber: row.SNumeroCedula,
    sepName: row.SNombreSep,
    automatic: (row.SResultadoAutomatico as AutomaticResult | null) ?? null,
    reason: row.SMotivo,
    requestedAt: row.DFechaSolicitud?.toISOString() ?? null,
    verifiedAt: row.DFechaVerificacion?.toISOString() ?? null,
    grade: storedGrade(row),
    levelPending: row.SEstado === "ACREDITADO" && !storedGrade(row),
  };
}

export async function getAccreditation(userId: number): Promise<AccreditationView> {
  return toView(await prisma.acreditacionUsuario.findUnique({ where: { IdUsuario: userId } }));
}

const CONSTANCIA_LOCK = 7263;

/** Whether another account holds this constancia: the same CURP, folio or cédula in review or accredited. */
async function constanciaHeldElsewhere(
  db: Prisma.TransactionClient | typeof prisma,
  userId: number,
  constancia: { curpHash: string; folio: string; cedula: string | null },
) {
  const other = await db.acreditacionUsuario.findFirst({
    where: {
      IdUsuario: { not: userId },
      SEstado: { in: [...CONSTANCIA_HOLDING_STATES] },
      OR: [{ SCurpHash: constancia.curpHash }, { SFolio: constancia.folio }, ...(constancia.cedula ? [{ SNumeroCedula: constancia.cedula }] : [])],
    },
    select: { IdUsuario: true },
  });
  return other !== null;
}

async function fullNameOf(userId: number) {
  const user = await prisma.usuario.findUniqueOrThrow({
    where: { IdUsuario: userId },
    select: { SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true },
  });
  return [user.SNombre, user.SApellidoPaterno, user.SApellidoMaterno].filter(Boolean).join(" ");
}

/**
 * Reads the QR of an uploaded constancia (PDF or image) and records the
 * outcome: ACREDITADO when the SEP could confirm it, EN_REVISION otherwise. A
 * file without a SEP QR is refused and changes nothing. An accredited user
 * stays accredited: a new upload is refused. A constancia that another
 * account holds (CONSTANCIA_HOLDING_STATES) is refused too.
 */
export async function submitAccreditation(input: {
  user: Pick<AuthUser, "id" | "organizationId">;
  bytes: Uint8Array;
  verifier?: SepVerifier;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<AccreditationView> {
  const { user } = input;
  const verifier = input.verifier ?? unavailableSepVerifier;
  if (input.bytes.length === 0) throw new AccreditationError("El archivo está vacío.");
  if (input.bytes.length > MAX_ACCREDITATION_UPLOAD_BYTES) throw new AccreditationError("El archivo pesa más de 10 MB.");

  const current = await prisma.acreditacionUsuario.findUnique({ where: { IdUsuario: user.id } });
  if (current?.SEstado === "ACREDITADO") throw new AccreditationError("Tu cuenta ya está acreditada.", 409);

  const kind = await detectUploadKind(input.bytes);
  if (!kind) throw new AccreditationError("Sube la constancia en PDF o una imagen (JPG, PNG o WebP) de su código QR.");
  let texts: string[];
  try {
    texts = await readQrTexts(input.bytes, kind);
  } catch (error) {
    if (error instanceof UnreadableUploadError) throw new AccreditationError(error.message);
    throw error;
  }
  const found = findSepVerificationLink(texts);
  if (!found.ok) throw new AccreditationError(found.reason);
  const { link } = found;

  const curpHash = hashCurp(link.curp, env.ACCREDITATION_HASH_SECRET || null);
  const refuseTaken = async (): Promise<never> => {
    await recordAuditEvent({
      typeKey: "MODIFICACION",
      organizationId: user.organizationId,
      userId: user.id,
      entity: "ACREDITACION",
      entityId: String(user.id),
      action: "ACREDITACION_SOLICITUD",
      result: "RECHAZADO",
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadata: { folio: link.folio, motivo: "CONSTANCIA_EN_OTRA_CUENTA" },
    });
    throw new AccreditationError(CONSTANCIA_TAKEN_MESSAGE, 409);
  };
  // Refused before asking the SEP; asked again under the lock, right before writing.
  if (await constanciaHeldElsewhere(prisma, user.id, { curpHash, folio: link.folio, cedula: null })) await refuseTaken();

  const [userName, check] = await Promise.all([fullNameOf(user.id), verifier(link)]);
  const decision = decideAccreditation({
    userName,
    check,
    previouslyRevoked: Boolean(current?.DFechaRevocacion),
  });

  const now = new Date();
  const read = check.kind === "read" ? check : null;
  const cedula = read?.cedulaNumber?.slice(0, 30) ?? null;
  const data = {
    SEstado: decision.status,
    SFolio: link.folio,
    SCurpHash: curpHash,
    SNumeroCedula: cedula,
    SNombreSep: read?.name?.slice(0, 300) ?? null,
    // The link carries the CURP: kept only for the administrator who reviews it.
    SUrlVerificacion: decision.status === "EN_REVISION" ? link.url : null,
    SResultadoAutomatico: decision.automatic,
    SMotivo: decision.reason,
    SResueltoPor: decision.status === "ACREDITADO" ? "AUTOMATICO" : null,
    DFechaSolicitud: now,
    DFechaVerificacion: decision.status === "ACREDITADO" ? now : null,
    ...(decision.grade ? gradeColumns(decision.grade) : { SNivelAcademico: null, SProgramaAcademico: null, BProgramaValuacion: null }),
  };
  const row = await prisma.$transaction(async (tx) => {
    // Two accounts uploading the same constancia at once: the first to write keeps it.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CONSTANCIA_LOCK}::int, 0)`;
    if (await constanciaHeldElsewhere(tx, user.id, { curpHash, folio: link.folio, cedula })) return null;
    return tx.acreditacionUsuario.upsert({
      where: { IdUsuario: user.id },
      create: { IdUsuario: user.id, ...data },
      update: data,
    });
  });
  if (!row) return refuseTaken();

  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: user.organizationId,
    userId: user.id,
    entity: "ACREDITACION",
    entityId: String(user.id),
    action: "ACREDITACION_SOLICITUD",
    result: decision.status,
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
    metadata: { folio: link.folio, automatico: decision.automatic },
  });
  if (decision.status === "EN_REVISION") await emailOperatorsOfRequest(user.id, now);
  return toView(row);
}

/**
 * Tells every operator (OPERATOR_EMAILS) that a request waits for review: who
 * asked and the link to their page, never the CURP nor the SEP link. It never
 * throws: the request is recorded and listed in /operador/usuarios even if no
 * email leaves.
 */
async function emailOperatorsOfRequest(userId: number, requestedAt: Date) {
  try {
    const operators = [...parseOperatorEmails(process.env.OPERATOR_EMAILS)];
    if (!operators.length) return;
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { IdUsuario: userId },
      select: { UIdentificadorPublico: true, SCorreo: true, SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true },
    });
    const notice = {
      requesterName: [user.SNombre, user.SApellidoPaterno, user.SApellidoMaterno].filter(Boolean).join(" "),
      requesterEmail: user.SCorreo,
      requestedAt,
      reviewUrl: buildPublicAppUrl(`${OPERATOR_USER_DIRECTORY_HREF}/${user.UIdentificadorPublico}#acreditacion`).toString(),
    };
    await Promise.all(
      operators.map((to) =>
        getEmailService()
          .sendAccreditationRequestNotice({ to, ...notice })
          .catch((error) => console.error("[ACCREDITATION_REQUEST_EMAIL]", error)),
      ),
    );
  } catch (error) {
    console.error("[ACCREDITATION_REQUEST_EMAIL]", error);
  }
}

/* ------------------------------------------------------------------ */
/*  Manual review (scripts/ops/acreditacion.ts)                        */
/* ------------------------------------------------------------------ */

export type AccreditationDecisionKind = "approve" | "reject" | "revoke";

export type PendingAccreditation = {
  email: string;
  name: string;
  folio: string | null;
  url: string | null;
  automatic: string | null;
  reason: string | null;
  requestedAt: Date | null;
};

export async function listPendingAccreditations(): Promise<PendingAccreditation[]> {
  const rows = await prisma.acreditacionUsuario.findMany({
    where: { SEstado: "EN_REVISION" },
    orderBy: { DFechaSolicitud: "asc" },
    include: { usuario: { select: { SCorreo: true, SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true } } },
  });
  return rows.map((row) => ({
    email: row.usuario.SCorreo,
    name: [row.usuario.SNombre, row.usuario.SApellidoPaterno, row.usuario.SApellidoMaterno].filter(Boolean).join(" "),
    folio: row.SFolio,
    url: row.SUrlVerificacion,
    automatic: row.SResultadoAutomatico,
    reason: row.SMotivo,
    requestedAt: row.DFechaSolicitud,
  }));
}

/** Which states each decision applies to. */
const DECISION_FROM: Record<AccreditationDecisionKind, AccreditationStatus[]> = {
  approve: ["EN_REVISION"],
  reject: ["EN_REVISION"],
  revoke: ["ACREDITADO"],
};

/**
 * Approves or rejects a request in review, or revokes an accreditation. Both
 * resolutions erase the SEP link. With `apply: false` it only says what it
 * would do. `resolvedBy` names who decided, for the record.
 */
export async function resolveAccreditation(input: {
  /** Who: by email (the script) or by id (the operator's page). */
  email?: string;
  userId?: number;
  decision: AccreditationDecisionKind;
  resolvedBy: string;
  reason?: string | null;
  /** Approving records the grade of the constancia: only a specialty, master's or doctorate in valuation approves (WA-03). */
  grade?: AcademicGrade | null;
  apply: boolean;
}): Promise<{ before: AccreditationStatus; after: AccreditationStatus; applied: boolean; userName: string }> {
  const select = { IdUsuario: true, SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true, acreditacion: true } as const;
  const user =
    input.userId !== undefined
      ? await prisma.usuario.findUnique({ where: { IdUsuario: input.userId }, select })
      : await prisma.usuario.findFirst({ where: { SCorreo: { equals: (input.email ?? "").trim(), mode: "insensitive" } }, select });
  if (!user) throw new AccreditationError(input.userId !== undefined ? "No existe ese usuario." : `No existe un usuario con el correo ${input.email}.`, 404);
  const userName = [user.SNombre, user.SApellidoPaterno, user.SApellidoMaterno].filter(Boolean).join(" ");
  const before = toAccreditationStatus(user.acreditacion?.SEstado);
  if (!DECISION_FROM[input.decision].includes(before)) {
    throw new AccreditationError(`La acreditación está ${before}: no se puede ${input.decision === "revoke" ? "revocar" : "resolver"}.`, 409);
  }
  if (input.decision === "approve") {
    if (!input.grade) throw new AccreditationError("Para aprobar, registra el nivel de la constancia y su programa (--nivel y --programa).");
    const problem = gradeProblem(input.grade);
    if (problem) throw new AccreditationError(`${problem} Recházala con ese motivo.`, 409);
  }
  const after: AccreditationStatus = input.decision === "approve" ? "ACREDITADO" : "RECHAZADO";
  if (!input.apply) return { before, after, applied: false, userName };

  const now = new Date();
  const reason = input.reason?.trim() || null;
  await prisma.acreditacionUsuario.update({
    where: { IdUsuario: user.IdUsuario },
    data: {
      SEstado: after,
      SUrlVerificacion: null,
      SResueltoPor: input.resolvedBy.slice(0, 180),
      SMotivo: input.decision === "approve" ? null : (input.decision === "revoke" ? `Revocada: ${reason ?? "sin motivo"}` : reason)?.slice(0, 500) ?? null,
      DFechaVerificacion: now,
      ...(input.decision === "revoke" ? { DFechaRevocacion: now } : {}),
      ...(input.decision === "approve" && input.grade ? gradeColumns(input.grade) : {}),
    },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    userId: user.IdUsuario,
    entity: "ACREDITACION",
    entityId: String(user.IdUsuario),
    action: `ACREDITACION_${input.decision.toUpperCase()}`,
    result: after,
    metadata: { resueltoPor: input.resolvedBy, motivo: reason, ...(input.grade ? { nivel: input.grade.level, programa: input.grade.program } : {}) },
  });
  // The person sees the decision in the app's bell, whatever firm they have open.
  await notifyAccreditationResolved(user.IdUsuario, input.decision, reason);
  return { before, after, applied: true, userName };
}

const gradeColumns = (grade: AcademicGrade) => ({
  SNivelAcademico: grade.level,
  SProgramaAcademico: grade.program?.trim().slice(0, 300) || null,
  BProgramaValuacion: grade.valuationProgram,
});

export type AccreditedWithoutLevel = { email: string; name: string; folio: string | null; cedulaNumber: string | null; verifiedAt: Date | null; resolvedBy: string | null };

/**
 * Accounts accredited before the grade was recorded: «pendiente de confirmar
 * nivel». They keep their state and print as they did until the reviewer
 * confirms their grade; nothing here revokes them.
 */
export async function listAccreditedWithoutLevel(): Promise<AccreditedWithoutLevel[]> {
  const rows = await prisma.acreditacionUsuario.findMany({
    where: { SEstado: "ACREDITADO", SNivelAcademico: null },
    orderBy: { DFechaVerificacion: "asc" },
    include: { usuario: { select: { SCorreo: true, SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true } } },
  });
  return rows.map((row) => ({
    email: row.usuario.SCorreo,
    name: [row.usuario.SNombre, row.usuario.SApellidoPaterno, row.usuario.SApellidoMaterno].filter(Boolean).join(" "),
    folio: row.SFolio,
    cedulaNumber: row.SNumeroCedula,
    verifiedAt: row.DFechaVerificacion,
    resolvedBy: row.SResueltoPor,
  }));
}

/**
 * Records the grade of an account accredited before the rule, once the
 * reviewer checked its constancia. Only a grade that meets the rule is
 * recorded: one that does not (a licenciatura, a program in another field)
 * changes nothing and says so, because whether to revoke those accounts is
 * the client's decision, taken apart with «revocar».
 */
export async function confirmAccreditationLevel(input: {
  email: string;
  grade: AcademicGrade;
  resolvedBy: string;
  apply: boolean;
}): Promise<{ applied: boolean; userName: string; problem: string | null }> {
  const user = await prisma.usuario.findFirst({
    where: { SCorreo: { equals: input.email.trim(), mode: "insensitive" } },
    select: { IdUsuario: true, SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true, acreditacion: true },
  });
  if (!user) throw new AccreditationError(`No existe un usuario con el correo ${input.email}.`, 404);
  const userName = [user.SNombre, user.SApellidoPaterno, user.SApellidoMaterno].filter(Boolean).join(" ");
  const row = user.acreditacion;
  if (row?.SEstado !== "ACREDITADO") throw new AccreditationError(`La cuenta no está acreditada (${toAccreditationStatus(row?.SEstado)}): su nivel se registra al aprobarla.`, 409);
  if (storedGrade(row)) throw new AccreditationError(`El nivel ya está registrado: ${ACADEMIC_LEVEL_LABELS[storedGrade(row)!.level]}.`, 409);
  const problem = gradeProblem(input.grade);
  if (problem || !input.apply) return { applied: false, userName, problem };

  await prisma.acreditacionUsuario.update({ where: { IdUsuario: user.IdUsuario }, data: gradeColumns(input.grade) });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    userId: user.IdUsuario,
    entity: "ACREDITACION",
    entityId: String(user.IdUsuario),
    action: "ACREDITACION_NIVEL",
    result: "ACREDITADO",
    metadata: { resueltoPor: input.resolvedBy, nivel: input.grade.level, programa: input.grade.program },
  });
  return { applied: true, userName, problem: null };
}

/* ------------------------------------------------------------------ */
/*  Review from the operator's page (/operador/usuarios/<id>)          */
/* ------------------------------------------------------------------ */

export type OperatorAccreditationView = AccreditationView & {
  /** The SEP link (it carries the CURP): only while the request is in review. */
  verificationUrl: string | null;
  resolvedBy: string | null;
  revokedAt: string | null;
};

/** The accreditation of one person, for the operator; null when the person does not exist. */
export async function getOperatorAccreditation(userPublicId: string): Promise<OperatorAccreditationView | null> {
  const user = await prisma.usuario.findUnique({ where: { UIdentificadorPublico: userPublicId }, select: { acreditacion: true } });
  if (!user) return null;
  const row = user.acreditacion;
  return {
    ...toView(row),
    verificationUrl: row?.SEstado === "EN_REVISION" ? row.SUrlVerificacion : null,
    resolvedBy: row?.SResueltoPor ?? null,
    revokedAt: row?.DFechaRevocacion?.toISOString() ?? null,
  };
}

/**
 * The operator (OPERATOR_EMAILS) approves, rejects or revokes from the
 * person's page. The same rules as the script (resolveAccreditation: the
 * grade, the states, the notice to the person); `resolvedBy` is the operator,
 * and the operator's action is audited apart, as their other actions.
 */
export async function resolveAccreditationAsOperator(
  operator: { id: number; name: string; email: string; organizationId: number },
  input: {
    userPublicId: string;
    decision: AccreditationDecisionKind;
    reason?: string | null;
    grade?: AcademicGrade | null;
    ip?: string | null;
    userAgent?: string | null;
  },
) {
  const user = await prisma.usuario.findUnique({ where: { UIdentificadorPublico: input.userPublicId }, select: { IdUsuario: true, SCorreo: true } });
  if (!user) throw new AccreditationError("No existe ese usuario.", 404);
  const resolvedBy = operator.name?.trim() ? `${operator.name.trim()} (${operator.email})` : operator.email;
  const result = await resolveAccreditation({
    userId: user.IdUsuario,
    decision: input.decision,
    reason: input.reason,
    grade: input.decision === "approve" ? input.grade : null,
    resolvedBy,
    apply: true,
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: operator.organizationId,
    userId: operator.id,
    entity: "ACREDITACION",
    entityId: input.userPublicId,
    action: `OPERATOR_ACCREDITATION_${input.decision.toUpperCase()}`,
    result: result.after,
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
    metadata: {
      persona: user.SCorreo,
      antes: result.before,
      motivo: input.reason?.trim() || null,
      ...(input.decision === "approve" && input.grade ? { nivel: input.grade.level, programa: input.grade.program, valuacion: input.grade.valuationProgram } : {}),
    },
  });
  return { before: result.before, after: result.after, accreditation: await getAccreditation(user.IdUsuario) };
}

/* ------------------------------------------------------------------ */
/*  The notice in the documents                                        */
/* ------------------------------------------------------------------ */

/**
 * Whether the documents of a valuation print "DOCUMENTO SIN VALIDEZ OFICIAL":
 * when its issuer (responsible user, or the creator without one) is not
 * accredited. A valuation not found answers true: the notice is the safe side.
 */
export async function valuationRequiresUnaccreditedNotice(valuationPublicId: string, organizationId: number): Promise<boolean> {
  return (await valuationIssuerNotice(valuationPublicId, organizationId)).show;
}

/** The notice decision and who the issuer is, for the editor to say whose accreditation is missing. */
export async function valuationIssuerNotice(
  valuationPublicId: string,
  organizationId: number,
): Promise<{ show: boolean; issuerUserId: number | null }> {
  const valuation = await prisma.avaluo.findFirst({
    where: { UIdentificadorPublico: valuationPublicId, IdOrganizacion: organizationId },
    select: { IdUsuarioResponsable: true, IdUsuarioCreador: true },
  });
  if (!valuation) return { show: true, issuerUserId: null };
  const issuerUserId = valuationIssuerUserId(valuation);
  const accreditation = await prisma.acreditacionUsuario.findUnique({
    where: { IdUsuario: issuerUserId },
    select: { SEstado: true, SNivelAcademico: true, SProgramaAcademico: true, BProgramaValuacion: true },
  });
  return {
    show: requiresUnaccreditedNotice(accreditation ? toAccreditationStatus(accreditation.SEstado) : null, accreditation ? storedGrade(accreditation) : null),
    issuerUserId,
  };
}
