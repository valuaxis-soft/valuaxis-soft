import { verifyPassword } from "./password.service";
import { createSecureSession } from "./session.service";
import { resolveDefaultOrganization } from "./organization-access.service";
import { findUserForLogin, incrementLoginFailures, resetLoginFailures } from "../repositories/user.repository";
import { recordAccessAttempt } from "../repositories/security-event.repository";
import { isTemporarilyLocked, nextLockDate } from "../rules/authentication.rules";
import { rateLimits } from "@/security/rate-limit/rate-limiter";
import { recordAuditEvent } from "../repositories/audit.repository";
import { getAccountStanding, reactivateClosedAccount } from "@/features/account/standing/account-standing.service";
import { SIGN_IN_REFUSAL, type SignInRefusal } from "@/features/account/standing/account-standing-rules";

export type PasswordAuthenticationFailureReason =
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_INACTIVE"
  | SignInRefusal
  | "ACCOUNT_BLOCKED"
  | "ACCOUNT_USES_GOOGLE"
  | "EMAIL_NOT_VERIFIED"
  | "ORGANIZATION_INACTIVE"
  | "SESSION_CREATION_FAILED";

export async function authenticateWithPassword(input: {
  email: string;
  password: string;
  ip?: string | null;
  userAgent?: string | null;
  /** The person confirmed «Reactivar mi cuenta» for their closed account (Terms 14.3). */
  reactivate?: boolean;
}): Promise<{ ok: true; reactivated?: boolean } | { ok: false; reason: PasswordAuthenticationFailureReason }> {
  const user = await findUserForLogin(input.email);
  const accountIpKey = `login-fail:${input.email.toLowerCase()}:${input.ip ?? "unknown"}`;

  if (rateLimits.loginFailuresByAccountIp.isBlocked(accountIpKey)) {
    await recordAccessAttempt({ userId: user?.IdUsuario, email: input.email, success: false, reason: "IP_LOCKED_FOR_ACCOUNT", ip: input.ip });
    return { ok: false, reason: "ACCOUNT_BLOCKED" };
  }

  if (!user) {
    rateLimits.loginFailuresByAccountIp.consume(accountIpKey);
    await recordAccessAttempt({ email: input.email, success: false, reason: "NO_MATCH", ip: input.ip });
    return { ok: false, reason: "INVALID_CREDENTIALS" };
  }

  if (!user.BActivo || !user.estadoUsuario.BPermiteAcceso || isTemporarilyLocked(user.DFechaBloqueoTemporal)) {
    await recordAccessAttempt({ userId: user.IdUsuario, email: input.email, success: false, reason: "ACCESS_BLOCKED", ip: input.ip });
    return {
      ok: false,
      reason: isTemporarilyLocked(user.DFechaBloqueoTemporal) ? "ACCOUNT_BLOCKED" : "ACCOUNT_INACTIVE",
    };
  }

  if (!user.SContrasenaHash) {
    await recordAccessAttempt({ userId: user.IdUsuario, email: input.email, success: false, reason: "PASSWORD_NOT_CONFIGURED", ip: input.ip });
    const usesGoogle = user.identidades.some((identity) => identity.proveedorIdentidad.SClave === "GOOGLE");
    return { ok: false, reason: usesGoogle ? "ACCOUNT_USES_GOOGLE" : "INVALID_CREDENTIALS" };
  }

  const valid = await verifyPassword(input.password, user.SContrasenaHash);
  if (!valid) {
    rateLimits.loginFailuresByAccountIp.consume(accountIpKey);
    await incrementLoginFailures(user.IdUsuario, nextLockDate(user.IReintentosConsecutivos));
    await recordAccessAttempt({ userId: user.IdUsuario, email: input.email, success: false, reason: "INVALID_PASSWORD", ip: input.ip });
    await recordAuditEvent({
      typeKey: "INICIO_SESION",
      userId: user.IdUsuario,
      entity: "Usuario",
      entityId: String(user.IdUsuario),
      action: "LOGIN_PASSWORD",
      result: "FALLIDO",
      ip: input.ip,
      userAgent: input.userAgent,
    });
    return { ok: false, reason: "INVALID_CREDENTIALS" };
  }

  if (!user.BCorreoVerificado) {
    await recordAccessAttempt({ userId: user.IdUsuario, email: input.email, success: false, reason: "EMAIL_NOT_VERIFIED", ip: input.ip });
    return { ok: false, reason: "EMAIL_NOT_VERIFIED" };
  }

  // Only after the right password, so an account's state is not revealed to anyone who types its email.
  let standing = await getAccountStanding(user.IdUsuario);
  let reactivated = false;
  if (!standing.access && standing.state === "DADA_DE_BAJA" && input.reactivate) {
    standing = await reactivateClosedAccount(user.IdUsuario, "CONTRASENA", { ip: input.ip, userAgent: input.userAgent });
    reactivated = standing.access;
  }
  if (!standing.access) {
    const reason = SIGN_IN_REFUSAL[standing.state as keyof typeof SIGN_IN_REFUSAL];
    await recordAccessAttempt({ userId: user.IdUsuario, email: input.email, success: false, reason, ip: input.ip });
    return { ok: false, reason };
  }

  const organization = await resolveDefaultOrganization(user.IdUsuario);
  if (!organization) {
    await recordAccessAttempt({ userId: user.IdUsuario, email: input.email, success: false, reason: "NO_ORGANIZATION", ip: input.ip });
    return { ok: false, reason: "ORGANIZATION_INACTIVE" };
  }

  await resetLoginFailures(user.IdUsuario);
  rateLimits.loginFailuresByAccountIp.reset(accountIpKey);
  await recordAccessAttempt({ userId: user.IdUsuario, email: input.email, success: true, ip: input.ip });
  try {
    await createSecureSession({
      userId: user.IdUsuario,
      organizationId: organization.organizationId,
      identityId: user.identidades.find((identity) => identity.proveedorIdentidad.SClave === "LOCAL")?.IdIdentidadUsuario ?? null,
      ip: input.ip,
      userAgent: input.userAgent,
    });
  } catch (error) {
    console.error("[AUTH] Session creation failed", error);
    return { ok: false, reason: "SESSION_CREATION_FAILED" };
  }

  await recordAuditEvent({
    typeKey: "INICIO_SESION",
    organizationId: organization.organizationId,
    userId: user.IdUsuario,
    entity: "Usuario",
    entityId: String(user.IdUsuario),
    action: "LOGIN_PASSWORD",
    result: "EXITOSO",
    ip: input.ip,
    userAgent: input.userAgent,
  });

  return reactivated ? { ok: true, reactivated } : { ok: true };
}
