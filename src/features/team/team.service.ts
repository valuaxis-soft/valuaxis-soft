/**
 * Teams: an organization of type TEAM whose members share its valuations.
 * Administrators invite by email with a role; the invited person accepts with
 * an account of that same email, from the email link or from their dashboard.
 * Only the token's hash is stored.
 */
import { Prisma } from "@prisma/client";

import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { updateSessionOrganization } from "@/features/auth/repositories/session.repository";
import { resolveDefaultOrganization } from "@/features/auth/services/organization-access.service";
import { prisma } from "@/infrastructure/database/prisma-client";
import { EmailConfigurationError } from "@/infrastructure/email/email.errors";
import { getEmailService } from "@/infrastructure/email/email.service";
import { buildPublicAppUrl } from "@/lib/public-url";
import { createSecureToken, hashToken } from "@/security/tokens/token-hashing";
import {
  TEAM_ROLE_DESCRIPTIONS,
  TEAM_ROLE_LABELS,
  TEAM_ROLES,
  invitationExpiration,
  invitationState,
  isTeamRole,
  memberChangeBlock,
  normalizeEmail,
  type TeamRole,
} from "./team-rules";

export class TeamError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type TeamMemberDto = {
  id: number;
  name: string;
  email: string;
  role: string;
  roleLabel: string;
  joinedAt: string;
  isOwner: boolean;
  isYou: boolean;
};

export type TeamInvitationDto = {
  id: string;
  email: string;
  role: string;
  roleLabel: string;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
};

export type TeamDto = {
  organization: { name: string; isTeam: boolean };
  members: TeamMemberDto[];
  invitations: TeamInvitationDto[];
  roles: Array<{ key: TeamRole; label: string; description: string }>;
};

/**
 * Why the invitation email did not reach the inbox: the server sends no email
 * (Amazon SES not configured, or the development service), or the provider refused it.
 */
export type InvitationEmailIssue = "NOT_CONFIGURED" | "DELIVERY_FAILED";

/** Returned to the administrator after inviting, so the link can also be shared by hand. */
export type SentInvitationDto = TeamInvitationDto & { inviteUrl: string; emailSent: boolean; emailIssue: InvitationEmailIssue | null };

export type MyInvitationDto = {
  id: string;
  organizationName: string;
  roleLabel: string;
  invitedBy: string;
  expiresAt: string;
};

const roleLabel = (key: string) => (isTeamRole(key) ? TEAM_ROLE_LABELS[key] : key);
const fullName = (user: { SNombre: string; SApellidoPaterno: string | null }) =>
  `${user.SNombre} ${user.SApellidoPaterno ?? ""}`.trim();
const inviteUrl = (token: string) => buildPublicAppUrl(`/organizacion/invitaciones/${encodeURIComponent(token)}`).toString();

const invitationInclude = {
  rol: { select: { SClave: true } },
  usuarioInvitador: { select: { SNombre: true, SApellidoPaterno: true } },
} satisfies Prisma.InvitacionOrganizacionInclude;

type InvitationRow = Prisma.InvitacionOrganizacionGetPayload<{ include: typeof invitationInclude }>;

function toInvitationDto(row: InvitationRow, now = new Date()): TeamInvitationDto {
  return {
    id: row.UIdentificadorPublico,
    email: row.SCorreo,
    role: row.rol.SClave,
    roleLabel: roleLabel(row.rol.SClave),
    invitedBy: fullName(row.usuarioInvitador),
    createdAt: row.DFechaCreacion.toISOString(),
    expiresAt: row.DFechaExpiracion.toISOString(),
    expired: invitationState(row, now) === "vencida",
  };
}

async function activeOrganization(organizationId: number) {
  const organization = await prisma.organizacion.findFirst({
    where: { IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null },
  });
  if (!organization) throw new TeamError("Organización no encontrada.", 404);
  return organization;
}

async function roleId(key: TeamRole) {
  const rol = await prisma.rol.findFirst({ where: { SClave: key, BActivo: true } });
  if (!rol) throw new TeamError("El rol no está disponible.", 409);
  return rol.IdRol;
}

export async function getTeam(user: AuthUser): Promise<TeamDto> {
  const organization = await activeOrganization(user.organizationId);
  const [members, invitations] = await Promise.all([
    prisma.miembroOrganizacion.findMany({
      where: { IdOrganizacion: organization.IdOrganizacion, BActivo: true, usuario: { BActivo: true, DFechaEliminacion: null } },
      include: {
        rol: { select: { SClave: true } },
        usuario: { select: { IdUsuario: true, SNombre: true, SApellidoPaterno: true, SCorreo: true } },
      },
      orderBy: { DFechaIngreso: "asc" },
    }),
    prisma.invitacionOrganizacion.findMany({
      where: { IdOrganizacion: organization.IdOrganizacion, DFechaAceptacion: null, DFechaRevocacion: null },
      include: invitationInclude,
      orderBy: { DFechaCreacion: "desc" },
    }),
  ]);

  return {
    organization: { name: organization.SNombre, isTeam: organization.STipoAmbito === "TEAM" },
    members: members.map((member) => ({
      id: member.IdMiembroOrganizacion,
      name: fullName(member.usuario),
      email: member.usuario.SCorreo,
      role: member.rol.SClave,
      roleLabel: roleLabel(member.rol.SClave),
      joinedAt: member.DFechaIngreso.toISOString(),
      isOwner: member.usuario.IdUsuario === protectedUserId(organization),
      isYou: member.usuario.IdUsuario === user.id,
    })),
    invitations: invitations.map((row) => toInvitationDto(row)),
    roles: TEAM_ROLES.map((key) => ({ key, label: TEAM_ROLE_LABELS[key], description: TEAM_ROLE_DESCRIPTIONS[key] })),
  };
}

/**
 * A refusal of the database when naming the team, said so the administrator
 * can act on it; anything else is returned as is, for the route to log as an
 * internal error.
 */
export function teamSettingsError(error: unknown): unknown {
  const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
  if (code === "P2000") return new TeamError("El nombre es demasiado largo: escribe hasta 180 caracteres.", 400);
  if (code === "P2002") return new TeamError("Ya hay otro despacho con ese nombre. Escribe uno distinto.", 409);
  const constraint = /violates check constraint "([^"]+)"/.exec(error instanceof Error ? error.message : "")?.[1];
  if (!constraint) return error;
  // Logged in full: the constraint's name says which rule of the database refused the change.
  console.error("[TEAM_SETTINGS_CONSTRAINT]", constraint, error);
  return new TeamError(
    constraint.includes("SNombre")
      ? "Escribe el nombre del equipo."
      : `La base de datos no permitió convertir tu espacio en equipo (regla ${constraint}). Avísanos para corregirlo.`,
    409,
  );
}

/** The member nobody can remove or demote: the owner of a personal space, or the founder of a team. */
const protectedUserId = (organization: { IdUsuarioPropietario: number | null; IdUsuarioFundador: number | null }) =>
  organization.IdUsuarioPropietario ?? organization.IdUsuarioFundador;

/**
 * Names the organization and makes it a team; a personal space keeps its valuations.
 * The database requires a personal space to have an owner and a team none, so the
 * owner becomes the team's founder and keeps the owner's protection.
 */
export async function saveTeamSettings(user: AuthUser, input: { name: string }) {
  const organization = await activeOrganization(user.organizationId);
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: {
      SNombre: input.name,
      STipoAmbito: "TEAM",
      IdUsuarioPropietario: null,
      IdUsuarioFundador: organization.IdUsuarioFundador ?? organization.IdUsuarioPropietario,
    },
  }).catch((error: unknown) => {
    throw teamSettingsError(error);
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: organization.STipoAmbito === "TEAM" ? "TEAM_RENAME" : "TEAM_CREATE_FROM_PERSONAL",
    result: "EXITOSO",
    metadata: { from: organization.SNombre, to: input.name },
  });
}

async function createInvitation(
  user: AuthUser,
  organization: { IdOrganizacion: number; SNombre: string },
  input: { email: string; role: TeamRole },
): Promise<SentInvitationDto> {
  const email = normalizeEmail(input.email);
  const token = createSecureToken();
  const now = new Date();
  const IdRol = await roleId(input.role);

  const row = await prisma.$transaction(async (tx) => {
    // One pending invitation per email: a new one replaces the previous.
    // Two at the very same time still collide on the unique index (handled below).
    await tx.invitacionOrganizacion.updateMany({
      where: { IdOrganizacion: organization.IdOrganizacion, SCorreo: email, DFechaAceptacion: null, DFechaRevocacion: null },
      data: { DFechaRevocacion: now },
    });
    return tx.invitacionOrganizacion.create({
      data: {
        IdOrganizacion: organization.IdOrganizacion,
        IdRol,
        IdUsuarioInvitador: user.id,
        SCorreo: email,
        STokenHash: hashToken(token),
        DFechaCreacion: now,
        DFechaExpiracion: invitationExpiration(now),
      },
      include: invitationInclude,
    });
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TeamError("Ya hay una invitación pendiente para ese correo. Intenta de nuevo en un momento.", 409);
    }
    throw error;
  });

  const url = inviteUrl(token);
  let emailIssue: InvitationEmailIssue | null = null;
  try {
    const service = getEmailService();
    await service.sendTeamInvitationEmail({
      to: email,
      organizationName: organization.SNombre,
      inviterName: user.name,
      roleLabel: TEAM_ROLE_LABELS[input.role],
      inviteUrl: url,
      expiresAt: row.DFechaExpiracion,
    });
    // The development service only logs the link: nothing reached an inbox.
    if (!service.delivers) emailIssue = "NOT_CONFIGURED";
  } catch (error) {
    // The invitation stands: the administrator can share the link or resend it.
    console.error("[TEAM_INVITE_EMAIL]", error);
    emailIssue = error instanceof EmailConfigurationError ? "NOT_CONFIGURED" : "DELIVERY_FAILED";
  }
  const emailSent = emailIssue === null;

  await recordAuditEvent({
    typeKey: "CREACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "InvitacionOrganizacion",
    entityId: row.UIdentificadorPublico,
    action: "TEAM_INVITE",
    result: "EXITOSO",
    metadata: { email, role: input.role, emailSent, emailIssue },
  });

  return { ...toInvitationDto(row, now), inviteUrl: url, emailSent, emailIssue };
}

export async function inviteMember(user: AuthUser, input: { email: string; role: TeamRole }) {
  const organization = await activeOrganization(user.organizationId);
  if (organization.STipoAmbito !== "TEAM") {
    throw new TeamError("Primero convierte tu espacio en un equipo.", 409);
  }
  const email = normalizeEmail(input.email);
  const existing = await prisma.miembroOrganizacion.findFirst({
    where: { IdOrganizacion: organization.IdOrganizacion, BActivo: true, usuario: { SCorreo: { equals: email, mode: "insensitive" } } },
  });
  if (existing) throw new TeamError("Esa persona ya es parte del equipo.", 409);
  return createInvitation(user, organization, { email, role: input.role });
}

async function pendingInvitation(user: AuthUser, publicId: string) {
  const row = await prisma.invitacionOrganizacion.findFirst({
    where: { UIdentificadorPublico: publicId, IdOrganizacion: user.organizationId, DFechaAceptacion: null, DFechaRevocacion: null },
    include: { ...invitationInclude, organizacion: { select: { IdOrganizacion: true, SNombre: true } } },
  });
  if (!row) throw new TeamError("La invitación ya no está pendiente.", 404);
  return row;
}

/** A new link and a new expiration; the previous link stops working. */
export async function resendInvitation(user: AuthUser, publicId: string) {
  const row = await pendingInvitation(user, publicId);
  const role = row.rol.SClave;
  if (!isTeamRole(role)) throw new TeamError("El rol de la invitación ya no está disponible.", 409);
  return createInvitation(user, row.organizacion, { email: row.SCorreo, role });
}

export async function revokeInvitation(user: AuthUser, publicId: string) {
  const row = await pendingInvitation(user, publicId);
  await prisma.invitacionOrganizacion.update({
    where: { IdInvitacionOrganizacion: row.IdInvitacionOrganizacion },
    data: { DFechaRevocacion: new Date() },
  });
  await recordAuditEvent({
    typeKey: "ELIMINACION_LOGICA",
    organizationId: user.organizationId,
    userId: user.id,
    entity: "InvitacionOrganizacion",
    entityId: publicId,
    action: "TEAM_INVITE_REVOKE",
    result: "EXITOSO",
    metadata: { email: row.SCorreo },
  });
}

async function memberForChange(user: AuthUser, memberId: number, nextRole: TeamRole | null) {
  const organization = await activeOrganization(user.organizationId);
  const member = await prisma.miembroOrganizacion.findFirst({
    where: { IdMiembroOrganizacion: memberId, IdOrganizacion: organization.IdOrganizacion, BActivo: true },
    include: { rol: { select: { SClave: true } } },
  });
  if (!member) throw new TeamError("Miembro no encontrado.", 404);
  const activeAdministrators = await prisma.miembroOrganizacion.count({
    where: { IdOrganizacion: organization.IdOrganizacion, BActivo: true, rol: { SClave: "ADMINISTRADOR" }, usuario: { BActivo: true } },
  });
  const block = memberChangeBlock({
    actorUserId: user.id,
    targetUserId: member.IdUsuario,
    ownerUserId: protectedUserId(organization),
    targetRole: member.rol.SClave,
    nextRole,
    activeAdministrators,
  });
  if (block) throw new TeamError(block, 409);
  return member;
}

export async function changeMemberRole(user: AuthUser, memberId: number, role: TeamRole) {
  const member = await memberForChange(user, memberId, role);
  await prisma.miembroOrganizacion.update({
    where: { IdMiembroOrganizacion: member.IdMiembroOrganizacion },
    data: { IdRol: await roleId(role) },
  });
  if (member.rol.SClave === "ADMINISTRADOR" && role !== "ADMINISTRADOR") {
    await revokeInvitationsFrom(member.IdOrganizacion, member.IdUsuario);
  }
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: user.organizationId,
    userId: user.id,
    entity: "MiembroOrganizacion",
    entityId: String(member.IdMiembroOrganizacion),
    action: "TEAM_MEMBER_ROLE",
    result: "EXITOSO",
    metadata: { from: member.rol.SClave, to: role },
  });
}

/** The person keeps their account and other spaces; they lose access to this team at once. */
export async function removeMember(user: AuthUser, memberId: number) {
  const member = await memberForChange(user, memberId, null);
  await prisma.miembroOrganizacion.update({
    where: { IdMiembroOrganizacion: member.IdMiembroOrganizacion },
    data: { BActivo: false },
  });
  await revokeInvitationsFrom(member.IdOrganizacion, member.IdUsuario);
  // Their open sessions move to another space of theirs instead of logging them out.
  const fallback = await resolveDefaultOrganization(member.IdUsuario);
  const openSessions = { IdUsuario: member.IdUsuario, IdOrganizacion: member.IdOrganizacion, BRevocada: false };
  if (fallback) {
    await prisma.sesion.updateMany({ where: openSessions, data: { IdOrganizacion: fallback.organizationId } });
  } else {
    await prisma.sesion.updateMany({ where: openSessions, data: { BRevocada: true, DFechaRevocacion: new Date() } });
  }
  await recordAuditEvent({
    typeKey: "ELIMINACION_LOGICA",
    organizationId: user.organizationId,
    userId: user.id,
    entity: "MiembroOrganizacion",
    entityId: String(member.IdMiembroOrganizacion),
    action: "TEAM_MEMBER_REMOVE",
    result: "EXITOSO",
  });
}

/** An administrator's pending invitations lapse when they are removed or stop being one. */
async function revokeInvitationsFrom(organizationId: number, userId: number) {
  await prisma.invitacionOrganizacion.updateMany({
    where: { IdOrganizacion: organizationId, IdUsuarioInvitador: userId, DFechaAceptacion: null, DFechaRevocacion: null },
    data: { DFechaRevocacion: new Date() },
  });
}

/** Pending invitations addressed to the signed-in user's email. */
export async function listMyInvitations(user: Pick<AuthUser, "email">): Promise<MyInvitationDto[]> {
  const rows = await prisma.invitacionOrganizacion.findMany({
    where: {
      SCorreo: normalizeEmail(user.email),
      DFechaAceptacion: null,
      DFechaRevocacion: null,
      DFechaExpiracion: { gt: new Date() },
      organizacion: { BActivo: true, DFechaEliminacion: null },
    },
    include: { ...invitationInclude, organizacion: { select: { SNombre: true } } },
    orderBy: { DFechaCreacion: "desc" },
  });
  return rows.map((row) => ({
    id: row.UIdentificadorPublico,
    organizationName: row.organizacion.SNombre,
    roleLabel: roleLabel(row.rol.SClave),
    invitedBy: fullName(row.usuarioInvitador),
    expiresAt: row.DFechaExpiracion.toISOString(),
  }));
}

/** What the invitation page shows before accepting, and the sign-up that starts from the link (no `user` yet). */
export async function describeInvitation(token: string, user: Pick<AuthUser, "email"> | null) {
  if (token.length < 20 || token.length > 200) return { state: "invalida" as const };
  const row = await prisma.invitacionOrganizacion.findUnique({
    where: { STokenHash: hashToken(token) },
    include: { ...invitationInclude, organizacion: { select: { UIdentificadorPublico: true, SNombre: true, BActivo: true, DFechaEliminacion: true } } },
  });
  if (!row || !row.organizacion.BActivo || row.organizacion.DFechaEliminacion) return { state: "invalida" as const };
  const state = invitationState(row);
  return {
    state,
    organizationPublicId: row.organizacion.UIdentificadorPublico,
    organizationName: row.organizacion.SNombre,
    roleLabel: roleLabel(row.rol.SClave),
    invitedBy: fullName(row.usuarioInvitador),
    email: row.SCorreo,
    matchesUser: user !== null && row.SCorreo === normalizeEmail(user.email),
  };
}

export type InvitationDescription = Awaited<ReturnType<typeof describeInvitation>>;

/**
 * Joins an account that signed up from an invitation, once its email is proven
 * to be its own (verified, or Google's): the pending invitation of that firm to
 * that email, the latest one if it was resent meanwhile. Null when there is
 * none left (expired, cancelled, the inviter no longer administers the team):
 * the account keeps its own space and the confirmation never fails over it.
 */
export async function joinInvitedTeam(userId: number, organizationPublicId: string) {
  const user = await prisma.usuario.findUniqueOrThrow({ where: { IdUsuario: userId }, select: { SCorreo: true, BCorreoVerificado: true } });
  if (!user.BCorreoVerificado) return null;
  const row = await prisma.invitacionOrganizacion.findFirst({
    where: {
      SCorreo: normalizeEmail(user.SCorreo),
      DFechaAceptacion: null,
      DFechaRevocacion: null,
      DFechaExpiracion: { gt: new Date() },
      organizacion: { UIdentificadorPublico: organizationPublicId, BActivo: true, DFechaEliminacion: null },
    },
    include: { ...invitationInclude, organizacion: { select: { SNombre: true } } },
    orderBy: { DFechaCreacion: "desc" },
  });
  if (!row) return null;
  try {
    await claimInvitation(userId, row);
  } catch (error) {
    if (error instanceof TeamError) return null;
    throw error;
  }
  return { organizationId: row.IdOrganizacion, organizationName: row.organizacion.SNombre, roleLabel: roleLabel(row.rol.SClave) };
}

/** Uses a pending invitation up and makes the person a member with its role. */
async function claimInvitation(
  userId: number,
  row: { IdInvitacionOrganizacion: bigint; UIdentificadorPublico: string; IdOrganizacion: number; IdUsuarioInvitador: number; IdRol: number },
) {
  // An invitation carries the inviter's authority: it lapses if they no longer administer the team.
  const inviterStillAdmin = await prisma.miembroOrganizacion.findFirst({
    where: {
      IdOrganizacion: row.IdOrganizacion,
      IdUsuario: row.IdUsuarioInvitador,
      BActivo: true,
      usuario: { BActivo: true },
      rol: { permisos: { some: { permiso: { SClave: "USUARIO_ADMINISTRAR", BActivo: true } } } },
    },
  });
  if (!inviterStillAdmin) {
    throw new TeamError("Quien te invitó ya no administra el equipo. Pide una invitación nueva.", 410);
  }
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.invitacionOrganizacion.updateMany({
      where: { IdInvitacionOrganizacion: row.IdInvitacionOrganizacion, DFechaAceptacion: null, DFechaRevocacion: null },
      data: { DFechaAceptacion: new Date(), IdUsuarioAceptante: userId },
    });
    if (claimed.count !== 1) throw new TeamError("La invitación ya no está pendiente.", 409);
    await tx.miembroOrganizacion.upsert({
      where: { IdOrganizacion_IdUsuario: { IdOrganizacion: row.IdOrganizacion, IdUsuario: userId } },
      create: { IdOrganizacion: row.IdOrganizacion, IdUsuario: userId, IdRol: row.IdRol },
      update: { IdRol: row.IdRol, BActivo: true, DFechaIngreso: new Date() },
    });
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: row.IdOrganizacion,
    userId,
    entity: "InvitacionOrganizacion",
    entityId: row.UIdentificadorPublico,
    action: "TEAM_INVITE_ACCEPT",
    result: "EXITOSO",
  });
}

/**
 * Joins the signed-in user to the invitation's organization and makes it the
 * session's active one. The account's email must be the invited email.
 */
export async function acceptInvitation(
  user: Pick<AuthUser, "id" | "email">,
  sessionId: number,
  selector: { token: string } | { id: string },
) {
  const row = await prisma.invitacionOrganizacion.findFirst({
    where: "token" in selector ? { STokenHash: hashToken(selector.token) } : { UIdentificadorPublico: selector.id },
    include: { organizacion: { select: { IdOrganizacion: true, UIdentificadorPublico: true, SNombre: true, BActivo: true, DFechaEliminacion: true } } },
  });
  if (!row || !row.organizacion.BActivo || row.organizacion.DFechaEliminacion) {
    throw new TeamError("La invitación no existe.", 404);
  }
  let joined = false;
  if (row.SCorreo !== normalizeEmail(user.email)) {
    throw new TeamError(`Esta invitación es para ${row.SCorreo}. Entra con una cuenta de ese correo.`, 403);
  }
  const state = invitationState(row);
  if (state === "vencida") throw new TeamError("La invitación venció. Pide que te la reenvíen.", 410);
  if (state === "cancelada") throw new TeamError("La invitación fue cancelada.", 410);

  if (state === "pendiente") {
    await claimInvitation(user.id, row);
    joined = true;
  } else if (row.IdUsuarioAceptante !== user.id) {
    throw new TeamError("La invitación ya fue usada.", 409);
  }

  // Accepted now or before by this same user (a second click): open the team,
  // unless an administrator removed them since.
  const membership = await prisma.miembroOrganizacion.findFirst({
    where: { IdOrganizacion: row.IdOrganizacion, IdUsuario: user.id, BActivo: true },
  });
  if (!membership) throw new TeamError("Ya no formas parte de este equipo.", 410);
  await updateSessionOrganization(sessionId, user.id, row.IdOrganizacion);
  // `joined`: accepted just now, not a second click on an invitation already used.
  return { organizationName: row.organizacion.SNombre, organizationId: row.IdOrganizacion, joined };
}
