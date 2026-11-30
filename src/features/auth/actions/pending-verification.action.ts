"use server";

import { headers } from "next/headers";
import { clientIp, rateLimits } from "@/security/rate-limit/rate-limiter";
import { authErrorMessages, authErrorSeverity, type AuthErrorCode } from "../constants/auth-errors";
import { changePendingEmail, resendVerificationEmail } from "../services/email-verification.service";
import type { ActionResult } from "../types/auth.types";
import { normalizeEmail, validateEmail } from "../validations/login.schema";

/** The address in force, and whether the link could be sent to it. */
export type PendingVerification = { email: string; sent: boolean };
export type PendingVerificationState = ActionResult<PendingVerification> | null;

const failure = (code: AuthErrorCode, fieldErrors?: Record<string, string[]>): ActionResult<PendingVerification> => ({
  ok: false,
  code,
  message: authErrorMessages[code],
  severity: authErrorSeverity[code],
  fieldErrors,
});

const emailField = (formData: FormData, name: string) => normalizeEmail(String(formData.get(name) ?? "")).slice(0, 200);

function emailError(email: string) {
  if (!email) return authErrorMessages.EMAIL_REQUIRED;
  if (!validateEmail(email) || email.length > 180) return authErrorMessages.EMAIL_INVALID;
  return null;
}

/** «Reenviar el enlace»: the answer is the same whether or not there is an account to verify. */
export async function resendVerificationAction(_state: PendingVerificationState, formData: FormData): Promise<ActionResult<PendingVerification>> {
  const email = emailField(formData, "email");
  const invalid = emailError(email);
  if (invalid) return failure("VALIDATION_ERROR", { email: [invalid] });

  if (!rateLimits.verificationByIp.consume(`verification-ip:${clientIp(await headers())}`).allowed) return failure("RATE_LIMITED");
  // Past the per-address limit the answer stays the same, as with the password recovery, but no email is sent.
  if (rateLimits.verificationByEmail.consume(`verification-email:${email}`).allowed) {
    try {
      await resendVerificationEmail(email);
    } catch (error) {
      // Not told apart on screen either: a failure only happens for an account that exists.
      console.error("[RESEND_VERIFICATION]", error instanceof Error ? error.name : error);
    }
  }
  return { ok: true, data: { email, sent: true } };
}

/** «Cambiar mi correo»: corrects the address of an account not verified yet, with its password. */
export async function changePendingEmailAction(_state: PendingVerificationState, formData: FormData): Promise<ActionResult<PendingVerification>> {
  const currentEmail = emailField(formData, "currentEmail");
  const newEmail = emailField(formData, "newEmail");
  const password = String(formData.get("password") ?? "");
  const fieldErrors: Record<string, string[]> = {};
  const currentInvalid = emailError(currentEmail);
  const newInvalid = emailError(newEmail);
  if (currentInvalid) fieldErrors.currentEmail = [currentInvalid];
  if (newInvalid) fieldErrors.newEmail = [newInvalid];
  else if (newEmail === currentEmail) fieldErrors.newEmail = ["Escribe un correo distinto."];
  if (!password) fieldErrors.password = [authErrorMessages.PASSWORD_REQUIRED];
  if (Object.keys(fieldErrors).length) return failure("VALIDATION_ERROR", fieldErrors);

  const requestHeaders = await headers();
  const ip = clientIp(requestHeaders);
  if (
    !rateLimits.verificationByIp.consume(`verification-ip:${ip}`).allowed ||
    !rateLimits.verificationByEmail.consume(`verification-email:${newEmail}`).allowed
  ) {
    return failure("RATE_LIMITED");
  }
  const result = await changePendingEmail({ currentEmail, newEmail, password, ip, userAgent: requestHeaders.get("user-agent") });
  if (!result.ok) {
    const { reason } = result;
    return failure(reason, reason === "EMAIL_ALREADY_REGISTERED" ? { newEmail: [authErrorMessages[reason]] } : undefined);
  }
  return { ok: true, data: { email: newEmail, sent: result.emailSent } };
}
