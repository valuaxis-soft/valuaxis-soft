"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authErrorMessages, authErrorSeverity } from "../constants/auth-errors";
import type { ActionResult } from "../types/auth.types";
import { parseLoginInput } from "../validations/login.schema";
import { authenticateWithPassword } from "../services/authentication.service";
import { safeRedirectPath } from "@/security/validation/redirect-safety";
import { REACTIVATION_RETURN_PATH } from "@/features/account/standing/account-standing-rules";
import { clientIp, rateLimits } from "@/security/rate-limit/rate-limiter";

export type LoginActionState = ActionResult;

export async function loginAction(_state: LoginActionState, formData: FormData): Promise<LoginActionState> {
  const parsed = parseLoginInput(formData);
  if (!parsed.ok) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: authErrorMessages.VALIDATION_ERROR,
      severity: authErrorSeverity.VALIDATION_ERROR,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const headerStore = await headers();
  const ip = clientIp(headerStore);
  if (!rateLimits.login.consume(`login:${ip}`).allowed) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      message: authErrorMessages.RATE_LIMITED,
      severity: authErrorSeverity.RATE_LIMITED,
    };
  }

  const result = await authenticateWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
    ip,
    userAgent: headerStore.get("user-agent"),
    // «Reactivar mi cuenta», offered after a closed account signed in with the right password (Terms 14.3).
    reactivate: formData.get("reactivate") === "1",
  });

  if (!result.ok) {
    const code = result.reason;
    return {
      ok: false,
      code,
      message: authErrorMessages[code],
      severity: authErrorSeverity[code],
    };
  }

  redirect(result.reactivated ? REACTIVATION_RETURN_PATH : safeRedirectPath(parsed.data.redirectTo));
}
