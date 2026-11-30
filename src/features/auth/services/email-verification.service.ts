import { Prisma } from "@prisma/client";
import { prisma } from "@/infrastructure/database/prisma-client";
import { recordAuditEvent } from "../repositories/audit.repository";
import { hashToken, createSecureToken } from "@/security/tokens/token-hashing";
import { getEmailService } from "@/infrastructure/email/email.service";
import { buildPublicAppUrl } from "@/lib/public-url";
import { EMAIL_TOKEN_TTL_MINUTES } from "../constants/auth.constants";
import { findUserByEmail, incrementLoginFailures } from "../repositories/user.repository";
import { recordAccessAttempt } from "../repositories/security-event.repository";
import { isTemporarilyLocked, nextLockDate } from "../rules/authentication.rules";
import { invitedOrganizationOf } from "../rules/registration.rules";
import { verifyPassword } from "./password.service";
import { rateLimits } from "@/security/rate-limit/rate-limiter";

export async function createEmailVerificationToken(input: {
  userId: number;
  email: string;
  name: string;
  joinsTeam?: string | null;
}) {
  await prisma.tokenVerificacionCorreo.updateMany({
    where: {
      IdUsuario: input.userId,
      BUtilizado: false,
      DFechaRevocacion: null,
    },
    data: { DFechaRevocacion: new Date() },
  });

  const token = createSecureToken();
  await prisma.tokenVerificacionCorreo.create({
    data: {
      IdUsuario: input.userId,
      STokenHash: hashToken(token),
      SCorreoDestino: input.email,
      DFechaExpiracion: new Date(Date.now() + EMAIL_TOKEN_TTL_MINUTES * 60 * 1000),
    },
  });

  await getEmailService().sendVerificationEmail({
    to: input.email,
    name: input.name,
    joinsTeam: input.joinsTeam,
    verificationUrl: buildPublicAppUrl(`/verificar-correo?token=${encodeURIComponent(token)}`).toString(),
  });
}

/** The account whose email the token confirmed, or null when the token is not valid (any more). */
export async function consumeEmailVerificationToken(token: string) {
  const tokenHash = hashToken(token);
  const record = await prisma.tokenVerificacionCorreo.findUnique({
    where: { STokenHash: tokenHash },
  });

  if (!record || record.BUtilizado || record.DFechaRevocacion || record.DFechaExpiracion <= new Date()) {
    return null;
  }

  // The token proves the address it was sent to: if the account's email changed meanwhile, it proves nothing.
  const confirmed = await prisma.$transaction(async (tx) => {
    const account = await tx.usuario.updateMany({
      where: { IdUsuario: record.IdUsuario, SCorreo: record.SCorreoDestino },
      data: { BCorreoVerificado: true, DFechaVerificacionCorreo: new Date() },
    });
    if (account.count !== 1) return false;
    const used = await tx.tokenVerificacionCorreo.updateMany({
      where: { IdTokenVerificacionCorreo: record.IdTokenVerificacionCorreo, BUtilizado: false },
      data: { BUtilizado: true, DFechaUtilizacion: new Date() },
    });
    return used.count === 1;
  });
  if (!confirmed) return null;
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    userId: record.IdUsuario,
    entity: "Usuario",
    entityId: String(record.IdUsuario),
    action: "EMAIL_VERIFIED",
    result: "EXITOSO",
  });

  return { userId: record.IdUsuario };
}

/** A new link for an account that has not confirmed its email. Nothing else says whether the account exists. */
export async function resendVerificationEmail(email: string) {
  const user = await findUserByEmail(email);
  if (!user || user.BCorreoVerificado || !user.BActivo || !user.SContrasenaHash) return;
  await createEmailVerificationToken({
    userId: user.IdUsuario,
    email: user.SCorreo,
    name: user.SNombre,
    joinsTeam: await invitedOrganizationName(user.JPerfilProfesional),
  });
}

async function invitedOrganizationName(profile: unknown) {
  const publicId = invitedOrganizationOf(profile);
  if (!publicId) return null;
  const organization = await prisma.organizacion.findUnique({ where: { UIdentificadorPublico: publicId }, select: { SNombre: true } });
  return organization?.SNombre ?? null;
}

export type ChangePendingEmailResult =
  | { ok: true; emailSent: boolean }
  | { ok: false; reason: "INVALID_CREDENTIALS" | "ACCOUNT_BLOCKED" | "EMAIL_ALREADY_VERIFIED" | "EMAIL_ALREADY_REGISTERED" };

/**
 * «Cambiar mi correo» of the verification screen: an account whose email was
 * mistyped, so nobody can confirm it. It asks for the account's password, with
 * the same locks as signing in, and only touches an account not verified yet;
 * every link sent to the previous address (verification or password) stops
 * working. The consent log keeps the email of the act, as written then.
 */
export async function changePendingEmail(input: {
  currentEmail: string;
  newEmail: string;
  password: string;
  ip: string;
  userAgent?: string | null;
}): Promise<ChangePendingEmailResult> {
  const accountIpKey = `login-fail:${input.currentEmail}:${input.ip}`;
  if (rateLimits.loginFailuresByAccountIp.isBlocked(accountIpKey)) return { ok: false, reason: "ACCOUNT_BLOCKED" };

  const user = await findUserByEmail(input.currentEmail);
  if (user && isTemporarilyLocked(user.DFechaBloqueoTemporal)) return { ok: false, reason: "ACCOUNT_BLOCKED" };
  const valid = Boolean(user?.BActivo && user.SContrasenaHash && (await verifyPassword(input.password, user.SContrasenaHash)));
  if (!user || !valid) {
    rateLimits.loginFailuresByAccountIp.consume(accountIpKey);
    if (user) await incrementLoginFailures(user.IdUsuario, nextLockDate(user.IReintentosConsecutivos));
    await recordAccessAttempt({ userId: user?.IdUsuario, email: input.currentEmail, success: false, reason: "PENDING_EMAIL_CHANGE", ip: input.ip });
    return { ok: false, reason: "INVALID_CREDENTIALS" };
  }
  if (user.BCorreoVerificado) return { ok: false, reason: "EMAIL_ALREADY_VERIFIED" };

  const now = new Date();
  try {
    const changed = await prisma.$transaction(async (tx) => {
      const claimed = await tx.usuario.updateMany({
        where: { IdUsuario: user.IdUsuario, SCorreo: user.SCorreo, BCorreoVerificado: false },
        data: { SCorreo: input.newEmail },
      });
      if (claimed.count !== 1) return false;
      await tx.identidadUsuario.updateMany({
        where: { IdUsuario: user.IdUsuario, proveedorIdentidad: { SClave: "LOCAL" } },
        data: { SIdentificadorProveedor: input.newEmail, SCorreoProveedor: input.newEmail },
      });
      await tx.organizacion.updateMany({
        where: { IdUsuarioPropietario: user.IdUsuario, SCorreo: user.SCorreo },
        data: { SCorreo: input.newEmail },
      });
      const open = { IdUsuario: user.IdUsuario, BUtilizado: false, DFechaRevocacion: null };
      await tx.tokenVerificacionCorreo.updateMany({ where: open, data: { DFechaRevocacion: now } });
      await tx.tokenRecuperacionContrasena.updateMany({ where: open, data: { DFechaRevocacion: now } });
      return true;
    });
    if (!changed) return { ok: false, reason: "EMAIL_ALREADY_VERIFIED" };
  } catch (error) {
    // The email is unique, deleted accounts included: the database has the last word.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, reason: "EMAIL_ALREADY_REGISTERED" };
    }
    throw error;
  }
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    userId: user.IdUsuario,
    entity: "Usuario",
    entityId: String(user.IdUsuario),
    action: "PENDING_EMAIL_CHANGED",
    result: "EXITOSO",
    ip: input.ip,
    userAgent: input.userAgent,
    metadata: { from: user.SCorreo, to: input.newEmail },
  });
  try {
    await createEmailVerificationToken({ userId: user.IdUsuario, email: input.newEmail, name: user.SNombre });
    return { ok: true, emailSent: true };
  } catch (error) {
    console.error("[PENDING_EMAIL_CHANGE] Verification email failed", error instanceof Error ? error.name : error);
    return { ok: true, emailSent: false };
  }
}
